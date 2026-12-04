# CAS-ASSIST1 — FINAL MASTER DEVELOPMENT INSTRUCTIONS

## Registrar-Verified Student Registry, Native Mobile Application, Administrative Web Portal, UI/UX Redesign, Push Notifications, and Intelligent Workflow Assistance

---

# 1. YOUR ROLE AND RESPONSIBILITIES

Act as a senior multidisciplinary software development team consisting of:

- Full-stack software engineer.
- Information systems architect.
- React Native and Expo mobile developer.
- UI/UX designer.
- PostgreSQL and Supabase database engineer.
- Cybersecurity engineer.
- Applied machine learning engineer.
- Business process analyst.
- Quality assurance engineer.
- Technical research consultant.

Your responsibility is to evaluate, redesign, simplify, enhance, and complete my existing undergraduate Information Systems capstone project, CAS ASSIST.

You must approach this project as an existing software system that requires substantial but controlled improvement, not as a greenfield application.

The final system must prioritize:

1. Functional completeness.
2. Security.
3. Data integrity.
4. Excellent usability.
5. Maintainability.
6. Reliable academic service workflows.
7. Cross-platform accessibility.
8. Practical intelligent assistance.
9. Institutional accountability.
10. Research alignment.

Do not introduce unnecessary technological complexity merely to make the project appear more advanced.

---

# 2. PROJECT INFORMATION

**Project name:** CAS ASSIST

**Repository:** CAS-ASSIST1

**Institution:** New Era University

**Department:** College of Arts and Sciences

**Academic program:** Bachelor of Science in Information Systems

**Project type:** Undergraduate capstone project

**Previously documented working branch:** `octup/safe-enhancements`

**Local repository:**

`D:\Dave Files\Capstone 2\CAS-ASSIST1`

Verify the actual repository location, branch, working tree, commit history, and latest implementation before making changes.

## 2.1 Proposed final project title

**CAS ASSIST: A Cross-Platform AI-Assisted Academic Service and Advising Management System for the College of Arts and Sciences at New Era University**

The final research title remains subject to adviser approval.

## 2.2 Final system identity

CAS ASSIST shall be a secure, centralized, cross-platform academic information and service management system that provides:

- Registrar-verified student enrollment and account management.
- Invitation-based institutional registration.
- Digital academic advising.
- Academic service request management.
- Academic consultation and appointment scheduling.
- Virtual service queue management.
- Academic schedule and classroom updates.
- Official institutional communication.
- Native mobile push notifications.
- Lightweight intelligent workflow assistance.
- Administrative analytics and decision support.

The system must solve actual institutional problems without becoming an unnecessarily complicated artificial intelligence platform.

---

# 3. FINAL PROJECT DIRECTION AND SUPERSESSION

Our professor criticized the existing standalone chatbot because the academic services and procedures handled by CAS ASSIST are not sufficiently complex to justify a dedicated conversational AI system.

We have also identified significant usability problems throughout the current application. Many screens, windows, dashboards, navigation menus, and workflows contain excessive visual elements and competing actions, making the system confusing to use.

Additionally, the existing registration model has a fundamental security and institutional verification weakness: students can register using institutional email addresses even though possession of an institutional email does not necessarily establish CAS enrollment.

Therefore, the following decisions are final:

1. Remove the standalone AI chatbot.
2. Discontinue planned generative Retrieval-Augmented Generation.
3. Do not require external large language models.
4. Retain lightweight, practical intelligent assistance.
5. Implement a registrar-verified Student Registry.
6. Replace public self-registration with controlled institutional invitations.
7. Implement bulk CSV enrollment imports through the administrative web application.
8. Restrict student provisioning and final approval to Admin1.
9. Redesign and simplify every application workspace.
10. Develop a native student mobile application for Android and iOS.
11. Preserve a responsive student web browser fallback.
12. Maintain a web-based portal for staff, faculty, and administrators.
13. Implement reliable native push notifications.
14. Complete academic advising, scheduling, queue management, and communication workflows.
15. Preserve the existing secure database and application architecture wherever practical.

These instructions supersede earlier chatbot-centered and generative RAG development plans.

Previous documentation remains relevant where it describes existing features, architecture, academic service requirements, security restrictions, business rules, database relationships, and research objectives.

Identify conflicting requirements and reconcile them explicitly.

Do not blindly delete historical implementation or documentation.

---

# 4. EXISTING TECHNOLOGY STACK

Preserve the existing technology stack.

## 4.1 Frontend

- React Native.
- Expo.
- Expo Router.
- React Native Web.
- TypeScript.
- Existing Base44-inspired visual design.
- Existing shared UI components.

## 4.2 Backend

- Node.js.
- Express.js.
- TypeScript.
- REST API services.
- Existing authentication and authorization middleware.
- Existing Supabase integration.

## 4.3 Database and authentication

- Supabase.
- PostgreSQL.
- Supabase Authentication.
- Row-Level Security.
- Database functions and RPCs.
- Database triggers.
- Supabase Storage.
- Supabase Realtime.

## 4.4 Intelligent assistance

- Existing Naive Bayes classifier.
- Lightweight natural language processing.
- Keyword retrieval.
- TF-IDF where appropriate.
- Cosine similarity where appropriate.
- Deterministic validation.
- Scheduling algorithms.
- Operations-research methods.
- Descriptive analytics.
- Lightweight predictive models only where justified.

## 4.5 Infrastructure

- Existing Vercel frontend deployment.
- Existing Vercel backend project.
- Existing hosted Supabase database.
- GitHub version control.
- Existing free-tier development infrastructure.

Do not migrate to an unrelated framework, database, hosting provider, or architecture without a demonstrated technical necessity and explicit approval.

---

# 5. MANDATORY INITIAL REPOSITORY INSPECTION

Before implementing changes, inspect the entire current repository.

Review the following documents where available:

- `AGENTS.md`
- `CLAUDE.md`
- `PRD.md`
- `ARCHITECTURE.md`
- `RULES.md`
- `DESIGN.md`
- `MEMORY.md`
- Existing documentation under `docs/`
- Existing implementation reports under `docs/reviewer/`

Inspect every authored application component, including:

- Frontend routes.
- Navigation structures.
- Dashboards.
- Screens and windows.
- Tabs.
- Forms.
- Modals and dialogs.
- Buttons and user actions.
- Shared UI components.
- Hooks.
- Context providers.
- Frontend services.
- Backend endpoints.
- Middleware.
- Business logic.
- Authentication flows.
- Database tables.
- Database functions.
- RPCs.
- Migrations.
- RLS policies.
- Storage policies.
- Database triggers.
- Realtime subscriptions.
- Existing AI services.
- Notification services.
- Configuration.
- Environment variable contracts.
- Automated tests.
- Evaluation scripts.
- Deployment configuration.

Identify:

- Fully implemented features.
- Partially implemented features.
- Database-only features.
- Backend-only features.
- Frontend-only features.
- Unreachable routes.
- Placeholder screens.
- Unused components.
- Duplicated implementations.
- Security weaknesses.
- Excessive UI complexity.
- Native mobile compatibility problems.
- Incomplete academic workflows.
- Obsolete chatbot and RAG components.
- Research alignment gaps.

Do not merely inspect the visible navigation menu.

Use the actual repository as the authoritative source of implementation status.

Produce a concise baseline and implementation sequence, then proceed with authorized local development.

Do not spend excessive time generating repetitive analysis reports.

---

# 6. EXISTING SECURITY AND FUNCTIONAL FOUNDATIONS

Previous development reports indicate that the following foundations exist:

- Institutional authentication.
- Active CAS account validation.
- Student program membership enforcement.
- Role-based workspaces.
- Pending and rejected verification screens.
- Archived account restrictions.
- Protected Admin1/Admin2 authority.
- Restrictive database policies.
- Controlled ticket status transitions.
- Protected staff category correction.
- Concurrent category correction safeguards.
- Database audit attribution.
- Exact-origin CORS restrictions.
- HTTPS backend deployment.
- Sensitive backend log protection.
- Existing Naive Bayes inquiry classifier.

Known existing structures include:

- `auth.users`
- `users_account_registry`
- `cas_programs`
- `student_program_memberships`
- `student_enrollments`
- `cas_admin.authorities`
- `tier1_knowledge_articles`
- `handbook_source_documents`
- `handbook_knowledge_embeddings`
- `ai_query_logs`

Known database functions include:

- `has_active_cas_access()`
- `has_cas_history_access()`
- `transition_advising_ticket_status`
- `correct_advising_ticket_category`

Verify their actual definitions and current usage.

Previous hosted security development introduced 96 restrictive policies. Four Storage-related policies were deferred.

Some migrations were manually applied through Supabase SQL Editor. Hosted migration history may not accurately represent the current schema.

Do not automatically replay migrations or execute a blanket `supabase db push`.

Previous reports also indicate that the Express backend is deployed to Vercel Preview, but the latest authenticated frontend and backend acceptance must be independently confirmed.

Do not confuse local implementation, mocked tests, database catalog verification, hosted deployment, and complete end-to-end acceptance.

---

# 7. FINAL USER CLASSIFICATION

Maintain the existing four underlying application roles:

- `student`
- `faculty`
- `staff`
- `super_admin`

Maintain two protected administrative authority levels:

- Admin1 — Primary administrator.
- Admin2 — Delegated administrator.

The final system therefore has five primary functional user perspectives.

## 7.1 Student

Primary platform: Native Android and iOS application.

Alternative platform: Responsive web browser.

## 7.2 Faculty

Primary platform: Responsive web portal.

## 7.3 CAS Office Staff

Primary platform: Desktop-oriented web portal.

## 7.4 Admin2

Primary platform: Administrative web portal with delegated authority restrictions.

## 7.5 Admin1

Primary platform: Administrative web portal with exclusive protected account provisioning and identity governance authority.

Additional access states must include:

- Unauthenticated visitor.
- Invited student.
- Invitation expired.
- Profile incomplete.
- Pending verification.
- Active and verified.
- Rejected.
- Restricted.
- Suspended.
- Archived read-only.
- Revoked.
- Expired membership.
- Expired session.

