import assert from "node:assert/strict";
import test from "node:test";
import { requireAdmin } from "../src/lib/owner/auth";

const originalFetch = globalThis.fetch;
const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let isAdmin = true;
let authStatus = 200;
const adminStatus = 200;

function mockSupabase() {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes("/auth/v1/user")) {
      if (authStatus !== 200) {
        return Response.json(
          { message: "Invalid token" },
          { status: authStatus },
        );
      }

      return Response.json({
        id: "test-user-1",
        aud: "authenticated",
        role: "authenticated",
        email: "test@example.com",
      });
    }

    if (url.includes("/rest/v1/rpc/is_admin")) {
      if (adminStatus !== 200) {
        return Response.json(
          { message: "Admin check failed" },
          { status: adminStatus },
        );
      }

      return Response.json(isAdmin);
    }

    throw new Error(`Unexpected Supabase request: ${url}`);
  }) as typeof fetch;
}

test("requireAdmin checks authentication and administrator access", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  mockSupabase();

  try {
    await t.test("rejects a request with no token", async () => {
      const response = await requireAdmin(new Request("http://localhost"));

      assert.equal(response.ok, false);

      if (!response.ok) {
        assert.equal(response.status, 401);
        assert.equal(response.error, "Authentication required.");
      }
    });

    await t.test("rejects an invalid token", async () => {
      authStatus = 401;

      const response = await requireAdmin(
        new Request("http://localhost", {
          headers: { authorization: "Bearer invalid-token" },
        }),
      );

      assert.equal(response.ok, false);

      if (!response.ok) {
        assert.equal(response.status, 401);
      }

      authStatus = 200;
    });

    await t.test("rejects a logged-in non-admin user", async () => {
      isAdmin = false;

      const response = await requireAdmin(
        new Request("http://localhost", {
          headers: { authorization: "Bearer valid-token" },
        }),
      );

      assert.equal(response.ok, false);

      if (!response.ok) {
        assert.equal(response.status, 403);
        assert.equal(response.error, "Administrator access required.");
      }

      isAdmin = true;
    });

    await t.test("allows a verified administrator", async () => {
      const response = await requireAdmin(
        new Request("http://localhost", {
          headers: { authorization: "Bearer valid-token" },
        }),
      );

      assert.equal(response.ok, true);

      if (response.ok) {
        assert.equal(response.userId, "test-user-1");
      }
    });

    await t.test("rejects access when Supabase configuration is missing", async () => {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;

      const response = await requireAdmin(
        new Request("http://localhost", {
          headers: { authorization: "Bearer valid-token" },
        }),
      );

      assert.equal(response.ok, false);

      if (!response.ok) {
        assert.equal(response.status, 500);
      }

      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    });
  } finally {
    globalThis.fetch = originalFetch;

    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
    }
  }
});
