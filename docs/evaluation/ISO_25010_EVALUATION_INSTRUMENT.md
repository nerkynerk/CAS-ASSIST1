# CAS Assist ISO/IEC 25010 evaluation instrument

**Purpose:** carry out research objective 6, the evaluation of CAS Assist with the ISO/IEC 25010 Software Quality Model, exactly as Chapter 3 describes it. The results feed Chapter 4.
**Source:** Capstone paper §3.12 (pp. 92–96) and §3.13 (ethics, pp. 96–97). Where this instrument adds anything, it says so.
**Status:** ready to use. No responses have been collected yet.

---

## 1. What the paper fixes

| Element | Paper says | Where |
|---|---|---|
| Dimensions | Functional Suitability, Usability, Reliability, Performance Efficiency, Security | §3.12.1, p. 92 |
| Respondents | Purposive sampling, 27 in total: 20 CAS students (mainly irregular or with credit backlogs), 5 CAS faculty members, 2 CAS office staff or administrators | §3.12.2, p. 93 |
| Protocol | 1. Deployment. 2. Simulation with standard test scripts. 3. Digital survey on the ISO/IEC 25010 dimensions | §3.12.3, pp. 93–94 |
| Scale | 5-point Likert | §3.12.4, p. 94 |
| Analysis | Weighted Mean (Formula 3.3) and Standard Deviation (Formula 3.4), per dimension | §3.12.4, pp. 95–96 |
| Ethics | Informed, voluntary consent with the right to withdraw. Anonymised responses. Only aggregate means and SDs reported | §3.13, pp. 96–97 |

### Interpretation of means (paper table, p. 94)

| Weight | Mean range | Meaning |
|---|---|---|
| 5 | 4.21–5.00 | Strongly Agree / Exemplary Quality |
| 4 | 3.41–4.20 | Agree / Highly Satisfactory Quality |
| 3 | 2.61–3.40 | Neutral / Satisfactory Competency |
| 2 | 1.81–2.60 | Disagree / Deficient Operation |
| 1 | 1.00–1.80 | Strongly Disagree / System Failure |

---

## 2. Before the evaluation

Everything in this section must be true before the first session.

**Environment.** The paper says to use a deployed web instance (§3.12.3).
- The database must have every migration the app needs. At the time of writing, three are not yet applied to the hosted database:
  - 202612040001 (office visits);
  - 202612040002 (estimate accuracy);
  - 202612040003 (class rosters).
- The current Preview site shares the Production database. The owner chooses one of two options:
  - evaluate on Production with synthetic records and test accounts, and remove them afterwards; or
  - set up a separate test project first (see [TEST_ENVIRONMENT_RUNBOOK.md](../runbooks/TEST_ENVIRONMENT_RUNBOOK.md)).

**Accounts.** You need:
- 20 student, 5 faculty and 2 office staff or administrator accounts on `@neu.edu.ph`, with the right roles;
- students on the term roster in the Student Registry;
- faculty and their students imported through **Class rosters**, so room changes have someone to reach.

Do not use real student records.

**Materials:**
- one consent form per respondent (§5);
- the printed test script for the respondent's role (§3);
- a synthetic "credit file" PDF for students to attach;
- a question card for the assistant (§3.1);
- the survey link (§4).

**Respondent codes.** Give each respondent a code: S01–S20, F01–F05, A01–A02.
- One researcher keeps the code-to-name list on paper or offline.
- That list never goes into the survey, the repository or Chapter 4.
- Destroy the list once the results are final.

---

## 3. Simulation test scripts

Respondents follow their script in order. A researcher watches, does not help unless the respondent is stuck for more than two minutes, and notes:
- any task the respondent could not finish;
- any error message they saw.

These notes are context for Chapter 4, not survey data.

### 3.1 Students (S01–S20)

1. Sign in with your test account.
2. Ask the assistant the two questions on your card. One of them is outside what CAS has published. When the assistant cannot answer, use **Ask CAS staff**.
3. Submit an advising request about a prerequisite or credit backlog, and attach the synthetic credit file.
4. Open the request. Read its status and the waiting estimate.
5. When staff mark it **Action Required**, reply with the information they ask for.
6. If the request offers an office visit, book one.
7. Open your class schedule. After the faculty member moves your class (faculty script, task 3), check that you were notified and that the schedule shows the new room.
8. Read the latest announcements.

### 3.2 Faculty (F01–F05)

1. Sign in with your test account.
2. Open your classes and check that the list and enrolled-student counts match the class roster you were given.
3. Move one class to another room for a stated date. Read the confirmation, including how many students were notified.
4. Look for any way to change a class that is not yours. There should be none.
5. Read the latest announcements.

### 3.3 Office staff and administrators (A01–A02)

1. Sign in with your test account.
2. In the request queue, open a submitted request so it moves to **Under Evaluation**.
3. Ask the student for more information, so the request moves to **Action Required**.
4. Resolve another request with an official response.
5. Check in a student who booked an office visit, then call the next person in the desk line.
6. Publish an announcement for students.
7. Administrator only:
   - import the provided class roster file;
   - read the preview's problems;
   - apply the corrected file.
8. Open the dashboard and analytics. Compare the figures with what you did in tasks 2–6.

---

## 4. Survey

Respondents answer right after their script. The form asks first for the respondent code and group, then the items for that group, each on this scale:

5 Strongly Agree · 4 Agree · 3 Neutral · 2 Disagree · 1 Strongly Disagree