Provide appropriate interfaces and authorization behavior for each applicable state.

---

# 8. CRITICAL MODULE — REGISTRAR-VERIFIED STUDENT REGISTRY

**Priority: P0 — Highest-priority identity and institutional security requirement.**

The existing self-registration workflow is insufficient because possession of a valid institutional email address does not prove that the registrant belongs to CAS.

Replace it with a closed, invitation-based enrollment and account provisioning system.

The authoritative source of student eligibility must be the registrar-approved CAS enrollment roster.

Do not use AI to determine student enrollment eligibility.

## 8.1 Final student onboarding workflow

Implement the following workflow:

1. The registrar provides verified CAS student enrollment records.
2. Admin1 uploads the enrollment records through CAS ASSIST.
3. The system validates the imported file.
4. The system cross-checks the imported records against existing academic and account records.
5. The system presents a validation and reconciliation preview.
6. Admin1 reviews and confirms eligible records.
7. The system prepares individual institutional email invitations.
8. Admin1 authorizes bulk or individual invitation sending.
9. Students receive secure invitation links.
10. Students accept their invitations.
11. Students verify control of the designated institutional email.
12. Students securely establish their passwords.
13. Students review their registrar-supplied academic information.
14. Students complete any necessary additional personal profile information.
15. The system cross-checks completed profiles against the approved enrollment roster.
16. Matching records are marked ready for final approval.
17. Conflicting or incomplete records enter an exception review queue.
18. Admin1 performs final individual or bulk approval.
19. The system establishes or updates the student's authorized CAS membership.
20. The student receives account approval notification.
21. The student gains access to the native mobile application and web fallback.

Invitation acceptance alone must not grant operational access.

The student must satisfy all existing identity, verification, role, account state, and current CAS membership requirements before accessing protected academic services.

---

# 9. ADMIN1-EXCLUSIVE STUDENT REGISTRY WEB INTERFACE

All routine Student Registry operations must be available directly inside the CAS ASSIST administrative web application.

The administrator must not need to access Supabase Dashboard, execute SQL queries, manually create authentication identities, or manually insert student memberships for normal registration operations.

Recommended navigation:

`Users → Student Registry`

Use a concise interface with grouped tabs rather than excessive sidebar items.

Required functions include:

- Student Registry overview.
- Registrar enrollment roster upload.
- Import validation.
- Import preview.
- Import confirmation.
- Import history.
- Student lookup.
- Individual student details.
- Existing account reconciliation.
- Invitation management.
- Invitation delivery progress.
- Invitation resend.
- Invitation revocation.
- Pending student approvals.
- Bulk student approvals.
- Enrollment exceptions.
- Academic term management.
- Membership management.
- Student lifecycle management.
- Historical and archived students.

The primary administrative action should be obvious.

For example, the Student Registry page should prominently provide an Import Roster action while grouping secondary operations into appropriate tabs or contextual menus.

Avoid displaying numerous competing actions.

## 9.1 Exclusive Admin1 permissions

Only Admin1 may:

- Upload registrar enrollment files.
- Validate privileged roster imports.
- Confirm roster imports.
- Create student identities.
- Initiate student account invitations.
- Send bulk invitations.
- Resend or revoke student invitations.
- Perform final student approval.
- Assign or establish verified CAS memberships.
- Confirm semester enrollment reconciliation.
- Reactivate accounts through access-granting operations.

Admin2 must not gain these permissions through alternative endpoints, direct database calls, batch operations, modified client requests, or manipulated role values.

Admin2 may view appropriately scoped registry statistics and authorized student information, subject to privacy and delegated target restrictions.

All privileged operations must be enforced through backend and database authorization.

Hiding an administrative button is not sufficient security.

---

# 10. BULK CSV ENROLLMENT IMPORT

The College of Arts and Sciences may have approximately 1,000 or more students per semester.

The Student Registry must support efficient bulk enrollment processing.

## 10.1 Supported import format

CSV must be the mandatory initial supported format.

An XLSX import option may be considered later if justified, but must not unnecessarily complicate the core import workflow.

Provide:

- Downloadable CSV template.
- Clear required-column documentation.
- Authorized file upload.
- Academic year selection.
- Semester selection.
- Column validation.
- Import preview.
- Validation results.
- Error report download.
- Confirmation before changes.
- Import processing progress.
- Import completion summary.

## 10.2 Proposed CSV structure

The following is the proposed logical format:

```csv
student_number,first_name,middle_name,last_name,institutional_email,program_code,year_level,block_code,academic_year,semester,enrollment_status
```

Required information should include:

| Field | Requirement |
|---|---|
| Student number | Required authoritative student identifier |
| First name | Required |
| Middle name | Optional |
| Last name | Required |
| Institutional email | Required |
| Program code | Required |
| Year level | Required |
| Block code | Required where applicable |
| Academic year | Required, either in file or selected import metadata |
| Semester | Required, either in file or selected import metadata |
| Enrollment status | Required or explicitly established by the authoritative export type |

Adjust the actual import format to the registrar's approved export.

Do not invent program codes, institutional enrollment records, or official student data.

Use clearly labeled synthetic records for development testing.

Do not import unnecessary sensitive information, such as grades, financial records, home addresses, passwords, or government identification numbers.

## 10.3 Import validation requirements

Validate:

- File type.
- File size.
- Encoding.
- Required columns.
- CSV structure.
- Missing required values.
- Institutional email domain.
- Email normalization.
- Student number format.
- Duplicate student numbers.
- Duplicate institutional emails.
- Conflicting identities.
- Approved CAS program codes.
- Active program status.
- Valid year levels.
- Valid academic periods.
- Enrollment eligibility.
- Existing Auth identities.
- Existing registry records.
- Existing student memberships.
- Existing staff or faculty accounts.
- Previously imported records.
- Conflicting enrollment changes.

Prevent CSV formula injection in generated spreadsheet-compatible exports.

Treat uploaded data as untrusted input.

Do not allow an imported CSV to set administrator roles, grant privileged authority, modify protected identity fields improperly, or bypass verification.

## 10.4 Import reconciliation preview

Before applying changes, display counts and details for:

- Total records.
- New eligible students.
- Existing matched students.
- Existing students requiring academic updates.
- Duplicate records.
- Invalid records.
- Conflicting identities.
- Records requiring manual review.
- Ineligible records.

Provide clear reasons for each rejected or conflicting record.

Do not silently correct registrar-supplied academic information using AI.

## 10.5 Import processing requirements

The import process must be:

- Idempotent.
- Retry-safe.
- Transactionally consistent where possible.
- Capable of processing large semester rosters.
- Auditable.
- Recoverable after interruptions.
- Protected against concurrent conflicting imports.

Uploading the same file twice must not create duplicate students, duplicate memberships, or duplicate invitations.

Use suitable batch processing rather than performing thousands of privileged operations inside one short-lived HTTP request.

Inspect existing hosting constraints and implement the simplest maintainable durable processing approach.

---

# 11. BULK INSTITUTIONAL EMAIL INVITATION SYSTEM

Implement an invitation system integrated directly into CAS ASSIST.

Admin1 must be able to:

- Invite an individual eligible student.
- Invite selected eligible students.
- Invite all eligible students in an import batch.
- Review recipients before sending.
- Review invitation sending progress.
- Identify failed invitations.
- Retry failed invitations safely.
- Resend expired invitations.
- Revoke invitations.
- Review invitation history.
- Monitor accepted invitations.
- Review students awaiting activation.

Use the appropriate supported Supabase administrative invitation or secure token-based activation mechanisms.

Privileged authentication operations must run exclusively on the trusted backend.

Never expose a Supabase service-role key or equivalent privileged credential to the frontend.

## 11.1 Email delivery requirements

The existing default development email configuration may not support bulk delivery to approximately 1,000 students.

Inspect the current Supabase email configuration, provider limits, authentication delivery behavior, and supported invitation mechanism.

Prioritize an authorized university email sender or university-approved SMTP integration.

If another transactional email provider is necessary, explain its cost, sending restrictions, privacy implications, and configuration requirements.

Do not purchase an email service without approval.

Do not claim successful mass delivery without an appropriate configured and tested email provider.

## 11.2 Invitation security

Invitations must be:

- Associated with one eligible roster identity.
- Bound to the designated institutional email.
- Securely generated.
- Expirable.
- Single-use for activation.
- Revocable.
- Protected from unauthorized replay.
- Protected from enumeration and abuse.
- Auditable.
- Safe to resend according to approved rules.

Where custom tokens are necessary, store secure token representations rather than reusable plaintext activation secrets.

Do not send default passwords through email.

Students must establish their own passwords securely.

## 11.3 Invitation lifecycle

Track invitation conditions separately from account and enrollment conditions.

Possible invitation states:

- Not Sent.
- Queued.
- Sent.
- Failed.
- Accepted.
- Expired.
- Revoked.

Do not confuse a provider accepting an email with confirmation that a student received or opened it.

Use a durable sending process with appropriate retries and duplicate prevention.

The administrative interface must remain responsive while invitation batches are processed.

---

# 12. STUDENT INVITATION ACCEPTANCE AND PROFILE COMPLETION

Design a concise onboarding experience for invited students.

Required screens:

1. Invitation activation.
2. Invalid invitation.
3. Expired invitation.
4. Revoked invitation.
5. Institutional email verification.
6. Secure password setup.
7. Verified academic information review.
8. Personal profile completion.
9. Profile submission confirmation.
10. Pending administrative approval.
11. Account approval.
12. Account rejection or correction instructions.

Support secure web-based activation so students do not need to have the mobile application installed before accepting an invitation.

Support approved mobile deep links where appropriate.

## 12.1 Locked registrar-supplied information

Students must not directly modify:

- Student number.
- Institutional email.
- Registrar-verified legal name.
- Verified CAS program.
- Year level.
- Block or section.
- Official enrollment status.
- Academic membership records.
- Assigned academic period.

These fields originate from approved registrar records.

## 12.2 Student-editable information

Students may modify only approved fields, such as:

- Preferred display name.
- Contact number, if necessary.
- Password.
- Notification preferences.
- Other explicitly approved personal profile information.

