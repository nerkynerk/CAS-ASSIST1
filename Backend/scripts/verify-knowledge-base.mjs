// Read-only check of knowledge base access on a target project, as the test
// accounts in .env.test-users. Writes nothing. Prints counts only.
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

const backendEnv = dotenv.parse(await readFile('.env'));
const frontendEnv = dotenv.parse(await readFile('../Frontend/.env'));
const testUsers = dotenv.parse(await readFile('.env.test-users'));
const url = backendEnv.SUPABASE_URL;
const publicKey = frontendEnv.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !publicKey) throw new Error('Supabase verification configuration is incomplete.');

const results = {};
for (const role of ['student', 'faculty', 'staff', 'super_admin']) {
  const prefix = `CAS_TEST_${role.toUpperCase()}`;
  if (!testUsers[`${prefix}_EMAIL`]) continue;
  const client = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: signInError } = await client.auth.signInWithPassword({
    email: testUsers[`${prefix}_EMAIL`], password: testUsers[`${prefix}_PASSWORD`],
  });
  if (signInError) throw signInError;
  const { data, error } = await client.from('knowledge_documents').select('status, source_type');
  if (error) throw error;
  results[role] = {
    readable: data.length,
    drafts: data.filter(row => row.status === 'draft').length,
    provisional: data.filter(row => row.status === 'provisional').length,
    approved: data.filter(row => row.status === 'approved').length,
  };
  await client.auth.signOut();
}

const leaks = Object.entries(results).filter(([role, counts]) => role !== 'super_admin' && counts.drafts > 0);
console.log(JSON.stringify({ ok: leaks.length === 0, results }));
if (leaks.length) process.exitCode = 1;
