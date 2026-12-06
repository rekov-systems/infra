"""Short-lived, server-signed identity for one ChatterMate conversation."""

from __future__ import annotations

import base64
import contextvars
import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Any

from .config import Config
from mcp.server.mcpserver.exceptions import ToolError


@dataclass(frozen=True)
class ConversationIdentity:
    org_id: str
    channel: str
    subject: str
    session_id: str

    @property
    def key(self) -> str:
        raw = "\0".join((self.org_id, self.channel, self.subject, self.session_id))
        return hashlib.sha256(raw.encode()).hexdigest()


current_identity: contextvars.ContextVar[ConversationIdentity | None] = contextvars.ContextVar(
    "itflow_mcp_conversation_identity", default=None
)


def create_identity_token(*, secret: str, org_id: str, channel: str,
                          subject: str, session_id: str, now: int | None = None) -> str:
    """Sign context derived by ChatterMate for one conversation turn."""
    now = int(time.time()) if now is None else now
    def enc(value: Any) -> str:
        return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).decode().rstrip("=")
    header = enc({"alg": "HS256", "typ": "JWT"})
    claims = enc({"iss": "chattermate", "aud": "itflow-mcp", "iat": now,
                  "exp": now + 120, "org_id": str(org_id), "channel": str(channel),
                  "subject": str(subject), "session_id": str(session_id)})
    signing = f"{header}.{claims}".encode()
    signature = hmac.new(secret.encode(), signing, hashlib.sha256).digest()
    return f"{header}.{claims}.{base64.urlsafe_b64encode(signature).decode().rstrip('=')}"


def _b64decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def verify_identity_token(token: str, config: Config, now: int | None = None) -> ConversationIdentity:
    secret = config.identity_signing_secret.encode()
    if len(secret) < 32:
        raise ValueError("MCP identity signing secret is not configured")
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Malformed ChatterMate identity token")
    signing = f"{parts[0]}.{parts[1]}".encode()
    expected = hmac.new(secret, signing, hashlib.sha256).digest()
    if not hmac.compare_digest(expected, _b64decode(parts[2])):
        raise ValueError("Invalid ChatterMate identity signature")
    header, claims = json.loads(_b64decode(parts[0])), json.loads(_b64decode(parts[1]))
    if header != {"alg": "HS256", "typ": "JWT"}:
        raise ValueError("Unsupported identity token algorithm")
    now = int(time.time()) if now is None else now
    if claims.get("iss") != "chattermate" or claims.get("aud") != "itflow-mcp":
        raise ValueError("Identity token issuer or audience is invalid")
    if not isinstance(claims.get("iat"), int) or not isinstance(claims.get("exp"), int):
        raise ValueError("Identity token has no valid timestamps")
    if claims["iat"] > now + 15 or claims["exp"] <= now or claims["exp"] - claims["iat"] > 180:
        raise ValueError("Identity token is expired or has an invalid lifetime")
    values = [claims.get(k) for k in ("org_id", "channel", "subject", "session_id")]
    if any(not isinstance(v, str) or not v for v in values):
        raise ValueError("Identity token is missing its conversation binding")
    return ConversationIdentity(*values)


def require_identity() -> ConversationIdentity:
    identity = current_identity.get()
    if identity is None:
        raise ToolError("This action requires a ChatterMate conversation")
    return identity
