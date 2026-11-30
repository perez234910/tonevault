import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const migrationsDirectory = fileURLToPath(
  new URL("../supabase/migrations/", import.meta.url),
);

function loadInspectionMigration() {
  const filenames = readdirSync(migrationsDirectory).filter((filename) =>
    filename.endsWith("_inspections.sql"),
  );
  assert.equal(filenames.length, 1, "expected exactly one inspections migration");
  return readFileSync(`${migrationsDirectory}/${filenames[0]}`, "utf8");
}

test("persists the agreed inspection record fields", () => {
  const sql = loadInspectionMigration();

  for (const column of [
    "id",
    "product_id",
    "inspector_id",
    "originality",
    "structural_integrity",
    "neck_condition",
    "fret_condition",
    "playability",
    "electronics",
    "hardware",
    "finish_wear",
    "dents_and_chips",
    "cleanliness",
    "authenticity",
    "public_notes",
    "condition_score",
    "published_score",
    "rubric_version",
    "inspected_at",
  ]) {
    assert.match(sql, new RegExp(`\\b${column}\\b`));
  }

  assert.match(sql, /check \(originality between 0 and 4\)/);
  assert.match(sql, /inspection_authenticity as enum/);
  assert.match(sql, /'supported'/);
  assert.match(sql, /'inconclusive'/);
  assert.match(sql, /'contradicted'/);
});

test("saves the inspection and product verification fields in one function", () => {
  const sql = loadInspectionMigration();
  assert.match(sql, /create or replace function public\.record_inspection/);
  assert.match(sql, /insert into public\.inspections/);
  assert.match(sql, /update public\.products/);
  assert.match(sql, /tonevault\.allow_verification_update/);
  assert.match(sql, /security definer/);
});

test("only signed-in admins may publish inspections", () => {
  const sql = loadInspectionMigration();
  assert.match(sql, /raise exception 'UNAUTHENTICATED'/);
  assert.match(sql, /raise exception 'NOT_ADMIN'/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on table public\.inspections from public, anon, authenticated/);
  assert.match(sql, /grant select on table public\.inspections to authenticated/);
  assert.match(sql, /grant select on table public\.inspections to service_role/);
  assert.doesNotMatch(sql, /grant insert on table public\.inspections/);
  assert.match(sql, /grant execute on function public\.record_inspection[\s\S]+to authenticated/);
  assert.doesNotMatch(
    sql,
    /grant execute on function public\.record_inspection[\s\S]+to anon/,
  );
});

test("SQL weights match Rubric V1.0", () => {
  const sql = loadInspectionMigration();
  assert.match(sql, /p_originality::numeric \* 20 \/ 4/);
  assert.match(sql, /p_structural_integrity::numeric \* 15 \/ 4/);
  assert.match(sql, /p_electronics::numeric \* 15 \/ 4/);
  assert.match(sql, /p_cleanliness::numeric \* 5 \/ 4/);
  assert.match(sql, /greatest\(v_condition, 1\)/);
});
