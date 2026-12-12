// Feedback from ibbplus.com/feedback: saved on our server and emailed to the Secretariat so they see it straight away.

import { sendEmail, escapeHtml, CONTACT_EMAIL } from './email.js';

export const FEEDBACK_TYPES = { event: 'Event feedback', general: 'General feedback', service: 'Service feedback' };
export const FEEDBACK_TO = process.env.FEEDBACK_EMAIL || CONTACT_EMAIL;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Checks a submission. Returns { values, errors }. */
export function validateFeedback(body = {}) {
  const line = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const values = {
    name: line(body.name, 100),
    email: line(body.email, 200).toLowerCase(),
    type: String(body.type ?? ''),
    message: String(body.message ?? '').replace(/\r\n/g, '\n').trim(),
  };
  const errors = {};
  if (values.name.length < 2) errors.name = 'Please enter your name.';
  if (!EMAIL_RE.test(values.email)) errors.email = 'Please enter a valid email address.';
  if (!FEEDBACK_TYPES[values.type]) errors.type = 'Please choose a feedback type.';
  if (values.message.length < 10) errors.message = 'Please write at least 10 characters.';
  else if (values.message.length > 2000) errors.message = 'Please keep it under 2000 characters.';
  return { values, errors };
}

/** Emails one piece of feedback to the Secretariat. Replying goes straight to the guest. */
export async function sendFeedbackEmail(fb) {
  const type = FEEDBACK_TYPES[fb.type] || fb.type;
  const when = new Date(fb.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'long', timeStyle: 'short' });
  const subject = `New feedback (${type}) from ${fb.name}`;
  const row = (k, v) => `<tr><td style="padding:6px 14px 6px 0;color:#6b5f50;font:13px Arial,sans-serif;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:6px 0;font:14px Arial,sans-serif;color:#17120e">${v}</td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f5efe3;padding:24px">
<div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #d8c9ab">
  <div style="background:#0b0908;color:#f0d9a5;padding:16px 22px;font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase">IBB+ · New feedback from the website</div>
  <div style="padding:22px">
    <table role="presentation" cellpadding="0" cellspacing="0">
      ${row('From', `${escapeHtml(fb.name)} &lt;<a href="mailto:${escapeHtml(fb.email)}" style="color:#8b6838">${escapeHtml(fb.email)}</a>&gt;`)}
      ${row('Type', escapeHtml(type))}
      ${row('Sent', escapeHtml(when))}
    </table>
    <div style="margin-top:16px;padding:14px 16px;border-left:3px solid #c8a66a;background:#faf6ee;font:15px/1.6 Georgia,serif;color:#17120e;white-space:pre-wrap">${escapeHtml(fb.message)}</div>
    <p style="margin:18px 0 0;font:12px/1.6 Arial,sans-serif;color:#6b5f50">Reply to this email to answer ${escapeHtml(fb.name)} directly. All feedback is also in the dashboard at ibbplus.com/admin → Feedback.</p>
  </div>
</div></body></html>`;
  const text = [`New feedback from the IBB+ website`, ``, `From: ${fb.name} <${fb.email}>`, `Type: ${type}`, `Sent: ${when}`, ``, fb.message, ``, `Reply to this email to answer them directly. All feedback is also in the dashboard at ibbplus.com/admin -> Feedback.`].join('\n');
  return sendEmail({ to: FEEDBACK_TO, subject, html, text, replyTo: fb.email, idempotencyKey: `ibb-feedback-${fb.id}` });
}