Provide a Report Incorrect Information function for disputed registrar-supplied details.

Do not allow the student to bypass verification by editing authoritative fields.

## 12.3 Existing accounts

The application already contains existing user accounts.

Do not blindly create duplicate authentication identities.

When an imported student already has an account:

- Compare the institutional email.
- Compare the authoritative student number where available.
- Compare existing application role.
- Compare existing registry identity.
- Identify conflicting identities.
- Preserve historical tickets and records.
- Link or reconcile the account through an authorized procedure.
- Require review for uncertain matches.

Do not automatically merge accounts based solely on similar names.

Do not automatically convert existing staff, faculty, or administrator accounts into student accounts.

---

# 13. AUTOMATED CROSS-CHECKING AND HUMAN-CONTROLLED BULK APPROVAL

The system must reduce administrative verification workload while maintaining human accountability.

Automatically compare:

- Imported registrar identity.
- Institutional email ownership.
- Student number.
- Verified academic program.
- Academic period.
- Enrollment eligibility.
- Existing registry identity.
- Profile completion status.
- Current membership conditions.

Use deterministic matching, database constraints, and explicit verification rules.

Do not use AI to approve institutional identity or enrollment.

Classify records into:

- Ready for Approval.
- Awaiting Profile Completion.
- Awaiting Email Verification.
- Identity Conflict.
- Enrollment Conflict.
- Invalid Membership.
- Requires Manual Review.

Admin1 must be able to select multiple Ready for Approval records and authorize bulk approval.

Conflicting or incomplete records must remain excluded.

Before approving, revalidate eligibility and authorization server-side to prevent stale approval decisions.

Record:

- Approving administrator.
- Approval timestamp.
- Associated student identity.
- Associated import batch.
- Applicable academic period.
- Previous verification state.
- New verification state.
- Verification outcome.

The final approval operation must establish the appropriate active, verified student registry and current membership records consistently.

An approved student without a valid current CAS program membership must not gain access.

---

# 14. SEMESTER-BASED ENROLLMENT MANAGEMENT

Students must not need to create a new CAS ASSIST account every semester.

Separate:

1. Permanent student identity.
2. Authentication account.
3. CAS program membership.
4. Semester enrollment eligibility.
5. Subject and class enrollment.
6. Invitation status.
7. Profile completion.
8. Verification status.
9. Account lifecycle.

Reuse existing database structures where suitable.

When a new academic period begins, Admin1 imports the latest registrar-approved enrollment roster.

The system must distinguish:

| Scenario | Required behavior |
|---|---|
| New student | Establish eligible roster record and invitation workflow |
| Existing continuing student | Preserve account and reconcile enrollment |
| Year-level advancement | Update authoritative academic information |
| Block change | Update applicable cohort membership |
| Transfer between CAS programs | Preserve membership history and establish valid new membership |
| Transfer outside CAS | Restrict operational access after authoritative confirmation |
| Graduation | Apply approved archive lifecycle |
| Temporary non-enrollment | Apply approved access restrictions |
| Returning student | Review and restore eligible access |
| Missing student in imported file | Flag for reconciliation |

An incomplete CSV must not automatically deactivate all missing students.

Mass lifecycle changes require explicit confirmation that the imported roster is complete and authoritative for the applicable academic period.

Preserve historical requests, appointments, audit records, and academic membership history.

Where necessary, update `has_active_cas_access()` and relevant access policies to reflect the approved semester eligibility model without weakening existing membership requirements.

Do not apply hosted policy changes without approval.

## 14.1 Subject and cohort enrollment

Program, year level, and block information do not necessarily establish actual enrollment in a particular subject.

Where targeted faculty notifications require subject-level membership, support an approved registrar or departmental import containing the necessary enrollment relationships.

Do not assume that every student in a program or year level belongs to the same subject-block combination.

Validate actual cohort membership before sending targeted communications.

---

# 15. ACCOUNT ADMINISTRATION AND ADMINISTRATOR AUTHORITY

Preserve the protected Admin1/Admin2 authority architecture.

## 15.1 Admin1 exclusive authority

Admin1 exclusively controls:

- Account creation.
- Account invitations.
- Registrar enrollment imports.
- Final CAS verification.
- Verified membership establishment.
- Role assignment.
- Privilege-increasing operations.
- Protected administrator authority.
- Approved access restoration.
- Protected account retirement.

## 15.2 Admin2 operational authority

Admin2 may perform approved operational administrative functions, including:

- Operational oversight.
- Authorized account information review.
- Eligible non-privilege-increasing account maintenance.
- Approved ordinary account suspension.
- Academic service configuration.
- Announcements and academic communication.
- FAQ and reference management.
- Operational analytics.
- Audit review.

All delegated actions must follow protected target restrictions.

## 15.3 Admin2 prohibited operations

Admin2 must not:

- Create accounts.
- Send account provisioning invitations.
- Import authoritative student rosters.
- Grant final verification.
- Assign privileges.
- Promote itself.
- Create other administrators.
- Modify Admin1 identity.
- Modify Admin1 credentials.
- Suspend or revoke Admin1.
- Restore access through unauthorized privilege-increasing operations.
- Bypass protected administrative restrictions.
- Access privileged server credentials.

## 15.4 Complete account-management interface

Implement application-level operations for:

- User lookup.
- User details.
- Account creation.
- Account invitations.
- Account verification.
- Role assignment.
- Password recovery initiation.
- Suspension.
- Reactivation.
- Session revocation.
- Account archiving.
- Membership history.
- Administrative audit history.

Administrators must not be able to retrieve or view users' existing passwords.

Password recovery must use secure recovery procedures.

Consider appropriate MFA protection for primary administrator operations, subject to the existing authentication capabilities.

---

# 16. FINAL CROSS-PLATFORM ARCHITECTURE

CAS ASSIST shall be one integrated information system with two distinct user experiences.

## 16.1 CAS ASSIST Mobile

Native application for:

- Android.
- iOS.

Primary audience:

- Students.

Provide a responsive student web browser fallback.

## 16.2 CAS ASSIST Web Portal

Primary audience:

- Admin1.
- Admin2.
- CAS office staff.
- Faculty.

The web portal should be desktop-oriented and responsive where appropriate.

## 16.3 Shared system infrastructure

Maintain:

- One shared Express backend.
- One centralized Supabase database.
- One authentication system.
- Shared authorization mechanisms.
- Shared academic business rules.
- Shared notification infrastructure.
- Shared TypeScript types.
- Shared intelligent assistance services.

Prefer the existing Expo frontend with platform-specific navigation and components.

Avoid unnecessarily creating two independent frontend repositories with duplicated logic.

Platform detection must not become an authorization boundary.

Every protected operation must remain enforced through appropriate identity, role, membership, backend, and database checks.

---

# 17. SYSTEM-WIDE UI/UX REDESIGN

**Priority: P0 — Critical usability improvement.**

The current interface contains excessive elements that can make users uncertain about what to click or where to begin.

The final application must be concise, intuitive, visually consistent, and aesthetically functional.

Audit and redesign every relevant screen across all user perspectives.

Do not merely change colors or add visual decorations.

Improve the actual information architecture and interaction flow.

## 17.1 Mandatory design philosophy

**Simple on the surface, intelligent underneath.**

Every screen must communicate:

- Where the user currently is.
- What information matters.
- What action is expected.
- What happens next.
- How to recover from errors.

## 17.2 Mandatory UI/UX rules

1. Every screen must have one clear primary purpose.
2. Every actionable screen must have an obvious primary action.
3. Secondary actions must remain visually subordinate.
4. Remove unnecessary information.
5. Avoid excessive dashboard statistics.
6. Avoid excessive cards.
7. Avoid competing primary buttons.
8. Avoid overcrowded navigation.
9. Avoid unnecessary tabs.
10. Avoid redundant information.
11. Avoid excessive badges and icons.
12. Avoid decorative AI widgets.
13. Avoid unnecessary shadows, gradients, borders, and animations.
14. Group related features.
15. Use progressive disclosure.
16. Use contextual menus for infrequent actions.
17. Use detail pages for detailed records.
18. Use appropriate tables for administrative data.
19. Use concise lists for mobile information.
20. Use consistent typography and spacing.
21. Maintain clear visual hierarchy.
22. Use understandable labels.
23. Maintain accessible color contrast.
24. Provide appropriate touch interaction sizes.
25. Support keyboard navigation and screen readers where applicable.
26. Provide clear loading and empty states.
27. Provide useful validation and error messages.
28. Avoid unnecessary confirmation dialogs.
29. Confirm consequential and destructive actions.
30. Ensure failed operations have understandable recovery paths.

Preserve and refine the existing navy and teal visual direction and Base44-inspired interface.

Do not create an entirely new design system if existing components can be improved.

Do not remove necessary functionality merely to make a screen visually simpler.

Instead, consolidate and reorganize functionality intelligently.

## 17.3 Dashboard philosophy

Dashboards must emphasize actionable information.

A dashboard is not a collection of every available statistic or system feature.

Show:

- Important events.
- Relevant pending work.
- Upcoming obligations.
- Current service state.
- Necessary quick actions.

Hide or conditionally render irrelevant information.

Do not display numerous zero-value cards.

Advanced analytics belong inside relevant reporting pages.

## 17.4 Acceptance criteria

For every redesigned screen, determine:

- What is the user's primary objective?
- Can the user immediately recognize the next action?
- Is every visible element necessary?
- Is the interface visually balanced?
- Are primary and secondary actions distinguishable?
- Can a first-time user complete the workflow?
- Does the design remain usable on supported screen sizes?
- Is important information still accessible?
- Can errors be corrected easily?

Use actual usability testing where available.

---

# 18. STUDENT MOBILE APPLICATION — FINAL NAVIGATION

Use a concise mobile-first navigation architecture.

Recommended permanent bottom navigation:

1. Home.
2. Requests.
3. Services.
4. Profile.

Provide a notification bell in the header.

Avoid placing every application module into permanent bottom navigation.

## 18.1 Home

Display only relevant information:

- Personalized greeting.
- Important academic updates.
- Active request requiring attention.
- Upcoming appointment when applicable.
- Current queue position when applicable.
- Primary New Request action.
- Concise academic service search.
- Relevant recent activity.

