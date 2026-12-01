import pytest
from sqlalchemy import inspect, text
from sqlalchemy.ext.asyncio import AsyncSession


@pytest.mark.asyncio
async def test_postgres_connection(db_session: AsyncSession) -> None:
    result = await db_session.execute(text("SELECT 1"))
    assert result.scalar_one() == 1


@pytest.mark.asyncio
async def test_postgres_tables_exist(db_session: AsyncSession) -> None:
    conn = await db_session.connection()
    table_names = await conn.run_sync(lambda sync_conn: inspect(sync_conn).get_table_names())

    expected_tables = {"users", "chat_sessions", "chat_messages", "alembic_version"}
    assert expected_tables.issubset(set(table_names)), (
        f"Missing tables: {expected_tables - set(table_names)}"
    )