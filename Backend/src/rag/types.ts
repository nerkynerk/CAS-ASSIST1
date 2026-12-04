import type { AppRole } from '../types.js';

export type KnowledgeSourceType =
  | 'provisional_reference' | 'official_handbook' | 'official_memo' | 'office_procedure' | 'app_guide';
export type KnowledgeStatus = 'draft' | 'provisional' | 'approved' | 'archived';

/** A servable knowledge document (current version). */
export interface KnowledgeDocument {
  id: string;
  slug: string;
  title: string;
  category: string;
  sourceType: KnowledgeSourceType;
  status: KnowledgeStatus;
  version: number;
  summary: string;
  body: string;
  keywords: string[];
  audienceRoles: AppRole[];
  approvedAt: string | null;
}

/** One retrieval unit: a section of a document. */
export interface KnowledgeChunk {
  id: string;
  documentId: string;
  documentVersion: number;
  index: number;
  heading: string | null;
  content: string;
}

export interface RetrievedPassage {
  chunk: KnowledgeChunk;
  document: KnowledgeDocument;
  /** BM25F score (unbounded; comparable only within one query). */
  score: number;
  /** Share of the question's informative terms found in this passage, 0..1. */
  coverage: number;
}

export interface Retrieval {
  passages: RetrievedPassage[];
  /** Whether the best passage clears the confidence rules for answering. */
  answerable: boolean;
  /** Whether the best passage is close enough to let a generator judge it. */
  worthReading: boolean;
  /** Share of question words the knowledge base has never seen. */
  unknownShare: number;
}

export type AnswerStatus = 'answered' | 'insufficient' | 'out_of_scope' | 'decision_request';
export type AnswerMode = 'generated' | 'extractive' | 'abstained';

export interface AnswerSource {
  documentId: string;
  chunkId: string;
  title: string;
  category: string;
  section: string | null;
  sourceType: KnowledgeSourceType;
  status: KnowledgeStatus;
  version: number;
  approvedAt: string | null;
}

export interface AssistantAnswer {
  status: AnswerStatus;
  mode: AnswerMode;
  answer: string;
  sources: AnswerSource[];
  /** Retrieval confidence of the best passage (coverage), 0..1. */
  confidence: number;
  model: string | null;
  knowledgeStatus: 'approved' | 'provisional' | 'app_guide' | 'mixed' | null;
  /** Every passage retrieved for the question, cited or not, for the query log. */
  retrieved: Array<{ chunkId: string; documentId: string; score: number; coverage: number }>;
}