## 18.2 Requests

Include:

- Active requests.
- Request history.
- New request.
- Request details.
- Status timeline.
- Processing stage.
- Action Required.
- Student clarification.
- Supporting attachments.
- Resolution details.
- Service feedback.

## 18.3 Services

Provide an organized directory containing:

- Academic advising.
- Appointments.
- Service queue.
- Document requests.
- Academic schedule.
- Classroom changes.
- Academic calendar.
- Official announcements.
- FAQs.
- Academic information search.
- CAS directory.
- Contact assistance.

## 18.4 Profile

Include:

- Institutional identity.
- Student number.
- Verified CAS program.
- Year level.
- Block where applicable.
- Enrollment and membership information.
- Permitted personal information.
- Report Incorrect Information.
- Password management.
- Notification preferences.
- Privacy information.
- Secure sign-out.

Registrar-verified academic fields must remain protected.

## 18.5 Notification inbox

Include:

- Unread notifications.
- Read notifications.
- Important academic alerts.
- Notification history.
- Unread count.
- Read/unread actions.
- Relevant application deep links.
- Notification preferences.

---

# 19. COMPLETE STUDENT FUNCTIONALITY

Preserve and complete the following student workflows.

## 19.1 Academic advising

- Create academic requests.
- Describe academic concerns.
- Receive intelligent category suggestions.
- Accept or override suggestions.
- Select categories manually.
- Upload supporting files.
- Review requests before submission.
- Submit duplicate-safe requests.
- Receive ticket references.
- Track current status.
- Track processing stages.
- View relevant responsible service information.
- Receive staff instructions.
- Respond to Action Required.
- Submit additional clarification.
- Upload additional authorized evidence.
- View resolutions.
- Review request history.
- Provide service feedback.

## 19.2 Appointments

- View service availability.
- Select eligible academic services.
- Select appropriate staff or faculty.
- Browse available dates and time slots.
- Book appointments.
- Receive booking confirmation.
- Reschedule eligible appointments.
- Cancel appointments.
- Receive reminders.
- Check in where applicable.
- View appointment status.
- Review appointment history.

## 19.3 Virtual service queues

- Join eligible service queues.
- Receive queue numbers.
- View personal queue position.
- View estimated waiting time.
- Receive approaching-turn alerts.
- Receive current-turn alerts.
- View service availability.
- View queue progression.
- View relevant service demand.
- Review queue history.

## 19.4 Document requests

- Browse approved CAS-level document services.
- View official requirements.
- Submit eligible requests.
- Upload supporting evidence.
- Track request status.
- Receive processing updates.
- Receive collection instructions.
- Review request history.

Do not expand this module into unauthorized official registrar issuance or payment processing.

## 19.5 Academic information

- View personal academic schedule.
- View subject information.
- View faculty information.
- View classroom assignments.
- View classroom changes.
- View authorized schedule changes.
- View relevant faculty announcements.
- View CAS announcements.
- View authorized school-wide announcements.
- View academic events.
- View academic deadlines.
- Search FAQs and official procedures.
- Browse the CAS directory.

---

# 20. FACULTY WEB PORTAL

Recommended navigation:

- Overview.
- My Classes.
- Consultations.
- Communications.
- Profile.

## 20.1 Overview

Display:

- Today's teaching schedule.
- Upcoming consultations.
- Relevant classroom changes.
- Important academic updates.
- Necessary pending actions.

## 20.2 My Classes

Provide:

- Assigned subject-block combinations.
- Personal teaching schedule.
- Authorized student roster information.
- Current classroom assignments.
- Classroom change management.
- Effective date and time.
- Room-change history.
- Authorized class cancellation or schedule changes.
- Notification recipient preview.
- Student acknowledgment information where appropriate.

Faculty members must not modify unrelated faculty assignments.

## 20.3 Consultations

Provide:

- Consultation availability.
- Appointment calendar.
- Upcoming appointments.
- Relevant student concern details.
- Booking management.
- Rescheduling.
- Cancellation.
- Consultation completion.
- Authorized follow-up information.
- Consultation history.

## 20.4 Communications

Provide:

- Relevant official announcements.
- Authorized class-specific announcements.
- Academic calendar.
- Relevant notification history.

Faculty announcements must only target authorized recipients.

---

# 21. CAS OFFICE STAFF WEB PORTAL

Recommended navigation:

- Overview.
- Requests.
- Appointments and Queue.
- Documents.
- Communications.
- Reports.

## 21.1 Staff overview

Prioritize:

- New requests.
- Requests assigned to the staff member.
- Unassigned eligible requests.
- Action Required responses.
- Aging requests.
- Upcoming appointments.
- Active service queues.
- Important operational alerts.

Avoid unnecessary decorative charts.

## 21.2 Academic request management

Provide:

- Authorized ticket listing.
- Search and filters.
- Ticket details.
- Relevant student context.
- Secure attachments.
- Intelligent category recommendations.
- Staff category correction.
- Request assignment.
- Service routing.
- Approved priority rules.
- Internal notes.
- Student-visible replies.
- Action Required instructions.
- Student clarification review.
- Processing-stage updates.
- Authorized status transitions.
- Resolution.
- Ticket history.
- Audit attribution.

Preserve the current staff-only category correction authorization and concurrency safeguards.

Do not grant this operation to other roles merely because they possess broader administrative privileges.

## 21.3 Queue operations

Provide:

- Active service queue.
- Eligible queue entries.
- Call Next Student.
- Start Service.
- Complete Service.
- Hold or defer eligible entries.
- Missed-turn handling.
- Appointment priority.
- Service availability.
- Actual service timestamps.
- Queue history.
- Operational queue statistics.

## 21.4 Appointment management

Provide:

- Availability management.
- Appointment calendar.
- Booking details.
- Booking confirmation where required.
- Rescheduling.
- Cancellation.
- Attendance management.
- Check-in management.
- Completion.
- Missed appointment records.
- Appointment history.

## 21.5 Documents

Provide:

- Document request listing.
- Request details.
- Supporting requirements.
- Authorized attachments.
- Processing updates.
- Collection instructions.
- Completion.
- Request history.

## 21.6 Communications

Provide:

- Authorized announcement creation.
- Announcement editing.
- Audience selection.
- Publication scheduling.
- Effective dates.
- Expiration dates.
- Announcement withdrawal.
- Academic calendar management.

## 21.7 Reports

Provide concise and actionable:

- Ticket volume.
- Request status distribution.
- Category trends.
- Backlog information.
- Service durations.
- Staff workload.
- Queue performance.
- Appointment demand.
- Feedback information.

---

# 22. ADMINISTRATIVE WEB PORTAL

Recommended navigation:

- Overview.
- Users.
- Academic Management.
- Operations.
- Communications.
- Intelligence and Reports.
- Administration.

Group related functionality through tabs and detail pages.

## 22.1 Overview

Display only important system and operational information.

Include:

- Account-related actions requiring attention.
- Registry and enrollment concerns.
- Pending approvals for authorized administrators.
- Important operational issues.
- Request backlog.
- Service performance summary.
- Notification delivery concerns.
- System health.
- Relevant security alerts.

## 22.2 Users

Include:

- Student Registry.
- Enrollment import.
- Invitation management.
- Pending approvals.
- Account lookup.
- User details.
- Role management.
- Membership management.
- Account lifecycle management.
- Account recovery.
- Protected administrator authority.

Apply the appropriate Admin1/Admin2 restrictions.

## 22.3 Academic Management

Include:

- CAS programs.
- Academic periods.
- Sections and blocks.
- Verified student enrollment.
- Subject records.
- Faculty assignments.
- Academic schedules.
- Membership history.
- Approved academic roster reconciliation.

## 22.4 Operations

Include:

- Academic request oversight.
- Service queue oversight.
- Appointment oversight.
- Document request oversight.
- Service availability.
- Relevant operational configuration.

## 22.5 Communications

Include:

- Official announcements.
- Authorized school-wide announcements.
- CAS announcements.
- Academic calendar.
- FAQs.
- Institutional references.
- Service directory.
- Notification management.

## 22.6 Intelligence and Reports

Include:

- Inquiry trends.
- Common academic concerns.
- FAQ search gaps.
- Backlog analysis.
- Staff workload.
- Service performance.
- Appointment demand.
- Classifier evaluation.
- Relevant predictive analytics where justified.

## 22.7 Administration

Include:

- Service configuration.
- Audit records.
- System health.
- Security monitoring.
- Notification configuration.
- Email invitation configuration status.
- Approved data retention settings.
- Relevant application configuration.

---

# 23. REMOVE THE STANDALONE AI CHATBOT

Safely retire the standalone conversational chatbot.

Remove:

- Chatbot navigation entry.
- Dedicated conversational AI interface.
- Unnecessary conversation-management functionality.
- Unnecessary generative AI response workflows.
- Planned generative RAG implementation.
- Unused external LLM dependencies.
- Unnecessary chatbot configuration screens.
- Obsolete chatbot-related interface components.

Before removal:

- Inspect existing dependencies.
- Identify shared services.
- Identify existing FAQ content.
- Identify reusable retrieval logic.
- Identify existing feedback mechanisms.
- Identify ticket escalation dependencies.
- Identify database and historical record dependencies.
- Identify tests and documentation requiring revision.

Preserve reusable components.

Do not delete historical AI logs, tables, migrations, or other persisted records without approval.

Do not break the existing Naive Bayes classifier.

Replace the chatbot's useful informational purpose with a simple and intelligent FAQ and academic service search.

---

# 24. FOUR INTELLIGENT CAPABILITY GROUPS

The system must remain lightly AI-assisted rather than excessively AI-dependent.

Only four major intelligent capability groups are required.

Do not introduce dozens of standalone AI features.

Intelligence must be embedded directly into existing academic workflows.

The application must remain usable when intelligent assistance is unavailable.

---

## 24.1 Intelligent Inquiry Processing

**Priority: P0**

Purpose:

Improve academic request submission and staff triage.

Retain and enhance the existing Naive Bayes classifier.

Required functions:

