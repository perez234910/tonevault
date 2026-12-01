# Member 3 Finals checkout verification

Tested on 30 November 2026 from main `f28c858` plus this branch’s checkout fixes. The [results](evidence/finals-checkout/results.json) come from a local production build using the seven repository migrations in a persisted PGlite PostgreSQL database, synthetic listings, and a minimal local PostgREST adapter. Supabase Auth, the hosted PostgREST service, and simultaneous independent database sessions require shared-project verification.

## Changes

Checkout keeps its submission lock after a successful save until navigation completes. Failed requests release it for retry. The API now rejects phone values with fewer than seven digits, matching the checkout form, and invalid quantities receive a quantity-specific message.

## Seven tinker groups

| Check | Observed result |
| --- | --- |
| Checkout Back and browser Back | Step Back preserved contact fields. Browser Back returned to the cart; checkout could be started again. |
| Confirmation refresh | The saved order loaded after refresh and in a fresh authorized tab. |
| Empty cart | Checkout showed the empty-selection message and Browse link. |
| Invalid quantities | Cart rejected 0, negative, huge, and letter/empty inputs. API rejected 0, negative, and letters with 400; over-stock quantity returned 409. |
| Rapid double Confirm | Two pointer clicks produced one order POST, one purchased unit, and one stock decrement. While confirmation navigation was held, another Confirm action was unavailable. |
| Direct product URLs | The valid test listing loaded. A malformed product ID showed Instrument not found. |
| No-match search | An unmatched query showed the empty-results message. |

The phone-width Chromium flow completed Browse/Detail → cart → contact → shipping → payment → review → confirmation with no horizontal overflow or captured application console errors. One unit at ₱10,000 plus remote verification at ₱2,800 saved a ₱12,800 pending order. The response used a null guest buyer ID. Payment was simulated.

![Local saved order on a phone viewport](evidence/finals-checkout/confirmation-phone.png)

After restarting both the production app and persisted local database, the same order still returned 200 with the original total. A separate browser without its private cookie returned 401. A refused over-stock request left the database at three test orders and stock five before and after the request. Earlier harness runs account for the other two local orders. Cookie state stayed outside the repository.

The existing `tests/checkout.sql` assertions passed against the migrated database, including saved pricing snapshots, stale-price rejection, forged-price rejection, private permissions, and rollback of both order and stock when checkout details fail. Existing unit tests also verify that browser-supplied prices and buyer IDs are ignored.

## Deployed check and remaining handoff

The [deployed refusal capture](evidence/finals-checkout/deployed-refusals.json) records 400 for zero, negative, and letter quantities and 409 for over-stock on the public site. Product stock remained unchanged. The [shared database verification](evidence/finals-checkout/shared-verification.json) was completed through the signed-in Chrome dashboard. One guest order for the seeded 1968 Fender Jazzmaster saved ₱325,000 plus ₱2,800 remote verification, for a total of ₱327,800 and pending status. Shared order count increased from 7 to 8 and checkout-details count from 1 to 2. Stock changed from 1 to 0 and status to sold. The confirmation survived refresh and opened in a fresh authorized tab. An additional request for that sold listing returned 409, with order count 8, checkout-details count 2 and stock 0 unchanged. This hosted run used deployed main; the branch fixes and double Confirm were verified on the local production build.

A teammate must run the integrated branch on their laptop and the presentation laptop, repeat the double-Confirm and restart checks there, and personally review this PR. Ask M2 to update the cart’s obsolete preview/unavailable-ordering note. M3’s group speaking and rehearsal requirements remain human work.

## Running the browser checks

Install the repository dependencies and Chromium, then run against an authorized test environment. The script saves two orders on each successful run, one unit from each authorized listing.

```sh
npm ci
npx playwright install chromium
TONEVAULT_TEST_BASE=http://localhost:3000 \
TONEVAULT_TINKER_PRODUCT_ID=<first-test-listing-uuid-with-two-or-more-units> \
TONEVAULT_TINKER_SECOND_PRODUCT_ID=<different-test-listing-uuid> \
node scripts/test-checkout-tinker.mjs
```

Set `TONEVAULT_TINKER_EVIDENCE` to a separate folder when collecting a new run so the previous evidence remains available. The optional `TONEVAULT_PRIVATE_STORAGE` path saves the private browser cookie for restart verification and must point outside the repository.

For the live explanation, the submission starts in `CheckoutScreen.placeOrder()` in `src/components/checkout-screen.tsx`. `POST()` in `app/api/orders/route.ts` establishes guest/account access and calls `placeCheckoutOrder()` in `src/lib/catalog/checkout-orders.ts`. That validates `checkoutOrderSchema`, obtains server pricing with `quoteCatalogPricing()`, and calls `place_checkout_order()` in `20261109063222_member3_checkout_details.sql`. Its pricing function locks the product, checks stock and prices, inserts the order, updates stock, and saves private details in one transaction. `fetchSavedOrder()` calls the protected order GET route; `ConfirmationScreen()` renders the stored result. Existing Challenge 2 already contains the diagram.


## Two-guitar Back regression — 1 December 2026

After syncing with main `bf7df1f`, the new browser case reproduced checkout remaining on Saving order after ordering the first of two guitars and returning from confirmation with browser Back. Next.js retained the page state while restarting its effects on return. Checkout resets its completed-save lock and busy state on reactivation. A request that is still pending keeps its lock when the buyer leaves and returns.

The [updated browser run](evidence/finals-checkout/two-guitar-back-results.json) passed against the local production build and disposable PostgreSQL database. It verified one request for the first guitar despite double Confirm, returned with browser Back, and successfully submitted the second guitar with HTTP 201. The original order still loaded after refresh and in a fresh authorized tab. All 130 automated tests, typecheck, lint and the production build passed. The shared hosted evidence above remains from the earlier deployed build.


## Pending-request navigation regression — 1 December 2026

The [pending-navigation browser run](evidence/finals-checkout/pending-navigation-results.json) holds the first order request, leaves checkout using its Back to cart link, and returns with browser Back. Confirm remains disabled and the request count stays one. Releasing the request saves the first order. Returning from that confirmation enables checkout for the second guitar, which also saves with 201.

The new test reproduced the enabled Confirm button before this fix. Checkout now tracks idle, pending and confirmed-save states explicitly, and its reactivation effect only resets a confirmed save. All 130 automated tests, typecheck, lint and the local production build passed. Shared hosted records were untouched by this regression run.
