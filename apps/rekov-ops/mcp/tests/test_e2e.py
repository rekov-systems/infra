"""End-to-end tests: real `itflow-mcp-server` process against a mock ITFlow.

- stdio transport: spawns the installed module with the MCP SDK's high-level
  Client and calls tools that hit the mock ITFlow instance.
- HTTP transport: spawns `serve-http`, checks Bearer auth (MCP_API_KEY) and a
  tool call over streamable HTTP.
"""

from __future__ import annotations

import asyncio
import json
import os
import socket
import subprocess
import sys

import httpx2
import pytest
import uvicorn
from mcp import Client
from mcp.client.session import ClientSession
from mcp.client.stdio import StdioServerParameters
from mcp.client.streamable_http import streamable_http_client

from tests.mock_itflow import app as mock_itflow_app

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class MockITFlow:
    def __init__(self):
        self.port = _free_port()
        self.config = uvicorn.Config(mock_itflow_app, host="127.0.0.1", port=self.port, log_level="error")
        self.server = uvicorn.Server(self.config)
        self._task: asyncio.Task | None = None

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    async def start(self):
        self._task = asyncio.create_task(self.server.serve())
        for _ in range(100):
            if self.server.started:
                return
            await asyncio.sleep(0.05)
        raise RuntimeError("mock ITFlow did not start")

    async def stop(self):
        self.server.should_exit = True
        if self._task:
            await self._task


def _env(mock: MockITFlow, **extra) -> dict[str, str]:
    env = dict(os.environ)
    env.update(
        ITFLOW_BASE_URL=mock.base_url,
        ITFLOW_API_KEY="mock-itflow-key",
        ITFLOW_API_KEY_PASSWORD="mock-decrypt-pwd",
        MCP_TOOL_PROFILE="internal",
        MCP_IDENTITY_SIGNING_SECRET="x" * 64,
        MCP_LOG_LEVEL="WARNING",
    )
    env.update({k: v for k, v in extra.items() if v is not None})
    return env


def _server_params(env: dict[str, str], *args: str) -> StdioServerParameters:
    return StdioServerParameters(
        command=sys.executable,
        args=["-m", "itflow_mcp_server", *args],
        env=env,
        cwd=PROJECT_ROOT,
    )


@pytest.fixture()
async def mock():
    m = MockITFlow()
    await m.start()
    yield m
    await m.stop()


def _tool_text(result) -> dict:
    assert not result.is_error, f"tool returned error: {result.content[0].text}"
    return json.loads(result.content[0].text)


async def test_stdio_tool_list_and_calls(mock):
    env = _env(mock, MCP_TOOL_PERMISSIONS="read,write,delete")
    async with Client(_server_params(env)) as client:
        tools = await client.list_tools()
        names = {t.name for t in tools.tools}
        expected = {
            "itflow_status",
            "itflow_list_modules",
            "clients_read",
            "assets_create",
            "tickets_create",
            "credentials_read",
            "credentials_create",
            "domains_read",
            "invoices_read",
            "projects_read",
            "tasks_read",
        }
        assert expected <= names, f"missing tools: {expected - names}"
        assert {"projects_read", "projects_create", "tasks_read", "tasks_create", "invoices_mark_sent"} <= names

        # status + ping (live call against mock ITFlow)
        data = _tool_text(await client.call_tool("itflow_status", {"ping": True}))
        assert data["ready"] is True
        assert data["ping"]["ok"] is True

        # ITFlow is an internal operations tool; staff use it through the internal profile.
        private_read = await client.call_tool("clients_read", {"limit": 10})
        assert not private_read.is_error

        # module discovery
        data = _tool_text(await client.call_tool("itflow_list_modules", {}))
        assert {m["name"] for m in data["modules"]} >= {"clients", "tickets", "assets"}


async def test_stdio_missing_required_arg_rejected(mock):
    env = _env(mock, MCP_TOOL_PERMISSIONS="read,write")
    async with Client(_server_params(env)) as client:
        # tickets_create requires ticket_subject
        result = await client.call_tool("tickets_create", {"client_id": 1})
        assert result.is_error


