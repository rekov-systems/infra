"""JCFlow support-document issuance linked to an ITFlow company expense.

JCFlow's public support-document contract does not document an idempotency
header. This module therefore persists a one-shot claim before sending and
never retries an ambiguous submission automatically.
"""

from __future__ import annotations

import base64
import hashlib
import json
import sqlite3
import time
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

import httpx

from .config import Config
from .jcflow import (JCFLOW_BASE, _credentials, _data, _db, _number,
    _require_production_release, _status_lock_acquire, _status_lock_release)
from .server import ServerState

_CENT = Decimal("0.01")
_DOC_TYPES = {"13", "22", "31", "41"}
_WITHHOLDING_TYPES = {"05", "07"}
_PAYMENT_FORMS = {"1", "2"}
_PAYMENT_METHODS = {"10", "42", "48"}


async def _download_support_artifacts(api_key: str, document_id: int) -> tuple[dict[str, str], list[str]]:
    """Download only signed JCFlow support-document files with strict type/size checks."""
    encoded: dict[str, str] = {}
    pending: list[str] = []
    async with httpx.AsyncClient(timeout=45) as http:
        for kind, endpoint in (("pdf", "pdf"), ("xml", "xml")):
            try:
                response = await http.get(
                    f"{JCFLOW_BASE}/documentos-soporte/{int(document_id)}/{endpoint}",
                    headers={"X-Api-Key": api_key},
                )
                response.raise_for_status()
                content = response.content
                if not content or len(content) > 10 * 1024 * 1024:
                    raise ValueError("empty or over the 10 MiB limit")
                if kind == "pdf":
                    if not content.startswith(b"%PDF-"):
                        raise ValueError("JCFlow response is not a PDF")
                else:
                    import xml.etree.ElementTree as ET
                    root = ET.fromstring(content)
                    root_name = root.tag.rsplit("}", 1)[-1]
                    if root_name not in {"AttachedDocument", "Invoice", "CreditNote", "DebitNote"}:
                        raise ValueError("JCFlow response is not a supported fiscal XML")
                encoded[f"{kind}_base64"] = base64.b64encode(content).decode("ascii")
            except Exception:
                pending.append(kind)
    return encoded, pending


def _amount(value: Any, label: str) -> Decimal:
    try:
        result = Decimal(str(value if value not in (None, "") else "0"))
    except (InvalidOperation, ValueError):
        raise ValueError(f"Invalid monetary value for {label}") from None
    if not result.is_finite():
        raise ValueError(f"Invalid monetary value for {label}")
    return result.quantize(_CENT, rounding=ROUND_HALF_UP)


