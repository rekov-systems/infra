"""Safety tests for JCFlow support-document adjustment notes."""

import json
from pathlib import Path

import pytest

from itflow_mcp_server.config import Config
from itflow_mcp_server.jcflow import save_jcflow_settings
from itflow_mcp_server.support_documents import (
    _ledger,
    build_support_adjustment_payload,
    issue_support_adjustment,
    list_support_adjustments,
    preview_support_adjustment,
)


def _config(tmp_path: Path) -> Config:
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    db = _ledger(config)
    db.execute("""INSERT INTO jcflow_support_issuances
        (expense_id,environment,reference,payload_hash,state,response_json,updated_at,attempts)
        VALUES(?,?,?,?,?,?,?,?)""", (9, "test", "source-ref", "hash", "accepted",
        json.dumps({"submission": {"success": True, "data": {"id": 302}},
                    "status": {"success": True, "data": {"estado_dian": "Aceptado"}}}), 1, 1))
    db.commit()
    db.close()
    return config


@pytest.mark.asyncio
async def test_support_adjustment_production_issue_obeys_release_gate(tmp_path: Path):
    config = _config(tmp_path)
    with pytest.raises(ValueError, match="producción están bloqueadas"):
        await issue_support_adjustment(config, 9, "production", "1",
            "Ajuste validado por acta formal de cierre", confirm_issue=True)


def test_adjustment_payload_uses_only_published_full_reversal_fields():
    payload = build_support_adjustment_payload(expense_id=9, document_id=302,
        concept="1", reason="Servicio no ejecutado según acta de cierre")
    assert payload == {"documento_referencia": 302, "concepto_nota": "1",
                       "motivo": "Servicio no ejecutado según acta de cierre", "transmitir": True}
    with pytest.raises(ValueError, match="partial price adjustments"):
        build_support_adjustment_payload(expense_id=9, document_id=302,
            concept="3", reason="Ajuste de precio debidamente aprobado")


@pytest.mark.asyncio
async def test_adjustment_preview_requires_accepted_original_and_does_not_issue(tmp_path: Path):
    config = _config(tmp_path)
    result = await preview_support_adjustment(config, 9, "test", "2", "Servicio aceptado pero no cobrado")
    assert result["preview_only"] is True
    assert result["source_jcflow_document_id"] == 302
    assert "does not document idempotency" in result["warning"]

    db = _ledger(config)
    db.execute("UPDATE jcflow_support_issuances SET state='processing' WHERE expense_id=9")
    db.commit()
    db.close()
    with pytest.raises(ValueError, match="only after JCFlow confirms DIAN acceptance"):
        await preview_support_adjustment(config, 9, "test", "2", "Servicio aceptado pero no cobrado")


@pytest.mark.asyncio
async def test_adjustment_persists_before_send_and_refuses_second_attempt(tmp_path: Path, monkeypatch):
    config = _config(tmp_path)
    calls = []

    class Response:
        def raise_for_status(self): pass
        def json(self): return {"success": True, "data": {"id": 404, "prefijo": "NA", "numero": "1", "estado_dian": "Pendiente"}}

    class Client:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, **kwargs):
            calls.append((url, kwargs))
            pending = list_support_adjustments(config, 9, "test")
            assert pending[0]["state"] == "pending"
            assert pending[0]["reason"] == "Servicio cancelado por acuerdo escrito entre las partes"
            return Response()

    monkeypatch.setattr("itflow_mcp_server.support_documents.httpx.AsyncClient", lambda **kwargs: Client())
    result = await issue_support_adjustment(config, 9, "test", "1",
        "Servicio cancelado por acuerdo escrito entre las partes", confirm_issue=True)
    assert result["jcflow_adjustment_id"] == 404
    assert calls[0][0].endswith("/documentos-soporte/302/nota-ajuste")
    assert calls[0][1]["json"]["documento_referencia"] == 302
    history = list_support_adjustments(config, 9, "test")
    assert history[0]["state"] == "submitted"
    assert history[0]["jcflow_adjustment_id"] == 404
    assert history[0]["concept"] == "1"
    assert history[0]["reason"] == "Servicio cancelado por acuerdo escrito entre las partes"

    with pytest.raises(ValueError, match="adjustment attempt already exists"):
        await issue_support_adjustment(config, 9, "test", "1",
            "Servicio cancelado por acuerdo escrito entre las partes", confirm_issue=True)
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_ambiguous_adjustment_timeout_is_locked_without_retry(tmp_path: Path, monkeypatch):
    import httpx

    config = _config(tmp_path)
    calls = []

    class Client:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, **kwargs):
            calls.append(url)
            raise httpx.ReadTimeout("response timed out")

    monkeypatch.setattr("itflow_mcp_server.support_documents.httpx.AsyncClient", lambda **kwargs: Client())
    with pytest.raises(ValueError, match="result is unknown"):
        await issue_support_adjustment(config, 9, "test", "1",
            "Servicio cancelado por acuerdo escrito entre las partes", confirm_issue=True)
    assert list_support_adjustments(config, 9, "test")[0]["state"] == "uncertain"
    with pytest.raises(ValueError, match="adjustment attempt already exists"):
        await issue_support_adjustment(config, 9, "test", "1",
            "Servicio cancelado por acuerdo escrito entre las partes", confirm_issue=True)
    assert len(calls) == 1