async def test_stdio_bad_itflow_key_returns_tool_error(mock):
    env = _env(mock, ITFLOW_API_KEY="wrong-key")
    async with Client(_server_params(env)) as client:
        result = await client.call_tool("itflow_status", {"ping": True})
        assert not result.is_error
        assert json.loads(result.content[0].text)["ping"]["ok"] is False


# ---------------------------------------------------------------------------
# MCP_TOOL_PERMISSIONS: tools are gated by what they do to an ITFlow object
# (read = fetch only, write = create/modify, delete = remove). Disallowed
# tools are not registered, so they never appear in tools/list.
# ---------------------------------------------------------------------------

READ_ONLY_TOOLS = {
    "itflow_status",
    "itflow_list_modules",
    "assets_read",
    "clients_read",
    "contacts_read",
    "contracts_read",
    "credentials_read",
    "documents_read",
    "domains_read",
    "expenses_read",
    "external_fiscal_documents_read",
    "invoices_read",
    "projects_read",
    "tasks_read",
    "invoice_items_read",
    "locations_read",
    "networks_read",
    "payments_read",
    "products_read",
    "quotes_read",
    "quotes_read",
    "software_read",
    "tickets_read",
    "vendors_read",
    "certificates_read",
}


async def _tool_names(mock, **extra) -> set[str]:
    env = _env(mock, **extra)
    async with Client(_server_params(env)) as client:
        tools = await client.list_tools()
        return {t.name for t in tools.tools}


async def test_stdio_read_only_by_default(mock):
    # No MCP_TOOL_PERMISSIONS set -> read-only: 20 read + 2 helper tools,
    # no create/update/archive/resolve/delete tools at all.
    names = await _tool_names(mock)
    assert names == READ_ONLY_TOOLS
    assert "tickets_create" not in names
    assert "assets_delete" not in names


async def test_stdio_read_write_permissions(mock):
    names = await _tool_names(mock, MCP_TOOL_PERMISSIONS="read,write")
    # write-tier tools are exposed ...
    assert {"tickets_create", "clients_update", "contacts_archive", "tickets_resolve"} <= names
    # ...but delete-tier tools are still hidden
    assert "assets_delete" not in names
    assert "contacts_delete" not in names
    assert {"projects_create", "projects_update", "tasks_create", "tasks_complete", "invoices_mark_sent"} <= names


async def test_public_profile_exposes_only_explicitly_published_service_catalog(mock):
    env = _env(mock, MCP_TOOL_PROFILE="public", MCP_TOOL_PERMISSIONS="read")
    async with Client(_server_params(env)) as client:
        tools = {tool.name: tool for tool in (await client.list_tools()).tools}
        assert "products_read" in tools
        assert "explicitly published" in tools["products_read"].description.lower()
        result = _tool_text(await client.call_tool("products_read", {"limit": 50, "offset": 0}))
        assert result["count"] == 1
        assert result["data"] == [{
            "product_id": "11", "name": "Soporte administrado",
            "description": "Atención técnica mensual", "price": "2350000.00",
            "currency": "COP", "billing_frequency": "month",
        }]


async def test_stdio_delete_permission_exposes_delete_tools(mock):
    names = await _tool_names(mock, MCP_TOOL_PERMISSIONS="read,write,delete")
    assert "assets_delete" in names
    assert "contacts_delete" in names
    assert "projects_delete" not in names
    assert "tasks_delete" not in names
    assert {"projects_read", "projects_create", "tasks_read", "invoices_mark_sent"} <= names


async def test_stdio_status_reports_permissions(mock):
    env = _env(mock, MCP_TOOL_PERMISSIONS="read,write")
    async with Client(_server_params(env)) as client:
        data = _tool_text(await client.call_tool("itflow_status", {}))
        assert data["tool_permissions"] == ["read", "write"]
        # list_modules only reports tools that are actually enabled
        data = _tool_text(await client.call_tool("itflow_list_modules", {}))
        assert data["tool_permissions"] == ["read", "write"]
        listed = {t["tool"] for m in data["modules"] for t in m["tools"]}
        assert "assets_delete" not in listed
        assert "tickets_create" in listed


