FROM ghcr.io/astral-sh/uv:python3.13-bookworm-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_NO_DEV=1

COPY pyproject.toml uv.lock ./
RUN uv sync --locked

COPY api ./api

# mount a volume at /data to keep paused runs and remembered preferences across restarts
ENV PATH="/app/.venv/bin:$PATH" DB_PATH=/data/scout.db CACHE_DIR=/data/cache
EXPOSE 8000
CMD ["sh", "-c", "uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
