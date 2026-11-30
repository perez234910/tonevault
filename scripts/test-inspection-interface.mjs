// Browser checks for the ToneVault inspection interface (Finals, Member 2).
//
// TONEVAULT_EXPECT_INSPECTION_MODE=fixture
//   Server: TONEVAULT_MOCK_DATA=true next dev (local sample mode, no database).
//   Covers the rubric form, validation, review, fixture results for defense
//   cases A/B/C, and the customer report and card states.
// TONEVAULT_EXPECT_INSPECTION_MODE=live
//   Server: TONEVAULT_INSPECTION_API=enabled with placeholder
//   NEXT_PUBLIC_SUPABASE_URL/ANON_KEY and no database. Every network response
//   (catalog, Supabase role check, inspection API) is intercepted in the
//   browser, so this checks sign-in, access and error handling against the
//   provisional contract in issue #50 without writing anything.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const pw = await import(process.env.TONEVAULT_PLAYWRIGHT_MODULE || "playwright");
const base = process.env.TONEVAULT_TEST_BASE || "http://localhost:3000";
const mode = process.env.TONEVAULT_EXPECT_INSPECTION_MODE;
assert.ok(mode === "fixture" || mode === "live", 'Set TONEVAULT_EXPECT_INSPECTION_MODE to "fixture" or "live".');
const engines = (process.env.TONEVAULT_TEST_ENGINES || "chromium,webkit").split(",");
const evidence = resolve(process.env.TONEVAULT_INSPECTION_EVIDENCE || "docs/evidence/inspection");
await mkdir(evidence, { recursive: true });

const id = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FIELDS = ["originality", "structural_integrity", "neck_condition", "fret_condition", "playability", "electronics", "hardware", "finish_wear", "dents_and_chips", "cleanliness"];
const WEIGHTS = [20, 15, 10, 10, 10, 15, 5, 5, 5, 5];
const CASE_A = [4, 4, 3, 3, 4, 4, 3, 3, 4, 4];
const CASE_B = [2, 3, 2, 1, 2, 1, 2, 1, 1, 2];
const results = [];

