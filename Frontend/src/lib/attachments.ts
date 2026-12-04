import * as WebBrowser from 'expo-web-browser';

import type { PickedFile } from './file-picker-types';
import { randomUuid } from './ids';
import { supabase } from './supabase';

/**
 * Ticket attachments (review H4, paper module 6). Files go to the private
 * 'ticket-attachments' bucket under '<ticket id>/<uuid>-<safe name>', then
 * register_ticket_attachment() checks access, path, type, size and existence
 * before the file becomes part of the request. Downloads use short-lived
 * signed links; nothing is public.
 */
export const ATTACHMENT_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WEBP',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
};
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 10;
const BUCKET = 'ticket-attachments';

const EXTENSION_TYPE: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export interface TicketAttachment {
  id: string;
  message_id: string | null;
  storage_path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  uploaded_by: { display_name: string } | null;
}

function mimeTypeOf(file: PickedFile): string | null {
  if (ATTACHMENT_TYPES[file.mimeType]) return file.mimeType;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_TYPE[extension] ?? null;
}

/** Why a file cannot be attached, or null when it can. */
export function attachmentProblem(file: PickedFile): string | null {
  if (!mimeTypeOf(file)) return 'Attach a PDF, JPG, PNG, WEBP or DOCX file.';
  if (file.size <= 0) return 'That file is empty.';
  if (file.size > MAX_ATTACHMENT_BYTES) return 'Files must be at most 10 MB.';
  return null;
}

/** Storage-safe version of a file name that keeps its extension. */
export function safeFileName(name: string): string {
  const cleaned = name.normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+/, '');
  const trimmed = cleaned.length > 120 ? cleaned.slice(cleaned.length - 120) : cleaned;
  return trimmed || 'file';
}

export async function uploadTicketAttachment(ticketId: string, file: PickedFile, messageId: string | null = null) {
  const mimeType = mimeTypeOf(file);
  if (!mimeType) throw new Error('Unsupported file type.');
  const path = `${ticketId}/${randomUuid()}-${safeFileName(file.name)}`;
  const upload = await supabase.storage.from(BUCKET).upload(path, file.body, { contentType: mimeType, upsert: false });
  if (upload.error) throw upload.error;
  const { error } = await supabase.rpc('register_ticket_attachment', {
    p_ticket_id: ticketId,
    p_storage_path: path,
    p_original_name: file.name,
    p_mime_type: mimeType,
    p_size_bytes: file.size,
    p_message_id: messageId,
  });
  if (error) throw error;
}

export async function listTicketAttachments(ticketId: string): Promise<TicketAttachment[]> {
  const { data, error } = await supabase
    .from('ticket_attachments')
    .select('id, message_id, storage_path, original_name, mime_type, size_bytes, created_at, uploaded_by(display_name)')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as unknown as TicketAttachment[] | null) ?? [];
}

/** Opens a file through a signed link that expires after one minute. */
export async function openTicketAttachment(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) throw error ?? new Error('No download link was created.');
  if (process.env.EXPO_OS === 'web') window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  else await WebBrowser.openBrowserAsync(data.signedUrl);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
