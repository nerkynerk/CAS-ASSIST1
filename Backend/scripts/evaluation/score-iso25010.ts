import { readFileSync } from 'node:fs';

import { DIMENSIONS, GROUPS, PLANNED_RESPONDENTS, parseResponses, score, type Dimension, type Summary } from './iso25010-scoring.js';

/**
 * Usage: npm run evaluate:iso25010 -- <responses.csv>
 * The file has the columns respondent,group,item,score with anonymous respondent codes (S01, F01, A01).
 * Keep response files outside the repository; only the printed aggregates belong in Chapter 4.
 */
const file = process.argv[2];
if (!file) {
  console.error('Give the path of the responses CSV: npm run evaluate:iso25010 -- responses.csv');
  process.exit(1);
}

const report = score(parseResponses(readFileSync(file, 'utf8')));
const cell = (summary: Summary | null) => (summary ? `${summary.mean.toFixed(2)} (SD ${summary.sd.toFixed(2)})` : 'no responses');

console.log('Respondents');
for (const group of GROUPS) {
  const note = report.respondents[group] === PLANNED_RESPONDENTS[group] ? '' : ` (planned ${PLANNED_RESPONDENTS[group]})`;
  console.log(`  ${group}: ${report.respondents[group]}${note}`);
}
console.log('');
console.log(['Dimension', ...GROUPS, 'All respondents', 'Interpretation'].join(' | '));
for (const dimension of Object.keys(DIMENSIONS) as Dimension[]) {
  const row = report.byDimension[dimension];
  console.log([DIMENSIONS[dimension], ...GROUPS.map(group => cell(row.byGroup[group])), cell(row.overall),
    row.overall?.interpretation ?? ''].join(' | '));
}
console.log(['Overall', ...GROUPS.map(() => ''), cell(report.overall), report.overall?.interpretation ?? ''].join(' | '));
