> **Deferred (not part of version 1).** Version 1 links to ONDeck but does not collect from it. See `IMPLEMENTATION_PLAN.md`.
>
> **Correction to Stage A and B below:** ONDeck is a JavaScript app. Every address tried without signing in returned HTTP 200 and the same empty page, so plain HTTP retrieval cannot read it, and a 200 must not be recorded as `PUBLIC_SUCCESS`. Any future work would need a browser and a permissions review first.

# Project Update --- ONDeck Authentication and Document Collection Strategy

**Project:** Baseball Ontario Knowledge Platform\
**File purpose:** Agent-ready implementation update for the existing
project plan\
**Status:** Proposed design --- validate access permissions and site
behaviour before implementation\
**Date:** 2026-12-29

------------------------------------------------------------------------

## 1. Objective

Update the document collection design so the platform can collect
publicly accessible Baseball Ontario and PlayOBA material first, and use
an authenticated ONDeck session only when a resource genuinely requires
sign-in and the account is authorized to access it.

The collector must not assume that every ONDeck resource is public, nor
that every failed request means authentication is required.

The implementation must preserve the project's core principles:

-   The platform is an independent, unofficial quick-reference resource.
-   Official PlayOBA and ONDeck publications remain authoritative.
-   Original source URLs and document provenance must be retained.
-   Access controls must not be bypassed.
-   Credentials and session material must never enter source control or
    generated public artifacts.
-   Collection failures must be visible in the System Status page.

## 2. Required access sequence

Implement a source-access workflow with the following sequence.

### Stage A --- Public-first retrieval

1.  Request the page or document without authentication.
2.  Support ordinary public HTML pages and directly linked files,
    including PDF, DOCX, XLSX and other approved formats.
3.  Record the response status, final URL after redirects, content type,
    retrieval timestamp and retrieval method.
4.  If successful, pass the response to the document-processing
    pipeline.
5.  Do not attempt authenticated access merely because a page contains a
    sign-in link or account prompt elsewhere on the site.

### Stage B --- Classify the result

Distinguish at least these outcomes:

-   `PUBLIC_SUCCESS`: retrieved successfully without authentication.
-   `AUTH_REQUIRED`: evidence indicates the requested resource requires
    a signed-in session.
-   `NOT_FOUND`: resource does not exist or returns a genuine not-found
    response.
-   `FORBIDDEN`: access is denied; do not automatically assume that a
    different login session will make it accessible.
-   `RATE_LIMITED`: server has limited requests; back off and retry
    according to policy.
-   `TRANSIENT_ERROR`: timeout, connection failure, server error or
    other temporary failure.
-   `UNSUPPORTED_FORMAT`: resource was retrieved but cannot currently be
    processed.
-   `UNKNOWN_FAILURE`: failure could not be classified confidently.

Examples of evidence for `AUTH_REQUIRED` include a redirect to a known
login route, a recognizable login page returned in place of the
requested content, or an explicit authentication challenge. A 403
response alone is not sufficient proof that authentication is the
solution.

### Stage C --- Authorized authenticated retrieval

Only when Stage B classifies the resource as `AUTH_REQUIRED`:

1.  Check whether authenticated collection has been enabled for that
    source.
2.  Confirm that the account and its permissions authorize access to the
    resource.
3.  Use a supported browser-based session or other site-approved
    authentication mechanism.
4.  Retrieve the same resource URL and verify that the returned content
    is the expected document/page, not another login page or an
    access-denied page.
5.  Record the access method as `AUTHENTICATED_SESSION`.
6.  If authentication fails or the session is expired, record the
    failure and stop. Do not attempt to evade access controls.

Before enabling automated authenticated collection, review the site's
applicable terms, policies and permissions. If automated access is not
permitted, keep the resource out of automated collection and provide a
manual source-link workflow instead.

### Stage D --- Process and index

For each successfully retrieved resource:

-   Preserve its canonical/original URL and final resolved URL.
-   Capture source name, title, document type, category and any
    available publication/effective date.
-   Record retrieval time, content hash and access method.
-   Extract text and metadata using the appropriate document processor.
-   Store the original file only where the project's retention and
    permissions policy allows.
-   Index extracted text and link users to the authoritative source.
-   Detect content changes using a cryptographic hash such as SHA-256.
-   Keep prior versions or change records according to the project's
    version-retention policy.

A PDF copy is not a prerequisite. Public HTML and supported Office
documents should be processed directly when possible.

## 3. Authentication design

Create authentication as a replaceable component rather than embedding
login logic in the collector or document processor.

Suggested logical architecture:

``` text
Source Registry
      |
      v
Collection Scheduler
      |
      v
Access Manager
      |
      +-----------------------------+
      |                             |
      v                             v
Public HTTP Client          Authenticated Browser Session
      |                             |
      +-------------+---------------+
                    |
                    v
             Response Validator
                    |
                    v
            Document Processor
                    |
                    v
              Search Index
                    |
                    v
             Status Reporting
```