async function rate(page, ratings, authenticity) {
  for (const [index, field] of FIELDS.entries()) await page.locator(`input[name="${field}"][value="${ratings[index]}"]`).check();
  await page.locator(`input[name="authenticity"][value="${authenticity}"]`).check();
}
const reviewButton = (page) => page.locator("form .inspection-form-footer button, aside.inspection-progress button").filter({ visible: true }).first();
async function noOverflow(page, label) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${label}: horizontal overflow`);
}

async function fixtureChecks(page, engine, width) {
  const tag = `${engine}-${width}`;
  await page.goto(`${base}/owner/inspections`);
  await page.getByRole("note").filter({ hasText: "Development fixture" }).waitFor();
  await page.getByRole("link", { name: /1964 Gibson ES-335/ }).waitFor();
  assert.equal(await page.locator(".inspection-instrument").count(), 8, "all available and sold instruments listed");
  assert.equal(await page.locator(".inspection-instruments .score-legacy").count(), 4, "seeded scores marked legacy");
  await noOverflow(page, "list");
  await page.screenshot({ path: join(evidence, `${tag}-list.png`), fullPage: true });

  // Case A on the Telecaster: nothing preselected, review blocked, then 93 / Supported.
  await page.goto(`${base}/owner/inspections/${id(3)}`);
  await page.getByRole("heading", { name: "Assess the instrument" }).waitFor();
  assert.equal(await page.locator('input[type="radio"]:checked').count(), 0, "no rating or authenticity is preselected");
  await reviewButton(page).click();
  assert.equal(await page.locator(".rubric-criterion .field-error").count(), 11, "every criterion and authenticity flagged");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "originality", "focus moves to the first unrated criterion");
  await page.screenshot({ path: join(evidence, `${tag}-assess-errors.png`), fullPage: true });
  await page.keyboard.press("Space");
  assert.equal(await page.locator('input[name="originality"]:checked').count(), 1, "keyboard selects a rating");
  await rate(page, CASE_A, "supported");
  assert.equal(await page.locator(".rubric-criterion .field-error").count(), 0, "errors clear as criteria are rated");
  await page.locator("#inspection-public-notes").fill("x".repeat(601));
  await reviewButton(page).click();
  await page.locator("#inspection-notes-error").waitFor();
  await page.locator("#inspection-public-notes").fill("Original electronics; straight neck.");
  await noOverflow(page, "assess");
  await reviewButton(page).click();
  await page.getByRole("heading", { name: "Review the assessment" }).waitFor();
  assert.equal(await page.locator(".inspection-review > div").count(), 12);
  await page.getByRole("button", { name: "Edit Neck alignment and truss rod" }).click();
  await page.getByRole("heading", { name: "Assess the instrument" }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "neck_condition", "edit returns to that criterion");
  await reviewButton(page).click();
  await page.screenshot({ path: join(evidence, `${tag}-review.png`), fullPage: true });
  await page.getByRole("button", { name: "Submit inspection" }).click();
  await page.getByRole("heading", { name: "Fixture result — not saved" }).waitFor();
  assert.match(await page.locator(".inspection-score").innerText(), /^93/);
  assert.equal(await page.locator(".inspection-breakdown > div").count(), 10);
  assert.ok(await page.getByText("Fictional sample inspection for local preview").isVisible());
  await page.screenshot({ path: join(evidence, `${tag}-result-case-a.png`), fullPage: true });

  // Case B: 45 / Supported.
  await page.goto(`${base}/owner/inspections/${id(8)}`);
  await page.getByRole("heading", { name: "Assess the instrument" }).waitFor();
  await rate(page, CASE_B, "supported");
  await reviewButton(page).click();
  await page.getByRole("button", { name: "Submit inspection" }).click();
  await page.getByRole("heading", { name: "Fixture result — not saved" }).waitFor();
  assert.match(await page.locator(".inspection-score").innerText(), /^45/);

  // Case C: high condition score, Contradicted — refused, no published score.
  await page.goto(`${base}/owner/inspections/${id(1)}`);
  await page.getByRole("heading", { name: "Assess the instrument" }).waitFor();
  await rate(page, CASE_A, "contradicted");
  await page.getByText("Verification will be refused.").waitFor();
  await reviewButton(page).click();
  await page.getByText("Authenticity is contradicted.").waitFor();
  await page.getByRole("button", { name: "Submit inspection" }).click();
  await page.getByRole("heading", { name: "Fixture result — not saved" }).waitFor();
  assert.equal(await page.locator(".inspection-score").count(), 0, "no published score for a refused inspection");
  await page.getByText("Verification refused.").waitFor();
  await page.getByText("Calculated condition score: 93 / 100").waitFor();
  await page.screenshot({ path: join(evidence, `${tag}-result-case-c.png`), fullPage: true });

  // Customer report states.
  const report = async (n, check, label) => {
    await page.goto(`${base}/products/${id(n)}`);
    await page.getByRole("heading", { name: "ToneVault inspection" }).waitFor();
    await check();
    await noOverflow(page, label);
    await page.screenshot({ path: join(evidence, `${tag}-detail-${label}.png`), fullPage: true });
  };
  await report(4, async () => {
    assert.match(await page.locator(".inspection-score").innerText(), /^91/);
    assert.equal(await page.locator(".inspection-breakdown > div").count(), 10);
    await page.getByText("Fictional sample inspection for local preview").waitFor();
  }, "inspected");
  await report(5, async () => {
    await page.getByText("Verification refused.").waitFor();
    assert.equal(await page.locator(".inspection-score, .inspection-breakdown").count(), 0);
    await page.getByText("No published score").first().waitFor();
  }, "refused");
  await report(1, async () => {
    await page.getByText("Legacy listing score.").waitFor();
    assert.equal(await page.locator(".inspection-breakdown").count(), 0, "no breakdown is invented for legacy scores");
  }, "legacy");
  await report(3, async () => { await page.getByText("No ToneVault inspection on file.").waitFor(); }, "pending");

  await page.goto(`${base}/browse`);
  await page.locator(".product-card").first().waitFor();
  assert.equal(await page.locator(".product-card .score-legacy").count(), 4);
  await noOverflow(page, "browse");
}

const product = (n, extra = {}) => ({
  id: id(n), seller_id: id(99), brand: "Gibson", model: n === 4 ? "ES-335" : "Les Paul Standard", year: 1964, finish: "Cherry", price: 195000,
  verification_status: "Fully Verified", tonevault_score: 91, condition_notes: null, status: "available", stock: 1, images: [], created_at: "2026-11-08T00:00:00Z", ...extra,
});
const session = { access_token: "inspector-token", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000,
  user: { id: id(77), aud: "authenticated", role: "authenticated", email: "inspector@example.invalid", app_metadata: {}, user_metadata: {}, created_at: "2026-11-01T00:00:00Z" } };
const liveResult = (ratings, authenticity) => {
  const quarters = ratings.reduce((sum, rating, index) => sum + rating * WEIGHTS[index], 0);
  const score = Math.floor((quarters + 2) / 4);
  return { id: "inspection-1", product_id: id(4), rubric_version: "1.0", condition_score: score, published_score: authenticity === "contradicted" ? null : Math.max(1, score),
    authenticity, verification_status: authenticity === "supported" ? "Fully Verified" : "Unverified",
    criteria: FIELDS.map((field, index) => ({ field, rating: ratings[index], weight: WEIGHTS[index], points: ratings[index] * WEIGHTS[index] / 4 })),
    public_notes: null, inspected_at: "2026-11-30T03:00:00.000Z" };
};

async function liveChecks(context, engine, width) {
  const tag = `${engine}-${width}-live`;
  let admin = true;
  let next = null;
  const bodies = [];
  await context.route("**/api/products?*", (route) => route.fulfill({ json: { ok: true, data: new URL(route.request().url()).searchParams.get("status") === "sold" ? [] : [product(4), product(2)], count: 2 } }));
  await context.route(`**/api/products/${id(4)}`, (route) => route.fulfill({ json: { ok: true, data: { ...product(4), seller: null, inspection: { verification_status: "Fully Verified", tonevault_score: 91, score_scale: 100, condition_notes: null, is_verified: true, inspection_level: "in_person" } } } }));
  await context.route("**/rest/v1/rpc/is_admin", (route) => route.fulfill({ json: admin }));
  await context.route("http://127.0.0.1:54399/auth/**", (route) => route.fulfill({ status: 200, json: {} }));
  await context.route(`**/api/products/${id(4)}/inspections`, async (route) => {
    bodies.push({ body: route.request().postDataJSON(), auth: route.request().headers().authorization });
    if (next === "abort") return route.abort("connectionreset");
    return route.fulfill(next);
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(`${base}/owner/inspections`);
  await page.getByRole("heading", { name: "Inspector sign-in" }).waitFor();
  assert.equal(await page.locator(".inspection-instrument").count(), 0, "no instrument list before sign-in");
  await page.screenshot({ path: join(evidence, `${tag}-signin.png`), fullPage: true });

  await page.evaluate((value) => localStorage.setItem("sb-127-auth-token", value), JSON.stringify(session));
  admin = false;
  await page.reload();
  await page.getByRole("heading", { name: "Administrator access required" }).waitFor();
  await page.screenshot({ path: join(evidence, `${tag}-forbidden.png`), fullPage: true });

  admin = true;
  await page.goto(`${base}/owner/inspections/${id(4)}`);
  await page.getByRole("heading", { name: "Assess the instrument" }).waitFor();
  assert.equal(await page.getByRole("note").filter({ hasText: "Development fixture" }).count(), 0, "no fixture labelling in live mode");
  await rate(page, CASE_A, "supported");
  await reviewButton(page).click();
  const submit = () => page.getByRole("button", { name: "Submit inspection" }).click();

  next = { status: 400, json: { ok: false, code: "VALIDATION_ERROR", error: "Invalid input.", issues: [{ path: "ratings.electronics", message: "Electronics rating is required." }] } };
  await submit();
  await page.getByText("Electronics rating is required.").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "electronics");
  await reviewButton(page).click();

  next = { status: 500, json: { ok: false, error: "relation does not exist" } };
  await submit();
  await page.getByText("The inspection was not saved. Try again in a moment.").waitFor();
  assert.equal(await page.getByText("relation does not exist").count(), 0, "server internals are not shown");

  next = "abort";
  await submit();
  await page.getByText("The inspection may have been saved").waitFor();

  next = { status: 401, json: { ok: false, error: "Authentication required." } };
  await submit();
  await page.getByRole("button", { name: "Sign in again" }).waitFor();

  next = { status: 201, json: { ok: true, data: { inspection: liveResult(CASE_A, "supported") } } };
  await submit();
  await page.getByRole("heading", { name: "Inspection recorded" }).waitFor();
  assert.match(await page.locator(".inspection-score").innerText(), /^93/);
  assert.equal(await page.getByText("Fictional sample inspection").count(), 0);
  await page.screenshot({ path: join(evidence, `${tag}-result.png`), fullPage: true });

  const last = bodies.at(-1);
  assert.equal(last.auth, "Bearer inspector-token");
  assert.deepEqual(Object.keys(last.body.ratings), FIELDS);
  assert.equal(last.body.rubric_version, "1.0");
  assert.equal(last.body.authenticity, "supported");
  assert.deepEqual(errors, []);
  await noOverflow(page, "live result");
  await page.close();
}

for (const engine of engines) {
  const browser = await pw[engine].launch(engine === "chromium" && process.env.TONEVAULT_BROWSER_EXECUTABLE ? { executablePath: process.env.TONEVAULT_BROWSER_EXECUTABLE } : {});
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: width === 390 ? "reduce" : "no-preference" });
      if (mode === "fixture") {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await fixtureChecks(page, engine, width);
        assert.deepEqual(errors, []);
      } else {
        await liveChecks(context, engine, width);
      }
      await context.close();
      results.push({ engine, width, mode, passed: true });
      console.log(`PASS inspection ${mode} ${engine} ${width}px`);
    }
  } finally {
    await browser.close();
  }
}
await writeFile(join(evidence, `results-${mode}.json`), `${JSON.stringify({ base, results }, null, 2)}\n`);
