// Read-only check of the Student Registry and invitation surface on a target project (migrations
// 202611280001-0014): tables present, keyword-only knowledge chunks, and admin functions refused to anonymous and
// student callers. Uses Backend/.env, Frontend/.env and .env.test-users. Writes nothing. Prints codes and counts only.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

const be = dotenv.parse(readFileSync('.env'));
const fe = dotenv.parse(readFileSync('../Frontend/.env'));
const users = dotenv.parse(readFileSync('.env.test-users'));
const url = be.SUPABASE_URL;
const secret = be.SUPABASE_SECRET_KEY ?? be.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = fe.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(url, secret, opts);
const anon = createClient(url, anonKey, opts);
const NIL = '00000000-0000-0000-0000-000000000000';

const out = { tables: {}, checks: {} };
const pass = (name, ok, detail) => { out.checks[name] = ok ? 'PASS' : `FAIL${detail ? ` (${detail})` : ''}`; };
const denied = e => Boolean(e) && ['42501', 'PGRST202', 'PGRST301', '401', '403'].some(c => e.code === c || String(e.code).startsWith(c));

for (const table of ['academic_terms', 'student_registry', 'student_term_enrollments', 'roster_import_batches',
  'roster_import_rows', 'student_invitations', 'registry_correction_requests', 'knowledge_documents',
  'knowledge_document_versions', 'knowledge_chunks', 'ticket_attachments', 'ticket_messages', 'ticket_status_history',
  'user_notifications', 'audit_events', 'account_audit_events', 'advising_categories', 'campus_rooms']) {
  const { count, error } = await service.from(table).select('*', { head: true, count: 'exact' });
  out.tables[table] = error ? `ERROR ${error.code}` : count;
}

{ const { error } = await service.from('users_account_registry').select('profile_completed_at', { head: true });
  pass('0013 profile_completed_at column present', !error, error?.code); }
{ const { error } = await service.from('knowledge_chunks').select('embedding').limit(1);
  pass('0006 is the keyword-only version (no embedding column)', error?.code === '42703', error?.code ?? 'column exists'); }
{ const { error } = await service.rpc('registry_overview', { p_actor_id: NIL });
  pass('registry_overview rejects a non-admin actor', error?.code === '42501', error?.code ?? 'no error'); }
{ const { data, error } = await service.rpc('invitation_inspect', { p_token_hash: 'f'.repeat(64) });
  pass('invitation_inspect answers invalid for an unknown token', !error && data?.state === 'invalid', error?.code); }
{ const { error } = await anon.rpc('registry_overview', { p_actor_id: NIL });
  pass('anonymous cannot call registry_overview', denied(error), error?.code ?? 'allowed'); }
{ const { error } = await anon.rpc('invitation_inspect', { p_token_hash: 'f'.repeat(64) });
  pass('anonymous cannot call invitation_inspect directly', denied(error), error?.code ?? 'allowed'); }
{ const { data, error } = await anon.from('student_registry').select('id').limit(1);
  pass('anonymous reads no registry rows', Boolean(error) || data.length === 0, error ? undefined : `${data.length} rows`); }

if (users.CAS_TEST_STUDENT_EMAIL) {
  const student = createClient(url, anonKey, opts);
  const { error: signInError } = await student.auth.signInWithPassword({
    email: users.CAS_TEST_STUDENT_EMAIL, password: users.CAS_TEST_STUDENT_PASSWORD });
  if (signInError) { pass('student test sign-in', false, signInError.code ?? signInError.status); }
  else {
    { const { error } = await student.rpc('my_registry_record');
      pass('student can call my_registry_record', !error, error?.code); }
    { const { error } = await student.rpc('registry_overview', { p_actor_id: NIL });
      pass('student cannot call registry_overview', denied(error), error?.code ?? 'allowed'); }
    for (const table of ['student_registry', 'student_invitations', 'roster_import_rows', 'registry_correction_requests']) {
      const { data, error } = await student.from(table).select('id').limit(1);
      pass(`student reads no ${table} rows`, Boolean(error) || data.length === 0, error ? undefined : `${data.length} rows`);
    }
    await student.auth.signOut();
  }
}

const failed = Object.values(out.checks).filter(v => v !== 'PASS').length;
console.log(JSON.stringify({ ok: failed === 0, failed, ...out }, null, 2));
if (failed) process.exitCode = 1;
