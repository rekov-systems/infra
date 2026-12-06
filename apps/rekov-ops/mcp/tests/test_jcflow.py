"""Regression coverage for fiscal invoice preview and safe data mapping."""

from pathlib import Path
import asyncio
import json

import pytest

from itflow_mcp_server.config import Config
from itflow_mcp_server.jcflow import (_db, _draft_payload, _credentials, save_jcflow_settings,
    get_jcflow_settings, check_itflow_invoice_status, issue_itflow_invoice,
    list_jcflow_issuances, list_pending_jcflow_status_checks, _sync_note_to_itflow,
    issue_recurring_invoice)
import itflow_mcp_server.jcflow as jcflow


@pytest.mark.parametrize(("kind", "content"), [
    ("pdf", b"%PDF-1.7\nexample"),
    ("xml", b'<AttachedDocument xmlns="urn:test"/>'),
    ("xml", b'<Invoice/>'),
    ("xml", b'<CreditNote/>'),
    ("xml", b'<DebitNote/>'),
])
def test_fiscal_artifact_accepts_valid_pdf_and_dian_xml(kind: str, content: bytes):
    jcflow._validate_fiscal_artifact(kind, content)


@pytest.mark.parametrize(("kind", "content", "message"), [
    ("pdf", b"not a pdf", "PDF signature"),
    ("xml", b"<html/>", "not a recognized fiscal document"),
    ("xml", b"<!DOCTYPE Invoice [<!ENTITY x 'x'>]><Invoice>&x;</Invoice>", "prohibited DTD"),
    ("xml", b"<Invoice>", "not well formed"),
    ("zip", b"payload", "Unsupported"),
    ("xml", b"", "empty or over"),
])
def test_fiscal_artifact_rejects_invalid_or_unsafe_content(kind: str, content: bytes, message: str):
    with pytest.raises(ValueError, match=message):
        jcflow._validate_fiscal_artifact(kind, content)


class FakeClient:
    async def post(self, module, function, data=None, **kwargs):
        return {"success": "True", "message": "ok", "data": []}

    async def read(self, module, params=None, extra_query=None):
        if module == "invoices":
            return {"success": "True", "data": [{"invoice_id": "12", "invoice_status": "Draft",
                "invoice_client_id": "7", "invoice_currency_code": "COP", "invoice_amount": "119000",
                "invoice_date": "2026-12-04",
                "invoice_prefix": "RS-", "invoice_number": "12", "invoice_scope": "Soporte"}]}
        if module == "recurring_invoices":
            return {"success": "True", "data": [{"recurring_invoice_id": "3", "recurring_invoice_jcflow_auto": "1", "recurring_invoice_jcflow_environment": "test"}]}
        if module == "clients":
            return {"success": "True", "data": [{"client_id": "7", "client_name": "Cliente SAS", "client_tax_id_number": "900123456",
                "client_dian_document_type": "31", "client_dian_organization_type": "1", "client_dian_municipality_code": "05001"}]}
        if module == "contacts":
            return {"success": "True", "data": [{"contact_email": "billing@example.test", "contact_billing": "1"}]}
        if module == "locations":
            return {"success": "True", "data": [{"location_primary": "1", "location_address": "Calle 1", "location_city": "Medellín"}]}
        if module == "invoice_items":
            return {"success": "True", "data": [{"item_id": "21", "item_name": "Servicio", "item_quantity": "1", "item_price": "100000",
                "item_subtotal": "100000", "item_tax": "19000", "tax_percent": "19", "tax_name": "IVA 19%",
                "tax_dian_code": "01", "tax_dian_treatment": "taxable", "tax_legal_basis": "Norma validada",
                "tax_valid_from": "2025-01-01", "tax_valid_to": None, "tax_legal_reviewed": True,
                "tax_is_grouped": "0"}]}
        raise AssertionError(module)


class FakeState:
    async def get_client(self):
        return FakeClient()


