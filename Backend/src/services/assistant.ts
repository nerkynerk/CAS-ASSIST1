import Anthropic from '@anthropic-ai/sdk';

import { config } from '../config.js';
import { logger } from '../logger.js';
import { Assistant } from '../rag/assistant.js';
import { ClaudeAnswerGenerator } from '../rag/generator.js';
import { KnowledgeStore } from '../rag/knowledge-store.js';
import { adminSupabase } from '../supabase.js';

const log = logger.child({ component: 'assistant' });

export const knowledgeStore = new KnowledgeStore(adminSupabase, 60_000, (event, detail) => log.info(detail, event));

const generator = config.ANTHROPIC_API_KEY
  ? new ClaudeAnswerGenerator(
    new Anthropic({ apiKey: config.ANTHROPIC_API_KEY }),
    config.AI_MODEL,
    config.AI_EFFORT,
    config.AI_TIMEOUT_MS,
    failure => log.warn(failure, 'answer generation unavailable; using extractive answer'),
  )
  : null;

export const assistant = new Assistant(knowledgeStore, generator);

export const aiCapabilities = {
  generation: Boolean(generator),
  model: generator ? config.AI_MODEL : null,
};
