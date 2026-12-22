alter table public.crm_ai_prospects add column if not exists phone text not null default '', add column if not exists email text not null default '', add column if not exists website text not null default '', add column if not exists instagram text not null default '', add column if not exists map_link text not null default '', add column if not exists contact_source text not null default '';
create or replace function public.crm_add_ai_prospect(p_id uuid,p_actor uuid) returns uuid language plpgsql set search_path to '' as $$
declare p public.crm_ai_prospects%rowtype; lead_id uuid;
begin
select * into p from public.crm_ai_prospects where id=p_id and status in ('New','Shortlisted') for update;
if not found then raise exception 'Prospect unavailable'; end if;
if exists(select 1 from public.crm_leads where lower(trim(business_name))=lower(trim(p.business_name)) and lower(trim(coalesce(locality,'')))=lower(trim(p.locality))) then raise exception 'Lead already exists'; end if;
insert into public.crm_leads(business_name,locality,service,source,priority,created_by,updated_by,phone,email,instagram,map_link) values(p.business_name,p.locality,p.service,p.source,case when p.score>=75 then 'High' when p.score>=50 then 'Medium' else 'Low' end,p_actor,p_actor,p.phone,p.email,p.instagram,p.map_link) returning id into lead_id;
update public.crm_ai_prospects set status='Added' where id=p_id;
return lead_id;
end; $$;