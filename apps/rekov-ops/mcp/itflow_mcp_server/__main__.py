"""Command line entry point for the ITFlow MCP server.

Usage:
    itflow-mcp-server                 # run on stdio (default)
    itflow-mcp-server serve           # run on stdio
    itflow-mcp-server serve-http      # run on streamable HTTP with API key auth
    itflow-mcp-server gen-key         # print a new random MCP API key
    itflow-mcp-server check           # validate configuration and ping ITFlow
"""

from __future__ import annotations

import argparse
import asyncio
import hmac
import logging
import os
import secrets
import sys
from contextlib import asynccontextmanager

from . import __version__
from .config import (
    ENV_MCP_API_KEY,
    SERVER_NAME,
    Config,
    ConfigError,
    load_config,
)
from .server import build_server


def _setup_logging() -> None:
    level = os.environ.get("MCP_LOG_LEVEL", "INFO").upper()
    logging.basicConfig(
        level=getattr(logging, level, logging.INFO),
        format="%(asctime)s %(name)s %(levelname)s %(message)s",
        stream=sys.stderr,
    )


def _print_version() -> None:
    print(f"{SERVER_NAME} {__version__}")


def _cmd_gen_key() -> int:
    key = f"itflow-mcp-{secrets.token_urlsafe(32)}"
    print(key)
    print(
        f"\nSet it in your environment (or .env file):\n  {ENV_MCP_API_KEY}={key}",
        file=sys.stderr,
    )
    return 0


async def _cmd_check(config: Config) -> int:
    from .itflow import ITFlowClient, ITFlowError

    try:
        config.require_itflow()
    except ConfigError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 1
    print(f"ITFlow base URL: {config.itflow_base_url}")
    print(f"API key:         {'set' if config.itflow_api_key else 'MISSING'}")
    print(
        f"Decrypt pwd:     {'set' if config.itflow_api_key_password else 'not set (only needed for credentials tools)'}"
    )
    perms = ",".join(config.tool_permissions) or "<none>"
    print(f"Tool perms:      {perms} (MCP_TOOL_PERMISSIONS)")
    if "delete" in config.tool_permissions:
        print(
            "WARNING: delete permission is enabled - the AI can PERMANENTLY REMOVE ITFlow records.\n"
            "         Remove 'delete' from MCP_TOOL_PERMISSIONS if you did not mean to allow this.",
            file=sys.stderr,
        )
    print(f"Verify SSL:      {config.verify_ssl}")
    print("Pinging ITFlow (clients/read, limit=1)...")
    async with ITFlowClient(config) as client:
        try:
            payload = await client.read("clients", {"limit": 1})
        except ITFlowError as exc:
            print(f"  FAILED: {exc}", file=sys.stderr)
            return 1
    print(f"  OK: success={payload.get('success')!r} count={payload.get('count')!r}")
    return 0


def _run_stdio(config: Config) -> int:
    mcp, _state = build_server(config)
    mcp.run(transport="stdio")
    return 0


