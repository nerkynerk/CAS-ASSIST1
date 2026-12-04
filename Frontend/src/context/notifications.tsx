import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/context/auth';
import { describeError } from '@/lib/errors';
import {
  INBOX_PAGE_SIZE,
  fetchInbox,
  markAllNotificationsRead,
  markNotificationsRead,
  type InboxNotification,
} from '@/lib/notifications';
import { supabase } from '@/lib/supabase';

interface NotificationsContextValue {
  items: InboxNotification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  markRead: (id: string) => void;
  markAllRead: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);
// Realtime delivers new rows instantly; the slow poll covers dropped connections.
const REFRESH_MS = 180_000;

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const userId = profile?.id;
  const [items, setItems] = useState<InboxNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId || inFlight.current) return;
    inFlight.current = true;
    try {
      const inbox = await fetchInbox(userId);
      setItems(inbox.items);
      setUnreadCount(inbox.unread);
      setError(null);
    } catch (cause) {
      setError(describeError(cause, 'Notifications could not be loaded. Try again shortly.'));
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void refresh();
    const channel = supabase
      .channel(`inbox-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${userId}` }, payload => {
        const next = payload.new as InboxNotification;
        setItems(current => (current.some(item => item.id === next.id) ? current : [next, ...current].slice(0, INBOX_PAGE_SIZE)));
        if (!next.read_at) setUnreadCount(count => count + 1);
      })
      .subscribe();
    const timer = setInterval(() => { void refresh(); }, REFRESH_MS);
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') void refresh();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      void supabase.removeChannel(channel);
      clearInterval(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, userId]);

  const markRead = useCallback((id: string) => {
    const target = items.find(item => item.id === id);
    if (!target || target.read_at) return;
    const now = new Date().toISOString();
    setItems(current => current.map(item => (item.id === id ? { ...item, read_at: now } : item)));
    setUnreadCount(count => Math.max(0, count - 1));
    // On failure the server state is reloaded, which restores the unread mark.
    markNotificationsRead([id]).catch(() => { void refresh(); });
  }, [items, refresh]);

  const markAllRead = useCallback(async () => {
    const now = new Date().toISOString();
    setItems(current => current.map(item => (item.read_at ? item : { ...item, read_at: now })));
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch (cause) {
      setError(describeError(cause, 'Notifications could not be marked as read. Try again.'));
      await refresh();
    }
  }, [refresh]);

  const value = useMemo<NotificationsContextValue>(
    () => ({ items, unreadCount, loading, error, refresh, markRead, markAllRead }),
    [error, items, loading, markAllRead, markRead, refresh, unreadCount],
  );

  return <NotificationsContext value={value}>{children}</NotificationsContext>;
}

export function useNotifications(): NotificationsContextValue {
  const context = use(NotificationsContext);
  if (!context) throw new Error('useNotifications must be used within NotificationsProvider.');
  return context;
}
