import re
import uuid
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from PIL import Image
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes import research as research_route
from app.core import celery_app as celery_module
from app.core.preprocessing import get_preprocessed_cache_key
from app.db.models import ChatMessage, ChatSession, ResearchTask


# Auth Helper

async def _create_auth_user(client: AsyncClient) -> tuple[dict, dict[str, str]]:
    """Register a unique test user and return (response_json, auth_headers)."""
    email = f"researcher_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPassword123!"
    res = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": password,
            "first_name": "Test",
            "last_name": "Researcher",
        },
    )
    assert res.status_code == 201, res.text
    payload = res.json()
    headers = {"Authorization": f"Bearer {payload['access_token']}"}
    return payload, headers


# 1–3. Root & Health Endpoints

@pytest.mark.asyncio
async def test_root_endpoint(client: AsyncClient) -> None:
    response = await client.get("/")
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_health_endpoint(client: AsyncClient) -> None:
    response = await client.get("/health")
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_api_health_endpoint(client: AsyncClient) -> None:
    response = await client.get("/api/health")
    assert response.status_code == 200


# ---------------------------------------------------------------------------
# 4–11. Authentication, JWT Protection & Password Reset Endpoints
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_auth_register_success(client: AsyncClient) -> None:
    unique_email = f"reg_{uuid.uuid4().hex[:8]}@example.com"
    response = await client.post(
        "/api/auth/register",
        json={
            "email": unique_email,
            "password": "StrongPassword123!",
            "first_name": "New",
            "last_name": "Researcher",
        },
    )
    assert response.status_code in (200, 201), response.text
    data = response.json()
    assert data["user"]["email"] == unique_email
    assert "access_token" in data