### Session handling

Preferred order:

1.  Use an official API or documented integration if one is available
    and authorized.
2.  Otherwise, use a supported browser automation session that follows
    the site's normal sign-in process, if permitted.
3.  Use a stored session cookie only if the site's terms and permissions
    allow it and the session can be handled securely.

Do not assume a cookie is a permanent credential. Sessions can expire,
be revoked, or be bound to browser/device characteristics.

### Secret storage

For GitHub Actions:

-   Store any required credentials or session secrets in GitHub Actions
    Secrets, never in repository files.
-   Never print cookies, authorization headers, passwords, tokens or
    full secret-bearing request URLs in logs.
-   Never write session cookies into the public website build, search
    index, status JSON or downloadable artifacts.
-   Restrict access to repository secrets to trusted maintainers and
    workflows.
-   Prefer short-lived credentials or a documented re-authentication
    procedure where available.
-   Document how to revoke and replace a compromised or expired session.

For local development:

-   Use an ignored local secrets file or environment variables.
-   Include safe placeholder examples in `.env.example`; never include
    real credentials.
-   Ensure secret files are excluded by `.gitignore`.
-   Add secret scanning to the quality/security checks.

**Important:** Do not hard-code a cookie in Python, YAML, JSON, a
browser profile committed to Git, or any other tracked file.

## 4. Source registry updates

Extend each source/resource configuration with fields equivalent to:

``` yaml
source_id: ondeck
display_name: Baseball Ontario ONDeck
base_url: https://ondeck.baseballontario.com
collection_enabled: true
public_first: true
authenticated_fallback_enabled: false
authentication_profile: ondeck_session
permission_review_status: pending
allowed_content_types:
  - text/html
  - application/pdf
  - application/vnd.openxmlformats-officedocument.wordprocessingml.document
  - application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
```

These are illustrative configuration fields. Adapt them to the project's
actual schema rather than introducing a second competing configuration
format.

Keep `authenticated_fallback_enabled` false by default until permission
and terms have been reviewed and an authorized method has been tested.

At the resource level, track:

-   `access_classification`: `PUBLIC`, `AUTH_REQUIRED`, `RESTRICTED`, or
    `UNKNOWN`
-   `last_access_method`: `PUBLIC` or `AUTHENTICATED_SESSION`
-   `last_collection_status`
-   `last_success_at`
-   `last_attempt_at`
-   `last_http_status`, where applicable
-   `content_hash`
-   `last_error_code`, with secrets and personal data excluded

Do not store passwords, cookies or tokens in the source registry.

## 5. System Status dashboard

Add ONDeck authentication and collection health to the existing public
System Status page.

Display safe operational information only:

-   Public collection status.
-   Authenticated collection status: disabled, healthy,
    expired/reauthentication required, or failing.
-   Last successful public collection time.
-   Last successful authenticated collection time, if enabled.
-   Number of resources collected publicly.
-   Number of resources collected through authorized authenticated
    access.
-   Number of resources requiring authentication but not configured for
    collection.
-   Number of resources skipped because access is restricted or
    permission is unconfirmed.
-   Number of transient failures and unsupported documents.
-   Most recent successful index update.

Never display account names, email addresses, cookies, tokens, private
document contents, or sensitive server diagnostics on the public status
page.

If an authenticated session expires, show a clear warning such as:

> ONDeck authenticated collection requires reauthentication. Publicly
> accessible sources continue to be checked. Some ONDeck resources may
> be out of date.

The status page must distinguish "collection succeeded" from "all known
resources are current."

## 6. Retry and rate-limit behaviour

-   Use conservative request rates.
-   Respect applicable site terms, robots directives and published
    technical guidance.
-   Apply exponential backoff for transient errors and rate limiting.
-   Avoid retrying authentication failures repeatedly within one
    collection run.
-   Do not repeatedly sign in for every document; reuse a valid
    authorized session where appropriate.
-   Set maximum request, retry and run-duration limits.
-   Record skipped resources so failures are not silent.
-   Avoid downloading an unchanged document when a reliable validator or
    content hash can establish that it has not changed.

## 7. Agent implementation instructions

The AI coding agent must work incrementally and inspect the existing
repository before changing it.

### Agent tasks

**ProjectArchitect** - Review the existing architecture and source
registry. - Propose the smallest compatible schema changes. - Identify
security, permission and deployment implications. - Do not rewrite
unrelated project components.

**SourceCollector** - Implement public-first retrieval. - Add response
classification and structured collection results. - Add authenticated
fallback only behind an explicit feature flag. - Do not implement login
automation until permission review is complete.

**AuthenticationEngineer** - Design a replaceable authentication
provider interface. - Implement secret loading and session-health
checks. - Ensure secrets cannot appear in logs, artifacts or frontend
bundles. - Add safe handling for expired sessions. - Keep authenticated
collection disabled by default.

