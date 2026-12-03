# Build the community ITFlow MCP server from an immutable upstream revision,
# then apply the reviewed Rekov compatibility and JCFlow integration patch.
FROM python:3.12-slim AS build
ARG ITFLOW_MCP_COMMIT=0c644d43601fa4b8e603526a99e4f04da84d2f4b
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git init && git remote add origin https://github.com/asrrin29/itflow-mcp-server.git \
 && git fetch --depth 1 origin "$ITFLOW_MCP_COMMIT" \
 && git checkout --detach FETCH_HEAD
COPY itflow-mcp.patch /tmp/itflow-mcp.patch
RUN git apply /tmp/itflow-mcp.patch && python -m venv /opt/venv \
 && /opt/venv/bin/pip install --no-cache-dir .

FROM python:3.12-slim
RUN groupadd --gid 10001 itflow && useradd --uid 10001 --gid itflow --create-home --shell /usr/sbin/nologin itflow
COPY --from=build --chown=itflow:itflow /opt/venv /opt/venv
RUN install -d -o itflow -g itflow /data
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1 MCP_HTTP_HOST=0.0.0.0 MCP_HTTP_PORT=8700 JCFLOW_STATE_PATH=/data/jcflow-issuances.sqlite3
EXPOSE 8700
USER itflow
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8700/health', timeout=4)" || exit 1
CMD ["itflow-mcp-server", "serve-http"]
