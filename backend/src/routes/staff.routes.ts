import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';
import { supabaseAdmin } from '../services/supabase';

export const staffRouter = Router();

async function staffMail(to: string, subject: string, body: string): Promise<void> {
  try {
    const url = process.env.MAIL_API_URL;
    const secret = process.env.MAIL_API_SECRET;
    if (!url || !secret) { console.warn('[Staff mail] Not configured'); return; }
    const endpoint = new URL(url);
    if (endpoint.origin !== 'https://script.google.com' || !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname)) {
      console.warn('[Staff mail] Invalid endpoint'); return;
    }
    const response = await fetch(endpoint.toString(), {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({secret,to,subject,body}),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json() as {success?: boolean};
    if (!response.ok || result.success !== true) {
      console.warn('[Staff mail] Provider rejected request'); return;
    }
    console.info('[Staff mail] Accepted by mail engine');
  } catch {
    console.warn('[Staff mail] Request failed or delivery uncertain');
  }
}


type StaffRequest = Request & { staff?: { id: string; role: 'admin' | 'employee'; name: string } };

const auth = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const uuid = z.string().uuid();
const textField = (max = 500) => z.string().trim().max(max);
const employeeInput = z.object({
  full_name: textField(150).min(1),
  email: z.string().trim().email(),
  mobile_number: textField(40).default(''),
  password: z.string().min(12).max(72),
}).strict();

function fail(res: Response, status: number, error: string) {
  res.status(status).json({ success: false, error });
}
function ok(res: Response, data: unknown, status = 200) {
  res.status(status).json({ success: true, data });
}
const db = () => {
  if (!supabaseAdmin) throw new Error('Staff database not configured');
  return supabaseAdmin;
};
const handler = (fn: (req: StaffRequest, res: Response) => Promise<void>) =>
  (req: StaffRequest, res: Response, _next: NextFunction) => {
    fn(req, res).catch((error) => {
      if (error instanceof z.ZodError) return fail(res, 400, error.errors[0]?.message || 'Invalid data.');
      console.error('[Staff]', error);
      fail(res, 500, 'Staff operation failed.');
    });
  };

// Public employee registration. The account has no CRM role until an admin approves it.
staffRouter.post('/register', handler(async (req, res) => {
  const body = employeeInput.parse(req.body);
  const email = body.email.toLowerCase();

  const employee = await db().from('crm_employees').select('id').ilike('email', email).maybeSingle();
  if (employee.error) return fail(res, 500, 'Unable to check employee account.');
  if (employee.data) return fail(res, 409, 'An employee account already exists for this email.');

  const pending = await db().from('crm_employee_requests').select('id').ilike('email', email).eq('status', 'Pending').maybeSingle();
  if (pending.error) return fail(res, 500, 'Unable to check registration request.');
  if (pending.data) return fail(res, 409, 'A registration request for this email is already pending approval.');

  const created = await db().auth.admin.createUser({
    email,
    password: body.password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    return fail(res, 400, 'Unable to register this email. It may already be in use.');
  }

  const request = await db().from('crm_employee_requests').insert({
    user_id: created.data.user.id,
    full_name: body.full_name,
    email,
    mobile_number: body.mobile_number,
    status: 'Pending',
  }).select('id,full_name,email,mobile_number,status,created_at').single();

  if (request.error) {
    await db().auth.admin.deleteUser(created.data.user.id);
    return fail(res, 500, 'Unable to save the employee registration request.');
  }

  ok(res, request.data, 201);
  void staffMail(email, 'YourStop Studio - Registration received',
    'Hello '+body.full_name+',\n\nYour employee registration has been received and is pending administrator approval. We will notify you when your request is reviewed.\n\nYourStop Studio');
  void staffMail('yourstopstudio@gmail.com', 'YourStop Studio - New employee request',
    'A new employee registration is awaiting review. Please sign in to https://yourstopstudio.netlify.app/admin to review it.');
}));

const requireStaff = async (req: StaffRequest, res: Response, next: NextFunction) => {
  try {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return fail(res, 401, 'Sign in required.');

    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user) return fail(res, 401, 'Session expired. Sign in again.');
    if (!env.ADMIN_USER_ID?.trim()) return fail(res, 503, 'Staff authentication not configured.');

    if (data.user.id === env.ADMIN_USER_ID.trim()) {
      req.staff = { id: data.user.id, role: 'admin', name: 'Administrator' };
      return next();
    }

    const employee = await db().from('crm_employees')
      .select('id,full_name,active')
      .eq('id', data.user.id)
      .maybeSingle();
    if (employee.error) return fail(res, 500, 'Unable to verify employee access.');
    if (!employee.data?.active) return fail(res, 403, 'This employee account is not active.');

    await db().from('crm_employees').update({ last_seen_at: new Date().toISOString() }).eq('id', data.user.id);
    req.staff = { id: employee.data.id, role: 'employee', name: employee.data.full_name };
    next();
  } catch (error) {
    console.error('[Staff auth]', error);
    fail(res, 503, 'Unable to verify staff access.');
  }
};

function adminOnly(req: StaffRequest, res: Response, next: NextFunction) {
  if (req.staff?.role !== 'admin') return fail(res, 403, 'Administrator access required.');
  next();
}

staffRouter.use(requireStaff);

staffRouter.get('/me', (req: StaffRequest, res) => ok(res, req.staff));

staffRouter.post('/presence', handler(async (req, res) => {
  if (req.staff?.role === 'employee') {
    const now = new Date().toISOString();
    const updated = await db().from('crm_employees').update({ last_seen_at: now }).eq('id', req.staff.id);
    if (updated.error) return fail(res, 500, 'Unable to update employee presence.');
    return ok(res, { status: 'Online', last_seen_at: now });
  }
  ok(res, { status: 'Online' });
}));

staffRouter.post('/presence/offline', handler(async (req, res) => {
  if (req.staff?.role === 'employee') {
    const updated = await db().from('crm_employees').update({ last_seen_at: null }).eq('id', req.staff.id);
    if (updated.error) return fail(res, 500, 'Unable to update employee presence.');
  }
  ok(res, { status: 'Offline' });
}));

staffRouter.get('/employee-requests', adminOnly, handler(async (_req, res) => {
  const { data, error } = await db().from('crm_employee_requests')
    .select('id,user_id,full_name,email,mobile_number,status,created_at,reviewed_at')
    .eq('status', 'Pending')
    .order('created_at', { ascending: false });
  if (error) return fail(res, 500, 'Unable to load employee requests.');
  ok(res, data || []);
}));

staffRouter.post('/employee-requests/:id/approve', adminOnly, handler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const actor = req.staff!;
  const request = await db().from('crm_employee_requests').select('*').eq('id', id).eq('status', 'Pending').maybeSingle();
  if (request.error) return fail(res, 500, 'Unable to load employee request.');
  if (!request.data?.user_id) return fail(res, 404, 'Pending employee request not found.');

  const inserted = await db().from('crm_employees').insert({
    id: request.data.user_id,
    email: String(request.data.email).toLowerCase(),
    full_name: request.data.full_name,
    mobile_number: request.data.mobile_number || '',
    active: true,
    last_seen_at: null,
  }).select('id,email,full_name,mobile_number,active,last_seen_at,created_at').single();

  if (inserted.error) return fail(res, inserted.error.code === '23505' ? 409 : 500,
    inserted.error.code === '23505' ? 'Employee account already exists.' : 'Unable to approve employee.');

  const reviewed = await db().from('crm_employee_requests').update({
    status: 'Approved',
    reviewed_by: actor.id,
    reviewed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', id);
  if (reviewed.error) console.error('[Staff] Approved employee but failed to mark request reviewed', reviewed.error);

  ok(res, inserted.data);
  void staffMail(String(inserted.data.email), 'YourStop Studio - Account approved',
    'Hello '+inserted.data.full_name+',\n\nYour employee account is approved. Sign in at https://yourstopstudio.netlify.app/admin using the Employee option.\n\nYourStop Studio');
}));

staffRouter.post('/employee-requests/:id/reject', adminOnly, handler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const actor = req.staff!;
  const request = await db().from('crm_employee_requests').select('id,user_id,email').eq('id', id).eq('status', 'Pending').maybeSingle();
  if (request.error) return fail(res, 500, 'Unable to load employee request.');
  if (!request.data) return fail(res, 404, 'Pending employee request not found.');

  const reviewed = await db().from('crm_employee_requests').update({
    status: 'Rejected',
    reviewed_by: actor.id,
    reviewed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', id);
  if (reviewed.error) return fail(res, 500, 'Unable to reject employee request.');

  if (request.data.user_id) {
    const removed = await db().auth.admin.deleteUser(request.data.user_id);
    if (removed.error) console.error('[Staff] Rejected request auth cleanup failed', removed.error);
  }
  ok(res, { id, status: 'Rejected' });
  void staffMail(String(request.data.email), 'YourStop Studio - Registration update',
    'Your employee registration request was not approved. Please contact yourstopstudio@gmail.com if you have questions.\n\nYourStop Studio');
}));

function presence(lastSeen: string | null, active: boolean) {
  if (!active || !lastSeen) return 'Offline';
  const age = Date.now() - new Date(lastSeen).getTime();
  if (age <= 120000) return 'Online';
  if (age <= 600000) return 'Idle';
  return 'Offline';
}

staffRouter.get('/employees', adminOnly, handler(async (_req, res) => {
  const { data, error } = await db().from('crm_employees')
    .select('id,email,full_name,mobile_number,active,last_seen_at,created_at')
    .order('full_name');
  if (error) return fail(res, 500, 'Unable to load employees.');
  ok(res, (data || []).map((employee: any) => ({
    ...employee,
    presence_status: presence(employee.last_seen_at, employee.active),
  })));
}));

staffRouter.post('/employees', adminOnly, handler(async (req, res) => {
  const body = employeeInput.parse(req.body);
  const email = body.email.toLowerCase();
  const created = await db().auth.admin.createUser({ email, password: body.password, email_confirm: true });
  if (created.error || !created.data.user) return fail(res, 400, 'Unable to create employee account.');

  const inserted = await db().from('crm_employees').insert({
    id: created.data.user.id,
    email,
    full_name: body.full_name,
    mobile_number: body.mobile_number,
    active: true,
  }).select('id,email,full_name,mobile_number,active,last_seen_at,created_at').single();

  if (inserted.error) {
    await db().auth.admin.deleteUser(created.data.user.id);
    return fail(res, 500, 'Unable to save employee account.');
  }
  ok(res, { ...inserted.data, presence_status: 'Offline' }, 201);
  void staffMail(email, 'Welcome to YourStop Studio',
    'Hello '+body.full_name+',\n\nYour employee account has been created. Sign in at https://yourstopstudio.netlify.app/admin using the Employee option.\n\nYourStop Studio');
}));

staffRouter.patch('/employees/:id', adminOnly, handler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = z.object({
    full_name: textField(150).min(1).optional(),
    email: z.string().trim().email().optional(),
    mobile_number: textField(40).optional(),
    active: z.boolean().optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, 'No changes supplied.').parse(req.body);

  const current = await db().from('crm_employees').select('email').eq('id', id).maybeSingle();
  if (current.error || !current.data) return fail(res, 404, 'Employee not found.');

  if (body.email && body.email.toLowerCase() !== String(current.data.email).toLowerCase()) {
    const authUpdate = await db().auth.admin.updateUserById(id, { email: body.email.toLowerCase(), email_confirm: true });
    if (authUpdate.error) return fail(res, 400, 'Unable to update employee email.');
  }

  const update: Record<string, unknown> = { ...body };
  if (body.email) update.email = body.email.toLowerCase();
  const result = await db().from('crm_employees').update(update).eq('id', id)
    .select('id,email,full_name,mobile_number,active,last_seen_at,created_at').maybeSingle();
  if (result.error) return fail(res, 500, 'Unable to update employee.');
  if (!result.data) return fail(res, 404, 'Employee not found.');
  ok(res, { ...result.data, presence_status: presence(result.data.last_seen_at, result.data.active) });
}));

staffRouter.post('/employees/:id/reset-password', adminOnly, handler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { password } = z.object({ password: z.string().min(12).max(72) }).strict().parse(req.body);
  const updated = await db().auth.admin.updateUserById(id, { password });
  if (updated.error) return fail(res, 400, 'Unable to reset employee password.');
  ok(res, { id, password_reset: true });
}));

staffRouter.delete('/employees/:id', adminOnly, handler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const existing = await db().from('crm_employees').select('id,full_name').eq('id', id).maybeSingle();
  if (existing.error || !existing.data) return fail(res, 404, 'Employee not found.');

  const removed = await db().auth.admin.deleteUser(id);
  if (removed.error) return fail(res, 400, 'Unable to delete employee account.');
  ok(res, { id, deleted: true, name: existing.data.full_name });
}));
