from __future__ import annotations

import asyncio
import base64
import json
from pathlib import Path

import httpx
import pytest

from itflow_mcp_server.config import Config
from itflow_mcp_server.support_documents import (
    build_support_document_payload,
    check_support_document_status,
    issue_support_document,
    list_support_document_issuances,
    list_pending_support_document_status_checks,
    _download_support_artifacts,
    _ledger,
)
from itflow_mcp_server.jcflow import save_jcflow_settings
import itflow_mcp_server.support_documents as support


def records():
    expense = {
        "expense_id": "44", "expense_client_id": "0", "expense_vendor_id": "8",
        "expense_archived_at": None, "expense_refund_of_id": None,
        "expense_currency_code": "COP", "expense_amount": "850000.00",
        "expense_tax_amount": "0.00", "expense_date": "2026-12-04",
        "expense_description": "Mantenimiento eléctrico preventivo",
        "expense_reference": "CUENTA-14",
    }
    vendor = {
        "vendor_id": "8", "vendor_name": "Pedro Antonio Gómez Morales",
        "vendor_tax_id_number": "1018293847", "vendor_dian_document_type": "13",
        "vendor_tax_address": "Vereda San José Finca El Roble",
        "vendor_dian_municipality_code": "25899", "vendor_dian_regime_code": "49",
        "vendor_invoice_obligation": "not_obligated",
        "vendor_invoice_obligation_basis": "RUT revisado por finanzas 2026-12-04",
        "vendor_fiscal_reviewed_at": "2026-12-04 10:00:00",
        "vendor_email": "pedro@example.test", "vendor_phone": "3124567890",
    }
    return expense, vendor


class FakeClient:
    def __init__(self):
        self.posts = []
        self.expense, self.vendor = records()

    async def read(self, module, params=None, extra_query=None):
        if module == "expenses": return {"success": "True", "data": [self.expense]}
        if module == "vendors": return {"success": "True", "data": [self.vendor]}
        raise AssertionError(module)

    async def post(self, module, function, data=None, **kwargs):
        self.posts.append((module, function, data))
        return {"success": "True", "message": "stored"}


class FakeState:
    def __init__(self): self.client = FakeClient()
    async def get_client(self): return self.client


def configured(tmp_path: Path) -> Config:
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="itflow-key",
        jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    return config


def test_support_document_reconciliation_only_selects_due_nonterminal_rows(tmp_path: Path):
    config = configured(tmp_path)
    db = _ledger(config)
    db.execute("INSERT INTO jcflow_support_issuances(expense_id,environment,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?)",
        (44, "test", "old", "a", "submitted", "{}", 100))
    db.execute("INSERT INTO jcflow_support_issuances(expense_id,environment,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?)",
        (45, "test", "recent", "b", "processing", "{}", 950))
    db.execute("INSERT INTO jcflow_support_issuances(expense_id,environment,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?)",
        (46, "test", "accepted", "c", "accepted", "{}", 100))
    db.commit()
    db.close()

    assert list_pending_support_document_status_checks(config, older_than=900) == [
        {"kind": "support_document", "expense_id": 44, "environment": "test", "updated_at": 100}]


@pytest.mark.asyncio
async def test_concurrent_support_document_status_checks_are_serialized(monkeypatch, tmp_path: Path):
    config = configured(tmp_path)
    active = 0
    peak = 0

    async def fake_check(*args):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.01)
        active -= 1
        return {"dian_status": "Pendiente"}

    monkeypatch.setattr(support, "_check_support_document_status_unlocked", fake_check)
    results = await asyncio.gather(*[
        check_support_document_status(config, None, 55, "test"),
        check_support_document_status(config, None, 55, "test"),
    ])
    assert len(results) == 2
    assert peak == 1


@pytest.mark.asyncio
async def test_support_document_production_issue_obeys_release_gate(tmp_path: Path):
    config = configured(tmp_path)
    with pytest.raises(ValueError, match="producción están bloqueadas"):
        await issue_support_document(config, FakeState(), 44, "production", "1", "10",
                                     confirm_issue=True, no_retention_confirmed=True)


def test_support_document_payload_maps_reviewed_supplier_and_retention():
    expense, vendor = records()
    payload = build_support_document_payload(expense, vendor, environment="test",
        payment_form="1", payment_method="42",
        retentions=[{"tipo": "07", "porcentaje": "4", "base": "850000"},
                    {"tipo": "05", "porcentaje": "0.966", "base": "850000"}])
    assert payload["proveedor"]["tipo_documento"] == "13"
    assert payload["proveedor"]["municipio"] == "25899"
    assert payload["lineas"][0]["precio_unitario"] == 850000
    assert payload["lineas"][0]["retenciones"] == [
        {"tipo": "07", "porcentaje": 4, "base": 850000, "valor": 34000},
        {"tipo": "05", "porcentaje": 0.966, "base": 850000, "valor": 8211},
    ]
    assert payload["transmitir"] is True


