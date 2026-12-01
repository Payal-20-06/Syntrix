"""Add persistent profile photos to users.

Revision ID: 2df17ca4b6e0
Revises: 864d39742ab1
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "2df17ca4b6e0"
down_revision: Union[str, Sequence[str], None] = "864d39742ab1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("avatar_data", sa.LargeBinary(), nullable=True))
    op.add_column("users", sa.Column("avatar_media_type", sa.String(length=32), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "avatar_media_type")
    op.drop_column("users", "avatar_data")