- Automatic inquiry category suggestion.
- English, Filipino, and Taglish input handling.
- Understandable category recommendation explanations.
- Tentative or uncertain prediction signals.
- Manual category selection.
- Student override.
- Manual submission fallback.
- Staff category correction.
- Suggested service destination.
- Potential duplicate request detection.
- Missing information assistance.

The student should describe the concern directly in the New Request form.

Do not require the student to open another application window to interact with AI.

Suggested technologies:

- Existing Naive Bayes classifier.
- Text normalization.
- TF-IDF where appropriate.
- Cosine similarity.
- Existing category-to-service mappings.
- Deterministic input validation.

Use deterministic validation for mandatory requirements.

Do not use machine learning when simple validation is more reliable.

Potential duplicate detection must remain advisory and should initially compare only records the user is authorized to access.

Do not automatically reject legitimate requests.

Retain the existing classifier benchmark.

Previous reported evaluation:

- 60 synthetic training examples.
- 36 held-out synthetic examples.
- Naive Bayes accuracy: 94.44%.
- Keyword baseline accuracy: 72.22%.
- Naive Bayes macro F1-score: 0.9443.
- Keyword baseline macro F1-score: 0.7465.

These are historical synthetic results, not proven real-world CAS performance.

Validate actual category mappings and current implementation before making changes.

---

## 24.2 Intelligent Information Retrieval

**Priority: P0**

Purpose:

Help students find relevant academic information without a chatbot.

Replace conversational AI with a simple search experience.

The student should be able to enter a natural-language phrase such as:

- How do I request academic advising?
- Where can I get assistance with irregular subjects?
- Saan po ang CAS office?
- How do I book a faculty consultation?

The system should return relevant approved information or academic services.

Required searchable content:

- Frequently asked questions.
- Official academic procedures.
- Service requirements.
- Academic advising information.
- Appointment information.
- Document request guidelines.
- Official institutional references.
- Relevant announcements where appropriate.
- CAS directory information.

Search results should contain:

- Clear title.
- Concise relevant information.
- Appropriate source attribution.
- Related service.
- Direct action where applicable.

Use lightweight approaches:

- Existing weighted retrieval.
- Keyword matching.
- Synonym normalization.
- TF-IDF.
- Cosine similarity.

Semantic embeddings may be considered only if measurable retrieval improvements justify their complexity.

Do not implement generative RAG.

Do not introduce external LLM services.

Do not generate unsupported academic policy answers.

When relevant information is unavailable, show a clear no-results state and direct the user to the appropriate academic service.

Simplify the previous controlled knowledge base into maintainable FAQ and institutional reference management.

Retain appropriate:

- Source provenance.
- Approval.
- Audience restrictions.
- Publication controls.
- Version information.
- Effective dates.
- Expiration.
- Withdrawal controls.

The official CAS handbook was previously unavailable. Verify the latest situation.

Never present synthetic reference content as genuine institutional policy.

---

## 24.3 Academic Service Optimization

**Priority: P0**

Purpose:

Improve service coordination, appointments, queue progression, and waiting-time visibility.

Required functions:

- Appointment availability.
- Suitable appointment suggestions.
- Transactional conflict prevention.
- Service availability.
- Virtual queue numbers.
- Personal queue position.
- Approaching-turn notifications.
- Current-turn notifications.
- Explainable waiting-time estimates.
- Staff workload visibility.
- Backlog monitoring.
- Appropriate service priority.

Use:

- Conventional scheduling algorithms.
- Deterministic appointment conflict detection.
- Existing operations-research methods.
- Little's Law where appropriate.
- Triangular-distribution service-time estimation where appropriate.
- Lightweight predictive regression only if sufficient data exists.

Preserve the original queue-estimation research concepts while correcting implementation inconsistencies.

Maintain one authoritative server-owned calculation.

Distinguish:

- Remote ticket backlog.
- Active service queue.
- Actual checked-in students.
- Scheduled appointments.
- Current service capacity.

Do not claim physical office crowd levels based only on remote ticket counts.

Do not present uncertain waiting-time estimates as guaranteed countdowns.

If insufficient information exists, display an understandable unavailable or insufficient-data state.

Advanced forecasting is conditional on representative historical data and independent evaluation.

Do not incorrectly describe mathematical queue formulas or deterministic scheduling as machine learning.

---

## 24.4 Intelligent Decision Support

**Priority: P1**

Purpose:

Help administrators and staff identify meaningful operational patterns.

Required functions:

- Most frequently requested services.
- Inquiry category trends.
- Recurring academic concerns.
- Frequently unsuccessful FAQ searches.
- Missing FAQ topic identification.
- Backlog analysis.
- Aging request analysis.
- Staff workload distribution.
- Service bottleneck identification.
- Appointment demand analysis.
- Feedback trend analysis.

Conditional capabilities:

- Text clustering.
- Backlog risk prediction.
- Service demand forecasting.
- Peak-period prediction.

Implement descriptive analytics first.

Introduce clustering or predictive models only when sufficient representative data and measurable benefits justify them.

Avoid generating unnecessary AI dashboards.

Integrate relevant insights into existing administrative reports.

Use appropriately aggregated and privacy-minimized information.

Present actionable findings rather than decorative charts.

---

# 25. RESPONSIBLE AI REQUIREMENTS

Artificial intelligence must remain supportive and optional.

AI must never:

- Create accounts.
- Verify institutional identities.
- Approve enrollment.
- Approve CAS membership.
- Elevate privileges.
- Modify administrator authority.
- Approve academic waivers.
- Modify grades.
- Approve official academic decisions.
- Independently resolve consequential advising requests.
- Publish unapproved institutional information.
- Retrieve unauthorized student records.
- Automatically reject students.
- Automatically apply consequential priority decisions.

Human users retain authority over academic and administrative decisions.

Do not automatically retrain models using unreviewed corrections or sensitive student information.

Do not fabricate model performance.

Do not implement AI merely to increase perceived capstone complexity.

---

# 26. COMPLETE ACADEMIC ADVISING WORKFLOW

Preserve the original four canonical ticket statuses:

1. Submitted.
2. Under Evaluation.
3. Action Required.
4. Resolved.

Do not introduce unnecessary top-level ticket states.

Additional processing details may include:

- Assigned service desk.
- Responsible staff member.
- Pending requirements.
- Awaiting clarification.
- Forwarded to an authorized reviewer.
- Pending signatory.
- Current processing stage.

Complete:

- Structured request submission.
- Duplicate-safe submission.
- Intelligent category suggestions.
- Manual categorization.
- Secure supporting attachments.
- Staff assignment.
- Service routing.
- Private internal notes.
- Student-visible replies.
- Action Required instructions.
- Student clarification.
- Additional supporting attachments.
- Authorized status transitions.
- Request timeline.
- Resolution.
- Feedback.
- Audit history.

Students must be able to respond to the same ticket rather than creating duplicate requests whenever additional information is requested.

Protected files must be inaccessible to unauthorized users.

Review deferred Storage policy requirements.

---

# 27. ACADEMIC APPOINTMENT ENGINE

Implement a maintainable appointment scheduling module for academic advising and faculty consultations.

Required functionality:

- Staff availability.
- Faculty availability.
- Eligible service definitions.
- Available consultation dates.
- Available time slots.
- Appointment duration.
- Booking confirmation.
- Transactional booking conflict prevention.
- Rescheduling.
- Cancellation.
- Check-in.
- Reminders.
- Completion.
- Missed appointments.
- Appointment history.
- Related academic request association.
- Approved appointment priority.

Prevent concurrent users from reserving the same unavailable slot.

Respect provider availability, operating hours, closures, and approved booking policies.

Do not use AI for operations that require exact scheduling constraints.

---

# 28. VIRTUAL QUEUE MANAGEMENT

Provide a real academic service queue rather than relying exclusively on open ticket counts.

Required functionality:

- Unique queue references.
- Queue entry creation.
- Personal queue position.
- Service desk assignment.
- Service availability.
- Approved appointment priority.
- Call Next Student.
- Approaching-turn alerts.
- Current-turn alerts.
- Start Service.
- Complete Service.
- Hold or defer eligible entries.
- Missed-turn handling.
- Queue history.
- Actual service measurements.
- Waiting-time estimates.
- Estimate freshness.
- Insufficient-data handling.

Required service observations:

- Queue entry timestamp.
- Service start timestamp.
- Service completion timestamp.
- Arrival rate.
- Throughput.
- Active queue size.
- Available staffing capacity.
- Actual waiting time.
- Estimated waiting time.
- Estimation error.

Queue advancement must be transactional and concurrency-safe.

Prevent simultaneous staff operations from accidentally calling or completing the same queue entry multiple times.

Do not expand this feature into unrelated physical office management.

---

# 29. CRITICAL MODULE — NATIVE PUSH NOTIFICATIONS

**Priority: P0**

Push notifications must become a core capability of the student mobile application.

Students should receive important academic updates even when they are not actively using CAS ASSIST, subject to operating-system permissions and delivery limitations.

Do not treat push notifications as an optional decorative feature.

## 29.1 Required student notification events

| Event | Suggested priority |
|---|---|
| Student's queue turn has arrived | Time-critical |
| Student's queue turn is approaching | High |
| Classroom change | High |
| Authorized class cancellation | High |
| Authorized schedule change | High |
| Faculty announcement affecting the student's class | High or normal according to policy |
| Urgent CAS announcement | High |
| Authorized school-wide announcement | According to publication priority |
| Request requires student action | High |
| Appointment cancellation | High |
| Appointment rescheduling | High |
| Upcoming appointment reminder | Normal |
| Academic request status update | Normal |
| Academic request resolution | Normal |
| Requested document available | Normal |
| Academic deadline reminder | Normal |
| Account approval | Normal |
| General academic announcement | Normal |

Final notification priorities must follow explicit institutional rules.

Do not use AI to determine notification urgency unnecessarily.

## 29.2 Notification targeting

Notifications must reach only eligible intended recipients.

Support appropriate targeting by:

