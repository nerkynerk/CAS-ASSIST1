import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite, type Transaction } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';

const here = path.dirname(fileURLToPath(import.meta.url));
export const supabaseDir = path.resolve(here, '../../supabase');

export function migrationFiles(): string[] {
  const dir = path.join(supabaseDir, 'migrations');
  return readdirSync(dir).filter(name => name.endsWith('.sql')).sort().map(name => path.join(dir, name));
}

export function sqlSuiteFiles(): string[] {
  const dir = path.join(supabaseDir, 'tests');
  return readdirSync(dir).filter(name => name.endsWith('.sql')).sort().map(name => path.join(dir, name));
}

/** A fresh in-memory database with the Supabase shim and every migration applied in order. */
export async function createMigratedDatabase(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { vector } });
  await db.exec(readFileSync(path.join(here, 'supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles()) {
    const sql = readFileSync(file, 'utf8');
    try {
      await db.exec(sql);
    } catch (error) {
      throw new Error(`Migration ${path.basename(file)} failed: ${describeSqlError(error, sql)}`);
    }
  }
  return db;
}

/** Error text with the line PostgreSQL pointed at, when it reports a position. */
export function describeSqlError(error: unknown, sql: string): string {
  const message = error instanceof Error ? error.message : String(error);
  const position = Number((error as { position?: string }).position);
  const where = (error as { where?: string }).where;
  if (!Number.isFinite(position) || position <= 0) return where ? `${message} (${where})` : message;
  const line = sql.slice(0, position).split('\n').length;
  const text = sql.split('\n')[line - 1]?.trim() ?? '';
  return `${message} at line ${line}: ${text}`;
}

export interface SuiteResult {
  passes: string[];
}

/**
 * Runs one isolated SQL suite. Suites open their own transaction, raise
 * 'FAIL: …' on a broken expectation and roll back at the end.
 */
export async function runSqlSuite(db: PGlite, file: string): Promise<SuiteResult> {
  const passes: string[] = [];
  await db.exec("set cas_assist.isolated_test = 'true'");
  try {
    await db.exec(readFileSync(file, 'utf8'), {
      onNotice: notice => {
        if (notice.message?.startsWith('PASS: ')) passes.push(notice.message.slice(6));
      },
    });
  } finally {
    // A failed suite leaves its transaction aborted; a passing one already rolled back.
    await db.exec('rollback').catch(() => undefined);
    await db.exec('reset role').catch(() => undefined);
  }
  return { passes };
}

export type Claims = { sub?: string; role: 'anon' | 'authenticated' | 'service_role' };

/**
 * Runs work inside a transaction as an API caller, the way PostgREST does:
 * SET LOCAL ROLE plus request.jwt.claims. The transaction rolls back unless
 * `commit` is set, so tests stay independent.
 */
export async function asCaller<T>(
  db: PGlite,
  claims: Claims,
  work: (tx: Transaction) => Promise<T>,
  { commit = false }: { commit?: boolean } = {},
): Promise<T> {
  let result!: T;
  try {
    await db.transaction(async tx => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
      await tx.exec(`set local role ${claims.role}`);
      result = await work(tx);
      if (!commit) throw new RollbackSignal();
    });
  } catch (error) {
    if (!(error instanceof RollbackSignal)) throw error;
  }
  return result;
}

class RollbackSignal extends Error {}

/** Runs privileged fixture setup as the migration owner and commits it. */
export async function asOwner(db: PGlite, sql: string, params: unknown[] = []): Promise<void> {
  if (params.length) await db.query(sql, params);
  else await db.exec(sql);
}
