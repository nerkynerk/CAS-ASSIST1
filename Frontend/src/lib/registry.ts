import type { StatusTone } from '@/components/ui/academic-ui';

import { apiDownload, apiGet, apiPost } from './api';
import type { PickedFile } from './file-picker-types';

/** Registrar-verified Student Registry (specification sections 8-10). */

export interface AcademicTerm {
  id: string;
  academic_year: string;
  semester: 1 | 2 | 3;
  label: string;
  starts_on: string | null;
  ends_on: string | null;
  is_current: boolean;
  roster_complete_at: string | null;
}

export type RowClassification = 'new' | 'matched' | 'update' | 'duplicate' | 'invalid' | 'conflict' | 'ineligible' | 'review';
export type ImportSummary = Partial<Record<RowClassification, number>> & {
  total?: number;
  applied?: number;
  linkable_accounts?: number;
};

export interface RosterImport {
  id: string;
  term: AcademicTerm;
  file_name: string;
  row_count: number;
  status: 'previewed' | 'confirmed' | 'cancelled';
  summary: ImportSummary;
  uploaded_at: string;
  decided_at: string | null;
  uploaded_by: string | null;
  decided_by: string | null;
  /** 'manual' when Admin1 added one student without a file. */
  source?: 'csv' | 'manual';
}

export interface ImportRow {
  row_number: number;
  student_number: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  institutional_email: string;
  program_code: string;
  year_level: string;
  block_code: string;
  enrollment_status: string;
  classification: RowClassification;
  issues: string[];
  has_account: boolean;
  applied: boolean;
}

export interface Page<T> { total: number; limit: number; offset: number; items: T[] }

export interface RegistryOverview {
  can_manage: boolean;
  current_term: AcademicTerm | null;
  terms: AcademicTerm[];
  students: number;
  linked_accounts: number;
  enrolled_current_term: number;
  pending_imports: number;
  recent_imports: RosterImport[];
  invitation_delivery: { configured: boolean; daily_limit: number | null };
}

export interface RegistryStudent {
  id: string;
  student_number: string;
  institutional_email: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  enrollment: { program_code: string; year_level: number; block_code: string | null; enrollment_status: string } | null;
  account: { id: string; verification_status: string; state: string; deleted: boolean } | null;
}

/** What each classification means to the person reviewing the preview. */
export const CLASSIFICATION: Record<RowClassification, { label: string; tone: StatusTone; applies: boolean; help: string }> = {
  new: { label: 'New student', tone: 'success', applies: true, help: 'Added to the registry when you confirm.' },
  update: { label: 'Update', tone: 'blue', applies: true, help: 'Already registered; this term\'s details change.' },
  matched: { label: 'No change', tone: 'muted', applies: true, help: 'Already registered with the same details.' },
  duplicate: { label: 'Duplicate', tone: 'warning', applies: false, help: 'The same student number or email appears more than once in this file.' },
  conflict: { label: 'Conflict', tone: 'error', applies: false, help: 'Disagrees with a registered student or an existing account.' },
  invalid: { label: 'Invalid', tone: 'error', applies: false, help: 'A required value is missing or wrong.' },
  ineligible: { label: 'Not eligible', tone: 'warning', applies: false, help: 'Not enrolled this term, or the program is inactive.' },
  review: { label: 'Needs review', tone: 'warning', applies: false, help: 'Matches an account that needs a person to check it first.' },
};

export const CLASSIFICATION_ORDER: RowClassification[] = ['new', 'update', 'matched', 'conflict', 'invalid', 'duplicate', 'ineligible', 'review'];

export const ENROLLMENT_STATUS_LABEL: Record<string, string> = {
  enrolled: 'Enrolled',
  not_enrolled: 'Not enrolled',
  leave_of_absence: 'Leave of absence',
  withdrawn: 'Withdrawn',
  transferred_out: 'Transferred out',
  graduated: 'Graduated',
};

export const SEMESTER_LABEL: Record<1 | 2 | 3, string> = { 1: '1st semester', 2: '2nd semester', 3: 'Summer' };

export const fetchRegistryOverview = () => apiGet<RegistryOverview>('/api/admin/registry/overview');

export async function saveTerm(input: { academicYear: string; semester: 1 | 2 | 3; makeCurrent: boolean }): Promise<AcademicTerm> {
  const { term } = await apiPost<{ term: AcademicTerm }>('/api/admin/registry/terms', input);
  return term;
}

/** Reads a picked CSV as text. Spreadsheets save CSV as UTF-8 (with or without a byte-order mark). */
export async function readCsvText(file: PickedFile): Promise<string> {
  if (typeof Blob !== 'undefined' && file.body instanceof Blob) return file.body.text();
  return new TextDecoder('utf-8').decode(file.body as ArrayBuffer);
}

