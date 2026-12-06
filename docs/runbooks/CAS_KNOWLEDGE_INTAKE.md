# Loading official CAS knowledge into the assistant (G-04)

**Who does this:**
- the project owner, with the CAS office;
- a super administrator enters the documents in the app.

**Why:** research objective 4 and PRD FR-10 and FR-20 call for an assistant grounded in approved CAS handbooks, memos and procedures. The ethics section of the paper (§3.13 item 4, p. 97) says the assistant answers "exclusively" from verified CAS handbook content.

Today the assistant answers from 27 **provisional reference** documents written for the capstone, plus 8 guides to the app itself. Students see "General guidance, not yet confirmed by the CAS office". Nothing in the software has to change: the knowledge base already supports official sources and records who approved each one.

**Important:** the development team must not write official policy. Only text the CAS office supplies or confirms may be marked as a CAS handbook, CAS memo or office procedure.

---

## 1. What to ask the CAS office for

Ask for the current version of each source below, as text or a PDF the team can copy text from. Ask also for:
- the effective date or memo number;
- the name and position of the person confirming it may be used.

Each row is a provisional document the official text would replace.

| Topic the assistant covers today | Provisional document | Likely official source |
|---|---|---|
| Academic standing, probation, retention | `academic-standing-and-retention.md` | Student handbook |
| Adding, dropping, changing subjects or sections | `adding-dropping-changing-subjects.md` | Handbook or Registrar procedure |
| Advising for irregular students and back subjects | `advising-for-irregular-students.md` | CAS advising procedure |
| Attendance, absences, tardiness | `attendance-and-absences.md` | Student handbook |
| Authorization letters and representatives | `authorization-and-representatives.md` | Registrar or CAS procedure |
| Class schedules and room changes | `class-schedules-and-room-changes.md` | CAS memo |
| Clearance | `clearance.md` | Handbook or clearance memo |
| Cross-enrollment | `cross-enrollment.md` | Handbook or Registrar procedure |
| Personal data in CAS Assist | `data-privacy.md` | NEU privacy notice, plus the team's description of the app |
| Requesting documents and certifications | `document-requests-overview.md` | Registrar procedure |
| Enrollment steps | `enrollment-steps.md` | Enrollment memo for the term |
| Examinations, special exams, permits | `examinations-and-special-exams.md` | Handbook or exam memo |
| Consulting instructors | `faculty-consultation.md` | CAS memo on consultation hours |
| Grade concerns and appeals | `grade-concerns-and-appeals.md` | Student handbook |
| Grading system | `grading-system.md` | Student handbook |
| Applying for graduation | `graduation-requirements.md` | Graduation memo for the year |
| Dean's list and Latin honors | `honors-and-academic-awards.md` | Student handbook |
| Incomplete (INC) grades | `incomplete-grades.md` | Student handbook |
| Leave of absence and readmission | `leave-of-absence-and-readmission.md` | Student handbook |
| CAS office hours and contact | `office-hours-and-contact.md` | CAS office (also check the office hours set in the app) |
| Prerequisites, co-requisites, waivers | `prerequisites-and-waivers.md` | CAS advising procedure |
| Scholarships and financial assistance | `scholarships-and-financial-assistance.md` | Scholarship office memo |
| Shifting programs | `shifting-programs.md` | Handbook or shifting procedure |
| Student ID validation and lost IDs | `student-id.md` | Student handbook |
| Unit load, overload, underload | `unit-load-overload-underload.md` | Student handbook |
| Which office handles which concern | `where-to-bring-concerns.md` | CAS office directory |
| Withdrawing from a subject or the term | `withdrawing-from-a-subject.md` | Student handbook |

The 8 `app-guide-*` and `what-the-assistant-cannot-do` documents describe CAS Assist itself. They stay; the team maintains them.

**What not to load:**
- anything with student names, numbers, grades or other personal data;
- drafts the office has not approved;
- policies of other colleges.

## 2. Enter each official document

In the web portal, signed in as a super administrator, go to **Management → AI knowledge base → Add a document**:

1. **Source:** CAS handbook, CAS memo, or Office procedure.
2. **Title:** the official title, for example "Student Handbook 2025: Incomplete Grades".
3. **Content:** paste the official text.
   - Give each topic its own heading: each section becomes one piece the assistant retrieves.
   - Copy the text as written. Do not paraphrase.
4. **Source note:** the handbook edition and page numbers, or the memo number and date, and who confirmed it.
5. **Who can receive answers from it:** usually students. Use faculty or staff only for internal procedures.
6. **Save document**, then **Approve for answers**. The app records who approved it and when.
   - Before approving, **Preview answer** shows what the assistant would say from it.
7. **Retire the provisional document** for the same topic: open it and choose **Archive**, or **Take out of use**.

**Before the evaluation and the defense:** decide whether provisional documents may still answer topics the CAS office has not supplied.
- The paper's wording ("exclusively", §3.13) supports archiving all of them, so that uncovered questions are sent to CAS staff instead.
- Record the decision in `MEMORY.md`.

## 3. Check each topic

For each document you approved:

1. **Ask the assistant** two questions on the topic, as a student would, in English and in Filipino or Taglish.
   - The answer cites the new document.
   - It does not show the "not yet confirmed" label.
   - Its content matches the official text.
2. **Ask something the document does not cover.** The assistant should say it cannot confirm, and offer **Ask CAS staff**.
3. **Ask for a decision**, for example "Approve my prerequisite waiver". The assistant should refuse and point to CAS staff.

The **System analytics** screen counts approved CAS sources and provisional sources. When the work is finished, the approved count should cover every topic above, and the provisional count should be zero or match your decision in step 2.

## 4. Keep the repository in step (optional)

The seed files in `Backend/knowledge/documents/` only insert documents that are new. Edits made in the portal are never overwritten. So the portal is the source of truth for official content.

Do not copy official CAS documents into the repository unless the CAS office agrees: the repository may be shared more widely than the portal.
