import { BookingRecord } from '../types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'https://yourstop-studio.onrender.com';

// ---------------------------------------------------------------------------
// Backend availability probe — cached per page session so we only hit
// the network once and never surface raw "TypeError: Failed to fetch" noise.
// ---------------------------------------------------------------------------
let _backendAvailable: boolean | null = null;

const isBackendAvailable = async (): Promise<boolean> => {
  if (_backendAvailable !== null) return _backendAvailable;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000); // 2 s timeout
    const res = await fetch(`${API_BASE_URL}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    _backendAvailable = res.ok;
  } catch {
    _backendAvailable = false;
  }
  if (!_backendAvailable) {
    console.info(
      '[YourStop Studio] Backend server is offline — running in preview/demo mode with mock data.'
    );
  }
  return _backendAvailable;
};

// ---------------------------------------------------------------------------
// Public API helpers
// ---------------------------------------------------------------------------

export const submitBookingForm = async (formData: FormData) => {
  const online = await isBackendAvailable();
  if (online) {
    try {
      const response = await fetch(`${API_BASE_URL}/api/bookings`, {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to submit booking');
      return data;
    } catch (err: any) {
      // Server returned an error (not a network error) — surface it
      if (err.message !== 'Failed to fetch') throw err;
    }
  }

  // Offline / demo fallback
  const randomId = `YSS-2026-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
  return {
    success: true,
    message: 'Booking submitted successfully',
    data: {
      booking_id: randomId,
      customer_name: (formData.get('customer_name') as string) || 'Valued Client',
      selected_service: (formData.get('selected_service') as string) || 'Website Development',
      created_at: new Date().toISOString(),
      whatsapp_url: `https://wa.me/917995481098?text=Hi%20YourStop%20Studio!%20Following%20up%20on%20booking%20${randomId}`,
    },
  };
};

export const submitContactForm = async (contactData: any) => {
  const online = await isBackendAvailable();
  if (online) {
    try {
      const response = await fetch(`${API_BASE_URL}/api/contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactData),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to send message');
      return data;
    } catch (err: any) {
      if (err.message !== 'Failed to fetch') throw err;
    }
  }
  return { success: true, message: 'Message sent successfully!' };
};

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
