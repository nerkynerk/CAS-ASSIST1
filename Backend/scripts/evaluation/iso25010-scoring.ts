/**
 * ISO/IEC 25010 survey scoring (research objective 6; paper section 3.12.4, pp. 94-96).
 *
 * Each response is one respondent's 1-5 Likert score for one survey item. Items belong to one of
 * the five dimensions the paper evaluates. Results are the Weighted Mean (sum of entries / N,
 * Formula 3.3) and the Standard Deviation (Formula 3.4, divided by N as the paper defines it),
 * per dimension, per respondent group and overall, with the paper's interpretation bands.
 */

export const DIMENSIONS = {
  FS: 'Functional Suitability',
  US: 'Usability',
  RE: 'Reliability',
  PE: 'Performance Efficiency',
  SE: 'Security',
} as const;
export type Dimension = keyof typeof DIMENSIONS;

export const GROUPS = ['student', 'faculty', 'staff'] as const;
export type Group = (typeof GROUPS)[number];

/** Paper section 3.12.2: 20 students, 5 faculty members, 2 office staff and administrators. */
export const PLANNED_RESPONDENTS: Record<Group, number> = { student: 20, faculty: 5, staff: 2 };

export interface Response {
  respondent: string;
  group: Group;
  item: string;
  score: number;
}

export interface Summary {
  n: number;
  mean: number;
  sd: number;
  interpretation: string;
}

/** Paper section 3.12.4 table: quantitative bounds and their qualitative meaning. */
export function interpret(mean: number): string {
  if (mean >= 4.21) return 'Strongly Agree / Exemplary Quality';
  if (mean >= 3.41) return 'Agree / Highly Satisfactory Quality';
  if (mean >= 2.61) return 'Neutral / Satisfactory Competency';
  if (mean >= 1.81) return 'Disagree / Deficient Operation';
  return 'Strongly Disagree / System Failure';
}

const round = (value: number) => Math.round(value * 100) / 100;

export function summarize(scores: readonly number[]): Summary | null {
  if (!scores.length) return null;
  const n = scores.length;
  const mean = scores.reduce((sum, score) => sum + score, 0) / n;
  const sd = Math.sqrt(scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / n);
  // Interpret the reported (two-decimal) mean, so the table and its label always agree.
  return { n, mean: round(mean), sd: round(sd), interpretation: interpret(round(mean)) };
}

export function dimensionOf(item: string): Dimension {
  const prefix = item.slice(0, 2).toUpperCase();
  if (!(prefix in DIMENSIONS) || !/^[A-Z]{2}\d{1,2}$/i.test(item)) {
    throw new Error(`Item "${item}" is not an instrument item such as FS1 or SE3.`);
  }
  return prefix as Dimension;
}

export function parseResponses(csv: string): Response[] {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const header = (lines.shift() ?? '').toLowerCase().split(',').map(value => value.trim());
  const column = (name: string) => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`The responses file needs a "${name}" column.`);
    return index;
  };
  const [respondentAt, groupAt, itemAt, scoreAt] = ['respondent', 'group', 'item', 'score'].map(column);
  const seen = new Set<string>();
  return lines.map((line, index) => {
    const fields = line.split(',').map(value => value.trim());
    const where = `Line ${index + 2}`;
    const group = fields[groupAt]?.toLowerCase() as Group;
    if (!GROUPS.includes(group)) throw new Error(`${where}: group must be student, faculty or staff.`);
    const respondent = fields[respondentAt] ?? '';
    if (!/^[A-Za-z0-9-]{1,20}$/.test(respondent)) {
      throw new Error(`${where}: use an anonymous respondent code such as S01, never a name or email.`);
    }
    const item = (fields[itemAt] ?? '').toUpperCase();
    dimensionOf(item);
    const score = Number(fields[scoreAt]);
    if (!Number.isInteger(score) || score < 1 || score > 5) throw new Error(`${where}: score must be a whole number from 1 to 5.`);
    const key = `${respondent}|${item}`;
    if (seen.has(key)) throw new Error(`${where}: respondent ${respondent} answered ${item} twice.`);
    seen.add(key);
    return { respondent, group, item, score };
  });
}

export interface Report {
  respondents: Record<Group, number>;
  byDimension: Record<Dimension, { overall: Summary | null; byGroup: Record<Group, Summary | null> }>;
  overall: Summary | null;
}

export function score(responses: readonly Response[]): Report {
  const respondents = Object.fromEntries(GROUPS.map(group => [group,
    new Set(responses.filter(response => response.group === group).map(response => response.respondent)).size])) as Record<Group, number>;
  const byDimension = Object.fromEntries((Object.keys(DIMENSIONS) as Dimension[]).map(dimension => {
    const inDimension = responses.filter(response => dimensionOf(response.item) === dimension);
    return [dimension, {
      overall: summarize(inDimension.map(response => response.score)),
      byGroup: Object.fromEntries(GROUPS.map(group =>
        [group, summarize(inDimension.filter(response => response.group === group).map(response => response.score))])) as Record<Group, Summary | null>,
    }];
  })) as Report['byDimension'];
  return { respondents, byDimension, overall: summarize(responses.map(response => response.score)) };
}
