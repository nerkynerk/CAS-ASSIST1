import { useCallback, useEffect, useRef, useState } from 'react';

import { useNotifications } from '@/context/notifications';
import { requestPushDelivery } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';

/**
 * In-person advising visits. A visit is separate from the request's status: staff place a request in
 * a desk's line, and only a staff "Call next" tells the student to come to the desk.
 */
export type VisitStatus = 'waiting' | 'called' | 'arrived' | 'serving' | 'completed' | 'cancelled';

export interface Visit {
  id: string;
  ticket_id: string;
  reference: string;
  desk_id: number;
  desk_name: string;
  status: VisitStatus;
  queued_at: string;
  called_at: string | null;
  arrived_at: string | null;
  serving_at: string | null;
  closed_at: string | null;
  called_by: string | null;
  /** Delivery of the call's phone alert, reported only; the call stands either way. */
  push_status: 'pending' | 'sending' | 'sent' | 'skipped' | 'failed' | null;
  position: number | null;
  /** The booked office-visit time this visit came from, if the student checked in for one. */
  scheduled_for?: string | null;
  student_name?: string;
}

/** A booked office visit at this desk that has not checked in yet. */
export interface ScheduledVisit {
  appointment_id: string;
  ticket_id: string;
  reference: string;
  student_name: string;
  starts_at: string;
  ends_at: string;
  /** On today's office date: check-in is open to desk staff. */
  today: boolean;
}

export interface DeskQueue {
  desks: { id: number; name: string; waiting: number }[];
  open: Visit[];
  waiting: Visit[];
  /** Upcoming booked office visits (today first). Older servers omit it. */
  scheduled?: ScheduledVisit[];
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

export const fetchDeskQueue = (deskId: number) => rpc<DeskQueue>('staff_desk_queue', { p_desk_id: deskId });
export const queueVisit = (ticketId: string, deskId: number) => rpc<Visit>('staff_queue_visit', { p_ticket_id: ticketId, p_desk_id: deskId });
export const updateVisit = (visitId: string, action: 'serve' | 'complete' | 'cancel') =>
  rpc<Visit>('staff_update_visit', { p_visit_id: visitId, p_action: action });
export const acknowledgeVisit = (visitId: string) => rpc<Visit>('acknowledge_visit_call', { p_visit_id: visitId });
export const fetchOpenVisits = (ticketId?: string) => rpc<Visit[]>('my_open_visits', { p_ticket_id: ticketId ?? null });

/**
 * Calls the next student at a desk. The key belongs to one press: a retry after a network error sends
 * the same key and gets the same call back, so it can never call a second student.
 */
export async function callNextVisit(deskId: number, requestKey: string) {
  const result = await rpc<{ called: Visit | null; repeated: boolean }>('staff_call_next_visit', {
    p_desk_id: deskId, p_request_key: requestKey,
  });
  // Push goes out through the existing outbox; the call is already recorded whatever happens here.
  if (result.called) requestPushDelivery();
  return result;
}

export const VISIT_LABEL: Record<VisitStatus, string> = {
  waiting: 'Waiting',
  called: 'Called',
  arrived: 'Student is here',
  serving: 'Serving',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const POLL_MS = 20_000;

/**
 * The signed-in student's open visits (or one request's visit). Refreshes on live visit changes, on new
 * inbox items such as a call, and on a slow poll, so the instruction shows even when push is off.
 */
export function useOpenVisits(ticketId?: string) {
  const { items } = useNotifications();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const newest = items[0]?.id;

  const reload = useCallback(async () => {
    const request = ++latest.current;
    try {
      const next = await fetchOpenVisits(ticketId);
      if (request === latest.current) { setVisits(next); setError(null); }
    } catch {
      if (request === latest.current) setError('Your desk visit could not be refreshed.');
    }
  }, [ticketId]);

  useEffect(() => { void reload(); }, [reload, newest]);

  useEffect(() => {
    const timer = setInterval(() => { void reload(); }, POLL_MS);
    const channel = supabase
      .channel(`visits-${ticketId ?? 'mine'}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'advising_visits' }, () => { void reload(); })
      .subscribe();
    return () => { clearInterval(timer); void supabase.removeChannel(channel); };
  }, [reload, ticketId]);

  return { visits, error, reload };
}
