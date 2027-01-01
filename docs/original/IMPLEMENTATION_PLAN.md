# Baseball Ontario Knowledge Platform
## Master Implementation Plan

**Project:** Independent searchable Baseball Ontario / PlayOBA knowledge reference  
**Primary sources:** https://www.playoba.ca and https://ondeck.baseballontario.com  
**Hosting:** GitHub Pages, with optional custom domain  
**Status:** Planning baseline

---

## 1. Vision and objectives

Build an independent, searchable reference website that helps users locate Baseball Ontario and PlayOBA rules, policies, procedures, constitutions, forms, announcements and other relevant publications.

The site is an unofficial quick-reference resource. It must always link to the original source and remind users that official publications are authoritative.

Objectives:

1. Collect and catalogue approved source material.
2. Extract searchable text from web pages and supported documents.
3. Provide full-text search, filters and useful result snippets.
4. Preserve source URLs and document provenance.
5. Track content changes and collection freshness.
6. Provide browser-local bookmarks, folders and personal notes without accounts.
7. Provide a public System Status page showing collection and indexing health.
8. Keep the initial release maintainable and inexpensive.

### Initial non-goals

- Replacing PlayOBA or ONDeck.
- Offering official interpretations of rules.
- Bypassing authentication or access controls.
- Publishing confidential or restricted material.
- Requiring accounts or a central database for bookmarks.
- Treating AI-generated answers as authoritative.

---

## 2. Website features

### 2.1 Search

Support full-text search across indexed content, with filters for:

- Source website
- Category
- Document type
- Season or year
- Publication/effective date, where available

Show relevance-ranked results with title, source, short matched excerpt, last-checked information and a link to the original resource.

Suggested categories:

- Rules and regulations
- Policies
- Procedures
- Constitution and bylaws
- Forms and templates
- Competition and tournament information
- Player eligibility and releases
- Coaching and safety
- Announcements and news
- Other / unclassified

Do not force uncertain documents into a category.

### 2.2 Document detail

Each document view should include:

- Title and source website
- Original URL
- Category and document type
- Publication date, effective date or season, if known
- Last successfully checked date
- Last detected content-change date
- Collection status
- Extracted text or useful excerpts, subject to permissions
- Bookmark control and personal notes
- Link to the authoritative source

Keep publication date separate from last-checked date.

### 2.3 Bookmarks and personal notes

Use browser `localStorage` for the initial release.

Requirements:

- No account or login.
- Bookmark whole documents and, where stable anchors exist, individual sections.
- Add personal notes.
- Create and manage custom folders.
- Search saved bookmarks and notes.
- Remove bookmarks and folders.
- Export and import bookmarks/notes as validated JSON.
- Handle malformed imports and unavailable local storage gracefully.

Privacy notice:

> Bookmarks, folders and personal notes are stored locally in this browser. They are not uploaded to the project website. Clearing browser data or changing devices may remove or make this information unavailable.

Do not store credentials or restricted source documents in localStorage.

### 2.4 Change tracking

- Calculate SHA-256 hashes of normalized extracted content or source bytes.
- Compare new successful collections with the last successful version.
- Record detected changes and timestamps.
- Avoid false change alerts caused by irrelevant page elements such as navigation or rotating banners.
- Show a “changed since last check” indicator when appropriate.

### 2.5 System Status

Show:

- Last collection attempt and last success by source
- Last successful index build
- Overall collection health
- Known, successful, changed, failed and skipped resource counts
- Unsupported document counts
- Authentication health where relevant, without exposing account details
- Known collection limitations

A successful run must not imply every known resource is current. Report partial failures.

---

## 3. Sources and collection policy

### 3.1 Source registry

Maintain one central source registry. Example:

```json
{
  "source_id": "playoba",
  "display_name": "PlayOBA",
  "base_url": "https://www.playoba.ca",
  "enabled": true,
  "public_first": true,
  "collection_frequency": "daily",
  "permission_review_status": "pending"
}
```

Add ONDeck as a separate source. Its authenticated fallback must be disabled by default until permissions and terms have been reviewed.

### 3.2 Supported formats

The collector should support:

- Public HTML
- PDF
- DOCX
- XLSX
- Other formats only after a reliable processor is added

A PDF copy is not required. Extract text directly from supported web pages and Office documents where practical.

### 3.3 ONDeck public-first strategy

Follow the detailed requirements in `updated.md`.

Summary:

