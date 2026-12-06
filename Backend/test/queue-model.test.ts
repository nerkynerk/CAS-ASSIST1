import { describe, expect, it } from 'vitest';

import {
  addOfficeMinutes, estimateForStudent, littlesLaw, officeSummary, quantile, startEstimateSnapshot, triangular, type QueueInputs,
} from '../src/services/queue-model.js';

const hours = { timezone: 'Asia/Manila', days: [1, 2, 3, 4, 5], open: '08:00', close: '17:00', breakStart: '12:00', breakEnd: '13:00' };

function inputs(overrides: Partial<QueueInputs> = {}): QueueInputs {
  return {
    calculatedAt: '2026-11-23T01:00:00Z',
    windowDays: 30,
    officeHours: hours,
    officeMinutesInWindow: 9600,
    category: null,
    counts: { submitted: 4, underEvaluation: 2, actionRequired: 1 },
    arrivals: 40,
    starts: 32,
    resolved: 30,
    serviceMinutes: [15, 20, 22, 25, 30, 45, 60],
    waitToStartMinutes: [30, 60, 90, 120, 240],
    timeInSystemMinutes: [100, 200, 250, 300, 600],
    arrivalsByHour: [{ weekday: 1, hour: 9, count: 9 }, { weekday: 2, hour: 10, count: 5 }],
    student: { ticketId: 't', status: 'submitted', referenceNo: 7, position: 3, submittedAt: '2026-11-22T00:00:00Z' },
    ...overrides,
  };
}

describe('triangular service time', () => {
  it('needs at least five observations', () => {
    expect(triangular([10, 20, 30, 40])).toBeNull();
  });

  it.each([
    [[0.1, 0.1, 0.2, 0.15, 0.12]],
    [[10.4, 10.45, 20, 33.3, 47.9]],
    [[47.2, 190.5, 1440.8, 2875.1, 4320.6]],
  ])('keeps the most likely value within [a, b] (Gate A regression) for %j', samples => {
    const result = triangular(samples)!;
    expect(result.minimum).toBeLessThanOrEqual(result.mode);
    expect(result.mode).toBeLessThanOrEqual(result.maximum);
    expect(result.minimum).toBeLessThanOrEqual(result.expected);
    expect(result.expected).toBeLessThanOrEqual(result.maximum);
  });

  it('finds the common duration instead of the minimum', () => {
    const result = triangular([5, 28, 29, 30, 31, 30, 29, 90])!;
    expect(result.mode).toBeGreaterThan(20);
    expect(result.mode).toBeLessThan(40);
    expect(result.expected).toBeCloseTo((result.minimum + result.mode + result.maximum) / 3, 1);
  });

  it('handles identical durations', () => {
    expect(triangular([12, 12, 12, 12, 12])).toMatchObject({ minimum: 12, mode: 12, maximum: 12, expected: 12 });
  });
});

describe("Little's Law", () => {
  it('computes W = L / lambda in office minutes', () => {
    // 6 open requests, 40 arrivals over 9600 office minutes: W = 6 / (40 / 9600) = 1440.
    expect(littlesLaw(6, 40, 9600)).toEqual({ openRequests: 6, arrivalsPerOfficeHour: 0.3, averageOfficeMinutes: 1440 });
  });

  it('declines with too few arrivals', () => {
    expect(littlesLaw(6, 4, 9600)).toBeNull();
  });
});

describe('office calendar', () => {
  it('skips the noon break', () => {
    // Monday 11:30 Manila + 60 office minutes = 13:30.
    expect(addOfficeMinutes(new Date('2026-11-23T03:30:00Z'), 60, hours).toISOString()).toBe('2026-11-23T05:30:00.000Z');
  });

  it('skips evenings and weekends', () => {
    // Friday 16:00 Manila + 120 office minutes = Monday 09:00.
    expect(addOfficeMinutes(new Date('2026-11-27T08:00:00Z'), 120, hours).toISOString()).toBe('2026-11-30T01:00:00.000Z');
  });

  it('starts counting at opening time when asked after hours', () => {
    // Monday 20:00 Manila + 30 office minutes = Tuesday 08:30.
    expect(addOfficeMinutes(new Date('2026-11-23T12:00:00Z'), 30, hours).toISOString()).toBe('2026-11-24T00:30:00.000Z');
  });

  it('interpolates quantiles', () => {
    expect(quantile([10, 20, 30, 40], 0.5)).toBe(25);
  });
});

