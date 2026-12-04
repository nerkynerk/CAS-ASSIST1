import { supabase } from './supabase';
import type { TicketStatus } from './tickets';

/**
 * The staff advising queue (review M7): filtered, sorted and paginated by the
 * database function staff_ticket_queue(), oldest first by default, so the
 * longest-waiting students are never cut off by a row limit.
 */
export interface QueueItem {
  id: string;
  reference_no: number | null;
  category: string;
  description: string;
  status: TicketStatus;
  priority: string;
  flagged: boolean;
  origin: string;
  created_at: string;
  updated_at: string;
  assigned_to: string | null;
  assignee_name: string | null;
  student_id: string;
  student_name: string;
  student_email: string;
  student_number: string | null;
  message_count: number;
  awaiting: 'student' | 'staff' | null;
  last_message_role: 'student' | 'staff' | null;
}

export interface QueuePage {
  total: number;
  limit: number;
  offset: number;
  items: QueueItem[];
}

export type QueueStatusFilter = 'open' | TicketStatus | null;
export type QueueAssignment = 'all' | 'mine' | 'unassigned';
export type QueueSort = 'oldest' | 'newest' | 'updated';

export interface QueueQuery {
  status?: QueueStatusFilter;
  category?: string | null;
  assignment?: QueueAssignment;
  flaggedOnly?: boolean;
  query?: string;
  sort?: QueueSort;
  limit?: number;
  offset?: number;
}

export async function fetchStaffQueue(options: QueueQuery): Promise<QueuePage> {
  const { data, error } = await supabase.rpc('staff_ticket_queue', {
    p_status: options.status ?? null,
    p_category: options.category ?? null,
    p_assignment: options.assignment ?? 'all',
    p_flagged_only: options.flaggedOnly ?? false,
    p_query: options.query?.trim() || null,
    p_sort: options.sort ?? 'oldest',
    p_limit: options.limit ?? 25,
    p_offset: options.offset ?? 0,
  });
  if (error) throw error;
  return data as QueuePage;
}
