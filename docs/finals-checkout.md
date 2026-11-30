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

The [deployed refusal capture](evidence/finals-checkout/deployed-refusals.json) records 400 for zero, negative, and letter quantities and 409 for over-stock on the public site. Product stock remained unchanged. Shared database order-count verification and a successful Finals guest order remain pending because the connected Supabase account lacks access to the group project. The browser invitation has been accepted, so reconnect the Supabase connector to the group organization before completing that check.

M1 should provide a dedicated test listing with at least two units. A teammate must run the integrated build on their laptop and the presentation laptop, confirm a saved order survives restart, verify refused requests leave both stock and order count unchanged, and personally review this PR. Ask M2 to update the cart’s obsolete preview/unavailable-ordering note. M3’s group speaking and rehearsal requirements remain human work.

## Running the browser checks

Install the repository dependencies and Chromium, then run against an authorized test environment. The script saves one order and reduces stock by one on every successful run.

```sh
npm ci
npx playwright install chromium
TONEVAULT_TEST_BASE=http://localhost:3000 \
TONEVAULT_TINKER_PRODUCT_ID=<test-listing-uuid-with-two-or-more-units> \
node scripts/test-checkout-tinker.mjs
```

Set `TONEVAULT_TINKER_EVIDENCE` to a separate folder when collecting a new run so the previous evidence remains available. The optional `TONEVAULT_PRIVATE_STORAGE` path saves the private browser cookie for restart verification and must point outside the repository.

For the live explanation, the submission starts in `CheckoutScreen.placeOrder()` in `src/components/checkout-screen.tsx`. `POST()` in `app/api/orders/route.ts` establishes guest/account access and calls `placeCheckoutOrder()` in `src/lib/catalog/checkout-orders.ts`. That validates `checkoutOrderSchema`, obtains server pricing with `quoteCatalogPricing()`, and calls `place_checkout_order()` in `20261109063222_member3_checkout_details.sql`. Its pricing function locks the product, checks stock and prices, inserts the order, updates stock, and saves private details in one transaction. `fetchSavedOrder()` calls the protected order GET route; `ConfirmationScreen()` renders the stored result. Existing Challenge 2 already contains the diagram.