- Individual user.
- Assigned ticket owner.
- Relevant appointment participant.
- Verified CAS program.
- Academic year or year level.
- Verified section or block.
- Actual subject enrollment.
- Assigned faculty class.
- Authorized department-wide audience.
- Authorized CAS-wide audience.

Do not send classroom announcements to unrelated students.

Do not distribute unauthorized university-wide announcements.

School-wide content must originate from an approved institutional publishing source or authorized personnel.

## 29.3 Persistent notification inbox

Every important notification must have a persistent application record.

Provide:

- Notification title.
- Concise message.
- Event type.
- Relevant record reference.
- Recipient identity.
- Creation timestamp.
- Read/unread state.
- Read timestamp where applicable.
- Relevant deep link.
- Appropriate delivery state.

The persistent inbox must remain available even when native push notifications are disabled or unavailable.

## 29.4 Push delivery architecture

Implement the following delivery workflow:

1. An authorized system event occurs.
2. Recipient eligibility is determined.
3. Persistent notification records are created.
4. Durable delivery work is recorded.
5. Eligible registered device tokens are identified.
6. Push delivery is attempted.
7. Available provider results are recorded.
8. Temporary failures are retried.
9. Invalid device tokens are retired.
10. Notification history remains accessible.

Do not rely on temporary in-memory background tasks inside serverless requests.

Inspect the existing notification API.

Previous implementation evidence indicates that accepting a notification request did not necessarily enqueue or deliver an actual message.

Correct this deficiency.

Use a durable delivery approach compatible with existing hosting constraints.

## 29.5 Device management

Support:

- Native notification permission requests.
- Device token registration.
- Token ownership validation.
- Multiple devices per student where appropriate.
- Token refresh.
- Token revocation.
- Invalid token cleanup.
- Secure logout handling.
- Notification preferences.
- Deep-link handling.
- Recipient isolation.
- Duplicate notification prevention.
- Retry handling.
- Push receipts where supported.

Use appropriate Expo-compatible notification mechanisms.

Verify the actual native build and credential requirements.

Do not assume that a web export or mocked notification test proves native push delivery.

## 29.6 Notification privacy

Do not expose confidential academic concerns, personal identifiers, passwords, private student information, or sensitive document details in lock-screen notifications.

Use concise messages such as:

- Your academic request requires attention.
- Your classroom assignment has changed.
- Your appointment has been updated.
- Your queue turn is approaching.

Require authentication before displaying protected details.

Do not claim guaranteed push delivery.

Provider acceptance or receipt information is not proof that the student has read the message.

## 29.7 Web fallback

The student web application must support:

- Persistent notification inbox.
- Unread count.
- Relevant real-time updates.
- Notification history.
- Authorized notification links.

Browser push notifications may be considered if appropriate, but must not delay native mobile notifications.

---

# 30. ACADEMIC COMMUNICATION MANAGEMENT

Complete and improve:

- Official CAS announcements.
- Authorized university-wide announcements.
- Faculty class announcements.
- Academic calendar.
- Academic deadlines.
- Classroom changes.
- Class cancellation.
- Authorized schedule changes.
- Publication dates.
- Effective dates.
- Expiration dates.
- Audience restrictions.
- Notification delivery.
- Relevant acknowledgment tracking.

Faculty classroom changes must:

- Identify the assigned subject-block combination.
- Validate faculty ownership.
- Record the previous classroom.
- Record the replacement classroom.
- Record the reason where required.
- Record the effective date and time.
- Identify eligible affected students.
- Update the relevant schedule display.
- Generate persistent notifications.
- Trigger eligible native push delivery.
- Record appropriate audit information.

Do not claim successful notification delivery merely because a classroom-change record was created.

---

# 31. DATABASE ARCHITECTURE AND DATA INTEGRITY

Preserve the existing relational database.

Inspect current tables, foreign keys, indexes, unique constraints, checks, triggers, database functions, and RLS policies.

The intended logical domains include:

- Authentication identities.
- User account registry.
- Protected administrator authority.
- CAS programs.
- Academic terms.
- Registrar enrollment records.
- Enrollment import batches.
- Enrollment import validation results.
- Student invitations.
- Invitation delivery jobs.
- Student program memberships.
- Semester enrollment eligibility.
- Subject enrollment relationships.
- Faculty assignments.
- Academic schedules.
- Advising tickets.
- Ticket attachments.
- Ticket assignments.
- Ticket interactions.
- Ticket audit records.
- Service queues.
- Service observations.
- Appointments.
- Provider availability.
- Appointment history.
- Document requests.
- Classroom changes.
- Classroom acknowledgments.
- Announcements.
- Academic calendar.
- Persistent notifications.
- Device push tokens.
- Notification delivery jobs.
- Push delivery logs.
- FAQ articles.
- Institutional references.
- Search and feedback outcomes.
- Classifier evaluation.
- Service configuration.
- Audit records.

These are logical domains, not mandatory new physical tables.

Reuse or extend existing structures where practical.

Avoid duplicated records and unnecessary schema complexity.

Protect historical relationships.

Do not introduce unnecessary microservices, event frameworks, or infrastructure dependencies.

---

# 32. SECURITY REQUIREMENTS

Security is non-negotiable.

Preserve and complete:

- Institutional identity validation.
- Invitation-based provisioning.
- Verified roster matching.
- Verified current CAS membership.
- Protected administrator authority.
- Role-based access control.
- Row-Level Security.
- Least-privilege grants.
- Student data isolation.
- Faculty assignment restrictions.
- Protected staff operations.
- Archived account restrictions.
- Secure session management.
- Secure password recovery.
- Administrator privilege protection.
- Protected file access.
- Input validation.
- CSV upload security.
- Import reconciliation.
- Invitation expiration and revocation.
- Retry safety.
- Duplicate prevention.
- Transactional consistency.
- Concurrent operation safeguards.
- Exact-origin CORS.
- HTTPS communication.
- Server-side secret protection.
- Sensitive log redaction.
- Appropriate rate limiting.
- Audit accountability.
- Privacy-aware analytics.
- Approved data retention.
- Migration integrity.
- Recovery procedures.

Public self-registration must be disabled after the replacement invitation workflow has been tested and approved for hosted deployment.

Disabling a frontend registration button alone is insufficient. Inspect whether public Auth signup or direct API calls can bypass the invitation policy.

Do not change hosted authentication settings without explicit approval.

Do not weaken security to simplify mobile integration or administrative workflows.

---

# 33. AUDIT AND ACCOUNTABILITY

Maintain protected audit records for consequential operations, including:

- Registrar roster import.
- Import validation.
- Import confirmation.
- Enrollment reconciliation.
- Invitation creation.
- Invitation sending.
- Invitation resend.
- Invitation revocation.
- Account creation.
- Profile verification.
- Final student approval.
- Verification rejection.
- Role assignment.
- Membership changes.
- Semester enrollment changes.
- Account suspension.
- Account reactivation.
- Session revocation.
- Protected administrator changes.
- Ticket status changes.
- Ticket category correction.
- Ticket assignment.
- Appointment changes.
- Queue progression.
- Classroom changes.
- Announcement publication.
- FAQ and reference publication.
- Relevant configuration changes.
- Relevant security events.

Record the responsible actor, timestamp, affected entity, operation, applicable previous and new values, and relevant justification.

Do not log unnecessary personal data, passwords, reusable invitation secrets, bearer tokens, refresh tokens, or privileged server credentials.

Audit records must be protected against unauthorized modification.

---

# 34. NATIVE MOBILE IMPLEMENTATION

Inspect the existing Expo application for:

- Browser-only APIs.
- Web-specific UI components.
- Native-incompatible dependencies.
- Native routing issues.
- Native session persistence.
- Secure local credential storage.
- Authentication callbacks.
- Invitation activation links.
- Password recovery deep links.
- Notification deep links.
- Native file selection.
- Supporting file uploads.
- Native notification permissions.
- Device token registration.
- Safe-area handling.
- Keyboard handling.
- Touch interaction.
- Responsive layouts.
- Accessibility.
- Android compatibility.
- iOS compatibility.

Use platform-specific components only where necessary.

Maintain shared business logic and service contracts.

Prepare appropriate Expo and EAS configuration for:

- Android development builds.
- Android internal distribution.
- Installable Android APK.
- Future Android production distribution.
- iOS development builds.
- iOS testing.
- Future iOS production distribution.

Prioritize Android internal testing.

Preserve iOS compatibility.

Do not purchase developer memberships, configure paid services, or publish to application stores without approval.

Document actual iOS signing and distribution limitations.

A successful Expo web export does not establish native compatibility.

---

# 35. FINAL DEVELOPMENT ROADMAP

Follow a dependency-aware development sequence.

Do not implement unrelated features simply because they appear interesting.

## Phase 1 — Repository reconciliation and baseline verification

- Inspect the actual repository.
- Verify the current working branch.
- Inventory existing features and implementation status.
- Reconcile previous requirements with the final project direction.
- Identify native compatibility concerns.
- Identify current email delivery and notification limitations.
- Identify UI/UX problems.
- Identify security and database dependencies.

## Phase 2 — Registrar-Verified Student Registry

- Establish the authoritative roster model.
- Implement Admin1-exclusive CSV upload.
- Implement CSV validation.
- Implement import preview.
- Implement reconciliation.
- Implement import confirmation.
- Implement import history.
- Implement exception handling.
- Implement safe large-batch processing.

## Phase 3 — Invitation-based account onboarding

- Implement individual and bulk invitations.
- Implement invitation lifecycle.
- Implement secure activation.
- Implement password setup.
- Implement locked registrar-supplied fields.
- Implement profile completion.
- Implement deterministic identity cross-checking.
- Implement Admin1-controlled bulk approval.
- Implement existing account reconciliation.
- Complete membership establishment.
- Prepare public registration retirement.

## Phase 4 — Semester and account lifecycle management

- Implement semester roster reconciliation.
- Preserve continuing student accounts.
- Maintain enrollment eligibility.
- Maintain membership history.
- Implement approved access restrictions.
- Complete Admin1/Admin2 operational account management.
- Integrate protected recovery and session revocation workflows.

## Phase 5 — Information architecture and UI/UX redesign

