"""MCP server exposing ITFlow v1 API modules as tools.

Tools are generated from the declarative specs in :mod:`itflow_mcp_server.specs`
(one tool per ``{module}_{function}``), so every documented ITFlow endpoint
becomes an agent-callable tool.

Transports
----------
- ``stdio``: for local MCP clients (Claude Desktop, IDE plugins, ...).
  No API key is required for the MCP layer itself.
- ``streamable-http``: for remote/network access. Requires ``MCP_API_KEY``;
  clients must send ``Authorization: Bearer <MCP_API_KEY>``.

Tool permissions
----------------
``MCP_TOOL_PERMISSIONS`` gates which tools are exposed to the AI, tiered by
what the underlying ITFlow call does to an object:

- ``read``   - list/fetch records only (never changes anything)
- ``write``  - creates or modifies records (create/update/archive/unarchive/resolve)
- ``delete`` - permanently removes records (delete)

Unset defaults to ``read`` only. A tool is registered only when its tier is
allowed, so disallowed tools are invisible to the AI (they never appear in
``tools/list``). ``itflow_status`` and ``itflow_list_modules`` are always
available.
"""

from __future__ import annotations

import asyncio
import json
import logging
from contextlib import asynccontextmanager
from datetime import date
from typing import Any, Callable

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations

from .config import SERVER_NAME, SERVER_VERSION, Config, ConfigError
from .itflow import ITFlowClient, ITFlowError
from .specs import MODULES, FunctionSpec, ModuleSpec, all_functions
from .identity import require_identity
from .verification import confirm_email_code, request_email_code, verified_contact

logger = logging.getLogger("itflow_mcp_server")

TYPE_MAP: dict[str, str] = {"int": "int", "str": "str", "float": "float", "bool": "bool"}

# Permission tier for each ITFlow function, by what it does to an object.
#   read   - fetches records, changes nothing
#   write  - creates or modifies records (archive/unarchive/resolve change
#            state but are reversible, so they are not destructive)
#   delete - permanently removes records
ACTION_TIER: dict[str, str] = {
    "read": "read",
    "create": "write",
    "update": "write",
    "archive": "write",
    "unarchive": "write",
    "resolve": "write",
    "complete": "write",
    "reopen": "write",
    "apply_template": "write",
    "mark_sent": "write",
    "delete": "delete",
}

TIER_DESCRIPTIONS: dict[str, str] = {
    "read": "read tools (list/fetch records only)",
    "write": "write tools (create/update/archive/unarchive/resolve)",
    "delete": "delete tools (permanently remove records)",
}


class ServerState:
    """Holds the lazily-created ITFlow client for the process."""

    def __init__(self, config: Config):
        self.config = config
        self._client: ITFlowClient | None = None
        self._lock = asyncio.Lock()

    async def get_client(self) -> ITFlowClient:
        if self._client is None:
            async with self._lock:
                if self._client is None:
                    self._client = ITFlowClient(self.config)
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None


def _tool_name(module: str, function: str) -> str:
    return f"{module}_{function}"


def _tool_description(module: ModuleSpec, fn: FunctionSpec) -> str:
    parts = [f"ITFlow API - {module.name}/{fn.name}. {fn.description}"]
    parts.append(f"Module: {module.purpose}")
    if fn.notes:
        parts.append(fn.notes)
    return " ".join(parts)


def _build_handler_source(fields, impl_name: str) -> str:
    """Generate an async function with an explicit signature.

    Python requires defaulted parameters last, so required fields are
    emitted first (the JSON schema's required list is order-independent).
    """
    ordered = [fl for fl in fields if fl.required] + [fl for fl in fields if not fl.required]
    params: list[str] = []
    for field in ordered:
        py_type = TYPE_MAP[field.kind]
        if field.required:
            params.append(f"{field.name}: {py_type}")
        else:
            params.append(f"{field.name}: {py_type} | None = None")
    args = ", ".join(f"{p.name}={p.name}" for p in ordered)
    param_src = ", ".join(params)
    return (
        f"async def handler({param_src}):\n"
        f"    return await {impl_name}({args})\n"
    )


