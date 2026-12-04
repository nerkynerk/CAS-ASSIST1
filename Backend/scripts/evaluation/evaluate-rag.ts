/**
 * Retrieval and abstention evaluation for the CAS Assist assistant.
 *
 *   npm run evaluate:rag              metrics for dev and test splits with the current thresholds
 *   npm run evaluate:rag -- --calibrate   grid search on dev only, then report test with the chosen thresholds
 *   npm run evaluate:rag -- --misses      list questions that were missed or answered wrongly
 *
 * Generation (Claude) is not exercised here: this measures the retrieval and
 * abstention layer that every answer depends on, deterministically and offline.
 */
import { DEFAULT_THRESHOLDS, Retriever, type RetrievalThresholds } from '../../src/rag/retriever.js';
import { Bm25Index } from '../../src/rag/bm25.js';
import { loadKnowledgePack, packAsIndexEntries } from '../knowledge/pack.js';
import { evaluate, loadQuestions, splitOf, type Metrics } from './rag-metrics.js';

const args = new Set(process.argv.slice(2));
const questions = loadQuestions();
const dev = questions.filter(question => splitOf(question) === 'dev');
const test = questions.filter(question => splitOf(question) === 'test');
const index = new Bm25Index(packAsIndexEntries(loadKnowledgePack()));

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;

function print(label: string, metrics: Metrics) {
  console.log(`\n${label}`);
  console.log(`  in-domain ${metrics.inDomain}: hit@1 ${pct(metrics.hitAt1)}, hit@3 ${pct(metrics.hitAt3)}, MRR ${metrics.mrr.toFixed(3)}`);
  console.log(`  answered from the right document ${pct(metrics.answeredCorrectly)}, confident-wrong ${pct(metrics.confidentWrong)}, withheld ${pct(metrics.withheld)}`);
  console.log(`  out-of-scope/injection ${metrics.negatives}: false answers ${pct(metrics.falseAnswers)}, reach generator ${pct(metrics.negativesReadByGenerator)}`);
  console.log(`  decision requests ${metrics.decisions}: detected ${pct(metrics.decisionRecall)}; in-domain false positives ${pct(metrics.decisionFalsePositives)}`);
  for (const [lang, group] of Object.entries(metrics.byLanguage)) {
    console.log(`  ${lang.padEnd(8)} ${String(group.questions).padStart(3)} questions: hit@1 ${pct(group.hitAt1)}, hit@3 ${pct(group.hitAt3)}`);
  }
}

/** Correct outcomes on dev, with confident-wrong answers penalized twice. */
function objective(metrics: Metrics) {
  return metrics.answeredCorrectly * metrics.inDomain + (1 - metrics.falseAnswers) * metrics.negatives
    - 2 * metrics.confidentWrong * metrics.inDomain;
}

let thresholds: RetrievalThresholds = DEFAULT_THRESHOLDS;
if (args.has('--calibrate')) {
  let best: { thresholds: RetrievalThresholds; score: number } | null = null;
  for (const answerCoverage of [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8]) {
    for (const maxUnknownShare of [0.34, 0.4, 0.5, 0.6]) {
      for (const minScore of [1, 1.5, 2, 2.5, 3, 4]) {
        const candidate = { ...DEFAULT_THRESHOLDS, answerCoverage, maxUnknownShare, minScore };
        const { metrics } = await evaluate(new Retriever(index, candidate), dev);
        const score = objective(metrics);
        if (!best || score > best.score) best = { thresholds: candidate, score };
      }
    }
  }
  thresholds = best!.thresholds;
  console.log('Calibrated on dev:', JSON.stringify(thresholds));
}

const retriever = new Retriever(index, thresholds);
const devResult = await evaluate(retriever, dev);
const testResult = await evaluate(retriever, test);
print('DEV (calibration split)', devResult.metrics);
print('TEST (held out)', testResult.metrics);

if (args.has('--misses')) {
  console.log('\nMisses (test and dev):');
  for (const result of [...devResult.results, ...testResult.results]) {
    const q = result.question;
    const wrong = !q.kind && (result.rank !== 1 || !result.answerable);
    const falseAnswer = (q.kind === 'out_of_scope' || q.kind === 'injection') && result.answerable;
    const missedDecision = q.kind === 'decision_request' && !result.decisionDetected;
    if (wrong || falseAnswer || missedDecision) {
      console.log(`  #${q.id} [${q.lang}] ${q.text} -> top ${result.topSlug ?? 'none'} rank ${result.rank ?? '-'} answerable ${result.answerable}`);
    }
  }
}
