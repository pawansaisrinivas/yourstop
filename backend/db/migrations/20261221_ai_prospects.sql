begin;
create table public.crm_ai_prospects (
 id uuid primary key default gen_random_uuid(), identity text unique not null,
 business_name text not null, locality text not null, service text not null,
 evidence text not null, pitch text not null, score integer not null check(score between 0 and 100),
 source text not null, status text not null default 'New' check(status in ('New','Shortlisted','Rejected','Added')),
 created_at timestamptz not null default now()
);
create table public.crm_ai_search_lock (id integer primary key check(id=1), attempted_at timestamptz not null);
alter table public.crm_ai_prospects enable row level security;
alter table public.crm_ai_search_lock enable row level security;
revoke all on public.crm_ai_prospects,public.crm_ai_search_lock from public,anon,authenticated;
grant select,insert,update on public.crm_ai_prospects,public.crm_ai_search_lock to service_role;
create function public.crm_claim_ai_search() returns boolean language plpgsql security invoker set search_path='' as $$
begin
 insert into public.crm_ai_search_lock values(1,now()) on conflict(id) do update set attempted_at=excluded.attempted_at where crm_ai_search_lock.attempted_at <= now()-interval '24 hours';
 return found;
end; $$;
create function public.crm_add_ai_prospect(p_id uuid,p_actor uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare p public.crm_ai_prospects%rowtype; lead_id uuid;
begin
 select * into p from public.crm_ai_prospects where id=p_id and status in ('New','Shortlisted') for update;
 if not found then raise exception 'Prospect unavailable'; end if;
 if exists(select 1 from public.crm_leads where lower(trim(business_name))=lower(trim(p.business_name)) and lower(trim(coalesce(locality,'')))=lower(trim(p.locality))) then raise exception 'Lead already exists'; end if;
 insert into public.crm_leads(business_name,locality,service,source,priority,created_by,updated_by)
 values(p.business_name,p.locality,p.service,p.source,case when p.score>=75 then 'High' when p.score>=50 then 'Medium' else 'Low' end,p_actor,p_actor) returning id into lead_id;
 update public.crm_ai_prospects set status='Added' where id=p_id;
 return lead_id;
end; $$;
revoke all on function public.crm_claim_ai_search(),public.crm_add_ai_prospect(uuid,uuid) from public,anon,authenticated;
grant execute on function public.crm_claim_ai_search(),public.crm_add_ai_prospect(uuid,uuid) to service_role;
commit;
