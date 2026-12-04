import type { AppRole } from '../types.js';
import type { AnswerGenerator } from './generator.js';
import { isDecisionRequest } from './intent.js';
import type { ChatTurn } from './prompt.js';
import type { Retriever } from './retriever.js';
import type { AnswerSource, AssistantAnswer, RetrievedPassage, Retrieval } from './types.js';

export const ABSTAIN_ANSWER =
  'I could not find this in the CAS Assist knowledge base, so I will not guess about official requirements, fees, deadlines, ' +
  'grades or approvals. You can rephrase the question, or choose "Ask CAS staff instead" to send it to the CAS office.';
export const DECISION_ANSWER =
  'I cannot approve, waive or change anything. Only authorized CAS personnel can make that decision. ' +
  'Choose "Ask CAS staff instead" to send your request to the CAS office.';
const PROVISIONAL_NOTE = 'This is general guidance; please confirm with the CAS office.';

export interface RetrieverSource {
  retriever(): Promise<Retriever>;
}

/**
 * Retrieval-augmented answering: retrieve passages, let the generator write a
 * cited answer when one is configured, otherwise return the best passage as
 * written. Every path is grounded in knowledge base passages or abstains.
 */
export class Assistant {
  constructor(private readonly knowledge: RetrieverSource, private readonly generator: AnswerGenerator | null) {}

  async answer(question: string, role: AppRole, history: ChatTurn[] = []): Promise<AssistantAnswer> {
    const decision = isDecisionRequest(question);
    const retriever = await this.knowledge.retriever();
    const retrieval = await retriever.retrieve(retrievalQuery(question, history), role, 4);
    const confidence = retrieval.passages[0]?.coverage ?? 0;
    const retrieved = retrieval.passages.map(passage => ({
      chunkId: passage.chunk.id, documentId: passage.document.id,
      score: Number(passage.score.toFixed(3)), coverage: Number(passage.coverage.toFixed(3)),
    }));

    if (this.generator && retrieval.passages.length && (retrieval.worthReading || decision)) {
      const generated = await this.generator.generate({ question, history, passages: retrieval.passages });
      if (generated) {
        const cited = generated.citedPassages.flatMap(index => {
          const passage = retrieval.passages[index];
          return passage ? [passage] : [];
        });
        return {
          status: generated.status,
          mode: generated.status === 'answered' || generated.status === 'decision_request' ? 'generated' : 'abstained',
          answer: generated.answer,
          sources: cited.map(toSource),
          confidence,
          model: this.generator.model,
          knowledgeStatus: knowledgeStatusOf(cited),
          retrieved,
        };
      }
    }
    return { ...extractive(retrieval, decision, confidence), retrieved };
  }
}

/** Without a generator (or when it fails), quote the best passage or decline. */
function extractive(retrieval: Retrieval, decision: boolean, confidence: number): Omit<AssistantAnswer, 'retrieved'> {
  const top = retrieval.passages[0];
  if (decision) {
    const supporting = retrieval.answerable && top ? [top] : [];
    const first = supporting[0];
    return {
      status: 'decision_request',
      mode: first ? 'extractive' : 'abstained',
      answer: first ? `${DECISION_ANSWER}\n\nHow this usually works:\n${passageText(first)}` : DECISION_ANSWER,
      sources: supporting.map(toSource),
      confidence,
      model: null,
      knowledgeStatus: knowledgeStatusOf(supporting),
    };
  }
  if (!retrieval.answerable || !top) {
    return { status: 'insufficient', mode: 'abstained', answer: ABSTAIN_ANSWER, sources: [], confidence, model: null, knowledgeStatus: null };
  }
  return {
    status: 'answered',
    mode: 'extractive',
    answer: passageText(top),
    sources: [toSource(top)],
    confidence,
    model: null,
    knowledgeStatus: knowledgeStatusOf([top]),
  };
}

function passageText(passage: RetrievedPassage): string {
  const text = excerpt(passage.chunk.content, 900);
  return passage.document.sourceType === 'provisional_reference' ? `${text}\n\n${PROVISIONAL_NOTE}` : text;
}

/** Trims at a sentence or line boundary. */
export function excerpt(text: string, max: number): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const cut = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('\n'));
  return `${slice.slice(0, cut > max * 0.5 ? cut + 1 : max).trimEnd()} …`;
}

/** Short follow-ups ("what about transferees?") are searched together with the previous question. */
function retrievalQuery(question: string, history: ChatTurn[]): string {
  const previous = [...history].reverse().find(turn => turn.role === 'student');
  return previous && question.trim().split(/\s+/).length <= 5 ? `${question} ${previous.text}` : question;
}

function toSource(passage: RetrievedPassage): AnswerSource {
  return {
    documentId: passage.document.id,
    chunkId: passage.chunk.id,
    title: passage.document.title,
    category: passage.document.category,
    section: passage.chunk.heading,
    sourceType: passage.document.sourceType,
    status: passage.document.status,
    version: passage.document.version,
    approvedAt: passage.document.approvedAt,
  };
}

function knowledgeStatusOf(passages: RetrievedPassage[]): AssistantAnswer['knowledgeStatus'] {
  if (!passages.length) return null;
  const kinds = new Set(passages.map(passage =>
    passage.document.sourceType === 'app_guide' ? 'app_guide'
      : passage.document.sourceType === 'provisional_reference' ? 'provisional' : 'approved'));
  return kinds.size === 1 ? [...kinds][0] as 'app_guide' | 'provisional' | 'approved' : 'mixed';
}
