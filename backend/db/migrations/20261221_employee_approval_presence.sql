-- Employee self-registration, admin approval/CRUD and presence tracking.
-- Passwords stay only in Supabase Auth and are never persisted in application tables.
begin;

alter table public.crm_employees
  add column if not exists mobile_number text not null default '',
  add column if not exists last_seen_at timestamptz;

-- Allow an Auth account to be truly deleted while preserving CRM history.
alter table public.crm_leads alter column created_by drop not null;
alter table public.crm_leads alter column updated_by drop not null;
alter table public.crm_lead_activity alter column actor_id drop not null;

alter table public.crm_employees drop constraint if exists crm_employees_id_fkey;
alter table public.crm_employees
  add constraint crm_employees_id_fkey foreign key (id) references auth.users(id) on delete cascade;

alter table public.crm_leads drop constraint if exists crm_leads_assigned_to_fkey;
alter table public.crm_leads
  add constraint crm_leads_assigned_to_fkey foreign key (assigned_to) references public.crm_employees(id) on delete set null;

alter table public.crm_leads drop constraint if exists crm_leads_created_by_fkey;
alter table public.crm_leads
  add constraint crm_leads_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

alter table public.crm_leads drop constraint if exists crm_leads_updated_by_fkey;
alter table public.crm_leads
  add constraint crm_leads_updated_by_fkey foreign key (updated_by) references auth.users(id) on delete set null;

alter table public.crm_lead_activity drop constraint if exists crm_lead_activity_actor_id_fkey;
alter table public.crm_lead_activity
  add constraint crm_lead_activity_actor_id_fkey foreign key (actor_id) references auth.users(id) on delete set null;

create table if not exists public.crm_employee_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 1 and 150),
  email text not null,
  mobile_number text not null default '',
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists crm_employee_requests_pending_email_unique
  on public.crm_employee_requests(lower(trim(email))) where status='Pending';
create index if not exists crm_employee_requests_status_idx
  on public.crm_employee_requests(status, created_at desc);

alter table public.crm_employee_requests enable row level security;
revoke all on public.crm_employee_requests from public, anon, authenticated;
grant select, insert, update, delete on public.crm_employee_requests to service_role;

-- Existing browser roles do not need direct access to booking/customer data.
do $$
begin
  if to_regclass('public.bookings') is not null then
    execute 'revoke all on public.bookings from public, anon, authenticated';
  end if;
  if to_regclass('public.contacts') is not null then
    execute 'revoke all on public.contacts from public, anon, authenticated';
  end if;
  if to_regclass('public.admin_profiles') is not null then
    execute 'revoke all on public.admin_profiles from public, anon, authenticated';
  end if;
  if to_regclass('public.booking_status_history') is not null then
    execute 'revoke all on public.booking_status_history from public, anon, authenticated';
  end if;
  if to_regclass('public.notification_logs') is not null then
    execute 'revoke all on public.notification_logs from public, anon, authenticated';
  end if;
end $$;

commit;