def _decrypt_password(config: Config) -> dict[str, Any] | None:
    """ITFlow requires api_key_decrypt_password for ALL credential operations
    (reads included), so it must ride in the query string on GET requests."""
    if config.itflow_api_key_password:
        return {"api_key_decrypt_password": config.itflow_api_key_password}
    return None


def _make_impl(state: ServerState, module: ModuleSpec, fn: FunctionSpec) -> Callable:
    async def impl(**kwargs: Any) -> dict[str, Any]:
        args = {k: v for k, v in kwargs.items() if v is not None}
        if state.config.tool_profile == "public":
            if module.name == "products" and fn.name == "read":
                try:
                    payload = await (await state.get_client()).read(module.name, args)
                except (ITFlowError, ConfigError) as exc:
                    raise ToolError("No se pudo consultar el catálogo de servicios.") from exc
                return _public_read_result(module.name, payload)
            elif module.name == "tickets" and fn.name == "create":
                require_identity()
                verified = verified_contact(state.config)
                args = {key: value for key, value in args.items()
                        if key in {"ticket_subject", "ticket_details", "ticket_priority", "ticket_project_id"}}
                client_id = int(verified["client_id"])
                if args.get("ticket_project_id"):
                    project_id = int(args["ticket_project_id"])
                    try:
                        project_result = await (await state.get_client()).read("projects", {
                            "project_id": project_id, "client_id": client_id,
                        })
                        project_rows = project_result.get("data", [])
                        project_rows = [project_rows] if isinstance(project_rows, dict) else project_rows
                        if not isinstance(project_rows, list) or len(project_rows) != 1 or int(project_rows[0].get("project_client_id", 0)) != client_id:
                            raise ToolError("The project is not available in the verified customer's account")
                    except ToolError:
                        raise
                    except (KeyError, TypeError, ValueError, ITFlowError, ConfigError) as exc:
                        raise ToolError("Could not validate the project against the verified customer") from exc
                args["client_id"] = client_id
                args["ticket_contact_id"] = int(verified["contact_id"])
            elif module.name == "tasks" and fn.name == "create":
                require_identity()
                verified = verified_contact(state.config)
                args = {key: value for key, value in args.items()
                        if key in {"ticket_id", "task_name", "task_completion_estimate"}}
                try:
                    ticket = await (await state.get_client()).read("tickets", {
                        "ticket_id": int(args["ticket_id"]), "client_id": int(verified["client_id"]),
                    })
                    rows = ticket.get("data", [])
                    rows = [rows] if isinstance(rows, dict) else rows
                    if (not isinstance(rows, list) or len(rows) != 1
                            or int(rows[0].get("ticket_client_id", 0)) != int(verified["client_id"])):
                        raise ToolError("The ticket is not available in the verified customer's account")
                except ToolError:
                    raise
                except (KeyError, TypeError, ValueError, ITFlowError, ConfigError) as exc:
                    raise ToolError("Could not validate the ticket against the verified customer") from exc
                args["client_id"] = int(verified["client_id"])
            elif (module.name, fn.name) in {
                ("projects", "read"), ("tasks", "read"), ("tickets", "read"),
                ("quotes", "read"), ("contracts", "read"), ("invoices", "read"), ("payments", "read"),
            }:
                require_identity()
                verified = verified_contact(state.config)
                args["client_id"] = int(verified["client_id"])
                # Never let model supplied object ids escape the verified customer's scope.
                try:
                    payload = await (await state.get_client()).read(module.name, args)
                except (ITFlowError, ConfigError) as exc:
                    raise ToolError(str(exc)) from exc
                return _public_read_result(module.name, _scope_public_rows(module.name, payload, int(verified["client_id"])))
            else:
                raise ToolError("This operation is unavailable to the public Rekov assistant")
        elif state.config.tool_profile != "internal":
            raise ToolError("MCP_TOOL_PROFILE must be public or internal")
        client = await state.get_client()
        try:
            if fn.name == "read":
                payload = await client.read(
                    module.name,
                    args,
                    extra_query=_decrypt_password(state.config) if module.name == "credentials" else None,
                )
            else:
                payload = await client.post(
                    module.name,
                    fn.name,
                    args,
                    include_api_key_password=(module.name == "credentials"),
                )
        except (ITFlowError, ConfigError) as exc:
            raise ToolError(str(exc)) from exc
        return payload

    return impl


