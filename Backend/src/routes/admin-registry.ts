import { Router, type Request, type Response } from 'express';
import type { PostgrestError } from '@supabase/supabase-js';
import { z } from 'zod';

import { AdminAuthorizationError, authorizeAdminAction, type AdminAction } from '../middleware/admin-authority.js';
import { allowRoles, requireAuth, requireVerifiedCas } from '../middleware/auth.js';
import { config } from '../config.js';
import { deliverInvitations, invitationDeliveryConfigured } from '../services/invitations.js';
import { deliverRecentNotifications } from '../services/push-dispatcher.js';
import {
  CLASS_ROSTER_TEMPLATE, parseClassRosterCsv, parseRosterCsv, ROSTER_TEMPLATE, RosterFileError, toCsv,
} from '../services/roster-csv.js';
import { adminSupabase } from '../supabase.js';

/**
 * Registrar-verified Student Registry (specification sections 8-10).
 *
 * Reads are open to Admin1 and Admin2. Terms and roster imports are Admin1 only:
 * authorizeAdminAction('manage_registry') decides from a fresh identity lookup,
 * and every database function re-checks the authority before writing.
 *
 * POST /imports parses and previews a roster; nothing in the registry changes
 * until POST /imports/:id/confirm, which re-validates every row.
 *
 * Class rosters (who teaches which class, and who is in it) follow the same
 * preview-then-apply pattern, but nothing is staged: /class-rosters/apply sends
 * the same file again with the fingerprint shown in the preview.
 */
export const adminRegistryRouter = Router();
adminRegistryRouter.use(requireAuth, requireVerifiedCas, allowRoles('super_admin'));

const DATABASE_STATUS: Record<string, number> = { '42501': 403, '55000': 409, P0002: 404, '22023': 400 };
const uuid = z.uuid();
const page = (fallback: number, max: number) => z.coerce.number().int().min(1).max(max).default(fallback);
const offset = z.coerce.number().int().min(0).max(1_000_000).default(0);
const CLASSIFICATIONS = ['new', 'matched', 'update', 'duplicate', 'invalid', 'conflict', 'ineligible', 'review'] as const;
const NOT_APPLIED = new Set(['duplicate', 'invalid', 'conflict', 'ineligible', 'review']);

const REGISTRY_UNAVAILABLE = 'The Student Registry is not available until the database update is applied.';

function sendDatabaseError(res: Response, error: PostgrestError, unavailable = REGISTRY_UNAVAILABLE): boolean {
  if (error.code === 'PGRST202' || error.code === '42883') {
    res.status(503).json({ error: unavailable });
    return true;
  }
  const status = error.code ? DATABASE_STATUS[error.code] : undefined;
  if (!status) return false;
  res.status(status).json({ error: status === 403 ? 'Only the primary administrator can do this.' : error.message });
  return true;
}

async function authorize(req: Request, res: Response, action: AdminAction) {
  try {
    return await authorizeAdminAction(req, action);
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      res.status(error.status).json({ error: error.message });
      return null;
    }
    throw error;
  }
}

/** Calls a registry function as the freshly authorised actor. */
async function call(res: Response, name: string, args: Record<string, unknown>, unavailable?: string) {
  const { data, error } = await adminSupabase.rpc(name, args);
  if (error) {
    if (sendDatabaseError(res, error, unavailable)) return undefined;
    throw error;
  }
  return data as Record<string, unknown>;
}

function send(res: Response, data: unknown) {
  res.set('Cache-Control', 'no-store').json(data);
}

adminRegistryRouter.get('/overview', async (req, res) => {
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_overview', { p_actor_id: context.actor_id });
  if (data) {
    send(res, { ...data, invitation_delivery: { configured: invitationDeliveryConfigured, daily_limit: config.INVITE_DAILY_LIMIT ?? null } });
  }
});

const termSchema = z.strictObject({
  academicYear: z.string().trim().regex(/^\d{4}-\d{4}$/, 'Enter the academic year as YYYY-YYYY'),
  semester: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  startsOn: z.iso.date().nullable().optional(),
  endsOn: z.iso.date().nullable().optional(),
  makeCurrent: z.boolean().default(false),
});

adminRegistryRouter.post('/terms', async (req, res) => {
  const input = termSchema.parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_save_term', {
    p_actor_id: context.actor_id,
    p_academic_year: input.academicYear,
    p_semester: input.semester,
    p_starts_on: input.startsOn ?? null,
    p_ends_on: input.endsOn ?? null,
    p_make_current: input.makeCurrent,
  });
  if (data) send(res, { term: data });
});

adminRegistryRouter.get('/template.csv', async (req, res) => {
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="cas-roster-template.csv"',
    'Cache-Control': 'no-store',
  }).send(ROSTER_TEMPLATE);
});

