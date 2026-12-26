# Syntrix — AI Research Studio

Syntrix is a full-stack AI academic research studio built with **Next.js 15**, **FastAPI**, **LangGraph**, **Pinecone**, **NVIDIA NeMo Guardrails**, **PostgreSQL**, and **Redis**. It combines web & arXiv literature retrieval, session-scoped PDF RAG, persistent semantic memory, and real-time streamed synthesis with verified `[S1]` citations.

---

## Preview

![Syntrix Obsidian-Amber Landing Page](docs/landing-page.png)

<!--
  After hosting your studio, you can also add a Chat Window screenshot here:
  ![Syntrix Research Chat Studio](docs/chat-studio.png)
-->

---

## Live Deployment (Edit Your Hosted URLs Here)

<!-- Replace the placeholder links below once you deploy to your chosen cloud provider -->

| Service | Cloud Platform | Live URL | Status |
| ------- | -------------- | -------- | ------ |
| **Frontend (Next.js)** | `Cloudflare Pages / Vercel / OCI` | `https://YOUR_FRONTEND_URL` | `<!-- Update after deploy -->` |
| **Backend API (FastAPI)** | `Hugging Face Spaces / Koyeb / OCI` | `https://YOUR_BACKEND_URL` | `<!-- Update after deploy -->` |
| **API Docs (Swagger)** | `Backend Host` | `https://YOUR_BACKEND_URL/docs` | `<!-- Update after deploy -->` |
| **Health Readiness** | `Backend Host` | `https://YOUR_BACKEND_URL/api/health/ready` | `<!-- Update after deploy -->` |
| **PostgreSQL Database** | `Neon (Forever Free)` | Managed Serverless Postgres | Active |
| **Redis Cache** | `Upstash (Forever Free)` | Managed Serverless Redis | Active |
| **Vector Memory (PDF + Notes)** | `Pinecone Starter (Forever Free)` | Index: `quickstart` | Active |

---

## Core Features

- **Obsidian-Amber Next.js Studio:** Animated landing page and customized theme-matched chat window (Obsidian Amber dark mode & Warm Paper light mode) powered by `motion/react`.
- **Deep Think & Standard Synthesis:** LangGraph multi-step agent with sub-question decomposition, cross-source conflict checking, SSE token streaming, and strict `[S1]` citation validation.
- **Pinecone Serverless Memory & PDF RAG:** Upload session-scoped PDFs (up to 20 MB) and pin key findings to `/api/memory` using Pinecone's hosted `multilingual-e5-large` embeddings — zero local ONNX RAM spikes and fully stateless across cloud containers.
- **Hardened System Prompts & NeMo Guardrails:** Input, retrieval, and output security rails (`app/guardrails_config/config.yml` & `rails/security.co`) block prompt injection, neutralize poisoned PDF snippets, and scrub accidental secret/PII leakage.
- **Automated RAG Evaluation Suite:** Built-in offline benchmarks (`app/evals/rag_eval.py`) measuring Hit@K, Recall@K, MRR, citation validity, citation coverage, groundedness, and adversarial block rate.
- **Authentication & Exports:** JWT email/password auth, optional Google OAuth, SMTP password reset, persistent avatars, and one-click Markdown / PDF report export.

---

## System Architecture & Workflow Flowcharts

### 1. Cloud System Architecture

```mermaid
flowchart LR
    U[User Browser] --> FE[Next.js 15 Static Frontend<br/>Cloudflare Pages / Nginx]
    FE -->|REST + SSE Stream| API[FastAPI Backend<br/>HF Spaces / Koyeb / Oracle VM]

    API --> GR[NeMo Guardrails Engine<br/>Input · Retrieval · Output Rails]
    API --> AUTH[Auth: JWT · Google OAuth · SMTP]
    API --> PG[(PostgreSQL<br/>Neon Serverless)]
    API --> RD[(Redis Cache & Rate Limits<br/>Upstash Serverless)]
    API --> PC[(Pinecone Vector Store<br/>PDF RAG + /api/memory)]

    GR --> AG[LangGraph Research Agent]
    AG --> SEARCH[Tavily · arXiv · DuckDuckGo]
    AG --> PC
    AG --> LLM[Groq LLM<br/>Pooled ChatOpenAI]
```

### 2. End-to-End Guarded Research & RAG Workflow