async def test_stdio_invalid_permission_level_refuses_to_start(mock):
    env = _env(mock, MCP_TOOL_PERMISSIONS="read,bogus")
    proc = subprocess.run(
        [sys.executable, "-m", "itflow_mcp_server", "serve"],
        env=env,
        cwd=PROJECT_ROOT,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert proc.returncode != 0
    assert "MCP_TOOL_PERMISSIONS" in proc.stderr
    assert "bogus" in proc.stderr


async def test_http_requires_bearer_key(mock, tmp_path):
    port = _free_port()
    env = _env(
        mock,
        MCP_API_KEY="mcp-secret-key-123",
        MCP_HTTP_PORT=str(port),
        MCP_HTTP_HOST="127.0.0.1",
        MCP_TOOL_PERMISSIONS="read",
    )
    proc = subprocess.Popen(
        [sys.executable, "-m", "itflow_mcp_server", "serve-http"],
        env=env,
        cwd=PROJECT_ROOT,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        for _ in range(200):
            if proc.poll() is not None:
                raise RuntimeError(f"server exited early: {proc.stderr.read().decode()[:1000]}")
            try:
                async with httpx2.AsyncClient() as hc:
                    r = await hc.get(f"http://127.0.0.1:{port}/health", timeout=2)
                if r.status_code == 200:
                    break
            except (httpx2.HTTPError, OSError):
                await asyncio.sleep(0.1)
        else:
            raise RuntimeError("HTTP server did not come up")

        async with httpx2.AsyncClient(base_url=f"http://127.0.0.1:{port}", timeout=10) as hc:
            # no key -> 401
            r = await hc.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}})
            assert r.status_code == 401

            # wrong key -> 401
            r = await hc.post(
                "/mcp",
                headers={"Authorization": "Bearer wrong"},
                json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
            )
            assert r.status_code == 401

        # full MCP session with the right key
        http_client = httpx2.AsyncClient(
            headers={"Authorization": "Bearer mcp-secret-key-123"},
            timeout=httpx2.Timeout(10, read=30),
            follow_redirects=True,
        )
        async with http_client:
            async with streamable_http_client(f"http://127.0.0.1:{port}/mcp", http_client=http_client) as (
                read,
                write,
            ):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    result = await session.call_tool("clients_read", {"limit": 1})
                    assert not result.is_error
                    data = json.loads(result.content[0].text)
                    assert data["count"] == 1
                    assert data["data"][0]["client_id"] == "1"
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


async def test_public_profile_requires_verified_contact_for_customer_records(mock):
    env = _env(mock, MCP_TOOL_PROFILE="public", MCP_TOOL_PERMISSIONS="read,write")
    async with Client(_server_params(env)) as client:
        listed = await client.list_tools()
        by_name = {tool.name: tool for tool in listed.tools}
        assert {
            "itflow_status", "itflow_list_modules", "tickets_create",
            "projects_read", "tasks_read", "tasks_create", "tickets_read",
            "quotes_read", "contracts_read", "invoices_read", "payments_read", "products_read",
            "external_fiscal_documents_read",
            "itflow_request_email_code", "itflow_verify_email_code",
            "clients_read", "projects_update",
        } <= set(by_name)
        ticket = by_name["tickets_create"]
        assert "client_id" not in ticket.input_schema.get("properties", {})
        assert "ticket_contact_id" not in ticket.input_schema.get("properties", {})
        assert "SOLO PARA PERSONAL REKOV" in by_name["clients_read"].description
        assert "client_id" not in by_name["projects_read"].input_schema.get("properties", {})
        for name in ("quotes_read", "contracts_read", "invoices_read", "payments_read", "external_fiscal_documents_read"):
            assert "client_id" not in by_name[name].input_schema.get("properties", {})
        assert "correo que ya está registrado" in by_name["itflow_request_email_code"].description
        assert "código de seis dígitos" in by_name["itflow_verify_email_code"].description
        from tests import mock_itflow
        mock_itflow.LAST_CREATE = None
        result = await client.call_tool("tickets_create", {
            "client_id": 1234,
            "ticket_contact_id": 7,
            "ticket_subject": "Support request",
            "ticket_details": "Please contact me",
            "ticket_priority": "High",
        })
        assert result.is_error
        assert mock_itflow.LAST_CREATE is None
        blocked_update = await client.call_tool("projects_update", {
            "project_id": 101, "client_id": 41, "project_name": "LLM must not change this",
        })
        assert blocked_update.is_error


