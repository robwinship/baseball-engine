# Baseball Engine: plan

Independent, unofficial quick search for Ontario baseball rules. It replaces the first draft, kept in `docs/original/`.

## Goal

A coach at the diamond types "15U bat" on a phone and gets the right clause, a short answer, the page number and a link to the official PDF.

## Decisions

| Topic | Decision |
|---|---|
| Users | Coaches and managers, phone first |
| Purpose | Free reference. No ads, fees or business use |
| Sources | Public PlayOBA documents only |
| ONDeck | Links only. No login or automated collection |
| Hosting | Static site on GitHub Pages. No accounts or database |
| Tools | Python collector; Vite, React and TypeScript site |

## How much rule text is shown

- **Excerpts:** at most 120 characters, and never more than half of a clause. Each one leads to "Continues in the official PDF".
- **Facts in our own words:** short answers for the rules coaches use most, kept in `data/facts.json`.
    - A person checks each fact against the official PDF before it is published.
    - Unchecked facts appear only in the private review build, labelled "Draft, not checked".
    - If the source clause changes, its facts are hidden until someone checks them again.
- **Full rule text:** stays on the collecting computer in `collector/.cache/`. It is never committed or published.
- **Search index:** holds each clause's words without their order, plus number codes used for exact-phrase search. It is not readable as rule text, but someone determined could partly rebuild wording from it.
- The build stops if any other rule text would be published.

These limits reduce how much is copied. They are not permission from OBA. The site's terms (DigitalShift, 2026-07-27) bar automated collection for commercial purposes without written permission, and give no general right to reproduce content. The project owner decided on 2027-01-01 to publish as a free, non-commercial reference. That is the owner's decision. No permission from OBA is recorded here.

## Documents

The full list is in `collector/sources.json`.

- **Searchable:** OBA, Rep and Select rules, Arm Care, 8U/9U and 10U/11U rules, tournament rules, bench restriction, by-laws, and 12 policies that affect coaches.
- **Linked only:** Host Package (mostly tables and copies of rules already included), concussion policy (Word file), Sport Integrity Suite (66 pages), Volunteer Screening (text does not extract cleanly), pitching sheets, injury and claim forms, ONDeck.

## Search

- Rules are split into clauses, so a result opens on the part that matched.
- Plain words find clauses that contain all of them. Quotes find the exact words in order.
- Clauses that state no division are listed separately, because they may still apply.
- "No division stated" is never shown as "applies to all".
- Many rules name only the older age of a group. A search for the younger age finds them too, and says so. Groups: 10U-11U, 12U-13U, 14U-15U, 16U-18U, 19U-22U. They match OBA's own pitching sheets. Text such as "18U only" is not widened.
- Text repeated word for word in several documents is shown once, with links to the others.

- An age filter keeps rules that state no division, listed separately.

## Saved rules and status

- Saved rules stay in the browser. They can be exported and imported. No account, folders or notes.
- The status page lists each document, when it was last checked and any problem, in plain words.

## Safety of the data

- Only the two PlayOBA hosts are contacted, at most once a second.
- An HTTP 200 is not trusted: the content is checked. ONDeck returned 200 and the same empty page for every address tried.
- Headings and page numbers must match the document's contents page, or the run fails.
- A failed run keeps the last good copy and is reported.

## Progress

- [x] 1. Project setup
- [x] 2. Main rulebook: collect, split, search, quotes
- [x] 2a. Shorter excerpts and the facts system
- [x] 2b. Owner approved the 23 facts
- [x] 3. Added the other documents: 21 searchable, 14 linked only
- [x] 4. Age and Rep/Select filters, saved rules, status page
- [x] 5. Daily update and deployment files. Publishing is controlled by `PUBLISH_SITE`
- [x] 6. Launched 2027-01-01 at https://robwinship.github.io/baseball-engine/

## Daily update

GitHub runs `.github/workflows/collect.yml` every morning: collect, check, build and test. If any document fails, the run fails, GitHub notifies the owner, and the site already published stays as it was.

The site is published at https://robwinship.github.io/baseball-engine/ with this setup:

1. The repository is public, which GitHub Pages needs on the free plan.
2. In Settings, Pages, the source is "GitHub Actions".
3. Two repository variables: `PUBLISH_SITE` is `true`, and `SITE_URL` is the site address.

To publish right away, run "Collect and deploy" by hand. To stop updates, set `PUBLISH_SITE` to `false`. To take the site down, unpublish it in Settings, Pages as well.

GitHub pauses scheduled runs in a public repository after 60 days without activity.

## Needs the owner's approval

- The document list
- Each fact
- Changing who can see the repository or the site
- Contact with OBA

## Launch checks

- All checks in `README.md` pass, and the site was built with `npm run index`, not the review build
- 20 random clauses match the official PDFs
- Searching, filtering, saving a rule and opening a PDF have been tried on an iPhone
- The disclaimer and the date sources were last checked are visible

## Future release, if users ask for it

- Offline use. Version 1 needs a connection.

## Not in version 1

ONDeck login, news, AI answers, accounts, and side-by-side rule comparison.
