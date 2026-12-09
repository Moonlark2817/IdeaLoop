import type { Kysely } from 'kysely';
import { runSql } from '../run-sql.js';

export async function up(db: Kysely<any>): Promise<void> {
  await runSql(
    db,
    `
    WITH duplicate_requests AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          PARTITION BY learner_id, creator_id, skill_id
          ORDER BY created_at ASC, id ASC
        ) AS request_number
      FROM learning_requests
      WHERE status = 'pending'
    )
    UPDATE learning_requests
    SET
      status = 'declined',
      updated_at = CURRENT_TIMESTAMP
    WHERE id IN (
      SELECT id
      FROM duplicate_requests
      WHERE request_number > 1
    );

    CREATE UNIQUE INDEX idx_learning_requests_pending_unique
    ON learning_requests (learner_id, creator_id, skill_id)
    WHERE status = 'pending';
    `,
  );
}

export async function down(db: Kysely<any>): Promise<void> {
  await runSql(
    db,
    `
    DROP INDEX IF EXISTS idx_learning_requests_pending_unique;
    `,
  );
}