def build_support_document_payload(
    expense: dict[str, Any], vendor: dict[str, Any], *,
    environment: str, payment_form: str, payment_method: str,
    retentions: list[dict[str, Any]] | None = None,
    no_retention_confirmed: bool = False,
) -> dict[str, Any]:
    """Validate reviewed source records and map only documented JCFlow fields."""
    if environment not in {"test", "production"}:
        raise ValueError("Choose the JCFlow test or production environment")
    if payment_form not in _PAYMENT_FORMS or payment_method not in _PAYMENT_METHODS:
        raise ValueError("Choose a payment form and method documented by the JCFlow support-document API")
    if int(expense.get("expense_client_id") or 0) != 0:
        raise ValueError("Only Rekov's own company expenses can create a supplier support document")
    if int(expense.get("expense_vendor_id") or 0) != int(vendor.get("vendor_id") or 0):
        raise ValueError("The selected expense and supplier do not match")
    if expense.get("expense_archived_at") or int(expense.get("expense_refund_of_id") or 0):
        raise ValueError("Archived expenses and refunds cannot create a new support document")
    if str(expense.get("expense_currency_code") or "").upper() != "COP":
        raise ValueError("JCFlow support-document issuance is limited to COP expenses")
    gross = _amount(expense.get("expense_amount"), "expense")
    tax = _amount(expense.get("expense_tax_amount"), "expense tax")
    if gross <= 0:
        raise ValueError("The expense must have a positive amount")
    if tax != 0:
        raise ValueError("This API contract does not document purchase VAT fields; expenses with VAT must be reviewed before issuance")
    try:
        issued = date.fromisoformat(str(expense.get("expense_date") or ""))
    except ValueError:
        raise ValueError("Set a valid expense date before previewing the support document") from None

    if str(vendor.get("vendor_invoice_obligation") or "unknown") != "not_obligated":
        raise ValueError("A reviewed supplier profile marked ‘not obliged to invoice’ is required")
    if not vendor.get("vendor_fiscal_reviewed_at") or not str(vendor.get("vendor_invoice_obligation_basis") or "").strip():
        raise ValueError("Review and record the legal basis for the supplier's invoice-obligation classification first")
    tax_id = str(vendor.get("vendor_tax_id_number") or "").strip()
    document_type = str(vendor.get("vendor_dian_document_type") or "").strip()
    name = str(vendor.get("vendor_name") or "").strip()
    if not tax_id or document_type not in _DOC_TYPES or not name:
        raise ValueError("Complete the supplier name, tax ID and DIAN document type first")
    municipality = str(vendor.get("vendor_dian_municipality_code") or "").strip()
    if municipality and (len(municipality) != 5 or not municipality.isdigit()):
        raise ValueError("The supplier municipality must be a five-digit DANE code")

    lines: list[dict[str, Any]] = [{
        "descripcion": str(expense.get("expense_description") or "").strip()[:500],
        "cantidad": 1,
        "precio_unitario": _number(gross),
    }]
    if not lines[0]["descripcion"]:
        raise ValueError("The expense needs a description")
    reference = str(expense.get("expense_reference") or "").strip()
    if reference:
        lines[0]["codigo"] = reference[:80]

    normalized_retentions: list[dict[str, Any]] = []
    retention_types: set[str] = set()
    for entry in retentions or []:
        kind = str(entry.get("tipo") or "").strip()
        if kind not in _WITHHOLDING_TYPES:
            raise ValueError("Only JCFlow-documented support-document retentions 07 (ReteFuente) and 05 (ReteICA) are supported")
        if kind in retention_types:
            raise ValueError("A support-document line can include each documented withholding type only once")
        retention_types.add(kind)
        try:
            percent = Decimal(str(entry.get("porcentaje") or "0"))
        except (InvalidOperation, ValueError):
            raise ValueError("Invalid monetary value for withholding percentage") from None
        if not percent.is_finite():
            raise ValueError("Invalid monetary value for withholding percentage")
        percent = percent.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)
        base = _amount(entry.get("base"), "withholding base")
        if percent <= 0 or percent > 100 or base <= 0 or base > gross:
            raise ValueError("Each withholding needs a positive percentage and a base within the expense value")
        value = (base * percent / Decimal("100")).quantize(_CENT, rounding=ROUND_HALF_UP)
        normalized_retentions.append({"tipo": kind, "porcentaje": _number(percent),
                                      "base": _number(base), "valor": _number(value)})
    if not normalized_retentions and no_retention_confirmed is not True:
        raise ValueError("Explicitly confirm that no supported withholding applies, or enter the reviewed withholdings")
    if len(normalized_retentions) > 2:
        raise ValueError("A support-document line can include at most the two documented withholding types")
    if normalized_retentions:
        lines[0]["retenciones"] = normalized_retentions

    supplier: dict[str, Any] = {
        "numero_identificacion": tax_id,
        "nombre": name,
        "tipo_documento": document_type,
    }
    for key, field in (("correo", "vendor_email"), ("telefono", "vendor_phone"),
                       ("direccion", "vendor_tax_address"), ("municipio", "vendor_dian_municipality_code"),
                       ("tipo_regimen", "vendor_dian_regime_code")):
        value = str(vendor.get(field) or "").strip()
        if value:
            supplier[key] = value

    payload: dict[str, Any] = {
        "proveedor": supplier,
        "forma_pago": payment_form,
        "metodo_pago": payment_method,
        "fecha_emision": issued.isoformat(),
        "lineas": lines,
        "observaciones": f"Gasto Rekov Ops #{int(expense.get('expense_id') or 0)}" + (f" · {reference}" if reference else ""),
        "transmitir": True,
    }
    return payload


def _ledger(config: Config) -> sqlite3.Connection:
    db = _db(config)
    db.execute("""CREATE TABLE IF NOT EXISTS jcflow_support_issuances (
        expense_id INTEGER NOT NULL, environment TEXT NOT NULL, reference TEXT NOT NULL UNIQUE,
        payload_hash TEXT NOT NULL, state TEXT NOT NULL, response_json TEXT,
        updated_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        request_json TEXT NOT NULL DEFAULT '{}',
        PRIMARY KEY(expense_id, environment))""")
    columns = {row[1] for row in db.execute("PRAGMA table_info(jcflow_support_issuances)")}
    if "request_json" not in columns:
        db.execute("ALTER TABLE jcflow_support_issuances ADD COLUMN request_json TEXT NOT NULL DEFAULT '{}'")
    return db


