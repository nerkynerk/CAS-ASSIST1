import type { AppRole } from '../types.js';
import type { Bm25Index } from './bm25.js';
import type { Retrieval } from './types.js';

/**
 * Confidence rules for answering. "answer" applies when the passage is shown
 * as-is (extractive answers); "read" is the lower bar for handing passages to
 * the generator, which then decides itself whether they answer the question.
 * Calibrated on the dev half of knowledge/evaluation/questions.json and
 * checked on the held-out half (npm run evaluate:rag).
 */
export interface RetrievalThresholds {
  answerCoverage: number;
  readCoverage: number;
  maxUnknownShare: number;
  minScore: number;
}

/**
 * Calibrated on the dev half (odd ids) of the synthetic evaluation set on
 * 2026-11-27; on the held-out half: right document first 100%, answered from
 * the right document 92.6%, wrong-document answers 0%, out-of-scope answers 0%.
 * Recalibrate when real student questions replace the synthetic set.
 */
export const DEFAULT_THRESHOLDS: RetrievalThresholds = {
  answerCoverage: 0.5,
  readCoverage: 0.4,
  maxUnknownShare: 0.34,
  minScore: 1,
};

/** Keyword (BM25F) retrieval with confidence rules; no external services. */
export class Retriever {
  constructor(
    private readonly index: Bm25Index,
    private readonly thresholds: RetrievalThresholds = DEFAULT_THRESHOLDS,
  ) {}

  async retrieve(question: string, role: AppRole, limit = 4): Promise<Retrieval> {
    const lexical = this.index.search(question, role, Math.max(limit * 2, 8));
    const passages = lexical.hits.map(hit => ({ chunk: hit.chunk, document: hit.document, score: hit.score, coverage: hit.coverage }));
    const top = lexical.hits[0];
    const t = this.thresholds;
    if (!top) return { passages: [], answerable: false, worthReading: false, unknownShare: lexical.unknownShare };

    // Confidence needs an anchored hit: the question matched the title, heading or keywords.
    const answerable = top.anchored && top.coverage >= t.answerCoverage
      && top.score >= t.minScore && lexical.unknownShare <= t.maxUnknownShare;
    const worthReading = top.coverage >= t.readCoverage && lexical.unknownShare <= Math.min(1, t.maxUnknownShare + 0.15);

    return { passages: passages.slice(0, limit), answerable, worthReading, unknownShare: lexical.unknownShare };
  }
}
