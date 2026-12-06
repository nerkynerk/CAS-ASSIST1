import { z } from 'zod';

/**
 * The queue model (paper §3.9), computed from get_queue_model_inputs():
 *
 * - Little's Law, L = λW: with L the open requests (waiting or under
 *   evaluation) and λ the arrivals per office minute over the window, the
 *   average time a request spends in the queue is W = L / λ.
 * - Triangular distribution of service time (time under evaluation, in office
 *   minutes): a = shortest, c = most common, b = longest; E = (a + b + c) / 3.
 * - A personal estimate for a waiting request: its place in line divided by
 *   the observed rate at which staff open requests, projected onto the office
 *   calendar, plus the expected service time.
 *
 * All times are office minutes. Every figure needs at least MIN_SAMPLES
 * observations; otherwise it is reported as unavailable instead of guessed.
 */
export const MIN_SAMPLES = 5;

const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
const count = z.coerce.number().int().nonnegative();

export const officeHoursSchema = z.object({
  timezone: z.string().min(3),
  days: z.array(z.coerce.number().int().min(1).max(7)),
  open: hhmm,
  close: hhmm,
  breakStart: hhmm,
  breakEnd: hhmm,
});
export type OfficeHours = z.infer<typeof officeHoursSchema>;

export const queueInputsSchema = z.object({
  calculatedAt: z.string(),
  windowDays: z.coerce.number().int(),
  officeHours: officeHoursSchema,
  officeMinutesInWindow: z.coerce.number().nonnegative(),
  category: z.string().nullable(),
  counts: z.object({ submitted: count, underEvaluation: count, actionRequired: count }),
  arrivals: count,
  starts: count,
  resolved: count,
  serviceMinutes: z.array(z.coerce.number()),
  waitToStartMinutes: z.array(z.coerce.number()),
  timeInSystemMinutes: z.array(z.coerce.number()),
  arrivalsByHour: z.array(z.object({ weekday: count, hour: count, count })),
  student: z.object({
    ticketId: z.string(),
    status: z.enum(['submitted', 'under_evaluation', 'action_required']),
    referenceNo: z.coerce.number().int(),
    position: z.coerce.number().int().nullable(),
    submittedAt: z.string(),
  }).nullable(),
});
export type QueueInputs = z.infer<typeof queueInputsSchema>;

export interface Triangular {
  minimum: number;
  mode: number;
  maximum: number;
  expected: number;
  samples: number;
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Linear-interpolated quantile of sorted values. */
export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return Number.NaN;
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const low = sorted[lower] ?? Number.NaN;
  const high = sorted[Math.ceil(position)] ?? low;
  return low + (high - low) * (position - lower);
}

/**
 * Triangular parameters from observed durations. The mode is the centre of the
 * fullest histogram bin (Freedman–Diaconis width, at least 5 minutes); ties go
 * to the bin nearest the median; the result always lies within [a, b].
 */
export function triangular(samples: number[]): Triangular | null {
  const values = samples.filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  const minimum = values[0];
  const maximum = values[values.length - 1];
  if (values.length < MIN_SAMPLES || minimum === undefined || maximum === undefined) return null;
  if (maximum === minimum) return { minimum, mode: minimum, maximum, expected: minimum, samples: values.length };

  const median = quantile(values, 0.5);
  const spread = quantile(values, 0.75) - quantile(values, 0.25);
  const width = Math.max(5, spread > 0 ? (2 * spread) / Math.cbrt(values.length) : (maximum - minimum) / Math.ceil(Math.sqrt(values.length)));
  const bins = new Map<number, number>();
  for (const value of values) {
    const bin = Math.min(Math.floor((value - minimum) / width), Math.floor((maximum - minimum) / width));
    bins.set(bin, (bins.get(bin) ?? 0) + 1);
  }
  const centre = (bin: number) => minimum + (bin + 0.5) * width;
  const fullest = [...bins.entries()].sort((a, b) =>
    b[1] - a[1] || Math.abs(centre(a[0]) - median) - Math.abs(centre(b[0]) - median))[0];
  if (!fullest) return null;
  const mode = Math.min(Math.max(centre(fullest[0]), minimum), maximum);
  return { minimum: round(minimum), mode: round(mode), maximum: round(maximum), expected: round((minimum + mode + maximum) / 3), samples: values.length };
}

