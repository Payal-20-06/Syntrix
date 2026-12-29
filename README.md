# Syntrix

<div align="center">

**An autonomous AI research workspace that searches, reads, writes, checks originality, remembers, and cites.**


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

Switch effortlessly between **Syntrix Chat** and **Paper Studio** using the top-left Studio dropdown, choose a mode, and turn any topic into verified research:

| `Auto` | `Deep Think` | `Paper Studio` |
| :--- | :--- | :--- |
| Fast answer synthesis from live sources | Multi-step decomposition, source comparison, and conflict detection | Structured IEEE/APA/MLA/ACM/Springer paper editor with KaTeX math, plagiarism checks, and sharing |
| Best for everyday questions | Best for literature reviews and complex technical topics | Best for drafting, citing, exporting, and collaborating on manuscripts |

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
| **Studio Switcher** | Switch smoothly between **Syntrix Chat** and **Paper Studio** from the top-left dropdown |
| **Live evidence** | Searches the web and arXiv, gathers relevant sources, and turns results into a cited answer |
| **Deep investigation** | Breaks complex questions into sub-questions and reasons across multiple sources |
| **Research Paper Writer** | Pre-built IEEE, APA, MLA, ACM & Springer templates with guided sections, live KaTeX/LaTeX math, and AI drafting |
| **Citations & References** | Looks up papers by title or DOI (CrossRef, arXiv, Semantic Scholar) and formats APA, IEEE, MLA, and BibTeX |
| **Plagiarism Checker** | Scans manuscripts against academic & web sources for an originality score with one-click AI paraphrasing |
| **View-Only & Editable Sharing** | Share manuscripts with separate non-editable links for reviewers and editable links for co-authors |
| **PDF workspace** | Uploads a PDF up to 20 MB, indexes it for the session, and retrieves relevant pages |
| **Semantic memory** | Saves verified findings and retrieves them when they are relevant to a future task |
| **Export-ready reports** | Exports finished papers and reports to PDF, DOCX, LaTeX (`.tex`), and Markdown |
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

### ✍️ Paper Studio & LaTeX
Draft in IEEE, APA, MLA, ACM, or Springer templates with live KaTeX equations, AI section drafting, and DOI citations.

</td>
<td width="33%" valign="top">

### 🛡️ Plagiarism & Sharing
Check manuscript originality with one-click AI paraphrasing, then share via View-Only or Editable collaboration links.

</td>
</tr>
<tr>
<td width="33%" valign="top">

### 📄 Document RAG
Upload a paper or report for private, session-scoped retrieval grounded in the document's actual pages.

</td>
<td width="33%" valign="top">

### 💾 Semantic memory
Pin an important finding once, then search it semantically across your research memory.

</td>
<td width="33%" valign="top">

### 📦 Multi-format export
Export manuscripts and chat briefs to PDF, Word (`.docx`), Overleaf-ready LaTeX (`.tex`), or Markdown.

</td>
</tr>
</table>

---

## How it works

```mermaid
flowchart LR
    U([Question, PDF, or Draft]) --> FE[Next.js Studio<br/>Chat + Paper Writer]
    FE -->|SSE / REST| API[FastAPI]
    API --> GUARD[Guardrails]
    GUARD --> AG[LangGraph Agent & Paper AI]
    AG --> SRC[Web · arXiv · CrossRef · S2]
    AG --> RAG[Session PDF RAG & Plagiarism Check]
    AG --> MEM[(Pinecone Memory)]
    AG --> DB[(Postgres + Redis)]
    AG -->|Citations · Streams · Exports · Share Links| FE
```

<details>
<summary><b>Request flow</b></summary>

1. The Next.js interface sends a research prompt, PDF upload, paper AI request, or plagiarism scan to FastAPI.
2. Input guardrails validate the request.
3. LangGraph decomposes research tasks or Paper Studio runs academic drafting, CrossRef/arXiv citation lookup, and originality scanning.
4. Retrieved evidence is checked and synthesized.
5. The backend streams progress, answer text, and verified citations to the UI, or serves View-Only / Editable shared manuscripts.
6. Chats, papers, and pinned memory remain available across sessions.

</details>

---

## Technology

<div align="center">

| Frontend | Agent & API | Data & retrieval | Platform |
| :---: | :---: | :---: | :---: |
| Next.js 15 | FastAPI | PostgreSQL | Railway |
| React 19 | LangGraph | Redis / Upstash | Docker |
| TypeScript + KaTeX | Tavily / arXiv / CrossRef | Pinecone / Chroma | GitHub Actions |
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
| Paper Studio | `GET`, `POST`, `PUT`, `DELETE` | `/api/papers`, `/api/papers/assist` |
| Citations & Plagiarism | `GET`, `POST` | `/api/papers/citations/search`, `/api/papers/plagiarism-check` |
| Dual-Mode Sharing | `PUT`, `GET` | `/api/papers/{id}/share`, `/api/papers/shared/{token}` |
| DOCX Export | `POST` | `/api/papers/export/docx` |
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
│   ├── src/components/          # Landing, chat, PaperStudio, auth, theme UI
│   ├── src/app/                 # App routes
│   ├── src/paperTemplates.ts    # IEEE/APA/MLA/ACM/Springer templates & LaTeX/PDF exports
│   └── src/reportExport.ts      # Markdown / print export
├── backend/
│   ├── app/agent/               # LangGraph graph, state, prompts, tools
│   ├── app/api/routes/          # Auth, research, papers, memory, chats, health
│   ├── app/core/paper_tools.py  # CrossRef/arXiv/S2 citations, plagiarism checker, DOCX exporter
│   ├── app/guardrails_config/   # Input and output guardrail configuration
│   └── tests/                   # API, DB, paper studio, memory, guardrail, and RAG eval tests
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
