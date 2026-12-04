import type { Server } from 'node:http';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ rpc: vi.fn(), createUser: vi.fn() }));
const WORKER_SECRET = 'w'.repeat(40);

vi.mock('../src/supabase.js', () => ({
  adminSupabase: { rpc: database.rpc, auth: { admin: { createUser: database.createUser } } },
}));
vi.mock('../src/config.js', () => ({
  config: {
    SMTP_URL: 'smtp://synthetic.invalid:587',
    INVITE_FROM: 'CAS Assist <cas-assist@neu.edu.ph>',
    PUBLIC_APP_URL: 'https://cas-assist.example',
    WORKER_SECRET: 'w'.repeat(40),
  },
}));

import { errorHandler } from '../src/middleware/errors.js';
import { invitationsRouter, invitationWorkerRouter } from '../src/routes/invitations.js';
import {
  activationLink, createInvitationToken, deliverInvitations, hashInvitationToken, INVITATION_TOKEN_PATTERN, renderInvitation,
  type InvitationSender,
} from '../src/services/invitations.js';

const validToken = 'A'.repeat(43);
const accountId = 'ee000000-0000-4000-8000-000000000001';
const student = { first_name: 'Alma', last_name: 'Santos', student_number: '26-40001-001', email: 'alma@neu.edu.ph' };

let inspectResult: Record<string, unknown>;
let acceptError: { code?: string; message?: string } | null;
let rateAllowed: boolean;

describe('invitation tokens and email', () => {
  it('creates 256-bit tokens and stores only their fingerprint', () => {
    const { token, hash } = createInvitationToken();
    expect(token).toMatch(INVITATION_TOKEN_PATTERN);
    expect(hash).toBe(hashInvitationToken(token));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(createInvitationToken().token).not.toBe(token);
  });

  it('puts the token in the link fragment, which browsers do not send to servers', () => {
    expect(activationLink('abc')).toBe('https://cas-assist.example/activate#token=abc');
  });

  it('escapes names in the HTML email and asks for no password', () => {
    const email = renderInvitation({ firstName: '<b>Alma</b>', link: 'https://cas-assist.example/activate#token=x' });
    expect(email.html).toContain('&lt;b&gt;Alma&lt;/b&gt;');
    expect(email.html).not.toContain('<b>Alma</b>');
    expect(email.text).toContain('the CAS office will never ask for it');
  });
});

describe('invitation delivery run', () => {
  beforeEach(() => vi.clearAllMocks());

  it('emails each claimed invitation once with a fresh token and records the outcome', async () => {
    database.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
      if (name === 'registry_claim_invitations') {
        return { data: [
          { id: 'i1', email: 'a@neu.edu.ph', first_name: 'A', last_name: 'One' },
          { id: 'i2', email: 'b@neu.edu.ph', first_name: 'B', last_name: 'Two' },
          { id: 'i3', email: 'c@neu.edu.ph', first_name: 'C', last_name: 'Three' },
        ], error: null };
      }
      return { data: args.p_invitation_id === 'i3' ? 'superseded' : args.p_error ? 'failed' : 'sent', error: null };
    });
    const links: string[] = [];
    const sender: InvitationSender = {
      send: vi.fn(async message => {
        links.push(message.link);
        if (message.to === 'b@neu.edu.ph') throw Object.assign(new Error('rejected b@neu.edu.ph'), { responseCode: 550 });
      }),
    };
    const summary = await deliverInvitations(20, sender);
    expect(summary).toEqual({ claimed: 3, sent: 1, failed: 1, superseded: 1 });

    const records = database.rpc.mock.calls.filter(([name]) => name === 'registry_record_invitation_delivery').map(([, args]) => args);
    const first = records.find(record => record.p_invitation_id === 'i1');
    const token = links[0]!.split('#token=')[1]!;
    expect(first).toEqual({ p_invitation_id: 'i1', p_token_hash: hashInvitationToken(token), p_error: null });
    const failed = records.find(record => record.p_invitation_id === 'i2');
    expect(failed).toEqual({ p_invitation_id: 'i2', p_token_hash: null, p_error: 'Email not accepted (550)' });
    expect(JSON.stringify(records)).not.toContain('b@neu.edu.ph');
    expect(new Set(links).size).toBe(3);
  });
});