@pytest.mark.asyncio
async def test_recurring_jcflow_delivery_requires_saved_opt_in_and_matching_invoice(monkeypatch, tmp_path: Path):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    calls = []

    async def issue(*args, **kwargs):
        calls.append(args[4])
        return {"preview_only": True} if args[4] is False else {"state": "received"}

    async def fake_read(module, params=None, extra_query=None):
        if module == "recurring_invoices":
            return {"data": [{"recurring_invoice_id": "3", "recurring_invoice_jcflow_auto": "1", "recurring_invoice_jcflow_environment": "test"}]}
        if module == "invoices":
            return {"data": [{"invoice_id": "12", "invoice_status": "Draft", "invoice_recurring_invoice_id": "3"}]}
        raise AssertionError(module)

    class State:
        async def get_client(self):
            class Client:
                    async def read(self, module, params=None, extra_query=None):
                        return await fake_read(module, params, extra_query)
            return Client()

    monkeypatch.setattr(jcflow, "issue_itflow_invoice", issue)
    result = await issue_recurring_invoice(config, State(), 3, 12, "test")
    assert result["ok"] is True
    assert calls == [False, True]


@pytest.mark.asyncio
async def test_recurring_jcflow_delivery_rejects_mismatched_environment(monkeypatch, tmp_path: Path):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    class State:
        async def get_client(self):
            class Client:
                async def read(self, module, params=None, extra_query=None):
                    if module == "recurring_invoices":
                        return {"data": [{"recurring_invoice_id": "3", "recurring_invoice_jcflow_auto": "1", "recurring_invoice_jcflow_environment": "test"}]}
                    return {"data": [{"invoice_id": "12", "invoice_status": "Draft", "invoice_recurring_invoice_id": "3"}]}
            return Client()
    with pytest.raises(ValueError, match="does not match"):
        await issue_recurring_invoice(config, State(), 3, 12, "production")


@pytest.mark.asyncio
async def test_jcflow_note_sync_uses_separate_itflow_record(tmp_path: Path):
    class RecordingClient(FakeClient):
        def __init__(self):
            self.calls = []

        async def post(self, module, function, data=None, **kwargs):
            self.calls.append((module, function, data))
            return {"success": "True"}

    class State:
        def __init__(self): self.client = RecordingClient()
        async def get_client(self): return self.client

    state = State()
    await _sync_note_to_itflow(state, 12, 7, "test", 4, "CN-2026-001", 17790, 17791, 3,
                               {"prefijo": "NC", "numero": "12", "cude": "abc"},
                               {"success": True, "data": {"id": 17791}},
                               reason_code="1", reason="El cliente no aceptó una línea del servicio.")
    module, function, payload = state.client.calls[0]
    assert (module, function) == ("invoices", "jcflow_note_sync")
    assert payload["invoice_id"] == 12
    assert payload["source_document_id"] == 17790
    assert payload["jcflow_document_id"] == 17791
    assert payload["document_type"] == 4
    assert payload["fiscal_id"] == "abc"
    assert payload["reason_code"] == "1"
    assert payload["reason"] == "El cliente no aceptó una línea del servicio."


@pytest.mark.asyncio
async def test_jcflow_invoice_tool_preview_is_read_only(tmp_path: Path):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    result = await issue_itflow_invoice(config, FakeState(), 12, 1, False, 7, "test")
    assert result["preview_only"] is True
    assert result["customer"]["identification_number"] == "900123456"
    assert result["customer"]["email"] == "billing@example.test"
    assert result["customer"]["type_document_identification"]["code"] == "31"
    assert result["customer"]["municipality"] == {"code": "05001", "name": "Medellín"}
    assert result["amount"] == "119000"
    assert result["fiscal_date"] == "2026-12-04"
    assert (tmp_path / "state.sqlite").exists()


@pytest.mark.asyncio
async def test_jcflow_production_issue_is_blocked_until_admin_confirms_current_dian_contract(tmp_path: Path):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo", "production_api_key": "sk_live_demo"})

    assert get_jcflow_settings(config)["production_release_enabled"] is False
    preview = await issue_itflow_invoice(config, FakeState(), 12, 1, False, 7, "production")
    assert preview["preview_only"] is True
    with pytest.raises(ValueError, match="producción están bloqueadas"):
        await issue_itflow_invoice(config, FakeState(), 12, 1, True, 7, "production")

    with pytest.raises(ValueError, match="Anexo DIAN 1.9"):
        save_jcflow_settings(config, {
            "production_release_confirmed": "1",
            "production_test_passed": "1",
            "production_release_confirmation": "wrong phrase",
        })

    save_jcflow_settings(config, {
        "production_release_confirmed": "1",
        "production_test_passed": "1",
        "production_release_confirmation": "HABILITAR PRODUCCIÓN JCFlow",
    })
    assert get_jcflow_settings(config)["production_release_enabled"] is True

    save_jcflow_settings(config, {"production_api_key": "sk_live_rotated"})
    assert get_jcflow_settings(config)["production_release_enabled"] is False


