import type { Kysely } from 'kysely';
import type { Database } from '../types.js';
import { runSql } from '../run-sql.js';

export async function up(db: Kysely<Database>): Promise<void> {
  await runSql(db, `
    INSERT INTO skills (name, category)
    VALUES
      ('Photography', 'Art'),
      ('Graphic Design', 'Design'),
      ('Creative Writing', 'Writing'),
      ('Music Production', 'Music'),
      ('3D Modeling', 'Art'),
      ('Woodworking', 'Crafts'),
      ('Web Development', 'Technology')
    ON CONFLICT (name) DO NOTHING;

    INSERT INTO tags (name)
    VALUES
      ('Photography'), ('Design'), ('Writing'), ('Music'), ('3D Art'), ('Crafts')
    ON CONFLICT (name) DO NOTHING;
  `);
}

export async function down(_db: Kysely<Database>): Promise<void> {
  // Preserve entries that may already be linked to projects or profiles.
}
