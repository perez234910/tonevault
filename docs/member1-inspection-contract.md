# Inspection persistence contract (Member 1)

For Member 4’s scoring API and Member 2’s inspector UI. Agreed with issue #50 and Jack’s Inconclusive rule.

## Function Member 4 should call

Call this with the **signed-in admin’s** Supabase client (the same JWT `requireAdmin` already has). Do **not** use the service-role client: `auth.uid()` would be null and the function raises `UNAUTHENTICATED`.

```
record_inspection(
  p_product_id uuid,
  p_originality smallint,            -- 0–4
  p_structural_integrity smallint,
  p_neck_condition smallint,
  p_fret_condition smallint,
  p_playability smallint,
  p_electronics smallint,
  p_hardware smallint,
  p_finish_wear smallint,
  p_dents_and_chips smallint,
  p_cleanliness smallint,
  p_authenticity inspection_authenticity,  -- supported | inconclusive | contradicted
  p_public_notes text,                     -- nullable, max 600
  p_rubric_version text                    -- must be '1.0'
) returns jsonb
```

TypeScript helper: `recordInspection(adminUserClient, input)` in `src/lib/inspection/record.ts`.

The RPC:

1. Requires a logged-in `users.role = 'admin'`.
2. Recalculates the condition score from the ratings (Σ rating/4 × weight, `numeric` round half away from zero, min published score 1).
3. Inserts `inspections` and updates `products.verification_status` / `products.tonevault_score` in one transaction.

Write path is `POST /api/products/:id/inspections` (Member 4, merged). After a successful save it revalidates `products` and `product-<id>`. Production inspector UI still needs `TONEVAULT_INSPECTION_API=enabled` on Vercel.

## Publication rules (Jack, 30 Nov)

| Authenticity | `condition_score` | `published_score` / listing score | `verification_status` |
|---|---|---|---|
| Supported | calculated | max(score, 1) | Fully Verified |
| Inconclusive | calculated | max(score, 1) | Unverified (authenticity pending) |
| Contradicted | calculated, kept on the inspection only | `null` | Unverified (refused) |

The RPC ignores any browser-supplied total.

## Catalog reads (already wired)

- `GET /api/products` adds `score_source`: `inspection` | `legacy` | `null`.
- `GET /api/products/:id` also adds `latest_inspection` (public fields, no `inspector_id`).
- **Case C / contradicted:** the public object keeps authenticity, date, notes and `published_score: null`. `condition_score` is `null` and `criteria` is `[]`. The internal score and breakdown stay on the `inspections` row and on the admin save response from `recordInspection`.
- Catalog reads use the service-role client, which has an explicit `SELECT` grant on `public.inspections`.

Seeded scores with no inspection row stay `legacy`.

## Defense cases (SQL is the authority)

| Case | Ratings | Authenticity | Expected |
|---|---|---|---|
| A | 4 4 3 3 4 4 3 3 4 4 | Supported | 92.5 → **93**, Fully Verified |
| B | 2 3 2 1 2 1 2 1 1 2 | Supported | **45**, Fully Verified |
| C | same as A | Contradicted | condition 93, **no published score** |

Weights stay in `src/lib/inspection/rubric.ts` for display; the same numbers are in `inspection_condition_score` so a forged total cannot be saved.
