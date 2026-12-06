import { apiConfigured, apiPost } from './api';
import { supabase } from './supabase';

/**
 * Personal notifications (review H6, FR-21). Database triggers write them for
 * every client path; read state lives on the server, so it is the same on
 * every device.
 */
export type NotificationKind = 'room_change' | 'ticket_update' | 'ticket_message' | 'document_update' | 'document_message' | 'queue_position' | 'visit_call' | 'office_visit' | 'announcement' | 'account';

export interface InboxNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  read_at: string | null;
}

export const INBOX_COLUMNS = 'id, kind, title, body, link, created_at, read_at';
export const INBOX_PAGE_SIZE = 50;

export async function fetchInbox(userId: string): Promise<{ items: InboxNotification[]; unread: number }> {
  const [list, unread] = await Promise.all([
    supabase.from('user_notifications').select(INBOX_COLUMNS).eq('user_id', userId)
      .order('created_at', { ascending: false }).limit(INBOX_PAGE_SIZE),
    supabase.from('user_notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null),
  ]);
  if (list.error) throw list.error;
  if (unread.error) throw unread.error;
  return { items: (list.data as InboxNotification[] | null) ?? [], unread: unread.count ?? 0 };
}

export async function markNotificationsRead(ids: string[]) {
  const { error } = await supabase.rpc('mark_notifications_read', { p_ids: ids });
  if (error) throw error;
}

export async function markAllNotificationsRead() {
  const { error } = await supabase.rpc('mark_all_notifications_read');
  if (error) throw error;
}

/**
 * Asks the API to deliver pending push notifications right after an action
 * that notifies someone. Failure is harmless by design: the notification is
 * already in the recipient's inbox and stays queued for the next delivery, so
 * the action that triggered it must not fail or warn because of this.
 */
export function requestPushDelivery() {
  if (!apiConfigured) return;
  void deliverPending().catch(() => undefined);
}

const DELIVERY_BATCH = 50;
const MAX_BATCHES = 10;

/** One call delivers one batch. A notice to a whole role fills several, so it continues while they come back full. */
async function deliverPending() {
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const { processed } = await apiPost<{ processed: number }>('/api/notifications/dispatch', {});
    if (processed < DELIVERY_BATCH) return;
  }
}
