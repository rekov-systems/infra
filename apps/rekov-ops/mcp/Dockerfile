# ---------------------------------------------------------------------------
# Rekov Ops internal MCP component.
# Build and run it only through ../compose.yml with the integrated application.
# ---------------------------------------------------------------------------

FROM public.ecr.aws/docker/library/python:3.12-slim AS builder

WORKDIR /app
ENV PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1

# Install the checked-in, hash-verified runtime lock first, then the code.
COPY pyproject.toml README.md requirements.lock ./
COPY itflow_mcp_server ./itflow_mcp_server

RUN python -m venv /opt/venv && \
    /opt/venv/bin/pip install --no-cache-dir --require-hashes -r requirements.lock && \
    /opt/venv/bin/pip install --no-cache-dir --no-deps .

FROM public.ecr.aws/docker/library/python:3.12-slim

# Non-root user (the server only needs outbound network access).
RUN groupadd --gid 10001 itflow && \
    useradd --uid 10001 --gid itflow --create-home --shell /usr/sbin/nologin itflow

COPY --from=builder --chown=itflow:itflow /opt/venv /opt/venv
COPY --chown=root:root docker-entrypoint.sh /usr/local/bin/rekov-mcp-entrypoint
RUN chmod 0755 /usr/local/bin/rekov-mcp-entrypoint
RUN mkdir -p /data && chown itflow:itflow /data

ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    MCP_HTTP_HOST=0.0.0.0

# MCP endpoint (streamable HTTP) and unauthenticated /health probe.
EXPOSE 8700

USER itflow

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8700/health', timeout=4)" || exit 1

# The root Compose entrypoint serves streamable HTTP inside Rekov Ops' private network.
CMD ["itflow-mcp-server", "serve-http"]