@pytest.mark.asyncio
async def test_jcflow_invoice_tool_rejects_non_draft(tmp_path: Path):
    class SentClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            payload = await super().read(module, params, extra_query)
            if module == "invoices":
                payload["data"][0]["invoice_status"] = "Sent"
            return payload

    class SentState:
        async def get_client(self):
            return SentClient()

    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    with pytest.raises(ValueError, match="Draft"):
        await issue_itflow_invoice(config, SentState(), 12, 1, False, 7, "test")


@pytest.mark.asyncio
async def test_jcflow_preview_rejects_already_locked_invoice(tmp_path: Path):
    class LockedClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoices":
                result["data"][0]["invoice_jcflow_status"] = "Emisión en curso"
            return result

    class LockedState:
        async def get_client(self): return LockedClient()

    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    with pytest.raises(ValueError, match="already has a JCFlow fiscal submission or lock"):
        await issue_itflow_invoice(config, LockedState(), 12, 1, False, 7, "test")


@pytest.mark.asyncio
async def test_jcflow_refuses_unmapped_zero_tax_treatment(tmp_path: Path):
    class ZeroTaxClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoice_items":
                result["data"][0]["tax_percent"] = "0"
                result["data"][0]["item_tax"] = "0"
                result["data"][0]["tax_dian_code"] = ""
            return result

    class ZeroTaxState:
        async def get_client(self):
            return ZeroTaxClient()

    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    with pytest.raises(ValueError, match="no explicit supported DIAN tax code"):
        await issue_itflow_invoice(config, ZeroTaxState(), 12, 1, False, 7, "test")


@pytest.mark.asyncio
async def test_jcflow_blocks_tax_profile_without_explicit_legal_review():
    class UnreviewedClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoice_items":
                result["data"][0]["tax_legal_reviewed"] = False
            return result

    class UnreviewedState:
        async def get_client(self): return UnreviewedClient()

    with pytest.raises(ValueError, match="complete, reviewed Colombian tax classification"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
                             UnreviewedState(), 12, 1, None)


@pytest.mark.asyncio
async def test_jcflow_blocks_tax_profile_outside_its_effective_dates():
    class ExpiredClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoice_items":
                result["data"][0]["tax_valid_to"] = "2025-12-31"
            return result

    class ExpiredState:
        async def get_client(self): return ExpiredClient()

    with pytest.raises(ValueError, match="not valid on the Colombia issuance date"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
                             ExpiredState(), 12, 1, None)


@pytest.mark.asyncio
async def test_jcflow_checks_tax_profile_against_invoice_date_not_server_today():
    class BackdatedClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoices":
                result["data"][0]["invoice_date"] = "2025-12-31"
            if module == "invoice_items":
                result["data"][0]["tax_valid_from"] = "2026-01-01"
            return result

    class BackdatedState:
        async def get_client(self): return BackdatedClient()

    with pytest.raises(ValueError, match="not valid on the Colombia issuance date 2025-12-31"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
                             BackdatedState(), 12, 1, None)


@pytest.mark.asyncio
async def test_jcflow_requires_valid_invoice_date():
    class MissingDateClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoices":
                result["data"][0]["invoice_date"] = "not-a-date"
            return result

    class MissingDateState:
        async def get_client(self): return MissingDateClient()

    with pytest.raises(ValueError, match="valid invoice date"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
                             MissingDateState(), 12, 1, None)


