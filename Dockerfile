# Two images from one file. `web` is the chat. `agent` answers it.
# The agent also needs Node: reports are checked by web/scripts/render-spec.mjs,
# and market data is started with npx.

FROM node:22-bookworm-slim AS web-deps
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS web
WORKDIR /app/web
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=web-deps /app/web/node_modules ./node_modules
COPY web/ ./
RUN npm run build
EXPOSE 3000
CMD ["npm", "start", "--", "--hostname", "0.0.0.0", "--port", "3000"]

FROM python:3.12-slim-bookworm AS agent
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:22-bookworm-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -sf ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -sf ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MPLBACKEND=Agg \
    PATCHAI_HOST=0.0.0.0 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

COPY pyproject.toml README.md ./
COPY src ./src
COPY skills ./skills
COPY memory ./memory
COPY config.toml mcp.json ./
COPY web/scripts ./web/scripts
COPY --from=web-deps /app/web/node_modules ./web/node_modules
RUN pip install --no-cache-dir -e ".[pdf,pptx,md,docx,search]"

EXPOSE 8765
CMD ["python", "-m", "patchai"]