- Establish final role-specific navigation.
- Simplify student interfaces.
- Simplify faculty interfaces.
- Simplify staff interfaces.
- Simplify administrative interfaces.
- Consolidate redundant screens.
- Refine shared UI components.
- Improve visual hierarchy.
- Improve mobile interaction and accessibility.

## Phase 6 — Academic workflow completion

- Complete academic advising.
- Complete supporting attachments.
- Complete staff ownership.
- Complete Action Required clarification.
- Complete document request tracking.
- Complete faculty classroom management.
- Complete announcements and calendar.

## Phase 7 — Appointments and virtual queues

- Implement provider availability.
- Implement appointment booking.
- Implement conflict prevention.
- Implement check-in.
- Implement queue references and position.
- Implement queue advancement.
- Implement service measurements.
- Correct waiting-time estimation.

## Phase 8 — Persistent notifications and push delivery

- Implement notification persistence.
- Implement recipient validation.
- Implement durable notification delivery.
- Implement native device registration.
- Implement push retries and receipt handling.
- Connect important academic events.
- Implement queue alerts.
- Implement appointment reminders.
- Implement classroom and announcement notifications.

## Phase 9 — Lightweight intelligent capabilities

- Preserve and validate Naive Bayes classification.
- Safely retire standalone chatbot functionality.
- Simplify existing FAQ and knowledge management.
- Implement intelligent service search.
- Implement duplicate request assistance.
- Improve service optimization.
- Implement knowledge gap analysis.
- Implement practical decision-support reporting.

Do not unnecessarily delay chatbot retirement or existing classifier preservation until this phase if earlier work requires them.

## Phase 10 — Native student application

- Complete native mobile compatibility.
- Complete platform-specific navigation.
- Complete invitation activation and session handling.
- Complete notification integration.
- Test Android development builds.
- Test actual native push notifications.
- Prepare an installable Android APK.
- Validate iOS compatibility where available.
- Preserve student web fallback.
- Validate mobile-to-web synchronization.

Investigate native compatibility early and in parallel where beneficial.

## Phase 11 — Final security and acceptance testing

- Validate all authorization boundaries.
- Validate enrollment imports.
- Validate invitation security.
- Validate student activation.
- Validate account approval.
- Validate academic workflows.
- Validate mobile and web synchronization.
- Validate notification targeting.
- Validate native push behavior.
- Validate concurrency safeguards.
- Validate responsive layouts.
- Validate usability.
- Validate lightweight intelligent capabilities.

## Phase 12 — Research alignment and final defense

- Update research objectives.
- Reconcile obsolete chatbot and RAG requirements.
- Update methodology.
- Update system diagrams.
- Update data models.
- Update functional requirements.
- Update use cases.
- Update testing procedures.
- Document actual AI implementation.
- Document actual evaluation results.
- Prepare final defense demonstration.
- Document remaining limitations.

The roadmap may be adjusted according to technical dependencies, but no approved functional requirement should be silently omitted.

---

# 36. TESTING REQUIREMENTS

Testing must be focused, reproducible, and based on actual implementation.

## 36.1 Registry and enrollment testing

Test:

- Valid registrar CSV.
- Missing required columns.
- Malformed CSV.
- Invalid institutional emails.
- Invalid student numbers.
- Duplicate student numbers.
- Duplicate emails.
- Conflicting identities.
- Invalid program codes.
- Ineligible enrollment.
- Existing account reconciliation.
- Existing privileged account conflict.
- Unauthorized Admin2 import.
- Unauthorized staff import.
- Unauthorized direct endpoint calls.
- Unauthorized database writes.
- Repeated import.
- Concurrent import.
- Interrupted import.
- Retry safety.
- Large synthetic roster processing with at least 1,000 records.
- Continuing student enrollment.
- Year-level advancement.
- Membership changes.
- Incomplete roster reconciliation.
- Confirmed enrollment termination.
- Returning student handling.

## 36.2 Invitation and activation testing

Test:

- Eligible student invitation.
- Ineligible student invitation rejection.
- Unauthorized invitation sending.
- Duplicate invitation prevention.
- Invitation expiration.
- Invitation revocation.
- Invitation replay.
- Wrong institutional email.
- Activation without approval.
- Password setup.
- Locked academic field protection.
- Profile completion.
- Identity conflict.
- Existing account activation.
- Bulk invitation retry.
- Bulk approval.
- Stale approval attempt.
- Account access before verification.
- Account access after complete verification.
- Public registration bypass attempts.

Use controlled test recipients rather than sending test invitations to unapproved real students.

## 36.3 Academic workflow testing

Test:

- Ticket submission.
- Duplicate submission prevention.
- Manual category selection.
- Intelligent category suggestion.
- Student override.
- Staff correction.
- Stale category correction.
- Protected file access.
- Staff assignment.
- Action Required.
- Student clarification.
- Authorized resolution.
- Appointment booking.
- Double-booking prevention.
- Concurrent booking.
- Rescheduling.
- Cancellation.
- Queue progression.
- Concurrent Call Next operations.
- Faculty classroom changes.
- Cohort targeting.
- Academic schedule updates.
- Announcement expiration.

## 36.4 Notification testing

Test:

- Persistent notification creation.
- Correct recipient targeting.
- Unauthorized recipient exclusion.
- Multiple devices.
- Invalid tokens.
- Token ownership.
- Logout behavior.
- Disabled notification permissions.
- Temporary delivery failures.
- Retry behavior.
- Duplicate prevention.
- Queue alerts.
- Appointment reminders.
- Classroom notifications.
- Academic announcements.
- Notification read/unread.
- Deep links.
- Protected detail access.
- Actual native push delivery on authorized test devices.

Distinguish mocked delivery tests from actual device delivery.

## 36.5 Intelligent capability evaluation

For inquiry classification, evaluate:

- Accuracy.
- Precision.
- Recall.
- Macro F1-score.
- Confusion matrix.
- Per-category performance.
- Multilingual performance.
- Uncertainty handling.

For intelligent search, evaluate:

- Relevant result retrieval.
- Precision at K.
- Recall at K.
- Ranking effectiveness.
- Outdated content exclusion.
- Unauthorized content exclusion.
- No-result handling.

For duplicate detection, evaluate:

- Correct duplicate suggestions.
- Incorrect duplicate suggestions.
- False-positive rate.
- Relevant similarity thresholds.

For waiting-time estimation, evaluate:

- Actual versus estimated waiting time.
- Mean absolute error.
- Estimate availability.
- Data sufficiency.
- Prediction limitations.

Do not fabricate actual performance or use training examples as independent evaluation evidence.

## 36.6 Security testing

Test:

- Cross-user data access.
- Unauthorized role operations.
- Admin2 privilege escalation.
- Protected Admin1 identity.
- Unauthorized roster imports.
- Unauthorized student approval.
- Direct registration bypass.
- Invalid CAS memberships.
- Expired enrollments.
- Archived account access.
- Protected file retrieval.
- Unauthorized notification recipients.
- Unauthorized academic data modification.
- Secret exposure.
- Input validation.
- Concurrent protected operations.

## 36.7 UI/UX testing

Test representative workflows across:

- Student mobile.
- Student browser fallback.
- Faculty web.
- Staff web.
- Admin1 web.
- Admin2 web.

Evaluate:

- Task completion.
- Navigation clarity.
- Time to complete common tasks.
- User errors.
- Discoverability.
- Visual hierarchy.
- Accessibility.
- Mobile responsiveness.
- Desktop usability.
- Error recovery.

Do not fabricate usability participants or findings.

## 36.8 Technical regression checks

Run relevant:

- Backend TypeScript checks.
- Backend automated tests.
- Frontend TypeScript checks.
- ESLint.
- Clean Expo web export.
- SQL regression tests.
- Browser acceptance testing.
- Native device testing where available.

Report actual results, failures, unresolved issues, and untested functionality.

---

# 37. MANDATORY DEVELOPMENT AND CODE QUALITY RULES

Use clean, readable, maintainable, idiomatic code.

Avoid AI slop.

Specifically avoid:

- Excessive boilerplate.
- Duplicate services.
- Duplicate UI components.
- Unnecessary abstractions.
- Bloated utility files.
- Unnecessary wrappers.
- Unnecessary custom frameworks.
- Excessive comments.
- Excessive configuration layers.
- Speculative future infrastructure.
- Unnecessary dependency installations.
- Unnecessary dependency upgrades.
- Broad unrelated refactoring.
- Hardcoded demonstration values in real dashboards.
- Decorative features that provide no practical value.
- Unnecessarily complicated business logic.

Reuse existing components, services, hooks, types, and database structures where appropriate.

Refactor only when justified by maintainability, security, functional correctness, or the actual redesign.

Do not rewrite functional modules simply to change coding style.

Prefer simple, focused, understandable solutions.

Every significant change must have a clear reason.

---

# 38. GIT, HOSTED DATABASE, AND DEPLOYMENT RESTRICTIONS

Do not:

- Push directly to main.
- Rewrite Git history.
- Discard existing user changes.
- Execute destructive Git commands without approval.
- Commit credentials.
- Expose environment secrets.
- Reset the hosted database.
- Delete existing institutional records without approval.
- Replay previously applied migrations.
- Apply unapproved hosted migrations.
- Modify hosted RLS or Storage policies without approval.
- Modify protected administrator identities.
- Change hosted authentication settings without approval.
- Send bulk invitations to real students without authorization.
- Send mass push notifications without authorization.
- Promote Preview deployments to Production without approval.
- Purchase hosting services.
- Purchase AI services.
- Purchase email services.
- Purchase developer memberships.
- Publish native applications to stores without approval.

Use synthetic data and isolated testing where practical.

Inspect existing migration-history discrepancies before proposing hosted deployment.

Do not use public signup, wildcard CORS, broad database privileges, or disabled security controls as shortcuts.

---

# 39. REQUIRED DOCUMENTATION AND DELIVERABLES

Maintain a concise and authoritative documentation set.

Avoid generating numerous repetitive reports.

Update existing project documentation where necessary:

- `AGENTS.md`
- `CLAUDE.md`
- `PRD.md`
- `ARCHITECTURE.md`
- `RULES.md`
- `DESIGN.md`
- `MEMORY.md`

