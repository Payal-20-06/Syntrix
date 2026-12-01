# Syntrix — AI Research Agent

Syntrix is a research workspace that turns a question into a web-informed report, with source citations and support for asking questions about uploaded PDFs.

## Features

- **AI-assisted research:** Submit a topic and receive a synthesized response informed by web search.
- **Live progress:** Research streams into the workspace as it is generated.
- **PDF knowledge chat:** Upload research documents and use retrieval-augmented generation (RAG) to ask questions about them.
- **Saved conversations:** Sign in to keep research sessions and return to them later.
- **Exportable reports:** Download a conversation as Markdown or use the browser print dialog to save it as a PDF.
- **Account options:** Email/password authentication, password reset by email, and optional Google sign-in.
- **Light and dark themes:** Switch between themes in the responsive workspace.

## Technology

| Area | Stack |
|---|---|
| Frontend | React, TypeScript, Vite |
| API | Python, FastAPI |
| Agent and retrieval | LangChain, LangGraph, ChromaDB |
| Search and models | Tavily Search, Groq |
| Persistence and jobs | PostgreSQL, Redis, Celery |
| Local deployment | Docker Compose, Nginx |

## Run locally with Docker

### Prerequisites

- Docker Desktop or Docker Engine with the Compose plugin
- API credentials for the configured language model and Tavily Search

### Start the stack

1. Clone the repository and enter its root directory:

   ```sh
   git clone https://github.com/Payal-20-06/Syntrix.git
   cd Syntrix
   ```

2. Copy `.env.docker.example` to `.env`.
3. Set a unique database password in both `POSTGRES_PASSWORD` and `DATABASE_URL`, and set a strong `SECRET_KEY`. Add your `GROQ_API_KEY` and `TAVILY_API_KEY`. Configure SMTP if you want password-reset emails, and Google OAuth if you want Google sign-in.
4. Build and start the services:

   ```sh
   docker compose up --build -d
   ```

5. Open [http://localhost:5173](http://localhost:5173).

The Compose stack starts the frontend, API, Celery worker, PostgreSQL, and Redis. The frontend is bound to `127.0.0.1`; it is intended for local access or forwarding through a host-level HTTPS reverse proxy. PostgreSQL, Redis, and the API are not published directly to the host.

To stop the stack, run `docker compose down`. Named volumes retain database and uploaded-document index data. Avoid `docker compose down -v` unless you intend to delete that data.

> **Secrets:** `.env` contains private credentials. Never commit it, and do not put backend API keys in frontend `VITE_*` variables.

## Deploy to Vercel and Render

The frontend can be deployed from `ai-research-assistant` on Vercel, with the FastAPI backend deployed from `backend` on Render using its Dockerfile.

- Set Vercel's `VITE_API_BASE_URL` to the Render service origin (for example, `https://your-api.onrender.com`, without `/api`).
- Configure the backend's `SECRET_KEY`, database and Redis URLs, `FRONTEND_URL`, `ALLOWED_ORIGINS`, provider credentials, and any OAuth or SMTP settings you enable.
- For PDF RAG, attach a Render persistent disk mounted at `/app/chroma_db`.
- The current Chroma index is filesystem-local. Render disks are service-local, so a separate worker cannot access the web service's PDF index. Do not deploy a separate Celery worker for PDF RAG until storage is shared or the API and worker are co-located.

The frontend's local development commands are documented in [`ai-research-assistant/README.md`](./ai-research-assistant/README.md). Backend production security and SMTP notes are in [`backend/README.md`](./backend/README.md).

## Repository layout

```text
.
├── ai-research-assistant/  # React/Vite frontend
├── backend/                # FastAPI API and research agent
├── docker-compose.yml      # Local multi-service stack
└── .env.docker.example     # Environment-variable template
```

## License

No license has been added yet. Check the repository's license before reusing or distributing this project.
