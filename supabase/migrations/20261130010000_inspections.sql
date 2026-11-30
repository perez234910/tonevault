-- ToneVault inspections (Member 1). Rubric V1.0 weights must match
-- src/lib/inspection/rubric.ts. Member 4 owns HTTP scoring; this RPC is the
-- atomic write and the last check that a published score matches the ratings.

do $$
begin
  create type public.inspection_authenticity as enum (
    'supported',
    'inconclusive',
    'contradicted'
  );
exception
  when duplicate_object then null;
end
$$;

create table if not exists public.inspections (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  inspector_id uuid not null references public.users (id) on delete restrict,
  originality smallint not null check (originality between 0 and 4),
  structural_integrity smallint not null check (structural_integrity between 0 and 4),
  neck_condition smallint not null check (neck_condition between 0 and 4),
  fret_condition smallint not null check (fret_condition between 0 and 4),
  playability smallint not null check (playability between 0 and 4),
  electronics smallint not null check (electronics between 0 and 4),
  hardware smallint not null check (hardware between 0 and 4),
  finish_wear smallint not null check (finish_wear between 0 and 4),
  dents_and_chips smallint not null check (dents_and_chips between 0 and 4),
  cleanliness smallint not null check (cleanliness between 0 and 4),
  authenticity public.inspection_authenticity not null,
  public_notes text check (
    public_notes is null or char_length(public_notes) <= 600
  ),
  condition_score integer not null check (condition_score between 0 and 100),
  published_score integer check (
    published_score is null
    or (published_score >= 1 and published_score <= 100)
  ),
  rubric_version text not null default '1.0',
  inspected_at timestamptz not null default now(),
  constraint inspections_contradicted_unpublished check (
    authenticity <> 'contradicted' or published_score is null
  ),
  constraint inspections_supported_published check (
    authenticity = 'contradicted' or published_score is not null
  )
);

create index if not exists inspections_product_id_inspected_at_idx
  on public.inspections (product_id, inspected_at desc);

alter table public.inspections enable row level security;

drop policy if exists "Admins can read inspections" on public.inspections;
create policy "Admins can read inspections"
  on public.inspections
  for select
  using (public.is_admin());

drop policy if exists "Admins can insert inspections" on public.inspections;
create policy "Admins can insert inspections"
  on public.inspections
  for insert
  with check (public.is_admin() and inspector_id = auth.uid());

revoke all on table public.inspections from public, anon, authenticated;
grant select on table public.inspections to authenticated;
grant select on table public.inspections to service_role;

-- Allow the inspection RPC to update verification fields even if the caller
-- pattern later uses a role where is_admin() is false (service role). Direct
-- seller updates still cannot change those columns.
create or replace function public.protect_product_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if current_setting('tonevault.allow_verification_update', true) = 'true' then
    return new;
  end if;

  new.verification_status := old.verification_status;
  new.tonevault_score := old.tonevault_score;
  return new;
end;
$$;

create or replace function public.inspection_condition_score(
  p_originality smallint,
  p_structural_integrity smallint,
  p_neck_condition smallint,
  p_fret_condition smallint,
  p_playability smallint,
  p_electronics smallint,
  p_hardware smallint,
  p_finish_wear smallint,
  p_dents_and_chips smallint,
  p_cleanliness smallint
)
returns integer
language sql
immutable
as $$
  select round((
    p_originality::numeric * 20 / 4
    + p_structural_integrity::numeric * 15 / 4
    + p_neck_condition::numeric * 10 / 4
    + p_fret_condition::numeric * 10 / 4
    + p_playability::numeric * 10 / 4
    + p_electronics::numeric * 15 / 4
    + p_hardware::numeric * 5 / 4
    + p_finish_wear::numeric * 5 / 4
    + p_dents_and_chips::numeric * 5 / 4
    + p_cleanliness::numeric * 5 / 4
  ), 0)::integer;
$$;

