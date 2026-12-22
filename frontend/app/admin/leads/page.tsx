'use client';

import { useEffect, useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Plus, Search, RefreshCw, LogOut, Users, Download, Upload, X, Clock, MessageSquare, ArrowLeft, AlertCircle, CheckCircle2, Trash2, KeyRound, UserCheck, UserX, Wifi } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { crm, staffApi, Staff, Employee, EmployeeRequest, Lead, LeadFields, Activity, LeadStatus, leadStatuses, blankLead, parseCSV, downloadCSV } from '@/lib/leads';

const panel='bg-studio-charcoal border border-studio-border rounded-2xl';
const input='w-full bg-studio-black border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-studio-muted focus:outline-none focus:border-studio-orange';
const button='inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 px-3.5 py-2.5 text-xs font-semibold text-studio-white hover:border-studio-orange/50 disabled:opacity-50';
const primary='inline-flex items-center justify-center gap-2 rounded-xl bg-studio-orange px-4 py-2.5 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50';
const colors:Record<LeadStatus,string>={
  New:'bg-blue-500/10 text-blue-400 border-blue-500/30',Contacted:'bg-purple-500/10 text-purple-400 border-purple-500/30',
  'Follow-up':'bg-amber-500/10 text-amber-400 border-amber-500/30',Convinced:'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
  Approved:'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',Rejected:'bg-red-500/10 text-red-400 border-red-500/30',
  "Didn't work out":'bg-zinc-500/10 text-zinc-300 border-zinc-500/30',
};
const fields: {key:Exclude<keyof LeadFields,'priority'|'next_followup'>; label:string; required?:boolean}[]=[
  {key:'business_name',label:'Business name',required:true},{key:'contact_name',label:'Contact person'},
  {key:'phone',label:'Phone / WhatsApp'},{key:'email',label:'Email'},{key:'locality',label:'Locality'},
  {key:'instagram',label:'Instagram handle / URL'},{key:'map_link',label:'Google Maps link'},
  {key:'service',label:'Service / package'},{key:'budget',label:'Expected budget'},{key:'source',label:'Lead source'},
];
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dateText=(date:string)=>new Date(date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
const due=(lead:Lead)=>!lead.archived && !['Approved','Rejected',"Didn't work out"].includes(lead.status) && !!lead.next_followup && lead.next_followup<=today();
const errorText=(e:unknown)=>e instanceof Error ? e.message : 'Something went wrong. Please retry.';
const safeUrl=(url:string)=>{try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)?u.href:null;}catch{return null;}};

