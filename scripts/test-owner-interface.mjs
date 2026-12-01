
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { release } from "node:os";

const pw = await import(
  process.env.TONEVAULT_PLAYWRIGHT_MODULE || "playwright"
);

const base = process.env.TONEVAULT_TEST_BASE || "http://localhost:3000";
const evidence = resolve(
  process.env.TONEVAULT_OWNER_EVIDENCE || "docs/evidence/owner-interface"
);

await mkdir(evidence, { recursive: true });

const results = [];
const expectedOwnerState = process.env.TONEVAULT_EXPECT_OWNER_STATE;

assert.ok(
  expectedOwnerState === "sample" || expectedOwnerState === "login",
  'Set TONEVAULT_EXPECT_OWNER_STATE to "sample" or "login" before running this test.'
);

let completed = false;

try {
  const frozenWebKit =
    process.platform === "darwin" &&
    process.arch === "arm64" &&
    Number(release().split(".")[0]) === 23;

  if (frozenWebKit) {
    results.push({
      engine: "webkit",
      skipped: true,
      reason: "Playwright WebKit is frozen on macOS 14 ARM64.",
    });
    console.log("SKIP owner webkit: frozen browser on macOS 14 ARM64.");
  }

  for (const engine of frozenWebKit ? ["chromium"] : ["chromium", "webkit"]) {
    for (const width of [1440, 390]) {
      for (const reduced of engine === "chromium" ? [false, true] : [false]) {
        const browser = await pw[engine].launch({
          timeout: 30000,
          ...(engine === "chromium" && process.env.TONEVAULT_BROWSER_EXECUTABLE
            ? { executablePath: process.env.TONEVAULT_BROWSER_EXECUTABLE }
            : {}),
        });

        try {
          const page = await browser.newPage({
            viewport: { width, height: 900 },
            ...(engine === "chromium"
              ? { reducedMotion: reduced ? "reduce" : "no-preference" }
              : {}),
          });

          const errors = [];
          const api = [];

          page.on("pageerror", (error) => errors.push(error.message));

          page.on("console", (message) => {
            if (message.type() === "error") errors.push(message.text());
          });

          page.on("request", (request) => {
            if (request.url().startsWith(base + "/api/")) {
              api.push(request.url());
            }
          });

          // Mock live public metrics for signed-out dashboard visitors.
          if (expectedOwnerState === "login") {
            await page.route("**/api/public/metrics", async (route) => {
              await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                  ok: true,
                  dataMode: "live",
                  metrics: {
                    totalOrders: 3,
                    totalOrderValue: 120000,
                    platformRevenue: 9600,
                    averageOrderValue: 40000,
                    topSellingItems: [
                      { name: "Test guitar", quantitySold: 2 },
                    ],
                    lowStockCount: 1,
                    lowStockThreshold: 2,
                    lowStockItems: [{ name: "Test guitar", stock: 1 }],
                  },
                }),
              });
            });
          }

          // Require the exact owner state for the environment under test.
          await page.goto(base + "/owner");

          await page
            .getByRole("heading", { name: "Your storefront", exact: true })
            .waitFor();

          const expectedHeading =
            expectedOwnerState === "sample"
              ? page.getByRole("heading", {
                  name: "Owner dashboard unavailable in sample mode",
                  exact: true,
                })
              : page.getByRole("heading", {
                  name: "Administrator Login",
                  exact: true,
                });

          const unexpectedHeading =
            expectedOwnerState === "sample"
              ? page.getByRole("heading", {
                  name: "Administrator Login",
                  exact: true,
                })
              : page.getByRole("heading", {
                  name: "Owner dashboard unavailable in sample mode",
                  exact: true,
                });

          await expectedHeading.waitFor();

          assert.equal(
            await unexpectedHeading.count(),
            0,
            `Unexpected owner screen for ${expectedOwnerState} mode.`
          );

          let ownerState;

          if (expectedOwnerState === "login") {
            ownerState = "signed-out-login";

            await page.getByLabel("Email address").waitFor();
            await page.getByLabel("Password").waitFor();

            await page
              .getByRole("button", { name: "Sign in", exact: true })
              .waitFor();

            assert.equal(
              await page.getByLabel("Email address").getAttribute("type"),
              "email"
            );

            assert.equal(
              await page.getByLabel("Password").getAttribute("type"),
              "password"
            );

            const nav = page.getByRole("navigation", {
              name: "Owner dashboard navigation",
              exact: true,
            });

            await nav
              .getByRole("link", { name: "Overview", exact: true })
              .waitFor();

            await nav
              .getByRole("link", { name: "Orders", exact: true })
              .waitFor();

            // Verify the mocked live metrics are displayed accurately.
            await page
              .getByText("Live marketplace metrics — public aggregate view", {
                exact: true,
              })
              .waitFor();

            await page
              .getByText("Test guitar", { exact: true })
              .first()
              .waitFor();

            assert.equal(
              await page
                .getByText(
                  "Demo data — illustrative figures, not actual marketplace sales",
                  { exact: true }
                )
                .count(),
              0,
              "Live public metrics must not be labelled as demo data."
            );

            // Verify the explanation distinguishes public and private data.
            await page
              .getByText(
                /Public aggregate marketplace metrics are available without signing in\./
              )
              .waitFor();

            await page
              .getByText(
                /Sign in with an administrator account to view private recent order records and detailed inventory information\./
              )
              .waitFor();

            assert.equal(
              await page.getByText(
                /administrator account to view live business metrics/i
              ).count(),
              0,
              "Login explanation must not claim admin access is needed for public live metrics."
            );
          } else {
            ownerState = "sample-mode-unavailable";

            assert.equal(
              await page.getByLabel("Email address").count(),
              0,
              "Login form must not appear in sample mode."
            );
          }

          // Public metrics are allowed; private owner API requests are not.
          const privateOwnerRequests = () =>
            api.filter((url) => {
              const pathname = new URL(url).pathname;
              return (
                pathname === "/api/metrics" ||
                pathname === "/api/orders"
              );
            });

          assert.deepEqual(
            privateOwnerRequests(),
            [],
            "Signed-out visitors must never request private owner APIs."
          );

          if (expectedOwnerState === "login") {
            assert.ok(
              api.some((url) => new URL(url).pathname === "/api/public/metrics"),
              "Signed-out visitors should request public aggregate metrics."
            );
          }

          // Check responsive layout.
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= window.innerWidth
            ),
            true
          );

          if (engine === "chromium" && !reduced) {
            await page.evaluate(() => window.scrollTo(0, 0));

            await page.screenshot({
              path: join(evidence, `${width}-owner.png`),
              fullPage: true,
              caret: "initial",
            });
          }

          // Check the saved-order lookup separately.
          const apiCountBeforeConfirmation = api.length;

          await page.goto(base + "/confirmation");

          await page
            .getByRole("heading", {
              name: "Find your saved order",
              exact: true,
            })
            .waitFor();

          const reference = page.getByRole("textbox", {
            name: "Order reference",
            exact: true,
          });

          await reference.focus();
          await page.keyboard.type("invalid-reference");
          await page.keyboard.press("Enter");

          await page
            .getByText("Enter a valid saved order reference.", { exact: true })
            .waitFor();

          assert.equal(
            api.length,
            apiCountBeforeConfirmation,
            "Confirmation page should not make additional owner API requests."
          );

          assert.deepEqual(errors, [], "Browser console or page errors were detected.");

          results.push({
            engine,
            width,
            reduced,
            passed: true,
            ownerState,
            livePublicMetricsWordingChecked: expectedOwnerState === "login",
            publicMetricsRequested: expectedOwnerState === "login",
            privateOwnerRequests: privateOwnerRequests().length,
            invalidOrderReferenceHandled: true,
          });

          console.log(
            `PASS owner ${engine} ${width}px reduced=${reduced}: ${ownerState}, responsive layout, public metrics wording, no private API requests, saved-order validation.`
          );
        } finally {
          await browser.close();
        }
      }
    }
  }

  completed = true;
} finally {
  if (completed) {
    await writeFile(
      join(evidence, "results.json"),
      JSON.stringify(
        {
          results,
          note:
            "Mocked live public metrics wording, private owner API protection, responsive layout, and saved-order reference validation.",
        },
        null,
        2
      ) + "\n"
    );
  }
}
