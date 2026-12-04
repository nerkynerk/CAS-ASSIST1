import path from 'node:path';

import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMigratedDatabase, runSqlSuite, sqlSuiteFiles } from './harness.js';

let db: PGlite;

beforeAll(async () => {
  db = await createMigratedDatabase();
});

afterAll(async () => {
  await db?.close();
});

describe('migration chain', () => {
  it('applies every migration to a fresh database', async () => {
    const { rows } = await db.query<{ count: number }>(
      `select count(*)::int as count from pg_tables where schemaname = 'public'`,
    );
    expect(rows[0].count).toBeGreaterThan(20);
  });
});

describe('isolated SQL suites', () => {
  for (const file of sqlSuiteFiles()) {
    it(path.basename(file), async () => {
      // A suite raises on its first broken expectation; completing is the pass condition.
      await expect(runSqlSuite(db, file)).resolves.toBeDefined();
    });
  }
});
