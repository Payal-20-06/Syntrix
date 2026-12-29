"""add research_papers table

Revision ID: 9a4c8e21b7d3
Revises: 24196790e8fa
Create Date: 2026-12-29 17:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "9a4c8e21b7d3"
down_revision: Union[str, Sequence[str], None] = "24196790e8fa"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create research_papers table with dual view/edit share tokens."""
    op.create_table(
        "research_papers",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=500), nullable=False, server_default="Untitled Research Paper"),
        sa.Column("authors", sa.Text(), nullable=False, server_default=""),
        sa.Column("affiliation", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("template", sa.String(length=32), nullable=False, server_default="ieee"),
        sa.Column("citation_style", sa.String(length=32), nullable=False, server_default="ieee"),
        sa.Column("sections", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("citations", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("view_token", sa.String(length=64), nullable=False),
        sa.Column("edit_token", sa.String(length=64), nullable=False),
        sa.Column("share_view_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("share_edit_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_research_papers_id"), "research_papers", ["id"], unique=False)
    op.create_index(op.f("ix_research_papers_user_id"), "research_papers", ["user_id"], unique=False)
    op.create_index(op.f("ix_research_papers_view_token"), "research_papers", ["view_token"], unique=True)
    op.create_index(op.f("ix_research_papers_edit_token"), "research_papers", ["edit_token"], unique=True)


def downgrade() -> None:
    """Drop research_papers table."""
    op.drop_index(op.f("ix_research_papers_edit_token"), table_name="research_papers")
    op.drop_index(op.f("ix_research_papers_view_token"), table_name="research_papers")
    op.drop_index(op.f("ix_research_papers_user_id"), table_name="research_papers")
    op.drop_index(op.f("ix_research_papers_id"), table_name="research_papers")
    op.drop_table("research_papers")
