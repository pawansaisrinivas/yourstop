-- Additive CRM schema. Apply once in the existing YourStop Supabase project.
-- All CRM access is via the authenticated Express API (service_role only).
begin;

create table public.crm_employees (
  id uuid primary key references auth.users(id) on delete restrict,
  email text not null unique,
  full_name text not null check (length(trim(full_name)) between 1 and 150),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (length(trim(business_name)) between 1 and 250),
  contact_name text not null default '',
  phone text not null default '',
  email text not null default '',
  locality text not null default '',
  instagram text not null default '',
  map_link text not null default '',
  service text not null default '',
  source text not null default '',
  budget text not null default '',
  priority text not null default 'Medium' check (priority in ('High','Medium','Low')),
  status text not null default 'New' check (status in ('New','Contacted','Follow-up','Convinced','Approved','Rejected','Didn''t work out')),
  assigned_to uuid references public.crm_employees(id) on delete restrict,
  next_followup date,
  archived boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index crm_leads_assigned_idx on public.crm_leads(assigned_to, archived, updated_at desc);
create index crm_leads_status_idx on public.crm_leads(status, archived);
create index crm_leads_followup_idx on public.crm_leads(next_followup) where not archived;
-- Prevent accidental duplicate business entries within one locality.
create unique index crm_leads_business_locality_unique
  on public.crm_leads(lower(trim(business_name)), lower(trim(locality))) where not archived;

create table public.crm_lead_activity (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.crm_leads(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  actor_name text not null,
  kind text not null check (kind in ('Created','Status','Assignment','Response','Updated','Archived','Restored')),
  previous_status text,
  new_status text,
  channel text,
  message text,
  created_at timestamptz not null default now()
);
create index crm_activity_lead_idx on public.crm_lead_activity(lead_id, created_at desc);
create index crm_activity_actor_idx on public.crm_lead_activity(actor_id, created_at desc);

alter table public.crm_employees enable row level security;
alter table public.crm_leads enable row level security;
alter table public.crm_lead_activity enable row level security;
revoke all on public.crm_employees, public.crm_leads, public.crm_lead_activity from public, anon, authenticated;
grant select, insert, update on public.crm_employees, public.crm_leads to service_role;
grant select, insert on public.crm_lead_activity to service_role;

-- Audit lead creation, assignment, status, and other edits in the same transaction.
create function public.crm_audit_lead() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare actor text;
begin
  select full_name into actor from public.crm_employees where id = new.updated_by;
  actor := coalesce(actor,'Administrator');
  if tg_op = 'INSERT' then
    insert into public.crm_lead_activity(lead_id,actor_id,actor_name,kind,new_status)
      values(new.id,new.updated_by,actor,'Created',new.status);
  else
    new.updated_at := clock_timestamp();
    if new.status is distinct from old.status then
      insert into public.crm_lead_activity(lead_id,actor_id,actor_name,kind,previous_status,new_status)
        values(new.id,new.updated_by,actor,'Status',old.status,new.status);
    end if;
    if new.assigned_to is distinct from old.assigned_to then
      insert into public.crm_lead_activity(lead_id,actor_id,actor_name,kind,message)
        values(new.id,new.updated_by,actor,'Assignment',coalesce((select full_name from public.crm_employees where id=new.assigned_to),'Unassigned'));
    end if;
    if new.archived is distinct from old.archived then
      insert into public.crm_lead_activity(lead_id,actor_id,actor_name,kind)
        values(new.id,new.updated_by,actor,case when new.archived then 'Archived' else 'Restored' end);
    end if;
    if new.status is not distinct from old.status and new.assigned_to is not distinct from old.assigned_to and new.archived is not distinct from old.archived then
      insert into public.crm_lead_activity(lead_id,actor_id,actor_name,kind)
        values(new.id,new.updated_by,actor,'Updated');
    end if;
  end if;
  return new;
end; $$;
revoke all on function public.crm_audit_lead() from public, anon, authenticated;
grant execute on function public.crm_audit_lead() to service_role;
-- After-insert ensures the foreign key's lead exists. Before update manages time.
create trigger crm_audit_insert after insert on public.crm_leads for each row execute function public.crm_audit_lead();
create trigger crm_audit_update before update on public.crm_leads for each row execute function public.crm_audit_lead();

-- Atomic response write: recheck assignment and active role under a row lock.
create function public.crm_record_response(p_lead uuid, p_actor uuid, p_admin boolean, p_channel text, p_message text)
returns public.crm_lead_activity
language plpgsql security invoker set search_path = '' as $$
declare l public.crm_leads; a public.crm_lead_activity; actor text;
begin
  select * into l from public.crm_leads where id=p_lead for update;
  if not found or l.archived then raise exception 'Lead unavailable'; end if;
  if not p_admin then
    select full_name into actor from public.crm_employees where id=p_actor and active;
    if actor is null or l.assigned_to is distinct from p_actor then raise exception 'Lead unavailable'; end if;
  else actor := 'Administrator';
  end if;
  if p_channel not in ('Phone','WhatsApp','Instagram','Email','In person','Other') or length(trim(p_message)) not between 1 and 5000 then
    raise exception 'Invalid response';
  end if;
  insert into public.crm_lead_activity(lead_id,actor_id,actor_name,kind,channel,message)
    values(p_lead,p_actor,actor,'Response',p_channel,trim(p_message)) returning * into a;
  return a;
end; $$;
revoke all on function public.crm_record_response(uuid,uuid,boolean,text,text) from public, anon, authenticated;
grant execute on function public.crm_record_response(uuid,uuid,boolean,text,text) to service_role;

-- Existing schema allowed every authenticated user to see private booking data.
-- Express uses service_role for public submissions, so no browser database grant is needed.
revoke all on public.bookings, public.contacts from public, anon, authenticated;
revoke all on public.admin_profiles, public.booking_status_history, public.notification_logs from public, anon, authenticated;
-- Keep booking reference uploads unchanged, but restrict direct private downloads.
create policy crm_no_staff_booking_reference_read on storage.objects as restrictive for select
  to anon, authenticated using (bucket_id <> 'booking-references');

commit;
