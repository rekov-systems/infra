"""Email ownership challenges bound to a signed ChatterMate conversation."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
import time
from pathlib import Path
from typing import Any

from mcp.server.mcpserver.exceptions import ToolError

from .config import Config
from .identity import ConversationIdentity, require_identity
from .itflow import ITFlowClient, ITFlowError
import httpx

CODE_TTL = 600
VERIFIED_TTL = 1800
MAX_ATTEMPTS = 5
REQUESTED_RESPONSE = {
    "status": "requested",
    "message": "Si ese correo está registrado, revisa tu bandeja de entrada. Si recibes el código, escríbelo en esta conversación.",
}


def _db(config: Config) -> sqlite3.Connection:
    path = Path(config.verification_state_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript("""
        CREATE TABLE IF NOT EXISTS email_codes (
            challenge_id TEXT PRIMARY KEY, org_id TEXT NOT NULL, email TEXT NOT NULL, client_id INTEGER NOT NULL,
            contact_id INTEGER NOT NULL, code_hash TEXT NOT NULL, expires INTEGER NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS verified_conversations (
            conversation TEXT PRIMARY KEY, email TEXT NOT NULL, client_id INTEGER NOT NULL,
            contact_id INTEGER NOT NULL, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS email_rate (
            email TEXT NOT NULL, conversation TEXT NOT NULL DEFAULT '', sent_at INTEGER NOT NULL
        );
    """)
    # Keep deployments from earlier revisions usable while adding an independent
    # per-conversation throttle. The email limit alone allowed one conversation
    # to trigger messages to many registered addresses.
    rate_columns = {row[1] for row in db.execute("PRAGMA table_info(email_rate)")}
    if "conversation" not in rate_columns:
        db.execute("ALTER TABLE email_rate ADD COLUMN conversation TEXT NOT NULL DEFAULT ''")
    return db


def _rows(payload: dict[str, Any]) -> list[dict[str, Any]]:
    value = payload.get("data", [])
    if isinstance(value, dict):
        return [value]
    return [row for row in value if isinstance(row, dict)] if isinstance(value, list) else []


async def _send_code(config: Config, identity: ConversationIdentity, email: str, code: str) -> None:
    if len(config.identity_signing_secret.encode()) < 32:
        raise ToolError("La verificación por correo no está configurada. Contacta a soporte.")
    async with httpx.AsyncClient(timeout=15, verify=config.verify_ssl) as http:
        response = await http.post(
            config.verification_mailer_url,
            headers={"Authorization": f"Bearer {config.identity_signing_secret}"},
            json={"organization_id": identity.org_id, "recipient": email, "code": code},
        )
        response.raise_for_status()


async def request_email_code(config: Config, client: ITFlowClient, email: str) -> dict[str, Any]:
    identity = require_identity()
    email = email.strip().casefold()
    if len(email) > 254 or "@" not in email or any(ch.isspace() for ch in email):
        raise ToolError("Escribe el correo que está registrado en el contacto de ITFlow.")
    now = int(time.time())
    db = _db(config)
    try:
        db.execute("BEGIN IMMEDIATE")
        recent = db.execute(
            "SELECT COUNT(*) FROM email_rate WHERE email=? AND sent_at>?",
            (email, now - 3600),
        ).fetchone()[0]
        recent_conversation = db.execute(
            "SELECT COUNT(*) FROM email_rate WHERE conversation=? AND sent_at>?",
            (identity.key, now - 3600),
        ).fetchone()[0]
        if recent >= 3 or recent_conversation >= 3:
            db.commit()
            return dict(REQUESTED_RESPONSE)
        db.execute("DELETE FROM email_rate WHERE sent_at<?", (now - 3600,))
        db.execute("INSERT INTO email_rate(email,conversation,sent_at) VALUES(?,?,?)",
                    (email, identity.key, now))
        db.execute("DELETE FROM email_codes WHERE expires<=?", (now,))
        db.execute("DELETE FROM verified_conversations WHERE expires<=?", (now,))
        db.commit()
        # ITFlow API contact lookup supports exact primary/alternate email filter.
        found = _rows(await client.read("contacts", {"contact_email": email, "limit": 10}))
        matches = []
        for row in found:
            known_emails = {
                str(row.get("contact_email", "")).strip().casefold(),
                str(row.get("contact_email_alt", "")).strip().casefold(),
            }
            archived_at = row.get("contact_archived_at", row.get("contact_archived"))
            if email in known_emails and archived_at in (None, "", "0", 0, False, "0000-00-00 00:00:00"):
                matches.append(row)
        if len(matches) != 1:
            # Keep externally observable response uniform; don't disclose directory membership.
            return dict(REQUESTED_RESPONSE)
        row = matches[0]
        try:
            client_id, contact_id = int(row["contact_client_id"]), int(row["contact_id"])
        except (KeyError, TypeError, ValueError) as exc:
            raise ToolError("El contacto de ITFlow está incompleto. Contacta a soporte.") from exc
        code = f"{secrets.randbelow(1_000_000):06d}"
        code_hash = _code_hash(config, identity.org_id, email, code)
        # Send first; persist only a code whose delivery was accepted by SMTP.
        try:
            await _send_code(config, identity, email, code)
        except Exception:
            # Same public response as an unknown email, so SMTP failures cannot
            # be used to probe whether a contact exists in ITFlow.
            return dict(REQUESTED_RESPONSE)
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM email_codes WHERE org_id=? AND email=?", (identity.org_id, email))
        db.execute("INSERT INTO email_codes(challenge_id,org_id,email,client_id,contact_id,code_hash,expires,attempts,sent_at) VALUES(?,?,?,?,?,?,?,0,?)",
                   (secrets.token_urlsafe(18), identity.org_id, email, client_id, contact_id,
                    code_hash, now + CODE_TTL, now))
        db.execute("DELETE FROM verified_conversations WHERE conversation=?", (identity.key,))
        db.commit()
        # Keep the public result identical for registered and unknown addresses.
        # Otherwise the tool becomes an account-enumeration oracle even though
        # the email itself is sent only to the address stored in ITFlow.
        return dict(REQUESTED_RESPONSE)
    finally:
        db.close()


def _verified_row(config: Config, identity: ConversationIdentity) -> sqlite3.Row | None:
    db = _db(config)
    try:
        row = db.execute("SELECT * FROM verified_conversations WHERE conversation=? AND expires>?",
                         (identity.key, int(time.time()))).fetchone()
        return row
    finally:
        db.close()


def verified_contact(config: Config) -> dict[str, Any]:
    identity = require_identity()
    row = _verified_row(config, identity)
    if row is None:
        raise ToolError("Primero verifica la titularidad: solicita un código por correo y confírmalo en esta conversación.")
    return dict(row)


def confirm_email_code(config: Config, email: str, code: str) -> dict[str, Any]:
    identity = require_identity()
    email = email.strip().casefold()
    code = code.strip()
    if len(code) != 6 or not code.isdigit():
        raise ToolError("Escribe los seis dígitos del código que recibiste por correo.")
    db = _db(config)
    try:
        db.execute("BEGIN IMMEDIATE")
        now = int(time.time())
        candidates = db.execute(
            "SELECT * FROM email_codes WHERE org_id=? AND email=? AND expires>? ORDER BY sent_at DESC LIMIT 1",
            (identity.org_id, email, now),
        ).fetchall()
        row = next((candidate for candidate in candidates if hmac.compare_digest(
            _code_hash(config, identity.org_id, email, code), candidate["code_hash"])
            and candidate["attempts"] < MAX_ATTEMPTS), None)
        if row is None:
            latest = candidates[0] if candidates else None
            if latest:
                db.execute("UPDATE email_codes SET attempts=attempts+1 WHERE challenge_id=?", (latest["challenge_id"],))
            db.commit()
            raise ToolError("El código no coincide o venció. Revisa el correo o solicita uno nuevo.")
        db.execute("INSERT OR REPLACE INTO verified_conversations VALUES(?,?,?,?,?)",
                   (identity.key, row["email"], row["client_id"], row["contact_id"], now + VERIFIED_TTL))
        db.execute("DELETE FROM email_codes WHERE challenge_id=?", (row["challenge_id"],))
        db.commit()
        return {"verified": True, "message": "Correo verificado para esta conversación por 30 minutos. Ya puedes consultar el estado del proyecto."}
    finally:
        db.close()


def _code_hash(config: Config, org_id: str, email: str, code: str) -> str:
    return hmac.new(config.identity_signing_secret.encode(),
                    f"{org_id}:{email}:{code}".encode(), hashlib.sha256).hexdigest()