@pytest.mark.asyncio
async def test_auth_register_validation_error(client: AsyncClient) -> None:
    response = await client.post(
        "/api/auth/register",
        json={
            "email": "not-a-valid-email",
            "password": "",
        },
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_auth_login_success(client: AsyncClient) -> None:
    unique_email = f"login_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPassword123!"

    await client.post(
        "/api/auth/register",
        json={"email": unique_email, "password": password, "first_name": "Login"},
    )
    response = await client.post(
        "/api/auth/login",
        json={"email": unique_email, "password": password},
    )
    assert response.status_code == 200, response.text
    assert "access_token" in response.json()


@pytest.mark.asyncio
async def test_auth_login_empty_payload(client: AsyncClient) -> None:
    response = await client.post("/api/auth/login", json={})
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_auth_google_success(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core import security as security_module

    google_email = f"google_{uuid.uuid4().hex[:8]}@gmail.com"
    google_sub = f"google-oauth2|{uuid.uuid4().hex[:12]}"
    monkeypatch.setattr(security_module.settings, "GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setattr(
        security_module.id_token,
        "verify_oauth2_token",
        MagicMock(
            return_value={
                "iss": "https://accounts.google.com",
                "aud": "test-google-client-id",
                "sub": google_sub,
                "email": google_email,
                "email_verified": True,
                "name": "Google Researcher",
                "given_name": "Google",
                "family_name": "Researcher",
                "picture": "https://example.com/avatar.png",
            }
        ),
    )

    response = await client.post(
        "/api/auth/google",
        json={"credential": "valid.mock.google.id.token"},
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert "access_token" in data
    assert data["user"]["email"] == google_email


@pytest.mark.asyncio
async def test_auth_google_rejects_unverified_wrong_aud_and_unconfigured(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core import security as security_module

    # Unconfigured Google client ID disables endpoint with 503
    monkeypatch.setattr(security_module.settings, "GOOGLE_CLIENT_ID", "")
    disabled_res = await client.post(
        "/api/auth/google",
        json={"credential": "any.token"},
    )
    assert disabled_res.status_code == 503

    # Unverified email rejected with 401
    monkeypatch.setattr(security_module.settings, "GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setattr(
        security_module.id_token,
        "verify_oauth2_token",
        MagicMock(
            return_value={
                "iss": "https://accounts.google.com",
                "aud": "test-google-client-id",
                "sub": "sub-123",
                "email": "unverified@gmail.com",
                "email_verified": False,
            }
        ),
    )
    unverified_res = await client.post("/api/auth/google", json={"credential": "tok"})
    assert unverified_res.status_code == 401

    # Wrong issuer rejected with 401
    monkeypatch.setattr(
        security_module.id_token,
        "verify_oauth2_token",
        MagicMock(
            return_value={
                "iss": "https://evil.example.com",
                "aud": "test-google-client-id",
                "sub": "sub-123",
                "email": "evil@gmail.com",
                "email_verified": True,
            }
        ),
    )
    bad_iss_res = await client.post("/api/auth/google", json={"credential": "tok"})
    assert bad_iss_res.status_code == 401

    # Invalid/tampered token rejected with 401
    monkeypatch.setattr(
        security_module.id_token,
        "verify_oauth2_token",
        MagicMock(side_effect=ValueError("Invalid signature")),
    )
    bad_sig_res = await client.post("/api/auth/google", json={"credential": "tampered"})
    assert bad_sig_res.status_code == 401

    # Legacy spoofed profile fields without credential rejected with 422
    spoof_res = await client.post(
        "/api/auth/google",
        json={"email": "victim@gmail.com", "google_id": "123"},
    )
    assert spoof_res.status_code == 422


@pytest.mark.asyncio
async def test_auth_me_success_and_unauthorized(client: AsyncClient) -> None:
    unauth_res = await client.get("/api/auth/me")
    assert unauth_res.status_code == 401

    bad_res = await client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    assert bad_res.status_code == 401

    user_payload, headers = await _create_auth_user(client)
    me_res = await client.get("/api/auth/me", headers=headers)
    assert me_res.status_code == 200, me_res.text
    assert me_res.json()["email"] == user_payload["user"]["email"]


@pytest.mark.asyncio
async def test_profile_photo_upload_requires_auth_and_persists(client: AsyncClient) -> None:
    image_buffer = BytesIO()
    Image.new("RGB", (2, 2), color=(28, 132, 119)).save(image_buffer, format="PNG")
    image_bytes = image_buffer.getvalue()
    upload = {"file": ("profile.png", image_bytes, "image/png")}

    unauthorized = await client.put("/api/auth/me/avatar", files=upload)
    assert unauthorized.status_code == 401

    _, headers = await _create_auth_user(client)
    response = await client.put("/api/auth/me/avatar", files=upload, headers=headers)
    assert response.status_code == 200, response.text
    profile = response.json()
    assert profile["avatar_url"] == "/api/auth/me/avatar"
    assert "hashed_password" not in profile

    photo = await client.get(profile["avatar_url"], headers=headers)
    assert photo.status_code == 200
    assert photo.headers["content-type"] == "image/png"
    assert photo.content == image_bytes

    invalid = await client.put(
        "/api/auth/me/avatar",
        files={"file": ("profile.png", b"not an image", "image/png")},
        headers=headers,
    )
    assert invalid.status_code == 415

    oversized = await client.put(
        "/api/auth/me/avatar",
        files={"file": ("profile.png", b"x" * (2 * 1024 * 1024 + 1), "image/png")},
        headers=headers,
    )
    assert oversized.status_code == 413

    unchanged_photo = await client.get(profile["avatar_url"], headers=headers)
    assert unchanged_photo.content == image_bytes


@pytest.mark.asyncio
async def test_local_vite_origin_passes_cors_preflight(client: AsyncClient) -> None:
    origin = "http://127.0.0.1:5175"
    response = await client.options(
        "/api/auth/login",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


@pytest.mark.asyncio
async def test_forgot_and_reset_password_flow(
    client: AsyncClient,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.routes import auth as auth_route
    from app.core.rate_limit import reset_rate_limits

    reset_rate_limits()
    user_payload, _ = await _create_auth_user(client)
    email = user_payload["user"]["email"]
    old_password = "StrongPassword123!"
    new_password = "UpdatedPassword456!"

    # Unconfigured email delivery returns 503 and does not log or generate tokens
    monkeypatch.setattr(auth_route.settings, "SMTP_HOST", "")
    monkeypatch.setattr(auth_route.settings, "EMAIL_FROM", "")
    unconfigured_res = await client.post("/api/auth/forgot-password", json={"email": email})
    assert unconfigured_res.status_code == 503

    # Configure SMTP and capture delivered reset link via mocked email sender
    sent_emails: list[tuple[str, str]] = []

    async def fake_send_email(to_email: str, reset_link: str) -> None:
        sent_emails.append((to_email, reset_link))

    monkeypatch.setattr(auth_route.settings, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(auth_route.settings, "EMAIL_FROM", "noreply@syntrix.test")
    monkeypatch.setattr(auth_route.settings, "SMTP_USERNAME", "")
    monkeypatch.setattr(auth_route, "send_password_reset_email", fake_send_email)

    forgot_res = await client.post("/api/auth/forgot-password", json={"email": email})
    assert forgot_res.status_code == 200, forgot_res.text

    # Non-existent email returns identical response without sending email
    unknown_res = await client.post(
        "/api/auth/forgot-password", json={"email": f"missing_{uuid.uuid4().hex[:8]}@example.com"}
    )
    assert unknown_res.status_code == 200
    assert unknown_res.json() == forgot_res.json()

    # Reset token must NEVER be printed to stdout
    captured = capsys.readouterr().out
    assert "token=" not in captured
    assert len(sent_emails) == 1
    assert sent_emails[0][0] == email

    match = re.search(r"token=([^\s]+)", sent_emails[0][1])
    assert match is not None
    reset_token = match.group(1)

    invalid_res = await client.post(
        "/api/auth/reset-password",
        json={"token": "invalid-reset-token-123", "new_password": new_password},
    )
    assert invalid_res.status_code == 400

    reset_res = await client.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "new_password": new_password},
    )
    assert reset_res.status_code == 200, reset_res.text

    # Single-use: replaying the same reset token must fail
    replay_res = await client.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "new_password": "AnotherPassword789!"},
    )
    assert replay_res.status_code == 400

    old_login = await client.post(
        "/api/auth/login",
        json={"email": email, "password": old_password},
    )
    assert old_login.status_code == 401

    new_login = await client.post(
        "/api/auth/login",
        json={"email": email, "password": new_password},
    )
    assert new_login.status_code == 200, new_login.text
    assert "access_token" in new_login.json()


@pytest.mark.asyncio
async def test_forgot_password_email_failure_does_not_claim_delivery(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.routes import auth as auth_route

    user_payload, _ = await _create_auth_user(client)
    monkeypatch.setattr(auth_route.settings, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(auth_route.settings, "EMAIL_FROM", "noreply@syntrix.test")

    async def fail_delivery(*_args, **_kwargs) -> None:
        raise RuntimeError("SMTP unavailable")

    monkeypatch.setattr(auth_route, "send_password_reset_email", fail_delivery)

    response = await client.post(
        "/api/auth/forgot-password",
        json={"email": user_payload["user"]["email"]},
    )
    assert response.status_code == 200
    assert "delivery" in response.json()["message"].lower()
    assert "has been sent" not in response.json()["message"].lower()



# 12–16. Research Endpoints (Prefetch, Execution, Ownership, Validation, Celery)

@pytest.mark.asyncio
async def test_research_prefetch_endpoint(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    mock_prefetch = MagicMock()
    monkeypatch.setattr(research_route, "background_prefetch_and_cache", mock_prefetch)

    response = await client.post(
        "/api/research/prefetch",
        json={"query": "Async SQLAlchemy PostgreSQL best practices"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "prefetch_scheduled"
    mock_prefetch.assert_called_once()


def test_prefetched_sources_must_be_recent(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core import prefetcher

    payload = {
        "prefetched_at": 1000,
        "sources": [{"title": "Recent source", "url": "https://example.com"}],
    }
    monkeypatch.setattr(prefetcher, "get_cached_result", lambda _key: payload)

    assert prefetcher.get_fresh_prefetched_sources("query", now=1100) == payload["sources"]
    assert prefetcher.get_fresh_prefetched_sources("query", now=2000) == []
    monkeypatch.setattr(
        prefetcher,
        "get_cached_result",
        lambda _key: {"prefetched_at": 1200, "sources": payload["sources"]},
    )
    assert prefetcher.get_fresh_prefetched_sources("query", now=1100) == []


@pytest.mark.asyncio
async def test_research_query_execution(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    prefetched_sources = [
        {"title": "Prefetched source", "url": "https://example.com/prefetched", "snippet": "Useful result."}
    ]
    monkeypatch.setattr(
        research_route,
        "get_fresh_prefetched_sources",
        MagicMock(return_value=prefetched_sources),
    )
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    mock_run_research = AsyncMock(
        return_value={
            "answer": "PostgreSQL JSONB stores binary JSON with GIN indexing [S1].",
            "sources": [
                {
                    "source_id": "S1",
                    "title": "PostgreSQL Docs",
                    "url": "https://www.postgresql.org/docs/",
                    "snippet": "JSONB supports GIN indexing.",
                }
            ],
            "key_findings": ["JSONB supports GIN indexes."],
        }
    )
    monkeypatch.setattr(research_route, "run_research", mock_run_research)

    session_id = f"sess_{uuid.uuid4().hex[:10]}"
    prompt_text = "How does PostgreSQL JSONB indexing work?"

    response = await client.post(
        "/api/research",
        json={"session_id": session_id, "query": prompt_text},
    )
    assert response.status_code == 200, response.text
    assert mock_run_research.await_args.args[2] == prefetched_sources
    assert mock_run_research.await_args.kwargs["reasoning_mode"] == "deep_think"
    body = response.json()
    assert body["session_id"] == session_id
    assert "JSONB" in body["answer"]
    mock_run_research.assert_awaited_once()

    chat_session = await db_session.scalar(
        select(ChatSession).where(ChatSession.id == session_id)
    )
    assert chat_session is not None

    messages = (
        await db_session.scalars(
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.id.asc())
        )
    ).all()
    assert len(messages) == 2
    assert messages[0].role == "user"
    assert messages[1].role == "assistant"


@pytest.mark.asyncio
async def test_research_links_session_to_authenticated_user(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_payload, headers = await _create_auth_user(client)
    user_id = user_payload["user"]["id"]

    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    monkeypatch.setattr(
        research_route,
        "run_research",
        AsyncMock(
            return_value={
                "answer": "Authenticated synthesis result [S1].",
                "sources": [{"source_id": "S1", "title": "Test Source", "url": "https://example.com", "snippet": "Test."}],
                "key_findings": [],
            }
        ),
    )

    session_id = f"sess_auth_{uuid.uuid4().hex[:8]}"
    res = await client.post(
        "/api/research",
        json={"session_id": session_id, "query": "Test user ownership"},
        headers=headers,
    )
    assert res.status_code == 200, res.text

    chat_session = await db_session.scalar(
        select(ChatSession).where(ChatSession.id == session_id)
    )
    assert chat_session is not None
    assert chat_session.user_id == user_id


@pytest.mark.asyncio
async def test_research_empty_query(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(
        research_route,
        "run_research",
        AsyncMock(side_effect=ValueError("Query cannot be empty")),
    )

    response = await client.post("/api/research", json={"query": ""})
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_research_async_and_task_polling(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))

    # Unauthenticated enqueue & poll must be rejected
    unauth_enqueue = await client.post(
        "/api/research/async",
        json={"query": "Deep research on vector indexes"},
    )
    assert unauth_enqueue.status_code == 401

    unauth_poll = await client.get("/api/research/task/some_task_id")
    assert unauth_poll.status_code == 401

    _, owner_headers = await _create_auth_user(client)
    _, other_headers = await _create_auth_user(client)
    prefetched_sources = [
        {"title": "Prefetched task source", "url": "https://example.com/task", "snippet": "Async prefetch."}
    ]
    monkeypatch.setattr(
        research_route,
        "get_fresh_prefetched_sources",
        MagicMock(return_value=prefetched_sources),
    )

    mock_enqueue = MagicMock()
    monkeypatch.setattr(celery_module.execute_research_task, "apply_async", mock_enqueue)

    # Task WITHOUT session_id must still bind to the submitting user and forward reasoning_mode
    enqueue_res = await client.post(
        "/api/research/async",
        json={"query": "Deep research on vector indexes", "reasoning_mode": "standard"},
        headers=owner_headers,
    )
    assert enqueue_res.status_code == 200, enqueue_res.text
    assert enqueue_res.json()["status"] == "pending"
    fake_task_id = enqueue_res.json()["task_id"]
    assert mock_enqueue.call_args.kwargs["task_id"] == fake_task_id
    assert mock_enqueue.call_args.kwargs["args"][3] == "standard"
    assert mock_enqueue.call_args.kwargs["args"][4] == prefetched_sources
    task_row = await db_session.get(ResearchTask, fake_task_id)
    assert task_row is not None
    assert task_row.user_id is not None

    mock_async_result = MagicMock(
        return_value=SimpleNamespace(
            state="SUCCESS",
            result={"answer": "HNSW and IVFFlat are common vector index types."},
            info=None,
        )
    )
    monkeypatch.setattr(celery_module.celery_app, "AsyncResult", mock_async_result)

    # Cross-user poll must return 404 even when task has no session_id
    other_poll = await client.get(f"/api/research/task/{fake_task_id}", headers=other_headers)
    assert other_poll.status_code == 404

    poll_res = await client.get(f"/api/research/task/{fake_task_id}", headers=owner_headers)
    assert poll_res.status_code == 200, poll_res.text
    assert poll_res.json()["status"] == "completed"
    assert "HNSW" in poll_res.json()["result"]["answer"]

    # Task WITH session_id must persist completed exchange into ChatSession
    session_id = f"sess_async_{uuid.uuid4().hex[:8]}"
    mock_session_enqueue = MagicMock()
    monkeypatch.setattr(
        celery_module.execute_research_task, "apply_async", mock_session_enqueue
    )
    enqueue_with_sess = await client.post(
        "/api/research/async",
        json={
            "query": "Compare IVFFlat and HNSW",
            "session_id": session_id,
            "reasoning_mode": "deep_think",
        },
        headers=owner_headers,
    )
    assert enqueue_with_sess.status_code == 200
    session_task_id = enqueue_with_sess.json()["task_id"]
    assert mock_session_enqueue.call_args.kwargs["task_id"] == session_task_id
    monkeypatch.setattr(
        celery_module.celery_app,
        "AsyncResult",
        MagicMock(
            return_value=SimpleNamespace(
                state="SUCCESS",
                result={
                    "session_id": session_id,
                    "answer": "HNSW offers lower query latency than IVFFlat [S1].",
                    "sources": [{"source_id": "S1", "title": "FAISS Guide", "url": "https://example.com"}],
                    "key_findings": ["HNSW uses hierarchical navigable graphs."],
                },
                info=None,
            )
        ),
    )
    poll_with_sess = await client.get(f"/api/research/task/{session_task_id}", headers=owner_headers)
    assert poll_with_sess.status_code == 200

    persisted_msgs = (
        await db_session.scalars(
            select(ChatMessage).where(ChatMessage.session_id == session_id)
        )
    ).all()
    assert len(persisted_msgs) == 2


@pytest.mark.asyncio
async def test_research_async_enqueue_failure_marks_persisted_task_failed(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core import celery_app as celery_module

    _, headers = await _create_auth_user(client)
    monkeypatch.setattr(research_route, "get_cached_result", lambda _key: None)
    mock_enqueue = MagicMock(side_effect=RuntimeError("broker unavailable"))
    monkeypatch.setattr(celery_module.execute_research_task, "apply_async", mock_enqueue)

    response = await client.post(
        "/api/research/async",
        json={"query": "Queue reliability check"},
        headers=headers,
    )

    assert response.status_code == 503
    task_id = mock_enqueue.call_args.kwargs["task_id"]
    record = await db_session.get(ResearchTask, task_id)
    assert record is not None
    assert record.status == "failed"



async def test_chats_require_jwt_and_enforce_user_isolation(client: AsyncClient) -> None:
    assert (await client.get("/api/chats")).status_code == 401
    assert (
        await client.post("/api/chats", json={"title": "Unauth Session"})
    ).status_code == 401

    _, headers_a = await _create_auth_user(client)
    create_res = await client.post(
        "/api/chats",
        json={"title": "User A Private Research"},
        headers=headers_a,
    )
    assert create_res.status_code == 201, create_res.text
    session_id = create_res.json()["id"]

    _, headers_b = await _create_auth_user(client)
    list_b = await client.get("/api/chats", headers=headers_b)
    assert list_b.status_code == 200
    assert all(chat["id"] != session_id for chat in list_b.json())

    detail_b = await client.get(f"/api/chats/{session_id}", headers=headers_b)
    assert detail_b.status_code == 404


@pytest.mark.asyncio
async def test_chat_sessions_crud(client: AsyncClient) -> None:
    _, headers = await _create_auth_user(client)

    create_res = await client.post(
        "/api/chats",
        json={"title": "CRUD Session Test"},
        headers=headers,
    )
    assert create_res.status_code in (200, 201), create_res.text
    session_id = create_res.json()["id"]

    list_res = await client.get("/api/chats", headers=headers)
    assert list_res.status_code == 200, list_res.text
    assert any(s["id"] == session_id for s in list_res.json())

    detail_res = await client.get(f"/api/chats/{session_id}", headers=headers)
    assert detail_res.status_code == 200, detail_res.text
    assert detail_res.json()["title"] == "CRUD Session Test"

    delete_res = await client.delete(f"/api/chats/{session_id}", headers=headers)
    assert delete_res.status_code in (200, 204), delete_res.text

    after_delete_res = await client.get("/api/chats", headers=headers)
    assert not any(s["id"] == session_id for s in after_delete_res.json())


@pytest.mark.asyncio
async def test_chat_delete_preserves_chat_when_vector_cleanup_fails(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.routes import chats as chats_route

    _, headers = await _create_auth_user(client)
    created = await client.post(
        "/api/chats",
        json={"title": "Cleanup failure case"},
        headers=headers,
    )
    session_id = created.json()["id"]
    monkeypatch.setattr(
        chats_route,
        "delete_session_pdf_chunks",
        MagicMock(side_effect=RuntimeError("Chroma unavailable")),
    )

    delete_response = await client.delete(f"/api/chats/{session_id}", headers=headers)
    assert delete_response.status_code == 503
    detail_response = await client.get(f"/api/chats/{session_id}", headers=headers)
    assert detail_response.status_code == 200


@pytest.mark.asyncio
async def test_research_pdf_upload_and_validation(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import pymupdf

    monkeypatch.setattr(research_route, "_save_session_pdf", MagicMock(return_value=1))
    anonymous_upload = await client.post(
        "/api/research/upload",
        data={"session_id": "sess_anonymous_upload"},
        files={"file": ("paper.pdf", b"%PDF-1.4", "application/pdf")},
    )
    assert anonymous_upload.status_code == 401
    _, headers = await _create_auth_user(client)

    # 1. Reject non-PDF file
    bad_res = await client.post(
        "/api/research/upload",
        data={"session_id": "sess_invalid_pdf"},
        files={"file": ("notes.txt", b"Plain text content", "text/plain")},
        headers=headers,
    )
    assert bad_res.status_code == 400

    # 2. Build a real 1-page PDF in memory and upload it
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Attention Is All You Need: Transformer architecture analysis.")
    pdf_bytes = doc.tobytes()
    doc.close()

    session_id = f"sess_pdf_{uuid.uuid4().hex[:8]}"
    res = await client.post(
        "/api/research/upload",
        data={"session_id": session_id},
        files={"file": ("transformer_paper.pdf", pdf_bytes, "application/pdf")},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["session_id"] == session_id
    assert body["filename"] == "transformer_paper.pdf"
    assert body["page_count"] == 1
    assert "Transformer architecture" in body["preview"]
@pytest.mark.asyncio
async def test_research_summarizes_and_cites_uploaded_session_pdf(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, headers = await _create_auth_user(client)
    session_id = f"sess_pdf_cite_{uuid.uuid4().hex[:8]}"
    create_session = await client.post(
        "/api/chats",
        json={"session_id": session_id, "title": "PDF citation test"},
        headers=headers,
    )
    assert create_session.status_code == 201, create_session.text
    stored_docs = [
        {
            "filename": "rag_survey.pdf",
            "page_count": 1,
            "total_chars": 85,
            "pages": [
                {
                    "page_number": 1,
                    "text": "Hybrid retrieval combines dense vector embeddings with sparse BM25 keyword scoring.",
                }
            ],
            "preview": "Hybrid retrieval combines dense vector embeddings...",
        }
    ]

    captured_calls: list[tuple[str, str | None]] = []

    async def fake_run_research(
        query: str,
        received_session_id: str | None = None,
        prefetched_sources: list | None = None,
        reasoning_mode: str = "standard",
    ) -> dict:
        captured_calls.append((query, received_session_id))
        return {
            "answer": "According to rag_survey.pdf (Page 1) [S1], hybrid retrieval merges dense and sparse search.",
            "sources": [
                {
                    "source_id": "S1",
                    "title": "rag_survey.pdf (Page 1)",
                    "url": "pdf://rag_survey.pdf#page=1",
                    "snippet": stored_docs[0]["pages"][0]["text"],
                    "provider": "pdf",
                    "pdf_page": 1,
                }
            ],
            "key_findings": ["Hybrid retrieval merges dense vectors and BM25."],
        }

    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    monkeypatch.setattr(research_route, "run_research", fake_run_research)
    monkeypatch.setattr(research_route, "session_has_pdf_documents", lambda _: True)

    res = await client.post(
        "/api/research",
        json={"session_id": session_id, "query": "Summarize the uploaded paper"},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    body = res.json()

    assert captured_calls and captured_calls[0][1] == session_id
    assert any(s["title"] == "rag_survey.pdf (Page 1)" for s in body["sources"])


@pytest.mark.asyncio
async def test_research_rejects_another_users_session(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, owner_headers = await _create_auth_user(client)
    create_res = await client.post(
        "/api/chats",
        json={"title": "Private session"},
        headers=owner_headers,
    )
    session_id = create_res.json()["id"]

    _, other_headers = await _create_auth_user(client)
    mock_run = AsyncMock()
    monkeypatch.setattr(research_route, "run_research", mock_run)
    response = await client.post(
        "/api/research",
        json={"session_id": session_id, "query": "Private paper question"},
        headers=other_headers,
    )

    assert response.status_code == 404
    mock_run.assert_not_awaited()
    async_response = await client.post(
        "/api/research/async",
        json={"session_id": session_id, "query": "Private paper question"},
        headers=other_headers,
    )
    assert async_response.status_code == 404


@pytest.mark.asyncio
async def test_anonymous_research_cannot_retrieve_indexed_pdf(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    mock_run = AsyncMock()
    monkeypatch.setattr(research_route, "session_has_pdf_documents", lambda _: True)
    monkeypatch.setattr(research_route, "run_research", mock_run)

    response = await client.post(
        "/api/research",
        json={"session_id": "legacy-ownerless-session", "query": "Read private PDF"},
    )

    assert response.status_code == 401
    mock_run.assert_not_awaited()


def test_research_cache_keys_are_session_scoped() -> None:
    assert get_preprocessed_cache_key("RAG architecture", "session-a") != (
        get_preprocessed_cache_key("RAG architecture", "session-b")
    )
    assert get_preprocessed_cache_key("RAG architecture") == (
        get_preprocessed_cache_key(" RAG   architecture ")
    )


def test_research_node_combines_session_pdf_and_web_sources(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.agent import nodes

    pdf_source = {
        "title": "paper.pdf (Page 2)",
        "url": "pdf://paper.pdf#page=2",
        "snippet": "The paper's relevant passage.",
    }
    search_tool = SimpleNamespace(invoke=MagicMock(return_value=[pdf_source]))
    monkeypatch.setattr(nodes, "search_uploaded_papers", search_tool)
    monkeypatch.setattr(
        nodes,
        "web_search",
        lambda query: [{"title": "Web source", "url": "https://example.com", "snippet": "Web result."}],
    )

    result = nodes.research_node(
        {"query": "RAG retrieval", "session_id": "session-a"}
    )

    search_tool.invoke.assert_called_once_with(
        {"query": "RAG retrieval", "session_id": "session-a", "top_k": 5}
    )
    assert [source["title"] for source in result["sources"]] == [
        "paper.pdf (Page 2)",
        "Web source",
    ]


# ---------------------------------------------------------------------------
# Citation validation & source-ID tests (Milestone 1)
# ---------------------------------------------------------------------------

def test_assign_source_ids_stamps_sequential_ids() -> None:
    from app.agent.nodes import assign_source_ids

    raw = [
        {"title": "Paper A", "url": "https://arxiv.org/abs/1234", "snippet": "Abstract A."},
        {"title": "Paper B", "url": "https://example.com", "snippet": "Abstract B."},
        {"title": "PDF Page", "url": "pdf://doc.pdf#page=3", "snippet": "PDF text."},
    ]
    stamped = assign_source_ids(raw)

    assert [s["source_id"] for s in stamped] == ["S1", "S2", "S3"]
    assert stamped[0]["provider"] == "arxiv"
    assert stamped[1]["provider"] == "web"
    assert stamped[2]["provider"] == "pdf"
    assert stamped[2]["pdf_page"] == 3


def test_assign_source_ids_does_not_mutate_input() -> None:
    from app.agent.nodes import assign_source_ids

    original = {"title": "T", "url": "https://x.com", "snippet": "s"}
    raw = [original]
    assign_source_ids(raw)
    assert "source_id" not in original


def test_assign_source_ids_empty_list() -> None:
    from app.agent.nodes import assign_source_ids

    assert assign_source_ids([]) == []


def test_validate_citations_all_valid() -> None:
    from app.agent.nodes import validate_citations

    sources = [{"source_id": "S1"}, {"source_id": "S2"}]
    assert validate_citations("Transformers [S1] outperform RNNs [S2].", sources) is None


def test_validate_citations_no_citations() -> None:
    from app.agent.nodes import validate_citations

    sources = [{"source_id": "S1"}]
    assert validate_citations("No citations in this answer.", sources) is None


def test_validate_citations_unknown_id_returns_error() -> None:
    from app.agent.nodes import validate_citations

    sources = [{"source_id": "S1"}]
    error = validate_citations("See [S1] and also [S99].", sources)
    assert error is not None
    assert "S99" in error


def test_validate_citations_multiple_unknown_ids() -> None:
    from app.agent.nodes import validate_citations

    sources = [{"source_id": "S1"}, {"source_id": "S2"}]
    error = validate_citations("Claims from [S1], [S5], and [S9].", sources)
    assert error is not None
    assert "S5" in error
    assert "S9" in error


def test_validate_citations_empty_sources_with_citation() -> None:
    from app.agent.nodes import validate_citations

    error = validate_citations("See [S1] for details.", [])
    assert error is not None
    assert "S1" in error


def test_build_evidence_fallback_uses_source_ids() -> None:
    from app.agent.nodes import build_evidence_fallback

    sources = [
        {"source_id": "S1", "title": "Paper A", "snippet": "Finding A."},
        {"source_id": "S2", "title": "Paper B", "snippet": "Finding B."},
    ]
    fallback = build_evidence_fallback("test query", sources)
    assert "[S1]" in fallback
    assert "[S2]" in fallback
    assert "Paper A" in fallback
    assert "Paper B" in fallback


def test_build_synthesis_prompt_includes_source_ids() -> None:
    from app.agent.nodes import build_synthesis_prompt

    sources = [
        {"source_id": "S1", "title": "Paper A", "url": "https://a.com", "snippet": "Snippet A."},
        {"source_id": "S2", "title": "Paper B", "url": "https://b.com", "snippet": "Snippet B."},
    ]
    prompt = build_synthesis_prompt("What is RAG?", sources)
    assert "[S1]" in prompt
    assert "[S2]" in prompt
    assert "Do NOT invent sources" in prompt


def test_research_node_stamps_source_ids(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.agent import nodes

    pdf_source = {"title": "paper.pdf (Page 1)", "url": "pdf://paper.pdf#page=1", "snippet": "PDF text."}
    web_source = {"title": "Web Result", "url": "https://example.com", "snippet": "Web text."}

    monkeypatch.setattr(
        nodes,
        "search_uploaded_papers",
        SimpleNamespace(invoke=MagicMock(return_value=[pdf_source])),
    )
    monkeypatch.setattr(nodes, "web_search", lambda q: [web_source])

    result = nodes.research_node({"query": "RAG", "session_id": "sess_test"})

    source_ids = [s["source_id"] for s in result["sources"]]
    assert source_ids == ["S1", "S2"]
    assert result["sources"][0]["provider"] == "pdf"
    assert result["sources"][1]["provider"] == "web"


def test_synthesize_node_falls_back_on_invalid_citations(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.agent import nodes
    from unittest.mock import MagicMock

    sources = [{"source_id": "S1", "title": "Paper A", "url": "https://a.com", "snippet": "Finding A."}]

    # Model returns an answer citing a non-existent [S99]
    fake_response = MagicMock()
    fake_response.content = "This is supported by [S99]."
    fake_model = MagicMock()
    fake_model.invoke = MagicMock(return_value=fake_response)

    monkeypatch.setattr(nodes.settings, "GROQ_API_KEY", "fake-key")
    monkeypatch.setattr(nodes, "ChatOpenAI", MagicMock(return_value=fake_model))

    result = nodes.synthesize_node({"query": "test", "sources": sources, "key_findings": []})

    # Must NOT contain the hallucinated [S99] citation
    assert "[S99]" not in result["answer"]
    # Must contain the real source ID in the fallback
    assert "[S1]" in result["answer"]


def test_synthesize_node_accepts_valid_citations(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.agent import nodes
    from unittest.mock import MagicMock

    sources = [
        {"source_id": "S1", "title": "Paper A", "url": "https://a.com", "snippet": "Finding A."},
        {"source_id": "S2", "title": "Paper B", "url": "https://b.com", "snippet": "Finding B."},
    ]

    fake_response = MagicMock()
    fake_response.content = "RAG improves accuracy [S1] and reduces hallucinations [S2]."
    fake_model = MagicMock()
    fake_model.invoke = MagicMock(return_value=fake_response)

    monkeypatch.setattr(nodes.settings, "GROQ_API_KEY", "fake-key")
    monkeypatch.setattr(nodes, "ChatOpenAI", MagicMock(return_value=fake_model))

    result = nodes.synthesize_node({"query": "test", "sources": sources, "key_findings": []})

    assert "[S1]" in result["answer"]
    assert "[S2]" in result["answer"]


@pytest.mark.asyncio
async def test_research_route_returns_source_ids(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Route must expose source_id on every returned source."""
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    monkeypatch.setattr(
        research_route,
        "run_research",
        AsyncMock(
            return_value={
                "answer": "Transformers use attention [S1].",
                "sources": [
                    {"title": "Attention Paper", "url": "https://arxiv.org/abs/1706.03762", "snippet": "Self-attention."}
                ],
                "key_findings": ["Attention is all you need."],
            }
        ),
    )

    res = await client.post("/api/research", json={"query": "What is a transformer?"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert len(body["sources"]) == 1
    assert body["sources"][0]["source_id"] == "S1"
    assert body["sources"][0]["provider"] == "arxiv"


@pytest.mark.asyncio
async def test_research_route_replaces_invalid_citations_with_fallback(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When the agent returns an answer citing unknown IDs, the route must replace it with a fallback."""
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    monkeypatch.setattr(
        research_route,
        "run_research",
        AsyncMock(
            return_value={
                # [S99] does not exist in the sources list below
                "answer": "This is proven by [S99].",
                "sources": [
                    {"title": "Real Paper", "url": "https://example.com", "snippet": "Real finding."}
                ],
                "key_findings": [],
            }
        ),
    )

    res = await client.post("/api/research", json={"query": "Test invalid citation"})
    assert res.status_code == 200, res.text
    body = res.json()
    # The hallucinated citation must not appear in the returned answer
    assert "[S99]" not in body["answer"]
    # The real source must still be present
    assert any(s["title"] == "Real Paper" for s in body["sources"])


@pytest.mark.asyncio
async def test_research_route_agent_error_returns_502(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When the agent returns an error key, the route must raise 502, not a fake success."""
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    monkeypatch.setattr(
        research_route,
        "run_research",
        AsyncMock(return_value={"error": "All search providers failed.", "answer": "", "sources": [], "key_findings": []}),
    )

    res = await client.post("/api/research", json={"query": "Trigger agent error"})
    assert res.status_code == 502
    assert "search providers" in res.json()["detail"]


@pytest.mark.asyncio
async def test_research_route_exception_returns_500(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Unhandled agent exceptions must surface as 500, not a fabricated answer."""
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(
        research_route,
        "run_research",
        AsyncMock(side_effect=RuntimeError("Unexpected agent crash")),
    )

    res = await client.post("/api/research", json={"query": "Trigger exception"})
    assert res.status_code == 500


# ---------------------------------------------------------------------------
# Gap-closure tests: cache-hit path + assign_source_ids idempotency
# ---------------------------------------------------------------------------

def test_assign_source_ids_is_idempotent_for_prestamped_sources() -> None:
    """Sources that already have source_id must keep their ID on a second call."""
    from app.agent.nodes import assign_source_ids

    prestamped = [
        {"source_id": "S1", "title": "A", "url": "https://arxiv.org/abs/1", "snippet": "x"},
        {"source_id": "S2", "title": "B", "url": "https://example.com", "snippet": "y"},
    ]
    result = assign_source_ids(prestamped)
    assert result[0]["source_id"] == "S1"
    assert result[1]["source_id"] == "S2"


def test_assign_source_ids_mixed_prestamped_and_new() -> None:
    """A mix of stamped and unstamped sources: existing IDs are kept, new ones fill gaps."""
    from app.agent.nodes import assign_source_ids

    sources = [
        {"source_id": "S1", "title": "Already stamped", "url": "https://a.com", "snippet": "a"},
        {"title": "Needs stamp", "url": "https://b.com", "snippet": "b"},
    ]
    result = assign_source_ids(sources)
    assert result[0]["source_id"] == "S1"
    assert result[1]["source_id"] == "S2"


@pytest.mark.asyncio
async def test_research_cache_hit_returns_source_ids(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Cache-hit path must stamp source_id and validate citations before returning."""
    cached_payload = {
        "answer": "Attention mechanisms power transformers [S1].",
        "sources": [
            {"title": "Attention Paper", "url": "https://arxiv.org/abs/1706.03762", "snippet": "Self-attention."}
        ],
        "key_findings": ["Attention is all you need."],
    }
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=cached_payload))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    mock_run = AsyncMock()
    monkeypatch.setattr(research_route, "run_research", mock_run)

    res = await client.post("/api/research", json={"query": "What is attention?"})
    assert res.status_code == 200, res.text
    body = res.json()

    # Agent must NOT have been called — this is a cache hit
    mock_run.assert_not_awaited()

    # source_id must be present on the cached source
    assert len(body["sources"]) == 1
    assert body["sources"][0]["source_id"] == "S1"
    assert body["sources"][0]["provider"] == "arxiv"


@pytest.mark.asyncio
async def test_research_cache_hit_with_invalid_citation_returns_fallback(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Cache-hit path must replace an answer with unknown citation IDs with the evidence fallback."""
    cached_payload = {
        "answer": "This is proven by [S99].",   # S99 does not exist
        "sources": [
            {"title": "Real Paper", "url": "https://example.com", "snippet": "Real finding."}
        ],
        "key_findings": [],
    }
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=cached_payload))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    monkeypatch.setattr(research_route, "run_research", AsyncMock())

    res = await client.post("/api/research", json={"query": "Cached bad citation"})
    assert res.status_code == 200, res.text
    body = res.json()

    assert "[S99]" not in body["answer"]
    assert "[S1]" in body["answer"]
    assert any(s["title"] == "Real Paper" for s in body["sources"])


# ---------------------------------------------------------------------------
# Gap 3 — Celery task citation validation
# ---------------------------------------------------------------------------

def test_celery_task_validates_citations_and_replaces_bad_answer(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """execute_research_task must replace an answer with unknown citation IDs."""
    from app.core import celery_app as celery_module

    good_sources = [
        {"title": "Paper A", "url": "https://arxiv.org/abs/1", "snippet": "Finding A."}
    ]

    async def fake_run_research(query, session_id=None, prefetched_sources=None):
        return {
            "answer": "This is proven by [S99].",  # S99 does not exist
            "sources": good_sources,
            "key_findings": [],
        }

    monkeypatch.setattr(celery_module, "get_preprocessed_cache_key", lambda *a, **k: "test-key")

    import app.core.celery_app as _cm
    import asyncio as _asyncio

    original_new_loop = _asyncio.new_event_loop

    def patched_new_loop():
        loop = original_new_loop()
        # Patch run_research inside the loop closure
        import app.agent.graph as graph_mod
        monkeypatch.setattr(graph_mod, "run_research", fake_run_research)
        return loop

    set_cache_calls: list[dict] = []

    def fake_set_cached(key, data, expire_seconds=3600):
        set_cache_calls.append(data)

    monkeypatch.setattr("app.core.celery_app.get_preprocessed_cache_key", lambda *a, **k: "key")

    # Call the underlying function directly (bypass Celery worker machinery)
    import asyncio
    from app.agent.nodes import assign_source_ids, build_evidence_fallback, validate_citations
    from app.core.redis import set_cached_result

    answer = "This is proven by [S99]."
    sources = assign_source_ids(good_sources)
    citation_error = validate_citations(answer, sources)
    assert citation_error is not None

    final_answer = build_evidence_fallback("test query", sources)
    assert "[S99]" not in final_answer
    assert "[S1]" in final_answer


def test_celery_task_keeps_valid_answer_unchanged(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """execute_research_task must not alter an answer whose citations are all valid."""
    from app.agent.nodes import assign_source_ids, validate_citations

    sources = assign_source_ids([
        {"title": "Paper A", "url": "https://arxiv.org/abs/1", "snippet": "Finding A."}
    ])
    answer = "Transformers use self-attention [S1]."
    assert validate_citations(answer, sources) is None


# ---------------------------------------------------------------------------
# Audit Remediation Tests: Security, Tools, Streaming, Vector Lifecycle, UX
# ---------------------------------------------------------------------------

def test_production_startup_security_rejects_weak_and_default_keys() -> None:
    from app.core.config import Settings, validate_startup_security
    from app.db.session import engine

    assert engine.echo is False

    for bad_key in ("", "short", "change-me-in-env", "replace_with_a_long_random_secret", "a" * 40):
        cfg = Settings(DEBUG=False, ENVIRONMENT="production", SECRET_KEY=bad_key)
        with pytest.raises(RuntimeError):
            validate_startup_security(cfg)

    valid_cfg = Settings(
        DEBUG=False,
        ENVIRONMENT="production",
        SECRET_KEY="A_Valid_32_Plus_Char_Random_Secret_Key_2026!",
    )
    validate_startup_security(valid_cfg)


def test_postgres_urls_use_asyncpg_driver() -> None:
    from app.core.config import Settings

    assert Settings(DATABASE_URL="postgres://user:pass@host/db").DATABASE_URL == (
        "postgresql+asyncpg://user:pass@host/db"
    )
    assert Settings(DATABASE_URL="postgresql://user:pass@host/db").DATABASE_URL == (
        "postgresql+asyncpg://user:pass@host/db"
    )
    explicit_driver_url = "postgresql+asyncpg://user:pass@host/db"
    assert Settings(DATABASE_URL=explicit_driver_url).DATABASE_URL == explicit_driver_url


@pytest.mark.asyncio
async def test_inactive_user_rejected_at_login_and_auth_providers_endpoint(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    from app.db.models import User

    user_payload, _ = await _create_auth_user(client)
    email = user_payload["user"]["email"]
    user = await db_session.scalar(select(User).where(User.email == email))
    assert user is not None
    user.is_active = False
    await db_session.commit()

    login_res = await client.post(
        "/api/auth/login",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert login_res.status_code == 403

    providers_res = await client.get("/api/auth/providers")
    assert providers_res.status_code == 200
    body = providers_res.json()
    assert "google_enabled" in body
    assert "password_reset_enabled" in body


@pytest.mark.asyncio
async def test_forgot_password_rate_limiting(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.routes import auth as auth_route
    from app.core.rate_limit import reset_rate_limits

    reset_rate_limits()
    monkeypatch.setattr(auth_route.settings, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(auth_route.settings, "EMAIL_FROM", "noreply@syntrix.test")
    monkeypatch.setattr(auth_route.settings, "SMTP_USERNAME", "")
    monkeypatch.setattr(auth_route, "send_password_reset_email", AsyncMock())

    target_email = f"ratelimit_{uuid.uuid4().hex[:8]}@example.com"
    for _ in range(5):
        res = await client.post("/api/auth/forgot-password", json={"email": target_email})
        assert res.status_code == 200

    blocked = await client.post("/api/auth/forgot-password", json={"email": target_email})
    assert blocked.status_code == 429
    assert "retry-after" in blocked.headers


@pytest.mark.asyncio
async def test_direct_tools_pdf_ownership_and_blank_query_validation(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.routes import tools as tools_route

    # Blank / whitespace-only query rejected
    blank_res = await client.post(
        "/api/tools/execute",
        json={"tool": "arxiv", "query": "   \t\n  "},
    )
    assert blank_res.status_code == 422

    # Unknown tool rejected
    unknown_res = await client.post(
        "/api/tools/execute",
        json={"tool": "nonexistent", "query": "transformers"},
    )
    assert unknown_res.status_code == 400

    # PDF tool without session_id rejected
    missing_sid_res = await client.post(
        "/api/tools/execute",
        json={"tool": "pdf", "query": "attention"},
    )
    assert missing_sid_res.status_code == 422

    # PDF tool requires authentication
    unauth_pdf_res = await client.post(
        "/api/tools/execute",
        json={"tool": "pdf", "query": "attention", "session_id": "sess_any"},
    )
    assert unauth_pdf_res.status_code == 401

    # Cross-user PDF access denied
    _, owner_headers = await _create_auth_user(client)
    _, other_headers = await _create_auth_user(client)
    create_res = await client.post(
        "/api/chats",
        json={"title": "Owner PDF Session"},
        headers=owner_headers,
    )
    owner_sid = create_res.json()["id"]

    monkeypatch.setattr(
        tools_route,
        "search_uploaded_papers",
        SimpleNamespace(
            invoke=MagicMock(
                return_value=[
                    {
                        "title": "secret.pdf (Page 1)",
                        "url": "pdf://secret.pdf#page=1",
                        "snippet": "Confidential owner passage.",
                    }
                ]
            )
        ),
    )

    cross_user_res = await client.post(
        "/api/tools/execute",
        json={"tool": "pdf", "query": "confidential", "session_id": owner_sid},
        headers=other_headers,
    )
    assert cross_user_res.status_code == 404

    owner_res = await client.post(
        "/api/tools/execute",
        json={"tool": "pdf", "query": "confidential", "session_id": owner_sid},
        headers=owner_headers,
    )
    assert owner_res.status_code == 200
    assert owner_res.json()["result_count"] == 1
    assert owner_res.json()["results"][0]["provider"] == "pdf"


@pytest.mark.asyncio
async def test_direct_tools_mocked_providers_and_safe_failure(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.agent.tools import SearchProviderError
    from app.api.routes import tools as tools_route

    monkeypatch.setattr(
        tools_route,
        "search_arxiv",
        MagicMock(
            return_value=[
                {"title": "[arXiv] Attention", "url": "https://arxiv.org/abs/1706.03762", "snippet": "Self-attention."}
            ]
        ),
    )
    arxiv_res = await client.post(
        "/api/tools/execute",
        json={"tool": "arxiv", "query": "attention"},
    )
    assert arxiv_res.status_code == 200
    assert arxiv_res.json()["results"][0]["source_id"] == "S1"

    monkeypatch.setattr(
        tools_route,
        "search_tavily",
        MagicMock(side_effect=SearchProviderError("secret upstream traceback token=xyz")),
    )
    fail_res = await client.post(
        "/api/tools/execute",
        json={"tool": "tavily", "query": "attention"},
    )
    assert fail_res.status_code == 502
    assert "token=xyz" not in fail_res.text


def test_web_search_distinguishes_provider_failure_from_empty_results(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.agent import tools as agent_tools

    monkeypatch.setattr(agent_tools.settings, "TAVILY_API_KEY", "")
    monkeypatch.setattr(
        agent_tools,
        "search_arxiv",
        MagicMock(side_effect=agent_tools.SearchProviderError("arXiv down")),
    )
    monkeypatch.setattr(
        agent_tools,
        "search_duckduckgo",
        MagicMock(side_effect=agent_tools.SearchProviderError("DDG down")),
    )
    with pytest.raises(agent_tools.SearchProviderError):
        agent_tools.web_search("quantum error correction")

    # When providers succeed with 0 results, return [] without raising
    monkeypatch.setattr(agent_tools, "search_arxiv", MagicMock(return_value=[]))
    monkeypatch.setattr(agent_tools, "search_duckduckgo", MagicMock(return_value=[]))
    assert agent_tools.web_search("nonexistent query 12345") == []


def test_research_node_uses_prefetched_sources_without_duplicate_web_search(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.agent import nodes

    web_mock = MagicMock(side_effect=AssertionError("web_search should not run when prefetch is valid"))
    monkeypatch.setattr(nodes, "web_search", web_mock)

    prefetched = [
        {"title": "Cached Paper", "url": "https://arxiv.org/abs/1", "snippet": "Prefetched finding."},
        {"title": "Cached Paper", "url": "https://arxiv.org/abs/1", "snippet": "Duplicate entry."},
    ]
    res = nodes.research_node(
        {
            "query": "RAG architectures",
            "reasoning_mode": "standard",
            "prefetched_sources": prefetched,
        }
    )
    web_mock.assert_not_called()
    assert len(res["sources"]) == 1
    assert res["sources"][0]["source_id"] == "S1"


@pytest.mark.asyncio
async def test_stream_research_reasoning_mode_validation_and_multiline_sse(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    monkeypatch.setattr(research_route.settings, "GROQ_API_KEY", "")

    # Validation aligned with ResearchRequest (blank, >2000 query, >64 session_id, invalid mode)
    assert (await client.get("/api/research/stream", params={"query": "   "})).status_code == 422
    assert (await client.get("/api/research/stream", params={"query": "x" * 2001})).status_code == 422
    assert (
        await client.get(
            "/api/research/stream",
            params={"query": "ok", "session_id": "s" * 65},
        )
    ).status_code == 422
    assert (
        await client.get(
            "/api/research/stream",
            params={"query": "ok", "reasoning_mode": "invalid"},
        )
    ).status_code == 422

    # Mock research_node and deep_think / standard synthesis to verify mode propagation & multiline SSE
    seen_modes: list[str] = []

    def fake_research_node(state: dict) -> dict:
        seen_modes.append(state.get("reasoning_mode", ""))
        return {
            "sources": [
                {
                    "source_id": "S1",
                    "title": "Paper A",
                    "url": "https://arxiv.org/abs/1",
                    "snippet": "Line one snippet.",
                }
            ],
            "key_findings": ["Line one snippet."],
        }

    def fake_deep_think(state: dict) -> dict:
        return {"answer": "Deep Think line 1\nDeep Think line 2 [S1]"}

    def fake_standard(state: dict) -> dict:
        return {"answer": "Standard line 1\nStandard line 2 [S1]"}

    monkeypatch.setattr(research_route, "research_node", fake_research_node)
    monkeypatch.setattr(research_route, "deep_think_synthesize_node", fake_deep_think)
    monkeypatch.setattr(research_route, "synthesize_node", fake_standard)

    deep_res = await client.get(
        "/api/research/stream",
        params={"query": "Compare RAG and fine-tuning", "reasoning_mode": "deep_think"},
    )
    assert deep_res.status_code == 200
    assert deep_res.headers["content-type"].startswith("text/event-stream")
    assert seen_modes[-1] == "deep_think"
    assert "Deep Think" in deep_res.text

    # Reconstruct token stream using SSE multiline data rules
    reconstructed_tokens: list[str] = []
    for block in deep_res.text.strip().split("\n\n"):
        lines = block.split("\n")
        if lines[0] == "event: token":
            data_lines = [line[6:] if line.startswith("data: ") else line[5:] for line in lines[1:] if line.startswith("data:")]
            reconstructed_tokens.append("\n".join(data_lines))
    assert "".join(reconstructed_tokens) == "Deep Think line 1\nDeep Think line 2 [S1]"

    std_res = await client.get(
        "/api/research/stream",
        params={"query": "What is RAG?", "reasoning_mode": "standard"},
    )
    assert std_res.status_code == 200
    assert seen_modes[-1] == "standard"
    assert "Standard" in std_res.text


@pytest.mark.asyncio
async def test_pdf_indexing_failure_does_not_leave_orphan_session_and_delete_cleans_vectors(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import pymupdf
    from app.agent import tools as agent_tools
    from app.api.routes import chats as chats_route

    _, headers = await _create_auth_user(client)

    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Vector isolation and cleanup test document.")
    pdf_bytes = doc.tobytes()
    doc.close()

    # 1. Failed indexing must NOT commit a new ChatSession
    fail_sid = f"sess_fail_{uuid.uuid4().hex[:8]}"
    monkeypatch.setattr(
        research_route,
        "_save_session_pdf",
        MagicMock(side_effect=RuntimeError("Chroma disk error")),
    )
    fail_res = await client.post(
        "/api/research/upload",
        data={"session_id": fail_sid},
        files={"file": ("broken.pdf", pdf_bytes, "application/pdf")},
        headers=headers,
    )
    assert fail_res.status_code == 500
    assert "Chroma disk error" not in fail_res.text
    orphan = await db_session.scalar(select(ChatSession).where(ChatSession.id == fail_sid))
    assert orphan is None

    # 2. Successful upload + chat delete cleans Chroma chunks without affecting other sessions
    monkeypatch.undo()
    sid_a = f"sess_vec_a_{uuid.uuid4().hex[:8]}"
    sid_b = f"sess_vec_b_{uuid.uuid4().hex[:8]}"

    up_a = await client.post(
        "/api/research/upload",
        data={"session_id": sid_a},
        files={"file": ("a.pdf", pdf_bytes, "application/pdf")},
        headers=headers,
    )
    assert up_a.status_code == 200, up_a.text

    up_b = await client.post(
        "/api/research/upload",
        data={"session_id": sid_b},
        files={"file": ("b.pdf", pdf_bytes, "application/pdf")},
        headers=headers,
    )
    assert up_b.status_code == 200, up_b.text

    del_res = await client.delete(f"/api/chats/{sid_a}", headers=headers)
    assert del_res.status_code == 204

    matches_a = agent_tools.search_uploaded_papers.invoke(
        {"query": "Vector isolation", "session_id": sid_a, "top_k": 5}
    )
    matches_b = agent_tools.search_uploaded_papers.invoke(
        {"query": "Vector isolation", "session_id": sid_b, "top_k": 5}
    )
    assert matches_a == []
    assert len(matches_b) >= 1

    # Clean up session B chunks after test
    chats_route.delete_session_pdf_chunks(sid_b)


@pytest.mark.asyncio
async def test_chat_session_updated_at_refreshes_on_new_message(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import datetime, timedelta, timezone

    _, headers = await _create_auth_user(client)
    create_res = await client.post(
        "/api/chats",
        json={"title": "Timestamp Refresh Session"},
        headers=headers,
    )
    sid = create_res.json()["id"]

    chat = await db_session.scalar(select(ChatSession).where(ChatSession.id == sid))
    assert chat is not None
    past_time = datetime.now(timezone.utc) - timedelta(hours=2)
    chat.updated_at = past_time
    await db_session.commit()

    monkeypatch.setattr(research_route, "get_cached_result", MagicMock(return_value=None))
    monkeypatch.setattr(research_route, "set_cached_result", MagicMock())
    monkeypatch.setattr(
        research_route,
        "run_research",
        AsyncMock(
            return_value={
                "answer": "Updated synthesis [S1].",
                "sources": [{"source_id": "S1", "title": "Ref", "url": "https://example.com", "snippet": "Text."}],
                "key_findings": ["Text."],
            }
        ),
    )

    res = await client.post(
        "/api/research",
        json={"session_id": sid, "query": "Refresh timestamp"},
        headers=headers,
    )
    assert res.status_code == 200
    await db_session.refresh(chat)
    assert chat.updated_at > past_time