@pytest.mark.asyncio
async def test_jcflow_persists_idempotency_key_and_claims_invoice_before_post(tmp_path: Path, monkeypatch):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    captured = {"posts": []}
    itflow_calls = []

    class TrackingClient(FakeClient):
        async def post(self, module, function, data=None, **kwargs):
            itflow_calls.append((module, function, data))
            return await super().post(module, function, data, **kwargs)

    class TrackingState:
        async def get_client(self): return TrackingClient()

    class Response:
        def raise_for_status(self): pass
        def json(self): return {"success": True, "data": {"documento": {"id": 88, "id_empresa": 16}}}

    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, headers=None, json=None):
            captured["posts"].append((url, headers, json))
            return Response()

    monkeypatch.setattr(jcflow.httpx, "AsyncClient", lambda **kwargs: Http())
    results = await asyncio.gather(
        issue_itflow_invoice(config, TrackingState(), 12, 1, True, 7, "test"),
        issue_itflow_invoice(config, TrackingState(), 12, 1, True, 7, "test"),
        return_exceptions=True,
    )
    assert len([result for result in results if isinstance(result, dict) and result.get("submitted")]) == 1
    assert len([result for result in results if isinstance(result, ValueError)]) == 1
    assert len(captured["posts"]) == 1
    assert captured["posts"][0][2]["async"] is False
    assert [call[1] for call in itflow_calls] == ["jcflow_lock", "jcflow_sync"]
    assert itflow_calls[0][2]["environment"] == "test"
    assert itflow_calls[1][2]["jcflow_document_id"] == 88
    header_key = captured["posts"][0][1]["Idempotency-Key"]
    db = _db(config)
    row = db.execute("SELECT state,idempotency_key,reference FROM jcflow_issuances WHERE invoice_id=12 AND environment='test' AND document_type=1").fetchone()
    db.close()
    assert row == ("submitted", header_key, "ITFLOW-12-1-TEST")


@pytest.mark.parametrize("response", [
    {"success": True, "id_empresa": 16},
    {"success": True, "data": {"id_empresa": 16}},
    {"success": True, "data": {"empresa": {"id": 16}}},
    {"success": True, "data": {"company": {"id_empresa": 16}}},
])
def test_jcflow_key_validation_extracts_company_binding(response):
    assert jcflow._company_id_from_key_validation(response) == 16


@pytest.mark.asyncio
async def test_jcflow_202_root_response_links_issued_document_into_itflow(tmp_path: Path, monkeypatch):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    captured = {}

    class Client(FakeClient):
        def __init__(self): self.posts = []
        async def post(self, module, function, data=None, **kwargs):
            self.posts.append((module, function, data))
            return {"success": "True"}
    class State:
        def __init__(self): self.client = Client()
        async def get_client(self): return self.client
    class Response:
        def raise_for_status(self): pass
        def json(self):
            return {"success": True, "estado": "PENDIENTE_DIAN", "id_documento": 88,
                    "prefijo": "FE", "numero": 1001, "cufe": "cufe-fast",
                    "qr_url": "https://dian.example.test/qr"}
    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, headers=None, json=None):
            captured.update(url=url, headers=headers, payload=json)
            return Response()

    monkeypatch.setattr(jcflow.httpx, "AsyncClient", lambda **kwargs: Http())
    state = State()
    result = await issue_itflow_invoice(config, state, 12, 1, True, 7, "test")
    assert result["jcflow_document_id"] == 88
    assert result["cufe"] == "cufe-fast"
    assert captured["payload"]["async"] is False
    assert captured["headers"]["Idempotency-Key"]
    sync = next(call for call in state.client.posts if call[:2] == ("invoices", "jcflow_sync"))
    assert sync[2]["jcflow_document_id"] == 88
    assert sync[2]["prefix"] == "FE" and sync[2]["number"] == 1001
    assert sync[2]["fiscal_id"] == "cufe-fast"
    assert sync[2]["state_code"] == 3