/** Little's Law: W = L / λ, in office minutes. */
export function littlesLaw(openRequests: number, arrivals: number, officeMinutes: number) {
  if (arrivals < MIN_SAMPLES || officeMinutes <= 0) return null;
  const arrivalsPerOfficeMinute = arrivals / officeMinutes;
  return {
    openRequests,
    arrivalsPerOfficeHour: round(arrivalsPerOfficeMinute * 60),
    averageOfficeMinutes: round(openRequests / arrivalsPerOfficeMinute),
  };
}

// ---- Office calendar ---------------------------------------------------------
const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

/** Local calendar date, ISO weekday and minute-of-day of an instant in a time zone. */
function localParts(instant: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(instant).map(part => [part.type, part.value])) as Partial<Record<Intl.DateTimeFormatPartTypes, string>>;
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday ?? '') + 1;
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), weekday,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** The instant at a local date and minute-of-day in a time zone. */
function atLocal(year: number, month: number, day: number, minuteOfDay: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day, 0, minuteOfDay);
  const shown = localParts(new Date(guess), timeZone);
  const offset = (Date.UTC(shown.year, shown.month - 1, shown.day, 0, shown.minute) - guess) / 60_000;
  return new Date(guess - offset * 60_000);
}

/** Moves forward by a number of office minutes on the office calendar. */
export function addOfficeMinutes(from: Date, minutes: number, hours: OfficeHours): Date {
  const segments: Array<[number, number]> = ([
    [toMinutes(hours.open), toMinutes(hours.breakStart)],
    [toMinutes(hours.breakEnd), toMinutes(hours.close)],
  ] as Array<[number, number]>).filter(([start, end]) => end > start);
  let remaining = Math.max(0, minutes);
  let cursor = from;
  for (let day = 0; day < 400; day += 1) {
    const local = localParts(cursor, hours.timezone);
    if (hours.days.includes(local.weekday)) {
      for (const [startMinute, endMinute] of segments) {
        const start = new Date(Math.max(cursor.getTime(), atLocal(local.year, local.month, local.day, startMinute, hours.timezone).getTime()));
        const end = atLocal(local.year, local.month, local.day, endMinute, hours.timezone);
        if (start >= end) continue;
        const available = (end.getTime() - start.getTime()) / 60_000;
        if (remaining <= available) return new Date(start.getTime() + remaining * 60_000);
        remaining -= available;
      }
    }
    cursor = atLocal(local.year, local.month, local.day + 1, 0, hours.timezone);
  }
  return cursor;
}

function officeMinutesPerDay(hours: OfficeHours): number {
  return Math.max(0, toMinutes(hours.breakStart) - toMinutes(hours.open)) + Math.max(0, toMinutes(hours.close) - toMinutes(hours.breakEnd));
}

// ---- Results -----------------------------------------------------------------
export interface StudentEstimate {
  calculatedAt: string;
  windowDays: number;
  availability: 'available' | 'partial' | 'insufficient_history' | 'waiting_on_you' | 'in_review' | 'no_request';
  student: { status: string; referenceNo: number; position: number | null; ahead: number | null } | null;
  start: { expectedOfficeMinutes: number; projectedAt: string; recentRange: { low: number; high: number } | null } | null;
  completion: { expectedOfficeMinutes: number; projectedAt: string } | null;
  service: Triangular | null;
  littleLaw: ReturnType<typeof littlesLaw>;
  basis: { arrivals: number; starts: number; resolved: number; officeHours: number };
  officeHours: OfficeHours;
}

