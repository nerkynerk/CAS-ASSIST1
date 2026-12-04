import type { AppRole } from '../types.js';
import { documentTerms, queryConcepts, words, type QueryConcept } from './text.js';
import type { KnowledgeChunk, KnowledgeDocument } from './types.js';

/**
 * BM25F over knowledge chunks. Each chunk is indexed in four fields: the
 * document title, the section heading, the document keywords (which carry the
 * Filipino and Taglish search terms) and the section text.
 *
 * Two precision rules complement the score:
 * - a hit is "anchored" when the question matches its title, heading or
 *   keywords, not only words that happen to occur in the body text;
 * - a question that contains one of a document's multi-word keyword phrases
 *   word for word (for example "paano mag-enroll") earns a phrase bonus.
 */
type Field = 'title' | 'heading' | 'keywords' | 'content';
const FIELDS: Field[] = ['title', 'heading', 'keywords', 'content'];
const ANCHOR_FIELDS: Field[] = ['title', 'heading', 'keywords'];
const FIELD_WEIGHT: Record<Field, number> = { title: 3, heading: 2, keywords: 2.5, content: 1 };
const FIELD_B: Record<Field, number> = { title: 0.3, heading: 0.3, keywords: 0.2, content: 0.75 };
const K1 = 1.2;
/** An expansion (for example a Filipino word mapped to English) scores a little lower than the word itself. */
const EXPANSION_WEIGHT = 0.8;
const PHRASE_BONUS = 2;

interface IndexedChunk {
  chunk: KnowledgeChunk;
  document: KnowledgeDocument;
  frequencies: Record<Field, Map<string, number>>;
  lengths: Record<Field, number>;
  /** The document's multi-word keyword phrases, as space-joined raw words. */
  keywordPhrases: string[];
}

export interface Bm25Hit {
  chunk: KnowledgeChunk;
  document: KnowledgeDocument;
  score: number;
  coverage: number;
  anchored: boolean;
}

export interface Bm25Result {
  hits: Bm25Hit[];
  unknownShare: number;
  conceptCount: number;
}

export class Bm25Index {
  private readonly items: IndexedChunk[];
  private readonly documentFrequency = new Map<string, number>();
  private readonly averageLength: Record<Field, number>;
  private readonly maxIdf: number;

  constructor(entries: Array<{ chunk: KnowledgeChunk; document: KnowledgeDocument }>) {
    this.items = entries.map(({ chunk, document }) => {
      const texts: Record<Field, string> = {
        title: document.title,
        heading: chunk.heading ?? '',
        keywords: document.keywords.join(' '),
        content: chunk.content,
      };
      const frequencies = {} as Record<Field, Map<string, number>>;
      const lengths = {} as Record<Field, number>;
      const seen = new Set<string>();
      for (const field of FIELDS) {
        const terms = documentTerms(texts[field]);
        const counts = new Map<string, number>();
        for (const term of terms) {
          counts.set(term, (counts.get(term) ?? 0) + 1);
          seen.add(term);
        }
        frequencies[field] = counts;
        lengths[field] = terms.length;
      }
      for (const term of seen) this.documentFrequency.set(term, (this.documentFrequency.get(term) ?? 0) + 1);
      const keywordPhrases = document.keywords
        .map(keyword => words(keyword).join(' '))
        .filter(phrase => phrase.includes(' '));
      return { chunk, document, frequencies, lengths, keywordPhrases };
    });
    this.maxIdf = Math.log(1 + (this.items.length - 1 + 0.5) / (1 + 0.5));
    this.averageLength = Object.fromEntries(FIELDS.map(field => [
      field,
      Math.max(1, this.items.reduce((sum, item) => sum + item.lengths[field], 0) / Math.max(this.items.length, 1)),
    ])) as Record<Field, number>;
  }

  get size(): number {
    return this.items.length;
  }

  /** Robertson-Sparck Jones IDF, always positive. */
  idf(term: string): number {
    const frequency = this.documentFrequency.get(term) ?? 0;
    if (frequency === 0) return 0;
    return Math.log(1 + (this.items.length - frequency + 0.5) / (frequency + 0.5));
  }

  search(question: string, role: AppRole, limit = 6): Bm25Result {
    const concepts = queryConcepts(question);
    const known = concepts.filter(concept => this.conceptWeight(concept) > 0);
    const unknownCount = concepts.length - known.length;
    const unknownShare = concepts.length ? unknownCount / concepts.length : 1;
    // A word the knowledge base has never seen is as specific as its rarest term,
    // so it weighs that much in the coverage denominator.
    const totalWeight = known.reduce((sum, concept) => sum + this.conceptWeight(concept), 0)
      + unknownCount * this.maxIdf;
    if (!known.length) return { hits: [], unknownShare, conceptCount: concepts.length };
    const paddedQuestion = ` ${words(question).join(' ')} `;

    const hits: Bm25Hit[] = [];
    for (const item of this.items) {
      if (!item.document.audienceRoles.includes(role)) continue;
      let score = 0;
      let matchedWeight = 0;
      let anchored = false;
      for (const concept of known) {
        let best = 0;
        for (const variant of concept.variants) {
          const tf = this.weightedFrequency(item, variant, FIELDS);
          if (tf === 0) continue;
          const contribution = this.idf(variant) * (tf / (K1 + tf)) * (variant === concept.term ? 1 : EXPANSION_WEIGHT);
          best = Math.max(best, contribution);
          if (!anchored && this.weightedFrequency(item, variant, ANCHOR_FIELDS) > 0) anchored = true;
        }
        if (best > 0) {
          score += best;
          matchedWeight += this.conceptWeight(concept);
        }
      }
      if (item.keywordPhrases.some(phrase => paddedQuestion.includes(` ${phrase} `))) {
        score += PHRASE_BONUS;
        anchored = true;
      }
      if (score > 0) {
        hits.push({
          chunk: item.chunk, document: item.document, score, anchored,
          coverage: totalWeight ? matchedWeight / totalWeight : 0,
        });
      }
    }
    hits.sort((a, b) => b.score - a.score || b.coverage - a.coverage || a.chunk.index - b.chunk.index);
    return { hits: hits.slice(0, limit), unknownShare, conceptCount: concepts.length };
  }

  /** A concept weighs as much as its most informative variant the index knows. */
  private conceptWeight(concept: QueryConcept): number {
    return Math.max(0, ...concept.variants.map(variant => this.idf(variant)));
  }

  private weightedFrequency(item: IndexedChunk, term: string, fields: Field[]): number {
    let total = 0;
    for (const field of fields) {
      const tf = item.frequencies[field].get(term);
      if (!tf) continue;
      const norm = 1 - FIELD_B[field] + FIELD_B[field] * (item.lengths[field] / this.averageLength[field]);
      total += FIELD_WEIGHT[field] * tf / norm;
    }
    return total;
  }
}
