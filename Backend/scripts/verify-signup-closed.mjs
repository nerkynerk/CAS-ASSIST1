// Read-only: reports whether a Supabase project accepts public sign-ups.
// CAS Assist is invitation-only, so the expected result is "disable_signup: true".
// Uses only the public settings endpoint with the publishable key; creates nothing and prints no keys.
// Usage (from Backend/): node scripts/verify-signup-closed.mjs
import { readFile } from 'node:fs/promises';
import dotenv from 'dotenv';

const env = dotenv.parse(await readFile('../Frontend/.env'));
const url = env.EXPO_PUBLIC_SUPABASE_URL;
const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error('Frontend Supabase URL or publishable key is missing.');

const response = await fetch(new URL('/auth/v1/settings', url), { headers: { apikey: key } });
if (!response.ok) throw new Error(`Auth settings request failed with HTTP ${response.status}.`);
const settings = await response.json();
const project = new URL(url).hostname.split('.')[0].slice(0, 6);

console.log(JSON.stringify({ project: `${project}…`, disable_signup: settings.disable_signup }));
if (settings.disable_signup !== true) {
  console.error('Public sign-up is OPEN. In the Supabase dashboard: Authentication > Sign In / Providers > turn off "Allow new users to sign up".');
  process.exitCode = 1;
} else {
  console.log('Public sign-up is closed. Invitation activation (admin API), sign-in and password recovery are unaffected.');
}
