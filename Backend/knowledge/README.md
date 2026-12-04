# CAS Assist knowledge pack

The assistant answers only from documents in the `knowledge_documents` table. This folder holds the initial pack that seeds that table.

## Provenance

The College of Arts and Sciences has not yet supplied its student handbook or office memos. Until it does, `documents/` contains a **provisional reference pack** written for the capstone. Every provisional document:

- describes practices that are common in Philippine colleges and universities;
- says plainly when New Era University or the CAS office may do things differently;
- is stored with `source_type = provisional_reference` and `status = provisional`. The database refuses to mark this kind of material as approved CAS policy;
- is shown to students with the label "General guidance, not yet confirmed by the CAS office".

The `app-guide-*` documents describe how CAS Assist itself works. They are maintained by the development team and stored as `app_guide`.

**None of these documents states an official NEU or CAS rule.** Replace them with official content through Management, then Knowledge base, once the CAS office provides it. Approving an official document records who approved it and when.

## Format

Each file is Markdown with a front matter block:

```
---
slug: kebab-case-unique-id
title: Title shown as the source
category: snake_case_topic
source_type: provisional_reference | app_guide
status: provisional | approved        (app guides only may be approved here)
audience: student, faculty, staff, super_admin
keywords: comma-separated English, Filipino and Taglish search terms
summary: One sentence.
source_note: Where the content comes from.
---
# Title

## Section heading
Section text. Each section becomes one retrieval chunk.
```

## Building the seed

`npm run knowledge:seed` regenerates `supabase/migrations/202611280010_provisional_knowledge_seed.sql` from these files. A unit test fails when the migration and the files disagree. The seed inserts only documents whose slug is new, so edits made later in the web application are never overwritten.

## Evaluation

`evaluation/questions.json` holds labelled questions (English, Filipino, Taglish, out-of-scope and decision requests). Run `npm run evaluate:rag` for retrieval and abstention metrics. The method and targets are described in `docs/research/EVALUATION_AND_BASELINE_PLAN.md`.
