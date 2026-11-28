"""Track generation phases and the queue time for the current run."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("jobs", sa.Column("phase", sa.String()))
    op.add_column("jobs", sa.Column("queued_at", sa.DateTime(timezone=True)))
    op.execute("UPDATE jobs SET queued_at = COALESCE(started_at, finished_at, created_at)")
    op.alter_column("jobs", "queued_at", nullable=False, server_default=sa.func.now())
    op.create_check_constraint(
        "ck_job_phase", "jobs", "phase IN ('extracting','classifying','generating')"
    )


def downgrade() -> None:
    op.drop_constraint("ck_job_phase", "jobs", type_="check")
    op.drop_column("jobs", "queued_at")
    op.drop_column("jobs", "phase")
