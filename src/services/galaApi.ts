import { z } from 'zod';

// Same-origin in production (nginx proxies /api to the Node API). Override for dev if needed.
const API_BASE = import.meta.env.VITE_GALA_API_URL || '/api';
const TOKEN_KEY = 'ibbplus_admin_token';

export const REGISTRATION_TYPES = ['Individual', 'Corporate Table'] as const;
export const PAYMENT_METHODS = ['Mobile Money (Pay Bill)'] as const;
export const AMOUNTS = ['Tsh 150,000', 'Tsh 2,000,000'] as const;

export const galaRegistrationSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(200),
  email: z.string().trim().email('A valid email address is required').max(200),
  phone: z.string().trim().min(7, 'A valid phone number is required').max(40),
  organisation: z.string().trim().min(2, 'Organisation / company is required').max(200),
  jobTitle: z.string().trim().min(2, 'Job title is required').max(200),
  registrationType: z.enum(REGISTRATION_TYPES, { message: 'Please choose a registration type' }),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().or(z.literal('')),
  amount: z.enum(AMOUNTS).optional().or(z.literal('')),
  interests: z.record(z.string(), z.array(z.string())).optional(),
  interestsOther: z.string().trim().max(200).optional().or(z.literal('')),
});
export type GalaRegistrationInput = z.infer<typeof galaRegistrationSchema>;

export interface GalaRegistration {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  organisation: string;
  job_title: string | null;
  registration_type: string;
  payment_method: string | null;
  amount: string | null;
  interests: string | null;
  email_status: string | null;
  email_sent_at: string | null;
  reference: string;
  legacy_reference: string | null;
  paid_at: string | null;
  invite_status: string | null;
  invite_sent_at: string | null;
  rsvp_status: 'attending' | 'declined' | null;
  rsvp_at: string | null;
  complimentary: number;
  guest_source: 'admin' | 'link' | null;
  reminder_count: number;
  reminder_sent_at: string | null;
  reminder_status: string | null;
  table_label: string | null;
  table_sent_label: string | null;
  table_final_at: string | null;
  thanks_sent_at?: string | null;
  thanks_status?: string | null;
  table_sent_at: string | null;
  table_status: string | null;
  replaced_from: string | null;
  replaced_at: string | null;
  category: 'youth' | null;
  youth_status: 'pending' | 'approved' | 'declined' | null;
  youth_decided_at: string | null;
  id_file: string | null;
  nida_file: string | null;
  created_at: string;
}

export interface TableQuestion {
  id: number; question: string; hidden: number; created_at: string;
}

export interface CommunityMember {
  id: number; name: string; email: string; phone: string; organisation: string; role: string; interests: string | null;
  emailed_at: string | null; email_error: string | null; created_at: string; updated_at: string | null;
}

export interface SiteFeedback {
  id: number; name: string; email: string; type: string; message: string; emailed_at: string | null; email_error: string | null; created_at: string;
}

export interface TableJob {
  success: boolean; running: boolean; total: number; sent: number; failed: string[]; stoppedForQuota: boolean; message: string;
}

export interface GuestInput {
  fullName: string;
  email: string;
  phone: string;
  organisation: string;
  jobTitle: string;
  registrationType: 'Individual' | 'Corporate Table';
}

export interface GalaStats {
  tableSize: number;
  tableCapacities: Record<string, number>;
  total: number;
  byRegistrationType: Record<string, number>;
  byPaymentMethod: Record<string, number>;
  byAmount: Record<string, number>;
  expectedRevenueTsh: number;
  last7Days: number;
  paid: number;
  receivedTsh: number;
  attending: number;
  guests: number;
  youth: { places: number; applied: number; pending: number; approved: number; declined: number };
  declined: number;
  byQuestion: Record<string, Record<string, number>>;
}

export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;
  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) };
  if (auth) {
    const token = adminAuth.getToken();
    if (!token) throw new ApiError('Not signed in', 401);
    headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('Could not reach the server. Please check your connection and try again.', 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (auth && res.status === 401) adminAuth.clear();
    throw new ApiError(body.message || `Request failed (${res.status})`, res.status, body.errors);
  }
  return body as T;
}

