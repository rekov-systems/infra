"""Private CBM verification mail relay using the existing ChatterMate inbox."""

import asyncio
import hashlib
import hmac
import os
import secrets
from email.message import EmailMessage
from typing import Literal

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.channels.email import smtp_config
from app.database import SessionLocal
from app.models.channels import ChannelAccount
from app.services.ticket_email import send_smtp

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
SENDER = os.getenv("EMAIL_VERIFICATION_FROM_EMAIL", "contact@rekov.co").strip().casefold()


class VerificationEmail(BaseModel):
    recipient: str = Field(min_length=5, max_length=254)
    code: str = Field(pattern=r"^\d{6}$")
    purpose: Literal["verification", "password_reset"] = "verification"


def service_token() -> str:
    master = os.getenv("CONVERSATION_SECRET_KEY", "")
    if len(master.encode()) < 32:
        return ""
    return hmac.new(
        master.encode(), b"rekov-itflow-mcp-identity-v1", hashlib.sha256
    ).hexdigest()


@app.get("/health")
async def health():
    return {"ok": True}


@app.post("/api/v1/internal/email-verification/send", status_code=202)
async def send_verification(payload: VerificationEmail, authorization: str = Header(default="")):
    expected_token = service_token()
    scheme, _, supplied_token = authorization.partition(" ")
    if (
        not expected_token
        or scheme.casefold() != "bearer"
        or not secrets.compare_digest(supplied_token, expected_token)
    ):
        raise HTTPException(status_code=401, detail="Unauthorized")

    recipient = payload.recipient.strip()
    if (
        "@" not in recipient
        or any(char.isspace() for char in recipient)
        or recipient.startswith("@")
        or recipient.endswith("@")
    ):
        raise HTTPException(status_code=400, detail="Invalid recipient")

    with SessionLocal() as db:  # type: Session
        account = db.query(ChannelAccount).filter(
            ChannelAccount.channel_type == "email",
            ChannelAccount.external_account_id == SENDER,
            ChannelAccount.is_active.is_(True),
        ).first()
        if account is None:
            raise HTTPException(status_code=503, detail="Verification inbox unavailable")
        cfg = smtp_config(account)

    message = EmailMessage()
    message["From"] = SENDER
    message["To"] = recipient
    if payload.purpose == "password_reset":
        message["Subject"] = "Código para cambiar tu contraseña de CBM"
        message.set_content(
            f"Tu código para cambiar la contraseña de CBM es: {payload.code}\n\n"
            "Vence en 10 minutos. Si no solicitaste el cambio, ignora este mensaje."
        )
    else:
        message["Subject"] = "Código de verificación de Rekov Systems"
        message.set_content(
            f"Tu código de verificación de Rekov Systems es: {payload.code}\n\n"
            "Vence en 10 minutos. Si no solicitaste este código, ignora este mensaje."
        )
    try:
        await asyncio.to_thread(send_smtp, cfg, message, [recipient])
    except Exception as exc:
        # Avoid logging addresses, SMTP credentials, or one-time codes.
        import logging

        logging.getLogger("cbm.mail-relay").warning(
            "Verification email delivery failed (%s)", type(exc).__name__
        )
        raise HTTPException(status_code=503, detail="Could not send verification email") from exc
    return {"accepted": True}