export default function LeadsPage(){
  const router=useRouter();
  const [staff,setStaff]=useState<Staff|null>(null);
  const [leads,setLeads]=useState<Lead[]>([]);
  const [employees,setEmployees]=useState<Employee[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('All');
  const [priority,setPriority]=useState('All');
  const [owner,setOwner]=useState('All');
  const [showArchived,setShowArchived]=useState(false);
  const [dueOnly,setDueOnly]=useState(false);
  const [tab,setTab]=useState<'leads'|'employees'|'ai'>('leads');
  const [editing,setEditing]=useState<Lead|null>(null);
  const [form,setForm]=useState<LeadFields>({...blankLead});
  const [open,setOpen]=useState(false);
  const [assigned,setAssigned]=useState('');
  const [editStatus,setEditStatus]=useState<LeadStatus>('New');
  const [history,setHistory]=useState<Activity[]>([]);
  const [historyError,setHistoryError]=useState('');
  const [historyLoading,setHistoryLoading]=useState(false);
  const [channel,setChannel]=useState('Phone');
  const [response,setResponse]=useState('');
  const [employeeForm,setEmployeeForm]=useState({full_name:'',email:'',mobile_number:'',password:''});
  const [employeeRequests,setEmployeeRequests]=useState<EmployeeRequest[]>([]);
  const [employeeEdit,setEmployeeEdit]=useState<Record<string,{full_name:string;email:string;mobile_number:string}>>({});
  const [passwordReset,setPasswordReset]=useState<Record<string,string>>({});
  const [importRows,setImportRows]=useState<LeadFields[]>([]);
  const [importName,setImportName]=useState('');

  const isAdmin=staff?.role==='admin';
  async function load(current?:Staff){
    setLoading(true);setError('');
    try{
      const actor=current || await crm<Staff>('/me');setStaff(actor);
      const result=await crm<Lead[]>('');
      setLeads(result);
      if(actor.role==='admin'){
        const [employeeList,requestList]=await Promise.all([
          staffApi<Employee[]>('/employees'),
          staffApi<EmployeeRequest[]>('/employee-requests'),
        ]);
        setEmployees(employeeList);
        setEmployeeRequests(requestList);
        setEmployeeEdit(Object.fromEntries(employeeList.map(e=>[e.id,{full_name:e.full_name,email:e.email,mobile_number:e.mobile_number||''}])));
      }
    }catch(e){setError(errorText(e));}finally{setLoading(false);}
  }
  useEffect(()=>{
    let active=true;
    supabase.auth.getSession().then(({data})=>{
      if(!active)return;
      if(!data.session){router.replace('/admin');return;}
      void load();
    });
    return()=>{active=false;};
  // Initialization only; refresh is explicit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[router]);
  useEffect(()=>{
    if(staff?.role!=='employee')return;
    let stopped=false;
    const ping=async()=>{try{if(!stopped)await staffApi('/presence',{method:'POST'});}catch{}};
    void ping();
    const timer=window.setInterval(()=>void ping(),60000);
    return()=>{stopped=true;window.clearInterval(timer);};
  },[staff?.id,staff?.role]);

  async function logout(){
    if(staff?.role==='employee'){
      try{await staffApi('/presence/offline',{method:'POST'});}catch{}
    }
    await supabase.auth.signOut();router.replace('/admin');
  }
  const name=(id:string|null)=>id ? employees.find(x=>x.id===id)?.full_name || (id===staff?.id?staff.name:'Assigned employee') : 'Unassigned';
  const visible=leads.filter(l=>l.archived===showArchived&&(status==='All'||l.status===status)&&(priority==='All'||l.priority===priority)&&
    (owner==='All'||(owner==='Unassigned'?!l.assigned_to:l.assigned_to===owner))&&(!dueOnly||due(l))&&
    [l.business_name,l.contact_name,l.phone,l.email,l.locality,l.instagram,l.service,l.source].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  const activeLeads=leads.filter(l=>!l.archived);
  async function readHistory(id:string){
    setHistoryLoading(true);setHistoryError('');
    try{setHistory(await crm<Activity[]>(`/${id}/activity`));}catch(e){setHistoryError(errorText(e));}finally{setHistoryLoading(false);}
  }
  async function openLead(lead?:Lead){
    setError('');setNotice('');setEditing(lead||null);
    setForm(lead?Object.fromEntries(Object.keys(blankLead).map(k=>[k,lead[k as keyof LeadFields]])) as LeadFields:{...blankLead});
    setAssigned(lead?.assigned_to||'');setEditStatus(lead?.status||'New');setHistory([]);setHistoryError('');setResponse('');setOpen(true);
    if(lead)await readHistory(lead.id);
  }
  async function save(e:FormEvent){
    e.preventDefault();if(busy)return;setBusy(true);setError('');
    try{
      const payload={...form,...(isAdmin?{assigned_to:assigned||null}:{}),...(editing?{status:editStatus,updated_at:editing.updated_at}:{})};
      const saved=await crm<Lead>(editing?`/${editing.id}`:'',{method:editing?'PATCH':'POST',body:JSON.stringify(payload)});
      setEditing(saved);setLeads(prev=>[saved,...prev.filter(l=>l.id!==saved.id)]);setEditStatus(saved.status);setAssigned(saved.assigned_to||'');
      setNotice('Lead saved successfully.');await readHistory(saved.id);
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function recordResponse(e:FormEvent){
    e.preventDefault();if(!editing||busy)return;setBusy(true);setError('');
    try{await crm<Activity>(`/${editing.id}/responses`,{method:'POST',body:JSON.stringify({channel,message:response})});
      setResponse('');setNotice('Client response saved.');await readHistory(editing.id);
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  const [prospects,setProspects]=useState<{id:string;business_name:string;locality:string;service:string;evidence:string;pitch:string;score:number;source:string;status:string;phone?:string;email?:string;website?:string;instagram?:string;map_link?:string;contact_source?:string}[]>([]);
  async function loadProspects(){try{setProspects(await crm<typeof prospects>('/ai/prospects'));}catch(e){setError(errorText(e));}}
  async function searchProspects(){setBusy(true);setError('');try{const result=await crm<{count:number}>('/ai/search',{method:'POST'});await loadProspects();setNotice(result.count ? result.count+' new prospects discovered.' : 'Search completed. No new evidence-backed prospects found.');}catch(e){setError(errorText(e));}finally{setBusy(false);}}
  async function reviewProspect(id:string,status:string){setBusy(true);try{await crm('/ai/prospects/'+id+(status==='Added'?'/add':''),{method:status==='Added'?'POST':'PATCH',...(status==='Added'?{}:{body:JSON.stringify({status})})});await loadProspects();if(status==='Added')setLeads(await crm<Lead[]>('/'));}catch(e){setError(errorText(e));}finally{setBusy(false);}}
  async function deleteLead(lead:Lead){
    if(busy||!window.confirm('Delete '+lead.business_name+'? An administrator can restore it.'))return;
    setBusy(true);setError('');
    try{const saved=await crm<Lead>('/'+lead.id,{method:'DELETE'});
      setLeads(prev=>isAdmin?[saved,...prev.filter(l=>l.id!==saved.id)]:prev.filter(l=>l.id!==saved.id));
      setOpen(false);setNotice('Lead deleted.');
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function archive(){
    if(!editing||busy)return;setBusy(true);setError('');
    try{const saved=await crm<Lead>(`/${editing.id}`,{method:'PATCH',body:JSON.stringify({archived:!editing.archived,updated_at:editing.updated_at})});
      setLeads(prev=>[saved,...prev.filter(l=>l.id!==saved.id)]);setOpen(false);setNotice(saved.archived?'Lead archived.':'Lead restored.');
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function addEmployee(e:FormEvent){
    e.preventDefault();setBusy(true);setError('');
    try{
      const employee=await staffApi<Employee>('/employees',{method:'POST',body:JSON.stringify(employeeForm)});
      setEmployees(prev=>[...prev,employee]);
      setEmployeeEdit(prev=>({...prev,[employee.id]:{full_name:employee.full_name,email:employee.email,mobile_number:employee.mobile_number||''}}));
      setEmployeeForm({full_name:'',email:'',mobile_number:'',password:''});
      setNotice('Employee account created and activated.');
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function approveRequest(request:EmployeeRequest){
    setBusy(true);setError('');
    try{
      const employee=await staffApi<Employee>(`/employee-requests/${request.id}/approve`,{method:'POST'});
      setEmployeeRequests(prev=>prev.filter(x=>x.id!==request.id));
      setEmployees(prev=>[...prev,employee]);
      setEmployeeEdit(prev=>({...prev,[employee.id]:{full_name:employee.full_name,email:employee.email,mobile_number:employee.mobile_number||''}}));
      setNotice(`${employee.full_name} approved. Employee login is now enabled.`);
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function rejectRequest(request:EmployeeRequest){
    if(!window.confirm(`Reject registration for ${request.full_name}?`))return;
    setBusy(true);setError('');
    try{
      await staffApi(`/employee-requests/${request.id}/reject`,{method:'POST'});
      setEmployeeRequests(prev=>prev.filter(x=>x.id!==request.id));
      setNotice('Employee registration rejected.');
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function saveEmployee(employee:Employee){
    const edit=employeeEdit[employee.id];if(!edit)return;
    setBusy(true);setError('');
    try{
      const updated=await staffApi<Employee>(`/employees/${employee.id}`,{method:'PATCH',body:JSON.stringify(edit)});
      setEmployees(prev=>prev.map(x=>x.id===updated.id?updated:x));
      setNotice('Employee details updated.');
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function toggleEmployee(employee:Employee){
    setBusy(true);setError('');
    try{
      const updated=await staffApi<Employee>(`/employees/${employee.id}`,{method:'PATCH',body:JSON.stringify({active:!employee.active})});
      setEmployees(prev=>prev.map(x=>x.id===updated.id?updated:x));
      setNotice(updated.active?'Employee access enabled.':'Employee access suspended.');
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function resetEmployeePassword(employee:Employee){
    const password=passwordReset[employee.id]||'';
    if(password.length<12){setError('New password must contain at least 12 characters.');return;}
    setBusy(true);setError('');
    try{
      await staffApi(`/employees/${employee.id}/reset-password`,{method:'POST',body:JSON.stringify({password})});
      setPasswordReset(prev=>({...prev,[employee.id]:''}));
      setNotice(`Password reset for ${employee.full_name}.`);
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function deleteEmployee(employee:Employee){
    if(!window.confirm(`Delete ${employee.full_name}? This permanently removes login access and unassigns their leads.`))return;
    setBusy(true);setError('');
    try{
      await staffApi(`/employees/${employee.id}`,{method:'DELETE'});
      setEmployees(prev=>prev.filter(x=>x.id!==employee.id));
      setNotice(`${employee.full_name} deleted. Login access has been revoked.`);
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  async function selectCSV(file?:File){
    if(!file)return;setError('');setImportRows([]);setImportName('');
    try{
      if(file.size>2_000_000)throw new Error('Select a CSV below 2 MB.');
      const rows=parseCSV(await file.text());const headers=rows.shift()?.map(h=>h.toLowerCase().replace(/[^a-z0-9]/g,''))||[];
      const index=(aliases:string[])=>headers.findIndex(h=>aliases.includes(h));
      const aliases:Record<string,string[]>={business_name:['businessname','businessnames','company','client','name'],contact_name:['contactname','contactperson'],phone:['phone','contact','contactnumber','mobilenumber','whatsapp'],email:['email'],locality:['locality','location','area'],instagram:['instagram','instagramhandle','pagename','instagramurl'],map_link:['maplink','mapslink','googlemaps','googlemapslink'],service:['service','services','package'],source:['source'],budget:['budget']};
      if(index(aliases.business_name)===-1)throw new Error('CSV must include a Business Name column.');
      if(!rows.length||rows.length>500)throw new Error('Choose a CSV with 1–500 leads.');
      const parsed=rows.map((row,i)=>{
        const item={...blankLead};
        for(const f of fields){const col=index(aliases[f.key]||[]);if(col>=0)item[f.key]=(row[col]||'').trim();}
        if(!item.business_name)throw new Error(`Business name missing on row ${i+2}.`);
        return item;
      });
      setImportRows(parsed);setImportName(file.name);
    }catch(e){setError(errorText(e));}
  }
  async function importCSV(){
    if(!importRows.length||busy)return;setBusy(true);setError('');
    try{const result=await crm<{count:number}>('/import',{method:'POST',body:JSON.stringify(importRows)});
      setNotice(`${result.count} leads imported.`);setImportRows([]);setImportName('');await load(staff||undefined);
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  function exportCSV(){
    downloadCSV([['Business Name','Contact Person','Contact Number','Email','Locality','Instagram','Map Link','Service','Source','Budget','Priority','Status','Assigned To','Next Follow-up','Last Updated'],...visible.map(l=>[l.business_name,l.contact_name,l.phone,l.email,l.locality,l.instagram,l.map_link,l.service,l.source,l.budget,l.priority,l.status,name(l.assigned_to),l.next_followup,l.updated_at])],'yourstop_leads.csv');
  }
  const editable=!!isAdmin||(!editing?.archived&&editing?.status!=='Approved');
  if(!staff)return <div className="min-h-screen bg-studio-black flex items-center justify-center p-6 text-studio-white"><div className={panel+' max-w-md p-6 space-y-4'}><h1 className="font-display text-xl font-bold">Client Leads</h1><p className="text-sm text-studio-muted">{loading?'Verifying your access…':error||'Sign in to continue.'}</p><div className="flex gap-3"><Link className={button} href="/admin">Sign in</Link>{!loading&&<button className={primary} onClick={()=>void load()}>Retry</button>}</div></div></div>;
  return <div className="min-h-screen bg-studio-black text-studio-white">
    <header className="bg-studio-charcoal border-b border-studio-border px-4 sm:px-6 py-4 flex flex-wrap gap-3 items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-3"><div className="relative w-9 h-9 rounded-xl overflow-hidden bg-studio-black border border-studio-orange/40"><Image src="/logo.png" alt="YourStop Studio" fill sizes="36px" className="object-contain"/></div><div><h1 className="font-display font-bold text-white text-base">YourStop Studio <span className="text-studio-orange font-normal">{isAdmin?'Admin Dashboard':'Employee Portal'}</span></h1><p className="text-[10px] text-studio-muted font-mono flex items-center gap-1.5">{staff.name}{!isAdmin&&<><span>·</span><Wifi className="w-3 h-3 text-emerald-400"/><span className="text-emerald-400">Online</span></>}<span>· Protected Management System</span></p></div></div>
      <div className="flex flex-wrap gap-2">{isAdmin&&<Link href="/admin/dashboard" className={button}><ArrowLeft className="w-4 h-4"/>Bookings</Link>}<button onClick={()=>void load(staff)} className={button} disabled={loading} aria-label="Refresh"><RefreshCw className={`w-4 h-4 ${loading?'animate-spin':''}`}/></button><button onClick={logout} className={button}><LogOut className="w-4 h-4"/>Logout</button></div>
    </header>
    <main className="max-w-[1500px] mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap gap-4 justify-between items-start"><div><h2 className="font-display text-2xl sm:text-3xl font-bold">Client Leads</h2><p className="text-sm text-studio-muted mt-1">{isAdmin?'Manage outreach, assignments and approvals.':'Manage your assigned prospects and log client responses.'}</p></div><div className="flex gap-2 flex-wrap"><button className={primary} onClick={()=>void openLead()}><Plus className="w-4 h-4"/>Add lead</button>{isAdmin&&<button className={button} onClick={exportCSV}><Download className="w-4 h-4"/>Export CSV</button>}</div></div>
      {isAdmin&&<div className="flex gap-2 border-b border-white/10"><button onClick={()=>setTab('leads')} className={`px-4 py-3 text-sm font-semibold border-b-2 ${tab==='leads'?'border-studio-orange text-studio-orange':'border-transparent text-studio-muted'}`}>Leads</button><button onClick={()=>setTab('employees')} className={`px-4 py-3 text-sm font-semibold border-b-2 flex items-center gap-2 ${tab==='employees'?'border-studio-orange text-studio-orange':'border-transparent text-studio-muted'}`}><Users className="w-4 h-4"/>Employees</button><button className={button} onClick={()=>{setTab('ai');void loadProspects();}}>AI Lead Finder</button></div>}
      {!open&&error&&<div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm flex gap-2"><AlertCircle className="w-4 h-4 shrink-0"/>{error}</div>}
      {!open&&notice&&<div role="status" className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm flex gap-2"><CheckCircle2 className="w-4 h-4"/>{notice}<button onClick={()=>setNotice('')} className="ml-auto" aria-label="Dismiss"><X className="w-4 h-4"/></button></div>}
      {tab==='ai'?<section className={panel+' p-5 space-y-4'}><h2 className="text-xl font-bold">AI Lead Finder</h2><p className="text-studio-muted text-sm">Public business opportunities around Vijayawada and Tadepalli. Scores are estimates; verify sources before outreach. Search whenever needed; provider quotas apply.</p><button className={primary} disabled={busy} onClick={()=>void searchProspects()}>{busy?'Working…':'Search Now'}</button>{prospects.length===0&&<p>No prospects saved yet.</p>}{prospects.map(p=><article key={p.id} className="border border-white/10 rounded-lg p-4 space-y-2"><h3 className="font-bold">{p.business_name} · {p.locality}</h3><p className="text-studio-orange">{p.score}/100 · {p.status} · {p.service}</p><p>{p.evidence}</p><p className="text-sm">{p.pitch}</p><div className="grid sm:grid-cols-2 gap-2 text-sm border-t border-white/10 pt-3"><p>Phone: {p.phone||"Not found"}</p><p>Email: {p.email||"Not found"}</p>{[["Website",p.website],["Instagram",p.instagram],["Google Maps search",p.map_link],["Contact source",p.contact_source]].map(([label,url])=><p key={label}>{label}: {safeUrl(url||"")?<a className="text-studio-orange underline" href={safeUrl(url||"")!} target="_blank" rel="noreferrer">Open</a>:"Not found"}</p>)}</div>{safeUrl(p.source)&&<a className="text-studio-orange underline" href={safeUrl(p.source)!} target="_blank" rel="noreferrer">View evidence</a>}<div className="flex flex-wrap gap-2">{p.status!=='Added'&&p.status!=='Rejected'&&['Shortlisted','Rejected','Added'].map(s=><button key={s} className={button} disabled={busy} onClick={()=>void reviewProspect(p.id,s)}>{s==='Added'?'Add to CRM':s==='Rejected'?'Reject':'Shortlist'}</button>)}</div></article>)}</section>:tab==='leads'?<>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[['Total leads',activeLeads.length,'All'],['Contacted',activeLeads.filter(l=>l.status==='Contacted').length,'Contacted'],['Follow-ups due',activeLeads.filter(due).length,'Due'],['Approved',activeLeads.filter(l=>l.status==='Approved').length,'Approved']].map(([label,count,filter])=><button key={label} className={panel+' p-4 sm:p-5 text-left hover:border-studio-orange/40'} onClick={()=>{setStatus(filter==='Due'?'All':String(filter));setDueOnly(filter==='Due');setShowArchived(false);}}><div className="text-xs text-studio-muted">{label}</div><div className="font-display text-3xl font-bold text-white mt-2">{loading?'—':count}</div></button>)}
        </div>
        {isAdmin&&<div className={panel+' p-4 flex flex-wrap gap-3 items-center justify-between'}><div><h3 className="font-semibold text-sm">Import prospect list</h3><p className="text-xs text-studio-muted">Save Excel as CSV and upload up to 500 leads. Duplicate business/locality pairs are rejected.</p></div><label className={button+' cursor-pointer'}><Upload className="w-4 h-4"/>Choose CSV<input className="sr-only" type="file" accept=".csv,text/csv" onChange={e=>{void selectCSV(e.target.files?.[0]);e.target.value='';}}/></label>{importRows.length>0&&<div className="w-full flex flex-wrap gap-3 items-center border-t border-white/10 pt-3"><span className="text-xs text-studio-muted">{importName} · {importRows.length} leads ready</span><button className={primary} disabled={busy} onClick={importCSV}>Import leads</button><button className={button} onClick={()=>{setImportRows([]);setImportName('');}}>Cancel</button></div>}</div>}
        <section className={panel+' overflow-hidden'}>
          <div className="p-4 border-b border-white/10 flex flex-wrap gap-2 items-center"><div className="relative flex-1 min-w-[200px]"><Search className="absolute left-3 top-3 w-4 h-4 text-studio-muted"/><input className={input+' pl-9'} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search business, phone, locality…" aria-label="Search leads"/></div><select className={input+' sm:w-auto'} value={status} onChange={e=>{setStatus(e.target.value);setDueOnly(false);}} aria-label="Status filter"><option value="All">All statuses</option>{leadStatuses.map(s=><option key={s}>{s}</option>)}</select><select className={input+' sm:w-auto'} value={priority} onChange={e=>setPriority(e.target.value)} aria-label="Priority filter"><option value="All">All priorities</option>{['High','Medium','Low'].map(p=><option key={p}>{p}</option>)}</select>{isAdmin&&<select className={input+' sm:w-auto'} value={owner} onChange={e=>setOwner(e.target.value)} aria-label="Employee filter"><option value="All">All employees</option><option>Unassigned</option>{employees.map(e=><option key={e.id} value={e.id}>{e.full_name}</option>)}</select>}<label className="flex items-center gap-2 text-xs text-studio-muted"><input type="checkbox" checked={dueOnly} onChange={e=>setDueOnly(e.target.checked)} className="accent-studio-orange"/>Due only</label>{isAdmin&&<label className="flex items-center gap-2 text-xs text-studio-muted"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)} className="accent-studio-orange"/>Archived</label>}</div>
          <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-studio-black/50 text-xs text-studio-muted"><tr>{['Business / Locality','Contact','Priority','Status','Assigned to','Follow-up','Action'].map(h=><th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y divide-white/5">{visible.map(l=><tr key={l.id} className="hover:bg-white/[0.025]"><td className="px-4 py-4"><div className="font-semibold text-white">{l.business_name}</div><div className="text-xs text-studio-muted mt-1">{l.locality||'—'}</div></td><td className="px-4 py-4"><div>{l.contact_name||'—'}</div><div className="text-xs text-studio-muted">{l.phone||'—'}</div></td><td className="px-4 py-4"><span className={l.priority==='High'?'text-studio-orange font-semibold':'text-studio-muted'}>{l.priority}</span></td><td className="px-4 py-4"><span className={`inline-block border px-2.5 py-1 rounded-lg text-xs whitespace-nowrap ${colors[l.status]}`}>{l.status}</span></td><td className="px-4 py-4 text-xs">{name(l.assigned_to)}</td><td className={`px-4 py-4 text-xs ${due(l)?'text-amber-400':'text-studio-muted'}`}>{l.next_followup||'—'}{due(l)&&<div>Due</div>}</td><td className="px-4 py-4"><button className={button} onClick={()=>void openLead(l)}>View / edit</button>{!l.archived&&(isAdmin||l.status!=='Approved')&&<button className={button+' text-red-400 ml-2'} disabled={busy} onClick={()=>void deleteLead(l)}>Delete</button>}</td></tr>)}</tbody></table></div>
          {!visible.length&&<div className="text-center p-12"><p className="font-semibold">{loading?'Loading leads…':error?'Leads unavailable':'No matching leads'}</p><p className="text-sm text-studio-muted mt-2">{loading?'':'Add a prospect, import a CSV, or adjust your filters.'}</p></div>}
          <div className="px-4 py-3 border-t border-white/10 text-xs text-studio-muted">{visible.length} of {leads.length} accessible leads</div>
        </section>
      </>:<div className="space-y-5">
        {employeeRequests.length>0&&<section className={panel+' p-5 space-y-4'}>
          <div className="flex items-center justify-between gap-3"><div><h3 className="font-display text-lg font-bold">Pending approvals</h3><p className="text-xs text-studio-muted mt-1">{employeeRequests.length} employee registration request{employeeRequests.length===1?'':'s'} waiting for your approval.</p></div><span className="rounded-full bg-studio-orange/15 text-studio-orange px-3 py-1 text-xs font-bold">{employeeRequests.length}</span></div>
          <div className="grid md:grid-cols-2 gap-3">{employeeRequests.map(request=><div key={request.id} className="border border-white/10 rounded-xl p-4 space-y-3"><div><p className="font-semibold">{request.full_name}</p><p className="text-xs text-studio-muted">{request.email}</p><p className="text-xs text-studio-muted">{request.mobile_number||'No mobile number'}</p><p className="text-[11px] text-studio-muted mt-2">Requested {dateText(request.created_at)}</p></div><div className="flex gap-2"><button className={primary} disabled={busy} onClick={()=>void approveRequest(request)}><UserCheck className="w-4 h-4"/>Approve</button><button className={button} disabled={busy} onClick={()=>void rejectRequest(request)}><UserX className="w-4 h-4"/>Reject</button></div></div>)}</div>
        </section>}

        <div className="grid lg:grid-cols-[360px_1fr] gap-5 items-start">
          <form className={panel+' p-5 space-y-4'} onSubmit={addEmployee}>
            <div><h3 className="font-display text-lg font-bold">Create employee manually</h3><p className="text-xs text-studio-muted mt-1">Admin-created accounts are active immediately.</p></div>
            <label className="block text-xs text-studio-muted">Full name<input className={input+' mt-1'} required value={employeeForm.full_name} onChange={e=>setEmployeeForm(p=>({...p,full_name:e.target.value}))}/></label>
            <label className="block text-xs text-studio-muted">Email<input className={input+' mt-1'} required type="email" value={employeeForm.email} onChange={e=>setEmployeeForm(p=>({...p,email:e.target.value}))}/></label>
            <label className="block text-xs text-studio-muted">Mobile number<input className={input+' mt-1'} required value={employeeForm.mobile_number} onChange={e=>setEmployeeForm(p=>({...p,mobile_number:e.target.value}))}/></label>
            <label className="block text-xs text-studio-muted">Initial password<input className={input+' mt-1'} required type="password" autoComplete="new-password" minLength={12} maxLength={72} value={employeeForm.password} onChange={e=>setEmployeeForm(p=>({...p,password:e.target.value}))}/></label>
            <button className={primary+' w-full'} disabled={busy} type="submit">Create employee</button>
          </form>

          <section className={panel+' p-5 space-y-4'}>
            <div><h3 className="font-display text-lg font-bold">Employees</h3><p className="text-xs text-studio-muted mt-1">Edit employee details, suspend access, reset passwords or permanently delete accounts.</p></div>
            {employees.map(employee=>{const edit=employeeEdit[employee.id]||{full_name:employee.full_name,email:employee.email,mobile_number:employee.mobile_number||''};return <div key={employee.id} className="border border-white/10 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap justify-between gap-3 items-start">
                <div><div className="flex items-center gap-2"><p className="font-semibold">{employee.full_name}</p><span className={`text-xs font-semibold ${employee.presence_status==='Online'?'text-emerald-400':employee.presence_status==='Idle'?'text-amber-400':'text-studio-muted'}`}>● {employee.presence_status}</span>{!employee.active&&<span className="text-xs text-red-400">Suspended</span>}</div><p className="text-xs text-studio-muted">{employee.email}</p><p className="text-xs mt-2">Assigned: {activeLeads.filter(l=>l.assigned_to===employee.id).length} · Approved: {activeLeads.filter(l=>l.assigned_to===employee.id&&l.status==='Approved').length}</p></div>
                <div className="flex gap-2 flex-wrap"><button className={button} disabled={busy} onClick={()=>void toggleEmployee(employee)}>{employee.active?'Suspend':'Reactivate'}</button><button className={button+' text-red-400'} disabled={busy} onClick={()=>void deleteEmployee(employee)}><Trash2 className="w-4 h-4"/>Delete</button></div>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <label className="text-xs text-studio-muted">Full name<input className={input+' mt-1'} value={edit.full_name} onChange={e=>setEmployeeEdit(p=>({...p,[employee.id]:{...edit,full_name:e.target.value}}))}/></label>
                <label className="text-xs text-studio-muted">Email<input className={input+' mt-1'} type="email" value={edit.email} onChange={e=>setEmployeeEdit(p=>({...p,[employee.id]:{...edit,email:e.target.value}}))}/></label>
                <label className="text-xs text-studio-muted">Mobile number<input className={input+' mt-1'} value={edit.mobile_number} onChange={e=>setEmployeeEdit(p=>({...p,[employee.id]:{...edit,mobile_number:e.target.value}}))}/></label>
              </div>
              <div className="flex flex-wrap gap-2 items-end">
                <button className={primary} disabled={busy} onClick={()=>void saveEmployee(employee)}>Save details</button>
                <label className="text-xs text-studio-muted flex-1 min-w-[220px]">Set a new password<div className="flex gap-2 mt-1"><input className={input} type="password" minLength={12} maxLength={72} placeholder="Minimum 12 characters" value={passwordReset[employee.id]||''} onChange={e=>setPasswordReset(p=>({...p,[employee.id]:e.target.value}))}/><button className={button} disabled={busy} type="button" onClick={()=>void resetEmployeePassword(employee)}><KeyRound className="w-4 h-4"/>Reset</button></div></label>
              </div>
              <p className="text-[11px] text-studio-muted">Passwords are securely held by Supabase Auth and cannot be viewed in plaintext. You can replace them using Reset.</p>
            </div>})}
            {!employees.length&&<p className="text-sm text-studio-muted">No approved employee accounts yet.</p>}
          </section>
        </div>
      </div>}
    </main>
    {open&&<div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center p-3 sm:p-6 overflow-y-auto"><section role="dialog" aria-modal="true" aria-label={editing?'Lead details':'New lead'} className={panel+' w-full max-w-5xl my-auto shadow-2xl'}>
      <div className="p-5 border-b border-white/10 flex items-center justify-between gap-3"><div><h3 className="font-display text-xl font-bold">{editing?editing.business_name:'Add client lead'}</h3><p className="text-xs text-studio-muted mt-1">{editing?`Last updated ${dateText(editing.updated_at)}`:'Enter prospect details and assign for outreach.'}</p></div><button disabled={busy} onClick={()=>{setOpen(false);setError('');}} className={button} aria-label="Close"><X className="w-4 h-4"/></button></div>
      <div className="p-5 space-y-4">{error&&<p role="alert" className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-xl text-sm">{error}</p>}{notice&&<p role="status" className="text-emerald-400 text-sm">{notice}</p>}
      <form onSubmit={save} className="grid md:grid-cols-2 gap-4">
        {fields.map(f=><label key={f.key} className="text-xs text-studio-muted">{f.label}{f.required?' *':''}<input className={input+' mt-1'} value={form[f.key]} required={f.required} disabled={!editable||busy} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}/>{f.key==='map_link'&&safeUrl(form.map_link)&&<a href={safeUrl(form.map_link)!} target="_blank" rel="noreferrer" className="text-studio-orange block mt-1">Open map</a>}</label>)}
        <label className="text-xs text-studio-muted">Priority<select className={input+' mt-1'} value={form.priority} disabled={!editable||busy} onChange={e=>setForm(p=>({...p,priority:e.target.value as LeadFields['priority']}))}>{['High','Medium','Low'].map(p=><option key={p}>{p}</option>)}</select></label>
        <label className="text-xs text-studio-muted">Next follow-up<input type="date" className={input+' mt-1'} value={form.next_followup||''} disabled={!editable||busy} onChange={e=>setForm(p=>({...p,next_followup:e.target.value||null}))}/></label>
        {editing&&<label className="text-xs text-studio-muted">Status<select className={input+' mt-1'} value={editStatus} disabled={!editable||busy} onChange={e=>setEditStatus(e.target.value as LeadStatus)}>{leadStatuses.filter(s=>isAdmin||s!=='Approved'||editing.status==='Approved').map(s=><option key={s}>{s}</option>)}</select></label>}
        {isAdmin&&<label className="text-xs text-studio-muted">Assign employee<select className={input+' mt-1'} value={assigned} disabled={busy} onChange={e=>setAssigned(e.target.value)}><option value="">Unassigned</option>{employees.filter(e=>e.active||e.id===assigned).map(e=><option key={e.id} value={e.id}>{e.full_name}{e.active?'':' (disabled)'}</option>)}</select></label>}
        <div className="md:col-span-2 flex flex-wrap gap-3 justify-end">{editing&&!editing.archived&&(isAdmin||editing.status!=='Approved')&&<button type="button" className={button+' text-red-400'} disabled={busy} onClick={()=>void deleteLead(editing)}>Delete lead</button>}{isAdmin&&editing&&<button type="button" className={button} disabled={busy} onClick={archive}>{editing.archived?'Restore lead':'Archive lead'}</button>}<button type="submit" className={primary} disabled={!editable||busy}>{busy?'Saving…':editing?'Save changes':'Create lead'}</button></div>
      </form>
      {editing&&<section className="border-t border-white/10 pt-5 space-y-4"><h4 className="font-display font-semibold flex gap-2 items-center"><MessageSquare className="w-4 h-4 text-studio-orange"/>Client responses &amp; activity</h4>{!editing.archived&&<form onSubmit={recordResponse} className="space-y-3"><label className="block text-xs text-studio-muted">Contact channel<select className={input+' mt-1'} value={channel} onChange={e=>setChannel(e.target.value)}>{['Phone','WhatsApp','Instagram','Email','In person','Other'].map(c=><option key={c}>{c}</option>)}</select></label><label className="block text-xs text-studio-muted">Client response<textarea className={input+' mt-1 min-h-[100px]'} required maxLength={5000} value={response} onChange={e=>setResponse(e.target.value)} placeholder="What did the client say? Include next steps or objections."/></label><button className={primary} disabled={busy} type="submit">Save response</button></form>}
        {historyError&&<p className="text-red-400 text-sm">{historyError} <button className="underline" onClick={()=>void readHistory(editing.id)}>Retry</button></p>}
        <div className="space-y-3 max-h-[420px] overflow-y-auto">{historyLoading?<p className="text-xs text-studio-muted">Loading activity…</p>:history.length?history.map(a=><div key={a.id} className="p-3 bg-studio-black rounded-xl border border-white/10"><div className="flex flex-wrap gap-2 justify-between items-center"><p className="text-xs font-semibold text-white">{a.kind}{a.channel?' · '+a.channel:''} · {a.actor_name}</p><p className="text-[11px] text-studio-muted flex items-center gap-1"><Clock className="w-3 h-3"/>{dateText(a.created_at)}</p></div>{a.new_status&&<p className="text-xs text-studio-orange mt-2">{a.previous_status?a.previous_status+' → ':''}{a.new_status}</p>}{a.message&&<p className="text-sm text-studio-white whitespace-pre-wrap break-words mt-2">{a.message}</p>}</div>):<p className="text-xs text-studio-muted">No activity recorded.</p>}</div>
      </section>}
      </div>
    </section></div>}
  </div>;
}
