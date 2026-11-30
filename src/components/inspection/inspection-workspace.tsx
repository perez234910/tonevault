"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { fetchProductDetail, ProductLoadError, type ProductDetailWithInspection } from "@/src/lib/product-detail-client";
import {
  AUTHENTICITY_OPTIONS,
  CRITERION_FIELDS,
  INSPECTION_GROUPS,
  INSPECTION_RATINGS,
  PUBLIC_NOTES_MAX_LENGTH,
  RUBRIC_VERSION,
  authenticityLabel,
  criterionFor,
  ratingLabel,
  type Authenticity,
  type CriterionField,
  type InspectionRating,
} from "@/src/lib/inspection/rubric";
import { assessedCount, emptyDraft, validateDraft } from "@/src/lib/inspection/validation";
import { InspectionSubmitError, submitInspection, type InspectionErrorKind, type InspectionMode } from "@/src/lib/inspection/service";
import { formatInspectionDate, reportState, scoreSource } from "@/src/lib/inspection/report";
import type { InspectionDraft, InspectionResult } from "@/src/lib/inspection/types";
import { instrumentTitle } from "@/src/lib/format";
import { InspectionOutcome } from "../inspection-report";
import { ScoreBadge, VerificationBadge } from "../verification-badge";
import type { InspectorAccess } from "./inspector-gate";

type Step = "assess" | "review" | "result";
type LoadState = { status: "loading" } | { status: "error"; missing: boolean; message: string } | { status: "ready"; product: ProductDetailWithInspection };
type FieldErrors = Partial<Record<string, string>>;

const STEPS: { id: Step; label: string }[] = [{ id: "assess", label: "Assess" }, { id: "review", label: "Review" }, { id: "result", label: "Result" }];

function fieldTarget(path: string): string {
  if (path.startsWith("ratings.")) return `input[name="${path.slice(8)}"]`;
  if (path === "authenticity") return 'input[name="authenticity"]';
  if (path === "public_notes") return "#inspection-public-notes";
  return "";
}