```mermaid
flowchart TD
    Q([User Research Question]) --> IN[Input Rail<br/>NeMo Prompt Injection & PII Check]
    IN -->|Blocked| REFUSE([Safe Refusal Response])
    IN -->|Allowed| CACHE{Redis Cache Hit?}
    CACHE -->|Yes| STREAM_OUT
    CACHE -->|No| PLAN[Planner Node<br/>Standard vs Deep Think Mode]

    PLAN --> RET[Research Node<br/>Parallel Retrieval]
    RET --> PDF[Pinecone PDF RAG<br/>Session-Scoped Chunks]
    RET --> WEB[Web & Academic Search<br/>Tavily · arXiv · DuckDuckGo]

    PDF --> SAN[Retrieval Rail<br/>Strip Indirect Prompt Injections]
    WEB --> SAN

    SAN --> MODE{Deep Think?}
    MODE -->|Yes| REFLECT[Reflect Node<br/>Decompose & Flag Conflicts]
    MODE -->|No| SYNTH[Synthesize Node<br/>Hardened System Prompt + Groq LLM]
    REFLECT --> SYNTH_DT[Deep Think Synthesize<br/>Hardened System Prompt + Groq LLM]

    SYNTH --> OUT[Output Rail & Citation Validator<br/>Secret Redaction + Verify S1..Sn]
    SYNTH_DT --> OUT
    OUT --> SAVE[Persist Chat to PostgreSQL<br/>Cache Result in Redis]
    SAVE --> STREAM_OUT([Stream Tokens & Verified Sources to ChatWindow])
    STREAM_OUT -.->|Optional Pin| MEM[(POST /api/memory -> Pinecone)]
```

### 3. PDF Upload & Semantic Memory Pipeline

```mermaid
flowchart LR
    UP[PDF Upload <= 20 MB] --> EXT[PyMuPDF Page Extraction<br/>Immediate Buffer Release]
    EXT --> CHUNK[Recursive Chunker<br/>1000 chars / 150 overlap]
    CHUNK --> EMB[Pinecone Inference API<br/>multilingual-e5-large]
    EMB --> UPS[Batched Upsert<br/>Scoped by session_id / user_id]
    UPS --> IDX[(Pinecone Index: quickstart)]
```

---

## Forever-Free Cloud Hosting Blueprint (Beyond Render & Vercel)

If you want to host the **entire stack for \$0 long-term** without relying on Render or Vercel — and want smooth, reliable performance — here are the best free options compared honestly (including AWS):

### Recommended Option A: Zero-Maintenance Serverless Free Stack (\$0/month forever, no server ops)

