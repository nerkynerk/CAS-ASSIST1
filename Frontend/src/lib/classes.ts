import { supabase } from './supabase';

/**
 * Class schedules and room changes (review H6, paper §3.8.2). The database
 * function get_my_class_schedule() returns a student's enrolled classes or a
 * faculty member's assigned classes, each with the room it meets in right now
 * and any active or upcoming room change.
 */
export interface RoomChange {
  id: string;
  kind: 'temporary' | 'permanent';
  new_room: string;
  original_room?: string;
  effective_at: string;
  expires_at: string | null;
  reason: string | null;
}

export interface ClassSession {
  assignment_id: string;
  subject_code: string;
  subject_title: string;
  section_code: string;
  block_code: string | null;
  term_code: string;
  day_pattern: string | null;
  meeting_days: number[] | null;
  starts_at: string | null;
  ends_at: string | null;
  scheduled_room: string | null;
  current_room: string | null;
  faculty_name: string | null;
  enrolled_count: number | null;
  active_change: RoomChange | null;
  upcoming_change: RoomChange | null;
}

export async function fetchMyClasses(): Promise<ClassSession[]> {
  const { data, error } = await supabase.rpc('get_my_class_schedule');
  if (error) throw error;
  return (data as ClassSession[] | null) ?? [];
}

const TIMEZONE = 'Asia/Manila';
const WEEKDAY_INDEX: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** ISO weekday (1 = Monday) in Philippine time. */
export function manilaWeekday(date = new Date()): number {
  return WEEKDAY_INDEX[date.toLocaleDateString('en-US', { weekday: 'short', timeZone: TIMEZONE })] ?? 1;
}

export function meetsOn(session: ClassSession, weekday: number): boolean {
  return Boolean(session.meeting_days?.includes(weekday));
}

function clock(time: string): string {
  const [hourText = '0', minute = '00'] = time.split(':');
  const hour = Number(hourText);
  return `${((hour + 11) % 12) + 1}:${minute} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** "8:00 AM to 9:30 AM", or the timetable notation when times are missing. */
export function formatClassTime(session: ClassSession): string {
  if (session.starts_at && session.ends_at) return `${clock(session.starts_at)} to ${clock(session.ends_at)}`;
  return session.day_pattern ?? 'Schedule to be announced';
}

/** Whether a room change has yet to take effect. */
export function isUpcoming(iso: string, now = Date.now()): boolean {
  return new Date(iso).getTime() > now;
}

export function classLabel(session: Pick<ClassSession, 'subject_code' | 'section_code'>): string {
  return `${session.subject_code} ${session.section_code}`.trim();
}

function moment(iso: string): string {
  return new Date(iso).toLocaleString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: TIMEZONE });
}

/** When a room change applies, e.g. "Mon, Dec 1, 1:00 PM until 5:59 PM" or "From Mon, Dec 1, 1:00 PM onward". */
export function formatChangeWindow(change: RoomChange): string {
  if (!change.expires_at) return `From ${moment(change.effective_at)} onward`;
  const start = new Date(change.effective_at);
  const end = new Date(change.expires_at);
  const sameDay = start.toLocaleDateString('en-PH', { timeZone: TIMEZONE }) === end.toLocaleDateString('en-PH', { timeZone: TIMEZONE });
  const endText = sameDay
    ? end.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: TIMEZONE })
    : moment(change.expires_at);
  return `${moment(change.effective_at)} until ${endText}`;
}
