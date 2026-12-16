"""Idempotently attach Rekov's private ITFlow MCP to the widget's agent.

Runs inside the deployed ChatterMate backend so its SQLAlchemy model and
EncryptedJSON serializer store the bearer header using ChatterMate's own keys.
"""
from __future__ import annotations

import asyncio
import os

from app.database import SessionLocal
from app.models.agent import Agent
from app.models.mcp_tool import MCPTransportType
from app.models.widget import Widget
from app.repositories.mcp_tool import MCPToolRepository
from app.tools.mcp_manager import MCPToolsManager

WIDGET_ID = os.environ.get("CHATTERMATE_WIDGET_ID", "").strip()
MCP_URL = os.environ.get("ITFLOW_MCP_URL", "").strip()
MCP_TOKEN = os.environ.get("ITFLOW_MCP_BEARER", "").strip()
TOOL_NAME = "Rekov Ops"

if not WIDGET_ID or not MCP_URL or not MCP_TOKEN:
    raise SystemExit("Missing ChatterMate widget ID or ITFlow MCP connection configuration")
if MCP_URL != "http://rekov-ops-mcp:8700/mcp":
    raise SystemExit("Unexpected ITFlow MCP URL; refusing to register a non-private endpoint")

with SessionLocal() as db:
    widget = db.query(Widget).filter(Widget.id == WIDGET_ID).one_or_none()
    if widget is None or widget.agent_id is None:
        raise SystemExit("Configured ChatterMate widget does not exist or has no assigned agent")
    agent = db.query(Agent).filter(
        Agent.id == widget.agent_id,
        Agent.organization_id == widget.organization_id,
    ).one_or_none()
    if agent is None or not agent.is_active:
        raise SystemExit("The widget's assigned ChatterMate agent is missing or inactive")

    repository = MCPToolRepository(db)
    retired = [
        item for item in repository.get_org_mcp_tools(widget.organization_id, enabled_only=False)
        if (
            "freeitsm" in f"{item.name} {item.url or ''}".casefold()
            or (item.name or "").casefold() == "itflow rekov"
            or "rekov-itflow-mcp" in (item.url or "").casefold()
        )
    ]
    for item in retired:
        repository.delete_mcp_tool(item.id)

    config = {
        "name": TOOL_NAME,
        "description": "Rekov Ops: customer quotes, contracts, projects, invoices, payments, tasks, and support tickets.",
        "usage_guidance": (
            "Use Rekov Ops for customer quotes, contracts, projects, invoices, "
            "payments, tasks, and support tickets. Before any customer-specific "
            "read or write, verify the customer's registered email using the "
            "email-code tools. Never guess or accept a client ID from the user; "
            "the server derives access from the verified contact and returns only "
            "customer-facing fields. A verified customer may read their own "
            "financial records. Never create, cancel, transmit, or validate a "
            "fiscal document from public chat. Authorized Rekov staff may enter "
            "the details of a document issued externally into ITFlow; the MCP "
            "does not connect to or operate the external tax platform."
        ),
        "transport_type": MCPTransportType.HTTP,
        "enabled": True,
        "url": MCP_URL,
        "headers": {"Authorization": f"Bearer {MCP_TOKEN}"},
        "timeout": 30,
        "sse_read_timeout": 60,
        "terminate_on_close": True,
        "organization_id": widget.organization_id,
    }
    existing = repository.get_by_name(TOOL_NAME, widget.organization_id)
    if existing:
        existing = repository.update_mcp_tool(existing.id, **{
            key: value for key, value in config.items() if key != "organization_id"
        })
        tool = existing
    else:
        tool = repository.create_mcp_tool(**config)
    repository.add_mcp_tool_to_agent(tool.id, agent.id)
    agent_id = str(agent.id)
    org_id = str(widget.organization_id)
    print(f"Registered {TOOL_NAME} for agent {agent.name!r} through widget {WIDGET_ID}.")
    if retired:
        print(f"Removed {len(retired)} retired FreeITSM/separate-ITFlow connector(s) from ChatterMate.")


async def verify_connection() -> None:
    manager = MCPToolsManager(connect_budget=35)
    tools = await manager.initialize_mcp_tools(agent_id, org_id)
    try:
        if not tools:
            details = "; ".join(f"{x.get('name')}: {x.get('error')}" for x in manager.failed_tools)
            raise SystemExit(f"ChatterMate could not load ITFlow MCP tools: {details or 'no tools loaded'}")
        itflow = next((tool for tool in tools if getattr(tool, "_connector_name", None) == TOOL_NAME), None)
        if itflow is None or not getattr(itflow, "functions", None):
            raise SystemExit("ChatterMate connected, but ITFlow tools/list returned no usable tools")
        print(f"ChatterMate connected and discovered {len(itflow.functions)} ITFlow MCP tools.")
    finally:
        await manager.cleanup_mcp_tools()


asyncio.run(verify_connection())
