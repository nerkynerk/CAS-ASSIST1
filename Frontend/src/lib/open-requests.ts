import { supabase } from './supabase';

export interface OpenRequest {
  id: string;
  reference_no: number | null;
  category: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

/** A student's advising requests that are not resolved, newest change first, with how many there are in all. */
export function fetchOpenRequests(studentId: string, limit: number) {
  return supabase
    .from('advising_ticket_pipeline')
    .select('id, reference_no, category, status, created_at, updated_at', { count: 'exact' })
    .eq('student_id', studentId)
    .eq('state', 'active')
    .neq('status', 'resolved')
    .order('updated_at', { ascending: false })
    .limit(limit);
}