Reconcile obsolete chatbot and generative RAG requirements.

## 39.1 Master system inventory and roadmap

Create or update:

`docs/MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md`

Include:

- Every actual user role.
- Every existing and approved future module.
- Every actual screen and route.
- Related user actions.
- Implementation status.
- Backend services.
- Database entities.
- Authorization requirements.
- Test coverage.
- Remaining gaps.
- Development priorities.

Maintain one authoritative roadmap.

## 39.2 Final implementation report

Create or update:

`docs/reviewer/CAS_ASSIST_FINAL_REDESIGN_AND_IMPLEMENTATION_REPORT.md`

Include:

1. Repository baseline.
2. Actual changes implemented.
3. Student Registry implementation.
4. Registrar CSV import implementation.
5. Invitation workflow implementation.
6. Existing account reconciliation.
7. Semester lifecycle implementation.
8. Admin1/Admin2 authorization.
9. UI/UX redesign.
10. Student native application.
11. Student web fallback.
12. Staff web portal.
13. Faculty web portal.
14. Administrative web portal.
15. Chatbot retirement.
16. Four intelligent capability groups.
17. Academic advising completion.
18. Appointment and queue management.
19. Notification architecture.
20. Native push delivery status.
21. Database changes.
22. Security changes.
23. Files modified.
24. Test results.
25. Build results.
26. Hosted deployment status.
27. Remaining limitations.
28. Actual blockers.
29. Research alignment.
30. Final development checklist.

Update the report after meaningful development milestones.

Do not create a separate lengthy report for every minor change.

---

# 40. RESEARCH ALIGNMENT

The revised project must preserve the original academic service objectives while adapting the previous chatbot-centered research requirements.

The research paper must eventually reflect:

- Registrar-verified enrollment management.
- Invitation-based registration.
- Protected account governance.
- Academic advising workflows.
- Native student mobile application.
- Administrative web portal.
- Academic appointment scheduling.
- Virtual queue management.
- Targeted academic communication.
- Native push notifications.
- Lightweight intelligent inquiry classification.
- Intelligent information retrieval.
- Academic service optimization.
- Intelligent administrative decision support.

The previous generative RAG and chatbot requirements must be explicitly reconciled with the adviser-approved revised direction.

Do not silently alter research findings or claim that unimplemented features exist.

Identify required changes to:

- Project title.
- Statement of the problem.
- General objectives.
- Specific objectives.
- Scope and limitations.
- Conceptual framework.
- System architecture.
- Use case diagrams.
- Data flow diagrams.
- System flowcharts.
- Database design.
- Functional requirements.
- AI methodology.
- Evaluation instruments.
- Testing methodology.

Preserve the intent of the original 22 research modules wherever still applicable.

Replace obsolete chatbot-specific functionality with the approved intelligent search and inquiry assistance workflows.

Do not claim institutional approval that has not been established.

---

# 41. FINAL CAPSTONE DEMONSTRATION WORKFLOW

The completed system should support the following connected demonstration:

1. Admin1 signs into the administrative web portal.
2. Admin1 opens the Student Registry.
3. Admin1 uploads a synthetic registrar enrollment CSV.
4. The system validates the file.
5. The system identifies valid records, duplicates, and conflicts.
6. Admin1 reviews the import preview.
7. Admin1 confirms eligible records.
8. Admin1 sends an authorized student invitation.
9. The student receives an institutional activation email.
10. The student accepts the invitation.
11. The student establishes a secure password.
12. The student reviews locked registrar-verified academic information.
13. The student completes the required profile.
14. The system cross-checks identity and eligibility.
15. Admin1 reviews the verification outcome.
16. Admin1 approves the eligible student.
17. The student gains access to the mobile application.
18. The student searches for academic assistance using intelligent search.
19. The student creates an advising request.
20. Naive Bayes suggests an appropriate category.
21. The student accepts or overrides the suggestion.
22. The student submits the request.
23. Staff receives the request through the web portal.
24. Staff assigns or routes the request.
25. Staff requests clarification.
26. The student receives a native push notification.
27. The student responds using the same ticket.
28. The student books an academic appointment.
29. The system prevents conflicting bookings.
30. The student views queue position where applicable.
31. The student receives an approaching-turn notification.
32. The student receives a current-turn notification.
33. Faculty publishes an authorized classroom change.
34. Only verified affected students receive the notification.
35. Staff resolves the academic request.
36. The student receives a resolution update.
37. Admin2 reviews authorized operational reports.
38. The system demonstrates intelligent inquiry and knowledge-gap analysis.
39. Admin1 imports a subsequent synthetic semester roster.
40. The system reconciles continuing and changed memberships.
41. The system demonstrates that Admin2 cannot perform prohibited roster or provisioning operations.
42. The system demonstrates denied unauthorized student record access.
43. Researchers present actual usability, security, functionality, and intelligent capability evaluation evidence.

Do not treat demonstration scripts as proof of completed functionality until actual acceptance tests pass.

---

# 42. OUT-OF-SCOPE FEATURES

Do not expand CAS ASSIST into an unrelated university ERP, registrar system, or general-purpose AI platform.

Out-of-scope features include:

- Standalone generative AI chatbot.
- Generative RAG.
- Autonomous AI agents.
- Paid LLM integrations.
- Automated academic decision-making.
- Automated academic waiver approval.
- Grade encoding.
- Automated grading.
- Official enrollment processing.
- Official transcript issuance.
- Tuition payments.
- Financial transactions.
- Graduation approval.
- Official clearance approval.
- Payroll.
- Employee management.
- Facial recognition attendance.
- Unrestricted physical office surveillance.
- Unauthorized SIS modifications.
- Unauthorized LMS modifications.
- Full university-wide office management.

Academic appointments, virtual service queues, registrar-verified roster reconciliation, relevant student check-ins, and academic notifications remain within scope.

---

# 43. FINAL SUCCESS CRITERIA

The final CAS ASSIST application is considered complete only when:

## Student Registry

- Admin1 can upload registrar-verified enrollment records through CAS ASSIST.
- The import supports approximately 1,000 or more records.
- Validation identifies invalid records and conflicts.
- Duplicate imports do not create duplicate identities.
- Eligible students receive controlled institutional invitations.
- Students securely activate their accounts.
- Registrar-supplied information remains protected.
- Final access approval remains controlled by Admin1.
- Semester enrollment reconciliation preserves eligible continuing accounts.
- Unauthorized registration bypasses are blocked.
- Routine administrative onboarding does not require Supabase Dashboard.

## User experience

- Every role has a clearly organized workspace.
- Every screen has a recognizable primary purpose.
- Necessary actions are discoverable.
- Dashboards are concise and actionable.
- Excessive visual clutter is removed.
- The interface remains consistent and aesthetically functional.
- Mobile and desktop experiences are appropriately designed.

## Academic services

- Students can create and track advising requests.
- Staff can complete ticket lifecycles.
- Supporting files are protected.
- Students can schedule academic appointments.
- Appointment conflicts are prevented.
- Queue progression is consistent.
- Queue estimates are explainable.
- Faculty can publish authorized classroom updates.
- Official announcements and academic events are centralized.

## Intelligent assistance

- The standalone chatbot is retired.
- Generative RAG is no longer required.
- The existing Naive Bayes classifier remains operational.
- Intelligent inquiry processing assists actual workflows.
- Intelligent information retrieval provides useful academic search.
- Academic service optimization improves service coordination.
- Intelligent decision support provides actionable operational insights.
- AI does not control consequential academic decisions.
- The system remains usable without intelligent assistance.

## Mobile and notifications

- Students have a tested native Android application.
- iOS compatibility and distribution status are accurately documented.
- Students have a responsive browser fallback.
- Staff, faculty, and administrators have working web portals.
- Important events create persistent notifications.
- Native push notification delivery is tested.
- Notification recipients are correctly isolated.
- Queue, appointment, classroom, and announcement alerts work appropriately.

## Security and research

- Admin1/Admin2 restrictions are enforced.
- Verified CAS membership controls student access.
- Unauthorized cross-user access is prevented.
- Protected operations remain audited.
- Credentials and private records remain protected.
- Security and functional regression tests pass.
- Actual usability and intelligent capability evaluation results are documented.
- Research documentation accurately represents the final implementation.
- Remaining institutional, infrastructure, and distribution limitations are disclosed.

---

# 44. EXECUTION INSTRUCTIONS

Begin with the actual repository.

Do not rebuild CAS ASSIST from scratch.

Do not blindly implement every proposed table or screen as a separate component.

Reuse existing foundations.

Determine the smallest reliable implementation necessary to satisfy each approved requirement.

Proceed incrementally.

Prioritize the registrar-verified Student Registry because reliable student identity, enrollment eligibility, and cohort relationships are foundational dependencies.

Investigate native compatibility and notification infrastructure early.

Preserve existing functionality while implementing the redesigned interfaces.

Retire unnecessary chatbot-related functionality safely.

Keep intelligent assistance lightweight and integrated into actual workflows.

Do not repeatedly request approval for routine local development already covered by these instructions.

Do not stop merely because a planning document has been completed.

Continue with approved local implementation and testing.

Stop only when a genuine blocker requires:

- Institutional confirmation.
- Access credentials.
- Registrar-approved data.
- Authorized email infrastructure.
- Hosted database changes.
- Hosted authentication configuration changes.
- Destructive operations.
- Production deployment authorization.
- Mass email or notification authorization.
- Billing authorization.
- A significant security or architectural decision.

When encountering uncertainty, distinguish:

- Verified facts.
- Existing implementation.
- Historical reports.
- Proposed functionality.
- Assumptions.
- Synthetic test material.
- Institutional decisions requiring confirmation.

Do not fabricate progress.

Do not overengineer.

Do not introduce AI merely to make the capstone appear technologically advanced.

Our final objective is to develop a secure, complete, maintainable, intuitive, aesthetically functional, cross-platform academic service management system with trustworthy registrar-based student identity, reliable mobile communication, and practical intelligent workflow assistance.

**The final development philosophy is: simple on the surface, intelligent underneath, and secure at every boundary.**