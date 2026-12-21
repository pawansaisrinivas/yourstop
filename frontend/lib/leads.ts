import { supabase } from './supabase';

const BASE = (process.env.NEXT_PUBLIC_API_URL || 'https://yourstop-studio.onrender.com').replace(/\/+$/, '');
export const leadStatuses = ['New','Contacted','Follow-up','Convinced','Approved','Rejected',"Didn't work out"] as const;
export type LeadStatus = typeof leadStatuses[number];
export type Staff = { id: string; role: 'admin'|'employee'; name: string };
export type Employee = {
  id:string; full_name:string; email:string; mobile_number:string; active:boolean;
  last_seen_at:string|null; presence_status:'Online'|'Idle'|'Offline'; created_at?:string;
};
export type EmployeeRequest = {
  id:string; user_id:string|null; full_name:string; email:string; mobile_number:string;
  status:'Pending'|'Approved'|'Rejected'; created_at:string; reviewed_at:string|null;
};
export type LeadFields = {
  business_name:string; contact_name:string; phone:string; email:string; locality:string;
  instagram:string; map_link:string; service:string; source:string; budget:string;
  priority:'High'|'Medium'|'Low'; next_followup:string|null;
};
export type Lead = LeadFields & {
  id:string; status:LeadStatus; assigned_to:string|null; archived:boolean;
  created_at:string; updated_at:string; created_by:string|null; updated_by:string|null;
};
export type Activity = {
  id:string; actor_name:string; kind:string; previous_status:string|null; new_status:string|null;
  channel:string|null; message:string|null; created_at:string;
};

async function api<T>(prefix:string,path:string,options:RequestInit={},authRequired=true):Promise<T>{
  let token='';
  if(authRequired){
    const {data:{session}}=await supabase.auth.getSession();
    if(!session) throw new Error('Sign in required.');
    token=session.access_token;
  }
  const headers:Record<string,string>={'Content-Type':'application/json',...((options.headers||{}) as Record<string,string>)};
  if(token) headers.Authorization=`Bearer ${token}`;
  const response=await fetch(`${BASE}${prefix}${path}`,{...options,cache:'no-store',headers});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result?.success) throw new Error(result?.error||'Server unavailable. Please retry.');
  return result.data as T;
}

export const crm=<T>(path:string,options:RequestInit={})=>api<T>('/api/leads',path,options,true);
export const staffApi=<T>(path:string,options:RequestInit={})=>api<T>('/api/staff',path,options,true);
export const registerEmployee=<T>(payload:{full_name:string;email:string;mobile_number:string;password:string})=>
  api<T>('/api/staff','/register',{method:'POST',body:JSON.stringify(payload)},false);

export const blankLead:LeadFields = {
  business_name:'',contact_name:'',phone:'',email:'',locality:'',instagram:'',map_link:'',
  service:'',source:'',budget:'',priority:'Medium',next_followup:null,
};
export function parseCSV(input:string):string[][] {
  const rows:string[][]=[]; let row:string[]=[],value='',quoted=false;
  for(let i=0;i<input.length;i++){
    const c=input[i];
    if(c==='"'){
      if(quoted&&input[i+1]==='"'){value+='"';i++;}else quoted=!quoted;
    }else if(c===','&&!quoted){row.push(value);value='';}
    else if((c==='\r'||c==='\n')&&!quoted){
      if(c==='\r'&&input[i+1]==='\n')i++;
      row.push(value);if(row.some(v=>v.trim()))rows.push(row);row=[];value='';
    }else value+=c;
  }
  if(quoted)throw new Error('CSV contains an unclosed quote.');
  row.push(value);if(row.some(v=>v.trim()))rows.push(row);
  return rows;
}
export function downloadCSV(rows:(string|null|undefined)[][],filename:string) {
  const value=(v:string|null|undefined)=>{const s=v??'';return '"'+(/^[\s]*[=+@-]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';};
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(value).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a'); a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