create or replace function public.record_inspection(
  p_product_id uuid,
  p_originality smallint,
  p_structural_integrity smallint,
  p_neck_condition smallint,
  p_fret_condition smallint,
  p_playability smallint,
  p_electronics smallint,
  p_hardware smallint,
  p_finish_wear smallint,
  p_dents_and_chips smallint,
  p_cleanliness smallint,
  p_authenticity public.inspection_authenticity,
  p_public_notes text,
  p_rubric_version text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inspector uuid := auth.uid();
  v_condition integer;
  v_published integer;
  v_status public.verification_status;
  v_notes text;
  v_row public.inspections;
begin
  if v_inspector is null then
    raise exception 'UNAUTHENTICATED';
  end if;

  if not public.is_admin() then
    raise exception 'NOT_ADMIN';
  end if;

  if p_rubric_version is distinct from '1.0' then
    raise exception 'INVALID_RUBRIC_VERSION';
  end if;

  if p_public_notes is not null and char_length(btrim(p_public_notes)) > 600 then
    raise exception 'INVALID_NOTES';
  end if;

  v_notes := nullif(btrim(coalesce(p_public_notes, '')), '');

  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'LISTING_NOT_FOUND';
  end if;

  v_condition := public.inspection_condition_score(
    p_originality,
    p_structural_integrity,
    p_neck_condition,
    p_fret_condition,
    p_playability,
    p_electronics,
    p_hardware,
    p_finish_wear,
    p_dents_and_chips,
    p_cleanliness
  );

  if p_authenticity = 'contradicted' then
    v_published := null;
    v_status := 'Unverified';
  else
    v_published := greatest(v_condition, 1);
    if p_authenticity = 'supported' then
      v_status := 'Fully Verified';
    else
      v_status := 'Unverified';
    end if;
  end if;

  insert into public.inspections (
    product_id,
    inspector_id,
    originality,
    structural_integrity,
    neck_condition,
    fret_condition,
    playability,
    electronics,
    hardware,
    finish_wear,
    dents_and_chips,
    cleanliness,
    authenticity,
    public_notes,
    condition_score,
    published_score,
    rubric_version
  )
  values (
    p_product_id,
    v_inspector,
    p_originality,
    p_structural_integrity,
    p_neck_condition,
    p_fret_condition,
    p_playability,
    p_electronics,
    p_hardware,
    p_finish_wear,
    p_dents_and_chips,
    p_cleanliness,
    p_authenticity,
    v_notes,
    v_condition,
    v_published,
    p_rubric_version
  )
  returning * into v_row;

  perform set_config('tonevault.allow_verification_update', 'true', true);

  update public.products
  set
    verification_status = v_status,
    tonevault_score = v_published
  where id = p_product_id;

  if not found then
    raise exception 'LISTING_NOT_FOUND';
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'product_id', v_row.product_id,
    'inspector_id', v_row.inspector_id,
    'rubric_version', v_row.rubric_version,
    'condition_score', v_row.condition_score,
    'published_score', v_row.published_score,
    'authenticity', v_row.authenticity,
    'verification_status', v_status,
    'public_notes', v_row.public_notes,
    'inspected_at', v_row.inspected_at,
    'ratings', jsonb_build_object(
      'originality', v_row.originality,
      'structural_integrity', v_row.structural_integrity,
      'neck_condition', v_row.neck_condition,
      'fret_condition', v_row.fret_condition,
      'playability', v_row.playability,
      'electronics', v_row.electronics,
      'hardware', v_row.hardware,
      'finish_wear', v_row.finish_wear,
      'dents_and_chips', v_row.dents_and_chips,
      'cleanliness', v_row.cleanliness
    )
  );
end;
$$;

revoke all on function public.inspection_condition_score(
  smallint, smallint, smallint, smallint, smallint,
  smallint, smallint, smallint, smallint, smallint
) from public, anon, authenticated;

revoke all on function public.record_inspection(
  uuid, smallint, smallint, smallint, smallint, smallint,
  smallint, smallint, smallint, smallint, smallint,
  public.inspection_authenticity, text, text
) from public, anon;
grant execute on function public.record_inspection(
  uuid, smallint, smallint, smallint, smallint, smallint,
  smallint, smallint, smallint, smallint, smallint,
  public.inspection_authenticity, text, text
) to authenticated;
