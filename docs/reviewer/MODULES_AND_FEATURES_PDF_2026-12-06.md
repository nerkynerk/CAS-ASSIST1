# Modules and features PDF (December 6, 2026)

## 1. What was done
- Owner request: generate a PDF that lists every module and feature of the project.
- Added `docs/CAS-ASSIST_MODULES_AND_FEATURES.pdf`: 16 pages, US Letter.
- No application code, configuration, database or deployment changed.

## 2. How it is organized
- **Part 1:** the 22 modules from Chapter 3, §3.4 of the paper, in its six domains.
  - Each module gives its place in the app, who uses it and the features it has.
  - An amber note marks each module that works differently from the paper:
    - modules 1 and 3: invitation-only sign-up and Admin1-run term access;
    - module 4: no backlog index;
    - module 6: no file compression;
    - module 11: BM25 instead of vectors, and the knowledge base is still provisional;
    - module 17: no announcement images.
- **Part 2:** 12 supporting modules (A–L), each with the requirement or decision behind it:
  - document requests, the in-person desk line, office visits, notifications, Services and FAQ;
  - Student Registry, class rosters, accounts, knowledge base, rooms;
  - role home pages, profile.
- **Part 3:** platforms, technology, API endpoints, security, tests and the evaluation kit.
- **Part 4:** scope boundaries, items not in this release, items waiting on CAS or the owner, and verification status.

## 3. Sources and checks
- **Features were taken from the source code**, read directly:
  - `Frontend/src/app/*`, `Frontend/src/components/*` and `Frontend/src/lib/*`;
  - `Backend/src/app.ts`, `Backend/src/routes/*` and `Backend/src/services/queue-model.ts`;
  - `Backend/src/rag/*` and the migration list.
- **Requirement codes and decisions** came from `PRD.md` §4, §12–15, and the module names from the paper text.
- **Corrections made while checking the code:**
  - the class schedule shows a moved room, but only Home and Updates refresh live;
  - there are 13 backend test files, not 14;
  - health and invitation endpoints are public, so the security list says "protected API call".
- **Rendering:**
  - printed with system Chrome (Playwright), with the app's own fonts (Albert Sans, Public Sans) embedded;
  - every page was rendered to an image with pdf.js and inspected;
  - page-break fixes: the index ends on page 2, no near-empty pages, and notes stay with their module.
- **Not verified:** the PDF has not been checked in other PDF readers, and it has not been printed on paper.

## 4. Outstanding
- The PDF describes commit `cdedec9`. It needs regenerating after further feature changes.
- The HTML source is in the session scratchpad only, not in the repository.

## 5. Risk and rollback
- No runtime risk.
- Rollback: delete `docs/CAS-ASSIST_MODULES_AND_FEATURES.pdf` and this report.
