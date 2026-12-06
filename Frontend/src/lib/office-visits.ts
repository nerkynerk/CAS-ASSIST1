import { useCallback, useEffect, useRef, useState } from 'react';

import { useNotifications } from '@/context/notifications';
import { requestPushDelivery } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import type { VisitStep } from '@/lib/tickets';
import type { Visit } from '@/lib/visits';

/**
 * Office-visit appointments on an advising request (migration 202612040001). Staff ask the student to
 * come in and offer times; the student books one on the same request. The server enforces capacity,
 * ownership and staff permissions; screens only offer the matching actions.
 */
export interface VisitSlot {
  id: string;
  desk_id: number;
  desk_name: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  booked: number;
  remaining: number;
  full: boolean;
  past: boolean;
  cancelled: boolean;
  existing?: boolean;
}

export interface OfficeVisitRequest {
  id: string;
  ticket_id: string;
  status: 'open' | 'completed' | 'withdrawn';
  reason: string;
  bring: string | null;
  location: string;
  requested_by: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  close_reason: string | null;
}

export interface OfficeVisitAppointment {
  id: string;
  request_id: string;
  ticket_id: string;
  status: 'booked' | 'checked_in' | 'cancelled' | 'rescheduled';
  booked_at: string;
  checked_in_at: string | null;
  closed_at: string | null;
  close_reason: string | null;
  slot: VisitSlot;
  visit: Visit | null;
}

export interface OfficeVisitState {
  request: OfficeVisitRequest | null;
  slots: VisitSlot[];
  appointment: OfficeVisitAppointment | null;
  repeated?: boolean;
}

/** Where the office visit stands, for the next-step line. */
export type OfficeVisitStage = VisitStep;

export function officeVisitStage(state: OfficeVisitState | null): OfficeVisitStage | null {
  if (state?.request?.status !== 'open') return null;
  const booking = state.appointment;
  if (booking?.status === 'booked') return { stage: 'booked', startsAt: booking.slot.starts_at };
  return { stage: 'choose' };
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

/** Notices go out through the existing outbox; the saved change stands whatever happens to push. */
async function withPush<T>(work: Promise<T>): Promise<T> {
  const result = await work;
  requestPushDelivery();
  return result;
}

export const fetchOfficeVisit = (ticketId: string) => rpc<OfficeVisitState>('office_visit_for_ticket', { p_ticket_id: ticketId });

export const requestOfficeVisit = (input: { ticketId: string; reason: string; bring: string; location: string; slotIds: string[]; requestKey: string }) =>
  withPush(rpc<OfficeVisitState>('request_office_visit', {
    p_ticket_id: input.ticketId, p_reason: input.reason, p_bring: input.bring, p_location: input.location,
    p_slot_ids: input.slotIds, p_request_key: input.requestKey,
  }));

export const withdrawOfficeVisit = (requestId: string) =>
  withPush(rpc<OfficeVisitState>('withdraw_office_visit_request', { p_request_id: requestId, p_reason: null }));

export const bookOfficeVisit = (requestId: string, slotId: string, bookingKey: string) =>
  withPush(rpc<OfficeVisitState>('book_office_visit', { p_request_id: requestId, p_slot_id: slotId, p_booking_key: bookingKey }));

export const rescheduleOfficeVisit = (appointmentId: string, slotId: string, bookingKey: string) =>
  withPush(rpc<OfficeVisitState>('reschedule_office_visit', { p_appointment_id: appointmentId, p_slot_id: slotId, p_booking_key: bookingKey }));

export const cancelOfficeVisitBooking = (appointmentId: string) =>
  withPush(rpc<OfficeVisitState>('cancel_office_visit_booking', { p_appointment_id: appointmentId, p_reason: null }));

export const checkInOfficeVisit = (appointmentId: string) =>
  rpc<OfficeVisitState>('check_in_office_visit', { p_appointment_id: appointmentId });

export const listAppointmentSlots = () => rpc<VisitSlot[]>('staff_list_appointment_slots', { p_days: 30 });

export const addAppointmentSlot = (deskId: number, startsAt: Date, minutes: number, capacity: number) =>
  rpc<VisitSlot>('staff_add_appointment_slot', {
    p_desk_id: deskId, p_starts_at: startsAt.toISOString(), p_minutes: minutes, p_capacity: capacity,
  });

/** "Monday, 7 December" */
export function formatVisitDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' });
}

/** "10:00 to 10:30 AM" */
export function formatVisitTimeRange(slot: Pick<VisitSlot, 'starts_at' | 'ends_at'>): string {
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${time(slot.starts_at)} to ${time(slot.ends_at)}`;
}

/** "Monday, 7 December, 10:00 to 10:30 AM" */
export function formatVisitSlot(slot: Pick<VisitSlot, 'starts_at' | 'ends_at'>): string {
  return `${formatVisitDay(slot.starts_at)}, ${formatVisitTimeRange(slot)}`;
}

/** The student may check in from 30 minutes before the time until it ends (the server decides). */
export const CHECK_IN_LEAD_MINUTES = 30;

export function checkInWindow(slot: Pick<VisitSlot, 'starts_at' | 'ends_at'>, now = Date.now()) {
  const opens = new Date(slot.starts_at).getTime() - CHECK_IN_LEAD_MINUTES * 60_000;
  const closes = new Date(slot.ends_at).getTime();
  return { open: now >= opens && now <= closes, opensAt: new Date(opens), ended: now > closes };
}

const POLL_MS = 30_000;

/**
 * One request's office visit. Refreshes on live changes to visit requests and bookings, on new inbox
 * items, and on a slow poll, so both sides see the same confirmation without reloading.
 */
export function useOfficeVisit(ticketId: string | undefined) {
  const { items } = useNotifications();
  const [state, setState] = useState<OfficeVisitState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const newest = items[0]?.id;

  const reload = useCallback(async () => {
    if (!ticketId) return;
    const request = ++latest.current;
    try {
      const next = await fetchOfficeVisit(ticketId);
      if (request === latest.current) { setState(next); setError(null); }
    } catch {
      if (request === latest.current) setError('The office visit could not be loaded.');
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => { void reload(); }, [reload, newest]);

  useEffect(() => {
    if (!ticketId) return;
    const timer = setInterval(() => { void reload(); }, POLL_MS);
    const channel = supabase
      .channel(`office-visit-${ticketId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'office_visit_appointments', filter: `ticket_id=eq.${ticketId}` }, () => { void reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'office_visit_requests', filter: `ticket_id=eq.${ticketId}` }, () => { void reload(); })
      .subscribe();
    return () => { clearInterval(timer); void supabase.removeChannel(channel); };
  }, [reload, ticketId]);

  /** Shows a state the server just returned, so the confirmation appears without waiting for a reload. */
  const apply = useCallback((next: OfficeVisitState) => {
    latest.current += 1;
    setState(next);
    setError(null);
  }, []);

  return { state, loading, error, reload, apply };
}
