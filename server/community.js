// IBB+ Community sign-ups (ibbplus.com/community) and the post-event thank-you email that links to it.

import { sendEmail, escapeHtml, displayName, CONTACT_EMAIL, CONTACT_PHONE } from './email.js';
import { EVENT } from './invitation.js';

const SITE_URL = (process.env.SITE_URL || 'https://ibbplus.com').replace(/\/$/, '');
const COMMUNITY_TO = process.env.COMMUNITY_EMAIL || CONTACT_EMAIL;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Personal links in the thank-you email: the token fills in the guest's details on the page. */
export const communityUrl = (token) => `${SITE_URL}/community${token ? `?t=${encodeURIComponent(token)}` : ''}`;
export const feedbackUrl = (token) => `${SITE_URL}/feedback${token ? `?t=${encodeURIComponent(token)}` : ''}`;

/** Checks a community sign-up. Returns { values, errors }. */
export function validateCommunity(body = {}) {
  const line = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const values = {
    name: line(body.name, 100),
    email: line(body.email, 200).toLowerCase(),
    phone: line(body.phone, 40),
    organisation: line(body.organisation, 150),
    role: line(body.role, 120),
    interests: String(body.interests ?? '').replace(/\r\n/g, '\n').trim().slice(0, 1500),
  };
  const errors = {};
  if (values.name.length < 2) errors.name = 'Please enter your full name.';
  if (!EMAIL_RE.test(values.email)) errors.email = 'Please enter a valid email address.';
  if (values.phone.replace(/\D/g, '').length < 9) errors.phone = 'Please enter a phone number we can reach you on.';
  if (values.organisation.length < 2) errors.organisation = 'Please enter your organisation.';
  if (values.role.length < 2) errors.role = 'Please enter your role or title.';
  return { values, errors };
}

/** Tells the Secretariat about a new community member. Replying goes straight to the member. */
export async function sendCommunityEmail(m, { updated = false } = {}) {
  const when = new Date(m.updated_at || m.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'long', timeStyle: 'short' });
  const subject = `${updated ? 'Updated' : 'New'} IBB+ Community sign-up: ${m.name}, ${m.organisation}`;
  const row = (k, v) => `<tr><td style="padding:6px 14px 6px 0;color:#6b5f50;font:13px Arial,sans-serif;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:6px 0;font:14px Arial,sans-serif;color:#17120e">${v}</td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f5efe3;padding:24px">
<div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #d8c9ab">
  <div style="background:#0b0908;color:#f0d9a5;padding:16px 22px;font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase">IBB+ Community · ${updated ? 'Updated sign-up' : 'New sign-up'}</div>
  <div style="padding:22px">
    <table role="presentation" cellpadding="0" cellspacing="0">
      ${row('Name', escapeHtml(m.name))}
      ${row('Email', `<a href="mailto:${escapeHtml(m.email)}" style="color:#8b6838">${escapeHtml(m.email)}</a>`)}
      ${row('Phone', escapeHtml(m.phone))}
      ${row('Organisation', escapeHtml(m.organisation))}
      ${row('Role', escapeHtml(m.role))}
      ${row('Signed up', escapeHtml(when))}
    </table>
    ${m.interests ? `<p style="margin:16px 0 6px;font:bold 12px Arial,sans-serif;color:#6b5f50;text-transform:uppercase;letter-spacing:1px">What they would like from IBB+</p>
    <div style="padding:14px 16px;border-left:3px solid #c8a66a;background:#faf6ee;font:15px/1.6 Georgia,serif;color:#17120e;white-space:pre-wrap">${escapeHtml(m.interests)}</div>` : ''}
    <p style="margin:18px 0 0;font:12px/1.6 Arial,sans-serif;color:#6b5f50">Reply to this email to write to ${escapeHtml(m.name)} directly. Every sign-up is also in the dashboard at ibbplus.com/admin → Community.</p>
  </div>
</div></body></html>`;
  const text = [`IBB+ Community: ${updated ? 'updated' : 'new'} sign-up`, '', `Name: ${m.name}`, `Email: ${m.email}`, `Phone: ${m.phone}`, `Organisation: ${m.organisation}`, `Role: ${m.role}`, `Signed up: ${when}`,
    ...(m.interests ? ['', 'What they would like from IBB+:', m.interests] : []), '', 'Reply to this email to write to them directly. Every sign-up is also in the dashboard at ibbplus.com/admin -> Community.'].join('\n');
  return sendEmail({ to: COMMUNITY_TO, subject, html, text, replyTo: m.email, idempotencyKey: `ibb-community-${m.id}-${Date.now()}` });
}

const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'professor', 'amb', 'ambassador', 'hon', 'honourable', 'rev', 'reverend', 'eng', 'engineer',
  'mzee', 'sheikh', 'bishop', 'pastor', 'fr', 'father', 'sr', 'sister', 'adv', 'advocate', 'cpa', 'capt', 'col', 'gen', 'lt', 'maj', 'judge', 'justice', 'sir', 'dame', 'balozi', 'mhe', 'mheshimiwa']);
const isTitle = (word) => { const parts = word.toLowerCase().split('.').filter(Boolean); return parts.length > 0 && parts.every((x) => TITLES.has(x)); };
/** "Amb. Ami Mpungwe" -> "Amb. Mpungwe"; "Rev.Dr. Dietrich Oswald" -> "Rev.Dr. Oswald"; "Angelica Pesha" -> "Angelica". */
export function greetingName(fullName) {
  const words = displayName(fullName).split(/\s+/).filter(Boolean).map((w) => (w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w));
  let i = 0;
  while (i < words.length && isTitle(words[i])) i++;
  if (i === 0) return words[0] || 'Guest';
  if (i === words.length) return words.join(' ');
  return `${words.slice(0, i).join(' ')} ${words[words.length - 1]}`;
}

