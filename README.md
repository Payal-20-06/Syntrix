# Syntrix — AI Research Agent

Syntrix is a research workspace that turns a question into a web-informed report with source citations, and lets you ask questions about your own uploaded PDFs.

<!-- TODO: add a screenshot or short GIF of the workspace here, e.g. ![Syntrix workspace](docs/screenshot.png) -->

## Live demo

| Service | Platform | URL |
| ------- | -------- | --- |
| Frontend (React + Vite) | Vercel | https://syntrix-smoky.vercel.app |
| Backend API (FastAPI) | Render | https://syntrix-abdj.onrender.com |
| API docs (Swagger) | Render | https://syntrix-abdj.onrender.com/docs |

> The backend runs on Render, so the first request after a period of inactivity may take 30-60 seconds while the service wakes up.

## Features

- **AI-assisted research:** Submit a topic and receive a synthesized response informed by web search.
- **Live progress:** Research streams into the workspace as it is generated.
- **PDF knowledge chat:** Upload research documents and use retrieval-augmented generation (RAG) to ask questions about them.
- **Saved conversations:** Sign in to keep research sessions and return to them later.
- **Exportable reports:** Download a conversation as Markdown or use the browser print dialog to save it as a PDF.
- **Account options:** Email/password authentication, password reset by email, and optional Google sign-in.
- **Light and dark themes:** Switch between themes in the responsive workspace.

## System architecture

```mermaid
flowchart LR
    U[User browser] --> FE[React + TypeScript + Vite<br/>Vercel / Nginx]
    FE -->|REST + streamed responses| API[FastAPI API]
    API --> AUTH[Auth: JWT, Google OAuth,<br/>SMTP password reset]
    API --> PG[(PostgreSQL<br/>users, conversations)]
    API --> RD[(Redis)]
    RD --> CW[Celery worker]
    API --> AG[LangGraph research agent]
    AG --> TV[Tavily web search]
    AG --> LLM[Groq LLM]
    API --> CH[(ChromaDB<br/>PDF embeddings)]
    CW --> CH
```

### Research flow

```mermaid
flowchart LR
    Q[User question] --> P[Plan search queries]
    P --> S[Web search via Tavily]
    S --> R[Read and filter sources]
    R --> W[Synthesize with Groq LLM]
    W --> C[Cited report streamed to UI]
```

### PDF question answering

```mermaid
flowchart LR
    UP[PDF upload] --> CK[Chunk text]
    CK --> EM[Embed chunks]
    EM --> VS[(ChromaDB)]
    QQ[User question] --> RT[Retrieve top matches]
    VS --> RT
    RT --> AN[LLM answers from retrieved context]
```

<!-- TODO: verify both flow diagrams against the actual agent graph and ingestion code, and adjust the steps and labels to match. -->

## Technology

| Area                 | Stack                          |
| -------------------- | ------------------------------ |
| Frontend             | React, TypeScript, Vite        |
| API                  | Python, FastAPI                |
| Agent and retrieval  | LangChain, LangGraph, ChromaDB |
| Search and models    | Tavily Search, Groq            |
| Persistence and jobs | PostgreSQL, Redis, Celery      |
| Local deployment     | Docker Compose, Nginx          |
| CI                   | GitHub Actions                 |

## Run locally with Docker

### Prerequisites

- Docker Desktop or Docker Engine with the Compose plugin
- API credentials for the configured language model and Tavily Search

### Start the stack

1. Clone the repository and enter its root directory:

   ```bash
   git clone https://github.com/Payal-20-06/Syntrix.git
   cd Syntrix
   ```

2. Copy `.env.docker.example` to `.env`.

3. Set a unique database password in both `POSTGRES_PASSWORD` and `DATABASE_URL`, and set a strong `SECRET_KEY`. Add your `GROQ_API_KEY` and `TAVILY_API_KEY`. Configure SMTP if you want password-reset emails, and Google OAuth if you want Google sign-in.

4. Build and start the services:

   ```bash
   docker compose up --build -d
   ```

5. Open http://localhost:5173.

The Compose stack starts the frontend, API, Celery worker, PostgreSQL, and Redis. The frontend is bound to `127.0.0.1`; it is intended for local access or forwarding through a host-level HTTPS reverse proxy. PostgreSQL, Redis, and the API are not published directly to the host.

To stop the stack, run `docker compose down`. Named volumes retain database and uploaded-document index data. Avoid `docker compose down -v` unless you intend to delete that data.

> **Secrets:** `.env` contains private credentials. Never commit it, and do not put backend API keys in frontend `VITE_*` variables.

## Deploy to Vercel and Render

The frontend is deployed from `ai-research-assistant` on Vercel, and the FastAPI backend from `backend` on Render using its Dockerfile.

- Set Vercel's `VITE_API_BASE_URL` to `https://syntrix-abdj.onrender.com` (no trailing `/api`).
- Set Render's `FRONTEND_URL` to `https://syntrix-smoky.vercel.app` and include it in `ALLOWED_ORIGINS`.
- Configure the backend's `SECRET_KEY`, database and Redis URLs, provider credentials, and any OAuth or SMTP settings you enable.
- Set Render's PostgreSQL connection string as `DATABASE_URL`; standard `postgres://` and `postgresql://` URLs are normalized to the backend's `asyncpg` driver at startup.
- For PDF RAG, attach a Render persistent disk mounted at `/app/chroma_db`.
- **Health check:** `GET https://syntrix-abdj.onrender.com/` returns `{"status":"ok","service":"Syntrix AI Research Agent"}` when the API is up.

## Design decisions and known limitations

- **Filesystem-local vector store.** The Chroma index lives on local disk. Render disks are service-local, so a separate worker cannot access the web service's PDF index. Do not deploy a separate Celery worker for PDF RAG until storage is shared or the API and worker are co-located.
- **Planned fix:** move the vector store to a networked option (for example, a hosted Chroma server or pgvector in the existing PostgreSQL) so the API and workers can scale independently.

<!-- TODO: add 2-3 more decisions you can defend in an interview, e.g. why LangGraph, why Celery for jobs, why Groq. -->

## Evaluation

<!-- TODO: after you build a small eval set (30-50 questions), report real numbers here, e.g. retrieval hit-rate and citation accuracy, plus what you changed to improve them. Delete this section until you have results; do not leave placeholder numbers. -->

## Testing

<!-- TODO: add the command to run tests (e.g. `pytest` in backend/) once tests exist, and mention that CI runs them via GitHub Actions. -->

## Roadmap

- [ ] Shared vector storage so workers can serve PDF RAG
- [ ] Automated evaluation of retrieval and citation quality
- [ ] Rate limiting and response caching
- [ ] Automated tests for auth and research endpoints

## Repository layout

```
.
├── ai-research-assistant/  # React/Vite frontend
├── backend/                # FastAPI API and research agent
├── docker-compose.yml      # Local multi-service stack
└── .env.docker.example     # Environment-variable template
```

More details: [`ai-research-assistant/README.md`](ai-research-assistant/README.md) for frontend development, and [`backend/README.md`](backend/README.md) for production security and SMTP notes.

## License

<!-- TODO: add a LICENSE file (MIT is a common choice for portfolio projects), then replace this line with: Released under the MIT License. -->
No license has been added yet.