1. Attempt public retrieval first.
2. Classify login redirects and login-page responses accurately.
3. Do not assume HTTP 403 proves that login will grant access.
4. Use authenticated access only when the account is authorized and automated access is permitted.
5. Keep authenticated fallback disabled until permission review is complete.
6. Store session material only in approved secret storage.
7. Never commit cookies, tokens, passwords or browser profiles.
8. Never bypass login, CAPTCHA, access controls or technical restrictions.
9. Do not publish restricted content without explicit authorization.
10. Report session expiry and collection failures in System Status.

If automated authenticated collection is not permitted, use a manual source-link or maintainer-assisted ingestion process.

---

## 4. Technical architecture

Keep collection, processing, indexing and frontend presentation separate.

### 4.1 Frontend

Suggested stack:

- React
- TypeScript
- Vite
- Tailwind CSS
- MiniSearch or a comparable browser-side search library

Responsibilities:

- Search and filters
- Search results and document details
- Bookmarks and notes
- Local import/export
- System Status
- Responsive and accessible layouts

### 4.2 Collector and processors

Suggested stack:

- Python
- `requests` or `httpx`
- BeautifulSoup
- Playwright only when browser rendering is necessary and permitted
- PyMuPDF for PDF extraction
- `python-docx` for DOCX
- `openpyxl` for XLSX

Responsibilities:

- Read source configuration.
- Discover resources within approved scope.
- Retrieve pages and documents.
- Classify access and failure states.
- Extract and normalize text.
- Capture metadata and hashes.
- Detect changes.
- Generate index data and collection reports.

Prefer ordinary HTTP retrieval where it works; do not use browser automation for every page.

### 4.3 Search index

For the first release, generate static JSON index files during collection and load them in the frontend.

Keep records compact. Never place credentials or restricted document text in public JSON.

### 4.4 Hosting and automation

- GitHub repository for source code and history.
- GitHub Pages for the static website.
- GitHub Actions for scheduled collection, validation and deployment.
- GitHub Actions Secrets for approved credentials/session material.

Validate generated data before deployment. A partial or failed collection must not silently replace a healthy index with incomplete data.

### 4.5 Custom domain

GitHub Pages supports a custom domain. Domain registration and DNS hosting are separate services. Configure the domain in GitHub Pages, set the required DNS records, and enable HTTPS after validation.

---

## 5. Suggested repository structure

```text
baseball-ontario-knowledge/
├── .github/
│   └── workflows/
│       ├── collect.yml
│       ├── validate.yml
│       └── deploy.yml
├── collector/
│   ├── sources/
│   ├── access/
│   ├── parsers/
│   ├── normalization/
│   ├── indexing/
│   ├── reporting/
│   └── tests/
├── data/
│   ├── sources/
│   ├── index/
│   ├── status/
│   └── change-history/
├── public/
├── src/
│   ├── components/
│   ├── pages/
│   ├── features/
│   │   ├── search/
│   │   ├── documents/
│   │   ├── bookmarks/
│   │   └── status/
│   ├── services/
│   ├── types/
│   └── styles/
├── scripts/
├── tests/
├── .gitignore
├── .env.example
├── README.md
├── IMPLEMENTATION_PLAN.md
├── updated.md
├── package.json
└── pyproject.toml
```

Inspect the actual repository before creating or moving files. Adapt this layout to existing conventions.

---

## 6. Data model

Use stable document identifiers that do not depend solely on titles.

Suggested document record:

```json
{
  "document_id": "playoba-example-rule",
  "source_id": "playoba",
  "title": "Example Document Title",
  "canonical_url": "https://www.playoba.ca/example",
  "document_type": "html",
  "category": "Rules and Regulations",
  "publication_date": null,
  "effective_date": null,
  "season": null,
  "last_checked_at": "2026-01-01T00:00:00Z",
  "last_changed_at": null,
  "content_hash": "sha256-value",
  "collection_status": "success",
  "access_method": "public",
  "text": "Extracted searchable text..."
}
```

This is an illustrative schema, not real source content.

Keep these concepts separate:

- **Source:** publishing website or organization.
- **Resource:** page or downloadable file.
- **Document:** normalized content and metadata used by search.
- **Version:** previous or current content state.
- **Collection run:** an attempt to retrieve and process resources.

Do not place large binary files in the frontend bundle. Store only data needed by the website, subject to permissions and repository size limits.

---

## 7. Collection schedule and workflow

Suggested initial frequencies, subject to site terms, load and observed update patterns:

| Content type | Frequency |
|---|---:|
| Rules, policies, procedures and bylaws | Daily |
| News and announcements | Every 6 hours |
| Historical/archived resources | Weekly |
| Full source discovery/reconciliation | Weekly |

GitHub Actions schedules use UTC and may be delayed. Display actual run timestamps rather than promising exact execution times.

Collection run:

1. Load and validate source configuration.
2. Discover resources within approved scope.
3. Retrieve public resources.
4. Classify failures and authentication requirements.
5. Use approved authentication only when enabled and required.
6. Extract text and metadata.
7. Compare hashes and create change records.
8. Generate index data.
9. Validate schemas and content.
10. Generate sanitized status data.
11. Publish only when validation passes.
12. Retain logs without secrets.

Use conservative request rates, respect applicable terms and technical guidance, and back off for rate limits and transient errors.

---

## 8. Version history

For each resource:

- Normalize extracted text to reduce noise.
- Calculate a SHA-256 hash.
- Compare it with the last successful version.
- If changed, record old/new hashes and detection time.
- Retain prior versions or compact change summaries according to repository size and permissions.
- Keep collection failures separate from content changes.

Side-by-side document comparison can be a later enhancement after the collection pipeline is stable.

---

## 9. Optional AI-assisted question answering

Consider this only after reliable collection and search are working.

If added:

- Retrieve relevant indexed passages first.
- Answer only from retrieved source material.
- Cite the exact source document and link.
- Identify uncertainty and missing information.
- Never invent rule interpretations.
- Tell users to verify important decisions against official sources.
- Do not send restricted/private content to an external AI service without authorization.
- Clearly label AI output as unofficial assistance.

AI must not replace access to original documents.

---

## 10. Legal, privacy and security

### 10.1 Disclaimer

Display a clear notice such as:

> This is an independent, unofficial quick-reference resource and is not affiliated with or endorsed by Baseball Ontario. Information is collected from publicly available sources and may not always reflect the latest changes. Always consult playoba.ca and ondeck.baseballontario.com directly for current, authoritative information. Official publications prevail if there is any discrepancy.

Adjust wording if legal review recommends changes.

### 10.2 Source permissions

Before collecting or republishing content:

- Review applicable site terms and policies.
- Respect access controls and technical restrictions.
- Respect copyright and redistribution limits.
- Prefer metadata, short excerpts and links where full-text republication is not authorized.
- Do not collect confidential or restricted content.
- Record source permission/review status.

### 10.3 Security

- Keep secrets out of Git.
- Use `.gitignore` and `.env.example`.
- Use GitHub Actions Secrets where required.
- Apply least-privilege workflow permissions.
- Do not expose secrets in logs or generated artifacts.
- Validate downloaded content and file types.
- Set file-size and processing-time limits.
- Protect against malformed files and unsafe content.
- Review dependencies and run security checks.
- Never execute downloaded documents or scripts.

---

## 11. Testing and quality assurance

### Collector tests

Test:

- HTML, PDF, DOCX and XLSX extraction.
- Missing or malformed metadata.
- Duplicate resource discovery.
- URL redirects.
- HTTP 401, 403, 404, 429 and 5xx responses.
- Timeouts and network errors.
- Unsupported formats.
- Hash stability and change detection.
- Authentication-required classification.
- Expired-session handling, if approved.
- Secret redaction.

Use mocked responses for normal automated tests. Do not depend on live websites for every test run.

### Frontend tests

Test:

- Search relevance and filters.
- Empty and error states.
- Document links.
- Bookmark creation/removal.
- Folder and notes persistence.
- Export/import validation.
- Corrupt localStorage recovery.
- Responsive layout and accessibility.
- Partial/missing status data.

### Release checks

Before deployment:

- Unit and integration tests pass.
- Type checks and linting pass.
- Build succeeds.
- Secret scanning passes.
- Generated data passes schema validation.
- No restricted material is included in public artifacts.
- Source URLs and document metadata are sampled and manually verified.

---

## 12. AI agent roles

Use one coordinating agent. Agents should have clearly separated tasks and should not concurrently edit the same files.

