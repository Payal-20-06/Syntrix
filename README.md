# Syntrix — Autonomous AI Research Agent

Syntrix is a full-stack autonomous AI research agent built with **Next.js 15**, **FastAPI**, **LangGraph**, **Pinecone**, **NVIDIA NeMo Guardrails**, **Neon PostgreSQL**, and **Upstash Redis**. It combines live web & arXiv literature retrieval, session-scoped PDF analysis, persistent semantic memory, and real-time streamed synthesis with verified `[S1]` citations.

---

## Live Deployment

| Service | Platform | Live URL | Status |
| ------- | -------- | -------- | ------ |
| **Live App (Frontend)** | **Railway** | https://researchstudiosyntrix.up.railway.app/ | Live |
| **Backend API (FastAPI)** | **Railway** | Deployed as Railway service (`backend/`) | Live |
| **PostgreSQL Database** | **Neon** | Managed Serverless Postgres | Active |
| **Redis Cache** | **Upstash** | Managed Serverless Redis | Active |
| **Vector Memory (PDF + Notes)** | **Pinecone** | Index: `syntrix-memory` | Active |

---

## Preview

![Syntrix AI Research Agent Landing Page](docs/landing-page.png)

---

## How It Works

```mermaid
flowchart LR
    U([User Prompt or PDF]) --> FE[Next.js Studio UI]
    FE -->|SSE Stream| API[FastAPI + NeMo Guardrails]
    API --> AG[LangGraph Research Agent]
    AG --> SRC[Web · arXiv · PDF RAG]
    AG --> MEM[(Pinecone Memory)]
    API --> DB[(Neon Postgres + Upstash Redis)]
    AG -->|Verified Citations| FE
```

---

## Core Features

- **Editorial Landing & ChatGPT-Style Chat Window:** Animated dark charcoal & bronze landing page paired with a pure monochrome ChatGPT-style research canvas (with light/dark mode support).
- **Research Paper Writing Studio:** Pre-built **IEEE, APA, MLA, ACM, and Springer** templates with guided sections, live **KaTeX/LaTeX** math preview, AI writing assistant (outline, draft, expand, refine tone, summarize, auto-abstract), **CrossRef / arXiv / Semantic Scholar** DOI & title citation lookup, and **PDF, DOCX, LaTeX (`.tex`), and Markdown** exports.
- **Plagiarism & Originality Checker:** Scans drafts against academic sources, web results, saved references, and internal duplicates for an originality score with one-click AI paraphrasing.
- **Dual-Mode Shareable Research:** Share manuscripts with independent **View-Only (non-editable)** links for reviewers and **Editable** links for co-authors, with instant enable/disable and token rotation.
- **Auto & Deep Think Modes:** Multi-step research loop with sub-question decomposition, cross-source conflict detection, SSE token streaming, and inline `[S1]` citations.
- **Private PDF Analysis & Semantic Memory:** Upload PDF papers (up to 20 MB) for session-scoped page retrieval and pin verified findings into Pinecone memory (`/api/memory`).
- **Hardened Guardrails & Evals:** Input, retrieval, and output security rails (`app/guardrails_config/`) block indirect prompt injection and secret leakage, backed by automated RAG evals (`app/evals/rag_eval.py`).
- **Auth & Exports:** JWT email/password auth, optional Google OAuth, password reset, persistent avatars, and one-click Markdown & print-ready PDF export.

---

## Cloud Deployment (Railway — Frontend & Backend)

Both the **Next.js frontend** (`ai-research-assistant/`) and **FastAPI backend** (`backend/`) are deployed on **Railway**, backed by **Neon Postgres**, **Upstash Redis**, and **Pinecone**.

### 1. Backend Service on Railway

1. Create a Railway service from this repository with **Root Directory** = `backend` (auto-builds via `backend/Dockerfile`).
2. Add environment variables in Railway:
   ```env
   ENVIRONMENT=production
   DEBUG=false
   SECRET_KEY=<strong-random-secret>
   DATABASE_URL=postgresql://...          # Neon Postgres
   UPSTASH_REDIS_REST_URL=https://...     # Upstash Redis REST
   UPSTASH_REDIS_REST_TOKEN=...
   GROQ_API_KEY=gsk_...
   TAVILY_API_KEY=tvly-...
   VECTOR_STORE_BACKEND=pinecone
   PINECONE_API_KEY=pcsk_...
   PINECONE_INDEX_NAME=syntrix-memory
   GUARDRAILS_ENABLED=true
   ALLOWED_ORIGINS=https://researchstudiosyntrix.up.railway.app
   FRONTEND_URL=https://researchstudiosyntrix.up.railway.app
   ```
3. `backend/Dockerfile` automatically runs `alembic upgrade head` and starts `uvicorn` on Railway's `$PORT`.

### 2. Frontend Service on Railway (`https://researchstudiosyntrix.up.railway.app/`)

1. Create a second Railway service from this repository with **Root Directory** = `ai-research-assistant`.
2. Add environment variables in Railway:
   ```env
   NEXT_PUBLIC_API_BASE_URL=https://<your-railway-backend-domain>
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=<optional-google-oauth-client-id>
   ```
3. Push to `main` — Railway automatically rebuilds and redeploys both services.

---

## Local Development

### Run Frontend (Next.js 15)
```bash
cd ai-research-assistant
npm install
npm run dev
```

### Run Backend (FastAPI)
```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

### Docker Compose (Full Local Stack)
```bash
cp .env.docker.example .env
docker compose up --build -d
```

---

## Verification & Testing

```bash
# Frontend checks
cd ai-research-assistant
npm run typecheck && npm run lint && npm test && npm run build

# Backend security, memory & RAG eval tests
cd backend
pytest tests/test_guardrails_and_rag_evals.py tests/test_memory_and_leaks.py -v
```

---

## Key API Endpoints

| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/health` | Lightweight liveness probe |
| `GET` | `/api/health/ready` | Readiness check (Postgres, Redis, Vector Store, Guardrails) |
| `GET` | `/api/research/stream` | Real-time SSE token, thought, and citation stream |
| `POST` | `/api/research/upload` | Upload & index session-scoped PDF (<= 20 MB) |
| `POST` | `/api/memory` / `/search` | Store & search Pinecone semantic memories |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/papers` | Create, save, and manage structured academic manuscripts |
| `PUT` / `GET` | `/api/papers/{id}/share` & `/api/papers/shared/{token}` | Dual-mode View-Only & Editable manuscript sharing |
| `POST` | `/api/papers/assist` | AI Writing Assistant (outline, draft, expand, refine, abstract, paraphrase) |
| `GET` | `/api/papers/citations/search` | CrossRef, Semantic Scholar & arXiv citation lookup |
| `POST` | `/api/papers/plagiarism-check` | Multi-source originality & similarity checker |
| `POST` | `/api/papers/export/docx` | Export formatted Word (`.docx`) manuscript |
| `POST` | `/api/auth/register` / `login` / `google` | Email/password & Google OAuth |
| `GET` / `DELETE` | `/api/chats` | Manage saved research sessions |
