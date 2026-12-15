# AGENTS.md

Static dashboard for the ESS (DMSC) nightly integration tests. `render.py` fetches GitLab
test reports and writes a single self-contained page, `render/index.html`, deployed to
gh-pages by CI (`.github/workflows/build.yml`, runs `pixi run render`).

## Layout

- `render.py`: data pipeline (GitLab API, per-test histories, classification) and page generation.
- `templates/dashboard.html`: page skeleton. `__DATA__` is replaced by the JSON payload.
- `render/dashboard.js`, `render/dashboard.css`: all client-side rendering and styling.
  Assets sit next to `index.html` (relative links like `dashboard.css`, no subfolder).
- `render/index.html` is generated and git-ignored. Never commit it.

## Running

    python render.py [-n N] [--cache DIR]   # N pipelines (default 50), cache API responses

- Needs `requests` and `pytz` only. The GitLab API works without a token.
- Use `--cache .cache` (git-ignored) when iterating so you don't refetch.
- Delete `__pycache__` afterwards.
- View with `file://.../render/index.html` or `python -m http.server` in `render/`.
- Headless screenshot: `google-chrome --headless=new --no-sandbox --disable-gpu
  --window-size=1400,2400 --virtual-time-budget=6000 --screenshot=/tmp/x.png file://...`.
  It fails silently, so check that the file is new. To test interactions, make a temp copy
  of the HTML with an extra `<script>` that sets `document.title`, run `--dump-dom`, then delete it.

## Domain

- Most tests run per instrument (beer, bifrost, dream, estia, freia, loki, magic, nmx, odin, tbl).
  Scitacean tests run once (instrument `none`).
- Test id: `classname|instrument|name_root|subtest`. The sub-name comes from `[...]`
  (pytest parametrization) or after `__`.
- Groups, in order: chexus, nexusfiles-scipp, ingestor, scipp-analysis, scitacean, codeshelf.
- History strings use `p`/`f`/`s`/`-`, **newest first** (index 0).
- States (`_classify`, `RECENT_RUNS=7`): `pass`, `fail`, `skip`, `missing`, `newfail`
  (failing now, passing in the previous 7 runs or never seen), `fixed` (passing now,
  failing in the previous 7).
- Error text is capped (`MAX_SUMMARY_CHARS`, `MAX_OUTPUT_CHARS`) to keep the page about 7 MB
  (about 300 KB gzipped). Job URLs are deduplicated in `jobUrls`.

## Design decisions (do not reverse without asking)

- **Only the Nightly dashboard exists.** All "latest" code was deleted on purpose.
  The user will generate it from CI separately. Do not reintroduce it.
- **Single page, no per-test pages, no separate overview page.** Clicking a test opens an
  overlay (error message plus history, deep-linkable through the URL hash). The per-test HTML
  pages, `test.html`, `style.css` and `bs4` were removed.
- **No external dependencies in the browser** (Plotly was removed). All charts are plain
  HTML/CSS flex divs, with a custom tooltip driven by `data-tip`.
- **Layout:** summary cards, a filter box, and two columns. The test tables are on the left.
  The sticky sidebar on the right holds History, then the Processing chain panel below it.
  The tables matter more than the history, so history stays less prominent.
- **Each group is its own card** with a collapsible header and a coloured accent, so the group
  boundaries are obvious. Table rows are test names and columns are instruments.
- **One coloured box per test** (instruments with more detectors get more boxes).
  - All boxes within a cell have the same size, so no test looks more important.
    `fitBoxes()` picks the number of rows from the cell width and sets `repeat(k, 1fr)`.
  - Boxes must never overflow into neighbouring columns (this broke on loki and on narrow windows).
  - Scitacean (instrument `none`) rows are a single full-width bar per test, with no text or ticks
    (segmented equally if there are several sub-tests).
- **Colours:** newly failing is purple/distinct, and recently fixed is a **light green
  (`#8ee6a0`)** like the original dashboard. The user disliked the first choice. No snowflake
  decoration.
- **Charts** show the last 50 runs, **oldest on the left and newest on the right**
  (also in the overlay history). All three are visible at once: global passed/failed/skipped
  (y-axis with nice-number ticks, small gaps between bars), success rate by instrument and by
  group (colour strips). All have hover info.
- **Overlay:** anchored near the top (`padding-top: 6vh`, `min-height`) and it expands
  downwards only. Never vertically centre it, because the header jumps when the content height
  changes between pass and fail. Keys: ArrowLeft = older run, ArrowRight = newer run.
- **Light/dark theme toggle** via `data-theme` on `<html>`, an inline head script (no flash),
  and `localStorage`. The CSS variables are the light defaults, and `:root[data-theme="dark"]`
  overrides them.
- **Processing chain panel** (`build_overview`, `OVERVIEW_STEPS`): a step is passing only if all
  matching tests pass. A skip counts as non-pass, and grey means no non-skipped test ever ran.

## Pitfalls already hit

- **Strip hover jitter (1px vertical shifts on the success-rate strips).** Causes were
  `opacity` on hover (it promotes the element to its own compositing layer) and fractional
  vertical positions (`align-items: center` with a 14px bar in a ~15px row, plus a sticky
  scrolled sidebar). Fix: highlight with an inset `box-shadow`, never `opacity` or `transform`,
  and use fixed integer pixel heights for rows, bars and cells (16px). Apply the same rule
  to any new hoverable chart element.
- Bars touching or aliasing (sub-pixel widths): use flex columns with small gaps.
  Do not rely on fractional pixel widths for visual separation.
- Boxes of unequal size in one cell (for example 6 small plus 1 wide): always use a uniform grid.
- A placeholder `✓` was shown in scitacean chips, which was misleading even for failures.
  Do not put text in status boxes.
- Don't commit generated output or `.cache/`.

## Workflow notes

- Commit to the current branch only when asked. Include the trailer
  `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
- Verify UI changes with a screenshot. Many bugs here were visual and sub-pixel.