@pytest.mark.asyncio
async def test_jcflow_async_response_root_shape_can_be_polled_without_manual_company_id(tmp_path: Path, monkeypatch):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    db = _db(config)
    db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?,?)", (
        12, "test", 1, "ITFLOW-12-1-TEST", "hash", "submitted",
        json.dumps({"success": True, "estado": "PENDIENTE_DIAN", "id_documento": 77,
                    "prefijo": "FE", "numero": "1001", "cufe": "cufe-1"}),
        1,
    ))
    db.commit()
    db.close()

    class Client(FakeClient):
        def __init__(self): self.posts = []
        async def post(self, module, function, data=None, **kwargs):
            self.posts.append((module, function, data))
            return {"success": "True"}
        async def read(self, module, params=None, extra_query=None):
            if module == "invoices":
                return {"success": "True", "data": [{"invoice_id": "12", "invoice_client_id": "7"}]}
            return await super().read(module, params, extra_query)

    class State:
        def __init__(self): self.client = Client()
        async def get_client(self): return self.client

    captured = {}
    class Response:
        def __init__(self, payload): self.payload = payload
        def raise_for_status(self): pass
        def json(self): return self.payload
    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def get(self, url, params=None, headers=None):
            captured.setdefault("gets", []).append((url, params, headers))
            if url.endswith("/api-keys/test"):
                return Response({"success": True, "data": {"empresa": {"id": 16}}})
            return Response({"success": True, "data": {"id_estado_documento": 3, "estado": "En Cola",
                "prefijo": "FE", "numero": "1001", "cufe": "cufe-1"}})

    monkeypatch.setattr(jcflow.httpx, "AsyncClient", lambda **kwargs: Http())
    state = State()
    result = await check_itflow_invoice_status(config, state, 12, "test", 1)
    assert result["jcflow_document_id"] == 77
    assert result["state_code"] == 3
    assert captured["gets"][0][0].endswith("/api-keys/test")
    assert captured["gets"][1][1]["id_empresa"] == 16
    fiscal_sync = next(post for post in state.client.posts if post[0:2] == ("invoices", "jcflow_sync"))
    assert fiscal_sync[2]["jcflow_document_id"] == 77
    assert fiscal_sync[2]["prefix"] == "FE"
    assert fiscal_sync[2]["number"] == "1001"


@pytest.mark.asyncio
async def test_jcflow_rejected_submission_is_not_reissued_with_same_reference(tmp_path: Path, monkeypatch):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    calls = []

    class Response:
        def raise_for_status(self): pass
        def json(self): return {"success": False, "message": "Rechazo DIAN"}

    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, *args, **kwargs):
            calls.append(1)
            return Response()

    monkeypatch.setattr(jcflow.httpx, "AsyncClient", lambda **kwargs: Http())
    with pytest.raises(ValueError, match="JCFlow rejected"):
        await issue_itflow_invoice(config, FakeState(), 12, 1, True, 7, "test")
    db = _db(config)
    row = db.execute("SELECT state,response_json,idempotency_key FROM jcflow_issuances WHERE invoice_id=12 AND environment='test' AND document_type=1").fetchone()
    db.close()
    assert row[0] == "rejected" and 'Rechazo DIAN' in row[1] and row[2]
    ledger = list_jcflow_issuances(config, 12, "test")
    assert ledger[0]["reference"] == "ITFLOW-12-1-TEST"
    assert ledger[0]["state"] == "rejected"
    assert ledger[0]["message"] == "Rechazo DIAN"
    assert "idempotency_key" not in ledger[0]
    assert "response_json" not in ledger[0]
    with pytest.raises(ValueError, match="including after rejection"):
        await issue_itflow_invoice(config, FakeState(), 12, 1, True, 7, "test")
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_jcflow_blocks_exempt_and_excluded_sales_tax_until_schema_is_verified():
    class ExcludedClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoice_items":
                result["data"][0].update(tax_dian_treatment="excluded", tax_dian_code="",
                                         tax_percent="0", item_tax="0")
            if module == "invoices":
                result["data"][0]["invoice_amount"] = "100000"
            return result

    class ExcludedState:
        async def get_client(self): return ExcludedClient()

    with pytest.raises(ValueError, match="does not expose a verified field for exempt/excluded"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
                             ExcludedState(), 12, 1, None)


@pytest.mark.asyncio
async def test_jcflow_credit_note_references_original_accepted_document():
    class AcceptedInvoiceClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoices":
                result["data"][0].update(invoice_status="Sent", invoice_jcflow_document_id="17790",
                                         invoice_jcflow_status="Enviado/Aceptado")
            return result

    class AcceptedInvoiceState:
        async def get_client(self): return AcceptedInvoiceClient()

    payload, source = await _draft_payload(
        Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
        AcceptedInvoiceState(), 12, 4, None, None, "2", allow_issued_source=True,
        reason="Anulación completa de factura aceptada por DIAN por error de emisión.",
    )
    assert source["invoice_jcflow_document_id"] == "17790"
    assert payload["id_tipo_documento"] == 4
    assert payload["id_documento_referencia"] == 17790
    assert payload["id_concepto_nota"] == "2"
    assert "credit_note_lines" in payload and "invoice_lines" not in payload


