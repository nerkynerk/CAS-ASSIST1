import { createHash } from 'node:crypto';

/**
 * Registrar roster and class roster CSV handling (specification section 10,
 * gap G-01). This module only checks each file's structure; the database
 * validates and classifies every value, so the rules live in one place
 * whatever calls them.
 */

export const ROSTER_COLUMNS = [
  'student_number', 'first_name', 'middle_name', 'last_name', 'institutional_email',
  'program_code', 'year_level', 'block_code', 'academic_year', 'semester', 'enrollment_status',
] as const;
export type RosterColumn = (typeof ROSTER_COLUMNS)[number];

/** academic_year and semester may come from the selected term instead of the file. */
export const REQUIRED_COLUMNS: readonly RosterColumn[] = [
  'student_number', 'first_name', 'last_name', 'institutional_email', 'program_code', 'year_level', 'enrollment_status',
];

export const MAX_ROSTER_ROWS = 5000;
export const MAX_ROSTER_CHARACTERS = 900_000;
const MAX_FIELD_LENGTH = 200;

export type CsvRow<C extends string> = { row_number: number } & Record<C, string>;
export type RosterRow = CsvRow<RosterColumn>;

export interface ParsedCsv<C extends string> {
  rows: CsvRow<C>[];
  sha256: string;
  ignoredColumns: string[];
}
export type ParsedRoster = ParsedCsv<RosterColumn>;

/** One row per student per class. Classes are grouped by subject code and section. */
export const CLASS_ROSTER_COLUMNS = [
  'subject_code', 'subject_title', 'section_code', 'block_code', 'faculty_email', 'days', 'start_time', 'end_time',
  'room', 'student_number',
] as const;
export type ClassRosterColumn = (typeof CLASS_ROSTER_COLUMNS)[number];
export const CLASS_ROSTER_REQUIRED_COLUMNS: readonly ClassRosterColumn[] = [
  'subject_code', 'subject_title', 'section_code', 'faculty_email', 'days', 'start_time', 'end_time', 'student_number',
];
export type ParsedClassRoster = ParsedCsv<ClassRosterColumn>;

interface TableSpec<C extends string> {
  columns: readonly C[];
  required: readonly C[];
  /** What one data row is, in messages: "students" or "rows". */
  unit: string;
  tooLarge: string;
}

export class RosterFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RosterFileError';
  }
}

/** RFC 4180 records: quoted fields, doubled quotes, CRLF or LF line ends. */
function readRecords(text: string): { fields: string[]; line: number }[] {
  const records: { fields: string[]; line: number }[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let recordLine = 1;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else {
        if (char === '\n') line += 1;
        field += char;
      }
      continue;
    }
    if (char === '"' && field === '') quoted = true;
    else if (char === ',') { fields.push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      fields.push(field);
      records.push({ fields, line: recordLine });
      fields = [];
      field = '';
      line += 1;
      recordLine = line;
    } else field += char;
  }
  if (quoted) throw new RosterFileError('A quoted value is never closed. Check the file was saved as CSV.');
  if (field !== '' || fields.length) {
    fields.push(field);
    records.push({ fields, line: recordLine });
  }
  // Blank lines carry no data.
  return records.filter(record => record.fields.some(value => value.trim() !== ''));
}

function headerName(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function parseTable<C extends string>(input: string, spec: TableSpec<C>): ParsedCsv<C> {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  if (!text.trim()) throw new RosterFileError('The file is empty.');
  if (text.length > MAX_ROSTER_CHARACTERS) throw new RosterFileError(`The file is too large. ${spec.tooLarge}`);
  if (text.includes('\u0000') || text.includes('�')) {
    throw new RosterFileError('The file is not readable text. Save it from the spreadsheet as "CSV UTF-8" and try again.');
  }

  const [header, ...records] = readRecords(text);
  if (!header) throw new RosterFileError('The file is empty.');
  const columns = header.fields.map(headerName);
  const duplicateColumn = columns.find((column, index) => column && columns.indexOf(column) !== index);
  if (duplicateColumn) throw new RosterFileError(`The column "${duplicateColumn}" appears more than once.`);
  const missing = spec.required.filter(column => !columns.includes(column));
  if (missing.length) throw new RosterFileError(`Missing required columns: ${missing.join(', ')}.`);
  if (!records.length) throw new RosterFileError(`The file has a header but no ${spec.unit}.`);
  if (records.length > MAX_ROSTER_ROWS) {
    throw new RosterFileError(`The file has ${records.length.toLocaleString('en-US')} ${spec.unit}; the limit is 5,000 per file.`);
  }

  const malformed = records.filter(record => record.fields.length !== columns.length);
  if (malformed.length) {
    const lines = malformed.slice(0, 5).map(record => record.line).join(', ');
    throw new RosterFileError(
      `${malformed.length === 1 ? 'Line' : 'Lines'} ${lines}${malformed.length > 5 ? ' and others' : ''} `
      + `${malformed.length === 1 ? 'does' : 'do'} not have ${columns.length} values like the header.`,
    );
  }

  const known = new Set<string>(spec.columns);
  const rows = records.map(record => {
    const row = { row_number: record.line } as CsvRow<C>;
    for (const column of spec.columns) (row as Record<C, string>)[column] = '';
    columns.forEach((column, index) => {
      if (known.has(column)) (row as Record<C, string>)[column as C] = (record.fields[index] ?? '').trim().slice(0, MAX_FIELD_LENGTH);
    });
    return row;
  });

  return {
    rows,
    sha256: createHash('sha256').update(text, 'utf8').digest('hex'),
    ignoredColumns: columns.filter(column => column && !known.has(column)),
  };
}

export function parseRosterCsv(input: string): ParsedRoster {
  return parseTable(input, {
    columns: ROSTER_COLUMNS, required: REQUIRED_COLUMNS, unit: 'students',
    tooLarge: 'Split the roster into files of at most 5,000 students.',
  });
}

export function parseClassRosterCsv(input: string): ParsedClassRoster {
  return parseTable(input, {
    columns: CLASS_ROSTER_COLUMNS, required: CLASS_ROSTER_REQUIRED_COLUMNS, unit: 'rows',
    tooLarge: 'Split it into files of at most 5,000 rows.',
  });
}

/** A spreadsheet cell that cannot be interpreted as a formula. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: readonly string[], rows: readonly unknown[][]): string {
  return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export const ROSTER_TEMPLATE = toCsv(ROSTER_COLUMNS, []);
export const CLASS_ROSTER_TEMPLATE = toCsv(CLASS_ROSTER_COLUMNS, []);
