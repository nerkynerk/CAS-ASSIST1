import { z } from 'zod';

/** Knowledge pack file: Markdown with a simple "key: value" front matter block. */
const roles = z.enum(['student', 'faculty', 'staff', 'super_admin']);

export const knowledgeFileSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  title: z.string().trim().min(3).max(160),
  category: z.string().regex(/^[a-z][a-z_]{1,39}$/),
  sourceType: z.enum(['provisional_reference', 'official_handbook', 'official_memo', 'office_procedure', 'app_guide']),
  status: z.enum(['draft', 'provisional', 'approved', 'archived']),
  audience: z.array(roles).min(1),
  keywords: z.array(z.string().trim().min(1).max(60)).max(80),
  summary: z.string().trim().max(400),
  sourceNote: z.string().trim().max(400),
  body: z.string().trim().min(40).max(40000),
}).refine(file => !(file.sourceType === 'provisional_reference' && file.status === 'approved'), {
  message: 'Provisional reference material cannot be approved CAS policy',
  path: ['status'],
}).refine(file => file.status !== 'approved' || file.sourceType === 'app_guide', {
  message: 'Only CAS Assist guides can be approved in the pack; official sources are approved in the web application',
  path: ['status'],
});

export type KnowledgeFile = z.infer<typeof knowledgeFileSchema>;

const KEY_MAP: Record<string, keyof KnowledgeFile> = {
  slug: 'slug', title: 'title', category: 'category', source_type: 'sourceType', status: 'status',
  audience: 'audience', keywords: 'keywords', summary: 'summary', source_note: 'sourceNote',
};
const LIST_KEYS = new Set<keyof KnowledgeFile>(['audience', 'keywords']);

export function parseKnowledgeFile(text: string, fileName: string): KnowledgeFile {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${fileName}: missing front matter block`);
  const [, header = '', body = ''] = match;
  const raw: Record<string, unknown> = { body };
  for (const line of header.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const separator = line.indexOf(':');
    if (separator < 1) throw new Error(`${fileName}: malformed front matter line "${line}"`);
    const key = KEY_MAP[line.slice(0, separator).trim()];
    if (!key) throw new Error(`${fileName}: unknown front matter key "${line.slice(0, separator).trim()}"`);
    const value = line.slice(separator + 1).trim();
    raw[key] = LIST_KEYS.has(key) ? value.split(',').map(item => item.trim()).filter(Boolean) : value;
  }
  const parsed = knowledgeFileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`${fileName}: ${parsed.error.issues.map(issue => `${issue.path.join('.')} ${issue.message}`).join('; ')}`);
  }
  if (`${parsed.data.slug}.md` !== fileName) throw new Error(`${fileName}: file name must match slug "${parsed.data.slug}"`);
  return parsed.data;
}
