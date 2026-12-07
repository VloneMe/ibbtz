// "Your table" email, sent the day before the event to confirmed guests. Same look as the invitation email.

import { sendEmail, escapeHtml, reference, displayName, CONTACT_EMAIL, CONTACT_PHONE } from './email.js';
import { EVENT, inviteUrl } from './invitation.js';

const SITE_URL = (process.env.SITE_URL || 'https://ibbplus.com').replace(/\/$/, '');

/** Tidies a typed table: trims it and drops a leading "Table" so it never reads "Table Table 7". */
export const normaliseTable = (value) => String(value ?? '').trim().replace(/^table\s*[:#-]?\s*/i, '').replace(/\s+/g, ' ').slice(0, 30);
export const tableName = (label) => `Table ${label}`;

/** Who gets a table: paid registrants and invited guests, unless they declined. */
export const needsTable = (r) => Boolean((r.paid_at || r.complimentary) && (r.category !== 'youth' || r.youth_status === 'approved') && r.rsvp_status !== 'declined');

export function buildTableEmail(reg) {
  const ref = reference(reg);
  const table = tableName(reg.table_label);
  const url = inviteUrl(reg.invite_token);
  const firstName = displayName(reg.full_name).split(/\s+/)[0];
  const corporate = reg.registration_type === 'Corporate Table';
  const subject = `Your table at the ${EVENT.name}: ${table}`;
  const gold = '#c8a66a';
  const goldDeep = '#8b6838';
  const cream = '#f5efe3';
  const ink = '#17120e';
  const muted = '#5c5144';
  const line = '#c7b18d';
  const detail = (label, value) => `
                      <td width="33%" align="center" valign="top" style="padding:14px 4px;">
                        <div style="font:bold 9px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${goldDeep};">${label}</div>
                        <div style="margin-top:6px;font:15px Georgia,'Times New Roman',serif;color:${ink};">${escapeHtml(value)}</div>
                      </td>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#0b0908;">
  <div style="display:none;max-height:0;overflow:hidden;">Your seat: ${escapeHtml(table)}. ${EVENT.date}, ${EVENT.time}, ${EVENT.venue}.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0908;">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border:1px solid ${gold};">
          <tr>
            <td align="center" style="background:#080807;padding:34px 24px 26px;">
              <img src="${SITE_URL}/iba-logo.png" width="106" height="88" alt="Impact Business Awards" style="display:block;margin:0 auto 16px;border:0;">
              <div style="font:10px Arial,sans-serif;letter-spacing:4px;text-transform:uppercase;color:#f0d9a5;">We look forward to welcoming you</div>
              <div style="margin:10px 0 6px;font:32px Georgia,'Times New Roman',serif;letter-spacing:4px;text-transform:uppercase;color:#f5efe4;">${EVENT.theme}</div>
              <div style="font:11px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#c8bda9;">IBA 2026</div>
            </td>
          </tr>
          <tr>
            <td style="background:${cream};padding:34px 30px 30px;color:${ink};font-family:Georgia,'Times New Roman',serif;">
              <p style="margin:0 0 14px;font:16px/1.7 Georgia,'Times New Roman',serif;">Dear ${escapeHtml(firstName)},</p>
              <p style="margin:0 0 22px;font:14px/1.75 Arial,sans-serif;color:${muted};">We look forward to welcoming you to the <strong style="color:${ink};">${EVENT.name}</strong> on <strong style="color:${ink};">Friday, ${EVENT.date}</strong>. Your seating is ready.</p>
              <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 8px;">
                <tr>
                  <td align="center" style="background:#17120e;border:1px solid ${gold};padding:18px 38px;">
                    <div style="font:bold 10px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#c8bda9;">${corporate ? 'Your organisation&rsquo;s table' : 'Your table'}</div>
                    <div style="margin-top:6px;font:34px Georgia,'Times New Roman',serif;letter-spacing:2px;color:#f0d9a5;">${escapeHtml(table)}</div>
                  </td>
                </tr>
              </table>
              <p align="center" style="margin:6px 0 22px;font:12px Arial,sans-serif;color:${muted};text-align:center;">Reference ${escapeHtml(ref)}</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${line};border-bottom:1px solid ${line};">
                <tr>${detail('Date', EVENT.date)}${detail('Time', EVENT.time)}${detail('Venue', EVENT.venue)}
                </tr>
              </table>
              <p style="margin:22px 0 0;font:14px/1.75 Arial,sans-serif;color:${muted};">Please present your <strong style="color:${ink};">QR entry pass</strong> at the entrance. It is on your invitation page, which also shows your table.</p>
              <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:24px auto 4px;">
                <tr>
                  <td align="center" style="background:#17120e;border:1px solid ${gold};">
                    <a href="${url}" style="display:inline-block;padding:14px 26px;font:bold 11px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#f0d9a5;text-decoration:none;">Open your entry pass</a>
                  </td>
                </tr>
              </table>
              <p align="center" style="margin:22px 0 0;font:12px/1.7 Arial,sans-serif;color:${muted};text-align:center;">Questions? <a href="mailto:${CONTACT_EMAIL}" style="color:${goldDeep};">${CONTACT_EMAIL}</a> or ${CONTACT_PHONE}</p>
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
    `We look forward to welcoming you to the ${EVENT.name} on Friday, ${EVENT.date}. Your seating is ready.`,
    '',
    `${corporate ? "YOUR ORGANISATION'S TABLE" : 'YOUR TABLE'}: ${table.toUpperCase()}`,
    `Reference ${ref}`,
    '',
    `Date: ${EVENT.date}`,
    `Time: ${EVENT.time}`,
    `Venue: ${EVENT.venue}`,
    '',
    `Please present your QR entry pass at the entrance. It is on your invitation page, which also shows your table: ${url}`,
    '',
    `Questions? ${CONTACT_EMAIL} or ${CONTACT_PHONE}`,
    '',
    EVENT.motto.toUpperCase(),
  ].join('\n');

  return { subject, html, text };
}

export async function sendTableEmail(reg) {
  const { subject, html, text } = buildTableEmail(reg);
  return sendEmail({ to: reg.email, subject, html, text, idempotencyKey: `iba-table-${reg.id}-${Date.now()}` });
}
