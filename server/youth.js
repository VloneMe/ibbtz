// Sponsored Youth Leaders: application page (with university ID upload), and the emails for
// "application received" and "not approved". Approval itself sends the normal invitation (youth wording).

import { escapeHtml, displayName, sendEmail, CONTACT_EMAIL } from './email.js';

/** Contact number for Youth Leader questions (emails and pages). */
const YOUTH_PHONE = { display: '0753 111 176', tel: '+255753111176' };
const youthPhoneHtml = (color) => `<a href="tel:${YOUTH_PHONE.tel}" style="color:${color};font-weight:600;text-decoration:none;white-space:nowrap;">${YOUTH_PHONE.display}</a>`;
import { EVENT } from './invitation.js';
import { shell } from './guestForm.js';

/** Number of sponsored places. Change with YOUTH_PLACES in .env. */
export const youthPlaces = () => Number(process.env.YOUTH_PLACES) || 30;
export const ID_MAX_BYTES = 10 * 1024 * 1024;

/** Works out the real file type from its first bytes, so a renamed file can't pass as an image. */
export function sniffIdFile(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  const brand = buf.subarray(4, 12).toString('latin1');
  if (/^ftyp(heic|heix|mif1|msf1|hevc)/.test(brand)) return { mime: 'image/heic', ext: 'heic' };
  return null;
}

export function youthFormPage({ values = {}, errors = {}, message = '', placesLeft }) {
  const v = (k) => escapeHtml(values[k] || '');
  const field = (name, label, type, autocomplete = '') => `
    <div class="f${errors[name] ? ' bad' : ''}"><label for="${name}">${label}</label>
    <input id="${name}" name="${name}" type="${type}" value="${v(name)}" required${autocomplete ? ` autocomplete="${autocomplete}"` : ''}>
    ${errors[name] ? `<div class="err">${escapeHtml(errors[name])}</div>` : ''}</div>`;
  const body = `<form class="card" method="post" action="/youthleaders" enctype="multipart/form-data" novalidate>
  <p class="lead"><strong style="color:#17120e">Sponsored Youth Leaders programme.</strong> University student leaders can apply for one of ${youthPlaces()} sponsored places at the ${EVENT.name}. Applications are reviewed and you will be told by email whether yours is approved.</p>
  <div class="details"><div><b>Date</b><span>${EVENT.date}</span></div><div><b>Time</b><span>${EVENT.time}</span></div><div><b>Venue</b><span>${EVENT.venue}</span></div></div>
  ${message ? `<div class="alert" role="alert">${escapeHtml(message)}</div>` : ''}
  ${field('fullName', 'Full name', 'text', 'name')}
  ${field('email', 'Personal email', 'email', 'email')}
  ${field('phone', 'Personal phone number', 'tel', 'tel')}
  ${field('university', 'University', 'text', 'organization')}
  ${field('position', 'Position in the university government', 'text', 'organization-title')}
  <div class="f${errors.idFile ? ' bad' : ''}"><label for="idFile">University ID <i>(photo or PDF, up to 10 MB)</i></label>
    <input id="idFile" name="idFile" type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf,.heic" required style="width:100%;padding:10px;border:1px dashed #b9a07a;background:#fffaf1;font:14px Arial,sans-serif">
    ${errors.idFile ? `<div class="err">${escapeHtml(errors.idFile)}</div>` : ''}
    ${values.fullName && !errors.idFile ? '<div class="err" style="color:#6c604f">Please choose this file again.</div>' : ''}</div>
  <div class="f${errors.nidaFile ? ' bad' : ''}"><label for="nidaFile">NIDA ID <i>(national ID card or NIDA slip, photo or PDF, up to 10 MB)</i></label>
    <input id="nidaFile" name="nidaFile" type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf,.heic" required style="width:100%;padding:10px;border:1px dashed #b9a07a;background:#fffaf1;font:14px Arial,sans-serif">
    ${errors.nidaFile ? `<div class="err">${escapeHtml(errors.nidaFile)}</div>` : ''}
    ${values.fullName && !errors.nidaFile ? '<div class="err" style="color:#6c604f">Please choose this file again.</div>' : ''}</div>
  <div class="hp" aria-hidden="true"><label for="website">Website</label><input id="website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
  <button type="submit">Submit my application</button>
  <p class="note">${placesLeft} sponsored place${placesLeft === 1 ? '' : 's'} left. Your ID documents are used only to verify your application.</p>
</form>`;
  return shell(`Youth Leaders | ${EVENT.name}`, body);
}

