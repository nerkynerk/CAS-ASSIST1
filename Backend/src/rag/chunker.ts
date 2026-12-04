/**
 * Splits a Markdown document into retrieval chunks: one per "##" section,
 * with long sections split at paragraph boundaries. A level-1 title line is
 * dropped (the document title is indexed separately).
 */
export interface ChunkDraft {
  index: number;
  heading: string | null;
  content: string;
}

const MAX_CHUNK_CHARS = 1400;

export function chunkMarkdown(body: string): ChunkDraft[] {
  const sections: Array<{ heading: string | null; lines: string[] }> = [];
  let current: { heading: string | null; lines: string[] } = { heading: null, lines: [] };

  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    const h2 = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (h2) {
      if (current.lines.some(text => text.trim())) sections.push(current);
      current = { heading: (h2[1] ?? '').trim(), lines: [] };
    } else if (!/^#\s+/.test(line)) {
      current.lines.push(line);
    }
  }
  if (current.lines.some(text => text.trim())) sections.push(current);

  const drafts: ChunkDraft[] = [];
  for (const section of sections) {
    for (const part of splitLong(section.lines.join('\n').trim())) {
      drafts.push({ index: drafts.length, heading: section.heading, content: part });
    }
  }
  return drafts;
}

function splitLong(text: string): string[] {
  if (text.length <= MAX_CHUNK_CHARS) return [text];
  const parts: string[] = [];
  let buffer = '';
  for (const paragraph of text.split(/\n{2,}/)) {
    if (buffer && buffer.length + paragraph.length + 2 > MAX_CHUNK_CHARS) {
      parts.push(buffer);
      buffer = paragraph;
    } else {
      buffer = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
    }
  }
  if (buffer) parts.push(buffer);
  return parts.flatMap(part => part.length <= MAX_CHUNK_CHARS * 1.5 ? [part] : hardWrap(part));
}

function hardWrap(text: string): string[] {
  const out: string[] = [];
  for (let start = 0; start < text.length; start += MAX_CHUNK_CHARS) out.push(text.slice(start, start + MAX_CHUNK_CHARS));
  return out;
}
