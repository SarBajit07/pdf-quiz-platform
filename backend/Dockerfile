FROM python:3.13-slim

WORKDIR /app

RUN pip install --no-cache-dir uv==0.11.13

COPY pyproject.toml ./
COPY uv.lock ./
RUN uv sync --locked --no-dev

COPY app ./app
COPY alembic.ini ./
COPY migrations ./migrations

CMD ["uv", "run", "--no-sync", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
