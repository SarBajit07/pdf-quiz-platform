"""Leave the elapsed time unknown for jobs with ambiguous queue times."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Keep the existing timestamp for worker claim checks. Revision 0006 used a
    # heartbeat to backfill it, so existing timestamps cannot be trusted for elapsed time.
    op.add_column(
        "jobs",
        sa.Column("queue_time_known", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.alter_column("jobs", "queue_time_known", server_default=sa.true())


def downgrade() -> None:
    op.drop_column("jobs", "queue_time_known")
