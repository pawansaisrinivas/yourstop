import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';
import { supabaseAdmin } from '../services/supabase';

export const leadsRouter = Router();
const auth = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
type StaffRequest = Request & { staff?: { id: string; role: 'admin' | 'employee'; name: string } };
const statuses = ['New','Contacted','Follow-up','Convinced','Approved','Rejected',"Didn't work out"] as const;
const uuid = z.string().uuid();
const field = (max = 500) => z.string().trim().max(max);
const leadFields = z.object({
  business_name: field(250).min(1), contact_name: field(150).default(''),
  phone: field(80).default(''), email: field(254).default(''), locality: field(250).default(''),
  instagram: field().default(''), map_link: field(1000).default(''), service: field().default(''),
  source: field().default(''), budget: field(100).default(''), priority: z.enum(['High','Medium','Low']).default('Medium'),
  next_followup: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
});
const createSchema = leadFields.extend({ assigned_to: uuid.nullable().optional() }).strict();
const updateSchema = leadFields.partial().extend({
  assigned_to: uuid.nullable().optional(), status: z.enum(statuses).optional(),
  archived: z.boolean().optional(), updated_at: z.string().datetime({offset:true}),
}).strict();
function fail(res: Response, status: number, error: string) { res.status(status).json({ success: false, error }); }
function ok(res: Response, data: unknown, status = 200) { res.status(status).json({ success: true, data }); }
function dbError(res: Response, error: { code?: string; message: string }) {
  console.error('[CRM DB]', error.code, error.message);
  return fail(res, error.code === '23505' ? 409 : 500,
    error.code === '23505' ? 'A lead with this business and locality already exists.' : 'CRM database operation failed. Please try again or contact the administrator.');
}
const db = () => { if (!supabaseAdmin) throw new Error('CRM database not configured'); return supabaseAdmin; };
const requireStaff = async (req: StaffRequest, res: Response, next: NextFunction) => {
  try {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return fail(res,401,'Sign in required.');
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user) return fail(res,401,'Session expired. Sign in again.');
    if (!env.ADMIN_USER_ID?.trim()) return fail(res,503,'Staff authentication not configured.');
    if (data.user.id === env.ADMIN_USER_ID.trim()) {
      req.staff = {id:data.user.id,role:'admin',name:'Administrator'}; return next();
    }
    const {data: employee,error: lookupError} = await db().from('crm_employees').select('id,full_name,active').eq('id',data.user.id).maybeSingle();
    if (lookupError) return dbError(res,lookupError);
    if (!employee?.active) return fail(res,403,'This account is not an active employee.');
    req.staff = {id:employee.id,role:'employee',name:employee.full_name}; next();
  } catch (e) { console.error('[CRM auth]',e); fail(res,503,'Unable to verify staff access.'); }
};
function adminOnly(req: StaffRequest,res:Response,next:NextFunction) {
  if (req.staff?.role !== 'admin') return fail(res,403,'Administrator access required.');
  next();
}
const route = (fn:(req:StaffRequest,res:Response)=>Promise<void>) => (req:StaffRequest,res:Response,next:NextFunction) => {
  fn(req,res).catch(e => {
    if (e instanceof z.ZodError) return fail(res,400,e.errors[0]?.message || 'Invalid data.');
    console.error('[CRM]',e); return fail(res,500,'CRM operation failed.');
  });
};

 // CRM alerts use an approved template, not free-form messages outside the service window.
 // Keep client response details inside the authenticated portal.