def test_support_document_rejects_duplicate_retention_types():
    expense, vendor = records()
    with pytest.raises(ValueError, match="each documented withholding type only once"):
        build_support_document_payload(expense, vendor, environment="test",
            payment_form="1", payment_method="42",
            retentions=[{"tipo": "07", "porcentaje": "4", "base": "850000"},
                        {"tipo": "07", "porcentaje": "2", "base": "850000"}])


@pytest.mark.parametrize("change, message", [
    ({"expense_client_id": "9"}, "own company expenses"),
    ({"expense_currency_code": "USD"}, "COP"),
    ({"expense_tax_amount": "161500"}, "purchase VAT fields"),
    ({"expense_amount": "-1"}, "positive amount"),
    ({"expense_archived_at": "2026-12-04"}, "Archived expenses"),
])
def test_support_document_rejects_out_of_scope_expenses(change, message):
    expense, vendor = records()
    expense.update(change)
    with pytest.raises(ValueError, match=message):
        build_support_document_payload(expense, vendor, environment="test",
            payment_form="1", payment_method="10", no_retention_confirmed=True)


def test_support_document_requires_reviewed_not_obligated_supplier():
    expense, vendor = records()
    vendor["vendor_invoice_obligation"] = "unknown"
    with pytest.raises(ValueError, match="not obliged to invoice"):
        build_support_document_payload(expense, vendor, environment="test",
            payment_form="1", payment_method="10", no_retention_confirmed=True)


def test_support_document_requires_explicit_retention_review_and_valid_codes():
    expense, vendor = records()
    with pytest.raises(ValueError, match="Explicitly confirm"):
        build_support_document_payload(expense, vendor, environment="test",
            payment_form="1", payment_method="10")
    with pytest.raises(ValueError, match="Only JCFlow-documented"):
        build_support_document_payload(expense, vendor, environment="test",
            payment_form="1", payment_method="10",
            retentions=[{"tipo": "06", "porcentaje": "2", "base": "100"}])


@pytest.mark.asyncio
async def test_support_document_artifact_download_checks_pdf_xml_types_and_size(monkeypatch):
    pdf = b"%PDF-1.7\nsmall test fixture"
    xml = b'<AttachedDocument xmlns="urn:test"><ID>DS-9</ID></AttachedDocument>'

    class Response:
        def __init__(self, content): self.content = content
        def raise_for_status(self): pass

    class Http:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def get(self, url, headers=None):
            assert headers == {"X-Api-Key": "sk_test_demo"}
            return Response(pdf if url.endswith("/pdf") else xml)

    monkeypatch.setattr(support.httpx, "AsyncClient", Http)
    artifacts, pending = await _download_support_artifacts("sk_test_demo", 302)
    assert set(artifacts) == {"pdf_base64", "xml_base64"}
    assert base64.b64decode(artifacts["pdf_base64"]) == pdf
    assert base64.b64decode(artifacts["xml_base64"]) == xml
    assert pending == []


@pytest.mark.asyncio
async def test_support_document_artifact_download_leaves_invalid_jcflow_files_pending(monkeypatch):
    class Response:
        content = b"not a fiscal file"
        def raise_for_status(self): pass

    class Http:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def get(self, *args, **kwargs): return Response()

    monkeypatch.setattr(support.httpx, "AsyncClient", Http)
    artifacts, pending = await _download_support_artifacts("sk_test_demo", 302)
    assert artifacts == {}
    assert pending == ["pdf", "xml"]


@pytest.mark.asyncio
async def test_success_persists_cuds_and_links_jcflow_document_to_expense(tmp_path, monkeypatch):
    config, state = configured(tmp_path), FakeState()
    captured = []

    class Response:
        def raise_for_status(self): pass
        def json(self): return {"success": True, "data": {"id": 302, "prefijo": "DS", "numero": "0089",
            "cuds": "abc123", "estado_dian": "Aceptado", "pdf_url": "https://api.jcflow.test/pdf",
            "xml_url": "https://api.jcflow.test/xml"}}

    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, headers=None, json=None):
            captured.append((url, headers, json)); return Response()

    monkeypatch.setattr(support.httpx, "AsyncClient", lambda **kwargs: Http())
    result = await issue_support_document(config, state, 44, "test", "1", "42",
        confirm_issue=True, no_retention_confirmed=True)
    assert captured[0][0].endswith("/documentos-soporte/emitir")
    assert captured[0][1]["X-Api-Key"] == "sk_test_demo"
    assert state.client.posts[0][0:2] == ("expenses", "jcflow_sync")
    assert state.client.posts[0][2]["jcflow_document_id"] == 302
    assert result["cuds"] == "abc123"
    assert list_support_document_issuances(config, 44, "test")[0]["state"] == "submitted"