def _run_http(config: Config) -> int:
    """Serve streamable HTTP with Bearer-token (MCP_API_KEY) authentication."""
    import uvicorn
    from starlette.applications import Starlette
    from starlette.middleware import Middleware
    from starlette.middleware.base import BaseHTTPMiddleware
    from starlette.responses import JSONResponse
    from starlette.requests import Request
    from starlette.routing import Mount, Route

    config.require_mcp_key()
    valid_keys = {k.encode() for k in config.mcp_api_keys}

    mcp, _state = build_server(config)
    from .identity import current_identity, verify_identity_token

    transport_security = None
    if config.allowed_hosts or config.allowed_origins:
        from mcp.server.transport_security import TransportSecuritySettings

        transport_security = TransportSecuritySettings(
            allowed_hosts=list(config.allowed_hosts),
            allowed_origins=list(config.allowed_origins),
        )

    mcp_app = mcp.streamable_http_app(
        stateless_http=True,
        transport_security=transport_security,
    )

    class ApiKeyAuthMiddleware(BaseHTTPMiddleware):
        async def dispatch(self, request, call_next):
            if not request.url.path.startswith("/mcp"):
                return await call_next(request)
            header = request.headers.get("authorization", "")
            scheme, _, token = header.partition(" ")
            if scheme.lower() != "bearer" or not token or not any(
                hmac.compare_digest(token.encode(), k) for k in valid_keys
            ):
                return JSONResponse(
                    {"error": "unauthorized", "detail": "Provide 'Authorization: Bearer <MCP_API_KEY>'"},
                    status_code=401,
                )
            return await call_next(request)

    class ConversationIdentityMiddleware:
        """Pure ASGI middleware so the signed conversation context reaches tool handlers."""
        def __init__(self, app):
            self.app = app

        async def __call__(self, scope, receive, send):
            if scope["type"] != "http" or not scope.get("path", "").startswith("/mcp"):
                await self.app(scope, receive, send)
                return
            headers = {key.lower(): value.decode("latin1") for key, value in scope.get("headers", [])}
            token = headers.get(b"x-chattermate-identity", "")
            identity = None
            if token and config.identity_signing_secret:
                try:
                    identity = verify_identity_token(token, config)
                except (ValueError, TypeError):
                    response = JSONResponse({"error": "unauthorized", "detail": "Invalid ChatterMate identity"}, status_code=401)
                    await response(scope, receive, send)
                    return
            marker = current_identity.set(identity)
            try:
                await self.app(scope, receive, send)
            finally:
                current_identity.reset(marker)


    async def health(request):
        return JSONResponse({"status": "ok", "server": SERVER_NAME, "version": __version__})

    async def billing_module_auth(request: Request) -> bool:
        # Fiscal administration is deliberately isolated from the MCP bearer
        # stored in ChatterMate for public customer conversations.
        secret = config.internal_jcflow_api_key
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        return bool(secret and scheme.lower() == "bearer" and hmac.compare_digest(token, secret))

    async def billing_issue(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            body = await request.json()
            invoice_id = int(body["invoice_id"])
            document_type = int(body.get("document_type", 1))
            environment = str(body.get("environment", "test"))
            confirm_issue = body.get("confirm_issue") is True
            from .jcflow import issue_itflow_invoice
            result = await issue_itflow_invoice(
                config=config, state=_state, invoice_id=invoice_id,
                document_type=document_type, confirm_issue=confirm_issue,
                authorized_client_id=None, environment=environment,
                reference_document_id=(int(body["reference_document_id"]) if body.get("reference_document_id") else None),
                reason_code=(str(body["reason_code"]) if body.get("reason_code") else None),
                reason=(str(body["reason"]) if body.get("reason") else ""),
            )
            return JSONResponse(result)
        except (KeyError, TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception as exc:
            logging.getLogger(SERVER_NAME).exception("Internal JCFlow module request failed")
            return JSONResponse({"error": str(exc)}, status_code=502)

    async def recurring_billing_issue(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            body = await request.json()
            from .jcflow import issue_recurring_invoice
            result = await issue_recurring_invoice(
                config, _state, int(body["recurring_invoice_id"]),
                int(body["invoice_id"]), str(body.get("environment", "test")),
            )
            return JSONResponse(result)
        except (KeyError, TypeError, ValueError) as exc:
            return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)
        except Exception as exc:
            logging.getLogger(SERVER_NAME).exception("Recurring JCFlow issuance failed")
            return JSONResponse({"ok": False, "error": str(exc)}, status_code=502)

    async def billing_settings(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        from .jcflow import get_jcflow_settings, save_jcflow_settings
        try:
            if request.method == "GET":
                return JSONResponse(get_jcflow_settings(config))
            body = await request.json()
            return JSONResponse(save_jcflow_settings(config, body))
        except (TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception:
            logging.getLogger(SERVER_NAME).exception("Internal JCFlow settings request failed")
            return JSONResponse({"error": "Could not save JCFlow settings"}, status_code=500)

    async def billing_status(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            body = await request.json()
            from .jcflow import check_itflow_invoice_status
            result = await check_itflow_invoice_status(
                config=config, state=_state, invoice_id=int(body["invoice_id"]),
                environment=str(body.get("environment", "test")),
                document_type=int(body.get("document_type", 1)),
                operation_reference=str(body.get("operation_reference", "")),
            )
            return JSONResponse(result)
        except (KeyError, TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception as exc:
            logging.getLogger(SERVER_NAME).exception("Internal JCFlow status request failed")
            return JSONResponse({"error": str(exc)}, status_code=502)

    async def billing_reconcile_pending(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            body = await request.json() if request.method == "POST" else {}
            limit = max(1, min(int(body.get("limit", 20)), 20))
            # Five-minute cooldown prevents repeated DIAN reads while still
            # recovering a queued document promptly after each dispatcher run.
            import time
            older_than = int(time.time()) - 300
            from .jcflow import check_itflow_invoice_status, list_pending_jcflow_status_checks
            from .support_documents import (check_support_document_status,
                list_pending_support_document_status_checks)
            work = list_pending_jcflow_status_checks(config, older_than, 50)
            work.extend(list_pending_support_document_status_checks(config, older_than, 50))
            work.sort(key=lambda item: int(item.get("updated_at", 0)))
            outcomes = []
            for item in work[:limit]:
                try:
                    if item["kind"] == "support_document":
                        result = await check_support_document_status(
                            config, _state, item["expense_id"], item["environment"])
                    else:
                        result = await check_itflow_invoice_status(
                            config, _state, item["invoice_id"], item["environment"],
                            item["document_type"], item.get("operation_reference", ""))
                    outcomes.append({"kind": item["kind"], "id": item.get("invoice_id", item.get("expense_id")),
                                     "environment": item["environment"], "ok": True,
                                     "state": result.get("state") or result.get("dian_status")})
                except Exception as exc:
                    logging.getLogger(SERVER_NAME).warning(
                        "JCFlow status reconciliation failed for %s %s/%s: %s",
                        item["kind"], item.get("invoice_id", item.get("expense_id")),
                        item["environment"], str(exc)[:300])
                    outcomes.append({"kind": item["kind"], "id": item.get("invoice_id", item.get("expense_id")),
                                     "environment": item["environment"], "ok": False,
                                     "error": str(exc)[:300]})
            return JSONResponse({"checked": len(outcomes),
                                 "succeeded": sum(1 for item in outcomes if item["ok"]),
                                 "failed": sum(1 for item in outcomes if not item["ok"]),
                                 "results": outcomes})
        except (TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception:
            logging.getLogger(SERVER_NAME).exception("JCFlow pending-status reconciliation failed")
            return JSONResponse({"error": "Could not reconcile pending JCFlow documents"}, status_code=500)

    async def billing_issuances(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            from .jcflow import list_jcflow_issuances
            body = await request.json() if request.method == "POST" else {}
            invoice_id = body.get("invoice_id")
            environment = body.get("environment")
            result = list_jcflow_issuances(
                config,
                int(invoice_id) if invoice_id not in (None, "") else None,
                str(environment) if environment else None,
            )
            return JSONResponse({"issuances": result})
        except (TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception:
            logging.getLogger(SERVER_NAME).exception("Internal JCFlow history request failed")
            return JSONResponse({"error": "Could not read JCFlow issuance history"}, status_code=500)

    async def support_document_issue(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            body = await request.json()
            from .support_documents import issue_support_document, preview_support_document
            values = {
                "config": config, "state": _state,
                "expense_id": int(body["expense_id"]),
                "environment": str(body["environment"]),
                "payment_form": str(body["payment_form"]),
                "payment_method": str(body["payment_method"]),
                "retentions": body.get("retentions") or [],
                "no_retention_confirmed": body.get("no_retention_confirmed") is True,
                "rule_provenance": body.get("rule_provenance") or [],
            }
            if not isinstance(values["retentions"], list) or not isinstance(values["rule_provenance"], list):
                raise ValueError("Retentions and tax-rule provenance must be lists")
            if body.get("confirm_issue") is True:
                result = await issue_support_document(**values, confirm_issue=True)
            else:
                result = await preview_support_document(**values)
            return JSONResponse(result)
        except (KeyError, TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception as exc:
            logging.getLogger(SERVER_NAME).exception("JCFlow support-document request failed")
            return JSONResponse({"error": str(exc)}, status_code=502)

    async def support_document_issuances(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            from .support_documents import list_support_document_issuances
            body = await request.json() if request.method == "POST" else {}
            expense_id = body.get("expense_id")
            environment = body.get("environment")
            rows = list_support_document_issuances(config,
                int(expense_id) if expense_id not in (None, "") else None,
                str(environment) if environment else None)
            return JSONResponse({"issuances": rows})
        except (TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception:
            logging.getLogger(SERVER_NAME).exception("Could not read JCFlow support-document history")
            return JSONResponse({"error": "Could not read JCFlow support-document history"}, status_code=500)

    async def support_document_status(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            body = await request.json()
            from .support_documents import check_support_document_status
            result = await check_support_document_status(config, _state,
                int(body["expense_id"]), str(body["environment"]))
            return JSONResponse(result)
        except (KeyError, TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception as exc:
            logging.getLogger(SERVER_NAME).exception("JCFlow support-document status request failed")
            return JSONResponse({"error": str(exc)}, status_code=502)

    async def support_adjustment(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            body = await request.json()
            from .support_documents import issue_support_adjustment, preview_support_adjustment
            values = {"config": config, "expense_id": int(body["expense_id"]),
                "environment": str(body["environment"]), "concept": str(body["concept"]),
                "reason": str(body["reason"])}
            result = (await issue_support_adjustment(**values, confirm_issue=True)
                      if body.get("confirm_issue") is True else await preview_support_adjustment(**values))
            return JSONResponse(result)
        except (KeyError, TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception as exc:
            logging.getLogger(SERVER_NAME).exception("JCFlow support-document adjustment failed")
            return JSONResponse({"error": str(exc)}, status_code=502)

    async def support_adjustments(request: Request):
        if not await billing_module_auth(request):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        try:
            from .support_documents import list_support_adjustments
            body = await request.json() if request.method == "POST" else {}
            expense_id = body.get("expense_id")
            environment = body.get("environment")
            rows = list_support_adjustments(config,
                int(expense_id) if expense_id not in (None, "") else None,
                str(environment) if environment else None)
            return JSONResponse({"adjustments": rows})
        except (TypeError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)
        except Exception:
            logging.getLogger(SERVER_NAME).exception("Could not read JCFlow support-adjustment history")
            return JSONResponse({"error": "Could not read JCFlow support-adjustment history"}, status_code=500)

    @asynccontextmanager
    async def lifespan(app):
        # The mounted streamable-HTTP sub-app's lifespan never runs; the host
        # app must start the session manager (MCP v2 SDK requirement).
        async with mcp.session_manager.run():
            yield

    app = Starlette(
        routes=[
            Route("/health", health),
            Route("/internal/jcflow/issue", billing_issue, methods=["POST"]),
            Route("/internal/jcflow/recurring-issue", recurring_billing_issue, methods=["POST"]),
            Route("/internal/jcflow/status", billing_status, methods=["POST"]),
            Route("/internal/jcflow/reconcile-pending", billing_reconcile_pending, methods=["POST"]),
            Route("/internal/jcflow/issuances", billing_issuances, methods=["GET", "POST"]),
            Route("/internal/jcflow/settings", billing_settings, methods=["GET", "POST"]),
            Route("/internal/jcflow/support/issue", support_document_issue, methods=["POST"]),
            Route("/internal/jcflow/support/status", support_document_status, methods=["POST"]),
            Route("/internal/jcflow/support/issuances", support_document_issuances, methods=["GET", "POST"]),
            Route("/internal/jcflow/support/adjustment", support_adjustment, methods=["POST"]),
            Route("/internal/jcflow/support/adjustments", support_adjustments, methods=["GET", "POST"]),
            Mount("/", mcp_app),
        ],
        lifespan=lifespan,
        middleware=[Middleware(ApiKeyAuthMiddleware), Middleware(ConversationIdentityMiddleware)],
    )

    print(
        f"{SERVER_NAME} {__version__} listening on http://{config.http_host}:{config.http_port}/mcp "
        f"({len(valid_keys)} API key(s) configured)",
        file=sys.stderr,
    )
    uvicorn.run(app, host=config.http_host, port=config.http_port, log_level="info")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="itflow-mcp-server",
        description="MCP server that lets AI agents communicate with an ITFlow instance.",
    )
    parser.add_argument("--version", action="store_true", help="Print version and exit")
    sub = parser.add_subparsers(dest="command")
    sub.add_parser("serve", help="Run the MCP server on stdio (default)")
    sub.add_parser("serve-http", help="Run the MCP server on streamable HTTP with API key auth")
    sub.add_parser("gen-key", help="Generate a new MCP API key")
    sub.add_parser("check", help="Validate configuration and ping ITFlow")
    args = parser.parse_args(argv)

    if args.version:
        _print_version()
        return 0

    command = args.command or "serve"
    if command == "gen-key":
        return _cmd_gen_key()

    _setup_logging()
    try:
        config = load_config()
    except ConfigError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 1

    if command == "check":
        return asyncio.run(_cmd_check(config))
    if command == "serve-http":
        return _run_http(config)
    # default: serve on stdio
    return _run_stdio(config)


if __name__ == "__main__":
    raise SystemExit(main())