async function notifyEmployeeUpdate(staff: NonNullable<StaffRequest['staff']>, action: string) {
  if (staff.role !== 'employee') return;
  const template = process.env.META_WHATSAPP_CRM_TEMPLATE;
  const version = process.env.META_WHATSAPP_GRAPH_VERSION;
  if (!template || !version || !/^v\d+\.\d+$/.test(version) || !env.META_WHATSAPP_ACCESS_TOKEN || !env.META_WHATSAPP_PHONE_NUMBER_ID) {
    console.warn('[CRM WhatsApp] Not configured; alert not sent');
    return;
  }
  try {
    const response = await fetch(`https://graph.facebook.com/${version}/${env.META_WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.META_WHATSAPP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        messaging_product: 'whatsapp', to: '917995481098', type: 'template',
        template: { name: template, language: { code: 'en_US' }, components: [
          { type: 'body', parameters: [
            { type: 'text', text: staff.name.replace(/\s+/g, ' ').slice(0,150) || 'Employee' },
            { type: 'text', text: action }
          ] }
        ] }
      })
    });
    if (!response.ok) { console.error('[CRM WhatsApp] API rejected alert', response.status); return; }
    const result = await response.json() as { messages?: { id?: string }[] };
    console.info('[CRM WhatsApp] Accepted by Meta', result.messages?.[0]?.id || 'No message ID');
  } catch (error) { console.error('[CRM WhatsApp] Request failed', error instanceof Error ? error.name : 'Unknown error'); }
}

leadsRouter.use(requireStaff);
leadsRouter.get('/me',(req:StaffRequest,res)=>ok(res,req.staff));
leadsRouter.get('/employees',adminOnly,route(async (_req,res)=>{
  const {data,error}=await db().from('crm_employees').select('id,email,full_name,active,created_at').order('full_name');
  if(error) return dbError(res,error); ok(res,data);
}));
leadsRouter.post('/employees',adminOnly,route(async (req,res)=>{
  const body=z.object({email:z.string().trim().email(),full_name:field(150).min(1),password:z.string().min(12).max(72)}).strict().parse(req.body);
  const {data,error}=await db().auth.admin.createUser({email:body.email,password:body.password,email_confirm:true});
  if(error || !data.user) return fail(res,400,'Account could not be created. Check whether this email already exists.');
  const result=await db().from('crm_employees').insert({id:data.user.id,email:body.email.toLowerCase(),full_name:body.full_name}).select().single();
  if(result.error) {
    // Account has no privileges if employee registration failed. Remove the orphan if possible.
    await db().auth.admin.deleteUser(data.user.id);
    return dbError(res,result.error);
  }
  ok(res,result.data,201);
}));
leadsRouter.patch('/employees/:id',adminOnly,route(async(req,res)=>{
  const id=uuid.parse(req.params.id);
  const {active}=z.object({active:z.boolean()}).strict().parse(req.body);
  const {data,error}=await db().from('crm_employees').update({active}).eq('id',id).select().maybeSingle();
  if(error) return dbError(res,error); if(!data) return fail(res,404,'Employee not found.'); ok(res,data);
}));
leadsRouter.get('/',route(async(req,res)=>{
  const staff=req.staff!;
  // Explicit paging prevents Supabase's default 1,000-row cap from silently hiding records.
  const all: unknown[]=[];
  for(let start=0;;start+=500){
    let q=db().from('crm_leads').select('*').order('updated_at',{ascending:false}).order('id').range(start,start+499);
    if(staff.role==='employee') q=q.eq('assigned_to',staff.id).eq('archived',false);
    const {data,error}=await q;
    if(error) return dbError(res,error);
    all.push(...(data||[])); if(!data || data.length<500) break;
  }
  ok(res,all);
}));
async function assignmentValid(id:string|null|undefined) {
  if(!id) return true;
  const {data,error}=await db().from('crm_employees').select('id').eq('id',id).eq('active',true).maybeSingle();
  if(error) throw error; return !!data;
}
leadsRouter.post('/',route(async(req,res)=>{
  const staff=req.staff!; const body=createSchema.parse(req.body);
  const assigned_to=staff.role==='employee' ? staff.id : body.assigned_to||null;
  if(!await assignmentValid(assigned_to)) return fail(res,400,'Select an active employee.');
  const {data,error}=await db().from('crm_leads').insert({...body,assigned_to,created_by:staff.id,updated_by:staff.id}).select().single();
  if(error) return dbError(res,error); ok(res,data,201);
  void notifyEmployeeUpdate(staff, 'New lead created');
}));
leadsRouter.post('/import',adminOnly,route(async(req,res)=>{
  const rows=z.array(createSchema).min(1).max(500).parse(req.body);
  const staff=req.staff!;
  for(const id of new Set(rows.map(row=>row.assigned_to))) if(!await assignmentValid(id)) return fail(res,400,'Select active employees only.');
  const {data,error}=await db().from('crm_leads').insert(rows.map(row=>({...row,assigned_to:row.assigned_to||null,created_by:staff.id,updated_by:staff.id}))).select('id');
  if(error) return dbError(res,error); ok(res,{count:data?.length||0},201);
}));
leadsRouter.patch('/:id',route(async(req,res)=>{
  const id=uuid.parse(req.params.id),staff=req.staff!;
  const {updated_at,...changes}=updateSchema.parse(req.body);
  if(!Object.keys(changes).length) return fail(res,400,'No changes supplied.');
  if(staff.role==='employee' && ('assigned_to' in changes || 'archived' in changes || changes.status==='Approved'))
    return fail(res,403,'Only an administrator can assign, archive or approve leads.');
  if(!await assignmentValid(changes.assigned_to)) return fail(res,400,'Select an active employee.');
  let q=db().from('crm_leads').update({...changes,updated_by:staff.id}).eq('id',id).eq('updated_at',updated_at);
  if(staff.role==='employee') q=q.eq('assigned_to',staff.id).eq('archived',false).neq('status','Approved');
  const {data,error}=await q.select().maybeSingle();
  if(error) return dbError(res,error); if(!data) return fail(res,409,'Lead changed or is no longer available. Refresh and try again.');
  ok(res,data);
  void notifyEmployeeUpdate(staff, changes.status ? 'Lead status: ' + changes.status : 'Lead details updated');
}));
leadsRouter.get('/:id/activity',route(async(req,res)=>{
  const id=uuid.parse(req.params.id),staff=req.staff!;
  let q=db().from('crm_leads').select('id').eq('id',id);
  if(staff.role==='employee') q=q.eq('assigned_to',staff.id).eq('archived',false);
  const lead=await q.maybeSingle(); if(lead.error) return dbError(res,lead.error);
  if(!lead.data) return fail(res,404,'Lead not available.');
  const {data,error}=await db().from('crm_lead_activity').select('*').eq('lead_id',id).order('created_at',{ascending:false}).limit(500);
  if(error) return dbError(res,error); ok(res,data);
}));
leadsRouter.post('/:id/responses',route(async(req,res)=>{
  const id=uuid.parse(req.params.id),staff=req.staff!;
  const body=z.object({channel:z.enum(['Phone','WhatsApp','Instagram','Email','In person','Other']),message:field(5000).min(1)}).strict().parse(req.body);
  const {data,error}=await db().rpc('crm_record_response',{p_lead:id,p_actor:staff.id,p_admin:staff.role==='admin',p_channel:body.channel,p_message:body.message});
  if(error) {
    if(error.message==='Lead unavailable') return fail(res,404,'Lead not available.');
    return dbError(res,error);
  }
  ok(res,data,201);
  void notifyEmployeeUpdate(staff, 'Client response recorded');
}));
