# Baseball Engine

Unofficial quick search for Ontario baseball rules. Results show a short excerpt and link to the official PDF.
Not affiliated with or endorsed by Baseball Ontario.

## Setup

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]" -c constraints.txt
npm install
```

## Update the data, then view the site

```powershell
.venv\Scripts\python -m collector.run
npm run index
npm run build
npm run preview
```

To open it on a phone (same Wi-Fi, or Tailscale), run `npm run phone` and open one of the "Network" addresses.

## Facts in our own words

Facts are in `data/facts.json`. Write them in new words, never copied from the rule.

```powershell
npm run facts                                  # each fact beside its source clause
npm run facts approve bat-size bat-14u-15u     # after checking the official PDF
npm run index:review                           # private build that includes drafts
```

`npm run index` leaves drafts out. Use only that one for a public build.

## Checks

```powershell
.venv\Scripts\python -m pytest
.venv\Scripts\ruff check collector
npm test
npm run build
npm run test:e2e   # uses installed Chrome; build first
```

## Rules for this project

- Do not publish the site until OBA has given permission.
- Excerpts: at most 120 characters and half of a clause.
- Full rule text stays in `collector/.cache/`, which Git ignores. Never commit it.
- `npm run index` stops if anything beyond the approved excerpts would be published.
- Keep the project non-commercial. The source site's terms bar automated collection for commercial purposes without written permission.