/** The founder's thank-you email to everyone who was expected at the event (wording from the Secretariat, 12 Dec 2026). */
export function buildThankYouEmail(reg) {
  // Corporate table bookings are registered under the company name.
  const firstName = /corporate/i.test(reg.registration_type || '') ? `${(reg.organisation || reg.full_name || 'Partner').trim()} team` : greetingName(reg.full_name);
  const join = communityUrl(reg.invite_token);
  const share = feedbackUrl(reg.invite_token);
  const subject = `Thank you for joining us at the ${EVENT.name}`;
  const gold = '#c8a66a', goldDeep = '#8b6838', cream = '#f5efe3', ink = '#17120e', muted = '#5c5144', line = '#c7b18d';
  const p = (html, extra = '') => `<p style="margin:0 0 16px;font:14px/1.75 Arial,sans-serif;color:${muted};${extra}">${html}</p>`;
  const paras = [
    `On behalf of the Impact Business Awards team, please accept our profound appreciation for joining us yesterday at the ${EVENT.name}.`,
    'Your presence meant a great deal. Recognition of impact carries deeper value when leaders take the time to share in it, reflect on it and consider what it asks of us next.',
    'We believe that meaningful progress is strengthened by honest, respectful and constructive dialogue. We would therefore be honoured to receive your perspective: what resonated with you, and how might we build a space for serious conversation that better serves us, our institutions, our enterprises and our nation?',
  ];
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#0b0908;">
  <div style="display:none;max-height:0;overflow:hidden;">Thank you for joining us yesterday. We would be honoured to receive your perspective, and to welcome you to the IBB+ Community.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0908;">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border:1px solid ${gold};">
          <tr>
            <td align="center" style="background:#080807;padding:34px 24px 26px;">
              <img src="${SITE_URL}/iba-logo.png" width="106" height="88" alt="Impact Business Awards" style="display:block;margin:0 auto 16px;border:0;">
              <div style="font:10px Arial,sans-serif;letter-spacing:4px;text-transform:uppercase;color:#f0d9a5;">With sincere appreciation</div>
              <div style="margin:10px 0 6px;font:32px Georgia,'Times New Roman',serif;letter-spacing:4px;text-transform:uppercase;color:#f5efe4;">Thank you</div>
              <div style="font:11px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#c8bda9;">${escapeHtml(EVENT.name)}</div>
            </td>
          </tr>
          <tr>
            <td style="background:${cream};padding:34px 30px 30px;color:${ink};font-family:Georgia,'Times New Roman',serif;">
              <p style="margin:0 0 14px;font:16px/1.7 Georgia,'Times New Roman',serif;">Dear ${escapeHtml(firstName)},</p>
              ${paras.map((t) => p(escapeHtml(t))).join('\n              ')}
              <p align="center" style="margin:0 0 24px;text-align:center;"><a href="${share}" style="display:inline-block;border:1px solid ${ink};color:${ink};padding:11px 22px;font:bold 11px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;text-decoration:none;">Share your perspective</a></p>
              ${p('We also warmly welcome those who are interested to join the IBB+ Community. Kindly register through the link below, and our Secretariat will be in touch with further information.')}
              <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:4px auto 24px;">
                <tr><td align="center" style="background:#17120e;border:1px solid ${gold};">
                  <a href="${join}" style="display:inline-block;padding:15px 30px;font:bold 12px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#f0d9a5;text-decoration:none;">Join the IBB+ Community</a>
                </td></tr>
              </table>
              ${p('We humbly look forward to your counsel, and to continuing this journey together at IBB+ in 2027.')}
              <p style="margin:18px 0 0;font:14px/1.6 Arial,sans-serif;color:${ink};">With highest regards and sincere appreciation,</p>
              <p style="margin:14px 0 0;font:14px/1.6 Arial,sans-serif;color:${ink};"><strong>Angel Mbogoro</strong><br>Founder, Impact Business Awards</p>
              <p align="center" style="margin:26px 0 0;padding-top:16px;border-top:1px solid ${line};font:12px/1.7 Arial,sans-serif;color:${muted};text-align:center;">Join the community: <a href="${join}" style="color:${goldDeep};font-weight:bold;">ibbplus.com/community</a> · Share your perspective: <a href="${share}" style="color:${goldDeep};font-weight:bold;">ibbplus.com/feedback</a><br><a href="mailto:${CONTACT_EMAIL}" style="color:${goldDeep};">${CONTACT_EMAIL}</a> · ${CONTACT_PHONE}</p>
            </td>
          </tr>
          <tr>
            <td align="center" style="background:#080807;padding:20px 24px;font:10px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#857967;">
              ${EVENT.motto}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  const text = [
    `Dear ${firstName},`, '',
    ...paras.flatMap((t) => [t, '']),
    `Share your perspective: ${share}`, '',
    'We also warmly welcome those who are interested to join the IBB+ Community. Kindly register through the link below, and our Secretariat will be in touch with further information.', '',
    `Join the IBB+ Community: ${join}`, '',
    'We humbly look forward to your counsel, and to continuing this journey together at IBB+ in 2027.', '',
    'With highest regards and sincere appreciation,', '',
    'Angel Mbogoro',
    'Founder, Impact Business Awards', '',
    `${CONTACT_EMAIL} · ${CONTACT_PHONE}`,
  ].join('\n');
  return { subject, html, text };
}

export async function sendThankYouEmail(reg) {
  const { subject, html, text } = buildThankYouEmail(reg);
  return sendEmail({ to: reg.email, subject, html, text, idempotencyKey: `iba-thanks-${reg.id}` });
}
