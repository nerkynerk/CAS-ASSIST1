import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import type { RetrieverSource } from './assistant.js';
import { Bm25Index } from './bm25.js';
import { chunkMarkdown } from './chunker.js';
import { DEFAULT_THRESHOLDS, Retriever } from './retriever.js';
import type { KnowledgeChunk, KnowledgeDocument } from './types.js';

const documentRow = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  category: z.string(),
  source_type: z.enum(['provisional_reference', 'official_handbook', 'official_memo', 'office_procedure', 'app_guide']),
  status: z.enum(['draft', 'provisional', 'approved', 'archived']),
  version: z.number().int(),
  summary: z.string(),
  body: z.string(),
  keywords: z.array(z.string()),
  audience_roles: z.array(z.enum(['student', 'faculty', 'staff', 'super_admin'])),
  approved_at: z.string().nullable(),
});

const chunkRow = z.object({
  id: z.string(),
  document_id: z.string(),
  document_version: z.number().int(),
  chunk_index: z.number().int(),
  heading: z.string().nullable(),
  content: z.string(),
});

const CHUNK_COLUMNS = 'id, document_id, document_version, chunk_index, heading, content';

export type KnowledgeLogger = (event: string, detail: Record<string, unknown>) => void;

/**
 * Loads servable documents (provisional and approved), keeps one set of chunk
 * rows per current document version, and serves a cached retriever. Each API
 * instance refreshes at most once per TTL; edits made through this instance
 * take effect immediately via invalidate().
 */
export class KnowledgeStore implements RetrieverSource {
  private cached: { fingerprint: string; retriever: Retriever; checkedAt: number } | null = null;
  private loading: Promise<Retriever> | null = null;

  constructor(
    private readonly db: SupabaseClient,
    private readonly ttlMs = 60_000,
    private readonly log: KnowledgeLogger = () => undefined,
  ) {}

  invalidate(): void {
    this.cached = null;
  }

  async retriever(): Promise<Retriever> {
    if (this.cached && Date.now() - this.cached.checkedAt < this.ttlMs) return this.cached.retriever;
    this.loading ??= this.refresh().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private async refresh(): Promise<Retriever> {
    const documents = await this.loadDocuments();
    const fingerprint = documents
      .map(document => [document.id, document.version, document.status, document.audienceRoles.join('|'), document.keywords.join('|'), document.title].join(':'))
      .sort()
      .join(';');
    if (this.cached && this.cached.fingerprint === fingerprint) {
      this.cached.checkedAt = Date.now();
      return this.cached.retriever;
    }
    const chunks = await this.syncChunks(documents);
    const byId = new Map(documents.map(document => [document.id, document]));
    const index = new Bm25Index(chunks.flatMap(chunk => {
      const document = byId.get(chunk.documentId);
      return document ? [{ chunk, document }] : [];
    }));
    const retriever = new Retriever(index, DEFAULT_THRESHOLDS);
    this.cached = { fingerprint, retriever, checkedAt: Date.now() };
    this.log('knowledge_index_built', { documents: documents.length, chunks: chunks.length });
    return retriever;
  }

  private async loadDocuments(): Promise<KnowledgeDocument[]> {
    const { data, error } = await this.db
      .from('knowledge_documents')
      .select('id, slug, title, category, source_type, status, version, summary, body, keywords, audience_roles, approved_at')
      .in('status', ['provisional', 'approved']);
    if (error) throw error;
    return z.array(documentRow).parse(data ?? []).map(row => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      category: row.category,
      sourceType: row.source_type,
      status: row.status,
      version: row.version,
      summary: row.summary,
      body: row.body,
      keywords: row.keywords,
      audienceRoles: row.audience_roles,
      approvedAt: row.approved_at,
    }));
  }

  /** Ensures chunk rows exist for each document's current version; removes chunks of older versions. */
  private async syncChunks(documents: KnowledgeDocument[]): Promise<KnowledgeChunk[]> {
    if (!documents.length) return [];
    const versionOf = new Map(documents.map(document => [document.id, document.version]));
    const existing = await this.readChunks(documents.map(document => document.id));
    const current = existing.filter(chunk => versionOf.get(chunk.documentId) === chunk.documentVersion);
    const indexed = new Set(current.map(chunk => chunk.documentId));
    const missing = documents.filter(document => !indexed.has(document.id));

    if (missing.length) {
      const rows = missing.flatMap(document => chunkMarkdown(document.body).map(draft => ({
        document_id: document.id,
        document_version: document.version,
        chunk_index: draft.index,
        heading: draft.heading,
        content: draft.content,
        token_count: Math.ceil(draft.content.length / 4),
      })));
      // Another instance may be indexing the same version: duplicates are ignored.
      const { error } = await this.db.from('knowledge_chunks')
        .upsert(rows, { onConflict: 'document_id,document_version,chunk_index', ignoreDuplicates: true });
      if (error) throw error;
      const created = await this.readChunks(missing.map(document => document.id));
      current.push(...created.filter(chunk => versionOf.get(chunk.documentId) === chunk.documentVersion));
    }

    const stale = existing.filter(chunk => versionOf.get(chunk.documentId) !== chunk.documentVersion).map(chunk => chunk.id);
    if (stale.length) {
      const { error } = await this.db.from('knowledge_chunks').delete().in('id', stale);
      if (error) this.log('knowledge_stale_chunk_cleanup_failed', { count: stale.length });
    }
    return current.sort((a, b) => a.documentId.localeCompare(b.documentId) || a.index - b.index);
  }

  private async readChunks(documentIds: string[]): Promise<KnowledgeChunk[]> {
    const { data, error } = await this.db.from('knowledge_chunks').select(CHUNK_COLUMNS).in('document_id', documentIds);
    if (error) throw error;
    return z.array(chunkRow).parse(data ?? []).map(row => ({
      id: row.id,
      documentId: row.document_id,
      documentVersion: row.document_version,
      index: row.chunk_index,
      heading: row.heading,
      content: row.content,
    }));
  }
}