describe('student estimate', () => {
  const now = new Date('2026-11-23T01:00:00Z'); // Monday 09:00 Manila

  it('estimates from place in line and the observed rate of opening requests', () => {
    const estimate = estimateForStudent(inputs(), now);
    expect(estimate.availability).toBe('available');
    expect(estimate.student).toMatchObject({ position: 3, ahead: 2 });
    // 32 starts over 9600 office minutes = one per 300 minutes; third in line = 900 minutes.
    expect(estimate.start?.expectedOfficeMinutes).toBe(900);
    expect(estimate.start?.recentRange).toEqual({ low: 60, high: 120 });
    expect(estimate.completion?.expectedOfficeMinutes).toBeGreaterThan(900);
    expect(new Date(estimate.start!.projectedAt).getTime()).toBeGreaterThan(now.getTime());
  });

  it('reports insufficient history instead of guessing', () => {
    const estimate = estimateForStudent(inputs({ starts: 2, serviceMinutes: [10] }), now);
    expect(estimate.availability).toBe('insufficient_history');
    expect(estimate.start).toBeNull();
    expect(estimate.service).toBeNull();
  });

  it('does not estimate while waiting on the student', () => {
    const estimate = estimateForStudent(inputs({ student: { ticketId: 't', status: 'action_required', referenceNo: 7, position: null, submittedAt: 'x' } }), now);
    expect(estimate.availability).toBe('waiting_on_you');
  });

  it('shows typical review time once a request is open', () => {
    const estimate = estimateForStudent(inputs({ student: { ticketId: 't', status: 'under_evaluation', referenceNo: 7, position: null, submittedAt: 'x' } }), now);
    expect(estimate.availability).toBe('in_review');
    expect(estimate.completion?.expectedOfficeMinutes).toBe(estimate.service?.expected);
  });

  it('summarizes office-wide analytics with the busiest times', () => {
    const summary = officeSummary(inputs());
    expect(summary.arrivalsPerOfficeDay).toBe(2);
    expect(summary.busiestTimes[0]).toEqual({ weekday: 1, hour: 9, count: 9 });
    expect(summary.waitToStart).toMatchObject({ median: 90, samples: 5 });
  });
});

describe('start estimate snapshot (G-08)', () => {
  const now = new Date('2026-11-23T01:00:00Z');

  it('keeps the estimate a waiting student is shown, with its basis', () => {
    const data = inputs();
    const estimate = estimateForStudent(data, now);
    const snapshot = startEstimateSnapshot(data, estimate, 'student-1');
    expect(snapshot).toEqual({
      p_ticket_id: 't',
      p_student_id: 'student-1',
      p_queue_position: 3,
      p_expected_start_office_minutes: estimate.start!.expectedOfficeMinutes,
      p_projected_start_at: estimate.start!.projectedAt,
      p_window_days: 30,
      p_basis: { ...estimate.basis, calculatedAt: '2026-11-23T01:00:00Z' },
    });
  });

  it('keeps nothing once the request is opened, while waiting on the student, or without a start estimate', () => {
    for (const status of ['under_evaluation', 'action_required'] as const) {
      const data = inputs({ student: { ticketId: 't', status, referenceNo: 7, position: null, submittedAt: '2026-11-22T00:00:00Z' } });
      expect(startEstimateSnapshot(data, estimateForStudent(data, now), 'student-1')).toBeNull();
    }
    const noHistory = inputs({ starts: 0 });
    expect(estimateForStudent(noHistory, now).start).toBeNull();
    expect(startEstimateSnapshot(noHistory, estimateForStudent(noHistory, now), 'student-1')).toBeNull();
    const noRequest = inputs({ student: null });
    expect(startEstimateSnapshot(noRequest, estimateForStudent(noRequest, now), 'student-1')).toBeNull();
  });
});