export async function previewRoster(termId: string, file: PickedFile) {
  return apiPost<{ import: RosterImport & { duplicate_upload: boolean }; ignoredColumns: string[] }>(
    '/api/admin/registry/imports',
    { termId, fileName: file.name, csv: await readCsvText(file) },
  );
}

export async function decideImport(id: string, decision: 'confirm' | 'cancel'): Promise<RosterImport> {
  const result = await apiPost<{ import: RosterImport }>(`/api/admin/registry/imports/${id}/${decision}`, {});
  return result.import;
}

export function fetchImport(id: string, options: { classification?: RowClassification; limit: number; offset: number }) {
  const params = new URLSearchParams({ limit: String(options.limit), offset: String(options.offset) });
  if (options.classification) params.set('classification', options.classification);
  return apiGet<RosterImport & { rows: Page<ImportRow> }>(`/api/admin/registry/imports/${id}?${params}`);
}

export const fetchImports = (limit: number, offset: number) =>
  apiGet<Page<RosterImport>>(`/api/admin/registry/imports?limit=${limit}&offset=${offset}`);

export function searchRegistry(query: string, limit: number, offset: number) {
  const params = new URLSearchParams({ q: query, limit: String(limit), offset: String(offset) });
  return apiGet<Page<RegistryStudent>>(`/api/admin/registry/students?${params}`);
}

export const downloadTemplate = () => apiDownload('/api/admin/registry/template.csv', 'cas-roster-template.csv');
export const downloadIssues = (id: string) => apiDownload(`/api/admin/registry/imports/${id}/issues.csv`, `roster-issues-${id.slice(0, 8)}.csv`);

export function fullName(person: { first_name: string; middle_name?: string | null; last_name: string }): string {
  return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ');
}

// Invitations and approval (sections 11-13) ------------------------------------------------------------

export type InvitationStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'accepted' | 'expired' | 'revoked';

export interface Invitation {
  id: string;
  registry_id: string;
  email: string;
  first_name: string;
  last_name: string;
  student_number: string;
  status: InvitationStatus;
  attempts: number;
  last_error: string | null;
  sent_at: string | null;
  expires_at: string | null;
  accepted_at: string | null;
  created_at: string;
}

export const INVITATION_STATUS: Record<InvitationStatus, { label: string; tone: StatusTone }> = {
  queued: { label: 'Waiting to send', tone: 'muted' },
  sending: { label: 'Sending', tone: 'blue' },
  sent: { label: 'Sent', tone: 'blue' },
  failed: { label: 'Not delivered', tone: 'error' },
  accepted: { label: 'Activated', tone: 'success' },
  expired: { label: 'Expired', tone: 'warning' },
  revoked: { label: 'Withdrawn', tone: 'muted' },
};

export type Readiness = 'ready' | 'awaiting_profile' | 'awaiting_email_verification' | 'identity_conflict'
  | 'enrollment_conflict' | 'invalid_membership' | 'manual_review';

export const READINESS: Record<Readiness, { label: string; tone: StatusTone }> = {
  ready: { label: 'Ready for approval', tone: 'success' },
  awaiting_profile: { label: 'Awaiting profile', tone: 'muted' },
  awaiting_email_verification: { label: 'Awaiting activation', tone: 'muted' },
  identity_conflict: { label: 'Identity conflict', tone: 'error' },
  enrollment_conflict: { label: 'Enrollment conflict', tone: 'warning' },
  invalid_membership: { label: 'Invalid membership', tone: 'warning' },
  manual_review: { label: 'Needs review', tone: 'warning' },
};
export const READINESS_ORDER: Readiness[] = ['ready', 'awaiting_email_verification', 'awaiting_profile', 'identity_conflict',
  'enrollment_conflict', 'invalid_membership', 'manual_review'];

export interface ApprovalItem {
  registry_id: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  student_number: string;
  email: string;
  account_id: string | null;
  readiness: Readiness;
  reason: string | null;
}

export type CountedPage<T, K extends string> = Page<T> & { counts: Partial<Record<K, number>> };

export const queueInvitations = (target: { batchId: string } | { registryIds: string[] }) =>
  apiPost<{ queued: number; skipped: number }>('/api/admin/registry/invitations', target);

export const processInvitations = () =>
  apiPost<{ claimed: number; sent: number; failed: number; superseded: number }>('/api/admin/registry/invitations/process', {});

