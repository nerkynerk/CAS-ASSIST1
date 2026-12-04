import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

export type AgingLevel = 'ok' | 'amber' | 'red';
export type TicketAging = { ticketId: string; status: string; officeMinutes: number; level: AgingLevel };

type AgingRow = { ticket_id: string; status: string; office_minutes: number | string; level: AgingLevel };

/**
 * Office-hour aging for open requests in Submitted or Under Evaluation (staff_ticket_aging). Amber after
 * 1 office day and red after 3 by default; the thresholds live in system_settings. Staff and admins only.
 */
export async function fetchTicketAging(): Promise<Map<string, TicketAging>> {
  const { data, error } = await supabase.rpc('staff_ticket_aging');
  if (error) throw error;
  return new Map(((data as AgingRow[] | null) ?? []).map(row => [row.ticket_id, {
    ticketId: row.ticket_id,
    status: row.status,
    officeMinutes: Number(row.office_minutes),
    level: row.level,
  }]));
}

/** Waiting time in office hours or days, for the overdue badge. */
export function formatOfficeWait(minutes: number) {
  const hours = minutes / 60;
  if (hours < 8) return `${Math.max(1, Math.round(hours))} office ${Math.round(hours) === 1 ? 'hour' : 'hours'}`;
  const days = Math.floor(hours / 8);
  return `${days} office ${days === 1 ? 'day' : 'days'}`;
}

/** Aging for the staff screens; an empty map until loaded or if unavailable (the queue still works). */
export function useTicketAging() {
  const [aging, setAging] = useState<Map<string, TicketAging>>(new Map());
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setAging(await fetchTicketAging());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { aging, failed, reload };
}
