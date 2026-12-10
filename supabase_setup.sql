-- ============================================================
-- COA GAM Forms (Supabase) - FULL SETUP (copy-paste in SQL Editor)
-- ============================================================
-- What this does:
-- 1) Creates form_records table for saved records
-- 2) Adds per-user ownership (user_id -> auth.users)
-- 3) Enables Row Level Security so users can only access their own records
-- 4) Adds updated_at trigger
--
-- AFTER running this SQL:
-- - In Supabase Auth settings, enable Email provider.
-- - (Recommended for easy testing) disable "Confirm email" OR confirm users manually.
-- - Get Project URL + anon/publishable key from Settings > API and put them in js/supabase-config.js
-- ============================================================

create extension if not exists pgcrypto;

create table if not exists public.form_records (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  form_id text not null,
  appendix text not null default '',
  form_title text not null default '',
  record_label text not null default '',
  reference_no text not null default '',
  entity_name text not null default '',
  fund_cluster text not null default '',
  payee_or_party text not null default '',
  record_date date null,
  total_amount numeric(14,2) not null default 0,
  form_data jsonb not null default '{}'::jsonb,
  deleted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_form_records_user_updated on public.form_records(user_id, updated_at desc);
create index if not exists idx_form_records_user_form on public.form_records(user_id, form_id);
create index if not exists idx_form_records_user_deleted on public.form_records(user_id, deleted_at);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_form_records_updated_at on public.form_records;
create trigger trg_form_records_updated_at
before update on public.form_records
for each row execute function public.set_updated_at();

alter table public.form_records enable row level security;

drop policy if exists "form_records_select_own" on public.form_records;
create policy "form_records_select_own" on public.form_records
for select using (auth.uid() = user_id);

drop policy if exists "form_records_insert_own" on public.form_records;
create policy "form_records_insert_own" on public.form_records
for insert with check (auth.uid() = user_id);

drop policy if exists "form_records_update_own" on public.form_records;
create policy "form_records_update_own" on public.form_records
for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "form_records_delete_own" on public.form_records;
create policy "form_records_delete_own" on public.form_records
for delete using (auth.uid() = user_id);

-- Optional: make sure authenticated users can use the table
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.form_records to authenticated;
grant usage, select on sequence public.form_records_id_seq to authenticated;

-- Done. Test by creating an account in the app, then saving a record.
