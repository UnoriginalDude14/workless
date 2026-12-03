# Design — "Ledger"

Workless argues one thing: an execution can be traced. Its interface should look
like the artefact that claim implies — a printed record, not a dashboard of
cards. Warm ink on near-black, hairline rules instead of shadows, a serif where
you read and a monospace where you check.

This is not a theme. There is one look, no toggle, and the rules below are what
keep it coherent as pages are added.

## Rules

1. **One theme, no switch.** No `dark:` variants, no preference, no second
   palette. If a colour is needed, it is defined once in `globals.css`.
2. **Nothing floats.** No drop shadows, no blur, no glass, no gradients. A panel
   is separated by a 1px rule or one step of background, never by elevation.
3. **Square corners.** `--radius: 2px`. A 2px radius is a rounding error, not a
   style; `rounded-lg` and friends no longer exist in the codebase.
4. **One accent.** Rust (`--color-signal`). It marks the section you are in, the
   primary action, and a link's underline. If two things on a screen are rust,
   one of them is wrong.
5. **Statuses are ink stamps, not pills.** A 7px solid square and the word
   (`.stamp`). Filled badges read as decoration; a stamp reads as a state.
6. **Tables are ledgers.** `.ledger`: mono uppercase headers, one hairline under
   the header, hairlines between rows, never zebra striping. Always wrapped in
   `overflow-x-auto` so a dense table scrolls inside its block instead of pushing
   the page wide.
7. **Every page opens with a masthead.** An index number that matches the rail
   (`04 — moteur`), a serif title, one line of description, and the provenance of
   what is shown on the right (counts, page, time read).
8. **Numbers are set, not printed raw.** `.numeral` uses tabular lining figures
   in the display face, so a column of durations aligns.
9. **No invented data.** An empty instance shows `—` or `0`, never a plausible
   placeholder. The dashboard reads the API; it does not guess.

## Type

| Role | Face | Use |
|---|---|---|
| Display | `--font-display` — Iowan Old Style, Palatino, Georgia | Page titles, figures, anything you read |
| UI | `--font-sans` — system sans (Inter when next/font provides it) | Body, labels, buttons |
| Data | `--font-mono` — SF Mono, Cascadia, Consolas | ids, durations, statuses, eyebrows, table headers |

`.eyebrow` is the small mono label: 10px, uppercase, 0.16em tracking, muted.

## Palette

Measured against `--color-surface` (#121211). Every text value is at or above
4.5:1 — checked with a script in the browser, not by eye.

| Token | Value | Contrast | Use |
|---|---|---|---|
| `--color-ground` | `#0b0b0a` | — | Page background |
| `--color-surface` | `#121211` | — | Panels, rail |
| `--color-raised` | `#181817` | — | Hover, quiet fills |
| `--color-paper` | `#e7e2d7` | 14.5 | Body text |
| `--color-muted` | `#97917f` | 5.96 | Secondary text |
| `--color-faint` | `#8a8577` | 5.09 | Metadata, timestamps |
| `--color-rule` | `rgba(231,226,215,.13)` | — | Hairlines |
| `--color-rule-strong` | `rgba(231,226,215,.28)` | — | Input borders, header rules |
| `--color-signal` | `#b4532a` | — | Fills: primary button, active bar, focus |
| `--color-signal-ink` | `#fdfaf4` | 4.79 on signal | Text **on** a signal fill |
| `--color-signal-text` | `#c9663c` | 5.11 | Links and hover text on dark |
| `--color-ok` | `#78996f` | 5.88 | completed |
| `--color-ochre` | `#b8873b` | 6.16 | running, paused, partial |
| `--color-brick` | `#cb5f54` | 4.73 | failed, destructive text |
| `--color-brick-deep` | `#9c352d` | — | Destructive button fill |
| `--color-idle` | `#8a8577` | 5.09 | pending, cancelled |

Why two rust values: a fill needs paper ink on top, a link needs to be legible
against the dark ground. One value cannot satisfy both at 4.5:1 — the first
version of this palette failed the button at 4.25 and the link at 3.76.

## Structure

```
┌────────────┬──────────────────────────────────────────────┐
│ Workless   │ 01 — sommaire                    workflows 6 │  ← masthead
│            │ État du moteur                    exécutions │
├────────────┼──────────────────────────────────────────────┤
│ sommaire   │ workflows │ exécutions │ taux │ durée médiane│  ← statement
│ 01 Tableau │    ───────┴────────────┴──────┴──────────────│
│ 02 Assist. │ # │ workflow │ statut  │ durée    │ quand     │  ← ledger
│ moteur     │ 113│ Rapport… │ ▪ done  │ 615 ms   │ il y a 1h │
│ 03 Workfl. │    …                                          │
│ 04 Exécut. │                                              │
└────────────┴──────────────────────────────────────────────┘
```

The rail is an index, not a menu: numbered sections, grouped under lowercase
headings (`sommaire`, `moteur`, `système`), and the only colour in it is the 2px
rust bar on the current page. On a phone it becomes a horizontal strip that
scrolls, rather than disappearing.

## Components

| Class | What it does |
|---|---|
| `.masthead` | Page header: eyebrow, serif title, description, provenance block |
| `.ledger` | Ruled table: mono headers, hairlines, no striping |
| `.stamp` | Status: 7px square + word, coloured by `STATUS_INK` |
| `.eyebrow` | Small mono label, uppercase, wide tracking |
| `.numeral` | Display face with tabular figures |
| `.panel` | 1px rule + surface, no shadow |
| `RunRibbon` | The run as a strip of blocks, one per step, in order — the shape of a run before its labels. Each block is an anchor to its step. |
| Audit document | `GET /api/executions/{id}/audit.html` — the same palette, one self-contained file, inverted to paper by `@media print`. |

`frontend/src/components/shell/masthead.tsx` exports `Masthead` and `MetaItem`;
`frontend/src/components/execution-status.tsx` is the stamp bound to
`STATUS_INK` (kept beside `STATUS_STYLES` so a new status gets one obvious place
for its colour).

## Adding a page

1. Take the next number from the rail in `dashboard/layout.tsx` and use the same
   number in the masthead (`06 — moteur`).
2. Start with `<Masthead index title description meta>`; put counts in
   `MetaItem`, not in the body.
3. Lists become `.ledger` tables inside `overflow-x-auto`; a single object gets
   a `.panel` with a ruled header.
4. Any new colour must be added to `globals.css` **with its measured contrast**
   and a note on which surface it was measured against.

## The strip

Statuses as colour without structure would be a guess; the strip is the answer.
It exists because a table of steps tells you *what* ran, and the question people
actually ask at 2am is *where it stopped being the run it was supposed to be*.

- One block per step, equal width, 28px tall, 3px apart. Colour is the status
  (`STATUS_INK`), and the failing block gets an outline so it reads even in
  greyscale.
- The header states it in words: `12 étape(s) · rupture à l'étape 9`.
- A loop collapses to its first pass and the header says `N passages`; fifty
  identical blocks would be noise pretending to be information.
- Every block links to `#step-<id>`, so the strip doubles as a table of contents.

## What is deliberately absent

- A light theme, a density switcher, an accent-colour picker.
- Cards inside cards, gradient washes, glass panels, floating action buttons.
- Icon-only status colours without a word (colour alone is not a label).
- Illustrations or empty-state drawings. An empty state is one serif sentence
  and one line of instruction.
