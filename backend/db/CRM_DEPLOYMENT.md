# YourStop Studio — client leads rollout

The shared `/admin` login uses existing Supabase Auth. Administrator identity remains the existing backend `ADMIN_USER_ID`; employees are explicitly registered in `crm_employees` by the administrator. No new environment variables are needed.

## Deploy safely

1. Confirm the active Supabase project matches the backend `SUPABASE_URL`. Inspect existing `public.bookings`, `contacts`, `admin_profiles`, `booking_status_history`, `notification_logs` and storage policies; confirm the service-role backend is in use. Do not apply to a different project.
2. Apply `backend/db/migrations/20261221_leads_crm.sql` once, in a transaction. This creates three CRM tables, audit triggers, and a service-role-only response RPC. Existing records are not deleted or modified. It removes direct anon/authenticated access to private booking tables and reference downloads; the existing public submission routes and service-role operations remain available. The migration expects the original schema's tables to exist.
3. Verify tables have RLS enabled and no anon/authenticated grants, run Supabase security advisors, and confirm bookings can still be read/written through the authorized backend. Deploy the updated Render backend **before** deploying the updated Netlify frontend (the old frontend does not send auth to booking reads).
4. Sign in at `/admin` as Administrator, open Client Leads, and create an employee using a unique email and strong password. Share their password securely. Employees use the Employee option on the same page; they can create leads assigned to themselves, update assigned leads, and record responses. Only admin can assign, approve, archive, manage employees and import/export.
5. Test with separate admin/employee sessions: add a lead, assign it, update status, record a response, set follow-up, reload, verify the audit log as admin, approve it. Verify the employee cannot access other leads, approve, change assignment, export or call private booking APIs. Disable the test employee and verify subsequent API requests are denied. No real lead data is seeded.

For importing old spreadsheets, export the desired sheet as CSV. Supported headers include Business Name, Contact Person, Contact Number, Locality, Map Link, Instagram, Service, Source and Budget. Review the CSV before importing. Up to 500 leads per import; duplicate business/locality pairs are rejected as a batch.

## Checks performed during development

- Backend TypeScript compilation and frontend TypeScript + Next.js production build using temporary placeholder public Supabase configuration (no live login).
- Local PostgreSQL-compatible migration test of audit history, response checks, disabled employees, duplicate prevention, denied direct table/RPC access and booking reference read isolation.
- Local Express HTTP test: unauthenticated CRM and private booking routes return 401.

Live database migration, authenticated end-to-end checks and deployment require access to the existing Supabase database.
