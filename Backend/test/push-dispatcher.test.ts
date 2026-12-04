import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('../src/supabase.js', () => ({ adminSupabase: { rpc: database.rpc } }));
vi.mock('../src/config.js', () => ({ config: {} }));

import { ANDROID_CHANNEL_ID, dispatchPendingNotifications } from '../src/services/push-dispatcher.js';

const notification = {
  id: 'n1',
  user_id: 'u1',
  kind: 'ticket_status',
  title: 'Request updated',
  body: 'Your request is under evaluation.',
  link: '/ticket/t1',
  web_push: [],
  expo: [{ id: 'd1', token: 'ExponentPushToken[live]' }, { id: 'd2', token: 'ExponentPushToken[gone]' }],
};

let recorded: unknown;
const fetchMock = vi.fn();

beforeEach(() => {
  recorded = undefined;
  database.rpc.mockImplementation(async (name: string, args: { p_deliveries?: unknown }) => {
    if (name === 'claim_push_notifications') return { data: [notification], error: null };
    recorded = args.p_deliveries;
    return { data: null, error: null };
  });
  fetchMock.mockResolvedValue(new Response(JSON.stringify({
    data: [{ status: 'ok', id: 'ticket-1' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }],
  }), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Expo push delivery', () => {
  it('sends on the app channel at high priority with the link to open', async () => {
    await dispatchPendingNotifications();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const messages = JSON.parse(fetchMock.mock.calls[0][1].body as string) as Array<Record<string, unknown>>;
    expect(messages).toHaveLength(2);
    for (const message of messages) {
      expect(message).toMatchObject({
        title: 'Request updated',
        sound: 'default',
        priority: 'high',
        channelId: ANDROID_CHANNEL_ID,
        data: { link: '/ticket/t1', id: 'n1' },
      });
    }
    expect(ANDROID_CHANNEL_ID).toBe('cas-assist');
  });

  it('records each outcome and disables tokens Expo reports as unregistered', async () => {
    const summary = await dispatchPendingNotifications();

    expect(summary).toEqual({ processed: 1, sent: 1, failed: 0, skipped: 0 });
    expect(recorded).toEqual([
      { channel: 'expo', target_id: 'd1', status: 'sent', provider_id: 'ticket-1' },
      { channel: 'expo', target_id: 'd2', status: 'failed', error_code: 'DeviceNotRegistered', disable: true },
    ]);
  });
});
