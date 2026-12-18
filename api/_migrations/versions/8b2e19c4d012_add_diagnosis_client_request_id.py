"""add_diagnosis_client_request_id

Revision ID: 8b2e19c4d012
Revises: 3f4a81c76a1f
Create Date: 2026-12-18 01:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8b2e19c4d012'
down_revision: Union[str, None] = '3f4a81c76a1f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('diagnoses', schema=None) as batch_op:
        batch_op.add_column(sa.Column('client_request_id', sa.String(length=64), nullable=True))
        batch_op.create_index('ix_diagnoses_client_request_id', ['client_request_id'], unique=False)
        batch_op.create_unique_constraint(
            'uq_diagnoses_user_client_req',
            ['user_id', 'client_request_id'],
        )


def downgrade() -> None:
    with op.batch_alter_table('diagnoses', schema=None) as batch_op:
        batch_op.drop_constraint('uq_diagnoses_user_client_req', type_='unique')
        batch_op.drop_index('ix_diagnoses_client_request_id')
        batch_op.drop_column('client_request_id')
