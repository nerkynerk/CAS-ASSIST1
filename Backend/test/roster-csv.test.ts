import { describe, expect, it } from 'vitest';

import {
  CLASS_ROSTER_TEMPLATE, csvCell, parseClassRosterCsv, parseRosterCsv, RosterFileError, ROSTER_TEMPLATE, toCsv,
} from '../src/services/roster-csv.js';

const HEADER = 'student_number,first_name,middle_name,last_name,institutional_email,program_code,year_level,block_code,academic_year,semester,enrollment_status';

describe('registrar roster CSV', () => {
  it('parses quoted values, CRLF line ends, a byte-order mark and blank lines', () => {
    const csv = `﻿${HEADER}\r\n`
      + '26-10001-001,Ana,,"Dela Cruz, Jr.",ana@neu.edu.ph,BSPSY,1,A,2026-2027,1,enrolled\r\n'
      + '\r\n'
      + '26-10002-002,"Ben ""B""",M,Reyes,ben@neu.edu.ph,BSPSY,2,,,,enrolled\r\n';
    const parsed = parseRosterCsv(csv);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({ row_number: 2, last_name: 'Dela Cruz, Jr.', block_code: 'A', semester: '1' });
    expect(parsed.rows[1]).toMatchObject({ row_number: 4, first_name: 'Ben "B"', block_code: '' });
    expect(parsed.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.ignoredColumns).toEqual([]);
  });

  it('accepts optional columns being absent and reports columns it ignores', () => {
    const parsed = parseRosterCsv(
      'Student Number,First Name,Last Name,Institutional Email,Program Code,Year Level,Enrollment Status,Role\n'
      + '26-10001-001,Ana,Cruz,ana@neu.edu.ph,BSPSY,1,enrolled,super_admin\n',
    );
    expect(parsed.rows[0]).toMatchObject({ student_number: '26-10001-001', middle_name: '', academic_year: '' });
    expect(parsed.rows[0]).not.toHaveProperty('role');
    expect(parsed.ignoredColumns).toEqual(['role']);
  });

  it('gives the same fingerprint to the same content', () => {
    const csv = `${HEADER}\n26-10001-001,Ana,,Cruz,ana@neu.edu.ph,BSPSY,1,A,,,enrolled\n`;
    expect(parseRosterCsv(csv).sha256).toBe(parseRosterCsv(`﻿${csv}`).sha256);
    expect(parseRosterCsv(csv).sha256).not.toBe(parseRosterCsv(csv.replace('Ana', 'Anna')).sha256);
  });

  it('rejects files with structural problems', () => {
    const fails = (csv: string, message: RegExp) => {
      expect(() => parseRosterCsv(csv)).toThrow(RosterFileError);
      expect(() => parseRosterCsv(csv)).toThrow(message);
    };
    fails('', /empty/);
    fails(`${HEADER}\n`, /no students/);
    fails('student_number,first_name\n1,2\n', /Missing required columns: last_name, institutional_email/);
    fails(`${HEADER},first_name\n`, /appears more than once/);
    fails(`${HEADER}\n26-10001-001,Ana,,Cruz,ana@neu.edu.ph,BSPSY,1\n`, /Line 2 does not have 11 values/);
    fails(`${HEADER}\n"26-10001-001,Ana\n`, /never closed/);
    fails(`${HEADER}\n26-1�,Ana,,Cruz,a@neu.edu.ph,X,1,,,,enrolled\n`, /CSV UTF-8/);
    const tooMany = `${HEADER}\n${'1,a,,b,c@neu.edu.ph,X,1,,,,enrolled\n'.repeat(5001)}`;
    fails(tooMany, /limit is 5,000/);
  });

  it('writes spreadsheet cells that cannot run as formulas', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(toCsv(['a', 'b'], [[1, null]])).toBe('a,b\r\n1,\r\n');
    expect(ROSTER_TEMPLATE.trim()).toBe(HEADER);
  });
});

describe('class roster CSV (G-01)', () => {
  const CLASS_HEADER = 'subject_code,subject_title,section_code,block_code,faculty_email,days,start_time,end_time,room,student_number';

  it('reads one row per student per class, with block and room optional', () => {
    const parsed = parseClassRosterCsv(
      'Subject Code,Subject Title,Section Code,Faculty Email,Days,Start Time,End Time,Student Number,Grade\n'
      + 'PSY 101,"Psychology, General",A,teacher@neu.edu.ph,MWF,09:00,10:00,26-10001-001,1.0\n'
      + 'PSY 101,"Psychology, General",A,teacher@neu.edu.ph,MWF,09:00,10:00,26-10002-002,\n',
    );
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({ row_number: 2, subject_title: 'Psychology, General', block_code: '', room: '', student_number: '26-10001-001' });
    expect(parsed.rows[0]).not.toHaveProperty('grade');
    expect(parsed.ignoredColumns).toEqual(['grade']);
  });

  it('explains structural problems in terms of rows', () => {
    expect(() => parseClassRosterCsv(`${CLASS_HEADER}\n`)).toThrow(/header but no rows/);
    expect(() => parseClassRosterCsv('subject_code,student_number\nPSY 101,1\n'))
      .toThrow(/Missing required columns: subject_title, section_code, faculty_email, days, start_time, end_time/);
    const tooMany = `${CLASS_HEADER}\n${'PSY 101,T,A,,t@neu.edu.ph,MWF,09:00,10:00,,1\n'.repeat(5001)}`;
    expect(() => parseClassRosterCsv(tooMany)).toThrow(RosterFileError);
    expect(() => parseClassRosterCsv(tooMany)).toThrow(/5,001 rows; the limit is 5,000/);
    expect(CLASS_ROSTER_TEMPLATE.trim()).toBe(CLASS_HEADER);
  });
});