async def test_public_project_read_requires_identity_and_forces_verified_client(mock):
    import sqlite3
    import tempfile
    from itflow_mcp_server.identity import ConversationIdentity
    from itflow_mcp_server.identity import create_identity_token
    secret = "x" * 64
    state_path = tempfile.mktemp(prefix="itflow-verified-", suffix=".sqlite3")
    identity = ConversationIdentity("rekov-org", "web", "visitor-abc", "session-abc")
    db = sqlite3.connect(state_path)
    db.execute("CREATE TABLE verified_conversations (conversation TEXT PRIMARY KEY, email TEXT, client_id INTEGER, contact_id INTEGER, expires INTEGER)")
    db.execute("INSERT INTO verified_conversations VALUES(?,?,?,?,?)", (identity.key, "owner@acme.test", 41, 11, 4102444800))
    db.commit()
    db.close()
    env = _env(mock, MCP_TOOL_PROFILE="public", MCP_TOOL_PERMISSIONS="read,write",
               MCP_IDENTITY_SIGNING_SECRET=secret, MCP_VERIFICATION_STATE_PATH=state_path)
    port = _free_port()
    env.update(MCP_API_KEY="public-mcp-secret", MCP_HTTP_PORT=str(port), MCP_HTTP_HOST="127.0.0.1")
    proc = subprocess.Popen([sys.executable, "-m", "itflow_mcp_server", "serve-http"],
                            env=env, cwd=PROJECT_ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    token = create_identity_token(secret=secret, org_id=identity.org_id, channel=identity.channel,
                                  subject=identity.subject, session_id=identity.session_id)
    try:
        for _ in range(200):
            if proc.poll() is not None:
                raise RuntimeError(proc.stderr.read().decode()[:1000])
            try:
                async with httpx2.AsyncClient() as hc:
                    response = await hc.get(f"http://127.0.0.1:{port}/health", timeout=2)
                if response.status_code == 200:
                    break
            except (httpx2.HTTPError, OSError):
                await asyncio.sleep(0.1)
        headers = {"Authorization": "Bearer public-mcp-secret", "X-ChatterMate-Identity": token}
        hc = httpx2.AsyncClient(headers=headers, timeout=httpx2.Timeout(10, read=30), follow_redirects=True)
        async with hc:
            async with streamable_http_client(f"http://127.0.0.1:{port}/mcp", http_client=hc) as (read, write):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    foreign = await session.call_tool("projects_read", {"project_id": 202})
                    assert not foreign.is_error
                    assert json.loads(foreign.content[0].text)["count"] == 0
                    result = await session.call_tool("projects_read", {"project_id": 101})
                    assert not result.is_error
                    data = json.loads(result.content[0].text)
                    assert data["count"] == 1
                    assert data["data"][0]["project_name"] == "ACME Migration"
                    assert data["data"][0]["project_status"] == "in_progress"
                    assert data["data"][0]["progress_percent"] == 50
                    milestone = data["data"][0]["milestones"][0]
                    assert milestone["milestone_name"] == "Diseño aprobado"
                    assert milestone["milestone_status"] == "ready"
                    assert milestone["acceptance_status"] == "accepted"
                    assert "acceptance_client_name" not in milestone
                    assert "acceptance_client_ip" not in milestone
                    assert "acceptance_url_key" not in milestone
                    assert "invoice_status" not in milestone
                    assert "invoice_prefix" not in milestone
                    assert "milestone_approval_note" not in milestone
                    assert "approved_by_name" not in milestone
                    issued = data["data"][0]["milestones"][1]
                    assert "fiscal_status" not in issued
                    assert "invoice_jcflow_document_id" not in issued
                    assert "project_budget_hours" not in data["data"][0]
                    assert "stats" not in data["data"][0]

                    quote = await session.call_tool("quotes_read", {"quote_id": 201})
                    quote_data = json.loads(quote.content[0].text)
                    assert quote_data["count"] == 1
                    assert quote_data["data"][0]["quote_status"] == "Accepted"
                    assert "quote_note" not in quote_data["data"][0]

                    contract = await session.call_tool("contracts_read", {"contract_id": 301})
                    contract_data = json.loads(contract.content[0].text)
                    assert contract_data["count"] == 1
                    assert contract_data["data"][0]["contract_name"] == "Soporte"
                    assert "contract_notes" not in contract_data["data"][0]

                    invoice = await session.call_tool("invoices_read", {"invoice_id": 401})
                    invoice_data = json.loads(invoice.content[0].text)
                    assert invoice_data["count"] == 1
                    assert invoice_data["data"][0]["document_type"] == "internal_administrative_billing_record"
                    assert "not an electronic sales invoice" in invoice_data["data"][0]["fiscal_notice"]
                    assert "invoice_prefix" in invoice_data["data"][0]
                    assert "invoice_jcflow_document_id" not in invoice_data["data"][0]
                    assert "invoice_note" not in invoice_data["data"][0]

                    drafts = await session.call_tool("invoices_read", {})
                    draft_data = json.loads(drafts.content[0].text)
                    assert draft_data["count"] == 1
                    assert all(row["invoice_id"] != 403 for row in draft_data["data"])

                    payment = await session.call_tool("payments_read", {"invoice_id": 401})
                    payment_data = json.loads(payment.content[0].text)
                    assert payment_data["count"] == 1
                    assert payment_data["data"][0]["payment_amount"] == "119000"
                    assert "fiscal_number" not in payment_data["data"][0]
                    assert "account_name" not in payment_data["data"][0]
                    assert "payment_reference" not in payment_data["data"][0]

                    external_documents = await session.call_tool("external_fiscal_documents_read", {"invoice_id": 401})
                    external_data = json.loads(external_documents.content[0].text)
                    assert external_data["count"] == 1
                    external_document = external_data["data"][0]
                    assert external_document["fiscal_number"] == "FE-804"
                    assert external_document["outstanding_amount"] == "35000.00"
                    assert external_document["record_type"] == "manually_recorded_external_fiscal_document"
                    assert "pdf_file_id" not in external_document
                    assert "xml_file_id" not in external_document
                    assert "notes" not in external_document
                    assert "not independently validated" in external_document["verification_notice"]
                    assert "client_id" not in external_document
                    foreign_external_document = await session.call_tool(
                        "external_fiscal_documents_read", {"external_fiscal_document_id": 602},
                    )
                    assert json.loads(foreign_external_document.content[0].text)["count"] == 0
                    private = await session.call_tool("clients_read", {})
                    assert private.is_error

        # The same MCP endpoint and tool set can serve an authenticated Rekov
        # staff conversation. Only a server-signed staff claim unlocks the
        # internal operations that remain unavailable to public customers.
        staff_token = create_identity_token(
            secret=secret, org_id=identity.org_id, channel="web",
            subject="staff-session-user", session_id="staff-session",
            actor_type="staff", staff_user_id="17",
        )
        async with httpx2.AsyncClient(
            headers={"Authorization": "Bearer public-mcp-secret", "X-ChatterMate-Identity": staff_token},
            timeout=httpx2.Timeout(10, read=30), follow_redirects=True,
        ) as staff_http:
            async with streamable_http_client(f"http://127.0.0.1:{port}/mcp", http_client=staff_http) as (read, write):
                async with ClientSession(read, write) as staff_session:
                    await staff_session.initialize()
                    internal = await staff_session.call_tool("clients_read", {})
                    assert not internal.is_error
                    staff_data = json.loads(internal.content[0].text)
                    assert staff_data["count"] == 2
                    assert {row["client_name"] for row in staff_data["data"]} == {"ACME Corp", "Globex"}
                    update = await staff_session.call_tool("projects_update", {
                        "project_id": 101, "client_id": 41, "project_name": "Staff update",
                    })
                    assert not update.is_error
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