export const resendInvitation = (id: string) => apiPost(`/api/admin/registry/invitations/${id}/resend`, {});
export const revokeInvitation = (id: string, reason: string) => apiPost(`/api/admin/registry/invitations/${id}/revoke`, { reason });

export function fetchInvitations(options: { status?: InvitationStatus; query: string; limit: number; offset: number }) {
  const params = new URLSearchParams({ q: options.query, limit: String(options.limit), offset: String(options.offset) });
  if (options.status) params.set('status', options.status);
  return apiGet<CountedPage<Invitation, InvitationStatus>>(`/api/admin/registry/invitations?${params}`);
}

export function fetchApprovals(options: { readiness?: Readiness; limit: number; offset: number }) {
  const params = new URLSearchParams({ limit: String(options.limit), offset: String(options.offset) });
  if (options.readiness) params.set('readiness', options.readiness);
  return apiGet<CountedPage<ApprovalItem, Readiness>>(`/api/admin/registry/approvals?${params}`);
}

export const approveStudents = (registryIds: string[], reason: string) =>
  apiPost<{ approved: number; skipped: { registry_id: string; reason: string }[] }>('/api/admin/registry/approvals', { registryIds, reason });

// Corrections and semester reconciliation (sections 12.1, 14) ---------------------------------------------

export interface CorrectionRequest {
  id: string;
  registry_id: string;
  student_number: string;
  first_name: string;
  last_name: string;
  email: string;
  fields: string[];
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolution: string | null;
  created_at: string;
  resolved_at: string | null;
}

export const CORRECTION_FIELD_LABEL: Record<string, string> = {
  name: 'Name', student_number: 'Student number', email: 'Email', program: 'Program',
  year_level: 'Year level', block: 'Block', enrollment_status: 'Enrollment status',
};

export function fetchCorrections(status: CorrectionRequest['status'], limit: number, offset: number) {
  return apiGet<Page<CorrectionRequest> & { open: number }>(`/api/admin/registry/corrections?status=${status}&limit=${limit}&offset=${offset}`);
}

export const resolveCorrection = (id: string, outcome: 'resolved' | 'dismissed', note: string) =>
  apiPost(`/api/admin/registry/corrections/${id}/resolve`, { outcome, note });

export type AccessGap = 'missing' | 'not_enrolled' | 'not_in_registry';

export const ACCESS_GAP: Record<AccessGap, { label: string; help: string }> = {
  missing: { label: 'Not on this roster', help: 'Registered before, but not in any confirmed roster for this term.' },
  not_enrolled: { label: 'Not enrolled', help: 'On this roster with a status other than enrolled.' },
  not_in_registry: { label: 'No registrar record', help: 'Approved before the registry existed and never matched to a roster.' },
};

export interface Reconciliation {
  term: AcademicTerm;
  confirmed_imports: number;
  pending_imports: number;
  enrolled: number;
  gap_counts: Partial<Record<AccessGap, number>>;
  gaps: { account_id: string; registry_id: string | null; gap: AccessGap; enrollment_status: string | null; student_number: string | null; name: string; email: string }[];
}

export const fetchReconciliation = (termId: string) => apiGet<Reconciliation>(`/api/admin/registry/terms/${termId}/reconciliation`);
export const confirmRosterComplete = (termId: string, reason: string) =>
  apiPost<{ term: AcademicTerm & { already_complete: boolean } }>(`/api/admin/registry/terms/${termId}/complete`, { reason });
export const endStudentAccess = (termId: string, accountIds: string[], reason: string) =>
  apiPost<{ ended: number; skipped: number }>(`/api/admin/registry/terms/${termId}/end-access`, { accountIds, reason });

// One student without a CSV (late enrollees) -------------------------------------------------------------
export interface StudentStatus extends RegistryStudent {
  invitation: Pick<Invitation, 'id' | 'status' | 'sent_at' | 'expires_at' | 'accepted_at' | 'attempts' | 'last_error'> | null;
  readiness: { readiness: Readiness | 'approved'; reason: string | null };
}

export type StudentLookup =
  | { result: 'found'; student: StudentStatus }
  | { result: 'conflict'; reason: string }
  | { result: 'not_found'; existing_account: boolean; current_term: AcademicTerm | null };

export interface NewStudent {
  studentNumber: string; firstName: string; middleName?: string; lastName: string; email: string;
  programCode: string; yearLevel: number; blockCode?: string; enrollmentConfirmed: true;
}

export type InviteStudentResult =
  | { result: 'added' | 'updated' | 'already_added'; invitation_queued: boolean; student: StudentStatus }
  | { result: 'held'; classification: RowClassification; issues: string[] };