const card = (html) => `<div class="card"><p class="lead" style="margin:0">${html}</p><p class="note">Questions? <a href="mailto:${CONTACT_EMAIL}" style="color:#8b6838">${CONTACT_EMAIL}</a> or ${youthPhoneHtml('#8b6838')}</p></div>`;
export const youthReceivedPage = (email) => shell(`Application received | ${EVENT.name}`, card(`Thank you. Your application has been received and will be reviewed. We will email you at <strong>${escapeHtml(email)}</strong> once a decision has been made.`));
export const youthAlreadyAppliedPage = (email) => shell(`Application received | ${EVENT.name}`, card(`An application with <strong>${escapeHtml(email)}</strong> has already been received. We will email you once it has been reviewed.`));
export const youthFullPage = () => shell(`Youth Leaders | ${EVENT.name}`, card(`All ${youthPlaces()} sponsored Youth Leader places have been filled. Thank you for your interest.`));

const simpleEmail = (title, paragraphs) => {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f8f6f1;font-family:Helvetica,Arial,sans-serif;color:#141a26;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f6f1;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e4dfd3;">
<tr><td style="background:#012557;padding:28px 32px;"><div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:700;color:#ffffff;">IBB<span style="color:#c9a227;">+</span></div>
<div style="margin-top:6px;font-size:11px;letter-spacing:2.5px;text-transform:uppercase;color:#e7cf7a;">Impact Business Awards 2026 · Youth Leaders</div></td></tr>
<tr><td style="padding:34px 32px 30px;">
<h1 style="margin:0 0 20px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.3;color:#012557;">${escapeHtml(title)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;">${p}</p>`).join('')}
<p style="margin:16px 0 0;font-size:15px;line-height:1.7;">Questions? <a href="mailto:${CONTACT_EMAIL}" style="color:#012557;font-weight:600;">${CONTACT_EMAIL}</a> or ${youthPhoneHtml('#012557')}.</p>
<p style="margin:16px 0 0;font-size:15px;line-height:1.6;">Best regards,<br><strong>The IBB+ and IBA Secretariat</strong></p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [...paragraphs.map((p) => p.replace(/<[^>]+>/g, '')), `Questions? ${CONTACT_EMAIL} or ${YOUTH_PHONE.display}.`, '', 'Best regards,', 'The IBB+ and IBA Secretariat'].join('\n\n');
  return { html, text };
};

export function sendYouthReceivedEmail(reg) {
  const name = escapeHtml(displayName(reg.full_name));
  const { html, text } = simpleEmail('Application received', [
    `Dear ${name},`,
    `Thank you for applying for a sponsored <strong>Youth Leader</strong> place at the <strong>${EVENT.name}</strong> (${EVENT.theme}), on ${EVENT.date} at ${EVENT.time}, ${EVENT.venue}.`,
    'Your application has been received and will be reviewed. We will email you once a decision has been made.',
  ]);
  return sendEmail({ to: reg.email, subject: `Application received: Youth Leaders, ${EVENT.name}`, html, text, idempotencyKey: `iba-youth-received-${reg.id}` });
}

export function sendYouthDeclinedEmail(reg) {
  const name = escapeHtml(displayName(reg.full_name));
  const { html, text } = simpleEmail('Your Youth Leader application', [
    `Dear ${name},`,
    `Thank you for applying for a sponsored Youth Leader place at the <strong>${EVENT.name}</strong>.`,
    'We received many strong applications for a limited number of sponsored places, and we regret that we are unable to offer you a place on this occasion.',
    'We appreciate your leadership and hope to welcome you at a future IBB+ event.',
  ]);
  return sendEmail({ to: reg.email, subject: `Your Youth Leader application: ${EVENT.name}`, html, text, idempotencyKey: `iba-youth-declined-${reg.id}-${Date.now()}` });
}
