import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import { buildUserContent, passageId, SYSTEM_PROMPT, type ChatTurn } from './prompt.js';
import type { AnswerStatus, RetrievedPassage } from './types.js';

const GeneratedAnswerSchema = z.object({
  status: z.enum(['answered', 'insufficient', 'out_of_scope', 'decision_request']),
  answer: z.string(),
  citations: z.array(z.string()),
});

export interface GeneratedAnswer {
  status: AnswerStatus;
  answer: string;
  /** Indexes into the passages that were sent. */
  citedPassages: number[];
}

export interface AnswerGenerator {
  readonly model: string;
  generate(input: { question: string; history: ChatTurn[]; passages: RetrievedPassage[] }): Promise<GeneratedAnswer | null>;
}

export type Effort = 'low' | 'medium' | 'high';

/**
 * Claude reads the retrieved passages and writes a short, cited answer.
 * Returns null when generation is unavailable or its output cannot be
 * trusted (refusal, timeout, missing or invalid citations); the assistant
 * then falls back to an extractive answer or abstains.
 */
export class ClaudeAnswerGenerator implements AnswerGenerator {
  constructor(
    private readonly client: Anthropic,
    readonly model: string,
    private readonly effort: Effort,
    private readonly timeoutMs: number,
    private readonly onError: (failure: { type: string; status?: number }) => void = () => undefined,
  ) {}

  async generate({ question, history, passages }: { question: string; history: ChatTurn[]; passages: RetrievedPassage[] }): Promise<GeneratedAnswer | null> {
    try {
      const response = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: 4096,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: this.effort, format: betaZodOutputFormat(GeneratedAnswerSchema) },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: buildUserContent(question, passages, history) }],
      }, { timeout: this.timeoutMs, maxRetries: 1 });

      if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens' || !response.parsed_output) {
        this.onError({ type: `stop_${response.stop_reason ?? 'unknown'}` });
        return null;
      }
      return validate(response.parsed_output, passages.length);
    } catch (error) {
      if (error instanceof Anthropic.RateLimitError) this.onError({ type: 'rate_limited', status: 429 });
      else if (error instanceof Anthropic.APIConnectionTimeoutError) this.onError({ type: 'timeout' });
      else if (error instanceof Anthropic.APIError) this.onError({ type: 'api_error', status: error.status });
      else this.onError({ type: error instanceof Error ? error.name : 'unknown' });
      return null;
    }
  }
}

/** Accepts only answers whose citations point at passages that were actually sent. */
export function validate(output: z.infer<typeof GeneratedAnswerSchema>, passageCount: number): GeneratedAnswer | null {
  const answer = output.answer.trim();
  if (!answer) return null;
  const valid = new Map(Array.from({ length: passageCount }, (_, index) => [passageId(index), index]));
  const citedPassages = [...new Set(output.citations.map(id => valid.get(id.trim())).filter((index): index is number => index !== undefined))];
  if (output.status === 'answered' && citedPassages.length === 0) return null;
  return { status: output.status, answer, citedPassages: output.status === 'answered' || output.status === 'decision_request' ? citedPassages : [] };
}
