"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getBrowserSupabase } from "@/src/lib/supabase-browser";
import { FIXTURE_NOTICE, type InspectionMode } from "@/src/lib/inspection/service";

export type InspectorAccess = { token: string | null; signOut: () => Promise<void> };

type AccessState = "checking" | "signed-out" | "checking-role" | "admin" | "forbidden" | "role-error";

/**
 * Inspection pages are admin-only regardless of how /owner analytics are exposed.
 * The browser check only decides what to show; the inspection API must enforce
 * the bearer token and admin role on every write (issue #50 §2).
 */
export function InspectorGate({ mode, children }: { mode: InspectionMode; children: (access: InspectorAccess) => ReactNode }) {
  if (mode === "fixture") {
    return <>
      <p className="inspection-fixture-banner" role="note"><strong>Development fixture.</strong> {FIXTURE_NOTICE}</p>
      {children({ token: null, signOut: async () => {} })}
    </>;
  }
  if (mode === "unavailable") {
    return <section className="owner-access-note" role="status" aria-labelledby="inspection-unavailable-heading">
      <h2 id="inspection-unavailable-heading" className="text-xl text-foreground">Inspection service not connected</h2>
      <p className="mt-3">Assessments can be recorded once the inspection API is connected. Listings keep their current verification status and scores until then.</p>
    </section>;
  }
  return <LiveGate>{children}</LiveGate>;
}

function LiveGate({ children }: { children: (access: InspectorAccess) => ReactNode }) {
  const [client] = useState(() => getBrowserSupabase());
  const [session, setSession] = useState<Session | null>(null);
  const [state, setState] = useState<AccessState>("checking");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const checkRole = useCallback(async (next: Session | null) => {
    setSession(next);
    if (!client || !next) { setState("signed-out"); return; }
    setState("checking-role");
    const { data, error: roleError } = await client.rpc("is_admin", {});
    if (roleError) { setState("role-error"); return; }
    setState(data === true ? "admin" : "forbidden");
  }, [client]);

  useEffect(() => {
    if (!client) return;
    let active = true;
    const { data: { subscription } } = client.auth.onAuthStateChange((event, next) => {
      if (active && (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "TOKEN_REFRESHED")) void checkRole(next);
    });
    client.auth.getSession().then(({ data }) => { if (active) void checkRole(data.session); }, () => { if (active) setState("signed-out"); });
    return () => { active = false; subscription.unsubscribe(); };
  }, [client, checkRole]);

  const signOut = useCallback(async () => { if (client) await client.auth.signOut(); }, [client]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    const { error: signInError } = await client.auth.signInWithPassword({ email: String(form.get("email")), password: String(form.get("password")) });
    setBusy(false);
    if (signInError) setError("Those details were not accepted. Check your email and password.");
  }

  if (!client) return <section className="owner-access-note" role="status">
    <h2 className="text-xl text-foreground">Inspector sign-in unavailable</h2>
    <p className="mt-3">Supabase is not configured for this deployment, so inspectors cannot sign in.</p>
  </section>;
  if (state === "checking" || state === "checking-role") return <p className="owner-access-note" role="status">Checking inspector access…</p>;
  if (state === "forbidden" || state === "role-error") return <section className="owner-access-note" role="alert" aria-labelledby="inspection-access-heading">
    <h2 id="inspection-access-heading" className="text-xl text-foreground">{state === "forbidden" ? "Administrator access required" : "Unable to confirm access"}</h2>
    <p className="mt-3">{state === "forbidden"
      ? "Inspections can only be recorded by ToneVault administrators. You are signed in with an account that does not have that role."
      : "Your inspector role could not be checked. Try again, or sign out and sign in again."}</p>
    <div className="mt-5 flex flex-wrap gap-4">
      {state === "role-error" ? <button type="button" className="ui-button" onClick={() => void checkRole(session)}>Try again</button> : null}
      <button type="button" className="ui-link" onClick={() => void signOut()}>Sign out</button>
    </div>
  </section>;
  if (state === "signed-out" || !session) return <section className="inspection-signin" aria-labelledby="inspection-signin-heading">
    <h2 id="inspection-signin-heading" className="text-xl">Inspector sign-in</h2>
    <p className="mt-3 text-sm leading-6 text-muted">Sign in with a ToneVault administrator account to record inspections.</p>
    <form onSubmit={signIn} className="mt-6">
      <div className="checkout-field"><label htmlFor="inspector-email">Email address</label><input id="inspector-email" name="email" type="email" required autoComplete="username" className="ui-control" /></div>
      <div className="checkout-field"><label htmlFor="inspector-password">Password</label><input id="inspector-password" name="password" type="password" required autoComplete="current-password" className="ui-control" /></div>
      {error ? <p role="alert" className="field-error mb-4">{error}</p> : null}
      <button type="submit" disabled={busy} className="ui-button ui-button--primary">{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  </section>;
  return <>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
      <span>Signed in as {session.user.email ?? "administrator"}</span>
      <button type="button" className="ui-link" onClick={() => void signOut()}>Sign out</button>
    </div>
    {children({ token: session.access_token, signOut })}
  </>;
}
