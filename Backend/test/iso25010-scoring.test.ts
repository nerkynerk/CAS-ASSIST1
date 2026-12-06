import { describe, expect, it } from 'vitest';

import { interpret, parseResponses, score, summarize } from '../scripts/evaluation/iso25010-scoring.js';

describe('ISO/IEC 25010 survey scoring (paper section 3.12.4)', () => {
  it('uses the paper\'s interpretation bands at their bounds', () => {
    expect(interpret(5)).toBe('Strongly Agree / Exemplary Quality');
    expect(interpret(4.21)).toBe('Strongly Agree / Exemplary Quality');
    expect(interpret(4.2)).toBe('Agree / Highly Satisfactory Quality');
    expect(interpret(3.41)).toBe('Agree / Highly Satisfactory Quality');
    expect(interpret(3.4)).toBe('Neutral / Satisfactory Competency');
    expect(interpret(2.61)).toBe('Neutral / Satisfactory Competency');
    expect(interpret(2.6)).toBe('Disagree / Deficient Operation');
    expect(interpret(1.81)).toBe('Disagree / Deficient Operation');
    expect(interpret(1.8)).toBe('Strongly Disagree / System Failure');
  });

  it('computes the weighted mean and the standard deviation over N', () => {
    expect(summarize([5, 4, 4, 3])).toEqual({ n: 4, mean: 4, sd: 0.71, interpretation: 'Agree / Highly Satisfactory Quality' });
    expect(summarize([])).toBeNull();
  });

  it('scores each dimension per group and overall', () => {
    const report = score(parseResponses(
      'respondent,group,item,score\n'
      + 'S01,student,FS1,5\nS01,student,SE1,4\nS02,student,FS1,3\n'
      + 'F01,faculty,FS2,4\nA01,staff,SE2,2\n',
    ));
    expect(report.respondents).toEqual({ student: 2, faculty: 1, staff: 1 });
    expect(report.byDimension.FS.byGroup.student).toMatchObject({ n: 2, mean: 4, sd: 1 });
    expect(report.byDimension.FS.overall).toMatchObject({ n: 3, mean: 4 });
    expect(report.byDimension.SE.overall).toMatchObject({ n: 2, mean: 3, interpretation: 'Neutral / Satisfactory Competency' });
    expect(report.byDimension.US.overall).toBeNull();
    expect(report.overall).toMatchObject({ n: 5, mean: 3.6 });
  });

  it('refuses names, unknown items, out-of-range scores and repeated answers', () => {
    const fails = (rows: string, message: RegExp) =>
      expect(() => parseResponses(`respondent,group,item,score\n${rows}\n`)).toThrow(message);
    fails('juan@neu.edu.ph,student,FS1,5', /anonymous respondent code/);
    fails('S01,dean,FS1,5', /student, faculty or staff/);
    fails('S01,student,XX1,5', /not an instrument item/);
    fails('S01,student,FS1,6', /1 to 5/);
    fails('S01,student,FS1,4\nS01,student,FS1,5', /answered FS1 twice/);
  });
});
