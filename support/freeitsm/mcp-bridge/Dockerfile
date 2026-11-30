FROM ghcr.io/cloudcogsio/freeitsm-mcp-server:0.4.4 AS freeitsm-mcp

FROM node:22-alpine
WORKDIR /opt/bridge
RUN npm install --global --ignore-scripts supergateway@4.3.1 \
    && npm cache clean --force
COPY --from=freeitsm-mcp --chown=node:node /app /opt/freeitsm-mcp
USER node
EXPOSE 8765
CMD ["supergateway", "--stdio", "node /opt/freeitsm-mcp/dist/index.js", "--host", "0.0.0.0", "--port", "8765", "--baseUrl", "http://freeitsm-mcp:8765", "--ssePath", "/sse", "--messagePath", "/message"]
