import { BookingRecord } from '../types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'https://yourstop-studio.onrender.com';

// Public submissions must never simulate success.
const publicRequest = async (path: string, options: RequestInit) => {
  const base = API_BASE_URL.replace(/\/+$/, '');
  // Wake the free backend before sending a non-idempotent POST.
  try {
    const health = await fetch(base + '/api/health', {
      cache: 'no-store', signal: AbortSignal.timeout(90000),
    });
    if (!health.ok) throw new Error('Unavailable');
  } catch {
    throw new Error('Our server is temporarily unavailable. Your form has not been submitted. Please try again or contact us on WhatsApp at +91 7995481098.');
  }
  let response: Response;
  try {
    response = await fetch(base + path, {
      ...options, signal: AbortSignal.timeout(90000),
    });
  } catch {
    throw new Error('We could not confirm your submission. Your details are still in the form. Please contact us on WhatsApp at +91 7995481098 before retrying to avoid duplicate requests.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success !== true) {
    throw new Error(data?.error || 'Submission could not be confirmed. Please contact us on WhatsApp at +91 7995481098.');
  }
  return data;
};

export const submitBookingForm = async (formData: FormData) => {
  const result = await publicRequest('/api/bookings', {method:'POST', body:formData});
  if (!result.data || typeof result.data.booking_id !== 'string' || !result.data.booking_id) {
    throw new Error('Booking confirmation could not be verified. Please contact us on WhatsApp before retrying.');
  }
  return result;
};

export const submitContactForm = async (contactData: any) =>
  publicRequest('/api/contacts', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(contactData),
  });

async function adminRequest(path: string, options: RequestInit = {}) {
  const { supabase } = await import('./supabase');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in required.');
  const response = await fetch(`${API_BASE_URL.replace(/\/+$/, '')}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || 'Booking operation failed.');
  return data;
}

export const fetchAdminBookings = async (): Promise<BookingRecord[]> => {
  const result = await adminRequest('/api/bookings');
  if (!Array.isArray(result.data)) throw new Error('Invalid booking response.');
  return result.data;
};

export const updateBookingStatusOnServer = (booking_id: string, status: string, notes?: string) =>
  adminRequest(`/api/bookings/${encodeURIComponent(booking_id)}`, {
    method: 'PATCH', body: JSON.stringify({ status, notes }),
  });

export const deleteBookingOnServer = (booking_id: string): Promise<{ success: boolean; error?: string }> =>
  adminRequest(`/api/bookings/${encodeURIComponent(booking_id)}`, { method: 'DELETE' });