@pytest.mark.asyncio
async def test_rule_snapshot_is_durable_but_not_sent_to_jcflow(tmp_path, monkeypatch):
    config, state = configured(tmp_path), FakeState()
    captured = []

    class Response:
        def raise_for_status(self): pass
        def json(self): return {"success": True, "data": {"id": 302, "prefijo": "DS", "numero": "0089", "cuds": "abc"}}

    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, headers=None, json=None):
            captured.append(json)
            return Response()

    provenance = [{
        "rule_id": 9, "rule_key": "retefuente-servicios-v1", "rule_version": 3,
        "rule_type": "retefuente", "withholding_date": "2026-12-04",
        "base_cop": 850000, "rate_percent": 4, "minimum_base_uvt": 0,
        "minimum_base_cop": 0, "applies": True, "amount_cop": 34000,
        "legal_basis": "Regla aprobada por revisión tributaria interna",
        "source_url": "https://www.dian.gov.co/", "rule_name": "ReteFuente servicios",
        "municipality_code": "", "uvt_cop": 52374, "valid_from": "2026-01-01",
        "valid_to": "2026-12-31", "jcflow_support_code": "07",
    }]
    monkeypatch.setattr(support.httpx, "AsyncClient", lambda **kwargs: Http())
    await issue_support_document(config, state, 44, "test", "1", "42",
        confirm_issue=True, retentions=[{"tipo": "07", "porcentaje": "4", "base": "850000"}],
        rule_provenance=provenance)
    assert "rule_provenance" not in captured[0]
    row = list_support_document_issuances(config, 44, "test")[0]
    assert row["rule_provenance"][0]["rule_id"] == 9
    assert row["rule_provenance"][0]["rule_version"] == 3


def test_old_support_ledger_schema_migrates_request_snapshot(tmp_path):
    config = configured(tmp_path)
    db = support._db(config)
    db.execute("""CREATE TABLE jcflow_support_issuances (
        expense_id INTEGER NOT NULL, environment TEXT NOT NULL, reference TEXT NOT NULL UNIQUE,
        payload_hash TEXT NOT NULL, state TEXT NOT NULL, response_json TEXT,
        updated_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(expense_id, environment))""")
    db.commit()
    db.close()
    db = _ledger(config)
    columns = {row[1] for row in db.execute("PRAGMA table_info(jcflow_support_issuances)")}
    assert "request_json" in columns
    db.close()


@pytest.mark.asyncio
async def test_ambiguous_support_document_timeout_is_not_retried(tmp_path, monkeypatch):
    config, state = configured(tmp_path), FakeState()
    posts = []

    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, *args, **kwargs):
            posts.append(args[0])
            raise httpx.ReadTimeout("timed out")

    monkeypatch.setattr(support.httpx, "AsyncClient", lambda **kwargs: Http())
    with pytest.raises(ValueError, match="result is unknown"):
        await issue_support_document(config, state, 44, "test", "1", "10",
            confirm_issue=True, no_retention_confirmed=True)
    with pytest.raises(ValueError, match="outcome must be reconciled"):
        await issue_support_document(config, state, 44, "test", "1", "10",
            confirm_issue=True, no_retention_confirmed=True)
    assert len(posts) == 1
    assert list_support_document_issuances(config, 44, "test")[0]["state"] == "uncertain"


def test_support_document_history_unwraps_dian_status_response(tmp_path):
    config = configured(tmp_path)
    db = _ledger(config)
    db.execute("""INSERT INTO jcflow_support_issuances
        (expense_id,environment,reference,payload_hash,state,response_json,updated_at,attempts)
        VALUES(44,'test','ref','hash','accepted',?,100,1)""", (json.dumps({
            "submission": {"success": True, "data": {"id": 302, "prefijo": "DS", "numero": "0089", "cuds": "abc"}},
            "status": {"success": True, "data": {"estado_dian": "Aceptado", "cuds": "abc"}},
        }),))
    db.commit()
    db.close()

    row = list_support_document_issuances(config, 44, "test")[0]
    assert row["jcflow_document_id"] == 302
    assert row["prefix"] == "DS"
    assert row["number"] == "0089"
    assert row["fiscal_id"] == "abc"
    assert row["status"] == "Aceptado"


@pytest.mark.asyncio
async def test_support_document_status_poll_updates_linked_expense_and_history(tmp_path, monkeypatch):
    config, state = configured(tmp_path), FakeState()
    responses = [
        {"success": True, "data": {"id": 302, "prefijo": "DS", "numero": "0089", "cuds": "abc"}},
        {"success": True, "data": {"estado_dian": "Aceptado", "id": 302, "prefijo": "DS",
            "numero": "0089", "cuds": "abc", "qr_url": "https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=abc"}},
    ]
    sent = []

    class Response:
        def __init__(self, body): self.body = body
        def raise_for_status(self): pass
        def json(self): return self.body

    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, headers=None, json=None):
            sent.append((url, headers, json))
            return Response(responses.pop(0))

    monkeypatch.setattr(support.httpx, "AsyncClient", lambda **kwargs: Http())
    await issue_support_document(config, state, 44, "test", "1", "42",
        confirm_issue=True, no_retention_confirmed=True)
    status = await check_support_document_status(config, state, 44, "test")

    assert sent[1][0].endswith("/documentos-soporte/302/consultar-dian")
    assert status["dian_status"] == "Aceptado"
    assert status["itflow_sync_pending"] is False
    assert state.client.posts[-1][2]["fiscal_status"] == "Aceptado"
    assert list_support_document_issuances(config, 44, "test")[0]["status"] == "Aceptado"