def _normalize_rule_provenance(value: Any, payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Validate and retain the rule snapshot supplied by the authenticated ITFlow admin UI.

    This metadata is audit-only: JCFlow receives only its documented payload fields.
    """
    if value in (None, []):
        return []
    if not isinstance(value, list) or len(value) > 2:
        raise ValueError("Tax-rule provenance must contain at most two reviewed rules")
    allowed = {
        "rule_id", "rule_key", "rule_version", "rule_type", "withholding_date",
        "base_cop", "rate_percent", "minimum_base_uvt", "minimum_base_cop",
        "applies", "amount_cop", "legal_basis", "source_url", "rule_name",
        "municipality_code", "uvt_cop", "valid_from", "valid_to", "jcflow_support_code",
    }
    supported = {"07": "retefuente", "05": "reteica"}
    normalized: list[dict[str, Any]] = []
    expected: dict[str, tuple[Decimal, Decimal, Decimal]] = {}
    seen_codes: set[str] = set()
    seen_rule_versions: set[tuple[int, int]] = set()
    for item in value:
        if not isinstance(item, dict) or set(item) - allowed:
            raise ValueError("Tax-rule provenance contains an unsupported field")
        try:
            code = {"retefuente": "07", "reteica": "05"}[str(item["rule_type"])]
            rule_id, version = int(item["rule_id"]), int(item["rule_version"])
            base, rate = Decimal(str(item["base_cop"])), Decimal(str(item["rate_percent"]))
            amount, uvt = Decimal(str(item["amount_cop"])), Decimal(str(item["uvt_cop"]))
            minimum_uvt = Decimal(str(item["minimum_base_uvt"]))
            minimum_base = Decimal(str(item["minimum_base_cop"]))
            withholding_date = date.fromisoformat(str(item["withholding_date"]))
            valid_from = date.fromisoformat(str(item["valid_from"]))
            valid_to_raw = str(item.get("valid_to") or "")
            valid_to = date.fromisoformat(valid_to_raw) if valid_to_raw else None
        except (KeyError, TypeError, ValueError, InvalidOperation):
            raise ValueError("Tax-rule provenance is incomplete or invalid") from None
        if code in seen_codes or (rule_id, version) in seen_rule_versions:
            raise ValueError("Tax-rule provenance cannot repeat a retention type or rule version")
        seen_codes.add(code)
        seen_rule_versions.add((rule_id, version))
        if rule_id < 1 or version < 1 or base <= 0 or not (0 < rate <= 100) or uvt <= 0 or minimum_uvt < 0:
            raise ValueError("Tax-rule provenance has invalid identifiers or amounts")
        if not all(v.is_finite() for v in (base, rate, amount, uvt, minimum_uvt, minimum_base)):
            raise ValueError("Tax-rule provenance contains non-finite amounts")
        if minimum_base != (minimum_uvt * uvt).quantize(_CENT, rounding=ROUND_HALF_UP):
            raise ValueError("Tax-rule provenance threshold does not match its UVT snapshot")
        if withholding_date < valid_from or (valid_to and withholding_date > valid_to):
            raise ValueError("Tax-rule provenance was not valid on the recorded withholding date")
        if item.get("jcflow_support_code") not in (None, code):
            raise ValueError("Tax-rule provenance code does not match the supported JCFlow retention type")
        applies = base >= minimum_base
        expected_amount = (base * rate / Decimal("100")).quantize(_CENT, rounding=ROUND_HALF_UP) if applies else Decimal("0.00")
        if item.get("applies") is not applies or amount != expected_amount:
            raise ValueError("Tax-rule provenance calculation does not match its stored inputs")
        municipality = str(item.get("municipality_code") or "")
        if code == "05" and (len(municipality) != 5 or not municipality.isdigit()):
            raise ValueError("ReteICA provenance requires a five-digit DANE municipality")
        if not str(item.get("rule_key") or "").strip() or not str(item.get("legal_basis") or "").strip():
            raise ValueError("Tax-rule provenance must include its rule key and legal basis")
        normalized.append({key: item.get(key) for key in allowed if key in item})
        if applies:
            expected[code] = (base.quantize(_CENT), rate, amount.quantize(_CENT))

    actual: dict[str, tuple[Decimal, Decimal, Decimal]] = {}
    for line in payload.get("lineas", []):
        for retention in line.get("retenciones", []):
            code = str(retention.get("tipo"))
            actual[code] = (_amount(retention.get("base"), "retention base"),
                            Decimal(str(retention.get("porcentaje"))),
                            _amount(retention.get("valor"), "retention amount"))
    if actual != expected:
        raise ValueError("Tax-rule provenance does not match the retentions sent to JCFlow")
    return normalized


def _adjustment_ledger(config: Config) -> sqlite3.Connection:
    db = _ledger(config)
    db.execute("""CREATE TABLE IF NOT EXISTS jcflow_support_adjustments (
        expense_id INTEGER NOT NULL, environment TEXT NOT NULL, reference TEXT NOT NULL UNIQUE,
        payload_hash TEXT NOT NULL, state TEXT NOT NULL, response_json TEXT,
        updated_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(expense_id, environment))""")
    return db


def build_support_adjustment_payload(*, expense_id: int, document_id: int,
                                     concept: str, reason: str) -> dict[str, Any]:
    """Build only the documented full support-document adjustment shape.

    JCFlow's public schema documents `lineas` only for partial value corrections,
    but does not document its line shape. Until JCFlow publishes that schema,
    partial adjustments are deliberately not exposed here.
    """
    if expense_id < 1 or document_id < 1:
        raise ValueError("A linked ITFlow expense and JCFlow support-document ID are required")
    if concept not in {"1", "2"}:
        raise ValueError("Only full reversal concepts 1 and 2 are currently supported; partial price adjustments need JCFlow's documented line schema")
    reason = " ".join(str(reason or "").split())
    if len(reason) < 15 or len(reason) > 500:
        raise ValueError("Enter a specific adjustment reason between 15 and 500 characters")
    return {
        "documento_referencia": document_id,
        "concepto_nota": concept,
        "motivo": reason,
        "transmitir": True,
    }


def _support_original(config: Config, expense_id: int, environment: str) -> tuple[int, dict[str, Any]]:
    db = _ledger(config)
    try:
        row = db.execute("SELECT state,response_json FROM jcflow_support_issuances WHERE expense_id=? AND environment=?",
                         (expense_id, environment)).fetchone()
        if not row:
            raise ValueError("No linked JCFlow support document exists for this expense and environment")
        state, raw = row
        stored = json.loads(raw or "{}")
        submission = stored.get("submission") if isinstance(stored.get("submission"), dict) else stored
        data = submission.get("data") if isinstance(submission.get("data"), dict) else submission
        doc_id = int(data.get("id") or 0)
        status_reply = stored.get("status") if isinstance(stored.get("status"), dict) else {}
        status_data = status_reply.get("data") if isinstance(status_reply.get("data"), dict) else status_reply
        fiscal_status = str(status_data.get("estado_dian") or status_data.get("estado") or data.get("estado_dian") or "").casefold()
        if state != "accepted" or "acept" not in fiscal_status:
            raise ValueError("Refresh the original document status and proceed only after JCFlow confirms DIAN acceptance")
        if doc_id < 1:
            raise ValueError("The accepted source document has no JCFlow ID; reconcile it before requesting an adjustment")
        return doc_id, stored
    finally:
        db.close()


async def preview_support_adjustment(config: Config, expense_id: int, environment: str,
                                    concept: str, reason: str) -> dict[str, Any]:
    _credentials(config, environment)
    document_id, _ = _support_original(config, expense_id, environment)
    payload = build_support_adjustment_payload(expense_id=expense_id, document_id=document_id,
                                               concept=concept, reason=reason)
    return {"preview_only": True, "expense_id": expense_id, "environment": environment,
            "source_jcflow_document_id": document_id,
            "concept_label": "Devolución o anulación" if concept == "1" else "Anulación por no cobro",
            "payload": payload,
            "warning": "JCFlow's published endpoint does not document idempotency for this route. After confirmation, any uncertain result must be reconciled in JCFlow and will never be resubmitted automatically."}


async def issue_support_adjustment(config: Config, expense_id: int, environment: str,
                                   concept: str, reason: str, *, confirm_issue: bool) -> dict[str, Any]:
    if confirm_issue is not True:
        return await preview_support_adjustment(config, expense_id, environment, concept, reason)
    _require_production_release(config, environment)
    api_key, _, _ = _credentials(config, environment)
    document_id, _ = _support_original(config, expense_id, environment)
    payload = build_support_adjustment_payload(expense_id=expense_id, document_id=document_id,
                                               concept=concept, reason=reason)
    payload_hash = hashlib.sha256(json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False,
    ).encode()).hexdigest()
    reference = f"REKOV-EXPENSE-ADJUSTMENT-{expense_id}-{environment.upper()}"
    db = _adjustment_ledger(config)
    try:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM jcflow_support_adjustments WHERE expense_id=? AND environment=?",
                      (expense_id, environment)).fetchone():
            raise ValueError("An adjustment attempt already exists for this source document. Check JCFlow and the local adjustment history; resubmission is disabled because this endpoint publishes no idempotency key.")
        initial = {"source_jcflow_document_id": document_id, "request": payload}
        db.execute("INSERT INTO jcflow_support_adjustments(expense_id,environment,reference,payload_hash,state,response_json,updated_at,attempts) VALUES(?,?,?,?,?,?,?,?)",
                   (expense_id, environment, reference, payload_hash, "pending",
                    json.dumps(initial, ensure_ascii=False), int(time.time()), 1))
        db.commit()
    finally:
        db.close()

    try:
        async with httpx.AsyncClient(timeout=60) as http:
            response = await http.post(f"{JCFLOW_BASE}/documentos-soporte/{document_id}/nota-ajuste",
                headers={"X-Api-Key": api_key, "Content-Type": "application/json"}, json=payload)
        response.raise_for_status()
        result = response.json()
    except Exception as exc:
        _save_support_adjustment(config, expense_id, environment, "uncertain", {
            "source_jcflow_document_id": document_id, "request": payload, "message": str(exc)[:500]})
        raise ValueError("JCFlow's adjustment result is unknown. The request is locked; reconcile it in JCFlow before any further action.") from None
    if not isinstance(result, dict) or result.get("success") is not True:
        _save_support_adjustment(config, expense_id, environment, "rejected", {
            "source_jcflow_document_id": document_id,
            "request": payload,
            "submission": result if isinstance(result, dict) else {"message": "Invalid JCFlow response"}})
        raise ValueError(f"JCFlow did not confirm the adjustment: {(result or {}).get('message', 'invalid response')}")
    _save_support_adjustment(config, expense_id, environment, "submitted", {
        "source_jcflow_document_id": document_id, "request": payload, "submission": result})
    data = result.get("data") if isinstance(result.get("data"), dict) else {}
    return {"expense_id": expense_id, "environment": environment, "source_jcflow_document_id": document_id,
            "jcflow_adjustment_id": data.get("id"), "prefix": data.get("prefijo"), "number": data.get("numero"),
            "fiscal_id": data.get("cuds") or data.get("cufe") or data.get("cude"),
            "dian_status": data.get("estado_dian") or data.get("estado"), "response": result,
            "message": "JCFlow accepted the adjustment request. Verify its DIAN state in JCFlow; this endpoint does not document a status route for adjustment notes."}


def _save_support_adjustment(config: Config, expense_id: int, environment: str,
                             state: str, response: dict[str, Any]) -> None:
    db = _adjustment_ledger(config)
    try:
        db.execute("UPDATE jcflow_support_adjustments SET state=?,response_json=?,updated_at=? WHERE expense_id=? AND environment=?",
                   (state, json.dumps(response, ensure_ascii=False), int(time.time()), expense_id, environment))
        db.commit()
    finally:
        db.close()


def list_support_adjustments(config: Config, expense_id: int | None = None,
                             environment: str | None = None) -> list[dict[str, Any]]:
    db = _adjustment_ledger(config)
    try:
        clauses: list[str] = []
        params: list[Any] = []
        if expense_id is not None:
            clauses.append("expense_id=?")
            params.append(int(expense_id))
        if environment:
            if environment not in {"test", "production"}:
                raise ValueError("JCFlow environment must be 'test' or 'production'")
            clauses.append("environment=?")
            params.append(environment)
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        rows = db.execute("SELECT expense_id,environment,reference,state,response_json,updated_at FROM jcflow_support_adjustments" + where + " ORDER BY updated_at DESC LIMIT 250", params).fetchall()
        output = []
        for expense, env, reference, state, raw, updated in rows:
            result = json.loads(raw or "{}")
            submission = result.get("submission") if isinstance(result.get("submission"), dict) else result
            data = submission.get("data") if isinstance(submission.get("data"), dict) else submission
            request_payload = result.get("request") if isinstance(result.get("request"), dict) else {}
            output.append({"expense_id": expense, "environment": env, "reference": reference,
                "state": state, "updated_at": updated, "source_jcflow_document_id": result.get("source_jcflow_document_id"),
                "concept": request_payload.get("concepto_nota"), "reason": request_payload.get("motivo"),
                "jcflow_adjustment_id": data.get("id"), "prefix": data.get("prefijo"),
                "number": data.get("numero"), "fiscal_id": data.get("cuds") or data.get("cufe") or data.get("cude"),
                "status": data.get("estado_dian") or data.get("estado"), "message": result.get("message")})
        return output
    finally:
        db.close()


async def _source_records(state: ServerState, expense_id: int) -> tuple[dict[str, Any], dict[str, Any]]:
    if expense_id < 1:
        raise ValueError("Enter a valid ITFlow expense ID")
    client = await state.get_client()
    expenses = _data(await client.read("expenses", {"expense_id": expense_id, "client_id": 0}), "expense")
    if len(expenses) != 1:
        raise ValueError("ITFlow expense was not found")
    expense = expenses[0]
    vendor_id = int(expense.get("expense_vendor_id") or 0)
    if vendor_id < 1:
        raise ValueError("Select a supplier on this expense first")
    vendors = _data(await client.read("vendors", {"vendor_id": vendor_id, "client_id": 0}), "supplier")
    if len(vendors) != 1:
        raise ValueError("The supplier linked to this expense was not found")
    return expense, vendors[0]


async def preview_support_document(config: Config, state: ServerState, expense_id: int,
                                   environment: str, payment_form: str, payment_method: str,
                                   retentions: list[dict[str, Any]] | None = None,
                                   no_retention_confirmed: bool = False,
                                   rule_provenance: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    _credentials(config, environment)
    expense, vendor = await _source_records(state, expense_id)
    payload = build_support_document_payload(expense, vendor, environment=environment,
        payment_form=payment_form, payment_method=payment_method, retentions=retentions,
        no_retention_confirmed=no_retention_confirmed)
    provenance = _normalize_rule_provenance(rule_provenance, payload)
    payload["transmitir"] = False
    return {"preview_only": True, "message": "Vista previa: no se transmitió ningún documento.",
            "expense_id": expense_id, "vendor": vendor["vendor_name"],
            "environment": environment, "amount": str(expense["expense_amount"]),
            "payload": payload, "rule_provenance": provenance}


async def issue_support_document(config: Config, state: ServerState, expense_id: int,
                                 environment: str, payment_form: str, payment_method: str,
                                 *, confirm_issue: bool,
                                 retentions: list[dict[str, Any]] | None = None,
                                 no_retention_confirmed: bool = False,
                                 rule_provenance: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    if confirm_issue is not True:
        return await preview_support_document(config, state, expense_id, environment,
            payment_form, payment_method, retentions, no_retention_confirmed, rule_provenance)
    _require_production_release(config, environment)
    api_key, _company_id, _dian_environment = _credentials(config, environment)
    expense, vendor = await _source_records(state, expense_id)
    payload = build_support_document_payload(expense, vendor, environment=environment,
        payment_form=payment_form, payment_method=payment_method, retentions=retentions,
        no_retention_confirmed=no_retention_confirmed)
    provenance = _normalize_rule_provenance(rule_provenance, payload)
    payload_hash = hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    request_json = json.dumps({"jcflow_payload": payload, "rule_provenance": provenance},
                              ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    reference = f"REKOV-EXPENSE-{expense_id}-{environment.upper()}"
    db = _ledger(config)
    try:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT payload_hash,state,response_json FROM jcflow_support_issuances WHERE expense_id=? AND environment=?",
                              (expense_id, environment)).fetchone()
        if existing:
            if existing[0] != payload_hash:
                raise ValueError("This expense already has a support-document submission with different content; reconcile it with JCFlow before any further action")
            if existing[1] == "submitted":
                return {"already_submitted": True, "result": json.loads(existing[2] or "{}")}
            raise ValueError("This expense already has a support-document attempt. Its outcome must be reconciled with JCFlow; automatic resubmission is disabled.")
        db.execute("INSERT INTO jcflow_support_issuances(expense_id,environment,reference,payload_hash,state,response_json,updated_at,attempts,request_json) VALUES(?,?,?,?,?,?,?,?,?)",
                   (expense_id, environment, reference, payload_hash, "pending", None, int(time.time()), 1, request_json))
        db.commit()
    finally:
        db.close()

    try:
        async with httpx.AsyncClient(timeout=60) as http:
            response = await http.post(f"{JCFLOW_BASE}/documentos-soporte/emitir",
                headers={"X-Api-Key": api_key, "Content-Type": "application/json"}, json=payload)
        response.raise_for_status()
        result = response.json()
    except Exception as exc:
        _save_support_result(config, expense_id, environment, "uncertain", {"message": str(exc)[:500]})
        raise ValueError("JCFlow's result is unknown. The expense is locked against duplicate submission; reconcile in JCFlow before taking action.") from None

    if not isinstance(result, dict) or result.get("success") is not True:
        _save_support_result(config, expense_id, environment, "rejected", result if isinstance(result, dict) else {"message": "Invalid JCFlow response"})
        raise ValueError(f"JCFlow did not confirm support-document issuance: {(result or {}).get('message', 'invalid response')}")

    data = result.get("data") if isinstance(result.get("data"), dict) else {}
    _save_support_result(config, expense_id, environment, "submitted", result)
    sync_pending = False
    artifact_pending: list[str] = []
    if data.get("id"):
        try:
            client = await state.get_client()
            sync_data = {
                "expense_id": expense_id, "environment": environment,
                "jcflow_document_id": int(data["id"]), "prefix": data.get("prefijo", ""),
                "number": data.get("numero", ""), "fiscal_id": data.get("cuds", ""),
                "fiscal_status": data.get("estado_dian", "Recibida por JCFlow"),
                "qr_url": data.get("qr_url", ""), "pdf_url": data.get("pdf_url", ""),
                "xml_url": data.get("xml_url", ""),
            }
            if "acept" in str(data.get("estado_dian") or "").casefold():
                artifacts, artifact_pending = await _download_support_artifacts(api_key, int(data["id"]))
                sync_data.update(artifacts)
            synced = await client.post("expenses", "jcflow_sync", sync_data)
            sync_pending = str(synced.get("success", "")).lower() != "true"
            artifact_errors = (synced.get("data") or {}).get("artifact_errors", {})
            if isinstance(artifact_errors, dict):
                artifact_pending = sorted(set(artifact_pending) | set(artifact_errors))
        except Exception:
            sync_pending = True
    return {"expense_id": expense_id, "environment": environment,
            "jcflow_document_id": data.get("id"), "prefix": data.get("prefijo"),
            "number": data.get("numero"), "cuds": data.get("cuds"),
            "dian_status": data.get("estado_dian"), "qr_url": data.get("qr_url"),
            "pdf_url": data.get("pdf_url"), "xml_url": data.get("xml_url"),
            "itflow_sync_pending": sync_pending, "artifact_download_pending": artifact_pending,
            "message": result.get("message", "Support document submitted to JCFlow")}


async def check_support_document_status(config: Config, state: ServerState,
                                        expense_id: int, environment: str) -> dict[str, Any]:
    key = (-int(expense_id), environment, 99, "support-document")
    lock = await _status_lock_acquire(key)
    try:
        return await _check_support_document_status_unlocked(config, state, expense_id, environment)
    finally:
        await _status_lock_release(key, lock)


async def _check_support_document_status_unlocked(config: Config, state: ServerState,
                                                  expense_id: int, environment: str) -> dict[str, Any]:
    api_key, _company_id, _dian_environment = _credentials(config, environment)
    db = _ledger(config)
    try:
        row = db.execute("SELECT state,response_json FROM jcflow_support_issuances WHERE expense_id=? AND environment=?",
                         (expense_id, environment)).fetchone()
        if not row:
            raise ValueError("No JCFlow support-document submission exists for this expense")
        stored = json.loads(row[1] or "{}")
        submitted = stored.get("submission") or stored
        data = submitted.get("data") if isinstance(submitted.get("data"), dict) else {}
        document_id = data.get("id") or submitted.get("id")
        if not document_id:
            raise ValueError("JCFlow has not returned a support-document ID. Reconcile the uncertain attempt in JCFlow; do not submit it again.")
        try:
            async with httpx.AsyncClient(timeout=30) as http:
                response = await http.post(f"{JCFLOW_BASE}/documentos-soporte/{int(document_id)}/consultar-dian",
                    headers={"X-Api-Key": api_key})
                response.raise_for_status()
                result = response.json()
        except Exception:
            raise ValueError("Could not retrieve the JCFlow/DIAN status. The existing document remains linked; do not issue another.") from None
        if not isinstance(result, dict) or result.get("success") is not True:
            raise ValueError(f"JCFlow support-document status lookup failed: {(result or {}).get('message', 'invalid response')}")
        status_data = result.get("data") if isinstance(result.get("data"), dict) else {}
        status = str(status_data.get("estado_dian") or status_data.get("estado") or "Pendiente").strip()
        normalized = status.casefold()
        state_name = "accepted" if "acept" in normalized else "rejected" if "rechaz" in normalized else "processing"
        merged = {"submission": submitted, "status": result}
        db.execute("UPDATE jcflow_support_issuances SET state=?,response_json=?,updated_at=? WHERE expense_id=? AND environment=?",
            (state_name, json.dumps(merged, ensure_ascii=False), int(time.time()), expense_id, environment))
        db.commit()
    finally:
        db.close()

    sync_pending = False
    artifact_pending: list[str] = []
    try:
        client = await state.get_client()
        sync_data = {
            "expense_id": expense_id, "environment": environment,
            "jcflow_document_id": int(document_id),
            "prefix": status_data.get("prefijo") or data.get("prefijo", ""),
            "number": status_data.get("numero") or data.get("numero", ""),
            "fiscal_id": status_data.get("cuds") or data.get("cuds", ""),
            "fiscal_status": status,
            "qr_url": status_data.get("qr_url") or data.get("qr_url", ""),
            "pdf_url": status_data.get("pdf_url") or data.get("pdf_url", ""),
            "xml_url": status_data.get("xml_url") or data.get("xml_url", ""),
        }
        if state_name == "accepted":
            artifacts, artifact_pending = await _download_support_artifacts(api_key, int(document_id))
            sync_data.update(artifacts)
        synced = await client.post("expenses", "jcflow_sync", sync_data)
        sync_pending = str(synced.get("success", "")).lower() != "true"
        artifact_errors = (synced.get("data") or {}).get("artifact_errors", {})
        if isinstance(artifact_errors, dict):
            artifact_pending = sorted(set(artifact_pending) | set(artifact_errors))
    except Exception:
        sync_pending = True
    return {"expense_id": expense_id, "environment": environment,
        "jcflow_document_id": int(document_id), "prefix": status_data.get("prefijo") or data.get("prefijo"),
        "number": status_data.get("numero") or data.get("numero"),
        "cuds": status_data.get("cuds") or data.get("cuds"), "dian_status": status,
        "itflow_sync_pending": sync_pending, "artifact_download_pending": artifact_pending}


def _save_support_result(config: Config, expense_id: int, environment: str,
                         state: str, response: dict[str, Any]) -> None:
    db = _ledger(config)
    try:
        db.execute("UPDATE jcflow_support_issuances SET state=?,response_json=?,updated_at=? WHERE expense_id=? AND environment=?",
            (state, json.dumps(response, ensure_ascii=False), int(time.time()), expense_id, environment))
        db.commit()
    finally:
        db.close()


def list_support_document_issuances(config: Config, expense_id: int | None = None,
                                    environment: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    db = _ledger(config)
    try:
        clauses: list[str] = []
        params: list[Any] = []
        if expense_id is not None:
            clauses.append("expense_id=?")
            params.append(int(expense_id))
        if environment:
            if environment not in {"test", "production"}:
                raise ValueError("JCFlow environment must be 'test' or 'production'")
            clauses.append("environment=?")
            params.append(environment)
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        rows = db.execute("SELECT expense_id,environment,reference,state,response_json,updated_at,attempts,request_json FROM jcflow_support_issuances" + where + " ORDER BY updated_at DESC LIMIT ?",
                          (*params, max(1, min(int(limit), 250)))).fetchall()
        output = []
        for expense, env, reference, state, raw, updated, attempts, request_raw in rows:
            result = json.loads(raw or "{}")
            request = json.loads(request_raw or "{}")
            # A status poll wraps both replies to keep the original issuance
            # payload immutable. Unwrap each independently for the admin ledger.
            submission = result.get("submission") if isinstance(result.get("submission"), dict) else result
            status_reply = result.get("status") if isinstance(result.get("status"), dict) else {}
            data = submission.get("data") if isinstance(submission.get("data"), dict) else submission
            status_data = status_reply.get("data") if isinstance(status_reply.get("data"), dict) else status_reply
            output.append({"expense_id": expense, "environment": env, "reference": reference,
                "state": state, "updated_at": updated, "attempts": attempts,
                "jcflow_document_id": data.get("id"), "prefix": status_data.get("prefijo") or data.get("prefijo"),
                "number": status_data.get("numero") or data.get("numero"),
                "fiscal_id": status_data.get("cuds") or data.get("cuds"),
                "status": status_data.get("estado_dian") or status_data.get("estado") or data.get("estado_dian"),
                "rule_provenance": request.get("rule_provenance", []),
                "message": result.get("message") or submission.get("message")})
        return output
    finally:
        db.close()


def list_pending_support_document_status_checks(config: Config, older_than: int,
                                                limit: int = 20) -> list[dict[str, Any]]:
    db = _ledger(config)
    try:
        rows = db.execute(
            "SELECT expense_id,environment,updated_at FROM jcflow_support_issuances "
            "WHERE state IN ('submitted','processing') AND updated_at<=? "
            "ORDER BY updated_at ASC LIMIT ?",
            (int(older_than), max(1, min(int(limit), 50))),
        ).fetchall()
        return [{"kind": "support_document", "expense_id": int(expense_id),
                 "environment": environment, "updated_at": int(updated_at)}
                for expense_id, environment, updated_at in rows]
    finally:
        db.close()