export function lookupStudent(studentNumber: string, email: string) {
  const params = new URLSearchParams({ studentNumber, email });
  return apiGet<StudentLookup>(`/api/admin/registry/students/lookup?${params}`);
}

export const inviteStudent = (student: NewStudent) => apiPost<InviteStudentResult>('/api/admin/registry/students/invite', student);

// Class rosters (gap G-01) ---------------------------------------------------------------------------------
// Who teaches which class, and which students are in it, for one term. Room changes reach exactly these
// students. The file is previewed first; applying sends the same file with the preview's fingerprint.

export type ClassRowStatus = 'ready' | 'duplicate' | 'unknown_student' | 'not_enrolled' | 'no_account'
  | 'invalid' | 'unknown_room' | 'unknown_faculty' | 'conflict';

/** blocks: the file cannot be applied until the row is fixed. Skipped rows still create the class. */
export const CLASS_ROW_STATUS: Record<ClassRowStatus, { label: string; tone: StatusTone; blocks: boolean }> = {
  ready: { label: 'Ready', tone: 'success', blocks: false },
  duplicate: { label: 'Repeated row', tone: 'muted', blocks: false },
  unknown_student: { label: 'Not in the registry', tone: 'warning', blocks: false },
  not_enrolled: { label: 'Not enrolled this term', tone: 'warning', blocks: false },
  no_account: { label: 'No account yet', tone: 'muted', blocks: false },
  invalid: { label: 'Invalid', tone: 'error', blocks: true },
  unknown_room: { label: 'Unknown room', tone: 'error', blocks: true },
  unknown_faculty: { label: 'Unknown faculty', tone: 'error', blocks: true },
  conflict: { label: 'Rows disagree', tone: 'error', blocks: true },
};

export interface ClassRosterTerm { id: string; label: string; code: string }

export interface ClassRosterClass {
  subject_code: string;
  section_code: string;
  subject_title: string;
  faculty_name: string | null;
  room: string | null;
  days: string;
  starts_at: string;
  ends_at: string;
  students: number;
  existing: boolean;
}

export interface ClassRosterProblem {
  row_number: number;
  status: Exclude<ClassRowStatus, 'ready'>;
  message: string;
  subject_code: string;
  section_code: string;
  student_number: string;
}

export interface ClassRosterResult {
  applied: boolean;
  importId: string | null;
  term: ClassRosterTerm;
  fileName: string;
  sha256: string;
  rows: number;
  ready: number;
  blocking: number;
  skipped: number;
  enrolled: number;
  dropped: number;
  byStatus: Partial<Record<ClassRowStatus, number>>;
  classes: ClassRosterClass[];
  problems: ClassRosterProblem[];
}

/** A class saved for the term, as the overview lists it. */
export interface TermClass {
  id: string;
  subject_code: string;
  section_code: string;
  subject_title: string;
  faculty_name: string | null;
  room: string | null;
  days: string | null;
  starts_at: string | null;
  ends_at: string | null;
  students: number;
}

export interface ClassRosterOverview {
  term: ClassRosterTerm;
  classes: number;
  faculty: number;
  enrollments: number;
  imports: { id: string; file_name: string; imported_at: string; imported_by: string | null; rows: number; classes: number;
    enrolled: number; dropped: number; skipped: number }[];
  /** Absent until database update 202612060001 is applied. */
  class_list?: TermClass[];
}

export const fetchClassRosters = (termId: string) =>
  apiGet<ClassRosterOverview>(`/api/admin/registry/class-rosters?termId=${encodeURIComponent(termId)}`);

/** Returns the file's text too, so the same content can be applied after the preview. */
export async function previewClassRoster(termId: string, file: PickedFile) {
  const csv = await readCsvText(file);
  const response = await apiPost<{ result: ClassRosterResult; ignoredColumns: string[] }>(
    '/api/admin/registry/class-rosters/preview', { termId, fileName: file.name, csv });
  return { ...response, csv };
}

export const applyClassRoster = (input: { termId: string; fileName: string; csv: string; sha256: string }) =>
  apiPost<{ result: ClassRosterResult; ignoredColumns: string[] }>('/api/admin/registry/class-rosters/apply', input);

/** Archives a cancelled or mistaken class and ends its enrollments (Admin1). Importing it again restores it. */
export const removeTermClass = (classId: string, reason: string) =>
  apiPost<{ id: string; subject_code: string; section_code: string; removed: boolean; enrollments_ended: number }>(
    `/api/admin/registry/class-rosters/classes/${encodeURIComponent(classId)}/remove`, { reason });

export const downloadClassTemplate = () =>
  apiDownload('/api/admin/registry/class-rosters/template.csv', 'cas-class-roster-template.csv');
