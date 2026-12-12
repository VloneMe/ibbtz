import { z } from 'zod';

// Feedback from ibbplus.com/feedback. Saved on the ibbplus server and emailed to the Secretariat.
export const feedbackFormSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(100, 'Name must be less than 100 characters'),
  email: z.string().trim().min(1, 'Email is required').email('Please enter a valid email address'),
  type: z.string().min(1, 'Please choose a feedback type'),
  message: z.string().trim().min(10, 'Please write at least 10 characters').max(2000, 'Please keep it under 2000 characters'),
});

export type FeedbackFormData = z.infer<typeof feedbackFormSchema>;

export interface FeedbackApiResponse { success: boolean; message: string }

const API_BASE = import.meta.env.VITE_GALA_API_URL || '/api';

export const feedbackApi = {
  async submitFeedback(data: FeedbackFormData): Promise<FeedbackApiResponse> {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(feedbackFormSchema.parse(data)),
      });
    } catch {
      throw new Error('Could not reach the server. Please check your connection and try again.');
    }
    const body = (await res.json().catch(() => ({}))) as Partial<FeedbackApiResponse>;
    if (res.status === 429) throw new Error('Too many submissions from this connection. Please try again in a few minutes.');
    if (!res.ok || !body.success) throw new Error(body.message || 'Could not send your feedback. Please try again.');
    return body as FeedbackApiResponse;
  },
};
