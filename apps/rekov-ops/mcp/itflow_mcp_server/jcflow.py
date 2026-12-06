"""JCFlow fiscal invoice issuance from an ITFlow draft.

The issuer profile is owned by JCFlow. Only customer and line data are read
from ITFlow. A stable reference and idempotency key protect retrying workers.
"""

from __future__ import annotations

import hashlib
import base64
import json
import sqlite3
import os
import asyncio
import time
import uuid
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from typing import Any

import httpx
from cryptography.fernet import Fernet

from .config import Config
from .server import ServerState

JCFLOW_BASE = "https://api.jcflow.com.co/v1/api"
PRODUCTION_RELEASE_CONFIRMATION = "HABILITAR PRODUCCIÓN JCFlow"
_CENT = Decimal("0.01")
_status_lock_guard = asyncio.Lock()
_status_locks: dict[tuple[int, str, int, str], dict[str, Any]] = {}


async def _status_lock_acquire(key: tuple[int, str, int, str]) -> asyncio.Lock:
    async with _status_lock_guard:
        entry = _status_locks.setdefault(key, {"lock": asyncio.Lock(), "users": 0})
        entry["users"] += 1
        lock = entry["lock"]
    try:
        await lock.acquire()
        return lock
    except BaseException:
        async with _status_lock_guard:
            entry["users"] -= 1
            if entry["users"] == 0:
                _status_locks.pop(key, None)
        raise


async def _status_lock_release(key: tuple[int, str, int, str], lock: asyncio.Lock) -> None:
    lock.release()
    async with _status_lock_guard:
        entry = _status_locks.get(key)
        if entry and entry["lock"] is lock:
            entry["users"] -= 1
            if entry["users"] == 0:
                _status_locks.pop(key, None)


def _validate_fiscal_artifact(kind: str, content: bytes) -> None:
    """Reject malformed or mislabeled JCFlow artifacts before storing them."""
    if not content or len(content) > 10 * 1024 * 1024:
        raise ValueError(f"JCFlow {kind.upper()} is empty or over the 10 MiB upload limit")
    if kind == "pdf":
        if not content.startswith(b"%PDF-"):
            raise ValueError("JCFlow PDF response does not have a PDF signature")
        return
    if kind != "xml":
        raise ValueError("Unsupported JCFlow artifact type")
    import re
    import xml.etree.ElementTree as ET
    if re.search(br"<!\s*(?:DOCTYPE|ENTITY)\b", content, re.IGNORECASE):
        raise ValueError("JCFlow XML contains a prohibited DTD or entity declaration")
    try:
        root = ET.fromstring(content)
    except ET.ParseError:
        raise ValueError("JCFlow XML response is not well formed") from None
    root_name = root.tag.rsplit("}", 1)[-1]
    if root_name not in {"AttachedDocument", "Invoice", "CreditNote", "DebitNote"}:
        raise ValueError(f"JCFlow XML root {root_name!r} is not a recognized fiscal document")


def _money(value: Any, label: str) -> Decimal:
    try:
        amount = Decimal(str(value if value not in (None, "") else "0"))
    except (InvalidOperation, ValueError):
        raise ValueError(f"Invalid monetary value for {label}") from None
    if not amount.is_finite():
        raise ValueError(f"Invalid monetary value for {label}")
    return amount.quantize(_CENT, rounding=ROUND_HALF_UP)


def _number(value: Decimal) -> int | float:
    return int(value) if value == value.to_integral_value() else float(value)


def _fiscal_date(invoice: dict[str, Any]) -> date:
    """Use the invoice date as the Colombian tax reference date."""
    raw = str(invoice.get("invoice_date") or "").strip()
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise ValueError("Set a valid invoice date before previewing JCFlow issuance") from None


def _data(payload: dict[str, Any], label: str) -> list[dict[str, Any]]:
    if str(payload.get("success", "")).lower() != "true":
        raise ValueError(f"ITFlow rejected {label}: {payload.get('message', 'unknown error')}")
    rows = payload.get("data") or []
    return rows if isinstance(rows, list) else [rows]


