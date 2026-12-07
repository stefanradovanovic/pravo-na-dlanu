# Sources and data contract

Canonical catalog: [PIS register](https://www.pravno-informacioni-sistem.rs/reg-search).
The catalog includes all records classified as Устав (19) or Закон (53) in the current PIS roots 458 (national) and 459 (education). It also includes the National Assembly Rules of Procedure, PIS record 420235, from the National Assembly subcategory of the national register. International treaty register 206 and the historical Gazette archive are excluded. Current-register membership determines inclusion regardless of publication year. PIS also retains some older acts that were never formally repealed, with editorial notes.

The public register's own application uses these unauthenticated endpoints:

- `https://reg.pravno-informacioni-sistem.rs/api/standardSearch/filter`
- `https://reg.pravno-informacioni-sistem.rs/api/regAreas?parentId=...`
- `https://di.pravno-informacioni-sistem.rs/REG/advancedSearch`
- `https://reg.pravno-informacioni-sistem.rs/api/viewAct/{uuid}?lawActId={registryId}`
- `https://reg.pravno-informacioni-sistem.rs/api/viewPdf?actId={registryId}`

The importer respects the search's 500-row limit by partitioning categories recursively and reconciling every parent's expected count. UUIDs (or `reg-{id}` for PDF records) provide canonical identity. Two concurrent requests, a small delay and limited retries avoid uncontrolled request volume. Authentication failures are not bypassed.

HTML is converted as a whole document. Complex tables are retained as HTML inside Markdown and sanitized at rendering. Notes and transitional provisions remain part of the document. Linked attachments and external images are linked, not locally archived. HTML formatting conversion is not legal editorial consolidation.

Keep each complete text in one Markdown file. For a reviewed Gazette transcription record the exact publication, pages, source URL, source checksum, access date and transcription checksum. Keep editorial notes separate. Never publish PDF files or viewer assets. If no complete text is available, mark the entry source-only pending review.

Each record retains title, publication references, categories, subregister, source IDs/URLs, download time and SHA-256. `content/registry.json` contains the machine-readable coverage report. `npm run laws:audit` checks IDs, source URL correspondence, metadata, file counts, normalized duplicate bodies and title candidates. Same-name records need source review, not automatic deletion.

`npm run laws:sync` bypasses the local resume cache and downloads a fresh snapshot. `npm run laws:resume` is only for interrupted imports; it does not certify freshness. A failed import leaves the published snapshot intact and writes `.cache/sync-report.json`. New sources do not automatically validate old educational explanations.

The daily GitHub workflow refreshes and validates the repository snapshot. A public website must also rebuild/deploy after a successful source refresh. GitHub may pause scheduled workflows in inactive repositories. Always show the actual per-document retrieval date.

Primary source explanation: [official register help](https://fp.pravno-informacioni-sistem.rs/StaticPageFiles/Help_REG.html).

## Source integrity and duplicate review

Only HTTPS hosts under `pravno-informacioni-sistem.rs` are accepted as legal sources. Other official sites are not used as fallbacks. `content/source-issues.json` identifies known bad PIS responses. One incorrect domestic HTML body is quarantined using its exact checksum; if it changes, refresh stops for review. The correct law is supplied from the public PIS Gazette PDF, printed pages 2–3 of SCG 27/2003 (physical pages 2 and 47). New, unknown download failures prevent publication. Fresh syncs also verify the recovered PDF checksum, and audits verify the Markdown transcription before publication.

The December 6, 2026 snapshot contains 847 complete texts, including the 11 articles of act 106 transcribed from SCG 27/2003. See the registry report for current counts. Access dates do not establish legal validity. External attachments remain at the source.

Deduplication first uses the normalized title and original Gazette issue/year/page. `content/source-corrections.json` can hold reviewed corrections for erroneous PIS citations; none are needed in this domestic snapshot. Any merged source entries retain their original citation and checksum as aliases. Same-name laws from different publications and different acts in one Gazette issue stay separate. Automated checks found no repeated canonical IDs, legal identities or normalized complete bodies in this snapshot.

The [quiz question bank](../content/quiz-questions.md) contains the fictional scenarios, prompts, answer keys and feedback used by the quiz. Article explanations, learning examples, glossary entries and source pins live in `content/learning.json`. References use the PIS catalog and open the canonical whole law. The daily refresh does not certify or automatically update the editorial explanations.

The `articles` array contains article-based lessons and exercises. The `glossary` object powers `/ucenje/recnik` and stores entries under topics with separate examples and source references. Each entry cites at least one PIS law and retains the version and access date used for its definition. When a source changes or leaves the catalog, the glossary shows a note alongside the saved citation. The [editorial research inventory](recnik-urednicko-istrazivanje.md) records the original selection and its source decisions.

Law-reader examples are withheld when their saved source citation changes, their pinned source checksum changes, or the referenced article anchor disappears. The reader shows how many examples await comparison and keeps the complete law available. Examples with a `practice` pin share the quiz source checks. Older examples without that pin use the saved law-level citation from `content/laws.json`; those legacy entries cannot detect a body change that retains the same citation. No refresh silently advances editorial source pins.
