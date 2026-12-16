"""A minimal mock ITFlow v1 API server for end-to-end tests.

Implements just enough of the documented response contract
(https://docs.itflow.org/api) to exercise the MCP server:
- X-API-Key header on GET and POST
- standard {"success", "message", "count", "data"} envelope
"""

from __future__ import annotations

from typing import Any

from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

VALID_KEY = "mock-itflow-key"
VALID_PWD = "mock-decrypt-pwd"
LAST_CREATE: dict[str, Any] | None = None

_CLIENTS = [
    {"client_id": "1", "client_name": "ACME Corp"},
    {"client_id": "2", "client_name": "Globex"},
]
_CONTACTS = [
    {"contact_id": "11", "contact_client_id": "1", "contact_email": "owner@acme.test", "contact_email_alt": ""},
    {"contact_id": "22", "contact_client_id": "2", "contact_email": "owner@globex.test", "contact_email_alt": ""},
]


def _auth_ok(request: Request) -> bool:
    return request.headers.get("x-api-key") == VALID_KEY


async def _read(request: Request) -> JSONResponse:
    if not _auth_ok(request):
        return JSONResponse(
            {"success": "False", "message": "Authentication failed. API key is invalid or has expired."},
            status_code=401,
        )
    module = request.url.path.split("/")[3]
    if module == "credentials" and request.query_params.get("api_key_decrypt_password") != VALID_PWD:
        return JSONResponse({"success": "False", "message": "Decrypt password invalid."})
    if module == "clients":
        data = _CLIENTS
        client_id = request.query_params.get("client_id")
        if client_id:
            data = [c for c in data if c["client_id"] == client_id]
        name = request.query_params.get("client_name")
        if name:
            data = [c for c in data if c["client_name"] == name]
        limit = request.query_params.get("limit")
        if limit:
            data = data[: int(limit)]
        return JSONResponse({"success": "True", "message": "Success", "count": len(data), "data": data})
    if module == "contacts":
        email = request.query_params.get("contact_email", "").casefold()
        data = [row for row in _CONTACTS if not email or email in {
            row["contact_email"].casefold(), row["contact_email_alt"].casefold()
        }]
        return JSONResponse({"success": "True", "message": "Success", "count": len(data), "data": data})
    if module == "products":
        data = [
            {"product_id": "11", "product_type": "service", "product_public": 1, "product_archived_at": None,
             "product_name": "Soporte administrado", "product_description": "Atención técnica mensual",
             "product_price": "2350000.00", "product_currency_code": "COP", "product_frequency": "month",
             "product_cost": "1200000", "product_notes": "INTERNAL", "product_tax_id": 9, "product_vendor_id": 5},
            {"product_id": "12", "product_type": "service", "product_public": 0, "product_archived_at": None,
             "product_name": "Proyecto interno", "product_description": "PRIVATE", "product_price": "1",
             "product_currency_code": "COP", "product_cost": "0"},
            {"product_id": "13", "product_type": "service", "product_public": 1, "product_archived_at": "2026-01-01 00:00:00",
             "product_name": "Servicio archivado", "product_description": "ARCHIVED", "product_price": "1",
             "product_currency_code": "COP"},
            {"product_id": "14", "product_type": "product", "product_public": 1, "product_archived_at": None,
             "product_name": "Equipo publicado erróneamente", "product_description": "HARDWARE", "product_price": "1",
             "product_currency_code": "COP", "product_cost": "0", "product_track_stock": 1},
        ]
        product_id = request.query_params.get("product_id")
        if product_id:
            data = [row for row in data if row["product_id"] == product_id]
        limit = request.query_params.get("limit")
        offset = int(request.query_params.get("offset", "0"))
        if limit:
            data = data[offset:offset + int(limit)]
        return JSONResponse({"success": "True", "message": "Success", "count": len(data), "data": data})
    if module == "projects":
        client_id = request.query_params.get("client_id")
        all_projects = [
            {"project_id": "101", "project_client_id": "41", "project_name": "ACME Migration", "project_start": "2026-01-01", "project_budget_hours": "secret", "stats": {"tickets": 4, "done": 1, "tasks": 2, "tasks_done": 1, "seconds": 99999}, "milestones": [
                {"milestone_id": "501", "milestone_name": "Diseño aprobado", "milestone_description": "Entregar prototipo", "milestone_due_date": "2026-12-20", "milestone_product_name": "Diseño UX", "milestone_quantity": "1", "milestone_unit_price": "500000", "milestone_currency_code": "COP", "milestone_status": "invoice_draft_created", "milestone_acceptance_status": "accepted", "acceptance_client_name": "Private Signer", "acceptance_client_ip": "192.0.2.1", "acceptance_url_key": "private-token", "invoice_prefix": "RS", "invoice_number": "22", "invoice_status": "Draft", "milestone_approval_note": "STAFF ONLY", "approved_by_name": "Private User"},
                {"milestone_id": "502", "milestone_name": "Entrega final", "milestone_status": "invoice_draft_created", "invoice_prefix": "RS", "invoice_number": "23", "invoice_status": "Sent"},
            ]},
            {"project_id": "202", "project_client_id": "2", "project_name": "Globex Internal", "project_start": "2026-01-01", "project_budget_hours": "secret"},
        ]
        data = [row for row in all_projects if not client_id or row["project_client_id"] == client_id]
        project_id = request.query_params.get("project_id")
        if project_id:
            data = [row for row in data if row["project_id"] == project_id]
        return JSONResponse({"success": "True", "message": "Success", "count": len(data), "data": data})
    if module in {"quotes", "contracts", "invoices", "payments", "external_fiscal_documents"}:
        owner_key = {"quotes": "quote_client_id", "contracts": "contract_client_id", "invoices": "invoice_client_id", "payments": "invoice_client_id", "external_fiscal_documents": "client_id"}[module]
        id_key = {"quotes": "quote_id", "contracts": "contract_id", "invoices": "invoice_id", "payments": "payment_id", "external_fiscal_documents": "external_fiscal_document_id"}[module]
        rows = {
            "quotes": [
                {"quote_id": "201", "quote_client_id": "41", "quote_prefix": "COT", "quote_number": "9", "quote_scope": "Desarrollo web", "quote_status": "Accepted", "quote_date": "2026-11-01", "quote_expire": "2026-12-01", "quote_amount": "250000", "quote_currency_code": "COP", "quote_note": "INTERNAL SECRET"},
                {"quote_id": "202", "quote_client_id": "2", "quote_prefix": "OT", "quote_number": "1", "quote_scope": "Other", "quote_status": "Accepted"},
            ],
            "contracts": [
                {"contract_id": "301", "contract_client_id": "41", "contract_name": "Soporte", "contract_type": "support", "contract_status": "Active", "contract_start_date": "2026-01-01", "contract_end_date": "2027-01-01", "contract_details": "Atención de soporte", "contract_notes": "INTERNAL SECRET"},
                {"contract_id": "302", "contract_client_id": "2", "contract_name": "Other", "contract_status": "Active"},
            ],
            "invoices": [
                {"invoice_id": "401", "invoice_client_id": "41", "invoice_prefix": "RS", "invoice_number": "17", "invoice_status": "Sent", "invoice_date": "2026-12-01", "invoice_due": "2026-12-15", "invoice_scope": "Soporte mensual", "invoice_amount": "119000", "invoice_currency_code": "COP", "invoice_note": "INTERNAL SECRET"},
                {"invoice_id": "403", "invoice_client_id": "41", "invoice_prefix": "RS", "invoice_number": "18", "invoice_status": "Draft", "invoice_scope": "INTERNAL DRAFT", "invoice_amount": "999", "invoice_currency_code": "COP", "invoice_note": "INTERNAL SECRET"},
                {"invoice_id": "402", "invoice_client_id": "2", "invoice_prefix": "OT", "invoice_number": "1", "invoice_status": "Sent", "invoice_amount": "9"},
            ],
            "payments": [
                {"payment_id": "501", "invoice_client_id": "41", "payment_date": "2026-12-02", "payment_amount": "119000", "payment_currency_code": "COP", "payment_method": "Transfer", "account_name": "Bank account secret", "payment_reference": "secret"},
                {"payment_id": "502", "invoice_client_id": "2", "payment_date": "2026-12-02", "payment_amount": "500", "invoice_prefix": "OT", "invoice_number": "1"},
            ],
            "external_fiscal_documents": [
                {"external_fiscal_document_id": "601", "client_id": "41", "invoice_id": "401", "related_external_document_id": None,
                 "document_kind": "invoice", "provider_name": "Proveedor externo", "fiscal_prefix": "FE", "fiscal_number": "FE-804",
                 "cufe": "cufe-example", "issue_date": "2026-12-01", "due_date": "2026-12-15", "currency_code": "COP",
                 "subtotal": "100000.00", "discount_amount": "0.00", "tax_amount": "19000.00", "withholding_amount": "0.00",
                 "total_amount": "119000.00", "outstanding_amount": "35000.00", "external_status": "issued",
                 "pdf_file_id": "11", "xml_file_id": "12", "validation_file_id": "13", "notes": "INTERNAL SECRET"},
                {"external_fiscal_document_id": "602", "client_id": "2", "invoice_id": "402", "document_kind": "invoice",
                 "provider_name": "Proveedor externo", "fiscal_number": "OTHER-1", "outstanding_amount": "0.00"},
            ],
        }[module]
        client_id = request.query_params.get("client_id")
        record_id = request.query_params.get(id_key)
        invoice_id = request.query_params.get("invoice_id") if module == "external_fiscal_documents" else None
        data = [row for row in rows if (not client_id or row[owner_key] == client_id)
                and (not record_id or row[id_key] == record_id)
                and (not invoice_id or str(row.get("invoice_id", "")) == invoice_id)]
        return JSONResponse({"success": "True", "message": "Success", "count": len(data), "data": data})
    if module in {"tasks", "tickets"}:
        return JSONResponse({"success": "True", "message": "Success", "count": 0, "data": []})
    return JSONResponse({"success": "True", "message": "Success", "count": 0, "data": []})


async def _create(request: Request) -> JSONResponse:
    global LAST_CREATE
    body = await request.json()
    LAST_CREATE = body
    if not _auth_ok(request):
        return JSONResponse(
            {"success": "False", "message": "Authentication failed. API key is invalid or has expired."},
            status_code=401,
        )
    module = request.url.path.split("/")[3]
    fn = request.url.path.split("/")[4].replace(".php", "")
    if module == "credentials" and body.get("api_key_decrypt_password") != VALID_PWD:
        return JSONResponse({"success": "False", "message": "Decrypt password invalid."})
    return JSONResponse(
        {"success": "True", "message": f"{module}/{fn} ok", "count": "1", "data": [{"insert_id": 99}]}
    )


async def _post(request: Request) -> JSONResponse:
    # any POST function that is not create (update/delete/resolve/archive)
    return await _create(request)


async def _health(request: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


routes = [
    Route("/health", _health),
    Route("/api/v1/{module}/read.php", _read, methods=["GET"]),
    Route("/api/v1/{module}/create.php", _create, methods=["POST"]),
    Route("/api/v1/{module}/{fn}.php", _post, methods=["POST"]),
]

app = Starlette(routes=routes)
