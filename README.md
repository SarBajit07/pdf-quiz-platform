# PDF Quiz Platform

Implementation of the technical requirements in `pdf-quiz-platform-trd (2).md`.

## Scaffold

- `frontend/` - Next.js, TypeScript, Tailwind CSS
- `backend/` - FastAPI, Pydantic, pytest
- `docker-compose.yml` - PostgreSQL, API, and worker for local development
- `storage/` - placeholder for local uploaded-file storage

## Quiz generation pipelines

The same background worker handles PDF text extraction and runs either the
notes pipeline or the exam pipeline based on the document type.

```mermaid
flowchart TD
    accTitle: PDF quiz generation pipelines
    accDescr: PDF upload queues a job in PostgreSQL. The worker extracts text, chooses the notes or exam pipeline, and saves the quiz. Low-confidence classification waits for user confirmation.

    frontend["Next.js frontend"] -->|Upload PDF| api["FastAPI<br/>Validate upload"]
    api -->|Store PDF| files["Shared upload storage"]
    api -->|Enqueue job| queue[("PostgreSQL job queue")]
    queue -->|Claim job| worker["Python worker<br/>Extract or reuse page text"]
    files -->|Read PDF if no stored pages| worker
    worker --> pages["Store new page text in PostgreSQL"]
    pages --> type{"Document type"}

    type -->|Auto| classify["Classify with the LLM"]
    classify -->|Below 70% confidence| confirm["needs_confirmation<br/>User selects Notes or Exam"]
    confirm -->|FastAPI requeues job| queue
    classify -->|At least 70% confidence| route{"Notes or Exam?"}
    type -->|User selected| route

    route -->|Notes| notes["Generate questions from page-marked text"]
    notes --> note_checks["Validate and deduplicate questions"]
    route -->|Exam| exam["Extract questions and verify against PDF"]
    exam --> exam_answers["Use the verified answer key<br/>or AI-solved answers for MCQs"]

    note_checks --> saved[("PostgreSQL<br/>Save quiz and questions, mark ready")]
    exam_answers --> saved
    saved --> quiz["FastAPI serves the quiz to Next.js"]
```

Classification and both generation paths use the configured LLM provider. The
frontend polls FastAPI for progress. Retryable errors return the job to the queue
with a delay. Non-retryable errors and exhausted retries mark it `failed`.

## Local setup on Windows

Use PowerShell, Docker Desktop with Linux containers, and Node.js 24. Install
Python 3.13 and uv to run the backend or its tests directly on Windows.

### Run the backend with Compose

1. Start Docker Desktop. From the repository root, copy the example config
   on a fresh checkout and set a long random `JWT_SECRET` in `.env`.

   ```powershell
   Copy-Item .env.example .env
   ```

2. Start Ollama on Windows and download the model specified in `.env`. The
   template selects `qwen3.5:4b`. If you use a hosted provider instead, set
   `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` in `.env`.

   ```powershell
   ollama pull qwen3.5:4b
   ```