export const galaApi = {
  submit: (data: GalaRegistrationInput) =>
    request<{ success: true; message: string; data: { id: number; reference: string } }>('/gala/registrations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export const adminAuth = {
  getToken: () => localStorage.getItem(TOKEN_KEY),
  clear: () => localStorage.removeItem(TOKEN_KEY),
  isSignedIn: () => !!localStorage.getItem(TOKEN_KEY),
  login: async (password: string) => {
    const res = await request<{ success: true; token: string }>('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    localStorage.setItem(TOKEN_KEY, res.token);
  },
};

export const adminApi = {
  list: () => request<{ success: true; stats: GalaStats; data: GalaRegistration[] }>('/admin/registrations', {}, true),
  remove: (id: number) => request<{ success: true }>(`/admin/registrations/${id}`, { method: 'DELETE' }, true),
  markPaid: (id: number) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}/paid`, { method: 'POST' }, true),
  markUnpaid: (id: number) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}/unpaid`, { method: 'POST' }, true),
  sendInvitation: (id: number) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}/invitation`, { method: 'POST' }, true),
  sendEmail: (id: number) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}/email`, { method: 'POST' }, true),
  addPaid: (data: GuestInput & { attending: boolean }) =>
    request<{ success: true; message: string; data: GalaRegistration }>('/admin/paid-registrations', { method: 'POST', body: JSON.stringify(data) }, true),
  updateDetails: (id: number, data: Omit<GuestInput, 'registrationType'> & { mode: 'correct' | 'replace'; sendInvitation?: boolean }) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}`, { method: 'PUT', body: JSON.stringify(data) }, true),
  approveYouth: (id: number) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}/youth/approve`, { method: 'POST' }, true),
  declineYouth: (id: number) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}/youth/decline`, { method: 'POST', body: JSON.stringify({ notify: true }) }, true),
  idDocumentUrl: (id: number, doc: 'university' | 'nida' = 'university') => `${API_BASE}/admin/registrations/${id}/id-document?doc=${doc}&token=${encodeURIComponent(adminAuth.getToken() || '')}`,
  setRsvp: (id: number, response: 'attending' | 'declined' | null) =>
    request<{ success: true; data: GalaRegistration }>(`/admin/registrations/${id}/rsvp`, { method: 'POST', body: JSON.stringify({ response }) }, true),
  addGuest: (data: GuestInput & { attending?: boolean }) =>
    request<{ success: true; message: string; data: GalaRegistration }>('/admin/guests', { method: 'POST', body: JSON.stringify(data) }, true),
  sendReminders: () => request<{ success: boolean; message: string; sent: number; skipped: number; failed: string[] }>('/admin/reminders', { method: 'POST' }, true),
  sendReminder: (id: number) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}/reminder`, { method: 'POST' }, true),
  reminderPreviewUrl: () => `${API_BASE}/admin/reminders/preview?token=${encodeURIComponent(adminAuth.getToken() || '')}`,
  setTable: (id: number, table: string) =>
    request<{ success: true; data: GalaRegistration }>(`/admin/registrations/${id}/table`, { method: 'PUT', body: JSON.stringify({ table }) }, true),
  setTableSize: (tableSize: number) => request<{ success: true; tableSize: number }>('/admin/settings/table-size', { method: 'PUT', body: JSON.stringify({ tableSize }) }, true),
  setTableCapacity: (table: string, capacity: number | null) => request<{ success: true; tableCapacities: Record<string, number> }>('/admin/settings/table-capacity', { method: 'PUT', body: JSON.stringify({ table, capacity }) }, true),
  sendTables: () => request<TableJob>('/admin/tables/send', { method: 'POST' }, true),
  tableSendStatus: () => request<TableJob>('/admin/tables/send-status', {}, true),
  sendTableEmail: (id: number) =>
    request<{ success: true; message: string; data: GalaRegistration }>(`/admin/registrations/${id}/table-email`, { method: 'POST' }, true),
  tablePreviewUrl: () => `${API_BASE}/admin/tables/preview?token=${encodeURIComponent(adminAuth.getToken() || '')}`,
  guestLink: () => request<{ success: true; url: string | null }>('/admin/guest-link', {}, true),
  questions: () => request<{ success: true; data: TableQuestion[] }>('/admin/questions', {}, true),
  setQuestionHidden: (id: number, hidden: boolean) =>
    request<{ success: true }>(`/admin/questions/${id}/hidden`, { method: 'POST', body: JSON.stringify({ hidden }) }, true),
  deleteQuestion: (id: number) => request<{ success: true }>(`/admin/questions/${id}`, { method: 'DELETE' }, true),
  feedback: () => request<{ success: true; data: SiteFeedback[] }>('/admin/feedback', {}, true),
  deleteFeedback: (id: number) => request<{ success: true }>(`/admin/feedback/${id}`, { method: 'DELETE' }, true),
  feedbackCsvUrl: () => `${API_BASE}/admin/feedback.csv?token=${encodeURIComponent(adminAuth.getToken() || '')}`,
  community: () => request<{ success: true; data: CommunityMember[] }>('/admin/community', {}, true),
  deleteCommunityMember: (id: number) => request<{ success: true }>(`/admin/community/${id}`, { method: 'DELETE' }, true),
  communityCsvUrl: () => `${API_BASE}/admin/community.csv?token=${encodeURIComponent(adminAuth.getToken() || '')}`,
  sendThanks: () => request<TableJob>('/admin/thanks/send', { method: 'POST' }, true),
  thanksSendStatus: () => request<TableJob>('/admin/thanks/send-status', {}, true),
  thanksPreviewUrl: () => `${API_BASE}/admin/thanks/preview?token=${encodeURIComponent(adminAuth.getToken() || '')}`,
  qrTables: () => request<{ success: true; tables: string[] }>('/admin/qr-tables', {}, true),
  qrSheetUrl: () => `${API_BASE}/admin/qr-sheet?token=${encodeURIComponent(adminAuth.getToken() || '')}`,
  csvUrl: () => `${API_BASE}/admin/registrations.csv?token=${encodeURIComponent(adminAuth.getToken() || '')}`,
};
