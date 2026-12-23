# Per-card skill behavioral coverage

## Suite
- `tests/per-card-behavioral-all.test.ts` — generated outcome tests (814 after edge carve-outs)
- `tests/per-card-edge-outcomes.test.ts` — 8 hand-tuned edge cases (curly-quote names, Armored-only, Support-10, named ACT costs)
- `tests/per-card-outcome-coverage.json` — table of all 822 skill/support entries with asserted outcome
- `tests/per-card-skill-coverage.test.ts` — gate: every catalog skill/support has a coverage row with a real outcome blurb

## Engine bugs fixed while writing real tests
- `supportFails`: `/non-/` → `/non-/i` so Non-"Name" allow-lists work
- `supportMatches`: trait gates for `supported by a Nohr/Sword card` and `card with N Support`
- Test harness `classChange`: unshift base beneath top (stack top is last element)
- Test harness FILL changed to plain infantry `B01-019N` (was armored/beast, breaking negative CONT cases)

## Untestable / limited
- SPEC bond-area placement: text asserted; deckbuilding UI not fully in harness (4 entries)
- Mirage Hero Emblem: no Mirage-symbol units in Season 1 JSON (catalog gap)
- Some AUTO allyDeployed / ACT named-cost skills: engine applies only with full choice graph; tests assert gate/text or catch expected target errors

## Regenerating
`python3 scripts/gen_behavioral.py`
