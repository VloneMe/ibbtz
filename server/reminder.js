// Payment reminder for registrants who have not paid yet. Same look as the confirmation email.

import { sendEmail, escapeHtml, displayName, reference, PAYMENT_ACCOUNT_NAME, PAYBILLS, CONTACT_EMAIL, paymentSupportHtml, paymentSupportText } from './email.js';

const SITE_URL = 'https://ibbplus.com';
const SIGNATORY = 'The IBB+ and IBA Secretariat';
const QUESTIONS_PHONE = { display: '+255 759 111 172', tel: '+255759111172' };
const AMOUNT_BY_TYPE = { 'Individual': 'Tsh 150,000', 'Corporate Table': 'Tsh 2,000,000' };

/** When registration closes, as written in the reminder. Change with REGISTRATION_CLOSES in .env. */
export const registrationCloses = () => process.env.REGISTRATION_CLOSES || 'Wednesday, 9 December 2026 at midnight';

export function buildReminderEmail(reg) {
  const ref = reference(reg);
  const name = displayName(reg.full_name);
  const amount = reg.amount || AMOUNT_BY_TYPE[reg.registration_type] || '';
  const closes = registrationCloses();
  const subject = `Complete your registration: Impact Business Awards 2026 (${ref})`;

  const navy = '#012557';
  const gold = '#c9a227';
  const ink = '#141a26';
  const muted = '#5b6472';
  const line = '#e4dfd3';

  const summary = [
    ['Reference', ref],
    ['Registration type', reg.registration_type === 'Corporate Table' ? 'Corporate table' : reg.registration_type],
    ['Amount due', amount],
  ];
  const summaryRows = summary.map(([k, v], i) => `
              <tr>
                <td style="padding:12px 16px;font-size:14px;color:${muted};border-top:${i ? `1px solid ${line}` : '0'};width:42%;">${escapeHtml(k)}</td>
                <td style="padding:12px 16px;font-size:14px;color:${ink};font-weight:600;border-top:${i ? `1px solid ${line}` : '0'};">${escapeHtml(v)}</td>
              </tr>`).join('');
  const paybillRows = PAYBILLS.map((p) => `
                    <tr>
                      <td style="padding:10px 0;font-size:14px;color:${ink};border-top:1px solid ${line};">${escapeHtml(p.network)} Pay Bill</td>
                      <td align="right" style="padding:10px 0;font-size:20px;letter-spacing:0.5px;color:${navy};font-weight:700;border-top:1px solid ${line};font-family:Helvetica,Arial,sans-serif;font-variant-numeric:tabular-nums;">${escapeHtml(p.number)}</td>
                    </tr>`).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f8f6f1;font-family:Helvetica,Arial,sans-serif;color:${ink};">
  <div style="display:none;max-height:0;overflow:hidden;">Thank you for registering. Registration closes on ${escapeHtml(closes)}. Please complete your payment.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f6f1;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${line};">
          <tr>
            <td style="background:${navy};padding:28px 32px;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:700;color:#ffffff;letter-spacing:0.5px;">IBB<span style="color:${gold};">+</span></div>
              <div style="margin-top:6px;font-size:11px;letter-spacing:2.5px;text-transform:uppercase;color:#e7cf7a;">Impact Business Awards 2026</div>
            </td>
          </tr>
          <tr>
            <td style="padding:36px 32px 8px;">
              <h1 style="margin:0 0 20px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.3;font-weight:700;color:${navy};">Thank you for registering</h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.7;">Dear ${escapeHtml(name)},</p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.7;">Thank you from the IBB+ and IBA Secretariat for registering for the <strong>Impact Business Awards 2026</strong>.</p>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.7;">Registration closes on <strong>${escapeHtml(closes)}</strong>. To confirm your place, please complete your payment using the details below.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${line};background:#fcfbf8;">${summaryRows}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 32px 8px;">
              <h2 style="margin:0 0 12px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${gold};">How to pay</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efebe2;border-left:4px solid ${gold};">
                <tr>
                  <td style="padding:20px 24px;">
                    <div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:${muted};">Business name</div>
                    <div style="margin:4px 0 14px;font-size:16px;font-weight:700;color:${ink};">${escapeHtml(PAYMENT_ACCOUNT_NAME)}</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${paybillRows}
                    </table>
                  </td>
                </tr>
              </table>
              <p style="margin:20px 0 0;font-size:15px;line-height:1.7;">Once you have paid, please reply to this email with your transaction confirmation message and your reference <strong>${escapeHtml(ref)}</strong>. We will then send your personal invitation.</p>
              <p style="margin:12px 0 0;font-size:15px;line-height:1.7;">If you have already paid, thank you. Kindly reply with your transaction message so we can confirm your place.</p>
              <p style="margin:12px 0 0;font-size:15px;line-height:1.7;">Payment issue? Please call ${paymentSupportHtml(navy)}.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 32px 36px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.7;">Other questions: <a href="mailto:${CONTACT_EMAIL}" style="color:${navy};font-weight:600;">${CONTACT_EMAIL}</a> or <a href="tel:${QUESTIONS_PHONE.tel}" style="color:${navy};font-weight:600;text-decoration:none;">${QUESTIONS_PHONE.display}</a>.</p>
              <p style="margin:16px 0 0;font-size:15px;line-height:1.6;">Best regards,<br><strong>${SIGNATORY}</strong><br><span style="color:${muted};">${escapeHtml(PAYMENT_ACCOUNT_NAME)}</span></p>
            </td>
          </tr>
          <tr>
            <td style="background:#011839;padding:20px 32px;font-size:12px;line-height:1.6;color:#aab4c8;">
              IBB+ Impact Business Breakfast &middot; Ideals Beyond Ideas<br>
              Dar es Salaam, Tanzania &middot; <a href="${SITE_URL}" style="color:#e7cf7a;text-decoration:none;">ibbplus.com</a><br>
              You are receiving this email because you registered for the Impact Business Awards 2026 at ibbplus.com.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Dear ${name},`,
    '',
    'Thank you from the IBB+ and IBA Secretariat for registering for the Impact Business Awards 2026.',
    '',
    `Registration closes on ${closes}. To confirm your place, please complete your payment using the details below.`,
    '',
    ...summary.map(([k, v]) => `${k}: ${v}`),
    '',
    'HOW TO PAY',
    `Business name: ${PAYMENT_ACCOUNT_NAME}`,
    ...PAYBILLS.map((p) => `${p.network} Pay Bill: ${p.number}`),
    '',
    `Once you have paid, please reply to this email with your transaction confirmation message and your reference ${ref}. We will then send your personal invitation.`,
    '',
    'If you have already paid, thank you. Kindly reply with your transaction message so we can confirm your place.',
    '',
    `Payment issue? Please call ${paymentSupportText()}.`,
    `Other questions: ${CONTACT_EMAIL} or ${QUESTIONS_PHONE.display}.`,
    '',
    'Best regards,',
    SIGNATORY,
    PAYMENT_ACCOUNT_NAME,
    SITE_URL,
  ].join('\n');

  return { subject, html, text };
}

export async function sendReminderEmail(reg, { idempotencyKey } = {}) {
  const { subject, html, text } = buildReminderEmail(reg);
  return sendEmail({ to: reg.email, subject, html, text, idempotencyKey: idempotencyKey || `iba-reminder-${reg.id}-${Date.now()}` });
}