def _db(config: Config) -> sqlite3.Connection:
    path = Path(config.jcflow_state_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=30)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("""CREATE TABLE IF NOT EXISTS jcflow_settings (
        setting_key TEXT PRIMARY KEY, encrypted_value TEXT NOT NULL, updated_at INTEGER NOT NULL
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS jcflow_issuances (
        invoice_id INTEGER NOT NULL, environment TEXT NOT NULL, document_type INTEGER NOT NULL,
        reference TEXT NOT NULL UNIQUE,
        payload_hash TEXT NOT NULL, state TEXT NOT NULL,
        response_json TEXT, updated_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        idempotency_key TEXT,
        PRIMARY KEY(invoice_id, environment, document_type))""")
    # A source invoice may have multiple legitimate partial notes over time.
    # Keep those as separate fiscal documents; the older table's primary key
    # intentionally remains one row per source invoice for the original FE.
    db.execute("""CREATE TABLE IF NOT EXISTS jcflow_note_issuances (
        invoice_id INTEGER NOT NULL, environment TEXT NOT NULL, document_type INTEGER NOT NULL,
        operation_reference TEXT NOT NULL, reference TEXT NOT NULL UNIQUE,
        payload_hash TEXT NOT NULL, request_json TEXT NOT NULL, state TEXT NOT NULL,
        response_json TEXT, updated_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        idempotency_key TEXT NOT NULL,
        PRIMARY KEY(invoice_id, environment, document_type, operation_reference))""")
    columns = {row[1] for row in db.execute("PRAGMA table_info(jcflow_issuances)")}
    if "attempts" not in columns:
        db.execute("ALTER TABLE jcflow_issuances ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0")
    if "idempotency_key" not in columns:
        db.execute("ALTER TABLE jcflow_issuances ADD COLUMN idempotency_key TEXT")
    legacy_notes = db.execute("SELECT invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at,attempts,idempotency_key FROM jcflow_issuances WHERE document_type IN (4,5)").fetchall()
    for invoice_id, env, kind, reference, payload_hash, state, response, updated, attempts, idempotency in legacy_notes:
        operation_reference = "legacy-" + hashlib.sha256(str(reference).encode()).hexdigest()[:16]
        db.execute("INSERT OR IGNORE INTO jcflow_note_issuances(invoice_id,environment,document_type,operation_reference,reference,payload_hash,request_json,state,response_json,updated_at,attempts,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                   (invoice_id, env, kind, operation_reference, reference, payload_hash, "{}", state, response, updated, attempts or 0, idempotency or str(uuid.uuid4())))
    return db


def _fernet(config: Config) -> Fernet:
    key_path = Path(config.jcflow_state_path).with_name("jcflow-settings.key")
    key_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        fd = os.open(key_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        pass
    else:
        with os.fdopen(fd, "wb") as handle:
            handle.write(Fernet.generate_key())
    return Fernet(key_path.read_bytes().strip())


def get_jcflow_settings(config: Config) -> dict[str, Any]:
    db = _db(config)
    try:
        rows = dict(db.execute("SELECT setting_key, encrypted_value FROM jcflow_settings"))
        values = {}
        for name, encrypted in rows.items():
            values[name] = _fernet(config).decrypt(encrypted.encode()).decode()
        return {
            "test_configured": bool(values.get("test_api_key")),
            "production_configured": bool(values.get("production_api_key")),
            "test_key_set": bool(values.get("test_api_key")),
            "production_key_set": bool(values.get("production_api_key")),
            "production_release_enabled": values.get("production_release_enabled") == "true",
        }
    finally:
        db.close()


async def issue_recurring_invoice(config: Config, state: ServerState, recurring_invoice_id: int,
                                  invoice_id: int, environment: str) -> dict[str, Any]:
    """Transmit only a draft created by a schedule with an explicit saved opt-in."""
    if environment not in {"test", "production"}:
        raise ValueError("Unknown JCFlow environment")
    client = await state.get_client()
    recurring_result = await client.read("recurring_invoices", {"recurring_invoice_id": recurring_invoice_id})
    invoice_result = await client.read("invoices", {"invoice_id": invoice_id})
    recurring_rows = recurring_result.get("data") or []
    invoice_rows = invoice_result.get("data") or []
    if len(recurring_rows) != 1 or len(invoice_rows) != 1:
        raise ValueError("The recurring schedule or invoice was not found")
    recurring, invoice = recurring_rows[0], invoice_rows[0]
    if int(recurring.get("recurring_invoice_jcflow_auto") or 0) != 1:
        raise ValueError("This schedule is not authorized for automatic JCFlow delivery")
    if str(recurring.get("recurring_invoice_jcflow_environment") or "test") != environment:
        raise ValueError("The requested environment does not match the saved recurring schedule")
    if int(invoice.get("invoice_recurring_invoice_id") or 0) != recurring_invoice_id:
        raise ValueError("The invoice is not linked to the authorized recurring schedule")
    if str(invoice.get("invoice_status") or "") != "Draft":
        raise ValueError("Only a newly generated internal draft can use this automatic delivery path")
    if invoice.get("invoice_jcflow_document_id") or invoice.get("invoice_jcflow_status"):
        raise ValueError("This invoice already has a JCFlow document or issuance state")

    preview = await issue_itflow_invoice(config, state, invoice_id, 1, False, None, environment)
    if preview.get("preview_only") is not True:
        raise ValueError("JCFlow did not produce a fresh preview; nothing was transmitted")
    result = await issue_itflow_invoice(config, state, invoice_id, 1, True, None, environment)
    return {"ok": True, "state": result.get("state") or result.get("state_code") or "submitted",
            "environment": environment, "preview": preview, "result": result}


def save_jcflow_settings(config: Config, values: dict[str, str]) -> dict[str, Any]:
    db = _db(config)
    try:
        stored = dict(db.execute("SELECT setting_key, encrypted_value FROM jcflow_settings"))
        existing = {name: _fernet(config).decrypt(value.encode()).decode() for name, value in stored.items()}
    finally:
        db.close()
    normalized = {}
    for name in ("test_api_key", "production_api_key"):
        submitted = str(values.get(name, "")).strip()
        normalized[name] = submitted or existing.get(name, "")
    for env, prefix in (("test", "sk_test_"), ("production", "sk_live_")):
        key = normalized[f"{env}_api_key"]
        if key and not key.startswith(prefix):
            raise ValueError(f"JCFlow {env} key must begin with {prefix}")
    production_key_changed = bool(str(values.get("production_api_key", "")).strip()) and (
        str(values.get("production_api_key", "")).strip() != existing.get("production_api_key", "")
    )
    release_enabled = existing.get("production_release_enabled") == "true" and not production_key_changed
    release_requested = str(values.get("production_release_confirmed", "")).strip().lower() in {"1", "true", "yes"}
    if release_requested:
        confirmation = str(values.get("production_release_confirmation", "")).strip()
        test_passed = str(values.get("production_test_passed", "")).strip().lower() in {"1", "true", "yes"}
        if confirmation != PRODUCTION_RELEASE_CONFIRMATION or not test_passed:
            raise ValueError("Para habilitar producción, confirma que JCFlow ya opera con el Anexo DIAN 1.9, que emitiste y verificaste un documento de prueba aceptado, y escribe la frase indicada.")
        release_enabled = True
    elif "production_release_confirmed" in values:
        release_enabled = False
    cipher = _fernet(config)
    db = _db(config)
    try:
        normalized["production_release_enabled"] = "true" if release_enabled else "false"
        for name, value in normalized.items():
            if value:
                db.execute("INSERT INTO jcflow_settings(setting_key, encrypted_value, updated_at) VALUES(?,?,?) "
                           "ON CONFLICT(setting_key) DO UPDATE SET encrypted_value=excluded.encrypted_value, updated_at=excluded.updated_at",
                           (name, cipher.encrypt(value.encode()).decode(), int(time.time())))
        # Drop obsolete manually entered IDs. JCFlow binds the API key to its
        # company, and issuance responses carry id_empresa for later polling.
        db.execute("DELETE FROM jcflow_settings WHERE setting_key IN ('test_company_id','production_company_id')")
        db.commit()
    finally:
        db.close()
    return get_jcflow_settings(config)


def _require_production_release(config: Config, environment: str) -> None:
    if environment == "production" and not get_jcflow_settings(config)["production_release_enabled"]:
        raise ValueError("Las emisiones de producción están bloqueadas. Primero valida con JCFlow el Anexo DIAN 1.9 y una emisión de prueba aceptada; después habilita producción en Administración → JCFlow DIAN.")


async def _sync_note_to_itflow(state: ServerState, invoice_id: int, client_id: int,
                               environment: str, document_type: int,
                               operation_reference: str, source_document_id: int,
                               document_id: int, status_code: int | None,
                               status: dict[str, Any], response: dict[str, Any],
                               artifact_files: dict[str, Any] | None = None,
                               reason_code: str = "", reason: str = "") -> dict[str, Any]:
    """Persist a fiscal note separately from its source invoice in ITFlow."""
    doc = status.get("documento") or status
    data = response.get("data") or {}
    artifact_files = artifact_files or {}
    dian = status.get("dian_response") if isinstance(status.get("dian_response"), dict) else {}
    fiscal_summary = {
        "state_code": status_code,
        "estado": status.get("estado") or doc.get("estado_validacion") or data.get("estado"),
        "status_code": dian.get("statusCode"),
        "status_description": dian.get("statusDescription"),
        "errors": dian.get("errors", status.get("errors", [])),
        "message": response.get("message") or response.get("mensaje"),
    }
    itflow = await state.get_client()
    return await itflow.post("invoices", "jcflow_note_sync", {
        "invoice_id": invoice_id, "client_id": client_id,
        "environment": environment, "document_type": document_type,
        "operation_reference": operation_reference,
        "source_document_id": source_document_id,
        "reason_code": reason_code,
        "reason": reason,
        "jcflow_document_id": document_id,
        "prefix": doc.get("prefijo") or data.get("prefijo") or "",
        "number": doc.get("numero") or data.get("numero") or "",
        "fiscal_id": doc.get("cude") or doc.get("cufe") or data.get("cude") or data.get("cufe") or "",
        "fiscal_scheme": doc.get("cufe_scheme") or data.get("cufe_scheme") or "CUDE",
        "status_code": status_code if status_code is not None else "",
        "fiscal_status": doc.get("estado_validacion") or doc.get("estado") or data.get("estado") or "Recibida por JCFlow; validación DIAN pendiente",
        "qr_url": doc.get("qr_url") or data.get("qr_url") or "",
        "dian_track_id": doc.get("dian_track_id") or data.get("dian_track_id") or "",
        "issued_at": doc.get("fecha_emision") or data.get("fecha_emision") or "",
        "pdf_file_id": artifact_files.get("itflow_pdf_file_id") or "",
        "xml_file_id": artifact_files.get("itflow_xml_file_id") or "",
        "fiscal_response": json.dumps(fiscal_summary, ensure_ascii=False)[:30000],
    })


def list_jcflow_issuances(config: Config, invoice_id: int | None = None,
                          environment: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    """Return a safe, structured view of local JCFlow issue attempts.

    The API keys, full request payload, and raw JCFlow response are never
    returned. This lets an operator investigate pending/ambiguous sends from
    the Rekov Ops admin screen after a process restart.
    """
    db = _db(config)
    try:
        clauses: list[str] = []
        params: list[Any] = []
        if invoice_id is not None:
            clauses.append("invoice_id=?")
            params.append(int(invoice_id))
        if environment:
            env = environment.strip().lower()
            if env not in {"test", "production"}:
                raise ValueError("JCFlow environment must be 'test' or 'production'")
            clauses.append("environment=?")
            params.append(env)
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        bounded_limit = max(1, min(int(limit), 250))
        invoice_rows = db.execute(
            "SELECT invoice_id,environment,document_type,reference,state,response_json,updated_at,attempts,'' "
            "FROM jcflow_issuances WHERE document_type=1" + (" AND " + " AND ".join(clauses) if clauses else "") +
            " ORDER BY updated_at DESC LIMIT ?", (*params, bounded_limit),
        ).fetchall()
        note_clauses = [c for c in clauses if c != "document_type=?"]
        note_params = [p for c, p in zip(clauses, params) if c != "document_type=?"]
        note_where = " WHERE " + " AND ".join(note_clauses) if note_clauses else ""
        note_rows = db.execute(
            "SELECT invoice_id,environment,document_type,reference,state,response_json,updated_at,attempts,operation_reference "
            "FROM jcflow_note_issuances" + note_where + " ORDER BY updated_at DESC LIMIT ?",
            (*note_params, bounded_limit),
        ).fetchall()
        rows = sorted(invoice_rows + note_rows, key=lambda row: int(row[6]), reverse=True)[:bounded_limit]
        result = []
        for invoice, env, kind, reference, state, raw, updated, attempts, operation_reference in rows:
            stored = json.loads(raw or "{}")
            layers = [stored]
            for key in ("submission", "status", "data"):
                value = stored.get(key)
                if isinstance(value, dict):
                    layers.append(value)
                    if isinstance(value.get("data"), dict):
                        layers.append(value["data"])
            documents = [layer.get("documento") for layer in layers if isinstance(layer.get("documento"), dict)]
            doc = next(iter(documents), {})
            data = next((layer for layer in layers if any(k in layer for k in ("id_documento", "id", "prefijo", "numero", "cufe", "cude", "cuds"))), {})
            result.append({
                "itflow_invoice_id": int(invoice), "environment": env,
                "document_type": int(kind), "operation_reference": operation_reference or None,
                "reference": reference, "state": state,
                "updated_at": int(updated), "attempts": int(attempts),
                "jcflow_document_id": doc.get("id") or data.get("id_documento") or data.get("id"),
                "prefix": doc.get("prefijo") or data.get("prefijo"),
                "number": doc.get("numero") or data.get("numero"),
                "fiscal_id": doc.get("cufe") or doc.get("cude") or doc.get("cuds") or data.get("cufe") or data.get("cude") or data.get("cuds"),
                "message": stored.get("message") or stored.get("error") or stored.get("message"),
            })
        return result
    finally:
        db.close()


def list_pending_jcflow_status_checks(config: Config, older_than: int, limit: int = 20) -> list[dict[str, Any]]:
    """Pick bounded, already-submitted fiscal documents for status polling only.

    Deliberately excludes ambiguous pre-submission attempts and terminal rows.
    JCFlow states 3, 5 and 6 need reconciliation; only state 2 is accepted and
    state 4 is rejected. This function never issues or retries a document.
    """
    db = _db(config)
    output: list[dict[str, Any]] = []
    bounded = max(1, min(int(limit), 50))
    try:
        rows = db.execute(
            "SELECT invoice_id,environment,document_type,state,response_json,'' AS operation_reference,updated_at "
            "FROM jcflow_issuances WHERE document_type=1 AND state IN ('submitted','status_3','status_5','status_6') "
            "AND updated_at<=? ORDER BY updated_at ASC LIMIT ?", (int(older_than), bounded)
        ).fetchall()
        for invoice_id, environment, document_type, _status, raw, _operation_reference, updated_at in rows:
            stored = json.loads(raw or "{}")
            submission = stored.get("submission") or stored
            data = submission.get("data") if isinstance(submission.get("data"), dict) else {}
            doc = data.get("documento") if isinstance(data.get("documento"), dict) else {}
            document_id = doc.get("id") or data.get("id_documento") or submission.get("id_documento")
            if document_id:
                output.append({"kind": "invoice", "invoice_id": int(invoice_id),
                    "environment": environment, "document_type": int(document_type),
                    "jcflow_document_id": int(document_id), "updated_at": int(updated_at)})

        notes = db.execute(
            "SELECT invoice_id,environment,document_type,state,response_json,operation_reference,updated_at "
            "FROM jcflow_note_issuances WHERE state IN ('submitted','status_3','status_5','status_6') "
            "AND updated_at<=? ORDER BY updated_at ASC LIMIT ?", (int(older_than), bounded)
        ).fetchall()
        for invoice_id, environment, document_type, _status, raw, operation_reference, updated_at in notes:
            stored = json.loads(raw or "{}")
            submission = stored.get("submission") or stored
            data = submission.get("data") if isinstance(submission.get("data"), dict) else {}
            doc = data.get("documento") if isinstance(data.get("documento"), dict) else {}
            document_id = doc.get("id") or data.get("id_documento") or submission.get("id_documento")
            if document_id:
                output.append({"kind": "invoice_note", "invoice_id": int(invoice_id),
                    "environment": environment, "document_type": int(document_type),
                    "operation_reference": operation_reference,
                    "jcflow_document_id": int(document_id), "updated_at": int(updated_at)})
        output.sort(key=lambda item: item["updated_at"])
        return output[:bounded]
    finally:
        db.close()


def _credentials(config: Config, environment: str) -> tuple[str, int | None, str]:
    environment = environment.strip().lower()
    if environment not in {"test", "production"}:
        raise ValueError("JCFlow environment must be 'test' or 'production'")
    db = _db(config)
    try:
        rows = dict(db.execute("SELECT setting_key, encrypted_value FROM jcflow_settings"))
        values = {name: _fernet(config).decrypt(value.encode()).decode() for name, value in rows.items()}
    finally:
        db.close()
    key = values.get(f"{environment}_api_key", "")
    if not key:
        raise ValueError(f"Configure JCFlow {environment} credentials in ITFlow → Admin → JCFlow DIAN")
    prefix = "sk_test_" if environment == "test" else "sk_live_"
    if not key.startswith(prefix):
        raise ValueError(f"JCFlow {environment} API key has the wrong prefix")
    # JCFlow binds each API key to its company. The company ID is returned by
    # the submitted document and is used for status/artifact calls; asking an
    # operator to type a second copy can point polling at another company.
    return key, None, "2" if environment == "test" else "1"


def _company_id_from_key_validation(response: dict[str, Any]) -> int | None:
    """Read the company binding from JCFlow's documented API-key test response.

    JCFlow documents GET /api-keys/test but does not publish its response
    schema. Accept only explicit company ID fields and fail closed otherwise.
    """
    data = response.get("data") if isinstance(response.get("data"), dict) else {}
    candidates = [
        response.get("id_empresa"), data.get("id_empresa"),
        (data.get("empresa") or {}).get("id_empresa") if isinstance(data.get("empresa"), dict) else None,
        (data.get("empresa") or {}).get("id") if isinstance(data.get("empresa"), dict) else None,
        (data.get("company") or {}).get("id_empresa") if isinstance(data.get("company"), dict) else None,
        (data.get("company") or {}).get("id") if isinstance(data.get("company"), dict) else None,
    ]
    for value in candidates:
        if str(value or "").isdigit() and int(value) > 0:
            return int(value)
    return None


async def _company_id_for_key(http: httpx.AsyncClient, api_key: str) -> int:
    """Discover the company bound to an API key when an async response omits it."""
    response = await http.get(f"{JCFLOW_BASE}/api-keys/test", headers={"X-Api-Key": api_key})
    response.raise_for_status()
    result = response.json()
    if result.get("success") is not True:
        raise ValueError(f"JCFlow API-key validation failed: {result.get('message', 'unknown response')}")
    company_id = _company_id_from_key_validation(result)
    if company_id is None:
        raise ValueError("JCFlow validated the API key but did not return a documented company ID field; the document is safe in the local issuance ledger, but status polling needs JCFlow to expose id_empresa from GET /api-keys/test or the issuance response.")
    return company_id


async def _draft_payload(config: Config, state: ServerState, invoice_id: int,
                         document_type: int, authorized_client_id: int | None,
                         reference_document_id: int | None = None,
                         reason_code: str | None = None,
                         allow_issued_source: bool = False,
                         note_lines: list[dict[str, Any]] | None = None,
                         reason: str = "") -> tuple[dict[str, Any], dict[str, Any]]:
    client = await state.get_client()
    invoices = _data(await client.read("invoices", {
        "invoice_id": invoice_id, "client_id": authorized_client_id,
    }), "invoice lookup")
    if len(invoices) != 1:
        raise ValueError(f"ITFlow invoice {invoice_id} was not found or is not visible to this API key")
    invoice = invoices[0]
    if allow_issued_source:
        if (document_type not in (4, 5) or str(invoice.get("invoice_status", "")).lower() != "sent"
                or not int(invoice.get("invoice_jcflow_document_id") or 0)):
            raise ValueError("A credit/debit note requires an invoice already accepted by DIAN through JCFlow")
    else:
        if str(invoice.get("invoice_status", "")).lower() != "draft":
            raise ValueError("Only an ITFlow invoice in Draft status can be issued through JCFlow")
        if invoice.get("invoice_jcflow_document_id") or str(invoice.get("invoice_jcflow_status") or "").strip():
            raise ValueError("This invoice already has a JCFlow fiscal submission or lock; check its status and do not preview or issue it again")
    if str(invoice.get("invoice_currency_code", "")).upper() != "COP":
        raise ValueError("JCFlow DIAN issuance currently requires an ITFlow invoice in COP")
    if float(invoice.get("invoice_discount_amount") or 0) or float(invoice.get("invoice_credit_amount") or 0):
        raise ValueError("Discounted/credited invoices are not yet supported by the JCFlow mapping; refusing to issue an incorrect total")
    client_id = int(invoice["invoice_client_id"])
    if authorized_client_id is not None and client_id != authorized_client_id:
        raise ValueError("Invoice is not owned by the authenticated ITFlow customer")
    clients = _data(await client.read("clients", {"client_id": client_id}), "client lookup")
    contacts = _data(await client.read("contacts", {"client_id": client_id}), "billing contact lookup")
    locations = _data(await client.read("locations", {"client_id": client_id}), "billing address lookup")
    items = _data(await client.read("invoice_items", {"invoice_id": invoice_id}), "invoice lines")
    if len(clients) != 1 or not items:
        raise ValueError("Invoice must have one visible client and at least one line")
    customer = clients[0]
    contact = next((c for c in contacts if str(c.get("contact_billing")) == "1" and c.get("contact_email")), None)
    contact = contact or next((c for c in contacts if str(c.get("contact_primary")) == "1" and c.get("contact_email")), None)
    tax_id = str(customer.get("client_tax_id_number") or "").strip()
    dian_document_type = str(customer.get("client_dian_document_type") or "").strip()
    dian_organization_type = str(customer.get("client_dian_organization_type") or "").strip()
    municipality_code = str(customer.get("client_dian_municipality_code") or "").strip()
    if not tax_id or not contact:
        raise ValueError("Add the customer's tax ID and a billing/primary contact email in ITFlow first")
    if dian_document_type not in {"13", "22", "31", "41"} or dian_organization_type not in {"1", "2"}:
        raise ValueError("Set the customer's DIAN document type and person type in the ITFlow billing profile before issuing")
    if len(municipality_code) != 5 or not municipality_code.isdigit():
        raise ValueError("Set the customer's five-digit DANE municipality code in the ITFlow billing profile before issuing")
    primary_location = next((row for row in locations if str(row.get("location_primary")) == "1"), None)
    primary_location = primary_location or (locations[0] if locations else {})

    lines = []
    source_line_map: dict[int, dict[str, Any]] = {}
    tax_totals: dict[tuple[str, Decimal], dict[str, Any]] = {}
    fiscal_date = _fiscal_date(invoice).isoformat()
    for item in items:
        try:
            qty = Decimal(str(item.get("item_quantity") or "0"))
            percent = Decimal(str(item.get("tax_percent") or "0"))
        except (InvalidOperation, ValueError):
            raise ValueError("Invoice line has an invalid quantity") from None
        price = _money(item.get("item_price"), "invoice line unit price")
        if item.get("item_subtotal") in (None, ""):
            raise ValueError("Invoice line is missing its stored subtotal; refusing to estimate fiscal values")
        subtotal = _money(item.get("item_subtotal"), "invoice line subtotal")
        if not qty.is_finite() or not percent.is_finite():
            raise ValueError("Invoice line quantity or tax rate is not finite")
        tax_name = str(item.get("tax_name") or "").strip()
        tax_code = str(item.get("tax_dian_code") or "").strip()
        tax_treatment = str(item.get("tax_dian_treatment") or "unclassified").strip()
        legal_basis = str(item.get("tax_legal_basis") or "").strip()
        valid_from = str(item.get("tax_valid_from") or "").strip()
        valid_to = str(item.get("tax_valid_to") or "").strip()
        legal_reviewed = item.get("tax_legal_reviewed") in (True, 1, "1", "true", "True")
        if qty <= 0 or price < 0 or subtotal < 0:
            raise ValueError("Invoice line quantity and values must be non-negative, with quantity greater than zero")
        if subtotal != (qty * price).quantize(_CENT, rounding=ROUND_HALF_UP):
            raise ValueError("Invoice line subtotal differs from quantity × unit price; refusing to issue inconsistent amounts")
        if str(item.get("tax_is_grouped", "0")).lower() in {"1", "true"}:
            raise ValueError("Grouped tax profiles need per-component DIAN mappings; split the rate into explicit tax profiles before issuing")
        if tax_treatment not in {"taxable", "exempt", "excluded", "not_subject"} or not legal_reviewed or not legal_basis or not valid_from:
            raise ValueError(f"ITFlow tax '{tax_name or '(unnamed)'}' has no complete, reviewed Colombian tax classification; configure its treatment, legal basis and effective date in Admin → Taxes")
        if valid_from > fiscal_date or (valid_to and valid_to < fiscal_date):
            raise ValueError(f"ITFlow tax '{tax_name or '(unnamed)'}' is not valid on the Colombia issuance date {fiscal_date}")
        if tax_treatment != "taxable":
            raise ValueError(f"ITFlow tax '{tax_name or '(unnamed)'}' is classified as {tax_treatment}; the documented JCFlow sales-invoice schema does not expose a verified field for exempt/excluded/non-subject classification, so issuance is blocked")
        if tax_code not in {"01", "03", "04"}:
            raise ValueError(f"ITFlow tax '{tax_name or '(unnamed)'}' has no explicit supported DIAN tax code; set its JCFlow mapping in Admin → Taxes")
        canonical_tax_name = {"01": "IVA", "03": "ICA", "04": "INC"}[tax_code]
        if percent < 0 or percent > 100:
            raise ValueError("Tax rate is outside the supported range")
        line: dict[str, Any] = {
            "description": str(item.get("item_description") or item.get("item_name") or "ITFlow service")[:200],
            "invoiced_quantity": _number(qty),
            "line_extension_amount": _number(subtotal),
            "price_amount": _number(price),
            "unit_measure": {"code": "94"},
        }
        tax_amount = _money(item.get("item_tax"), "invoice line tax")
        if percent <= 0:
            raise ValueError(f"Taxable ITFlow profile '{tax_name}' must have a positive rate; zero-rate treatments need a distinct reviewed classification")
        expected_tax = (subtotal * percent / Decimal("100")).quantize(_CENT, rounding=ROUND_HALF_UP)
        if tax_amount != expected_tax:
            raise ValueError(f"Tax amount for '{tax_name}' does not match its explicit rate; review the invoice before issuing")
        line["tax_totals"] = [{"tax_code": tax_code, "tax_name": canonical_tax_name, "percent": _number(percent),
                               "taxable_amount": _number(subtotal), "tax_amount": _number(tax_amount)}]
        key = (tax_code, percent)
        agg = tax_totals.setdefault(key, {"tax_code": tax_code, "tax_name": canonical_tax_name, "percent": percent,
                                           "taxable_amount": Decimal("0.00"), "tax_amount": Decimal("0.00")})
        agg["taxable_amount"] += subtotal
        agg["tax_amount"] += tax_amount
        lines.append(line)
        item_id = int(item.get("item_id") or 0)
        if document_type in (4, 5) and (item_id < 1 or item_id in source_line_map):
            raise ValueError("The source invoice has a missing or duplicate line-item ID; note creation is blocked")
        if item_id > 0:
            source_line_map[item_id] = {"line": line, "quantity": qty, "price": price,
                                        "subtotal": subtotal, "percent": percent}
    subtotal = sum((_money(i.get("item_subtotal"), "invoice line subtotal") for i in items), Decimal("0.00"))
    tax = sum((_money(i.get("item_tax"), "invoice line tax") for i in items), Decimal("0.00"))
    total = _money(invoice.get("invoice_amount") or subtotal + tax, "invoice total")
    if subtotal + tax != total:
        raise ValueError("ITFlow invoice total does not equal its lines and taxes; refusing to issue inconsistent amounts")
    if document_type == 1:
        lines_key = "invoice_lines"
    elif document_type in (4, 5) and allow_issued_source:
        allowed_codes = {"1", "2", "3", "4", "5"} if document_type == 4 else {"3"}
        if str(reason_code or "") not in allowed_codes:
            raise ValueError("This adapter supports credit-note concepts 1-5 and debit-note concept 3 (value adjustment) only")
        source_document_id = int(invoice.get("invoice_jcflow_document_id") or 0)
        if reference_document_id is not None and int(reference_document_id) != source_document_id:
            raise ValueError("Note must reference this invoice's accepted JCFlow document ID")
        reason = reason.strip()
        if not 15 <= len(reason) <= 500:
            raise ValueError("Provide a specific explanation for the fiscal adjustment (15 to 500 characters)")
        if document_type == 4 and str(reason_code) == "2":
            if note_lines:
                raise ValueError("A full-annulment credit note uses the original invoice lines; do not submit a separate line selection")
            note_source_lines = lines
        else:
            if not note_lines:
                raise ValueError("Select at least one original invoice line and its adjusted quantity and unit price")
            note_source_lines = []
            seen_items: set[int] = set()
            tax_totals = {}
            for adjustment in note_lines:
                if not isinstance(adjustment, dict):
                    raise ValueError("Each note line must identify an original invoice line")
                item_id = int(adjustment.get("source_item_id") or 0)
                source = source_line_map.get(item_id)
                if not source or item_id in seen_items:
                    raise ValueError("Each selected note line must reference a distinct line on this invoice")
                seen_items.add(item_id)
                try:
                    quantity = Decimal(str(adjustment.get("quantity") or "0"))
                except (InvalidOperation, ValueError):
                    raise ValueError("Invalid note quantity") from None
                if not quantity.is_finite():
                    raise ValueError("Note quantity must be finite")
                price = _money(adjustment.get("price_amount"), "note unit price")
                if quantity <= 0 or price <= 0:
                    raise ValueError("Note quantities and unit prices must be greater than zero")
                if document_type == 4 and (quantity > source["quantity"] or price > source["price"]):
                    raise ValueError("A credit note line cannot exceed the quantity or unit price on the source invoice")
                line_subtotal = _money(quantity * price, "note line subtotal")
                original = source["line"]
                tax_profile = original["tax_totals"][0]
                line_tax = _money(line_subtotal * source["percent"] / Decimal("100"), "note line tax")
                adjusted = dict(original)
                adjusted.update({"invoiced_quantity": _number(quantity), "price_amount": _number(price),
                                 "line_extension_amount": _number(line_subtotal)})
                adjusted["tax_totals"] = [dict(tax_profile, taxable_amount=_number(line_subtotal), tax_amount=_number(line_tax))]
                note_source_lines.append(adjusted)
                key = (tax_profile["tax_code"], source["percent"])
                agg = tax_totals.setdefault(key, {"tax_code": tax_profile["tax_code"], "tax_name": tax_profile["tax_name"],
                    "percent": source["percent"], "taxable_amount": Decimal("0.00"), "tax_amount": Decimal("0.00")})
                agg["taxable_amount"] += line_subtotal
                agg["tax_amount"] += line_tax
        lines_key = "credit_note_lines" if document_type == 4 else "debit_note_lines"
        lines = note_source_lines
        subtotal = sum((_money(line["line_extension_amount"], "note line subtotal") for line in lines), Decimal("0.00"))
        tax = sum((_money(tax_line["tax_amount"], "note line tax") for line in lines for tax_line in line.get("tax_totals", [])), Decimal("0.00"))
        total = subtotal + tax
    else:
        raise ValueError("Only ordinary invoices and referenced JCFlow adjustment notes are supported")
    payload: dict[str, Any] = {
        "id_tipo_documento": document_type,
        "transmit": True,
        # Use the documented synchronous response shape. JCFlow's fast/202
        # example omits id_empresa, but its status and artifact endpoints
        # require that company ID. The full issuance response can include the
        # bound ID and is persisted before polling; do not depend on the
        # undocumented shape of GET /api-keys/test to discover it.
        "async": False,
        "customer": {"identification_number": tax_id,
                     "name": str(customer.get("client_name") or "").strip(),
                     "email": contact["contact_email"],
                     "type_document_identification": {"code": dian_document_type},
                     "type_organization": {"code": dian_organization_type},
                     "municipality": {"code": municipality_code,
                                      "name": str(primary_location.get("location_city") or "").strip()}},
        lines_key: lines,
        "legal_monetary_totals": {"line_extension_amount": _number(subtotal),
                                   "tax_exclusive_amount": _number(subtotal),
                                   "tax_inclusive_amount": _number(total),
                                   "payable_amount": _number(total)},
        "notes": str(invoice.get("invoice_scope") or invoice.get("invoice_note") or "")[:1000],
    }
    if document_type in (4, 5):
        payload["id_documento_referencia"] = int(invoice["invoice_jcflow_document_id"])
        payload["id_concepto_nota"] = str(reason_code)
        payload["notes"] = reason
    address = str(primary_location.get("location_address") or "").strip()
    if address:
        payload["customer"]["address"] = address
    if tax_totals:
        payload["tax_totals"] = [dict(v, percent=_number(v["percent"]),
                                      taxable_amount=_number(v["taxable_amount"]),
                                      tax_amount=_number(v["tax_amount"])) for v in tax_totals.values()]
    return payload, invoice


async def issue_itflow_invoice(config: Config, state: ServerState, invoice_id: int,
                               document_type: int, confirm_issue: bool,
                               authorized_client_id: int | None, environment: str = "test",
                               reference_document_id: int | None = None,
                               reason_code: str | None = None,
                               reason: str = "", operation_reference: str = "",
                               note_lines: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    if document_type not in (1, 4, 5):
        raise ValueError("JCFlow supports invoices, credit notes and debit notes")
    if confirm_issue:
        _require_production_release(config, environment)
    api_key, _company_id, _dian_environment = _credentials(config, environment)
    if document_type in (4, 5):
        allowed_codes = {"1", "2", "3", "4", "5"} if document_type == 4 else {"3"}
        if str(reason_code or "") not in allowed_codes:
            raise ValueError("This adapter supports credit-note concepts 1-5 and debit-note concept 3 (value adjustment) only")
        reason = reason.strip()
        if not 15 <= len(reason) <= 500:
            raise ValueError("Provide the specific fiscal adjustment reason (15 to 500 characters)")
        operation_reference = operation_reference.strip()
        if not operation_reference or len(operation_reference) > 48 or not all(c.isalnum() or c in "._-" for c in operation_reference):
            raise ValueError("Provide an operation reference (1-48 letters, numbers, dots, underscores or hyphens) so retries remain idempotent")
        # Refresh the source status before allowing a fiscal note. This checks
        # the original JCFlow document and reconciles its state with ITFlow.
        source_status = await check_itflow_invoice_status(config, state, invoice_id, environment, 1)
        if int(source_status.get("state_code") or 0) != 2:
            raise ValueError("The source invoice is not currently accepted by DIAN; no adjustment note was prepared")
    payload, invoice = await _draft_payload(config, state, invoice_id, document_type, authorized_client_id,
                                           reference_document_id, reason_code,
                                           allow_issued_source=(document_type in (4, 5)),
                                           note_lines=note_lines, reason=reason)
    if document_type in (4, 5):
        source_document_id = int(invoice.get("invoice_jcflow_document_id") or 0)
        if reference_document_id is not None and int(reference_document_id) != source_document_id:
            raise ValueError("The requested reference does not match the invoice's accepted JCFlow document")
        payload["id_documento_referencia"] = source_document_id
        payload["id_concepto_nota"] = str(reason_code)
        payload["notes"] = reason
    reference = (f"ITFLOW-{invoice_id}-{document_type}-{environment.upper()}-{operation_reference}"
                 if document_type in (4, 5) else f"ITFLOW-{invoice_id}-{document_type}-{environment.upper()}")
    payload["referencia_externa"] = reference
    if not confirm_issue:
        return {"preview_only": True, "message": "No se emitió ni transmitió nada. Revisa y confirma explícitamente.",
                "itflow_invoice_id": invoice_id, "itflow_reference": invoice.get("invoice_prefix", "") + str(invoice.get("invoice_number", invoice_id)),
                "customer": payload["customer"], "currency": invoice.get("invoice_currency_code"),
                "amount": invoice.get("invoice_amount"), "fiscal_date": invoice.get("invoice_date"),
                "lines": payload.get("invoice_lines") or payload.get("credit_note_lines") or payload.get("debit_note_lines"),
                "line_count": len(payload[next(iter(set(payload) & {"invoice_lines", "credit_note_lines", "debit_note_lines"}))]),
                "document_type": document_type, "environment": environment}

    serialized = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(serialized.encode()).hexdigest()
    # Atomically claim the fiscal operation before contacting JCFlow. The key
    # is persisted with the operation so a crash/restart cannot mint a fresh
    # idempotency token for the same legal document.
    db = _db(config)
    try:
        db.execute("BEGIN IMMEDIATE")
        table = "jcflow_note_issuances" if document_type in (4, 5) else "jcflow_issuances"
        if table == "jcflow_note_issuances":
            previous = db.execute("SELECT operation_reference,request_json,state FROM jcflow_note_issuances WHERE invoice_id=? AND environment=? AND document_type=4 AND operation_reference<>? AND state NOT IN ('rejected','failed')",
                                  (invoice_id, environment, operation_reference)).fetchall()
            previous_credit_total = Decimal("0.00")
            for previous_ref, previous_payload, previous_state in previous:
                try:
                    previous_data = json.loads(previous_payload or "{}")
                    if str(previous_data.get("id_concepto_nota")) == "2":
                        raise ValueError("A DIAN annulment credit note already exists for this invoice; do not issue another")
                    previous_credit_total += Decimal(str((previous_data.get("legal_monetary_totals") or {}).get("payable_amount") or 0))
                except (json.JSONDecodeError, InvalidOperation):
                    previous_credit_total = _money(invoice.get("invoice_amount"), "invoice total")
            if document_type == 4 and previous_credit_total + _money(payload["legal_monetary_totals"]["payable_amount"], "credit note total") > _money(invoice.get("invoice_amount"), "invoice total"):
                raise ValueError("Credit note total would exceed the source invoice total after previous pending/accepted credit notes")
            row = db.execute("SELECT payload_hash,state,response_json,idempotency_key FROM jcflow_note_issuances WHERE invoice_id=? AND environment=? AND document_type=? AND operation_reference=?",
                             (invoice_id, environment, document_type, operation_reference)).fetchone()
        else:
            row = db.execute("SELECT payload_hash,state,response_json,idempotency_key FROM jcflow_issuances WHERE invoice_id=? AND environment=? AND document_type=?",
                             (invoice_id, environment, document_type)).fetchone()
        if row:
            if row[0] != digest:
                raise ValueError("This ITFlow invoice already has a JCFlow submission with different content; check its JCFlow status before any action")
            if row[1] == "accepted":
                return {"already_issued": True, "result": json.loads(row[2] or "{}")}
            raise ValueError("This fiscal operation already has a JCFlow submission record. Check its status; never submit it again automatically, including after rejection.")
        else:
            idempotency_key = str(uuid.uuid4())
            if table == "jcflow_note_issuances":
                db.execute("INSERT INTO jcflow_note_issuances(invoice_id,environment,document_type,operation_reference,reference,payload_hash,request_json,state,updated_at,attempts,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                           (invoice_id, environment, document_type, operation_reference, reference, digest,
                            json.dumps(payload, sort_keys=True), "pending", int(time.time()), 1, idempotency_key))
            else:
                db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,updated_at,attempts,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?)",
                           (invoice_id, environment, document_type, reference, digest, "pending", int(time.time()), 1, idempotency_key))
        db.commit()
        # Freeze the ITFlow draft before the external fiscal side effect. If
        # the process or network fails after this point, operators must check
        # JCFlow by its idempotency key/reference before editing or retrying.
        itflow = await state.get_client()
        if document_type == 1:
            lock_result = await itflow.post("invoices", "jcflow_lock", {
                "invoice_id": invoice_id,
                "client_id": int(invoice["invoice_client_id"]),
                "environment": environment,
            })
            if str(lock_result.get("success", "")).lower() != "true":
                raise ValueError(f"ITFlow could not lock the invoice for JCFlow issuance: {lock_result.get('message', lock_result)}")
        async with httpx.AsyncClient(timeout=60) as http:
            response = await http.post(f"{JCFLOW_BASE}/facturacion", headers={
                "X-Api-Key": api_key,
                "Idempotency-Key": idempotency_key,
                "Content-Type": "application/json",
            }, json=payload)
        response.raise_for_status()
        result = response.json()
        if result.get("success") is not True:
            if table == "jcflow_note_issuances":
                db.execute("UPDATE jcflow_note_issuances SET state='rejected',response_json=?,updated_at=? WHERE invoice_id=? AND environment=? AND document_type=? AND operation_reference=?",
                           (json.dumps(result), int(time.time()), invoice_id, environment, document_type, operation_reference))
            else:
                db.execute("UPDATE jcflow_issuances SET state='rejected',response_json=?,updated_at=? WHERE invoice_id=? AND environment=? AND document_type=?",
                           (json.dumps(result), int(time.time()), invoice_id, environment, document_type))
            db.commit()
            raise ValueError(f"JCFlow rejected the invoice: {result.get('message', result)}")
        if table == "jcflow_note_issuances":
            db.execute("UPDATE jcflow_note_issuances SET state='submitted',response_json=?,updated_at=? WHERE invoice_id=? AND environment=? AND document_type=? AND operation_reference=?",
                       (json.dumps(result), int(time.time()), invoice_id, environment, document_type, operation_reference))
        else:
            db.execute("UPDATE jcflow_issuances SET state='submitted',response_json=?,updated_at=? WHERE invoice_id=? AND environment=? AND document_type=?",
                       (json.dumps(result), int(time.time()), invoice_id, environment, document_type))
        db.commit()
    finally:
        db.close()

    jcdata = result.get("data") or {}
    # JCFlow's synchronous endpoint wraps the document in data.documento;
    # the documented fast/202 response instead puts id_documento, prefix,
    # number, CUFE and QR at the top level. Accept both contracts.
    doc = jcdata.get("documento") or result.get("documento") or {}
    if not doc and result.get("id_documento"):
        doc = {
            "id": result.get("id_documento"),
            "id_empresa": result.get("id_empresa"),
            "prefijo": result.get("prefijo"),
            "numero": result.get("numero"),
            "cufe": result.get("cufe"),
            "cude": result.get("cude"),
            "cuds": result.get("cuds"),
            "qr_url": result.get("qr_url"),
            "id_estado_documento": result.get("id_estado_documento"),
            "estado_validacion": result.get("estado") or result.get("estado_validacion"),
            "fecha_emision": result.get("fecha_emision"),
            "dian_track_id": result.get("dian_track_id"),
        }
    document_id = doc.get("id") or jcdata.get("id_documento") or result.get("id_documento")
    sync_message = None
    if document_id and document_type == 1:
        state_code = int(doc.get("id_estado_documento") or jcdata.get("id_estado_documento") or 3)
        if state_code not in (1, 2, 3, 4, 5, 6):
            state_code = 3
        fiscal_status = (doc.get("estado_validacion") or jcdata.get("estado") or
                         ("Aceptada por DIAN" if state_code == 2 else "Recibida por JCFlow; validación DIAN pendiente"))
        try:
            sync = await itflow.post("invoices", "jcflow_sync", {
                "invoice_id": invoice_id,
                "client_id": int(invoice["invoice_client_id"]),
                "environment": environment,
                "jcflow_document_id": int(document_id),
                "state_code": state_code,
                "prefix": doc.get("prefijo") or jcdata.get("prefijo") or "",
                "number": doc.get("numero") or jcdata.get("numero") or "",
                "fiscal_id": doc.get("cufe") or jcdata.get("cufe") or doc.get("cude") or jcdata.get("cude") or "",
                "fiscal_scheme": doc.get("cufe_scheme") or jcdata.get("cufe_scheme") or "CUFE",
                "qr_url": doc.get("qr_url") or jcdata.get("qr_url") or "",
                "fiscal_status": fiscal_status,
                "dian_track_id": doc.get("dian_track_id") or jcdata.get("dian_track_id") or "",
                "issued_at": doc.get("fecha_emision") or jcdata.get("fecha_emision") or "",
                "fiscal_response": json.dumps({"state_code": state_code, "submission": True}, ensure_ascii=False),
            })
            if str(sync.get("success", "")).lower() != "true":
                sync_message = str(sync.get("message") or "ITFlow did not confirm the fiscal record")[:300]
        except Exception as exc:
            # JCFlow already received the request. Report reconciliation as
            # pending; never turn this into an invitation to submit again.
            sync_message = str(exc)[:300]
    elif document_id and document_type in (4, 5):
        state_code = int(doc.get("id_estado_documento") or jcdata.get("id_estado_documento") or 3)
        try:
            sync = await _sync_note_to_itflow(
                state, invoice_id, int(invoice["invoice_client_id"]), environment,
                document_type, operation_reference, int(invoice.get("invoice_jcflow_document_id") or 0),
                int(document_id), state_code, doc, result,
                reason_code=str(reason_code), reason=reason,
            )
            if str(sync.get("success", "")).lower() != "true":
                sync_message = str(sync.get("message") or "ITFlow did not confirm the JCFlow note")[:300]
        except Exception as exc:
            # The fiscal submission succeeded. Keep the SQLite recovery record
            # and surface reconciliation as pending; never resubmit the note.
            sync_message = str(exc)[:300]
    return {"submitted": True, "status": jcdata.get("estado") or result.get("estado") or "submitted",
            "itflow_invoice_id": invoice_id, "jcflow_document_id": document_id,
            "cufe": jcdata.get("cufe") or result.get("cufe") or doc.get("cufe"),
            "reference": reference, "environment": environment,
            "itflow_locked": document_type == 1, "itflow_sync_pending": bool(sync_message),
            "operation_reference": operation_reference or None,
            "itflow_sync_message": sync_message,
            "message": ("JCFlow received this adjustment note. Its fiscal number is stored separately from the source invoice. Poll status to refresh it; do not submit it again."
                        if document_type in (4, 5) else
                        "JCFlow received this invoice. Its fiscal status was recorded in ITFlow when available; poll status to refresh it. Do not submit it again.")}


async def check_itflow_invoice_status(config: Config, state: ServerState, invoice_id: int,
                                      environment: str = "test", document_type: int = 1,
                                      operation_reference: str = "") -> dict[str, Any]:
    """Poll once per fiscal operation, serializing manual and scheduled checks."""
    key = (int(invoice_id), environment, int(document_type),
           "" if int(document_type) in (4, 5) else operation_reference or "")
    lock = await _status_lock_acquire(key)
    try:
        return await _check_itflow_invoice_status_unlocked(
            config, state, invoice_id, environment, document_type, operation_reference
        )
    finally:
        await _status_lock_release(key, lock)


async def _check_itflow_invoice_status_unlocked(config: Config, state: ServerState, invoice_id: int,
                                                environment: str = "test", document_type: int = 1,
                                                operation_reference: str = "") -> dict[str, Any]:
    """Poll JCFlow, persist status and artifacts, then reconcile accepted invoices into ITFlow."""
    api_key, legacy_company_id, dian_environment = _credentials(config, environment)
    db = _db(config)
    try:
        if document_type in (4, 5):
            if operation_reference:
                row = db.execute("SELECT state,response_json,operation_reference,request_json FROM jcflow_note_issuances WHERE invoice_id=? AND environment=? AND document_type=? AND operation_reference=?",
                                 (invoice_id, environment, document_type, operation_reference)).fetchone()
            else:
                note_rows = db.execute("SELECT state,response_json,operation_reference,request_json FROM jcflow_note_issuances WHERE invoice_id=? AND environment=? AND document_type=? ORDER BY updated_at DESC LIMIT 2",
                                       (invoice_id, environment, document_type)).fetchall()
                if len(note_rows) > 1:
                    raise ValueError("This invoice has multiple JCFlow notes; provide operation_reference to choose one")
                row = note_rows[0] if note_rows else None
            table = "jcflow_note_issuances"
            operation_reference = row[2] if row else operation_reference
            note_request = json.loads(row[3] or "{}") if row else {}
        else:
            row = db.execute("SELECT state,response_json,'' FROM jcflow_issuances WHERE invoice_id=? AND environment=? AND document_type=?",
                             (invoice_id, environment, document_type)).fetchone()
            table = "jcflow_issuances"
            note_request = {}
        if not row:
            raise ValueError("No JCFlow submission exists for this ITFlow invoice")
        stored = json.loads(row[1] or "{}")
        submission = stored.get("submission") or stored
        data = submission.get("data") or {}
        document = data.get("documento") or submission.get("documento") or {}
        document_id = document.get("id") or data.get("id_documento") or submission.get("id_documento")
        if not document_id:
            raise ValueError("JCFlow accepted the request but returned no document ID; check JCFlow by external reference before any retry")
        company_id = (document.get("id_empresa") or data.get("id_empresa") or
                      submission.get("id_empresa") or legacy_company_id)
        async with httpx.AsyncClient(timeout=30) as http:
            if not str(company_id or "").isdigit() or int(company_id) <= 0:
                company_id = await _company_id_for_key(http, api_key)
            company_id = int(company_id)
            response = await http.get(f"{JCFLOW_BASE}/facturacion/{document_id}/status", params={
                "id_empresa": company_id,
                "ambiente": dian_environment,
                "check_dian": "true",
            }, headers={"X-Api-Key": api_key})
            response.raise_for_status()
            status_result = response.json()
            if status_result.get("success") is not True:
                raise ValueError(f"JCFlow status lookup failed: {status_result.get('message', status_result)}")
            status = status_result.get("data") or {}
            merged = {"submission": stored, "status": status_result}
            artifact_files: dict[str, str] = stored.get("artifacts", {}) if isinstance(stored.get("artifacts"), dict) else {}
            state_code = int(status.get("id_estado_documento") or 0)
            invoice = None
            itflow = None
            if state_code == 2:
                artifact_dir = Path(config.jcflow_artifacts_path)
                artifact_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
                os.chmod(artifact_dir, 0o700)
                itflow = await state.get_client()
                invoices = _data(await itflow.read("invoices", {"invoice_id": invoice_id}), "invoice lookup")
                if len(invoices) != 1:
                    raise ValueError("JCFlow accepted the invoice, but it could not be reconciled to the ITFlow invoice")
                invoice = invoices[0]
                client_id = int(invoice["invoice_client_id"])
                for suffix, endpoint in (("pdf", "pdf"), ("xml", "attached-document")):
                    # Polling is retried after transient upload or DB failures.
                    # Reuse a file ID saved after a prior successful upload.
                    if artifact_files.get(f"itflow_{suffix}_file_id"):
                        continue
                    artifact = await http.get(f"{JCFLOW_BASE}/facturacion/{document_id}/{endpoint}", params={
                        "id_empresa": company_id,
                        "ambiente": dian_environment,
                    }, headers={"X-Api-Key": api_key})
                    artifact.raise_for_status()
                    if not artifact.content:
                        continue
                    _validate_fiscal_artifact(suffix, artifact.content)
                    doc_label = "credit-note" if document_type == 4 else "debit-note" if document_type == 5 else "invoice"
                    target = artifact_dir / f"jcflow-{doc_label}-{invoice_id}-{document_id}.{suffix}"
                    target.write_bytes(artifact.content)
                    os.chmod(target, 0o600)
                    artifact_files[suffix] = target.name
                    upload_name = f"JCFlow-{doc_label}-{invoice_id}-{document_id}.{suffix}"
                    uploaded = await itflow.post("files", "create", {
                        "client_id": client_id,
                        "file_name": upload_name,
                    "file_description": f"JCFlow DIAN {doc_label} for ITFlow invoice {invoice_id}",
                        "file_data": base64.b64encode(artifact.content).decode("ascii"),
                    })
                    if str(uploaded.get("success", "")).lower() != "true":
                        raise ValueError(f"JCFlow returned {suffix.upper()}, but ITFlow failed to store it: {uploaded.get('message', uploaded)}")
                    artifact_files[f"itflow_{suffix}_file_id"] = (uploaded.get("data") or [{}])[0].get("insert_id")
                    # Checkpoint each attachment so a retry does not create a
                    # second copy if the other artifact or invoice sync fails.
                    checkpoint = {"submission": submission, "status": status_result, "artifacts": artifact_files}
                    if table == "jcflow_note_issuances":
                        db.execute("UPDATE jcflow_note_issuances SET response_json=?,updated_at=? WHERE invoice_id=? AND environment=? AND document_type=? AND operation_reference=?",
                                   (json.dumps(checkpoint), int(time.time()), invoice_id, environment, document_type, operation_reference))
                    else:
                        db.execute("UPDATE jcflow_issuances SET response_json=?,updated_at=? WHERE invoice_id=? AND environment=? AND document_type=?",
                                   (json.dumps(checkpoint), int(time.time()), invoice_id, environment, document_type))
                    db.commit()
                merged["artifacts"] = artifact_files
            if itflow is None:
                itflow = await state.get_client()
                invoices = _data(await itflow.read("invoices", {"invoice_id": invoice_id}), "invoice lookup")
                if len(invoices) != 1:
                    raise ValueError("JCFlow status was retrieved, but its ITFlow invoice could not be found")
                invoice = invoices[0]
            elif invoice is None:
                invoices = _data(await itflow.read("invoices", {"invoice_id": invoice_id}), "invoice lookup")
                if len(invoices) != 1:
                    raise ValueError("JCFlow status was retrieved, but its ITFlow invoice could not be found")
                invoice = invoices[0]
            fiscal_id = (status.get("cufe") or status.get("cude") or status.get("cuds") or
                         data.get("cufe") or data.get("cude") or data.get("cuds") or
                         document.get("cufe") or document.get("cude") or document.get("cuds") or
                         submission.get("cufe") or submission.get("cude") or submission.get("cuds"))
            dian_response = status.get("dian_response") if isinstance(status.get("dian_response"), dict) else {}
            concise_response = {
                "state_code": state_code,
                "estado": status.get("estado"),
                "statusCode": dian_response.get("statusCode"),
                "statusDescription": dian_response.get("statusDescription"),
                "errors": dian_response.get("errors", status.get("errors", [])),
                "dian_track_id": status.get("dian_track_id") or document.get("dian_track_id") or submission.get("dian_track_id"),
            }
            sync_result = {"success": "true"}
            if document_type == 1:
                sync_result = await itflow.post("invoices", "jcflow_sync", {
                "invoice_id": invoice_id,
                "client_id": int(invoice["invoice_client_id"]),
                "environment": environment,
                "jcflow_document_id": int(document_id),
                "state_code": state_code,
                "prefix": status.get("prefijo") or document.get("prefijo") or submission.get("prefijo") or "",
                "number": status.get("numero") or document.get("numero") or submission.get("numero") or "",
                "fiscal_id": fiscal_id or "",
                "fiscal_scheme": status.get("cufe_scheme") or data.get("cufe_scheme") or submission.get("cufe_scheme") or ("CUDS" if document_type == 10 else "CUDE" if document_type in (4, 5, 12, 15) else "CUFE"),
                "qr_url": status.get("qr_url") or document.get("qr_url") or data.get("qr_url") or submission.get("qr_url") or "",
                "fiscal_status": status.get("estado") or f"Estado {state_code or 'desconocido'}",
                "dian_track_id": concise_response["dian_track_id"] or "",
                "issued_at": status.get("fecha_emision") or document.get("fecha_emision") or submission.get("fecha_emision") or "",
                "pdf_file_id": artifact_files.get("itflow_pdf_file_id") or "",
                "xml_file_id": artifact_files.get("itflow_xml_file_id") or "",
                "fiscal_response": json.dumps(concise_response, ensure_ascii=False),
                })
            else:
                sync_result = await _sync_note_to_itflow(
                    state, invoice_id, int(invoice["invoice_client_id"]), environment,
                    document_type, operation_reference, int(invoice.get("invoice_jcflow_document_id") or 0),
                    int(document_id), state_code, status, status_result, artifact_files,
                    reason_code=str(note_request.get("id_concepto_nota") or ""),
                    reason=str(note_request.get("notes") or ""),
                )
            if str(sync_result.get("success", "")).lower() != "true":
                raise ValueError(f"JCFlow status retrieved but fiscal data was not saved into the ITFlow invoice: {sync_result.get('message', sync_result)}")
            merged["itflow_reconciled"] = state_code == 2
            merged_json = json.dumps(merged)
            if table == "jcflow_note_issuances":
                db.execute("UPDATE jcflow_note_issuances SET state=?,response_json=?,updated_at=? WHERE invoice_id=? AND environment=? AND document_type=? AND operation_reference=?",
                           ("accepted" if state_code == 2 else f"status_{state_code or 'unknown'}",
                            merged_json, int(time.time()), invoice_id, environment, document_type, operation_reference))
            else:
                db.execute("UPDATE jcflow_issuances SET state=?,response_json=?,updated_at=? WHERE invoice_id=? AND environment=? AND document_type=?",
                           ("accepted" if state_code == 2 else f"status_{state_code or 'unknown'}",
                            merged_json, int(time.time()), invoice_id, environment, document_type))
            db.commit()
            return {"itflow_invoice_id": invoice_id, "jcflow_document_id": document_id,
                    "state_code": state_code, "state": status.get("estado"),
                    "cufe": status.get("cufe") or data.get("cufe") or document.get("cufe") or submission.get("cufe"),
                    "prefix": status.get("prefijo") or document.get("prefijo") or submission.get("prefijo"),
                    "number": status.get("numero") or document.get("numero") or submission.get("numero"),
                    "artifacts": artifact_files, "environment": environment,
                    "operation_reference": operation_reference or None,
                    "itflow_reconciled": bool(merged.get("itflow_reconciled"))}
    finally:
        db.close()