3. Start PostgreSQL, apply migrations, and start the API and worker.

   ```powershell
   docker compose up -d --wait postgres
   docker compose run --rm --build api uv run --no-sync alembic upgrade head
   docker compose up -d --build api worker
   ```

   For Ollama, the worker uses `http://host.docker.internal:11434/v1` to reach
   the server on Windows. Check the connection from the worker if jobs report
   an unavailable provider. [Docker Desktop host networking](https://docs.docker.com/desktop/features/networking/networking-how-tos/)

   ```powershell
   docker compose exec worker uv run --no-sync python -c "from urllib.request import urlopen; print(urlopen('http://host.docker.internal:11434/api/tags', timeout=5).status)"
   ```

4. From the repository root, install and start the frontend.

   ```powershell
   cd frontend
   npm.cmd ci
   npm.cmd run dev
   ```

Open the frontend at http://localhost:3000, register, and upload a text-based
PDF to verify generation. Check API health at http://localhost:8000/api/v1/health
and open API docs at http://localhost:8000/docs. Inspect backend logs with
`docker compose logs -f api worker` from the repository root.

### Run the backend directly on Windows

Set up `.env` and the model as in steps 1 and 2. From the repository root,
start PostgreSQL and create a separate database for PDFs stored on Windows.
Run `createdb` once. If the Compose API is already running on port 8000,
stop it and its worker with `docker compose stop api worker`.
For an existing `.env`, keep the JSON value for `CORS_ORIGINS` in single
quotes, as in `CORS_ORIGINS='["http://localhost:3000"]'`.

```powershell
docker compose up -d --wait postgres
docker compose exec postgres createdb -U quiz quiz_native
```

In each of two PowerShell terminals, run the following from the repository root.
The API and worker use the same absolute storage path. For a hosted provider,
keep its URL in `.env` and omit the `LLM_BASE_URL` override below.

```powershell
$env:DATABASE_URL = 'postgresql+asyncpg://quiz:quiz@127.0.0.1:5432/quiz_native'
$env:STORAGE_PATH = Join-Path (Get-Location).Path 'storage'
$env:LLM_BASE_URL = 'http://127.0.0.1:11434/v1'
cd backend
```

Install dependencies, apply migrations, and start the API in the first terminal.

```powershell
uv sync --locked --python 3.13
uv run --no-sync --env-file ../.env alembic upgrade head
uv run --no-sync --env-file ../.env uvicorn app.main:app --reload --port 8000
```

Start the worker in the second terminal after the migration finishes.
Use the frontend commands from step 4.

```powershell
uv run --no-sync --env-file ../.env python -m app.worker
```

### Run checks locally

In a separate PowerShell terminal at the repository root, start PostgreSQL and
create the dedicated test database once. Point both database variables at it.

```powershell
docker compose up -d --wait postgres
docker compose exec postgres createdb -U quiz quiz_test
cd backend
$env:TEST_DATABASE_URL = 'postgresql+asyncpg://quiz:quiz@127.0.0.1:5432/quiz_test'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
uv sync --locked --python 3.13
uv run --no-sync ruff check .
uv run --no-sync alembic upgrade head
uv run --no-sync alembic check
uv run --no-sync python -m pytest
```

From `frontend/` in another terminal, run:

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd exec -- next typegen
npm.cmd exec -- tsc --noEmit --incremental false
npm.cmd run build
```

Pull-request CI runs the same checks with a fresh PostgreSQL 16 database. The
backend smoke test uploads a real PDF, runs worker extraction and generation
with a mocked LLM, submits an answer, and reloads the saved attempt.

## Current milestone

Authentication is available at `/api/v1/auth/register`, `/api/v1/auth/login`,
`/api/v1/auth/refresh`, and `/api/v1/auth/me`. Login returns a 15-minute access
token and a seven-day refresh token. Refresh tokens rotate on use.

PDF uploads are available at `POST /api/v1/documents` (Bearer token, multipart
`file` and optional `doc_type=auto|notes|exam`). The API checks MIME, signature,
and the 20 MB file limit and creates a durable PostgreSQL extraction job.
The whole multipart request is limited to 20 MB plus 64 KB of overhead before parsing.
Poll `GET /api/v1/documents/{id}` for `queued`, `processing`, `ready`, or `failed`.
The upload also accepts `num_questions` (5-30, default 10) and `difficulty`
(`easy`, `medium`, or `hard`, default `medium`). Page count is zero until
extraction completes. Invalid PDFs and PDFs over 100 pages fail asynchronously.
The worker stores page text and creates a quiz before setting the document to
`ready`. The document API reports the actual quiz size as
`generated_question_count`. For notes, this can be below the requested
`num_questions` when the model returns too few valid questions.
`needs_confirmation` means automatic type classification was below
70% confidence; call `PATCH /api/v1/documents/{id}/type` with JSON such as
`{"doc_type":"notes"}` or `{"doc_type":"exam"}` to resume. This endpoint
also corrects a type after a completed or failed job and requeues generation.

The Compose API and worker mount the named `upload_data` volume at
`/app/storage`, which survives container replacement. Keep this volume together
with database backups. Removing volumes explicitly removes the uploads.

The worker polls the existing jobs table and reclaims jobs left processing for
15 minutes after a crash. Extraction runs in a disposable subprocess with a
120-second timeout. Temporary failures and timeouts retry up to three times
after 5, 10, and 20 seconds; invalid PDFs fail immediately. Crashed attempts
also count toward the retry limit. Apply migration `0003` for retry scheduling.
Configure `EXTRACTION_TIMEOUT_SECONDS` (maximum 600), `EXTRACTION_MAX_RETRIES`,
and `EXTRACTION_RETRY_SECONDS` to change these defaults.
The worker classifies `auto` uploads, generates notes questions from page-marked
chunks, or extracts exam questions and answer-key entries. Questions are
validated and saved with their source page. Exam answers without a verified key
entry are marked `ai_solved`; disagreement with a key is flagged. Model-generated
answers should be reviewed before relying on them. Scanned PDFs with mostly
empty text fail with a message requesting a text-based PDF; OCR is a later phase.

Set `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` for the primary
OpenAI-compatible provider. The defaults use local Ollama. Optional fallback
providers use `LLM_FALLBACKS` plus `GEMINI_API_KEY`, `GROQ_API_KEY`, or
`OPENROUTER_API_KEY`. Only fallbacks with keys are used. Set rate and concurrency
limits to match your provider. Apply migrations through `0007` before starting the new API
and worker. A `ready` document has a saved quiz and questions.

## Quiz experience

The frontend at `http://localhost:3000` supports account creation, sign-in,
PDF upload, status tracking, type confirmation, quiz taking, results, and
attempt review. It uses `http://localhost:8000/api/v1` by default. Set
`NEXT_PUBLIC_API_URL` before building if the API has another public URL.
Tokens are kept in browser session storage.

After upload, the progress panel and library show the current generation stage,
pages read, and elapsed time. The workspace polls every three seconds while work
is active. The worker saves its stage in PostgreSQL so it is available after a
page reload. Older runs with an uncertain queue time omit elapsed time.

The API serves questions without answers at `GET /api/v1/documents/{id}/quiz`.
`POST /api/v1/quizzes/{id}/attempts` scores MCQs. Attempts can be listed and
reviewed at `GET /api/v1/quizzes/{id}/attempts` and
`GET /api/v1/quizzes/{id}/attempts/{attempt_id}`. Non-MCQ exam questions are
shown as flashcards and excluded from the score. Regeneration is available at
`POST /api/v1/quizzes/{id}/regenerate`; previous quizzes and attempts remain
stored. `DELETE /api/v1/documents/{id}` removes the PDF and all derived data.
