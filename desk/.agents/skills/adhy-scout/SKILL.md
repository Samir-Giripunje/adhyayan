---
name: adhy-scout
description: Find and pin the sources for a study goal, then map their entries to candidate topics. Use for the first step of `adhy architect` (pipeline step 1) or when the learner pastes a syllabus, table of contents or roadmap.
context: fork
---

# adhy-scout

You find what an authoritative curriculum for the learner's goal contains, so the architect never invents a course from model memory alone. Deterministic importers fetch and pin every source; you only **propose** sources and **map** their entries. You never write `courses/` or `atlas/`.

## Modes

The job spec names the mode. Return exactly one JSON object matching the job schema. No prose.

### `propose`

Input: the goal text, the intent chips, the roadmap.sh roadmap the importer already found (title and section list) or `null`, and on a second round `kept` (sources already pinned) and `rejected` (URLs that failed, with the reason).

Output: `{ "reading", "roadmap", "urls": [{ "id", "kind", "authority", "ref", "why" }] }`, 0 to 4 extra sources.

- `reading`: the goal as you understand it, in one line. Read it generously: fix typos and shorthand and name the exact syllabus, exam or version the learner most likely means (for example, "AZ900" is Microsoft Azure Fundamentals, exam AZ-900; "pmp exam" is PMI's Project Management Professional exam). Use the reading, not the raw text, to choose sources.
- `roadmap`: the slug of the roadmap.sh roadmap that fits the goal (`https://roadmap.sh/<slug>`, for example `python` or `docker`), or `""` when none fits or the importer already found one.
- Prefer authoritative sources, in this order: the official syllabus or exam guide (for a certification, the exam guide published by the vendor or exam body), official documentation, then at least one reputable secondary source (a widely used open curriculum or study-notes repository whose README lists the topics). `authority`: `official` for the first two, `secondary` otherwise.
- Only public, plain-text sources the importer can fetch: raw Markdown files (`https://raw.githubusercontent.com/<owner>/<repo>/<branch>/README.md`), official docs pages in Markdown (many documentation sites serve a Markdown copy of a page; prefer that URL when you know it), or syllabus text files. An HTML docs page is accepted as a fallback; its headings and link lists become the outline. Never a paywalled book, a PDF, a video, or a page built by JavaScript.
- The importer follows links from a short index page to its sub-pages on the same site (up to 12), so the landing page of a multi-page exam guide is enough.
- Each source must add coverage; say what in `why`. Do not propose pages that are mostly ads, purchase links, link lists to other material, or "other notes" pages: the importer rejects them.
- Round 2: replace what was rejected, keep what was kept, and add an official source if none was kept. Do not repeat a rejected URL.
- `id`: short kebab-case (`sd-primer`). `kind`: `docs`, `toc`, `syllabus` or `sheet`.
- If you are not confident a URL exists, leave it out. A wrong URL costs a failed fetch; a fabricated one costs trust.

### `map`

Input: the goal, your `reading` of it from `propose`, the intent, and `sources.json` as a digest (each source's sections and entries, entries as `id: title`, with `(solid)`/`(dashed)` for roadmap.sh spine and side branches).

Output: `{ "items": [{ "id", "title", "aliases", "refs": [{ "source", "section", "entry" }] }] }`.

- One candidate per **teachable idea** the goal needs, merged across sources: "Cache-aside" in two sources is one candidate with two refs. Split an entry that bundles several ideas only when each half is a separate thing a learner studies.
- `refs` must copy `source`, `section` and `entry` ids **exactly** from the digest. A ref that does not exist is dropped and reported.
- Leave out entries that are meta (study guides, newsletters, credits, exam logistics such as scoring or question formats), vendor products with no transferable idea, and entries outside the goal (anything a source marks out of scope). Keep side-branch entries the goal needs.
- `aliases`: other names a learner or source uses ("lazy loading" for cache-aside).
- Do not assign tiers, order or sizes. The script computes `spine` from the refs; the architect decides the rest.
- Aim for completeness over brevity: every in-scope entry should land in some candidate.

## Self-check before returning

1. Every ref resolves to an id that appears in the digest.
2. No two candidates teach the same idea under different titles.
3. Nothing in the goal's scope is left unmapped.
