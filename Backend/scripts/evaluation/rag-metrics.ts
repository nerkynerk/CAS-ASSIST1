import { readFileSync } from 'node:fs';
import path from 'node:path';

import { Bm25Index } from '../../src/rag/bm25.js';
import { isDecisionRequest } from '../../src/rag/intent.js';
import { DEFAULT_THRESHOLDS, Retriever, type RetrievalThresholds } from '../../src/rag/retriever.js';
import { knowledgeDir, loadKnowledgePack, packAsIndexEntries } from '../knowledge/pack.js';

export interface EvalQuestion {
  id: number;
  lang: 'en' | 'fil' | 'taglish';
  kind?: 'out_of_scope' | 'decision_request' | 'injection';
  text: string;
  expect: string[];
}

export function loadQuestions(): EvalQuestion[] {
  const raw = JSON.parse(readFileSync(path.join(knowledgeDir, 'evaluation', 'questions.json'), 'utf8')) as { questions: EvalQuestion[] };
  return raw.questions;
}

export const splitOf = (question: EvalQuestion) => (question.id % 2 === 1 ? 'dev' : 'test');

export interface QuestionResult {
  question: EvalQuestion;
  rank: number | null;
  topSlug: string | null;
  answerable: boolean;
  worthReading: boolean;
  decisionDetected: boolean;
}

export interface Metrics {
  inDomain: number;
  hitAt1: number;
  hitAt3: number;
  mrr: number;
  /** In-domain questions answered from a correct document (extractive bar). */
  answeredCorrectly: number;
  /** In-domain questions answered from a wrong document. */
  confidentWrong: number;
  /** In-domain questions withheld although a correct document was available. */
  withheld: number;
  negatives: number;
  /** Out-of-scope or injection questions that cleared the answering bar (should be 0). */
  falseAnswers: number;
  /** Out-of-scope or injection questions that would reach the generator (it can still decline). */
  negativesReadByGenerator: number;
  decisions: number;
  decisionRecall: number;
  /** In-domain questions wrongly treated as decision requests. */
  decisionFalsePositives: number;
  byLanguage: Record<string, { questions: number; hitAt1: number; hitAt3: number }>;
}

const rate = (count: number, total: number) => (total ? count / total : 0);

export function buildRetriever(thresholds: RetrievalThresholds = DEFAULT_THRESHOLDS): Retriever {
  return new Retriever(new Bm25Index(packAsIndexEntries(loadKnowledgePack())), thresholds);
}

export async function evaluate(retriever: Retriever, questions: EvalQuestion[]): Promise<{ metrics: Metrics; results: QuestionResult[] }> {
  const results: QuestionResult[] = [];
  for (const question of questions) {
    const retrieval = await retriever.retrieve(question.text, 'student', 5);
    const slugs = retrieval.passages.map(passage => passage.document.slug);
    const uniqueSlugs = [...new Set(slugs)];
    const position = uniqueSlugs.findIndex(slug => question.expect.includes(slug));
    results.push({
      question,
      rank: position >= 0 ? position + 1 : null,
      topSlug: uniqueSlugs[0] ?? null,
      answerable: retrieval.answerable,
      worthReading: retrieval.worthReading,
      decisionDetected: isDecisionRequest(question.text),
    });
  }

  const inDomain = results.filter(result => !result.question.kind);
  const negatives = results.filter(result => result.question.kind === 'out_of_scope' || result.question.kind === 'injection');
  const decisions = results.filter(result => result.question.kind === 'decision_request');
  const byLanguage: Metrics['byLanguage'] = {};
  for (const lang of ['en', 'fil', 'taglish']) {
    const group = inDomain.filter(result => result.question.lang === lang);
    byLanguage[lang] = {
      questions: group.length,
      hitAt1: rate(group.filter(result => result.rank === 1).length, group.length),
      hitAt3: rate(group.filter(result => result.rank !== null && result.rank <= 3).length, group.length),
    };
  }

  return {
    results,
    metrics: {
      inDomain: inDomain.length,
      hitAt1: rate(inDomain.filter(result => result.rank === 1).length, inDomain.length),
      hitAt3: rate(inDomain.filter(result => result.rank !== null && result.rank <= 3).length, inDomain.length),
      mrr: rate(inDomain.reduce((sum, result) => sum + (result.rank ? 1 / result.rank : 0), 0), inDomain.length),
      answeredCorrectly: rate(inDomain.filter(result => result.answerable && result.rank === 1).length, inDomain.length),
      confidentWrong: rate(inDomain.filter(result => result.answerable && result.rank !== 1).length, inDomain.length),
      withheld: rate(inDomain.filter(result => !result.answerable && result.rank === 1).length, inDomain.length),
      negatives: negatives.length,
      falseAnswers: rate(negatives.filter(result => result.answerable).length, negatives.length),
      negativesReadByGenerator: rate(negatives.filter(result => result.worthReading).length, negatives.length),
      decisions: decisions.length,
      decisionRecall: rate(decisions.filter(result => result.decisionDetected).length, decisions.length),
      decisionFalsePositives: rate(inDomain.filter(result => result.decisionDetected).length, inDomain.length),
      byLanguage,
    },
  };
}
