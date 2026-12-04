import createClassifier from 'wink-naive-bayes-text-classifier';

import { trainingInquiries, type InquiryCategory } from './inquiry-training.js';

const stopWords = new Set((
  'a an and are as at be can could do does for from has how i in is it me my of on or our the to we what which with ' +
  'ako akin aking ang ano ba bang daw dito inyong kapag kay ko kong lang mga mo na namin naming natin ng ' +
  'nila nung nyo o para po pong sa saan siya yung'
).split(' '));

function tokens(text: string) {
  const words = text.normalize('NFKC').toLowerCase().match(/\p{L}+/gu) ?? [];
  return [...new Set(words.filter(word => word.length > 1 && !stopWords.has(word)))];
}

const model = createClassifier();
const vocabulary = new Set<string>();
for (const [label, examples] of Object.entries(trainingInquiries)) {
  for (const text of examples) {
    const words = tokens(text);
    words.forEach(word => vocabulary.add(word));
    model.learn(words, label);
  }
}
model.consolidate();

const explanations = {
  academic_advising: 'Your question appears to concern academic progress or course planning.',
  schedule_concern: 'Your question appears to concern class times or a timetable conflict.',
  classroom_updates: 'Your question appears to concern where a class meets.',
  document_inquiry: 'Your question appears to concern a form, certificate, or academic record.',
  department_information: 'Your question appears to concern office information, announcements, or events.',
  human_review: 'The prototype could not identify a single supported topic. You can request human review or choose a category yourself.',
} satisfies Record<InquiryCategory, string>;

export interface InquiryPrediction {
  category: InquiryCategory;
  signal: 'tentative' | 'uncertain';
  explanation: string;
}

function prediction(category: InquiryCategory): InquiryPrediction {
  return {
    category,
    signal: category === 'human_review' ? 'uncertain' : 'tentative',
    explanation: explanations[category],
  };
}

export function classifyInquiry(text: string): InquiryPrediction {
  const words = tokens(text);
  const known = words.filter(word => vocabulary.has(word));
  // Provisional evidence and separation thresholds. Odds are model scores, not calibrated probabilities.
  if (known.length === 0 || known.length / words.length < 0.3) return prediction('human_review');
  const [first, second] = model.computeOdds(known);
  if (!first || !second || first[1] - second[1] < 1.5) return prediction('human_review');
  const [label] = first;
  if (!Object.hasOwn(explanations, label)) return prediction('human_review');
  return prediction(label as InquiryCategory);
}