def _scope_public_rows(module: str, payload: dict[str, Any], client_id: int) -> dict[str, Any]:
    """Enforce tenant scope even when the ITFlow API key itself sees every client."""
    data = payload.get("data", [])
    rows = [data] if isinstance(data, dict) else data if isinstance(data, list) else []
    owner_fields = {
        "projects": "project_client_id", "tickets": "ticket_client_id",
        "tasks": "ticket_client_id", "quotes": "quote_client_id", "contracts": "contract_client_id",
        "invoices": "invoice_client_id", "payments": "invoice_client_id",
    }
    owner_field = owner_fields[module]
    scoped = [row for row in rows if isinstance(row, dict) and str(row.get(owner_field, "")) == str(client_id)]
    result = dict(payload)
    result["count"] = len(scoped)
    result["data"] = scoped
    return result


def _public_read_result(module: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Return a narrow customer view; omit internal notes, credentials and account metadata."""
    data = payload.get("data", [])
    rows = [data] if isinstance(data, dict) else data if isinstance(data, list) else []
    safe: list[dict[str, Any]] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        if module == "quotes":
            safe.append({key: row[key] for key in (
                "quote_id", "quote_prefix", "quote_number", "quote_scope", "quote_status",
                "quote_date", "quote_expire", "quote_amount", "quote_currency_code",
            ) if key in row})
        elif module == "products":
            # The internal catalog contains cost, notes, stock, vendor and tax
            # metadata. Only explicitly published, active services are public.
            archived = row.get("product_archived_at")
            if (str(row.get("product_public", "0")) not in {"1", "True", "true"}
                    or row.get("product_type") != "service"
                    or archived not in (None, "", "0", 0, False, "0000-00-00 00:00:00")):
                continue
            safe.append({
                "product_id": row.get("product_id"),
                "name": row.get("product_name"),
                "description": row.get("product_description"),
                "price": row.get("product_price"),
                "currency": row.get("product_currency_code"),
                "billing_frequency": row.get("product_frequency"),
            })
        elif module == "contracts":
            safe.append({key: row[key] for key in (
                "contract_id", "contract_name", "contract_type", "contract_status",
                "contract_start_date", "contract_end_date", "contract_auto_renew",
                "contract_notice_days", "contract_details",
            ) if key in row})
        elif module == "invoices":
            # Public chat sees fiscal documents, not internal invoice drafts or numbering.
            if not row.get("invoice_jcflow_document_id"):
                continue
            safe.append({key: row[key] for key in (
                "invoice_id", "invoice_date", "invoice_due", "invoice_scope", "invoice_amount",
                "invoice_currency_code", "invoice_jcflow_status", "invoice_jcflow_state_code",
                "invoice_jcflow_issued_at", "invoice_jcflow_fiscal_id", "invoice_jcflow_fiscal_scheme",
            ) if key in row} | {
                "fiscal_prefix": row.get("invoice_jcflow_prefix"),
                "fiscal_number": row.get("invoice_jcflow_number"),
            })
        elif module == "payments":
            if not row.get("invoice_jcflow_document_id"):
                continue
            safe.append({key: row[key] for key in (
                "payment_id", "payment_date", "payment_amount", "payment_currency_code", "payment_method",
            ) if key in row} | {
                "fiscal_prefix": row.get("invoice_jcflow_prefix"),
                "fiscal_number": row.get("invoice_jcflow_number"),
                "fiscal_status": row.get("invoice_jcflow_status"),
                "fiscal_state_code": row.get("invoice_jcflow_state_code"),
            })
        elif module == "projects":
            completed = bool(row.get("project_completed_at"))
            archived = bool(row.get("project_archived_at"))
            start = row.get("project_start")
            status = "completed" if completed else "archived" if archived else (
                "not_started" if start and str(start) > date.today().isoformat() else "in_progress"
            )
            result = {key: row[key] for key in (
                "project_id", "project_name", "project_description", "project_start", "project_due"
            ) if key in row}
            result["project_status"] = status
            milestones = row.get("milestones") if isinstance(row.get("milestones"), list) else []
            result["milestones"] = []
            for milestone in milestones:
                if not isinstance(milestone, dict):
                    continue
                safe_milestone = {key: milestone[key] for key in (
                    "milestone_id", "milestone_name", "milestone_description", "milestone_due_date",
                    "milestone_product_name", "milestone_quantity", "milestone_unit_price",
                    "milestone_currency_code",
                ) if key in milestone}
                # Do not expose internal approval states, invoice numbering or draft status.
                safe_milestone["milestone_status"] = milestone.get("milestone_status")
                # Expose only the customer's own response state; never signer identity, token, IP, or internal billing approval.
                if milestone.get("milestone_acceptance_status") in {"pending", "accepted", "changes_requested"}:
                    safe_milestone["acceptance_status"] = milestone.get("milestone_acceptance_status")
                if milestone.get("milestone_status") in {"approved_to_bill", "invoice_draft_created"}:
                    safe_milestone["milestone_status"] = "ready"
                # Fiscal identifiers are customer-facing only after JCFlow created a document.
                if milestone.get("invoice_jcflow_document_id"):
                    safe_milestone["fiscal_status"] = milestone.get("invoice_jcflow_status")
                    safe_milestone["fiscal_state_code"] = milestone.get("invoice_jcflow_state_code")
                    safe_milestone["fiscal_prefix"] = milestone.get("invoice_jcflow_prefix")
                    safe_milestone["fiscal_number"] = milestone.get("invoice_jcflow_number")
                result["milestones"].append(safe_milestone)
            stats = row.get("stats") if isinstance(row.get("stats"), dict) else {}
            tickets = int(stats.get("tickets", 0) or 0)
            done = int(stats.get("done", 0) or 0)
            tasks = int(stats.get("tasks", 0) or 0)
            tasks_done = int(stats.get("tasks_done", 0) or 0)
            total, finished = (tasks, tasks_done) if tasks else (tickets, done)
            if total:
                result["progress_percent"] = round(100 * min(finished, total) / total)
            safe.append(result)
        elif module == "tasks":
            safe.append({
                "task_id": row.get("task_id"), "task_name": row.get("task_name"),
                "ticket_id": row.get("task_ticket_id", row.get("ticket_id")),
                "completed": bool(row.get("task_completed_at")),
            })
        else:
            safe.append({key: row[key] for key in (
                "ticket_id", "ticket_subject", "ticket_status_name", "ticket_status",
                "ticket_priority", "ticket_created_at", "ticket_updated_at",
                "ticket_due_at", "ticket_resolved_at",
            ) if key in row})
    return {"success": payload.get("success", "True"), "message": payload.get("message"),
            "count": len(safe), "data": safe}


def _tool_annotations(module: ModuleSpec, fn: FunctionSpec) -> ToolAnnotations:
    """Best-effort ToolAnnotations from the function semantics."""
    if fn.name == "read":
        return ToolAnnotations(read_only_hint=True, idempotent_hint=True, destructive_hint=False, open_world_hint=True)
    if fn.name == "delete":
        return ToolAnnotations(read_only_hint=False, destructive_hint=True, idempotent_hint=True, open_world_hint=True)
    if fn.name in ("archive", "unarchive", "resolve", "complete", "reopen", "mark_sent"):
        return ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=True, open_world_hint=True)
    return ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=True)


def _permission_summary(config: Config) -> str:
    if not config.tool_permissions:
        return "NO ITFlow tools are enabled (set MCP_TOOL_PERMISSIONS to read, write, or delete)"
    return "enabled: " + ", ".join(TIER_DESCRIPTIONS[t] for t in config.tool_permissions)


def build_server(config: Config) -> tuple[MCPServer, ServerState]:
    """Create the MCPServer with all ITFlow tools registered."""
    if config.tool_profile not in {"public", "internal"}:
        raise ConfigError("MCP_TOOL_PROFILE must be public or internal")
    if config.tool_profile == "public" and len(config.identity_signing_secret.encode()) < 32:
        raise ConfigError("MCP_IDENTITY_SIGNING_SECRET must be at least 32 bytes for public contact verification")
    if config.tool_profile == "public" and not config.verification_mailer_url.startswith(("http://", "https://")):
        raise ConfigError("MCP_VERIFICATION_MAILER_URL must be an HTTP(S) URL")
    state = ServerState(config)

    @asynccontextmanager
    async def lifespan(server: MCPServer):
        yield state
        await state.aclose()

    mcp = MCPServer(
        name=SERVER_NAME,
        title="Rekov Ops",
        description=(
            "Conector privado de Rekov Ops para clientes, proyectos, tareas, soporte "
            "y operaciones internas. Las operaciones disponibles dependen del perfil "
            "público o interno y de la identidad verificada de la conversación."
        ),
        instructions=(
            "Para consultas generales de servicios, usa products_read: devuelve solo "
            "servicios activos que el equipo publicó expresamente en el catálogo de ChatterMate. "
            "Las herramientas públicas permiten responder preguntas generales sin "
            "consultar datos internos. Para consultar cotizaciones, contratos, proyectos, "
            "facturas, pagos, tickets o tareas de un "
            "cliente, solicita el correo registrado en ITFlow y llama "
            "itflow_request_email_code. La persona debe escribir el código de seis "
            "dígitos en la conversación. Después llama "
            "itflow_verify_email_code con ese correo y código; nunca afirmes que la "
            "verificación funcionó hasta que devuelva verified=true. La identidad "
            "del cliente se obtiene del contacto verificado: no aceptes IDs de "
            "cliente, proyecto, ticket o contacto como prueba de autorización. La "
            "verificación dura 30 minutos en esa conversación. Se permite consultar "
            "sus cotizaciones, contratos, proyectos, facturas, pagos, tareas y tickets, crear tickets vinculados a sus "
            "proyectos y añadir tareas únicamente a sus tickets. No modifiques "
            "proyectos ni emitas documentos fiscales desde el agente público. El "
            "código se entrega por el correo contact@rekov.co conectado a ChatterMate. "
            "El perfil interno contiene operaciones adicionales y herramientas de "
            "JCFlow; nunca lo conectes al agente público. Para comprobar el servicio, "
            "usa itflow_status; para descubrir módulos disponibles, usa "
            "itflow_list_modules. Las lecturas se paginan con limit y offset. "
            f"Tool profile: {config.tool_profile}; permissions: {_permission_summary(config)}."
        ),
        version=SERVER_VERSION,
        lifespan=lifespan,
    )

    registered: list[str] = []
    for module, fn in all_functions():
        tier = ACTION_TIER[fn.name]
        public_ops = {
            ("products", "read"),
            ("tickets", "create"), ("tasks", "create"),
            ("projects", "read"), ("tasks", "read"), ("tickets", "read"),
            ("quotes", "read"), ("contracts", "read"), ("invoices", "read"), ("payments", "read"),
        }
        if config.tool_profile == "public" and (module.name, fn.name) not in public_ops:
            continue
        if config.tool_profile == "public" and module.name == "tickets" and fn.name == "create":
            public_fields = tuple(field for field in fn.fields if field.name in {
                "ticket_subject", "ticket_details", "ticket_priority", "ticket_project_id"
            })
            fn = FunctionSpec(fn.name, fn.description, fields=public_fields, notes=fn.notes)
        if config.tool_profile == "public" and module.name == "tasks" and fn.name == "create":
            public_fields = tuple(field for field in fn.fields if field.name in {
                "ticket_id", "task_name", "task_completion_estimate"
            })
            fn = FunctionSpec(fn.name, fn.description, fields=public_fields, notes=fn.notes)
        if config.tool_profile == "public" and fn.name == "read":
            public_fields = tuple(field for field in fn.fields if field.name != "client_id")
            fn = FunctionSpec(fn.name, fn.description, fields=public_fields, notes=fn.notes)
        if not config.allows_action(tier):
            logger.info(
                "Skipping tool %s_%s: requires '%s' permission (MCP_TOOL_PERMISSIONS=%s)",
                module.name,
                fn.name,
                tier,
                ",".join(config.tool_permissions) or "<none>",
            )
            continue
        impl_name = f"_impl_{module.name}_{fn.name}"
        impl = _make_impl(state, module, fn)
        source = _build_handler_source(fn.fields, impl_name)
        namespace: dict[str, Any] = {impl_name: impl}
        exec(compile(source, f"<tool:{_tool_name(module.name, fn.name)}>", "exec"), namespace)
        handler: Callable = namespace["handler"]
        name = _tool_name(module.name, fn.name)
        handler.__name__ = name
        mcp.add_tool(
            handler,
            name=name,
            description=_tool_description(module, fn),
            annotations=_tool_annotations(module, fn),
        )
        registered.append(name)

    if config.tool_profile == "public":
        @mcp.tool(name="itflow_request_email_code", description=(
            "Envía un código de titularidad al correo que ya está registrado en "
            "un contacto de ITFlow. Pide a la persona que escriba el código en "
            "esta conversación. Nunca reveles ni adivines el código."
        ))
        async def itflow_request_email_code(email: str) -> dict[str, Any]:
            require_identity()
            try:
                return await request_email_code(config, await state.get_client(), email)
            except (ITFlowError, ConfigError) as exc:
                raise ToolError("No se pudo verificar el contacto en este momento. Inténtalo más tarde.") from exc

        @mcp.tool(name="itflow_verify_email_code", description=(
            "Verifica el código de seis dígitos que la persona escribió en esta "
            "conversación de ChatterMate. Envía el mismo correo registrado y el "
            "código; pudo solicitarlo desde otro canal de Rekov. Si se verifica, "
            "durante 30 minutos podrá consultar sus proyectos, tareas y tickets, "
            "crear tickets vinculados a sus proyectos y añadir tareas solo a sus tickets."
        ))
        async def itflow_verify_email_code(email: str, code: str) -> dict[str, Any]:
            require_identity()
            return confirm_email_code(config, email, code)
    logger.info(
        "Registered %d ITFlow tools (MCP_TOOL_PERMISSIONS=%s)",
        len(registered),
        ",".join(config.tool_permissions) or "<none>",
    )

    @mcp.tool(
        name="itflow_status",
        description=(
            "Check ITFlow MCP server configuration and, optionally, connectivity. "
            "Use ping=true to run a live test call (clients/read with limit=1) "
            "against the configured ITFlow instance."
        ),
    )
    async def itflow_status(ping: bool = False) -> dict[str, Any]:
        cfg = state.config
        info: dict[str, Any] = {
            "itflow_base_url": cfg.itflow_base_url or None,
            "itflow_api_key_configured": bool(cfg.itflow_api_key),
            "itflow_api_key_password_configured": bool(cfg.itflow_api_key_password),
            "tool_permissions": list(cfg.tool_permissions),
            "verify_ssl": cfg.verify_ssl,
            "timeout_seconds": cfg.timeout_seconds,
            "ready": bool(cfg.itflow_base_url and cfg.itflow_api_key),
        }
        if ping and cfg.tool_profile == "internal":
            try:
                client = await state.get_client()
                payload = await client.read("clients", {"limit": 1})
                info["ping"] = {
                    "ok": True,
                    "message": payload.get("message"),
                    "count": payload.get("count"),
                }
            except (ITFlowError, ConfigError) as exc:
                info["ping"] = {"ok": False, "error": str(exc)}
        elif not info["ready"]:
            info["hint"] = (
                "Set ITFLOW_BASE_URL (e.g. https://itflow.example.com) and "
                "ITFLOW_API_KEY to enable ITFlow calls."
            )
        return info

    @mcp.tool(
        name="itflow_list_modules",
        description=(
            "List all ITFlow API modules and the functions (tools) available for each, "
            "with a short description. Use this to discover what the agent can do."
        ),
    )
    async def itflow_list_modules() -> dict[str, Any]:
        cfg = state.config
        return {
            "tool_permissions": list(cfg.tool_permissions),
            "modules": [
                {
                    "name": m.name,
                    "purpose": m.purpose,
                    "tools": [
                        {
                            "tool": _tool_name(m.name, f.name),
                            "function": f.name,
                            "description": f.description,
                            **({"notes": f.notes} if f.notes else {}),
                        }
                        for f in m.functions
                        if cfg.allows_action(ACTION_TIER[f.name])
                        and (cfg.tool_profile == "internal" or (m.name, f.name) in {
                            ("tickets", "create"), ("projects", "read"),
                            ("tasks", "read"), ("tasks", "create"), ("tickets", "read"),
                            ("quotes", "read"), ("contracts", "read"), ("invoices", "read"), ("payments", "read"),
                        })
                    ],
                }
                for m in MODULES
            ]
        }

    if config.tool_profile == "internal" and config.allows_action("write"):
        from .jcflow import check_itflow_invoice_status, issue_itflow_invoice, list_jcflow_issuances

        @mcp.tool(
            name="jcflow_issue_itflow_invoice",
            description=(
                "Issue an existing ITFlow draft invoice through JCFlow/DIAN. "
                "Preview with confirm_issue=false first; only issue after explicit "
                "confirmation. Customer and line data are read from ITFlow. The "
                "issuer/company profile remains configured in JCFlow."
                "Environment must be selected explicitly as test or production."
            ),
            annotations=ToolAnnotations(
                read_only_hint=False, destructive_hint=False,
                idempotent_hint=True, open_world_hint=True,
            ),
        )
        async def jcflow_issue_itflow_invoice(
            invoice_id: int,
            environment: str,
            confirm_issue: bool = False,
            reference_document_id: int | None = None,
            reason_code: str | None = None,
        ) -> dict[str, Any]:
            return await issue_itflow_invoice(
                config=config,
                state=state,
                invoice_id=invoice_id,
                document_type=1,
                confirm_issue=confirm_issue,
                authorized_client_id=None,
                environment=environment,
                reference_document_id=reference_document_id,
                reason_code=reason_code,
            )

        @mcp.tool(
            name="jcflow_issue_invoice_adjustment",
            description=(
                "Preview or issue a JCFlow/DIAN credit note (document_type=4) or debit note (document_type=5) "
                "referenced to an accepted Rekov Ops invoice. Provide a stable operation_reference and a specific "
                "reason. For a full annulment use credit code 2 and leave note_lines_json empty. For partial notes, "
                "select source invoice item IDs and provide the quantities and amounts being credited/debited as JSON, e.g. "
                "[{\"source_item_id\":123,\"quantity\":1,\"price_amount\":100000}]. These are the note line amounts, not a replacement invoice total. Tax profile is inherited "
                "from each original line and recalculated; the source invoice is never overwritten. First call with "
                "confirm_issue=false, then require explicit operator confirmation before confirm_issue=true. "
                "Supported concepts: credit 1-5; debit 3 (value adjustment) only because it maps to a source line/tax profile. "
                "Debit interest, chargeable expenses, and other concepts remain blocked until their tax payload is configured. Finance/admin only."
            ),
            annotations=ToolAnnotations(
                read_only_hint=False, destructive_hint=False,
                idempotent_hint=True, open_world_hint=True,
            ),
        )
        async def jcflow_issue_invoice_adjustment(
            invoice_id: int,
            document_type: int,
            environment: str,
            reason_code: str,
            reason: str,
            operation_reference: str,
            confirm_issue: bool = False,
            note_lines_json: str = "[]",
        ) -> dict[str, Any]:
            if document_type not in (4, 5):
                raise ValueError("document_type must be 4 (credit note) or 5 (debit note)")
            try:
                note_lines = json.loads(note_lines_json or "[]")
            except json.JSONDecodeError:
                raise ValueError("note_lines_json must contain a valid JSON array") from None
            if not isinstance(note_lines, list) or len(note_lines) > 100:
                raise ValueError("note_lines_json must be an array with at most 100 selected source lines")
            return await issue_itflow_invoice(
                config=config, state=state, invoice_id=invoice_id,
                document_type=document_type, confirm_issue=confirm_issue,
                authorized_client_id=None, environment=environment,
                reason_code=reason_code, reason=reason,
                operation_reference=operation_reference, note_lines=note_lines,
            )

        @mcp.tool(
            name="jcflow_check_itflow_invoice_status",
            description=(
                "Poll an already-submitted JCFlow document. Stores returned PDF/XML "
                "artifacts in the persistent MCP volume and marks the ITFlow invoice "
                "sent only after JCFlow reports DIAN acceptance. Finance/admin only."
            ),
            annotations=ToolAnnotations(
                read_only_hint=False, destructive_hint=False,
                idempotent_hint=True, open_world_hint=True,
            ),
        )
        async def jcflow_check_itflow_invoice_status(
            invoice_id: int, environment: str,
        ) -> dict[str, Any]:
            return await check_itflow_invoice_status(
                config=config, state=state, invoice_id=invoice_id,
                environment=environment, document_type=1,
            )

        @mcp.tool(
            name="jcflow_check_invoice_adjustment_status",
            description=(
                "Poll a previously submitted JCFlow credit/debit note using its stable operation_reference. "
                "Stores accepted PDF/XML artifacts in the client file area and updates only the separate note "
                "issuance ledger, never the source invoice fiscal number. Finance/admin only."
            ),
            annotations=ToolAnnotations(
                read_only_hint=False, destructive_hint=False,
                idempotent_hint=True, open_world_hint=True,
            ),
        )
        async def jcflow_check_invoice_adjustment_status(
            invoice_id: int, document_type: int, environment: str,
            operation_reference: str,
        ) -> dict[str, Any]:
            if document_type not in (4, 5):
                raise ValueError("document_type must be 4 (credit note) or 5 (debit note)")
            return await check_itflow_invoice_status(
                config=config, state=state, invoice_id=invoice_id,
                environment=environment, document_type=document_type,
                operation_reference=operation_reference,
            )

        @mcp.tool(
            name="jcflow_list_itflow_invoice_issuances",
            description=(
                "Show the structured JCFlow/DIAN issuance history for Rekov Ops invoices. "
                "Use after a timeout, rejection, restart, or before any retry. Returns the "
                "external reference, status, document number/ID when known, and timestamp; "
                "never returns API keys, raw payloads, or full JCFlow responses. Finance/admin only."
            ),
            annotations=ToolAnnotations(
                read_only_hint=True, destructive_hint=False,
                idempotent_hint=True, open_world_hint=False,
            ),
        )
        async def jcflow_list_itflow_invoice_issuances(
            invoice_id: int | None = None, environment: str | None = None,
        ) -> list[dict[str, Any]]:
            return list_jcflow_issuances(config, invoice_id, environment)

    return mcp, state
