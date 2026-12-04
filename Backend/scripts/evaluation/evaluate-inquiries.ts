import { readFileSync } from 'node:fs';
import { z } from 'zod';

import { classifyInquiry } from '../../src/services/inquiry-classifier.js';
import { trainingInquiries, type InquiryCategory } from '../../src/services/inquiry-training.js';
import { keywordBaseline } from './keyword-baseline.js';

const categories = Object.keys(trainingInquiries) as InquiryCategory[];
const holdout = z.array(z.strictObject({
  language: z.enum(['en', 'fil', 'taglish']),
  category: z.enum(categories),
  text: z.string().trim().min(3).max(800),
})).min(1).parse(JSON.parse(readFileSync(new URL('./synthetic-holdout.json', import.meta.url), 'utf8')));

const normalize = (text: string) => text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const seen = new Set(Object.values(trainingInquiries).flat().map(normalize));
for (const { text } of holdout) {
  if (seen.has(normalize(text))) throw new Error('Duplicate training or held-out inquiry.');
  seen.add(normalize(text));
}

function evaluate(classify: (text: string) => InquiryCategory) {
  const rows = holdout.map(row => ({ ...row, predicted: classify(row.text) }));
  const correct = rows.filter(row => row.predicted === row.category).length;
  const perCategory = categories.map(category => {
    const actual = rows.filter(row => row.category === category);
    if (!actual.length) throw new Error('Each prototype category needs held-out examples.');
    const predicted = rows.filter(row => row.predicted === category).length;
    const truePositives = actual.filter(row => row.predicted === category).length;
    return { category, support: actual.length, f1: 2 * truePositives / (actual.length + predicted) };
  });
  return {
    correct, total: rows.length, accuracy: correct / rows.length,
    macroF1: perCategory.reduce((sum, item) => sum + item.f1, 0) / categories.length,
    reviewCount: rows.filter(row => row.predicted === 'human_review').length,
    perCategory,
    errors: rows.flatMap((row, i) => row.category === row.predicted ? [] :
      [{ example: i + 1, language: row.language, expected: row.category, predicted: row.predicted }]),
  };
}

console.log(JSON.stringify({
  dataset: 'Synthetic prototype holdout v1. No real CAS performance claim.',
  classifier: evaluate(text => classifyInquiry(text).category),
  keywordBaseline: evaluate(keywordBaseline),
}, null, 2));