export function estimateForStudent(inputs: QueueInputs, now = new Date()): StudentEstimate {
  const service = triangular(inputs.serviceMinutes);
  const openRequests = inputs.counts.submitted + inputs.counts.underEvaluation;
  const little = littlesLaw(openRequests, inputs.arrivals, inputs.officeMinutesInWindow);
  const waits = inputs.waitToStartMinutes.filter(Number.isFinite).sort((a, b) => a - b);
  const base = {
    calculatedAt: inputs.calculatedAt,
    windowDays: inputs.windowDays,
    service,
    littleLaw: little,
    basis: { arrivals: inputs.arrivals, starts: inputs.starts, resolved: inputs.resolved, officeHours: round(inputs.officeMinutesInWindow / 60) },
    officeHours: inputs.officeHours,
  };
  const student = inputs.student;
  if (!student) return { ...base, availability: 'no_request', student: null, start: null, completion: null };

  const summary = {
    status: student.status, referenceNo: student.referenceNo, position: student.position,
    ahead: student.position === null ? null : Math.max(student.position - 1, 0),
  };
  if (student.status === 'action_required') return { ...base, availability: 'waiting_on_you', student: summary, start: null, completion: null };
  if (student.status === 'under_evaluation') {
    return {
      ...base, availability: 'in_review', student: summary, start: null,
      completion: service ? { expectedOfficeMinutes: service.expected, projectedAt: addOfficeMinutes(now, service.expected, inputs.officeHours).toISOString() } : null,
    };
  }

  const startRate = inputs.starts >= MIN_SAMPLES && inputs.officeMinutesInWindow > 0 ? inputs.starts / inputs.officeMinutesInWindow : null;
  const expectedStart = startRate && student.position ? round(student.position / startRate) : null;
  const start = expectedStart === null ? null : {
    expectedOfficeMinutes: expectedStart,
    projectedAt: addOfficeMinutes(now, expectedStart, inputs.officeHours).toISOString(),
    recentRange: waits.length >= MIN_SAMPLES ? { low: round(quantile(waits, 0.25)), high: round(quantile(waits, 0.75)) } : null,
  };
  const completion = start && service ? {
    expectedOfficeMinutes: round(start.expectedOfficeMinutes + service.expected),
    projectedAt: addOfficeMinutes(now, start.expectedOfficeMinutes + service.expected, inputs.officeHours).toISOString(),
  } : null;
  const availability = start && service ? 'available' : start || service ? 'partial' : 'insufficient_history';
  return { ...base, availability, student: summary, start, completion };
}

/**
 * The arguments for `record_queue_estimate`, when the student was shown a start estimate for a request
 * still waiting to be opened; otherwise null. The database keeps only the first one per request, so
 * estimate accuracy can later be compared with when staff actually opened it (gap G-08).
 */
export function startEstimateSnapshot(inputs: QueueInputs, estimate: StudentEstimate, studentId: string) {
  const student = inputs.student;
  if (!student || student.status !== 'submitted' || !student.position || !estimate.start) return null;
  return {
    p_ticket_id: student.ticketId,
    p_student_id: studentId,
    p_queue_position: student.position,
    p_expected_start_office_minutes: estimate.start.expectedOfficeMinutes,
    p_projected_start_at: estimate.start.projectedAt,
    p_window_days: inputs.windowDays,
    p_basis: { ...estimate.basis, calculatedAt: estimate.calculatedAt },
  };
}

export interface OfficeSummary {
  calculatedAt: string;
  windowDays: number;
  category: string | null;
  counts: QueueInputs['counts'];
  arrivals: number;
  arrivalsPerOfficeDay: number | null;
  starts: number;
  resolved: number;
  littleLaw: ReturnType<typeof littlesLaw>;
  service: Triangular | null;
  waitToStart: { median: number; p75: number; samples: number } | null;
  timeInSystem: { median: number; samples: number } | null;
  busiestTimes: QueueInputs['arrivalsByHour'];
  officeHours: OfficeHours;
}

export function officeSummary(inputs: QueueInputs): OfficeSummary {
  const waits = inputs.waitToStartMinutes.filter(Number.isFinite).sort((a, b) => a - b);
  const inSystem = inputs.timeInSystemMinutes.filter(Number.isFinite).sort((a, b) => a - b);
  const officeDays = officeMinutesPerDay(inputs.officeHours) ? inputs.officeMinutesInWindow / officeMinutesPerDay(inputs.officeHours) : 0;
  return {
    calculatedAt: inputs.calculatedAt,
    windowDays: inputs.windowDays,
    category: inputs.category,
    counts: inputs.counts,
    arrivals: inputs.arrivals,
    arrivalsPerOfficeDay: officeDays > 0 ? round(inputs.arrivals / officeDays) : null,
    starts: inputs.starts,
    resolved: inputs.resolved,
    littleLaw: littlesLaw(inputs.counts.submitted + inputs.counts.underEvaluation, inputs.arrivals, inputs.officeMinutesInWindow),
    service: triangular(inputs.serviceMinutes),
    waitToStart: waits.length >= MIN_SAMPLES ? { median: round(quantile(waits, 0.5)), p75: round(quantile(waits, 0.75)), samples: waits.length } : null,
    timeInSystem: inSystem.length >= MIN_SAMPLES ? { median: round(quantile(inSystem, 0.5)), samples: inSystem.length } : null,
    busiestTimes: inputs.arrivalsByHour.slice(0, 5),
    officeHours: inputs.officeHours,
  };
}
