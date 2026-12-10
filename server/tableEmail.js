// "Your table" email, sent the day before the event to confirmed guests. Same look as the invitation email.

import { sendEmail, escapeHtml, reference, displayName, CONTACT_EMAIL, CONTACT_PHONE } from './email.js';
import { EVENT, inviteUrl } from './invitation.js';

const SITE_URL = (process.env.SITE_URL || 'https://ibbplus.com').replace(/\/$/, '');

/** Tidies a typed table: trims it and drops a leading "Table" so it never reads "Table Table 7". */
export const normaliseTable = (value) => String(value ?? '').trim().replace(/^table\s*[:#-]?\s*/i, '').replace(/\s+/g, ' ').slice(0, 30);
export const tableName = (label) => `Table ${label}`;

/** Who gets a table: paid registrants and invited guests, unless they declined. */
export const needsTable = (r) => Boolean((r.paid_at || r.complimentary) && (r.category !== 'youth' || r.youth_status === 'approved') && r.rsvp_status !== 'declined');

/** Final "see you on Friday" email with the guest's table (secretariat wording, 10 Dec 2026). */
export function buildTableEmail(reg) {
  const ref = reference(reg);
  const table = tableName(reg.table_label);
  const url = inviteUrl(reg.invite_token);
  const firstName = displayName(reg.full_name).split(/\s+/)[0];
  const subject = `See you this Friday: your table at the ${EVENT.name} is ${table}`;
  const gold = '#c8a66a';
  const goldDeep = '#8b6838';
  const cream = '#f5efe3';
  const ink = '#17120e';
  const muted = '#5c5144';
  const line = '#c7b18d';
  const THEME = 'The Legacy Code: People, Institutions and the Future We Build';
  const tips = [
    `<strong style="color:${ink};">Come prepared.</strong> Our theme is &ldquo;${THEME}&rdquo;. Ask yourself: in people, institutions or enterprises, what is my part in carrying Vision 2050 forward?`,
    `<strong style="color:${ink};">Bring your question.</strong> You will find a QR code on your table where you can write it.`,
    `<strong style="color:${ink};">Dress smart formal,</strong> and bring your business cards.`,
    `<strong style="color:${ink};">During speed networking, be strategic:</strong> meet people you do not yet know.`,
  ];
  const p = (html, extra = '') => `<p style="margin:0 0 16px;font:14px/1.75 Arial,sans-serif;color:${muted};${extra}">${html}</p>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#0b0908;">
  <div style="display:none;max-height:0;overflow:hidden;">Your table number: ${escapeHtml(table)}. Friday, 11 December 2026, Hyatt Hotel, Dar es Salaam. Breakfast 7:00 to 8:15 a.m.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0908;">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border:1px solid ${gold};">
          <tr>
            <td align="center" style="background:#080807;padding:34px 24px 26px;">
              <img src="${SITE_URL}/iba-logo.png" width="106" height="88" alt="Impact Business Awards" style="display:block;margin:0 auto 16px;border:0;">
              <div style="font:10px Arial,sans-serif;letter-spacing:4px;text-transform:uppercase;color:#f0d9a5;">We look forward to seeing you this Friday</div>
              <div style="margin:10px 0 6px;font:32px Georgia,'Times New Roman',serif;letter-spacing:4px;text-transform:uppercase;color:#f5efe4;">${EVENT.theme}</div>
              <div style="font:11px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#c8bda9;">IBA 2026</div>
            </td>
          </tr>
          <tr>
            <td style="background:${cream};padding:34px 30px 30px;color:${ink};font-family:Georgia,'Times New Roman',serif;">
              <p style="margin:0 0 14px;font:16px/1.7 Georgia,'Times New Roman',serif;">Dear ${escapeHtml(firstName)},</p>
              ${p('We look forward to seeing you this Friday.', 'margin-bottom:22px;')}
              <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 8px;">
                <tr>
                  <td align="center" style="background:#17120e;border:1px solid ${gold};padding:18px 38px;">
                    <div style="font:bold 10px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#c8bda9;">Your table number</div>
                    <div style="margin-top:6px;font:34px Georgia,'Times New Roman',serif;letter-spacing:2px;color:#f0d9a5;">${escapeHtml(table)}</div>
                  </td>
                </tr>
              </table>
              <p align="center" style="margin:6px 0 4px;font:12px Arial,sans-serif;color:${muted};text-align:center;">This replaces any table number we sent you before.</p>
              <p align="center" style="margin:0 0 22px;font:11px Arial,sans-serif;color:${muted};text-align:center;">Reference ${escapeHtml(ref)}</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${line};border-bottom:1px solid ${line};margin-bottom:22px;">
                <tr><td style="padding:14px 4px;font:14px/1.8 Arial,sans-serif;color:${ink};">
                  <strong>Friday, 11 December 2026</strong><br>
                  Hyatt Hotel, Dar es Salaam<br>
                  <strong>Breakfast: 7:00 to 8:15 a.m.</strong> <span style="color:${muted};">Please come early and network before the session begins.</span>
                </td></tr>
              </table>
              <p style="margin:0 0 10px;font:bold 14px Arial,sans-serif;color:${ink};">To make the morning count:</p>
              <ul style="margin:0 0 20px;padding-left:20px;font:14px/1.7 Arial,sans-serif;color:${muted};">
                ${tips.map((t) => `<li style="margin-bottom:8px;">${t}</li>`).join('\n                ')}
              </ul>
              ${p('Let us build, together, the nation we want for our people.')}
              <p style="margin:18px 0 0;font:14px/1.6 Arial,sans-serif;color:${ink};">IBB+ &amp; IBA Secretariat<br><strong>Erica Agullana</strong></p>
              <p align="center" style="margin:26px 0 0;padding-top:16px;border-top:1px solid ${line};font:12px/1.7 Arial,sans-serif;color:${muted};text-align:center;">Your QR entry pass: <a href="${url}" style="color:${goldDeep};font-weight:bold;">open your invitation</a><br>Questions? <a href="mailto:${CONTACT_EMAIL}" style="color:${goldDeep};">${CONTACT_EMAIL}</a> or ${CONTACT_PHONE}</p>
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
    `Dear ${firstName},`,
    '',
    'We look forward to seeing you this Friday.',
    '',
    `Your table number: ${table}. This replaces any table number we sent you before.`,
    `Reference ${ref}`,
    '',
    'Friday, 11 December 2026',
    'Hyatt Hotel, Dar es Salaam',
    'Breakfast: 7:00 to 8:15 a.m. Please come early and network before the session begins.',
    '',
    'To make the morning count:',
    '',
    `- Come prepared. Our theme is "${THEME}". Ask yourself: in people, institutions or enterprises, what is my part in carrying Vision 2050 forward?`,
    '- Bring your question. You will find a QR code on your table where you can write it.',
    '- Dress smart formal, and bring your business cards.',
    '- During speed networking, be strategic: meet people you do not yet know.',
    '',
    'Let us build, together, the nation we want for our people.',
    '',
    'IBB+ & IBA Secretariat',
    'Erica Agullana',
    '',
    `Your QR entry pass: ${url}`,
    `Questions? ${CONTACT_EMAIL} or ${CONTACT_PHONE}`,
  ].join('\n');

  return { subject, html, text };
}

export async function sendTableEmail(reg) {
  const { subject, html, text } = buildTableEmail(reg);
  return sendEmail({ to: reg.email, subject, html, text, idempotencyKey: `iba-table-${reg.id}-${Date.now()}` });
}
