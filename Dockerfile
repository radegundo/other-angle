FROM node:24-bookworm-slim AS browser
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/index.html web/tsconfig.json web/vite.config.ts ./
COPY web/public/ ./public/
COPY web/src/ ./src/
RUN npm run build

FROM python:3.13-slim-bookworm AS relay
COPY --from=ghcr.io/astral-sh/uv:0.13.13 /uv /usr/local/bin/uv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/app/.venv/bin:$PATH" OA_DATA_DIR=/app/var
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --no-dev --frozen --no-cache
COPY api/*.py ./api/
COPY tools/build_web.py ./tools/build_web.py
COPY web/worker.template ./web/worker.template
COPY --from=browser /app/web/dist ./web/dist
RUN python -c "from tools.build_web import pack; pack()" && rm -f artifacts/OtherAngle-offline.html \
    && useradd --uid 10001 --create-home otherangle \
    && install -d -o otherangle -g otherangle -m 0700 /app/var
USER otherangle
EXPOSE 8765
CMD ["python", "-m", "api.launch", "--host", "0.0.0.0"]
