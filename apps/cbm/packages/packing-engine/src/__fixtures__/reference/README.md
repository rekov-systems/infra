# CBM3 reference cases (Fase 1)

JSON inputs and CBM3 placement baselines used for packing-engine parity checks.

## Files

- `manifest.json` — index of all case IDs and summary metadata.
- `REF-NNN.json` — one scenario per file (`REF-001` … `REF-040`).

## JSON shape

Each case file uses domain-aligned types (`CargoLine`, `PlanSettings`, packing method id).

| Field | Description |
| --- | --- |
| `caseId` | Stable id (`REF-001`, …). |
| `title` | Short human label. |
| `profileId` | Equipment profile from `@cbm/catalog` (e.g. `20DC`, `40HC`, `road_53_dry`). |
| `method` | Packing method passed to the engine (may differ from `settings.packingMethod` when testing explicit method args). |
| `settings` | `PlanSettings`: `transportMode`, `planningMode`, `globalRules`, `packingMethod`, `searchBudgetMs`, `equipmentOverrides`, etc. |
| `lines` | Cargo rows: `lineId`, `name`, `shape` (`box` \| `cylinder`), `lengthMm`, `widthMm`, `heightMm`, optional `diameterMm`, `quantity`, `unitWeightG`, optional `groupId`, `stopOrder`, `permissions`. |
| `cbm3` | CBM3 baseline: `version`, `capturedAt`, `placed`, `unplaced`, `requested` (sum of line quantities). |
| `meta` | Capture provenance (see below). |

### `meta`

- `cbm3Captured: true` — counts were taken from CBM3; include `cbm3Placed`, `cbm3Unplaced`, `sourceUrl`, `capturedAt`.
- `cbm3Captured: false` — generated baseline pending capture; `cbm3` placement fields are `null`.

Only **REF-001** is captured today (20DC, 55 placed, `max_volume`).

## Capture workflow

1. Recreate `lines`, `profileId`, `method`, and `settings` in [CBM3 3D Load Planner](https://www.cbm3.net/#3d-load-planner).
2. Record CBM3 UI version (if shown), date, placed/unplaced counts, and method.
3. Set `meta.cbm3Captured` to `true`, fill `meta` and `cbm3`, set `manifest.json` `cbm3Captured` for that case.
4. Update `docs/parity/reference-cases.md`.

Dimensions and weights are always **millimetres** and **grams** internally, matching `@cbm/domain` schemas.