| Layer | Free Service | Free Tier Allowance | Why It Runs Smoothly for Syntrix |
| ----- | ------------ | ------------------- | -------------------------------- |
| **Frontend (Next.js)** | **Cloudflare Pages** | Unlimited bandwidth, unlimited sites, global CDN | `next.config.mjs` already builds a static export (`out/`), deploying in seconds with zero cold starts. |
| **Backend (FastAPI Docker)** | **Hugging Face Spaces (Docker)** *(or **Koyeb**)* | **HF Spaces:** 2 vCPU, **16 GB RAM**, free forever (sleeps after 48h idle)<br/>**Koyeb:** 1 free nano web service (512 MB RAM, sleeps on idle) | With Pinecone offloading embeddings, Syntrix backend uses <180 MB RAM. On HF Spaces you get 16 GB RAM and a 48h sleep window (far better than Render's 15-min sleep). |
| **PostgreSQL** | **Neon** | 0.5 GB storage, 190 compute hrs/month, forever free | Serverless Postgres with `asyncpg` support, instant wake, never deletes your DB. |
| **Redis** | **Upstash** | 256 MB storage, 500k commands/month, TLS (`rediss://`) | Serverless Redis for response caching and rate limiting; backend also safely falls back if Redis sleeps. |
| **Vector Memory (PDF + Notes)** | **Pinecone Starter** | 2 GB serverless vector storage + hosted Inference embeddings | Eliminates local ChromaDB disk locks and ONNX RAM spikes. |

### Recommended Option B: Zero-Sleep All-in-One Free VPS (**Oracle Cloud Infrastructure Always Free**)

- **What you get forever free:** Up to **4 ARM Ampere vCPUs + 24 GB RAM + 200 GB storage** — zero cold starts, 24/7 uptime, and you can run the entire `docker compose up -d` stack (Frontend + FastAPI + Celery Worker + Postgres + Redis) on one VM.
- **Trade-off:** Requires credit card verification at signup and basic SSH setup.

### Is AWS Suitable for Free Long-Term Hosting?

- **Short answer:** **No for long-term \$0 hosting.** AWS Free Tier for EC2 (`t2.micro` / `t3.micro`), RDS PostgreSQL, and ElastiCache Redis **expires after 12 months** (or 6 months under the newer credit-based AWS Free Plan), after which RDS + ElastiCache + EC2 typically cost **\$35–\$65/month**.
- **Best AWS hybrid if you still want AWS:** Host only the static Next.js frontend on **AWS Amplify / S3 + CloudFront** (very cheap/free-tier friendly) while keeping Postgres on **Neon**, Redis on **Upstash**, Vectors on **Pinecone**, and the FastAPI container on **HF Spaces / Koyeb / Oracle Free**.

---

## Step-by-Step Easy Free Deployment Guide (Option A)

### Step 1 — Create Free Cloud Databases (5 minutes)

1. **PostgreSQL on [Neon](https://neon.tech):**
   - Create a project (`syntrix`) -> copy the connection string (`postgresql://user:pass@ep-xxx.neon.tech/neondb?sslmode=require`).
   - Syntrix automatically converts `postgresql://` to `postgresql+asyncpg://` on startup.
2. **Redis on [Upstash](https://upstash.com):**
   - Create a Redis database -> copy the TLS Redis URL (`rediss://default:PASSWORD@xxx.upstash.io:6379`).
3. **Vector Memory on [Pinecone](https://app.pinecone.io):**
   - Create a Serverless index named **`quickstart`**, dimension **`1024`**, metric **`cosine`**.
   - Copy your `PINECONE_API_KEY`.

### Step 2 — Deploy Backend API on Hugging Face Spaces (Docker, 16 GB RAM Free)

1. Create a new Space on [Hugging Face Spaces](https://huggingface.co/spaces) -> choose **Docker** (Blank template) -> set hardware to **CPU basic (Free)**.
2. Push or connect the `backend/` folder contents (ensure `PORT=7860` is set in Space Variables — Hugging Face routes traffic to port `7860`, and `backend/Dockerfile` automatically respects `$PORT`).
3. Add these **Secrets** in Space Settings -> *Variables and secrets*:
   ```env
   ENVIRONMENT=production
   DEBUG=false
   PORT=7860
   SECRET_KEY=<generate with: python -c "import secrets; print(secrets.token_urlsafe(48))">
   DATABASE_URL=postgresql://... (from Neon)
   REDIS_URL=rediss://... (from Upstash)
   GROQ_API_KEY=gsk_...
   GROQ_MODEL=openai/gpt-oss-120b
   TAVILY_API_KEY=tvly-...
   VECTOR_STORE_BACKEND=pinecone
   PINECONE_API_KEY=pcsk_...
   PINECONE_INDEX_NAME=quickstart
   PINECONE_NAMESPACE=syntrix
   PINECONE_EMBED_MODEL=multilingual-e5-large
   GUARDRAILS_ENABLED=true
   ENABLE_STARTUP_WARMUP=false
   ALLOWED_ORIGINS=https://YOUR_FRONTEND_URL
   FRONTEND_URL=https://YOUR_FRONTEND_URL
   ```
4. Once running, verify:
   - `GET https://<your-space>.hf.space/health` -> `{"status":"healthy","check":"liveness"}`
   - `GET https://<your-space>.hf.space/api/health/ready` -> `{"status":"ok","database":"connected","cache":"connected","vector_store":"pinecone","guardrails":"enabled"}`

*(Alternative: On **Koyeb**, create a Web Service from GitHub -> Root directory `backend` -> Builder `Dockerfile` -> paste the same env vars with `PORT=8000`.)*

### Step 3 — Deploy Next.js Frontend on Cloudflare Pages (Unlimited Free Bandwidth)

1. Open [Cloudflare Pages](https://pages.cloudflare.com) -> **Connect to Git** -> select your `Syntrix` repository.
2. Configure build settings:
   - **Root directory:** `ai-research-assistant`
   - **Build command:** `npm run build`
   - **Build output directory:** `out`
   - **Node version:** `NODE_VERSION=22`
3. Add environment variable:
   ```env
   NEXT_PUBLIC_API_BASE_URL=https://<your-backend-host>
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=<optional-google-oauth-client-id>
   ```
4. Deploy! Copy your `https://syntrix.pages.dev` URL back into the backend's `ALLOWED_ORIGINS` and `FRONTEND_URL`.

*(Optional keep-warm tip: If using Koyeb/Render free tier, point a free [UptimeRobot](https://uptimerobot.com) or [cron-job.org](https://cron-job.org) monitor at `GET https://<your-backend-host>/health` every 14 minutes so your API stays warm with minimal DB load — `/health` is a lightweight liveness probe that does not query Postgres.)*

---

## Local Development & Docker Compose

### Option 1: Full Stack via Docker Compose

```bash
git clone https://github.com/Payal-20-06/Syntrix.git
cd Syntrix
cp .env.docker.example .env
# Edit .env with SECRET_KEY, POSTGRES_PASSWORD, GROQ_API_KEY, TAVILY_API_KEY, PINECONE_API_KEY
docker compose up --build -d
```

Open **http://localhost:5173**.

### Option 2: Run Frontend & Backend Directly

**Backend (FastAPI):**
```bash
cd backend
python -m venv venv
# Windows: .\venv\Scripts\activate  |  macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --reload --port 8001
```

**Frontend (Next.js 15):**
```bash
cd ai-research-assistant
npm install
npm run dev
```

---

## Security, Guardrails & Testing

### Backend Security & RAG Evaluation Tests
```bash
cd backend
pytest tests/test_guardrails_and_rag_evals.py tests/test_memory_and_leaks.py -v
```

### Full Backend Integration Suite (Requires PostgreSQL)
```bash
cd backend
pytest -q
```

### Frontend Lint, Unit Tests & Production Export
```bash
cd ai-research-assistant
npm run lint
npm test
npm run build
```

---

## Key API Endpoints

| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| `GET` | `/health` | Lightweight process liveness probe (no DB query) |
| `GET` | `/api/health/ready` | Readiness check (PostgreSQL, Redis, Vector Store, Guardrails) |
| `POST` | `/api/research` | Guarded research synthesis with verified citations |
| `GET` | `/api/research/stream` | Real-time SSE token, thought, and source stream |
| `POST` | `/api/research/upload` | Upload & index session-scoped PDF (<= 20 MB) |
| `GET` | `/api/memory/status` | Check active vector store (`pinecone` / `chroma`) |
| `POST` | `/api/memory` | Store semantic research note in Pinecone memory |
| `POST` | `/api/memory/search` | Semantic search over authenticated user's memories |
| `DELETE` | `/api/memory/{memory_id}` | Delete user-owned memory record |
| `POST` | `/api/auth/register` / `login` / `google` | Email/password and Google OAuth authentication |
| `GET` / `DELETE` | `/api/chats` | Manage saved research sessions |

---

## Repository Layout

```text
.
├── ai-research-assistant/          # Next.js 15 App Router frontend (Obsidian-Amber UI)
│   ├── src/app/                    # App Router layout, page, reset-password route
│   ├── src/components/             # LandingPage, ChatWindow, AuthModal, Motion UI
│   ├── next.config.mjs             # Static export + env compatibility
│   └── Dockerfile                  # Multi-stage Next.js -> Nginx container
├── backend/                        # FastAPI API, LangGraph agent & Celery worker
│   ├── app/agent/                  # Graph, nodes, hardened prompts, search tools
│   ├── app/api/routes/             # auth, chats, health, memory, research, tools
│   ├── app/core/                   # config, guardrails, vector_store (Pinecone/Chroma), redis, rate_limit
│   ├── app/guardrails_config/      # NVIDIA NeMo Guardrails config.yml & Colang flows
│   ├── app/evals/                  # Offline RAG & security evaluation harness
│   ├── alembic/                    # PostgreSQL migrations
│   └── tests/                      # API, DB, leak, Pinecone, guardrail & RAG eval tests
├── docs/                           # Screenshots & documentation assets
├── docker-compose.yml              # Full local/self-hosted multi-service stack
└── .env.docker.example             # Environment variable template
```