@pytest.mark.asyncio
async def test_jcflow_credit_note_rejects_wrong_source_document_reference():
    class AcceptedInvoiceClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoices":
                result["data"][0].update(invoice_status="Sent", invoice_jcflow_document_id="17790")
            return result

    class AcceptedInvoiceState:
        async def get_client(self): return AcceptedInvoiceClient()

    with pytest.raises(ValueError, match="accepted JCFlow document ID"):
        await _draft_payload(
            Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
            AcceptedInvoiceState(), 12, 4, None, 999, "2", allow_issued_source=True,
            reason="Anulación completa de factura aceptada por DIAN por error de emisión.",
        )


@pytest.mark.asyncio
async def test_jcflow_partial_credit_note_uses_selected_source_lines_and_recalculates_tax():
    class AcceptedInvoiceClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoices":
                result["data"][0].update(invoice_status="Sent", invoice_jcflow_document_id="17790")
            return result

    class State:
        async def get_client(self): return AcceptedInvoiceClient()

    payload, _ = await _draft_payload(
        Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
        State(), 12, 4, None, reason_code="1", allow_issued_source=True,
        note_lines=[{"source_item_id": 21, "quantity": "0.5", "price_amount": "100000"}],
        reason="El cliente no aceptó la mitad del servicio descrito en la factura.",
    )
    assert payload["id_tipo_documento"] == 4
    assert payload["credit_note_lines"][0]["line_extension_amount"] == 50000
    assert payload["credit_note_lines"][0]["tax_totals"][0]["tax_amount"] == 9500
    assert payload["legal_monetary_totals"]["payable_amount"] == 59500
    assert payload["id_concepto_nota"] == "1"


@pytest.mark.asyncio
async def test_jcflow_debit_note_rejects_unknown_dian_concept_and_missing_source_line():
    class AcceptedInvoiceClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoices":
                result["data"][0].update(invoice_status="Sent", invoice_jcflow_document_id="17790")
            return result

    class State:
        async def get_client(self): return AcceptedInvoiceClient()

    with pytest.raises(ValueError, match="supports credit-note concepts"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
            State(), 12, 5, None, reason_code="9", allow_issued_source=True,
            note_lines=[{"source_item_id": 21, "quantity": 1, "price_amount": 110000}],
            reason="Ajuste de valor del servicio ya prestado al cliente.")


@pytest.mark.asyncio
async def test_jcflow_debit_value_adjustment_emits_only_selected_additional_line_amount():
    class AcceptedInvoiceClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoices":
                result["data"][0].update(invoice_status="Sent", invoice_jcflow_document_id="17790")
            return result

    class State:
        async def get_client(self): return AcceptedInvoiceClient()

    payload, _ = await _draft_payload(
        Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
        State(), 12, 5, None, reason_code="3", allow_issued_source=True,
        note_lines=[{"source_item_id": 21, "quantity": 1, "price_amount": 10000}],
        reason="Se factura el valor adicional acordado para el servicio entregado.",
    )
    assert payload["id_tipo_documento"] == 5
    assert payload["debit_note_lines"][0]["line_extension_amount"] == 10000
    assert payload["debit_note_lines"][0]["tax_totals"][0]["tax_amount"] == 1900
    assert payload["legal_monetary_totals"]["payable_amount"] == 11900
    with pytest.raises(ValueError, match="distinct line on this invoice"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
            State(), 12, 5, None, reason_code="3", allow_issued_source=True,
            note_lines=[{"source_item_id": 999, "quantity": 1, "price_amount": 110000}],
            reason="Ajuste de valor del servicio ya prestado al cliente.")


