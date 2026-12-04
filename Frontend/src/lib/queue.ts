import { apiGet } from './api';

/**
 * Queue estimates (research objective 5, review H5). The API computes them from
 * the request status history in office hours (Asia/Manila calendar, lunch
 * excluded): service times feed a Triangular model, open requests and arrivals
 * feed Little's Law, and a student's start estimate is their place in line
 * divided by how quickly the office has been opening requests. The client only
 * presents the result and never computes its own estimate.
 */
export interface OfficeHours {
  timezone: string;
  days: number[];
  open: string;
  close: string;
  breakStart: string | null;
  breakEnd: string | null;
}

export interface Triangular { minimum: number; mode: number; maximum: number; expected: number; samples: number }
export interface LittlesLaw { openRequests: number; arrivalsPerOfficeHour: number; averageOfficeMinutes: number }

export interface StudentEstimate {
  calculatedAt: string;
  windowDays: number;
  availability: 'available' | 'partial' | 'insufficient_history' | 'waiting_on_you' | 'in_review' | 'no_request';
  student: { status: string; referenceNo: number; position: number | null; ahead: number | null } | null;
  start: { expectedOfficeMinutes: number; projectedAt: string; recentRange: { low: number; high: number } | null } | null;
  completion: { expectedOfficeMinutes: number; projectedAt: string } | null;
  service: Triangular | null;
  littleLaw: LittlesLaw | null;
  basis: { arrivals: number; starts: number; resolved: number; officeHours: number };
  officeHours: OfficeHours;
}

export interface OfficeSummary {
  calculatedAt: string;
  windowDays: number;
  category: string | null;
  counts: { submitted: number; underEvaluation: number; actionRequired: number };
  arrivals: number;
  arrivalsPerOfficeDay: number | null;
  starts: number;
  resolved: number;
  littleLaw: LittlesLaw | null;
  service: Triangular | null;
  waitToStart: { median: number; p75: number; samples: number } | null;
  timeInSystem: { median: number; samples: number } | null;
  busiestTimes: { weekday: number; hour: number; count: number }[];
  officeHours: OfficeHours;
}

const AVAILABILITY = new Set(['available', 'partial', 'insufficient_history', 'waiting_on_you', 'in_review', 'no_request']);

export async function fetchStudentEstimate(): Promise<StudentEstimate> {
  const data = await apiGet<StudentEstimate>('/api/queue/estimate');
  if (!data || typeof data !== 'object' || !AVAILABILITY.has(data.availability) || typeof data.calculatedAt !== 'string') {
    throw new Error('The queue service returned an unexpected response.');
  }
  return data;
}

export async function fetchOfficeSummary(windowDays: number, category?: string): Promise<OfficeSummary> {
  const query = new URLSearchParams({ windowDays: String(windowDays), ...(category ? { category } : {}) });
  const data = await apiGet<OfficeSummary>(`/api/queue/analytics?${query.toString()}`);
  if (!data || typeof data !== 'object' || typeof data.arrivals !== 'number' || !data.counts) {
    throw new Error('The queue service returned an unexpected response.');
  }
  return data;
}

function minutesOf(time: string | null) {
  if (!time) return 0;
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
}

/** Working minutes in one office day, lunch excluded. */
export function officeDayMinutes(hours: OfficeHours): number {
  const total = minutesOf(hours.close) - minutesOf(hours.open);
  const lunch = hours.breakStart && hours.breakEnd ? minutesOf(hours.breakEnd) - minutesOf(hours.breakStart) : 0;
  return Math.max(total - lunch, 60);
}

/** "About 40 min", "About 3 office hours", "About 2 office days". Never a countdown. */
export function formatOfficeDuration(minutes: number, hours: OfficeHours): string {
  if (minutes < 1) return 'Under a minute';
  if (minutes < 60) return `About ${Math.round(minutes)} min`;
  const day = officeDayMinutes(hours);
  if (minutes < day) {
    const value = Math.round((minutes / 60) * 2) / 2;
    return `About ${value} office hour${value === 1 ? '' : 's'}`;
  }
  const days = Math.round((minutes / day) * 2) / 2;
  return `About ${days} office day${days === 1 ? '' : 's'}`;
}

/** A range of office minutes, e.g. "1 to 3 office hours". */
export function formatOfficeRange(low: number, high: number, hours: OfficeHours): string {
  const day = officeDayMinutes(hours);
  if (high < 60) return `${Math.round(low)} to ${Math.round(high)} min`;
  if (high < day) return `${Math.max(1, Math.round(low / 60))} to ${Math.max(1, Math.round(high / 60))} office hours`;
  return `${Math.max(1, Math.round(low / day))} to ${Math.max(1, Math.round(high / day))} office days`;
}

const WEEKDAY = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Office hours as people say them, e.g. "Monday to Friday, 8:00 AM to 5:00 PM, closed 12:00 to 1:00 PM". */
export function describeOfficeHours(hours: OfficeHours): string {
  const clock = (time: string) => {
    const total = minutesOf(time);
    const hour = Math.floor(total / 60);
    const minute = String(total % 60).padStart(2, '0');
    return `${((hour + 11) % 12) + 1}:${minute} ${hour < 12 ? 'AM' : 'PM'}`;
  };
  const days = [...hours.days].sort((a, b) => a - b);
  const contiguous = days.every((day, index) => index === 0 || day === days[index - 1]! + 1);
  const dayText = days.length > 2 && contiguous
    ? `${WEEKDAY[days[0]!]} to ${WEEKDAY[days[days.length - 1]!]}`
    : days.map(day => WEEKDAY[day]).join(', ');
  const lunch = hours.breakStart && hours.breakEnd ? `, closed ${clock(hours.breakStart)} to ${clock(hours.breakEnd)}` : '';
  return `${dayText}, ${clock(hours.open)} to ${clock(hours.close)}${lunch}`;
}

export function weekdayName(isoWeekday: number): string {
  return WEEKDAY[isoWeekday] ?? '';
}

/** "Tue, Dec 2, around 10:30 AM" in Philippine time. */
export function formatProjection(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });
  const time = date.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Manila' });
  return `${day}, around ${time}`;
}
