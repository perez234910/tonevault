# ToneVault inspection: frontend (Member 2)

The Finals feature replaces seeded ToneVault Scores with server-calculated inspections under the agreed **ToneVault Inspection Rubric V1.0**.
- **Member 2:** this frontend.
- **Member 1:** persistence and permissions.
- **Member 4:** the scoring algorithm and API.

The contract is still open in [issue #50](https://github.com/perez234910/tonevault/issues/50). Until it is agreed, every contract-dependent value below is marked **provisional**.

## Screens
| Route | Purpose |
| --- | --- |
| `/owner/inspections` | Admin-only list of every listing, available and sold, with its verification status and score type (legacy, inspection or none). |
| `/owner/inspections/[id]` | Assess → Review → Result. Ten criteria grouped by area, each showing all five rating meanings. Then authenticity, optional public notes, a review with edit links, and the result returned by the server. |
| `/products/[id]` | The **ToneVault inspection** section has four states: inspected (score, breakdown, authenticity, date, notes); verification refused (no score); legacy listing score (explained, with no invented breakdown); and no inspection on file. |
| `/browse`, Home | Cards add a muted "Legacy" marker to seeded scores, and show "No published score" when an inspection refused verification. |

**Form rules:**
- Nothing is preselected.
- Review is blocked until all ten criteria and authenticity are recorded, and focus moves to the first gap.
- The browser never calculates or shows a score before submission.
- A network failure says the inspection *may* have been saved instead of claiming success.
- Choosing "Contradicted" warns that verification will be refused.

## Modes (`src/lib/inspection/service.ts`)
The mode is chosen on the server (`src/lib/inspection/mode.ts`). There is no automatic fallback between modes.

| Mode | When | Behaviour |
| --- | --- | --- |
| `fixture` | Local sample mode only (`TONEVAULT_MOCK_DATA=true` in development) | No sign-in. A dashed "Development fixture" banner on every inspector screen. Results are calculated in the browser by `dev-fixtures.ts`, carry `sample: true`, are **not saved**, and do not change listings. |
| `live` | `TONEVAULT_INSPECTION_API=enabled` | Supabase sign-in, then a display-only `is_admin()` check. `POST` to `/api/products/:id/inspections` with the bearer token. Responses are validated with Zod; a `sample` result is rejected. |
| `unavailable` | When `TONEVAULT_INSPECTION_API` is not `enabled` and the app is not in local sample mode. Production stays in this mode only until that Vercel Production environment variable is set and the deployment is redeployed. | "Inspection service not connected". No form and no submission. |

Two sample-mode listings carry fictional inspections so every report state can be reviewed: the ES-335 is inspected at 91, and the PRS is refused. Both are labelled "Fictional sample inspection for local preview".

## Integration boundary
Once Members 1 and 4 deliver issue #50, only these files should need to change:
1. `service.ts`: `INSPECTION_ENDPOINT` (currently the provisional `POST /api/products/:id/inspections`).
2. `validation.ts`: `inspectionResultSchema` and `publicInspectionSchema`, to match the agreed response.
3. `types.ts`: remove the PROVISIONAL note.
4. Deployment environment: set `TONEVAULT_INSPECTION_API=enabled`.

The catalog APIs must add `score_source` (list and detail) and `latest_inspection` (detail). The clients already accept both as optional. When they are absent, a stored score is shown as legacy, which is accurate until the first real inspection exists.

**Rating descriptions:** the 50 criterion-specific descriptions in `src/lib/inspection/rubric.ts` are **draft wording for team approval**. They do not change weights or the calculation.

## Defense script (after the backend is deployed)
Ratings are listed in rubric order: originality, structural integrity, neck, frets, playability, electronics, hardware, finish wear, dents and chips, cleanliness.

| Case | Ratings | Authenticity | Expected |
| --- | --- | --- | --- |
| A | 4 4 3 3 4 4 3 3 4 4 | Supported | 92.5 rounds to **93/100**, verified |
| B | 2 3 2 1 2 1 2 1 1 2 | Supported | **45/100** |
| C | Case A ratings | Contradicted | Verification refused, **no published score** (condition score 93 recorded on the inspection only) |

1. Sign in as an admin at `/owner/inspections` and choose an instrument.
2. Enter case A and submit. The result shows 93.
3. Open the listing and refresh. Detail shows 93 with the breakdown, and the Browse card loses its "Legacy" marker.
4. Repeat with case B on a second instrument (45), then case C on a third (refused, no score on Detail or the card).

## Tests
- **Unit:** `npm test`. `tests/inspection.test.ts` covers:
  - the rubric
  - draft validation, including invalid ratings
  - defense cases A/B/C, half-up rounding and the minimum score of 1
  - mode selection
  - every HTTP failure path
  - legacy, inspected, refused and pending states
  - the catalog and detail parsers
- **Browser:** `scripts/test-inspection-interface.mjs`, in Chromium and WebKit at 1440 and 390 px.
  - **`TONEVAULT_EXPECT_INSPECTION_MODE=fixture`:** run against `TONEVAULT_MOCK_DATA=true next dev`.
  - **`TONEVAULT_EXPECT_INSPECTION_MODE=live`:** run against `TONEVAULT_INSPECTION_API=enabled` with placeholder `NEXT_PUBLIC_SUPABASE_*` values. All network traffic is intercepted in the browser; nothing is written.