describe('activation routes (mocked Supabase, local HTTP only)', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/invitations', invitationsRouter);
    app.use('/api/internal/deliveries', invitationWorkerRouter);
    app.use(errorHandler);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test HTTP listener unavailable.');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    inspectResult = { state: 'valid', existing_account_id: null, student, expires_at: '2026-12-05T00:00:00Z' };
    acceptError = null;
    rateAllowed = true;
    database.createUser.mockResolvedValue({ data: { user: { id: accountId } }, error: null });
    database.rpc.mockImplementation(async (name: string) => {
      if (name === 'consume_rate_limit') return { data: { allowed: rateAllowed, remaining: 1 }, error: null };
      if (name === 'invitation_inspect') return { data: inspectResult, error: null };
      if (name === 'invitation_accept') return { data: acceptError ? null : { state: 'accepted' }, error: acceptError };
      if (name === 'registry_claim_invitations') return { data: [], error: null };
      return { data: null, error: null };
    });
  });

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${baseUrl}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const calls = (name: string) => database.rpc.mock.calls.filter(([called]) => called === name);

  it('rejects malformed tokens before looking anything up', async () => {
    expect((await post('/api/invitations/inspect', { token: 'short' })).status).toBe(400);
    expect(calls('invitation_inspect')).toHaveLength(0);
  });

  it('describes a valid invitation by fingerprint without exposing account ids', async () => {
    const res = await post('/api/invitations/inspect', { token: validToken });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ state: 'valid', hasAccount: false, student });
    expect(JSON.stringify(body)).not.toContain('existing_account_id');
    expect(calls('invitation_inspect')[0]?.[1]).toEqual({ p_token_hash: hashInvitationToken(validToken) });
  });

  it('reports closed invitations with their state', async () => {
    for (const [state, status] of [['invalid', 404], ['expired', 410], ['revoked', 410], ['used', 409]] as const) {
      inspectResult = { state };
      const res = await post('/api/invitations/inspect', { token: validToken });
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ state });
    }
  });

  it('limits repeated attempts', async () => {
    rateAllowed = false;
    expect((await post('/api/invitations/inspect', { token: validToken })).status).toBe(429);
    expect(calls('invitation_inspect')).toHaveLength(0);
  });

  it('creates a confirmed sign-in with the student\'s own password, then links it', async () => {
    const res = await post('/api/invitations/accept', { token: validToken, password: 'good pass 123', displayName: 'Alma' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: 'accepted', existingAccount: false });
    expect(database.createUser).toHaveBeenCalledWith({
      email: 'alma@neu.edu.ph', password: 'good pass 123', email_confirm: true, user_metadata: { display_name: 'Alma' },
    });
    expect(calls('invitation_accept')[0]?.[1]).toEqual({
      p_token_hash: hashInvitationToken(validToken), p_account_id: accountId, p_display_name: 'Alma',
    });
  });

  it('requires a password with letters and numbers for a new account', async () => {
    expect((await post('/api/invitations/accept', { token: validToken, password: 'lettersonly' })).status).toBe(400);
    expect((await post('/api/invitations/accept', { token: validToken })).status).toBe(400);
    expect(database.createUser).not.toHaveBeenCalled();
  });

  it('links an existing account without touching its password', async () => {
    inspectResult = { ...inspectResult, existing_account_id: accountId };
    const res = await post('/api/invitations/accept', { token: validToken, password: 'ignored 1234' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: 'accepted', existingAccount: true });
    expect(database.createUser).not.toHaveBeenCalled();
    expect(calls('invitation_accept')[0]?.[1]).toMatchObject({ p_account_id: accountId });
  });

  it('does not create anything for a closed invitation and reports database refusals', async () => {
    inspectResult = { state: 'expired' };
    expect((await post('/api/invitations/accept', { token: validToken, password: 'good pass 123' })).status).toBe(410);
    expect(database.createUser).not.toHaveBeenCalled();
    inspectResult = { state: 'valid', existing_account_id: accountId, student };
    acceptError = { code: '55000', message: 'This invitation link is no longer valid' };
    const res = await post('/api/invitations/accept', { token: validToken });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('This invitation link is no longer valid');
  });

  it('runs scheduled delivery only with the worker secret', async () => {
    expect((await post('/api/internal/deliveries/invitations', {})).status).toBe(401);
    expect((await post('/api/internal/deliveries/invitations', {}, { 'x-worker-secret': 'x'.repeat(40) })).status).toBe(401);
    expect(calls('registry_claim_invitations')).toHaveLength(0);
    const res = await post('/api/internal/deliveries/invitations', {}, { 'x-worker-secret': WORKER_SECRET });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ claimed: 0, sent: 0, failed: 0, superseded: 0 });
  });
});