**DocumentProcessor** - Accept validated responses from either access
method. - Process supported HTML and file formats without requiring PDF
conversion. - Preserve source metadata and content hashes.

**AutomationEngineer** - Integrate the collector into scheduled
workflows. - Configure secrets through GitHub Actions Secrets. - Ensure
pull-request workflows from untrusted forks cannot access secrets. -
Publish only sanitized status information.

**QualityAssurance** - Test public success, login redirect, login-page
response, 401, 403, 404, 429, timeout, 5xx, unsupported format and
expired-session cases. - Use mocked responses and test accounts only
where authorized. - Verify that no test logs or artifacts contain secret
values.

**SecurityAuditor** - Review secret handling, workflow permissions,
logging, dependency risks and public status output. - Confirm that
access controls are not bypassed. - Verify that authenticated collection
is disabled unless explicitly approved.

**SourceVerifier** - Confirm that collected titles, dates and source
URLs match the actual source. - Verify that the collector has not
indexed a login page as a policy document. - Check that the source link
remains visible in search results.

### Agent coordination

Use one coordinating agent to assign work and reconcile changes. Do not
have multiple agents independently edit the same files at the same time.

Require an independent review before merging changes that affect
authentication, secrets, collection permissions or public deployment. AI
review does not replace maintainer approval or testing.

## 8. Acceptance tests

The update is complete only when the following tests pass:

1.  A public HTML page is retrieved without authentication.
2.  A public PDF is retrieved and processed without authentication.
3.  A supported public DOCX or XLSX is retrieved and processed without
    authentication.
4.  A login redirect is classified as `AUTH_REQUIRED`, not indexed as
    document content.
5.  A login page returned with HTTP 200 is recognized as an
    authentication page when reliable indicators are present.
6.  A 403 response is not automatically treated as proof that login will
    grant access.
7.  Authenticated fallback is not attempted when its feature flag is
    disabled.
8.  When enabled for an approved test source, a valid authorized session
    retrieves the expected content.
9.  An expired session is detected and reported without exposing session
    details.
10. A restricted resource is not collected or indexed.
11. A 429 response triggers backoff rather than aggressive retries.
12. A transient server error is recorded separately from an
    authentication failure.
13. A login page cannot enter the search index as a policy, rule or
    procedure.
14. Public status output contains no credentials, cookies, tokens or
    private account details.
15. Secret scanning and automated tests pass before deployment.

## 9. Suggested implementation phases

### Phase 1 --- Public collection proof of concept

-   Select a small set of known public ONDeck and PlayOBA resources.
-   Test HTML, PDF and Office-document retrieval.
-   Implement response classification.
-   Confirm that extracted content and original source links are
    accurate.

### Phase 2 --- Authentication detection

-   Test known login-required resources manually.
-   Implement reliable login-page and redirect detection.
-   Add `AUTH_REQUIRED`, `FORBIDDEN` and related result states.
-   Keep authenticated fallback disabled.

### Phase 3 --- Permission and session design

-   Review applicable terms and obtain any required authorization.
-   Determine whether an official integration or permitted browser
    session is available.
-   Document session creation, secure storage, expiry and renewal.
-   Enable authenticated fallback only after approval.

### Phase 4 --- Authenticated proof of concept

-   Use a small number of authorized test resources.
-   Keep secrets in the approved secret store.
-   Verify content identity and ensure login pages are not indexed.
-   Test expiry, revocation and failure reporting.

### Phase 5 --- Production monitoring

-   Add authentication health to System Status.
-   Add sanitized metrics and alerts.
-   Expand collection only after successful validation.
-   Periodically review permissions, source behaviour and collection
    reliability.

## 10. Instructions to the coding agent

Before implementation:

1.  Read the existing `IMPLEMENTATION_PLAN.md`, repository instructions
    and current source code.
2.  Inspect the current collector, source registry, status reporting and
    GitHub Actions workflows.
3.  Produce a short impact assessment listing files to add/change and
    any assumptions.
4.  Identify any site terms or permissions that need human review. Do
    not claim permission has been granted.
5.  Implement Phase 1 only unless the maintainer explicitly authorizes
    the next phase.
6.  Add tests with mocked HTTP responses; do not use real account
    credentials in automated tests.
7.  Run the test suite, linting, type checks and secret scanning.
8.  Provide a summary of changes, test results, known limitations and
    any required human decisions.

Do not: - Bypass a login, paywall, CAPTCHA, access control or technical
restriction. - Guess or enumerate private URLs to obtain restricted
content. - Reuse another person's session or account. - commit cookies,
credentials, browser profiles or private documents. - expose
authenticated-only material in the public website unless its publication
and redistribution are explicitly authorized. - represent the project as
an official Baseball Ontario service.

------------------------------------------------------------------------

**End of update.**
