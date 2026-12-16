import hashlib
import hmac

from itflow_mcp_server.config import load_config


def test_public_identity_signing_key_is_derived_from_mcp_secret(monkeypatch):
    monkeypatch.setenv("MCP_API_KEY", "m" * 40)
    monkeypatch.delenv("MCP_IDENTITY_SIGNING_SECRET", raising=False)
    config = load_config()
    expected = hmac.new(b"m" * 40, b"rekov-itflow-mcp-identity-v1", hashlib.sha256).hexdigest()
    assert config.identity_signing_secret == expected


def test_explicit_identity_signing_key_takes_precedence(monkeypatch):
    monkeypatch.setenv("MCP_API_KEY", "m" * 40)
    monkeypatch.setenv("MCP_IDENTITY_SIGNING_SECRET", "s" * 64)
    assert load_config().identity_signing_secret == "s" * 64