export function InspectionWorkspace({ mode, productId, access }: { mode: InspectionMode; productId: string; access: InspectorAccess }) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [draft, setDraft] = useState<InspectionDraft>(emptyDraft);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [step, setStep] = useState<Step>("assess");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ kind: InspectionErrorKind; message: string } | null>(null);
  const [result, setResult] = useState<InspectionResult | null>(null);
  // A pending focus target, plus a counter that re-runs the focus effect.
  const focusTarget = useRef<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const submittingRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    fetchProductDetail(productId, controller.signal).then(
      (product) => { if (!controller.signal.aborted) setLoad({ status: "ready", product }); },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const missing = error instanceof ProductLoadError && error.status === 404;
        setLoad({ status: "error", missing, message: error instanceof ProductLoadError ? error.message : "Unable to load this instrument. Check your connection and try again." });
      },
    );
    return () => controller.abort();
  }, [productId, attempt]);

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const selector = focusTarget.current;
    focusTarget.current = null;
    if (selector) {
      const target = document.querySelector<HTMLElement>(`${selector}:checked`) ?? document.querySelector<HTMLElement>(selector);
      target?.focus();
      target?.closest("fieldset, .checkout-field")?.scrollIntoView({ block: "center" });
      return;
    }
    headingRef.current?.focus();
  }, [step, focusTick]);

  if (load.status === "loading") return <p role="status" className="owner-access-note">Loading instrument…</p>;
  if (load.status === "error") return <div role="alert" className="empty-panel">
    <h2>{load.missing ? "Instrument not found" : "Unable to load instrument"}</h2>
    <p>{load.message}</p>
    <div className="mt-6 flex flex-wrap justify-center gap-4">
      {!load.missing ? <button type="button" className="ui-button" onClick={() => { setLoad({ status: "loading" }); setAttempt((value) => value + 1); }}>Retry instrument</button> : null}
      <Link href="/owner/inspections" className="ui-button">All instruments</Link>
    </div>
  </div>;

  const product = load.product;

  function setRating(field: CriterionField, rating: InspectionRating) {
    setDraft((current) => ({ ...current, ratings: { ...current.ratings, [field]: rating } }));
    setErrors((current) => ({ ...current, [`ratings.${field}`]: undefined }));
  }
  function setAuthenticity(value: Authenticity) {
    setDraft((current) => ({ ...current, authenticity: value }));
    setErrors((current) => ({ ...current, authenticity: undefined }));
  }
  function showIssues(issues: { path: string; message: string }[]) {
    setErrors(Object.fromEntries(issues.map((issue) => [issue.path, issue.message])));
    setStep("assess");
    const first = issues.map((issue) => fieldTarget(issue.path)).find(Boolean);
    if (first) requestFocus(first);
  }
  function review() {
    const validation = validateDraft(draft);
    if (!validation.ok) { showIssues(validation.issues); return; }
    setErrors({}); setSubmitError(null); setStep("review");
  }
  function requestFocus(selector: string) {
    focusTarget.current = selector;
    setFocusTick((value) => value + 1);
  }
  function edit(selector: string) {
    setStep("assess");
    requestFocus(selector);
  }
  async function submit() {
    if (submittingRef.current) return;
    const validation = validateDraft(draft);
    if (!validation.ok) { showIssues(validation.issues); return; }
    submittingRef.current = true; setSubmitting(true); setSubmitError(null);
    try {
      const saved = await submitInspection({ mode, productId: product.id, currentStatus: product.verification_status, submission: validation.submission, accessToken: access.token });
      setResult(saved); setStep("result");
    } catch (error) {
      if (error instanceof InspectionSubmitError) {
        setSubmitError({ kind: error.kind, message: error.message });
        if (error.kind === "validation" && error.issues.length) showIssues(error.issues);
      } else {
        setSubmitError({ kind: "server", message: "The inspection was not saved. Try again in a moment." });
      }
    } finally {
      submittingRef.current = false; setSubmitting(false);
    }
  }

  const count = assessedCount(draft);
  const contradicted = draft.authenticity === "contradicted";

  return <div>
    <InstrumentHeader product={product} showRecord={step !== "result"} />
    <ol className="checkout-steps inspection-steps" aria-label="Inspection progress">
      {STEPS.map((item, index) => <li key={item.id} aria-current={item.id === step ? "step" : undefined}><span>{index + 1}. {item.label}</span></li>)}
    </ol>

    {step === "assess" ? <div className="checkout-grid inspection-grid">
      <form noValidate className="min-w-0" aria-labelledby="assess-heading" onSubmit={(event) => { event.preventDefault(); review(); }}>
        <h2 id="assess-heading" ref={headingRef} tabIndex={-1} className="text-2xl">Assess the instrument</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Rate all ten criteria. No rating is selected for you. The ToneVault Score is calculated by the server after you submit.</p>
        {submitError?.kind === "validation" ? <p role="alert" className="inspection-notice" data-tone="refused">{submitError.message}</p> : null}
        {INSPECTION_GROUPS.map((group) => <section key={group.id} className="rubric-group" aria-labelledby={`group-${group.id}`}>
          <h3 id={`group-${group.id}`} className="ui-eyebrow">{group.label}</h3>
          {group.fields.map((field) => <CriterionFieldset key={field} field={field} value={draft.ratings[field]} error={errors[`ratings.${field}`]} onChange={(rating) => setRating(field, rating)} />)}
        </section>)}
        <section className="rubric-group" aria-labelledby="group-authenticity">
          <h3 id="group-authenticity" className="ui-eyebrow">Authenticity</h3>
          <fieldset className="rubric-criterion" aria-describedby={`authenticity-assesses${errors.authenticity ? " authenticity-error" : ""}`}>
            <legend>Authenticity assessment <span className="rubric-weight">Assessed separately from the score</span></legend>
            <p id="authenticity-assesses" className="rubric-assesses">Does the evidence support the stated make, model and year? A high condition score never verifies an instrument on its own.</p>
            <div className="rating-options" data-count="3">
              {AUTHENTICITY_OPTIONS.map((option) => <label key={option.value} className="rating-option">
                <input type="radio" name="authenticity" value={option.value} checked={draft.authenticity === option.value} onChange={() => setAuthenticity(option.value)} />
                <span className="rating-option-label">{option.label}</span>
                <span className="rating-option-text">{option.description}</span>
              </label>)}
            </div>
            {errors.authenticity ? <p id="authenticity-error" className="field-error">{errors.authenticity}</p> : null}
            {contradicted ? <p className="inspection-notice" data-tone="refused" role="note">Verification will be refused. Ratings are still recorded, but no ToneVault Score is published for this instrument.</p> : null}
          </fieldset>
        </section>
        <section className="rubric-group" aria-labelledby="group-notes">
          <h3 id="group-notes" className="ui-eyebrow">Notes</h3>
          <div className="checkout-field">
            <label htmlFor="inspection-public-notes">Public inspection notes (optional)</label>
            <textarea id="inspection-public-notes" className="ui-control inspection-notes" rows={4} maxLength={PUBLIC_NOTES_MAX_LENGTH + 200}
              aria-describedby={`inspection-notes-hint${errors.public_notes ? " inspection-notes-error" : ""}`}
              value={draft.public_notes} onChange={(event) => { setDraft((current) => ({ ...current, public_notes: event.target.value })); setErrors((current) => ({ ...current, public_notes: undefined })); }} />
            <p id="inspection-notes-hint" className="mt-2 text-xs text-muted">Shown on the listing. Do not include buyer or seller personal details. {draft.public_notes.trim().length} / {PUBLIC_NOTES_MAX_LENGTH}</p>
            {errors.public_notes ? <p id="inspection-notes-error" className="field-error">{errors.public_notes}</p> : null}
          </div>
        </section>
        <div className="inspection-form-footer">
          <p className="text-sm text-muted" aria-live="polite">{count} of {CRITERION_FIELDS.length} criteria rated{draft.authenticity ? " · authenticity recorded" : ""}</p>
          <button type="submit" className="ui-button ui-button--primary">Review assessment</button>
        </div>
      </form>
      <aside className="inspection-progress" aria-label="Assessment progress">
        <p className="ui-eyebrow">Rubric {RUBRIC_VERSION}</p>
        <p className="mt-3 text-2xl"><span className="ui-number">{count}</span> of {CRITERION_FIELDS.length}</p>
        <p className="text-xs text-muted">criteria rated</p>
        <ol className="inspection-checklist">
          {CRITERION_FIELDS.map((field) => {
            const rating = draft.ratings[field];
            return <li key={field} data-done={rating !== undefined ? "" : undefined}>
              <a href={`#criterion-${field}`}>{criterionFor(field).label}</a>
              <span>{rating !== undefined ? ratingLabel(rating) : "Not rated"}</span>
            </li>;
          })}
          <li data-done={draft.authenticity ? "" : undefined}><a href="#group-authenticity">Authenticity</a><span>{draft.authenticity ? authenticityLabel(draft.authenticity) : "Not recorded"}</span></li>
        </ol>
        <button type="button" className="ui-button ui-button--primary mt-6 w-full" onClick={review}>Review assessment</button>
      </aside>
    </div> : null}

    {step === "review" ? <section className="inspection-review-step" aria-labelledby="review-heading">
      <h2 id="review-heading" ref={headingRef} tabIndex={-1} className="text-2xl">Review the assessment</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{mode === "fixture"
        ? "Development fixture: the result is calculated in this browser and is not saved."
        : "Check each answer. After you submit, the server calculates the ToneVault Score and verification outcome and saves the inspection."}</p>
      <dl className="inspection-review">
        {CRITERION_FIELDS.map((field) => {
          const criterion = criterionFor(field);
          const rating = draft.ratings[field]!;
          return <div key={field}>
            <dt>{criterion.label}<small>{criterion.weight} points</small></dt>
            <dd><span>{ratingLabel(rating)}</span><span className="text-xs text-muted">{criterion.ratings[rating]}</span></dd>
            <button type="button" className="edit-link" onClick={() => edit(`input[name="${field}"]`)} aria-label={`Edit ${criterion.label}`}>Edit</button>
          </div>;
        })}
        <div>
          <dt>Authenticity</dt>
          <dd><span>{draft.authenticity ? authenticityLabel(draft.authenticity) : "Not recorded"}</span></dd>
          <button type="button" className="edit-link" onClick={() => edit('input[name="authenticity"]')} aria-label="Edit authenticity">Edit</button>
        </div>
        <div>
          <dt>Public notes</dt>
          <dd><span className="whitespace-pre-line">{draft.public_notes.trim() || "None"}</span></dd>
          <button type="button" className="edit-link" onClick={() => edit("#inspection-public-notes")} aria-label="Edit public notes">Edit</button>
        </div>
      </dl>
      {contradicted ? <p className="inspection-notice" data-tone="refused" role="note">Authenticity is contradicted. Verification will be refused and no ToneVault Score will be published.</p> : null}
      {submitError && submitError.kind !== "validation" ? <div role="alert" className="inspection-notice" data-tone="refused">
        <p>{submitError.message}</p>
        {submitError.kind === "unauthenticated" ? <button type="button" className="ui-link mt-2" onClick={() => void access.signOut()}>Sign in again</button> : null}
        {submitError.kind === "network" || submitError.kind === "malformed" ? <Link href={`/products/${product.id}`} className="ui-link mt-2" target="_blank" rel="noreferrer">Check the listing</Link> : null}
      </div> : null}
      <div className="mt-8 flex flex-wrap gap-4">
        <button type="button" className="ui-button" disabled={submitting} onClick={() => { setSubmitError(null); setStep("assess"); }}>Back to assessment</button>
        <button type="button" className="ui-button ui-button--primary" disabled={submitting} aria-busy={submitting} onClick={() => void submit()}>{submitting ? "Submitting inspection…" : "Submit inspection"}</button>
      </div>
    </section> : null}

    {step === "result" && result ? <section aria-labelledby="result-heading">
      <h2 id="result-heading" ref={headingRef} tabIndex={-1} className="text-2xl">{result.sample ? "Fixture result — not saved" : result.published_score === null ? "Inspection recorded — verification refused" : "Inspection recorded"}</h2>
      <div className="inspection-result">
        <InspectionOutcome inspection={result} />
        {result.published_score === null ? <p className="mt-4 text-sm text-muted">Calculated condition score: {result.condition_score} / 100. Recorded on the inspection file only and not published.</p> : null}
        <p className="mt-4 text-sm text-muted">{result.sample
          ? "In a saved inspection, the listing would now show this outcome. This fixture changes nothing."
          : `The listing now shows ${result.verification_status}${result.published_score === null ? " with no ToneVault Score" : ` with a ToneVault Score of ${result.published_score}`}.`}</p>
      </div>
      <div className="mt-8 flex flex-wrap gap-4">
        <Link href={`/products/${product.id}`} className="ui-button ui-button--primary">View listing</Link>
        <Link href="/owner/inspections" className="ui-button">Inspect another instrument</Link>
      </div>
    </section> : null}
  </div>;
}

