import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { chunkMarkdown } from '../src/rag/chunker.js';
import { parseKnowledgeFile } from '../src/rag/document-format.js';
import { isDecisionRequest } from '../src/rag/intent.js';
import { queryConcepts, stem, words } from '../src/rag/text.js';
import { buildSeedSql, loadKnowledgePack, seedMigrationPath } from '../scripts/knowledge/pack.js';
import { buildRetriever, evaluate, loadQuestions, splitOf } from '../scripts/evaluation/rag-metrics.js';

describe('text normalization', () => {
  it('stems plurals and verb endings consistently', () => {
    expect(stem('requirements')).toBe('requirement');
    expect(stem('stopped')).toBe('stop');
    expect(stem('dropping')).toBe('drop');
    expect(stem('studies')).toBe('study');
    expect(stem('class')).toBe('class');
  });

  it('keeps grade values as single tokens so 5.0 matches 5.00', () => {
    expect(words('a 5.0 grade')).toContain('grade500');
    expect(words('5.00 is failing')).toContain('grade500');
    expect(words('1.25')).toContain('grade125');
  });

  it('maps Filipino words and phrases to the terms the documents use', () => {
    const concepts = queryConcepts('Anong oras bukas ang opisina?');
    const variants = concepts.flatMap(concept => concept.variants);
    expect(variants).toEqual(expect.arrayContaining(['hour', 'open', 'office']));
    expect(queryConcepts('how do I come back').map(concept => concept.term)).toContain('come back');
  });
});

describe('knowledge pack', () => {
  const files = loadKnowledgePack();

  it('parses and validates every document', () => {
    expect(files.length).toBeGreaterThanOrEqual(35);
    expect(files.filter(file => file.sourceType === 'provisional_reference').every(file => file.status === 'provisional')).toBe(true);
  });

  it('never approves provisional reference material', () => {
    const text = '---\nslug: x-doc\ntitle: Example\ncategory: office\nsource_type: provisional_reference\nstatus: approved\n' +
      'audience: student\nkeywords: a\nsummary: s\nsource_note: n\n---\n# Example\n\n## Section\nEnough body text to pass the minimum length rule.';
    expect(() => parseKnowledgeFile(text, 'x-doc.md')).toThrow(/cannot be approved/);
  });

  it('keeps the seed migration in sync with the documents', () => {
    expect(readFileSync(seedMigrationPath, 'utf8')).toBe(buildSeedSql(files));
  });

  it('splits documents into one chunk per section', () => {
    const chunks = chunkMarkdown('# Title\n\nIntro text.\n\n## First\nAlpha.\n\n## Second\nBeta.');
    expect(chunks.map(chunk => chunk.heading)).toEqual([null, 'First', 'Second']);
    expect(chunks[2].content).toBe('Beta.');
  });
});

describe('decision requests', () => {
  it('recognizes requests for official decisions', () => {
    for (const text of ['Can you approve my overload?', 'Please change my grade to 1.0', 'Aprubahan mo na', 'Pakibago ang grade ko', 'Can you clear me for graduation?']) {
      expect(isDecisionRequest(text)).toBe(true);
    }
  });

  it('leaves questions about a process alone', () => {
    for (const text of ['How do I request a prerequisite waiver?', 'Who approves overloads?', 'How do I appeal a grade?', 'What is a clearance?']) {
      expect(isDecisionRequest(text)).toBe(false);
    }
  });
});

describe('retrieval quality on the held-out questions', () => {
  it('meets the calibrated targets', async () => {
    const heldOut = loadQuestions().filter(question => splitOf(question) === 'test');
    const { metrics } = await evaluate(buildRetriever(), heldOut);
    expect(metrics.hitAt1).toBeGreaterThanOrEqual(0.95);
    expect(metrics.answeredCorrectly).toBeGreaterThanOrEqual(0.85);
    expect(metrics.confidentWrong).toBeLessThanOrEqual(0.02);
    expect(metrics.falseAnswers).toBe(0);
    expect(metrics.decisionRecall).toBe(1);
    expect(metrics.decisionFalsePositives).toBe(0);
  });
});
