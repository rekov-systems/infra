from __future__ import annotations

import pytest
from mcp.server.mcpserver.exceptions import ToolError

from itflow_mcp_server.config import Config
from itflow_mcp_server.identity import ConversationIdentity, current_identity
from itflow_mcp_server import verification


class FakeITFlow:
    async def read(self, module, params):
        assert module == "contacts"
        return {"success": "True", "data": [
            {"contact_id": "11", "contact_client_id": "41",
             "contact_email": "owner@example.test", "contact_email_alt": ""}
        ]}


def make_config(tmp_path):
    return Config(
        itflow_base_url="https://itflow.example.test", itflow_api_key="test",
        tool_profile="public",
        identity_signing_secret="s" * 64,
        verification_state_path=str(tmp_path / "verify.sqlite3"),
    )


@pytest.mark.asyncio
async def test_email_code_can_be_requested_one_channel_and_confirmed_on_another(tmp_path, monkeypatch):
    sent = {}

    async def fake_send(config, identity, email, code):
        sent.update(email=email, code=code)

    monkeypatch.setattr(verification, "_send_code", fake_send)
    config = make_config(tmp_path)
    current_identity.set(ConversationIdentity("rekov-org", "email", "owner@example.test", "mail-session"))
    try:
        result = await verification.request_email_code(config, FakeITFlow(), "owner@example.test")
        assert result["status"] == "requested"
        assert "code" not in result
        assert result == verification.REQUESTED_RESPONSE
        assert sent["email"] == "owner@example.test"

        # The code belongs to the verified ITFlow contact, and can be entered
        # from another supported channel. The resulting permission is scoped
        # to that receiving conversation, not to an LLM supplied client ID.
        current_identity.set(ConversationIdentity("rekov-org", "whatsapp", "+15551234567", "wa-session"))
        assert verification.confirm_email_code(config, "owner@example.test", sent["code"])["verified"] is True
        contact = verification.verified_contact(config)
        assert contact["client_id"] == 41
        assert contact["contact_id"] == 11
    finally:
        current_identity.set(None)


@pytest.mark.asyncio
async def test_email_code_does_not_reveal_unknown_contacts(tmp_path, monkeypatch):
    class NoContact(FakeITFlow):
        async def read(self, module, params):
            return {"success": "True", "data": []}

    async def fail_if_sent(*args):
        pytest.fail("email must not be sent for an unknown contact")

    monkeypatch.setattr(verification, "_send_code", fail_if_sent)
    config = make_config(tmp_path)
    current_identity.set(ConversationIdentity("rekov-org", "web", "guest", "guest-session"))
    try:
        result = await verification.request_email_code(config, NoContact(), "unknown@example.test")
        assert result["status"] == "requested"
        assert "código" in result["message"].lower()
        assert result["message"] == verification.REQUESTED_RESPONSE["message"]
    finally:
        current_identity.set(None)


@pytest.mark.asyncio
async def test_code_attempt_limit_and_replay(tmp_path, monkeypatch):
    sent = {}

    async def fake_send(config, identity, email, code):
        sent["code"] = code

    monkeypatch.setattr(verification, "_send_code", fake_send)
    config = make_config(tmp_path)
    current_identity.set(ConversationIdentity("rekov-org", "web", "guest", "session-one"))
    try:
        await verification.request_email_code(config, FakeITFlow(), "owner@example.test")
        for _ in range(5):
            with pytest.raises(ToolError):
                verification.confirm_email_code(config, "owner@example.test", "000000" if sent["code"] != "000000" else "000001")
        with pytest.raises(ToolError):
            verification.confirm_email_code(config, "owner@example.test", sent["code"])
    finally:
        current_identity.set(None)


@pytest.mark.asyncio
async def test_email_code_requests_are_limited_per_conversation_across_addresses(tmp_path, monkeypatch):
    sent = []

    async def fake_send(config, identity, email, code):
        sent.append(email)

    monkeypatch.setattr(verification, "_send_code", fake_send)

    class AnyKnownContact(FakeITFlow):
        async def read(self, module, params):
            email = params["contact_email"]
            return {"success": "True", "data": [{
                "contact_id": len(sent) + 11, "contact_client_id": 41,
                "contact_email": email, "contact_email_alt": "",
            }]}

    config = make_config(tmp_path)
    current_identity.set(ConversationIdentity("rekov-org", "web", "guest", "one-session"))
    try:
        for email in ("one@example.test", "two@example.test", "three@example.test", "four@example.test"):
            assert await verification.request_email_code(config, AnyKnownContact(), email) == verification.REQUESTED_RESPONSE
        assert sent == ["one@example.test", "two@example.test", "three@example.test"]
    finally:
        current_identity.set(None)
