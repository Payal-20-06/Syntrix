# Syntrix

<div align="center">

**An autonomous AI research workspace that searches, reads, compares, remembers, and cites.**

[![Open Syntrix](https://img.shields.io/badge/OPEN_SYNTRIX-LIVE_DEMO-c89b64?style=for-the-badge&logo=railway&logoColor=white)](https://researchstudiosyntrix.up.railway.app/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)](backend/)
[![Next.js](https://img.shields.io/badge/Next.js_15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](ai-research-assistant/)
[![CI](https://github.com/Payal-20-06/Syntrix/actions/workflows/ci.yml/badge.svg)](https://github.com/Payal-20-06/Syntrix/actions/workflows/ci.yml)

<br/>

<a href="https://researchstudiosyntrix.up.railway.app/">
  <img src="docs/landing-page.png" alt="Syntrix application preview" width="92%" />
</a>

<sub>Click the preview to open the live app.</sub>

</div>

---

## Start researching

> **Try it live:** [researchstudiosyntrix.up.railway.app](https://researchstudiosyntrix.up.railway.app/)

Choose a mode, enter a question, and Syntrix turns it into an evidence-backed research workflow:

| `Auto` | `Deep Think` |
| :--- | :--- |
| Fast answer synthesis from live sources | Multi-step decomposition, source comparison, and conflict detection |
| Best for everyday questions | Best for literature reviews and complex technical topics |

<details open>
<summary><b>Sample prompts to try</b></summary>

- `Compare the latest retrieval-augmented generation techniques and explain their trade-offs.`
- `Summarize current research on agentic AI for scientific discovery.`
- `Analyze the uploaded paper: identify the method, limitations, and strongest findings.`
- `What changed in the last 12 months in efficient LLM inference?`

</details>

---

## Why Syntrix

| Research capability | What it does |
| :--- | :--- |
| **Live evidence** | Searches the web and arXiv, gathers relevant sources, and turns results into a cited answer |
| **Deep investigation** | Breaks complex questions into sub-questions and reasons across multiple sources |
| **PDF workspace** | Uploads a PDF up to 20 MB, indexes it for the session, and retrieves relevant pages |
| **Semantic memory** | Saves verified findings and retrieves them when they are relevant to a future task |
| **Verified citations** | Streams structured `[S1]`, `[S2]`, and later citation markers alongside the answer |
| **Session continuity** | Stores chats, research history, and user preferences across sessions |
| **Export-ready reports** | Downloads answers as Markdown or opens a print-ready PDF view |
| **Security rails** | Checks inputs, retrieved context, and outputs to reduce injection and secret leakage |

---

## Feature tour

<table>
<tr>
<td width="33%" valign="top">

### 🧠 Deep research
Ask a broad question and Syntrix decomposes it, selects sources, compares evidence, and synthesizes the result.

</td>
<td width="33%" valign="top">

### 📄 Document RAG
Upload a paper or report for private, session-scoped retrieval grounded in the document's actual pages.

</td>
<td width="33%" valign="top">

### 💾 Semantic memory
Pin an important finding once, then search it semantically across your research memory.

</td>
</tr>
<tr>
<td width="33%" valign="top">

### 🔍 Source awareness
Follow `[S1]` citations back to the evidence instead of accepting an opaque answer.

</td>
<td width="33%" valign="top">

### 👤 Saved workspace
Register or sign in with Google, manage chats, and keep a persistent profile and avatar.

</td>
<td width="33%" valign="top">

### 🌓 Built for focus
Use a responsive research canvas with light and dark themes for comfortable long-form reading.

</td>
</tr>
</table>

---

## How it works

```mermaid
flowchart LR
    U([Question or PDF]) --> FE[Next.js research studio]
    FE -->|SSE / REST| API[FastAPI]
    API --> GUARD[Guardrails]
    GUARD --> AG[LangGraph agent]
    AG --> WEB[Web search]
    AG --> ARXIV[arXiv]
    AG --> RAG[Session PDF RAG]
    AG --> MEM[(Pinecone memory)]
    AG --> DB[(Postgres + Redis)]
    AG -->|citations + streamed tokens| FE
```

<details>
<summary><b>Request flow</b></summary>

1. The Next.js interface sends a research prompt or PDF upload to FastAPI.
2. Input guardrails validate the request.
3. LangGraph decomposes the task and calls the appropriate tools.
4. Retrieved evidence is checked and synthesized.
5. The backend streams progress, answer text, and source citations to the UI.
6. Chats and pinned memory remain available for future research.

</details>

---

## Technology

<div align="center">

| Frontend | Agent & API | Data & retrieval | Platform |
| :---: | :---: | :---: | :---: |
| Next.js 15 | FastAPI | PostgreSQL | Railway |
| React 19 | LangGraph | Redis / Upstash | Docker |
| TypeScript | Tavily / arXiv | Pinecone / Chroma | GitHub Actions |
| SSE streaming | Groq | PyMuPDF | Neon |

</div>

---

## Run locally

### Option 1 — Docker Compose

The quickest way to run the complete stack with PostgreSQL, Redis, the backend, worker, and frontend:

```bash
cp .env.docker.example .env
# Set at least POSTGRES_PASSWORD and SECRET_KEY
docker compose up --build
```

Open **http://localhost:5173**.

<details>
<summary><b>Recommended .env values</b></summary>

```env
POSTGRES_PASSWORD=replace_with_a_generated_password
SECRET_KEY=replace_with_a_long_random_secret
GROQ_API_KEY=gsk_your_groq_key
TAVILY_API_KEY=tvly_your_tavily_key
```

See [`.env.docker.example`](.env.docker.example) for every available setting.

</details>

### Option 2 — Run the services separately

<details open>
<summary><b>1. Backend</b></summary>

```bash
cd backend
python -m venv .venv

# macOS/Linux
source .venv/bin/activate
# Windows
# .venv\Scripts\activate

pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

</details>

<details open>
<summary><b>2. Frontend</b></summary>

```bash
cd ai-research-assistant
npm ci
npm run dev
```

Open **http://localhost:5173**.

</details>

---

## Configuration

<details>
<summary><b>Core environment variables</b></summary>

| Variable | Purpose |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection URL |
| `SECRET_KEY` | JWT and application signing secret |
| `GROQ_API_KEY` | Groq model access |
| `GROQ_MODEL` | Groq model identifier |
| `TAVILY_API_KEY` | Live web search access |
| `GOOGLE_CLIENT_ID` | Optional Google OAuth |
| `VECTOR_STORE_BACKEND` | `auto`, `pinecone`, or `chroma` |
| `PINECONE_API_KEY` | Pinecone cloud vector access |
| `PINECONE_INDEX_NAME` | Pinecone index name |
| `PINECONE_NAMESPACE` | Pinecone memory namespace |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional managed Redis |
| `GUARDRAILS_ENABLED` | Enables input, retrieval, and output security rails |
| `ALLOWED_ORIGINS` | Frontend origins permitted to call the API |

</details>

<details>
<summary><b>Railway deployment</b></summary>

Deploy the repository as **two Railway services**:

1. `backend/` — set root directory and deploy `backend/Dockerfile`.
2. `ai-research-assistant/` — set root directory and deploy the Next.js app.

Set `NEXT_PUBLIC_API_BASE_URL` on the frontend to the backend's public Railway URL. Set `ALLOWED_ORIGINS` and `FRONTEND_URL` on the backend to the frontend URL.

</details>

---

## API surface

The FastAPI service exposes REST endpoints and a server-sent-events research stream.

| Area | Methods | Example endpoint |
| :--- | :--- | :--- |
| Health | `GET` | `/api/health/ready` |
| Research | `POST`, `GET` | `/api/research`, `/api/research/stream` |
| PDFs | `POST` | `/api/research/upload` |
| Memory | `GET`, `POST`, `DELETE` | `/api/memory`, `/api/memory/search` |
| Authentication | `POST`, `GET`, `PUT` | `/api/auth/login`, `/api/auth/me` |
| Chats | `GET`, `POST`, `DELETE` | `/api/chats` |
| Tools | `POST` | `/api/tools/execute` |

<details>
<summary><b>Try the health endpoint</b></summary>

```bash
curl http://localhost:8000/api/health/ready
```

Interactive API documentation is available at **http://localhost:8000/docs**.

</details>

---

## Project layout

```text
Syntrix/
├── ai-research-assistant/       # Next.js frontend
│   ├── src/components/          # Landing, chat, auth, theme UI
│   ├── src/app/                 # App routes
│   └── src/reportExport.ts      # Markdown / print export
├── backend/
│   ├── app/agent/               # LangGraph graph, state, prompts, tools
│   ├── app/api/routes/          # Auth, research, memory, chats, health
│   ├── app/guardrails_config/   # Input and output guardrail configuration
│   └── tests/                   # API, DB, memory, guardrail, and RAG eval tests
├── docs/                        # README and product assets
├── docker-compose.yml           # Complete local stack
└── .github/workflows/ci.yml     # Frontend and backend CI
```

---

## Validation

<details open>
<summary><b>Frontend</b></summary>

```bash
cd ai-research-assistant
npm run typecheck
npm run lint
npm test
npm run build
```

</details>

<details open>
<summary><b>Backend</b></summary>

```bash
cd backend
pytest -q
```

</details>

The repository CI runs both suites on every push and pull request.

---

## Contributing

1. Fork the repository.
2. Create a branch: `git checkout -b feature/your-improvement`
3. Make the change and run the relevant frontend or backend checks.
4. Open a pull request with screenshots or reproduction steps for UI changes.

Bug reports and feature requests are welcome through [GitHub Issues](https://github.com/Payal-20-06/Syntrix/issues).

---

<div align="center">

**Built for deeper, faster, and better-cited research.**

[![Open the live app](https://img.shields.io/badge/TRY_SYNTRIX_NOW-c89b64?style=for-the-badge)](https://researchstudiosyntrix.up.railway.app/)

</div>