def test_jcflow_note_issuances_allow_multiple_adjustments_per_source_invoice(tmp_path: Path):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    db = _db(config)
    for ref, number in (("reembolso-1", "NC-001"), ("reembolso-2", "NC-002")):
        db.execute("INSERT INTO jcflow_note_issuances(invoice_id,environment,document_type,operation_reference,reference,payload_hash,request_json,state,response_json,updated_at,attempts,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                   (12, "test", 4, ref, f"ITFLOW-12-4-TEST-{ref}", "hash-" + ref,
                    json.dumps({"legal_monetary_totals": {"payable_amount": "100"}}),
                    "accepted", json.dumps({"data": {"documento": {"id": number}}}), 1, 1, "idem-" + ref))
    db.commit()
    db.close()
    rows = list_jcflow_issuances(config, 12, "test")
    assert {row["operation_reference"] for row in rows} == {"reembolso-1", "reembolso-2"}


@pytest.mark.asyncio
async def test_jcflow_uses_explicit_dian_tax_mapping_not_tax_name():
    class ReducedIvaClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoice_items":
                result["data"][0].update(tax_percent="5", tax_name="Nombre comercial cualquiera", tax_dian_code="01", item_tax="5000")
            if module == "invoices":
                result["data"][0]["invoice_amount"] = "105000"
            return result

    class ReducedState:
        async def get_client(self):
            return ReducedIvaClient()

    payload, _ = await _draft_payload(
        Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
        ReducedState(), 12, 1, None,
    )
    assert payload["invoice_lines"][0]["tax_totals"][0]["tax_code"] == "01"
    assert payload["invoice_lines"][0]["tax_totals"][0]["percent"] == 5


@pytest.mark.asyncio
async def test_jcflow_rejects_grouped_tax_without_component_level_mapping():
    class GroupedTaxClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoice_items":
                result["data"][0]["tax_is_grouped"] = "1"
            return result

    class GroupedTaxState:
        async def get_client(self): return GroupedTaxClient()

    with pytest.raises(ValueError, match="Grouped tax profiles"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
                             GroupedTaxState(), 12, 1, None)


@pytest.mark.asyncio
async def test_jcflow_rejects_tax_rounding_mismatch_before_submission():
    class MismatchClient(FakeClient):
        async def read(self, module, params=None, extra_query=None):
            result = await super().read(module, params, extra_query)
            if module == "invoice_items": result["data"][0]["item_tax"] = "18000"
            return result

    class MismatchState:
        async def get_client(self): return MismatchClient()

    with pytest.raises(ValueError, match="does not match its explicit rate"):
        await _draft_payload(Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key"),
                             MismatchState(), 12, 1, None)


def test_jcflow_selects_independent_test_and_live_credentials(tmp_path: Path):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_one",
                                  "production_api_key": "sk_live_two"})
    assert _credentials(config, "test") == ("sk_test_one", None, "2")
    assert _credentials(config, "production") == ("sk_live_two", None, "1")
    with pytest.raises(ValueError, match="must begin with sk_live_"):
        save_jcflow_settings(config, {"test_api_key": "sk_test_one",
                                      "production_api_key": "sk_test_wrong"})