function InstrumentHeader({ product, showRecord }: { product: ProductDetailWithInspection; showRecord: boolean }) {
  const state = reportState(product);
  const record = state.kind === "inspected"
    ? `Last inspected ${formatInspectionDate(state.inspection.inspected_at)} (rubric ${state.inspection.rubric_version}). A new inspection replaces this result.`
    : state.kind === "refused"
      ? `The last inspection, on ${formatInspectionDate(state.inspection.inspected_at)}, refused verification.`
      : state.kind === "legacy"
        ? "The current score is a legacy listing score. This inspection will replace it."
        : "No ToneVault inspection on file.";
  return <header className="inspection-instrument-header">
    <p className="ui-eyebrow">Instrument under inspection</p>
    <h1 className="mt-3 text-3xl">{instrumentTitle(product)}</h1>
    <p className="mt-2 text-sm text-muted">{product.finish ?? "Finish not recorded"} · {product.status === "sold" ? "Sold" : "Available"} · Vault ID {product.id.slice(0, 8)}…{product.id.slice(-4)}</p>
    {showRecord ? <>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <VerificationBadge status={product.verification_status} />
        <ScoreBadge score={product.tonevault_score} source={scoreSource(product)} />
      </div>
      <p className="mt-3 text-xs text-muted">{record}</p>
    </> : null}
  </header>;
}

function CriterionFieldset({ field, value, error, onChange }: { field: CriterionField; value: InspectionRating | undefined; error?: string; onChange: (rating: InspectionRating) => void }) {
  const criterion = criterionFor(field);
  return <fieldset id={`criterion-${field}`} className="rubric-criterion" data-invalid={error ? "" : undefined} aria-describedby={`${field}-assesses${error ? ` ${field}-error` : ""}`}>
    <legend>{criterion.label} <span className="rubric-weight">{criterion.weight} points</span></legend>
    <p id={`${field}-assesses`} className="rubric-assesses">{criterion.assesses}</p>
    <div className="rating-options">
      {INSPECTION_RATINGS.map((option) => <label key={option.value} className="rating-option">
        <input type="radio" name={field} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
        <span className="rating-option-label">{option.label}</span>
        <span className="rating-option-text">{criterion.ratings[option.value]}</span>
      </label>)}
    </div>
    {error ? <p id={`${field}-error`} className="field-error">{error}</p> : null}
  </fieldset>;
}