| Agent | Responsibility |
|---|---|
| `ProjectArchitect` | Architecture, interfaces, schemas and task breakdown |
| `SourceCollector` | Website discovery and retrieval |
| `DocumentProcessor` | Parsing, normalization and metadata |
| `SearchEngineer` | Index design and search relevance |
| `FrontendEngineer` | Search UI, document views and status |
| `BookmarkEngineer` | Browser-local bookmarks, notes and import/export |
| `AutomationEngineer` | GitHub Actions, scheduling and deployment |
| `QualityAssurance` | Unit, integration and end-to-end testing |
| `SecurityAuditor` | Secrets, permissions, dependencies and publication review |
| `SourceVerifier` | Verify URLs, titles, dates and document accuracy |

Agent rules:

- Coordinator assigns tasks and integrates changes.
- Agents read repository instructions before coding.
- Agents report assumptions, files changed and tests run.
- Require tests with each feature.
- Require independent QA for collection/authentication changes.
- Require human approval for source permissions, secret configuration and production deployment.
- Agent count is not a substitute for code review or testing.

---

## 13. Phased roadmap

### Phase 0 — Repository foundation

- Create GitHub repository.
- Establish README and project instructions.
- Set up frontend and Python environments.
- Add linting, tests and CI.
- Agree on source registry and document schemas.

**Exit criteria:** Clean development setup and successful test/build workflows.

### Phase 1 — Public collection proof of concept

- Select a small sample of public PlayOBA resources.
- Select a small sample of public ONDeck resources.
- Test HTML, PDF and Office-document collection.
- Record source URLs and metadata.
- Implement response classification.
- Manually verify extracted content.

**Exit criteria:** Reliable public collection and extraction for the sample.

### Phase 2 — Index and search

- Generate structured JSON index.
- Add client-side full-text search.
- Add category/source/year filters.
- Add snippets and original source links.
- Validate index schema.

**Exit criteria:** Users can find sample documents and open authoritative sources.

### Phase 3 — Frontend and document views

- Implement responsive layout.
- Add document detail views.
- Show source and freshness information.
- Add disclaimer and privacy notice.
- Add System Status page.

**Exit criteria:** Usable public reference website with provenance and status.

### Phase 4 — Bookmarks and notes

- Implement browser-local bookmarks.
- Add section bookmarks where stable anchors exist.
- Add folders and notes.
- Add JSON export/import.
- Test recovery and privacy behaviour.

**Exit criteria:** Bookmark features work without accounts or a backend database.

### Phase 5 — Scheduled collection and change tracking

- Configure GitHub Actions schedules.
- Add hash-based change detection.
- Add collection reports and status metrics.
- Add safe publication checks.

**Exit criteria:** Automated collection/deployment with visible health.

### Phase 6 — ONDeck authentication evaluation

- Review terms and obtain any required authorization.
- Test public-first access classification.
- Determine whether an authorized authenticated integration is permitted.
- Keep authenticated fallback disabled until approved.
- If permitted, implement secure session handling and tests as specified in `updated.md`.

**Exit criteria:** Documented decision: approved authenticated collection with secure implementation, or no automated authenticated collection.

### Phase 7 — Future enhancements

Potential additions:

- Document revision comparison.
- Improved search ranking.
- Optional notifications.
- AI-assisted source-grounded Q&A.
- Additional approved sources.
- Privacy-conscious usage analytics.

---

## 14. Initial development sprint

Keep the first sprint small:

1. Inspect both source websites and record a sample of relevant public pages/documents.
2. Create the repository and development setup.
3. Implement the source registry.
4. Build a public-only collector for one HTML page and one downloadable document.
5. Extract text and metadata.
6. Generate a small JSON index.
7. Add automated tests with mocked responses.
8. Document collection limitations and source permissions.
9. Review results before expanding the source list.

Do not begin by crawling every page or implementing authenticated browser automation.

---

## 15. Definition of done

The initial public release is ready when:

- Search covers the approved initial source collection.
- Results link to authoritative originals.
- Source and freshness information are visible.
- Collection/indexing failures are reported.
- Bookmarks and notes work locally without accounts.
- Disclaimer and privacy notice are present.
- Scheduled collection and deployment are tested.
- No credentials or restricted material are exposed.
- Tests, build and security checks pass.
- A maintainer has reviewed the deployed site and source accuracy.

---

## 16. Related project documents

- `updated.md` — detailed ONDeck public-first collection, authentication detection, authorized session fallback, secret handling, System Status integration, agent tasks and acceptance tests.
- `README.md` — developer setup, commands, configuration and contribution guidance.

**Implementation principle:** Build a small, verifiable public-source pipeline first. Expand only when extraction quality, permissions, security and monitoring are understood.
