# Reference cases (Fase 1)

Parity matrix for CBM3 reference fixtures in `packages/packing-engine/src/__fixtures__/reference/`.

| Case | Scenario | Profile | Method | Requested | CBM3 placed | Captured |
| --- | --- | --- | --- | ---: | ---: | :---: |
| REF-001 | CBM3 canonical 20DC 55 pieces | 20DC | max_volume | 55 | 55 | yes |
| REF-002 | Single oversized machine skid | 20DC | max_volume | 1 | — | no |
| REF-003 | Drums only horizontal | 20DC | greedy | 20 | — | no |
| REF-004 | Two groups keep separate | 40DC | stability_first | 44 | — | no |
| REF-005 | Strict stop order LIFO | 20DC | route_first | 30 | — | no |
| REF-006 | Mixed LWH cartons | 20DC | best_balance | 50 | — | no |
| REF-007 | 40HC high cube fill | 40HC | max_volume | 80 | — | no |
| REF-008 | 53ft dry van road | road_53_dry | max_volume | 72 | — | no |
| REF-009 | Dense small cartons 20DC | 20DC | max_volume | 120 | — | no |
| REF-010 | Payload limit stress | 20DC | greedy | 48 | — | no |
| REF-011 | Fragile non-stackable | 40DC | easy_loading | 36 | — | no |
| REF-012 | Upright required tall cartons | 20DC | stability_first | 10 | — | no |
| REF-013 | Rotation locked none | 20DC | greedy | 20 | — | no |
| REF-014 | Full 3D rotation allowed | 20DC | max_volume | 18 | — | no |
| REF-015 | 40DC euro pallets mix | 40DC | max_volume | 65 | — | no |
| REF-016 | 20OT HC tall machinery | 20OT_HC | max_volume | 2 | — | no |
| REF-017 | Greedy baseline cartons | 20DC | greedy | 50 | — | no |
| REF-018 | Easy loading wide variety | 40HC | easy_loading | 45 | — | no |
| REF-019 | Stability first heavy base | 20DC | stability_first | 34 | — | no |
| REF-020 | Route first multi-stop | road_53_dry | route_first | 24 | — | no |
| REF-021 | Competing groups volume | 40HC | max_volume | 34 | — | no |
| REF-022 | Cylinders with boxes | 20DC | greedy | 18 | — | no |
| REF-023 | 45HC volume saturation | 45HC | max_volume | 150 | — | no |
| REF-024 | 48ft flatbed wide skid | road_48_flat | max_volume | 2 | — | no |
| REF-025 | 20RF reefer mixed | 20RF | max_volume | 60 | — | no |
| REF-026 | Low partial support threshold | 20DC | max_volume | 33 | — | no |
| REF-027 | Prefer easy unloading | 40DC | easy_loading | 90 | — | no |
| REF-028 | Near max payload single | 20DC | greedy | 1 | — | no |
| REF-029 | Many SKU one each | 20DC | greedy | 30 | — | no |
| REF-030 | High quantity micro SKUs | 40HC | max_volume | 400 | — | no |
| REF-031 | Long industrial beams | 40FR | max_volume | 4 | — | no |
| REF-032 | Furniture mixed sizes | 40HC | best_balance | 16 | — | no |
| REF-033 | Electronics fragile layers | 20DC | stability_first | 40 | — | no |
| REF-034 | 40HC height limit stress | 40HC | max_volume | 46 | — | no |
| REF-035 | Intentional volume overflow | 20DC | max_volume | 200 | — | no |
| REF-036 | Layer build method | 20DC | layer_build | 55 | — | no |
| REF-037 | Max volume v2 | 20DC | max_volume_v2 | 55 | — | no |
| REF-038 | Road wheel arch obstacle | road_53_dry | axle_aware | 10 | — | no |
| REF-039 | Equal quantity FCL mode | 40HC | max_volume | 100 | — | no |
| REF-040 | Deeper search budget | 20DC | deeper_search | 60 | — | no |

## Notes

- **Captured** cases have non-null `cbm3.placed` / `cbm3.unplaced` and `meta.sourceUrl`. The packing-engine benchmark asserts exact placed and unplaced count parity for every captured case.
- Generated baselines (`meta.cbm3Captured: false`) still define inputs; placement targets are filled during manual capture.
- Canonical regression: **REF-001** (20DC, 45+10 cartons, 55/55 placed on CBM3 with `max_volume`). It is currently the only captured CBM3 placement baseline; the other 39 scenarios are generated test inputs, not parity evidence.
