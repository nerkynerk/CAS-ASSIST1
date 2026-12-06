/**
 * Advising ticket vocabulary shared by every screen.
 *
 * The four labels are the research-defined lifecycle (PRD FR-08) and must not be
 * renamed in the interface. The database functions in
 * Backend/supabase/migrations/202611280001_ticket_workflow.sql decide which
 * changes are allowed; screens only offer the matching actions.
 */

export const TICKET_STATUSES = ['submitted', 'under_evaluation', 'action_required', 'resolved'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const ACTIVE_TICKET_STATUSES: readonly TicketStatus[] = ['submitted', 'under_evaluation', 'action_required'];

export const STATUS_LABEL: Record<TicketStatus, string> = {
  submitted: 'Submitted',
  under_evaluation: 'Under Evaluation',
  action_required: 'Action Required',
  resolved: 'Resolved',
};

/** What each stage means for the student, in plain language. */
export const STATUS_MEANING: Record<TicketStatus, string> = {
  submitted: 'Received by CAS and waiting for a staff member to open it.',
  under_evaluation: 'A CAS staff member is reviewing your request.',
  action_required: 'CAS staff needs more information from you before continuing.',
  resolved: 'An authorized CAS staff member has completed this request.',
};

/** The same stages from the office's side of the counter. */
export const STATUS_MEANING_STAFF: Record<TicketStatus, string> = {
  submitted: 'Waiting for a staff member to open it.',
  under_evaluation: 'A CAS staff member is reviewing it.',
  action_required: 'On hold until the student replies.',
  resolved: 'Completed by an authorized CAS staff member.',
};

export type TicketViewer = 'student' | 'staff';

export interface NextStep {
  /** `viewer`: the person looking moves it forward; `other`: someone else does; `done`: nobody needs to. */
  owner: 'viewer' | 'other' | 'done';
  /** Who acts, in the viewer's words, e.g. "Your turn" or "With CAS staff". */
  label: string;
  /** What happens next, short enough for a list row. */
  detail: string;
  /** A reassurance or instruction shown only on the request page. */
  note?: string;
}

/** An office visit that is holding the request with the student (see lib/office-visits). */
export type VisitStep = { stage: 'choose' } | { stage: 'booked'; startsAt: string };

/**
 * Who moves a request forward next. It follows from the status alone (the same rule as the queue's
 * `awaiting` column in staff_ticket_queue), plus whether the student wrote last. While an office
 * visit holds an Action Required request, the step names the visit instead of a written reply.
 */
export function nextStep(status: string | null | undefined, viewer: TicketViewer, lastMessageRole: 'student' | 'staff' | null = null, visit: VisitStep | null = null): NextStep | null {
  if (!isTicketStatus(status)) return null;
  if (status === 'action_required' && visit) {
    const when = visit.stage === 'booked' ? formatDateTime(visit.startsAt) : '';
    if (viewer === 'student') {
      return visit.stage === 'choose'
        ? { owner: 'viewer', label: 'Your turn', detail: 'Choose a time to visit the CAS office.', note: 'Your request stays on hold until you book a time. If none of the times work, reply below.' }
        : { owner: 'viewer', label: 'Your turn', detail: `Visit the CAS office on ${when}.`, note: 'Check in when you arrive. The visit details are below.' };
    }
    return visit.stage === 'choose'
      ? { owner: 'other', label: 'With the student', detail: 'Choosing an office visit time.' }
      : { owner: 'other', label: 'With the student', detail: `Office visit booked for ${when}.` };
  }
  if (viewer === 'student') {
    switch (status) {
      case 'submitted': return { owner: 'other', label: 'With CAS staff', detail: 'Waiting for a staff member to open it.', note: 'Nothing to do yet. You will be notified when it changes.' };
      case 'under_evaluation': return { owner: 'other', label: 'With CAS staff', detail: 'A staff member is reviewing it.', note: 'You will be notified if they need anything from you.' };
      case 'action_required': return { owner: 'viewer', label: 'Your turn', detail: 'Reply with what CAS staff asked for.', note: 'Your request stays on hold until you reply.' };
      case 'resolved': return { owner: 'done', label: 'Completed', detail: 'Read the official response.' };
    }
  }
  switch (status) {
    case 'submitted': return { owner: 'viewer', label: 'Staff to act', detail: 'Not opened yet.' };
    case 'under_evaluation': return {
      owner: 'viewer',
      label: 'Staff to act',
      detail: lastMessageRole === 'student' ? 'The student replied.' : 'Respond, ask for information or resolve.',
    };
    case 'action_required': return { owner: 'other', label: 'With the student', detail: 'Waiting for their reply.' };
    case 'resolved': return { owner: 'done', label: 'Completed', detail: 'No action needed.' };
  }
}

export type StatusToneName = 'submitted' | 'evaluation' | 'action' | 'resolved' | 'unknown';

export const STATUS_TONE: Record<TicketStatus, StatusToneName> = {
  submitted: 'submitted',
  under_evaluation: 'evaluation',
  action_required: 'action',
  resolved: 'resolved',
};

export function isTicketStatus(value: unknown): value is TicketStatus {
  return typeof value === 'string' && (TICKET_STATUSES as readonly string[]).includes(value);
}

export function statusLabel(value: string | null | undefined): string {
  return isTicketStatus(value) ? STATUS_LABEL[value] : 'Unknown status';
}

export function statusIndex(value: string | null | undefined): number {
  return isTicketStatus(value) ? TICKET_STATUSES.indexOf(value) : -1;
}

/** Short label for a record without a sequential number, e.g. "A-4F2A". */
export function shortId(id: string, prefix: string): string {
  const compact = id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
  return compact ? `${prefix}-${compact}` : prefix;
}

/**
 * The sequential tracking number shown to people, e.g. "REQ-00042" (Chapter 3
 * data dictionary). Records created before the number existed fall back to a
 * short id until the reference migration backfills them.
 */
export function requestReference(ticket: { id: string; reference_no?: number | null }): string {
  const number = ticket.reference_no;
  return typeof number === 'number' && number > 0 ? `REQ-${String(number).padStart(5, '0')}` : shortId(ticket.id, 'REQ');
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  return new Date(iso).toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', hour12: true });
}