const importSchema = z.strictObject({
  termId: uuid,
  fileName: z.string().trim().min(1).max(200),
  csv: z.string().min(1),
});

adminRegistryRouter.post('/imports', async (req, res) => {
  const input = importSchema.parse(req.body);
  if (!/\.csv$/i.test(input.fileName)) {
    res.status(400).json({ error: 'Upload the roster as a .csv file.' });
    return;
  }
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  let parsed;
  try {
    parsed = parseRosterCsv(input.csv);
  } catch (error) {
    if (error instanceof RosterFileError) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
  const data = await call(res, 'registry_stage_import', {
    p_actor_id: context.actor_id,
    p_term_id: input.termId,
    p_file_name: input.fileName,
    p_file_sha256: parsed.sha256,
    p_rows: parsed.rows,
  });
  if (data) send(res, { import: data, ignoredColumns: parsed.ignoredColumns });
});

adminRegistryRouter.get('/imports', async (req, res) => {
  const query = z.object({ limit: page(20, 100), offset }).parse(req.query);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_list_imports', {
    p_actor_id: context.actor_id, p_limit: query.limit, p_offset: query.offset,
  });
  if (data) send(res, data);
});

adminRegistryRouter.get('/imports/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const query = z.object({
    classification: z.enum(CLASSIFICATIONS).optional(),
    limit: page(50, 200),
    offset,
  }).parse(req.query);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_get_import', {
    p_actor_id: context.actor_id, p_batch_id: id, p_classification: query.classification ?? null,
    p_limit: query.limit, p_offset: query.offset,
  });
  if (data) send(res, data);
});

for (const decision of ['confirm', 'cancel'] as const) {
  adminRegistryRouter.post(`/imports/:id/${decision}`, async (req, res) => {
    const id = uuid.parse(req.params.id);
    const context = await authorize(req, res, 'manage_registry');
    if (!context) return;
    const data = await call(res, `registry_${decision}_import`, { p_actor_id: context.actor_id, p_batch_id: id });
    if (data) send(res, { import: data });
  });
}

// Class rosters (gap G-01) ------------------------------------------------------------------------------
// One row per student per class for a registry term. The database matches faculty by verified email,
// rooms against the room list, and students through the registry; a faculty room change then reaches
// exactly the enrolled students.
const CLASS_ROSTERS_UNAVAILABLE = 'Class rosters are not available until the database update is applied.';
const CLASS_REMOVAL_UNAVAILABLE = 'Removing classes is not available until the database update is applied.';

const classRosterSchema = importSchema.extend({
  sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});

function parseClassRosterUpload(res: Response, input: z.infer<typeof classRosterSchema>) {
  if (!/.csv$/i.test(input.fileName)) {
    res.status(400).json({ error: 'Upload the class roster as a .csv file.' });
    return null;
  }
  try {
    return parseClassRosterCsv(input.csv);
  } catch (error) {
    if (error instanceof RosterFileError) {
      res.status(400).json({ error: error.message });
      return null;
    }
    throw error;
  }
}

adminRegistryRouter.get('/class-rosters/template.csv', async (req, res) => {
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="cas-class-roster-template.csv"',
    'Cache-Control': 'no-store',
  }).send(CLASS_ROSTER_TEMPLATE);
});

adminRegistryRouter.get('/class-rosters', async (req, res) => {
  const query = z.object({ termId: uuid }).parse(req.query);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'class_roster_overview', { p_actor_id: context.actor_id, p_term_id: query.termId }, CLASS_ROSTERS_UNAVAILABLE);
  if (data) send(res, data);
});

/** Archives a cancelled or mistaken class and ends its enrollments. Importing the class again restores it. */
adminRegistryRouter.post('/class-rosters/classes/:id/remove', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.strictObject({ reason: z.string().trim().min(5).max(500) }).parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'class_roster_remove_class', {
    p_actor_id: context.actor_id, p_assignment_id: id, p_reason: input.reason,
  }, CLASS_REMOVAL_UNAVAILABLE);
  if (data) send(res, data);
});

for (const step of ['preview', 'apply'] as const) {
  adminRegistryRouter.post(`/class-rosters/${step}`, async (req, res) => {
    const input = classRosterSchema.parse(req.body);
    if (step === 'apply' && !input.sha256) {
      res.status(400).json({ error: 'Preview the file before applying it.' });
      return;
    }
    const context = await authorize(req, res, 'manage_registry');
    if (!context) return;
    const parsed = parseClassRosterUpload(res, input);
    if (!parsed) return;
    if (step === 'apply' && parsed.sha256 !== input.sha256) {
      res.status(409).json({ error: 'The file changed after the preview. Preview it again before applying.' });
      return;
    }
    const data = await call(res, 'class_roster_import', {
      p_actor_id: context.actor_id,
      p_term_id: input.termId,
      p_file_name: input.fileName,
      p_file_sha256: parsed.sha256,
      p_rows: parsed.rows,
      p_apply: step === 'apply',
    }, CLASS_ROSTERS_UNAVAILABLE);
    if (data) send(res, { result: data, ignoredColumns: parsed.ignoredColumns });
  });
}