@pytest.mark.asyncio
async def test_accepted_jcflow_status_uploads_artifacts_to_itflow(tmp_path: Path, monkeypatch):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"),
                    jcflow_artifacts_path=str(tmp_path / "artifacts"))
    save_jcflow_settings(config, {"test_api_key": "sk_test_demo"})
    db = _db(config)
    db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?,?)", (
        12, "test", 1, "ITFLOW-12-1-TEST", "hash", "submitted",
        '{"success":true,"data":{"documento":{"id":77,"id_empresa":16,"prefijo":"RS","numero":"12","cufe":"cufe-1"}}}',
        1,
    ))
    db.commit()
    db.close()

    class ItflowClient(FakeClient):
        def __init__(self): self.posts = []
        async def post(self, module, function, data):
            self.posts.append((module, function, data))
            return {"success": "True", "data": [{"insert_id": "91"}]}
        async def read(self, module, params=None, extra_query=None):
            if module == "invoices":
                return {"success": "True", "data": [{"invoice_id": "12", "invoice_client_id": "7"}]}
            return await super().read(module, params, extra_query)

    class State:
        def __init__(self): self.client = ItflowClient()
        async def get_client(self): return self.client

    class Response:
        def __init__(self, content, payload=None): self.content, self.payload = content, payload
        def raise_for_status(self): pass
        def json(self): return self.payload

    class Http:
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def get(self, url, params=None, headers=None):
            if url.endswith("/status"):
                captured["status_params"] = params
                return Response(b"", {"success": True, "data": {"id_estado_documento": 2,
                    "estado": "Aceptado", "prefijo": "RS", "numero": "12", "cufe": "cufe-1"}})
            if url.endswith("/pdf"): return Response(b"%PDF-fake")
            return Response(b"<AttachedDocument/>")

    monkeypatch.setattr(jcflow.httpx, "AsyncClient", lambda **kwargs: Http())
    captured = {}
    state = State()
    result = await check_itflow_invoice_status(config, state, 12, "test", 1)
    assert result["state_code"] == 2
    assert captured["status_params"]["id_empresa"] == 16
    assert captured["status_params"]["check_dian"] == "true"
    assert result["itflow_reconciled"]
    fiscal_sync = next(post for post in state.client.posts if post[0:2] == ("invoices", "jcflow_sync"))
    assert fiscal_sync[2]["jcflow_document_id"] == 77
    assert fiscal_sync[2]["fiscal_id"] == "cufe-1"
    assert fiscal_sync[2]["state_code"] == 2
    uploaded = [post for post in state.client.posts if post[0] == "files"]
    assert {post[2]["file_name"].rsplit(".", 1)[-1] for post in uploaded} == {"pdf", "xml"}
    assert len(uploaded) == 2
    await check_itflow_invoice_status(config, state, 12, "test", 1)
    uploaded_after_repoll = [post for post in state.client.posts if post[0] == "files"]
    assert len(uploaded_after_repoll) == 2


def test_pending_jcflow_reconciliation_only_selects_due_submitted_documents(tmp_path: Path):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    db = _db(config)
    db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        (12, "test", 1, "invoice-12", "h1", "submitted", '{"data":{"documento":{"id":701}}}', 100))
    db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        (13, "test", 1, "uncertain-13", "h2", "uncertain", '{"data":{"documento":{"id":702}}}', 100))
    db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        (14, "test", 1, "fresh-14", "h3", "status_3", '{"data":{"documento":{"id":703}}}', 950))
    db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        (15, "test", 1, "waiting-15", "h5", "status_5", '{"data":{"documento":{"id":705}}}', 100))
    db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        (16, "test", 1, "dead-letter-16", "h6", "status_6", '{"data":{"documento":{"id":706}}}', 100))
    db.execute("INSERT INTO jcflow_issuances(invoice_id,environment,document_type,reference,payload_hash,state,response_json,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        (17, "test", 1, "rejected-17", "h7", "status_4", '{"data":{"documento":{"id":707}}}', 100))
    db.execute("INSERT INTO jcflow_note_issuances(invoice_id,environment,document_type,operation_reference,reference,payload_hash,request_json,state,response_json,updated_at,attempts,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        (12, "test", 4, "note-1", "credit-12", "h4", "{}", "status_3", '{"submission":{"data":{"documento":{"id":704}}}}', 100, 1, "idem"))
    db.commit()
    db.close()

    pending = list_pending_jcflow_status_checks(config, older_than=900, limit=20)
    assert {(item["kind"], item["invoice_id"], item["jcflow_document_id"]) for item in pending} == {
        ("invoice", 12, 701), ("invoice", 15, 705), ("invoice", 16, 706),
        ("invoice_note", 12, 704)}


@pytest.mark.asyncio
async def test_concurrent_manual_and_scheduled_status_checks_are_serialized(monkeypatch, tmp_path: Path):
    config = Config(itflow_base_url="https://itflow.example.test", itflow_api_key="key",
                    jcflow_state_path=str(tmp_path / "state.sqlite"))
    active = 0
    peak = 0

    async def fake_check(*args):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.01)
        active -= 1
        return {"state_code": 3}

    monkeypatch.setattr(jcflow, "_check_itflow_invoice_status_unlocked", fake_check)
    results = await asyncio.gather(*[
        check_itflow_invoice_status(config, None, 44, "test", 1),
        check_itflow_invoice_status(config, None, 44, "test", 1),
    ])
    assert len(results) == 2
    assert peak == 1