"All" means every group answers the item. Item codes are fixed, because the scoring script reads them.

### Functional Suitability

| Code | Group | Statement |
|---|---|---|
| FS1 | Students | I could submit an advising request with the details and files my concern needed. |
| FS2 | Students | The request status (Submitted, Under Evaluation, Action Required, Resolved) told me what was happening and what I had to do. |
| FS3 | Students | The assistant's answers matched CAS information, and it sent me to CAS staff when it could not answer. |
| FS4 | Faculty | I could move my class to another room, and only the students in that class were notified. |
| FS5 | Staff | I could evaluate, ask for more information on, and resolve advising requests from the queue. |
| FS6 | Staff | The dashboard figures matched the requests and activity I handled during the test. |
| FS7 | All | The announcements I saw were official CAS information relevant to me. |

### Usability

| Code | Group | Statement |
|---|---|---|
| US1 | All | The screens were clear and consistently laid out. |
| US2 | All | I could find what I needed without help. |
| US3 | All | The system was easy to use on the device I used (phone or computer). |
| US4 | All | When something went wrong or a screen was empty, the message told me what to do next. |

### Reliability

| Code | Group | Statement |
|---|---|---|
| RE1 | All | The system worked without crashing or freezing during my tasks. |
| RE2 | All | What I saved (requests, replies, room changes, announcements) was still correct when I came back to it. |
| RE3 | All | When an action failed, the system told me, and I could try again without losing my work. |
| RE4 | Students | Status changes and notifications reached me when I expected them. |

### Performance Efficiency

| Code | Group | Statement |
|---|---|---|
| PE1 | All | Screens loaded quickly. |
| PE2 | All | Actions such as submitting, replying or saving finished without a noticeable delay. |
| PE3 | All | The system stayed responsive while other evaluators were using it at the same time. |

### Security

| Code | Group | Statement |
|---|---|---|
| SE1 | All | I could sign in only with my @neu.edu.ph account. |
| SE2 | All | I saw only the information my role should see. |
| SE3 | Students | Other students could not see my advising requests or attachments. |
| SE4 | Faculty, Staff | Actions outside my role, such as changing another faculty member's class or administrator settings, were not available to me. |
| SE5 | All | I trust the system to keep my personal information private. |

**Items per respondent:**
- students answer 19 items;
- faculty answer 16;
- staff and administrators answer 17.

---

## 5. Consent script

Read this aloud, then ask the respondent to sign or tick the consent form.

> CAS Assist is a capstone project of New Era University's College of Arts and Sciences. You are asked to try it with a test account and then answer a short survey about its quality. It takes about 30 minutes. Taking part is voluntary, and you may stop at any time without any consequence. The test uses made-up records, not your real academic records. Your answers are identified only by a code, never by your name or email, and only averages for each group appear in the paper.

---

## 6. Scoring

1. Export the survey to a CSV with one row per answer and these columns:
   ```
   respondent,group,item,score
   S01,student,FS1,5
   ```
   - `group` is `student`, `faculty` or `staff` (administrators use `staff`, as in the paper's third group).
2. Keep the file outside the repository.
3. From `Backend/`, run:
   ```
   npm run evaluate:iso25010 -- path/to/responses.csv
   ```
4. The script prints, for each dimension, each group and all respondents together:
   - the Weighted Mean;
   - the Standard Deviation;
   - the paper's interpretation.

   It also prints how many respondents each group has against the plan of 20, 5 and 2.

**What the script checks:**
- **It refuses:**
  - names or emails in place of codes;
  - unknown item codes;
  - scores outside 1–5;
  - the same respondent answering an item twice.
- **The mean** is the sum of the entries divided by their number (Formula 3.3).
- **The SD** divides by N, as Formula 3.4 defines it.

The script is `Backend/scripts/evaluation/score-iso25010.ts`. Its tests are in `Backend/test/iso25010-scoring.test.ts`.

### Chapter 4 tables

**Table A.** Weighted mean and SD per dimension and group:

| Dimension | Students (n=20) | Faculty (n=5) | Staff and administrators (n=2) | All (n=27) | Interpretation |
|---|---|---|---|---|---|
| Functional Suitability | | | | | |
| Usability | | | | | |
| Reliability | | | | | |
| Performance Efficiency | | | | | |
| Security | | | | | |
| **Overall** | | | | | |

**Table B (optional).** Weighted mean per item, for discussing the lowest-rated statements.

With only two staff respondents, the staff column describes those two people; it does not support conclusions about all office staff. Say so in Chapter 4.

---

## 7. Supporting technical evidence (recommended, not part of the paper's method)

§3.12.1 describes Reliability, Performance Efficiency and Security partly in technical terms: uptime, response times and Row-Level Security containment. The survey measures how respondents perceived them. If the panel asks for technical evidence, these can go next to the survey results, labelled as supplementary:
- **Security and reliability:** the result of `npm test` in `Backend/`, run on the commit that was evaluated. It includes the database security suites for row-level security, role checks and the four request stages, run on an isolated in-memory database.
- **Performance:** for three requests during a session, the median and slowest time from the browser's network panel:
  - opening the request list;
  - submitting a request;
  - asking the assistant.
- **Queue estimates:** the estimate accuracy figures on the System analytics screen (mean and median absolute error, in office minutes) for the evaluation period.

Report these as measurements of the evaluated build. Do not mix them into the Likert means.