interface ImportRow {
  row_number: number; student_number: string; first_name: string; middle_name: string; last_name: string;
  institutional_email: string; program_code: string; year_level: string; block_code: string;
  enrollment_status: string; classification: string; issues: string[];
}

/** Rows that were not applied, with reasons, for correction in a spreadsheet. */
adminRegistryRouter.get('/imports/:id/issues.csv', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_get_import', {
    p_actor_id: context.actor_id, p_batch_id: id, p_classification: null, p_limit: 5000, p_offset: 0,
  });
  if (!data) return;
  const items = ((data.rows as { items?: ImportRow[] } | undefined)?.items ?? [])
    .filter(row => NOT_APPLIED.has(row.classification));
  const csv = toCsv(
    ['line', 'result', 'reasons', 'student_number', 'first_name', 'middle_name', 'last_name', 'institutional_email',
      'program_code', 'year_level', 'block_code', 'enrollment_status'],
    items.map(row => [row.row_number, row.classification, row.issues.join('; '), row.student_number, row.first_name,
      row.middle_name, row.last_name, row.institutional_email, row.program_code, row.year_level, row.block_code,
      row.enrollment_status]),
  );
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="roster-issues-${id.slice(0, 8)}.csv"`,
    'Cache-Control': 'no-store',
  }).send(`﻿${csv}`);
});

adminRegistryRouter.get('/students', async (req, res) => {
  const query = z.object({
    q: z.string().trim().max(120).default(''),
    termId: uuid.optional(),
    limit: page(25, 100),
    offset,
  }).parse(req.query);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_search_students', {
    p_actor_id: context.actor_id, p_query: query.q, p_term_id: query.termId ?? null,
    p_limit: query.limit, p_offset: query.offset,
  });
  if (data) send(res, data);
});

// One student without a CSV (late enrollees) ------------------------------------------------------------
// The database stages the entry as a one-row roster batch, so the roster's matching, linking and
// enrollment rules decide the outcome; a later CSV listing the same student matches this record.
const lookupSchema = z.object({
  studentNumber: z.string().trim().min(1, 'Enter the student number').max(24),
  email: z.string().trim().min(1, 'Enter the institutional email').max(254),
});

adminRegistryRouter.get('/students/lookup', async (req, res) => {
  const query = lookupSchema.parse(req.query);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_lookup_student', {
    p_actor_id: context.actor_id, p_student_number: query.studentNumber, p_email: query.email,
  });
  if (data) send(res, data);
});

/** Field checks mirror the roster's; the database re-validates every field with the roster rules. */
const studentSchema = z.strictObject({
  studentNumber: z.string().trim().regex(/^[0-9-]{5,24}$/, 'Student number must be 5 to 24 digits and dashes'),
  firstName: z.string().trim().min(1, 'First name is missing').max(80),
  middleName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().min(1, 'Last name is missing').max(80),
  email: z.string().trim().toLowerCase().max(254).regex(/^[^@\s]+@neu\.edu\.ph$/, 'Email must be an @neu.edu.ph address'),
  programCode: z.string().trim().toUpperCase().min(1, 'Choose a program').max(40),
  yearLevel: z.coerce.number().int().min(1).max(8),
  blockCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{0,20}$/, 'Block code may only contain letters, numbers and dashes').optional(),
  enrollmentConfirmed: z.literal(true, { error: 'Confirm that the Registrar enrollment was checked' }),
});

adminRegistryRouter.post('/students/invite', async (req, res) => {
  const input = studentSchema.parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_invite_student', {
    p_actor_id: context.actor_id,
    p_student: {
      student_number: input.studentNumber, first_name: input.firstName, middle_name: input.middleName ?? '',
      last_name: input.lastName, institutional_email: input.email, program_code: input.programCode,
      year_level: String(input.yearLevel), block_code: input.blockCode ?? '',
    },
    p_enrollment_confirmed: input.enrollmentConfirmed,
  });
  if (data) send(res, data);
});

// Invitations (section 11) -----------------------------------------------------------------------
const INVITATION_STATUSES = ['queued', 'sending', 'sent', 'failed', 'accepted', 'expired', 'revoked'] as const;
const PROCESS_BATCH = 20;

const queueSchema = z.strictObject({
  registryIds: z.array(uuid).min(1).max(1000).optional(),
  batchId: uuid.optional(),
}).refine(value => value.registryIds || value.batchId, { message: 'Choose students or a roster import' });

adminRegistryRouter.post('/invitations', async (req, res) => {
  const input = queueSchema.parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_queue_invitations', {
    p_actor_id: context.actor_id, p_registry_ids: input.registryIds ?? null, p_batch_id: input.batchId ?? null,
  });
  if (data) send(res, data);
});

adminRegistryRouter.get('/invitations', async (req, res) => {
  const query = z.object({
    status: z.enum(INVITATION_STATUSES).optional(),
    q: z.string().trim().max(120).default(''),
    limit: page(25, 100),
    offset,
  }).parse(req.query);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_list_invitations', {
    p_actor_id: context.actor_id, p_status: query.status ?? null, p_query: query.q, p_limit: query.limit, p_offset: query.offset,
  });
  if (data) send(res, data);
});

/** Sends the next few queued invitations. The portal calls this repeatedly while a batch is going out. */
adminRegistryRouter.post('/invitations/process', async (req, res) => {
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  if (!invitationDeliveryConfigured) {
    res.status(503).json({ error: 'Invitation email is not set up yet. Invitations stay queued until it is.' });
    return;
  }
  send(res, await deliverInvitations(PROCESS_BATCH));
});

adminRegistryRouter.post('/invitations/:id/resend', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_resend_invitation', { p_actor_id: context.actor_id, p_invitation_id: id });
  if (data) send(res, data);
});

adminRegistryRouter.post('/invitations/:id/revoke', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.strictObject({ reason: z.string().trim().min(5).max(500) }).parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_revoke_invitation', { p_actor_id: context.actor_id, p_invitation_id: id, p_reason: input.reason });
  if (data) send(res, data);
});

// Cross-check and approval (section 13) ---------------------------------------------------------------
const READINESS = ['ready', 'awaiting_profile', 'awaiting_email_verification', 'identity_conflict',
  'enrollment_conflict', 'invalid_membership', 'manual_review'] as const;

adminRegistryRouter.get('/approvals', async (req, res) => {
  const query = z.object({ readiness: z.enum(READINESS).optional(), limit: page(25, 200), offset }).parse(req.query);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_approval_queue', {
    p_actor_id: context.actor_id, p_readiness: query.readiness ?? null, p_limit: query.limit, p_offset: query.offset,
  });
  if (data) send(res, data);
});

adminRegistryRouter.post('/approvals', async (req, res) => {
  const input = z.strictObject({
    registryIds: z.array(uuid).min(1).max(500),
    reason: z.string().trim().min(5).max(500),
  }).parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_approve_students', {
    p_actor_id: context.actor_id, p_registry_ids: input.registryIds, p_reason: input.reason,
  });
  if (!data) return;
  await deliverRecentNotifications();
  send(res, data);
});

// Registrar corrections and semester reconciliation (sections 12.1, 14) ---------------------------------
adminRegistryRouter.get('/corrections', async (req, res) => {
  const query = z.object({ status: z.enum(['open', 'resolved', 'dismissed']).default('open'), limit: page(25, 100), offset }).parse(req.query);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_list_corrections', {
    p_actor_id: context.actor_id, p_status: query.status, p_limit: query.limit, p_offset: query.offset,
  });
  if (data) send(res, data);
});

adminRegistryRouter.post('/corrections/:id/resolve', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.strictObject({ outcome: z.enum(['resolved', 'dismissed']), note: z.string().trim().min(5).max(1000) }).parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_resolve_correction', {
    p_actor_id: context.actor_id, p_request_id: id, p_outcome: input.outcome, p_note: input.note,
  });
  if (!data) return;
  await deliverRecentNotifications();
  send(res, data);
});

adminRegistryRouter.get('/terms/:id/reconciliation', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const context = await authorize(req, res, 'ordinary_admin');
  if (!context) return;
  const data = await call(res, 'registry_term_reconciliation', { p_actor_id: context.actor_id, p_term_id: id, p_limit: 500 });
  if (data) send(res, data);
});

/** Confirms the term's roster is complete. Needed before access can end for students missing from it. */
adminRegistryRouter.post('/terms/:id/complete', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.strictObject({ reason: z.string().trim().min(5).max(500) }).parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_confirm_roster_complete', { p_actor_id: context.actor_id, p_term_id: id, p_reason: input.reason });
  if (data) send(res, { term: data });
});

adminRegistryRouter.post('/terms/:id/end-access', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.strictObject({ accountIds: z.array(uuid).min(1).max(1000), reason: z.string().trim().min(5).max(500) }).parse(req.body);
  const context = await authorize(req, res, 'manage_registry');
  if (!context) return;
  const data = await call(res, 'registry_end_student_access', {
    p_actor_id: context.actor_id, p_term_id: id, p_account_ids: input.accountIds, p_reason: input.reason,
  });
  if (!data) return;
  await deliverRecentNotifications();
  send(res, data);
});
