import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import multer from 'multer';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GALA_QUESTIONS, OTHER } from './questions.js';
import { sendConfirmationEmail } from './email.js';
import { sendReminderEmail, buildReminderEmail } from './reminder.js';
import { sendTableEmail, buildTableEmail, normaliseTable, needsTable } from './tableEmail.js';
import { youthPlaces, ID_MAX_BYTES, sniffIdFile, youthFormPage, youthReceivedPage, youthAlreadyAppliedPage, youthFullPage, sendYouthReceivedEmail, sendYouthDeclinedEmail } from './youth.js';
import { askPage, askThanksPage, screenPage, allQuestionsPage, qrSheetPage, validateQuestion } from './ask.js';
import { validateFeedback, sendFeedbackEmail, FEEDBACK_TYPES } from './feedback.js';
import { validateCommunity, sendCommunityEmail, buildThankYouEmail, sendThankYouEmail } from './community.js';
import { guestFormPage, guestLinkInactivePage, guestAlreadyListedPage } from './guestForm.js';
import { sendInvitationEmail, buildInvitationPage, inactiveInvitationPage, qrPng, newInviteToken, isInviteToken } from './invitation.js';

// ---------------------------------------------------------------------------
// Config (loaded from ./.env if present, then process.env)
// ---------------------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
const envFile = resolve(here, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const PORT = Number(process.env.PORT || 5091);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const TOKEN_SECRET = process.env.TOKEN_SECRET;
const DB_PATH = resolve(here, process.env.DB_PATH || './data/ibbplus.db');
// Private guest link: https://ibbplus.com/rsvp/<GUEST_INVITE_CODE>. Unset = link switched off.
const GUEST_INVITE_CODE = (process.env.GUEST_INVITE_CODE || '').trim();
const SITE_URL = (process.env.SITE_URL || 'https://ibbplus.com').replace(/\/$/, '');
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

if (!ADMIN_PASSWORD || !TOKEN_SECRET) {
  console.error('ADMIN_PASSWORD and TOKEN_SECRET must be set (see .env.example)');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------
mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS gala_registrations (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name         TEXT NOT NULL,
    email             TEXT NOT NULL,
    phone             TEXT NOT NULL,
    organisation      TEXT NOT NULL,
    job_title         TEXT,
    registration_type TEXT NOT NULL,
    payment_method    TEXT,
    amount            TEXT,
    ip                TEXT,
    user_agent        TEXT,
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_gala_created ON gala_registrations(created_at);
  CREATE INDEX IF NOT EXISTS idx_gala_email ON gala_registrations(email);
`);
// Add the interests column to databases created before it existed.
const columns = db.prepare(`PRAGMA table_info(gala_registrations)`).all().map((c) => c.name);
if (!columns.includes('interests')) db.exec(`ALTER TABLE gala_registrations ADD COLUMN interests TEXT`);
// Confirmation email outcome: 'sent', 'failed: <reason>', or NULL for rows before emails existed.
if (!columns.includes('email_status')) db.exec(`ALTER TABLE gala_registrations ADD COLUMN email_status TEXT`);
if (!columns.includes('email_sent_at')) db.exec(`ALTER TABLE gala_registrations ADD COLUMN email_sent_at TEXT`);
// Public reference numbers run IBA-101, IBA-102, ... in registration order.
const FIRST_REFERENCE = 101;
if (!columns.includes('ref_no')) {
  db.exec(`ALTER TABLE gala_registrations ADD COLUMN ref_no INTEGER`);
  // Earlier emails quoted IBA-<row id padded to 4 digits>; keep that so old references still match.
  db.exec(`ALTER TABLE gala_registrations ADD COLUMN legacy_reference TEXT`);
  db.exec(`UPDATE gala_registrations SET legacy_reference = 'IBA-' || substr('0000' || id, -4) WHERE email_status IS NOT NULL`);
  const setRef = db.prepare(`UPDATE gala_registrations SET ref_no = ? WHERE id = ?`);
  db.prepare(`SELECT id FROM gala_registrations ORDER BY created_at, id`).all()
    .forEach((r, i) => setRef.run(FIRST_REFERENCE + i, r.id));
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_gala_ref_no ON gala_registrations(ref_no)`);
// Payment and invitation tracking.
for (const [col, type] of [['paid_at', 'TEXT'], ['invite_token', 'TEXT'], ['invite_status', 'TEXT'], ['invite_sent_at', 'TEXT'], ['rsvp_status', 'TEXT'], ['rsvp_at', 'TEXT']]) {
  if (!columns.includes(col)) db.exec(`ALTER TABLE gala_registrations ADD COLUMN ${col} ${type}`);
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_gala_invite_token ON gala_registrations(invite_token)`);
// Invited guests: added from the dashboard, attend without paying, and get the invitation straight away.
if (!columns.includes('complimentary')) db.exec(`ALTER TABLE gala_registrations ADD COLUMN complimentary INTEGER NOT NULL DEFAULT 0`);
const GUEST_PAYMENT_METHOD = 'Invited guest';
// Where a guest came from: 'admin' (added in the dashboard) or 'link' (signed up through the guest link).
// Payment reminders: how many were sent, when the last one went, and its outcome.
// Seating: the table typed in the dashboard, and which table (if any) was last emailed to the guest.
for (const [col, type] of [['table_label', 'TEXT'], ['table_sent_label', 'TEXT'], ['table_sent_at', 'TEXT'], ['table_status', 'TEXT'], ['table_final_at', 'TEXT']]) {
  if (!columns.includes(col)) db.exec(`ALTER TABLE gala_registrations ADD COLUMN ${col} ${type}`);
}
for (const [col, type] of [['reminder_count', 'INTEGER NOT NULL DEFAULT 0'], ['reminder_sent_at', 'TEXT'], ['reminder_status', 'TEXT']]) {
  if (!columns.includes(col)) db.exec(`ALTER TABLE gala_registrations ADD COLUMN ${col} ${type}`);
}
if (!columns.includes('guest_source')) db.exec(`ALTER TABLE gala_registrations ADD COLUMN guest_source TEXT`);
// Representatives: who this seat originally belonged to (name, email, phone), and when it was handed over.
// Sponsored Youth Leaders: category 'youth', reviewed (pending / approved / declined), with an uploaded university ID.
for (const [col, type] of [['category', 'TEXT'], ['youth_status', 'TEXT'], ['youth_decided_at', 'TEXT'], ['id_file', 'TEXT'], ['id_mime', 'TEXT'], ['nida_file', 'TEXT'], ['nida_mime', 'TEXT']]) {
  if (!columns.includes(col)) db.exec(`ALTER TABLE gala_registrations ADD COLUMN ${col} ${type}`);
}
const ID_DIR = resolve(dirname(DB_PATH), 'youth-ids');
mkdirSync(ID_DIR, { recursive: true, mode: 0o700 });
const isYouth = (r) => r.category === 'youth';
/** Whether someone's invitation is live: paid or invited, and (for Youth Leaders) approved. */
const invitationActive = (r) => Boolean((r.paid_at || r.complimentary) && (!isYouth(r) || r.youth_status === 'approved'));
for (const [col, type] of [['replaced_from', 'TEXT'], ['replaced_at', 'TEXT']]) {
  if (!columns.includes(col)) db.exec(`ALTER TABLE gala_registrations ADD COLUMN ${col} ${type}`);
}
// Post-event thank-you email (sent once per guest).
for (const [col, type] of [['thanks_sent_at', 'TEXT'], ['thanks_status', 'TEXT']]) {
  if (!columns.includes(col)) db.exec(`ALTER TABLE gala_registrations ADD COLUMN ${col} ${type}`);
}

const insertStmt = db.prepare(`
  INSERT INTO gala_registrations
    (full_name, email, phone, organisation, job_title, registration_type, payment_method, amount, interests, ip, user_agent, ref_no)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
    (SELECT COALESCE(MAX(ref_no), ${FIRST_REFERENCE - 1}) + 1 FROM gala_registrations))
`);
const insertGuestStmt = db.prepare(`
  INSERT INTO gala_registrations
    (full_name, email, phone, organisation, job_title, registration_type, payment_method, amount, complimentary, invite_token, guest_source, ip, user_agent, ref_no)
  VALUES (?, ?, ?, ?, ?, ?, '${GUEST_PAYMENT_METHOD}', NULL, 1, ?, ?, ?, ?,
    (SELECT COALESCE(MAX(ref_no), ${FIRST_REFERENCE - 1}) + 1 FROM gala_registrations))
`);
const guestByEmailStmt = db.prepare(`SELECT id FROM gala_registrations WHERE complimentary = 1 AND COALESCE(category, '') <> 'youth' AND email = ? ORDER BY id DESC LIMIT 1`);
const youthByEmailStmt = db.prepare(`SELECT id FROM gala_registrations WHERE category = 'youth' AND email = ? LIMIT 1`);
const youthApprovedCountStmt = db.prepare(`SELECT COUNT(*) AS n FROM gala_registrations WHERE category = 'youth' AND youth_status = 'approved'`);
const insertYouthStmt = db.prepare(`
  INSERT INTO gala_registrations
    (full_name, email, phone, organisation, job_title, registration_type, payment_method, amount, complimentary, category, youth_status, id_file, id_mime, nida_file, nida_mime, ip, user_agent, ref_no)
  VALUES (?, ?, ?, ?, ?, 'Individual', 'Sponsored (Youth Leader)', NULL, 1, 'youth', 'pending', ?, ?, ?, ?, ?, ?,
    (SELECT COALESCE(MAX(ref_no), ${FIRST_REFERENCE - 1}) + 1 FROM gala_registrations))
`);
const youthDecisionStmt = db.prepare(`UPDATE gala_registrations SET youth_status = ?, youth_decided_at = ?, invite_token = COALESCE(invite_token, ?),
  rsvp_status = CASE WHEN ? = 'approved' THEN COALESCE(rsvp_status, 'attending') ELSE rsvp_status END,
  rsvp_at = CASE WHEN ? = 'approved' THEN COALESCE(rsvp_at, ?) ELSE rsvp_at END WHERE id = ?`);
const SELECT_ROW = `SELECT *, 'IBA-' || ref_no AS reference FROM gala_registrations`;
const getStmt = db.prepare(`${SELECT_ROW} WHERE id = ?`);
const emailStatusStmt = db.prepare(`UPDATE gala_registrations SET email_status = ?, email_sent_at = COALESCE(?, email_sent_at) WHERE id = ?`);
/** Sends the confirmation email for a registration and records the outcome. */
async function sendAndRecord(reg, options) {
  const r = await sendConfirmationEmail(reg, options);
  emailStatusStmt.run(r.ok ? 'sent' : `failed: ${r.error}`.slice(0, 300), r.ok ? new Date().toISOString() : null, reg.id);
  console.log(`[email] registration #${reg.id} ${r.ok ? `sent (${r.id})` : `failed: ${r.error}`}`);
  return r;
}
const listStmt = db.prepare(`${SELECT_ROW} ORDER BY created_at DESC, id DESC`);
const byTokenStmt = db.prepare(`${SELECT_ROW} WHERE invite_token = ?`);
const markPaidStmt = db.prepare(`UPDATE gala_registrations SET paid_at = COALESCE(paid_at, ?), invite_token = COALESCE(invite_token, ?) WHERE id = ?`);
const markUnpaidStmt = db.prepare(`UPDATE gala_registrations SET paid_at = NULL WHERE id = ?`);
const inviteStatusStmt = db.prepare(`UPDATE gala_registrations SET invite_status = ?, invite_sent_at = COALESCE(?, invite_sent_at) WHERE id = ?`);
/** Sends the invitation for a paid registration and records the outcome. */
async function sendInvitationAndRecord(reg) {
  const r = await sendInvitationEmail(reg);
  inviteStatusStmt.run(r.ok ? 'sent' : `failed: ${r.error}`.slice(0, 300), r.ok ? new Date().toISOString() : null, reg.id);
  console.log(`[invite] registration #${reg.id} ${reg.reference} ${r.ok ? `sent (${r.id})` : `failed: ${r.error}`}`);
  return r;
}
const rsvpStmt = db.prepare(`UPDATE gala_registrations SET rsvp_status = ?, rsvp_at = ? WHERE id = ?`);
const RSVP_RESPONSES = ['attending', 'declined'];
const reminderOkStmt = db.prepare(`UPDATE gala_registrations SET reminder_status = 'sent', reminder_sent_at = ?, reminder_count = reminder_count + 1 WHERE id = ?`);
const reminderFailStmt = db.prepare(`UPDATE gala_registrations SET reminder_status = ? WHERE id = ?`);
const needsReminder = (r) => !r.paid_at && !r.complimentary;
// Settings shared by everyone using the dashboard (e.g. seats per table).
db.exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
const getSettingStmt = db.prepare(`SELECT value FROM settings WHERE key = ?`);
const putSettingStmt = db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
const tableSize = () => Number(getSettingStmt.get('table_size')?.value) || 8;
/** Seats at particular tables that differ from the general size, keyed by lower-case table label. */
const tableCapacities = () => { try { return JSON.parse(getSettingStmt.get('table_capacities')?.value || '{}'); } catch { return {}; } };
const setTableStmt = db.prepare(`UPDATE gala_registrations SET table_label = ? WHERE id = ?`);
const tableOkStmt = db.prepare(`UPDATE gala_registrations SET table_status = 'sent', table_sent_label = ?1, table_sent_at = ?2, table_final_at = ?2 WHERE id = ?3`);
const tableFailStmt = db.prepare(`UPDATE gala_registrations SET table_status = ? WHERE id = ?`);
/** Emails a guest their table and records which table was sent. */
async function sendTableAndRecord(reg) {
  const r = await sendTableEmail(reg);
  if (r.ok) tableOkStmt.run(reg.table_label, new Date().toISOString(), reg.id);
  else tableFailStmt.run(`failed: ${r.error}`.slice(0, 300), reg.id);
  console.log(`[table] registration #${reg.id} ${reg.reference} table ${reg.table_label} ${r.ok ? `sent (${r.id})` : `failed: ${r.error}`}`);
  return r;
}
/** Has a table, and that exact table has not been emailed yet (new, or changed since the last email). */
// table_final_at marks who has had the final "see you this Friday" email; everyone with a table gets it once.
const tableToSend = (r) => needsTable(r) && r.table_label && (r.table_sent_label !== r.table_label || !r.table_final_at);
/** Sends a payment reminder and records the outcome. */
async function sendReminderAndRecord(reg) {
  const r = await sendReminderEmail(reg);
  if (r.ok) reminderOkStmt.run(new Date().toISOString(), reg.id);
  else reminderFailStmt.run(`failed: ${r.error}`.slice(0, 300), reg.id);
  console.log(`[reminder] registration #${reg.id} ${reg.reference} ${r.ok ? `sent (${r.id})` : `failed: ${r.error}`}`);
  return r;
}
const deleteStmt = db.prepare(`DELETE FROM gala_registrations WHERE id = ?`);

// ---------------------------------------------------------------------------
// Form definition (mirrors the Google Form)
// ---------------------------------------------------------------------------
export const REGISTRATION_TYPES = ['Individual', 'Corporate Table'];
export const PAYMENT_METHODS = ['Mobile Money (Pay Bill)'];
export const AMOUNTS = ['Tsh 150,000', 'Tsh 2,000,000'];
const AMOUNT_BY_TYPE = { 'Individual': 'Tsh 150,000', 'Corporate Table': 'Tsh 2,000,000' };

const clean = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function validateGuest(body) {
  const errors = {};
  const data = {
    full_name: clean(body.fullName),
    email: clean(body.email).toLowerCase(),
    phone: clean(body.phone, 40),
    organisation: clean(body.organisation),
    job_title: clean(body.jobTitle) || null,
    registration_type: clean(body.registrationType, 40) || REGISTRATION_TYPES[0],
  };
  if (data.full_name.length < 2) errors.fullName = 'Full name is required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = 'A valid email address is required';
  if (data.phone.replace(/\D/g, '').length < 7) errors.phone = 'A valid phone number is required';
  if (data.organisation.length < 2) errors.organisation = 'Organisation / company is required';
  if (!data.job_title || data.job_title.length < 2) errors.jobTitle = 'Job title is required';
  if (!REGISTRATION_TYPES.includes(data.registration_type)) errors.registrationType = 'Please choose a registration type';
  return { data, errors };
}

function validateRegistration(body) {
  const errors = {};
  const data = {
    full_name: clean(body.fullName),
    email: clean(body.email).toLowerCase(),
    phone: clean(body.phone, 40),
    organisation: clean(body.organisation),
    job_title: clean(body.jobTitle) || null,
    registration_type: clean(body.registrationType, 40),
    payment_method: clean(body.paymentMethod, 40) || PAYMENT_METHODS[0],
    amount: clean(body.amount, 40) || null,
  };
  if (data.full_name.length < 2) errors.fullName = 'Full name is required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = 'A valid email address is required';
  if (data.phone.replace(/\D/g, '').length < 7) errors.phone = 'A valid phone number is required';
  if (data.organisation.length < 2) errors.organisation = 'Organisation / company is required';
  if (!data.job_title || data.job_title.length < 2) errors.jobTitle = 'Job title is required';
  if (!REGISTRATION_TYPES.includes(data.registration_type)) errors.registrationType = 'Please choose a registration type';
  if (data.payment_method && !PAYMENT_METHODS.includes(data.payment_method)) errors.paymentMethod = 'Invalid payment method';
  // The price is fixed by the registration type, so never store a mismatched amount.
  if (AMOUNT_BY_TYPE[data.registration_type]) data.amount = AMOUNT_BY_TYPE[data.registration_type];
  if (data.amount && !AMOUNTS.includes(data.amount)) errors.amount = 'Invalid amount';

  // Career, business and leadership interests (optional; validated against the question list)
  const rawInterests = body.interests && typeof body.interests === 'object' ? body.interests : {};
  const interests = {};
  for (const q of GALA_QUESTIONS) {
    const v = rawInterests[q.id];
    if (!Array.isArray(v) || v.length === 0) continue;
    const allowed = q.allowOther ? [...q.options, OTHER] : q.options;
    const picked = [...new Set(v.filter((x) => typeof x === 'string' && allowed.includes(x)))];
    if (picked.length > q.max) { errors[`interests.${q.id}`] = `Select up to ${q.max}`; continue; }
    if (picked.length) interests[q.id] = picked;
  }
  const other = clean(body.interestsOther, 200);
  if (other && interests.challenge?.includes(OTHER)) interests.challengeOther = other;
  data.interests = Object.keys(interests).length ? JSON.stringify(interests) : null;
  return { data, errors };
}

// ---------------------------------------------------------------------------
// Auth: single shared password -> HMAC-signed bearer token
// ---------------------------------------------------------------------------
const b64url = (buf) => Buffer.from(buf).toString('base64url');
function sign(payload) {
  const body = b64url(JSON.stringify(payload));
  const mac = createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}
function verify(token) {
  if (typeof token !== 'string') return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    return payload.exp > Date.now() ? payload : null;
  } catch { return null; }
}
function passwordMatches(candidate) {
  const a = Buffer.from(String(candidate ?? '')), b = Buffer.from(ADMIN_PASSWORD);
  return a.length === b.length && timingSafeEqual(a, b);
}
function requireAdmin(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.query.token;
  if (!verify(token)) return res.status(401).json({ success: false, message: 'Unauthorised' });
  next();
}

// ---------------------------------------------------------------------------
// Simple in-memory rate limiter (per IP, sliding window)
// ---------------------------------------------------------------------------
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ success: false, message: 'Too many requests. Please try again shortly.' });
    list.push(now); hits.set(key, list);
    if (hits.size > 10000) hits.clear();
    next();
  };
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
const app = express();
app.set('trust proxy', 'loopback');
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use(['/invite', '/rsvp', '/ask'], express.urlencoded({ extended: false, limit: '8kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'ibbplus-api' }));

app.get('/api/gala/options', (_req, res) =>
  res.json({ registrationTypes: REGISTRATION_TYPES, paymentMethods: PAYMENT_METHODS, amounts: AMOUNTS }));

app.post('/api/gala/registrations', rateLimit({ windowMs: 60_000, max: 10 }), (req, res) => {
  const { data, errors } = validateRegistration(req.body || {});
  if (Object.keys(errors).length) {
    return res.status(400).json({ success: false, message: 'Please correct the highlighted fields.', errors });
  }
  const result = insertStmt.run(
    data.full_name, data.email, data.phone, data.organisation, data.job_title,
    data.registration_type, data.payment_method, data.amount, data.interests,
    req.ip, clean(req.get('user-agent'), 300) || null,
  );
  const id = Number(result.lastInsertRowid);
  const reg = getStmt.get(id);
  console.log(`[gala] registration #${id} ${reg.reference} ${data.email} (${data.registration_type})`);
  res.status(201).json({ success: true, message: 'Registration received', data: { id, reference: reg.reference } });

  // Send the confirmation after responding, so email problems never block a registration.
  sendAndRecord(reg);
});

app.post('/api/admin/login', rateLimit({ windowMs: 15 * 60_000, max: 20 }), (req, res) => {
  if (!passwordMatches(req.body?.password)) {
    return res.status(401).json({ success: false, message: 'Incorrect password' });
  }
  const exp = Date.now() + TOKEN_TTL_MS;
  res.json({ success: true, token: sign({ sub: 'admin', exp, nonce: randomBytes(8).toString('hex') }), expiresAt: exp });
});

app.get('/api/admin/registrations', requireAdmin, (_req, res) => {
  const all = listStmt.all();
  let rows = all;
  const countBy = (key) => rows.reduce((acc, r) => { const k = r[key] || 'Not specified'; acc[k] = (acc[k] || 0) + 1; return acc; }, {});
  const amountValue = (a) => Number(String(a || '').replace(/\D/g, '')) || 0;
  const guests = rows.filter((r) => r.complimentary && !isYouth(r));
  const invited = rows.filter(invitationActive);
  const youth = rows.filter(isYouth);
  rows = rows.filter((r) => !r.complimentary);
  const stats = {
    tableSize: tableSize(),
    tableCapacities: tableCapacities(),
    guests: guests.length,
    youth: {
      places: youthPlaces(),
      applied: youth.length,
      pending: youth.filter((r) => r.youth_status === 'pending').length,
      approved: youth.filter((r) => r.youth_status === 'approved').length,
      declined: youth.filter((r) => r.youth_status === 'declined').length,
    },
    attending: invited.filter((r) => r.rsvp_status === 'attending').length,
    declined: invited.filter((r) => r.rsvp_status === 'declined').length,
    total: rows.length,
    byRegistrationType: countBy('registration_type'),
    byPaymentMethod: countBy('payment_method'),
    byAmount: countBy('amount'),
    expectedRevenueTsh: rows.reduce((sum, r) => sum + amountValue(r.amount), 0),
    paid: rows.filter((r) => r.paid_at).length,
    receivedTsh: rows.filter((r) => r.paid_at).reduce((sum, r) => sum + amountValue(r.amount), 0),
    last7Days: rows.filter((r) => Date.now() - Date.parse(r.created_at) < 7 * 86_400_000).length,
    byQuestion: Object.fromEntries(GALA_QUESTIONS.map((q) => [q.id, {}])),
  };
  for (const r of rows) {
    let parsed = {};
    try { parsed = r.interests ? JSON.parse(r.interests) : {}; } catch { parsed = {}; }
    for (const q of GALA_QUESTIONS) {
      for (const opt of parsed[q.id] || []) stats.byQuestion[q.id][opt] = (stats.byQuestion[q.id][opt] || 0) + 1;
    }
  }
  res.json({ success: true, stats, data: all });
});

app.get('/api/admin/registrations.csv', requireAdmin, (_req, res) => {
  const rows = listStmt.all();
  const base = ['status', 'reference', 'legacy_reference', 'created_at', 'full_name', 'email', 'phone', 'organisation', 'job_title', 'registration_type', 'payment_method', 'amount', 'paid_at', 'invite_status', 'invite_sent_at', 'rsvp_status', 'rsvp_at', 'complimentary', 'guest_source', 'reminder_count', 'reminder_sent_at', 'table_label', 'table_sent_at', 'replaced_from', 'replaced_at', 'youth_status', 'youth_decided_at'];
  const qCols = GALA_QUESTIONS.map((q) => `q${q.number}_${q.id}`);
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rowValues = (r) => {
    let parsed = {};
    try { parsed = r.interests ? JSON.parse(r.interests) : {}; } catch { parsed = {}; }
    const answers = GALA_QUESTIONS.map((q) => {
      const vals = parsed[q.id] || [];
      return vals.map((v) => (v === OTHER && parsed.challengeOther ? `Other: ${parsed.challengeOther}` : v)).join('; ');
    });
    const status = isYouth(r) ? `Youth leader (${r.youth_status})` : r.complimentary ? 'Invited guest' : r.paid_at ? 'Paid' : 'Awaiting payment';
    return [...base.map((c) => (c === 'status' ? status : r[c])), ...answers].map(esc).join(',');
  };
  const csv = [[...base, ...qCols].join(','), ...rows.map(rowValues)].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="iba-registrations-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('﻿' + csv);
});

app.delete('/api/admin/registrations/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ success: false, message: 'Invalid id' });
  const before = getStmt.get(id);
  const { changes } = deleteStmt.run(id);
  if (!changes) return res.status(404).json({ success: false, message: 'Not found' });
  for (const f of [before?.id_file, before?.nida_file]) { if (f) { try { unlinkSync(resolve(ID_DIR, f)); } catch { /* already gone */ } } }
  res.json({ success: true });
});

// Send (or resend) the confirmation email from the dashboard. The three working days
// to pay are counted from today, so a resent email never shows a deadline in the past.
const findRegistration = (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) { res.status(400).json({ success: false, message: 'Invalid id' }); return null; }
  const reg = getStmt.get(id);
  if (!reg) { res.status(404).json({ success: false, message: 'Not found' }); return null; }
  return reg;
};

// Mark a registration as paid and send the invitation.
app.post('/api/admin/registrations/:id/paid', requireAdmin, rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
  const found = findRegistration(req, res); if (!found) return;
  if (found.complimentary) return res.status(409).json({ success: false, message: 'This is an invited guest, so no payment is needed', data: found });
  markPaidStmt.run(new Date().toISOString(), newInviteToken(), found.id);
  const reg = getStmt.get(found.id);
  const r = await sendInvitationAndRecord(reg);
  const row = getStmt.get(found.id);
  if (!r.ok) return res.status(502).json({ success: false, message: `Marked as paid, but the invitation was not sent: ${r.error}`, data: row });
  res.json({ success: true, message: `${reg.reference} marked as paid. Invitation sent to ${reg.email}`, data: row });
});

app.get('/api/admin/guest-link', requireAdmin, (_req, res) =>
  res.json({ success: true, url: GUEST_INVITE_CODE ? `${SITE_URL}/rsvp/${GUEST_INVITE_CODE}` : null }));

// Payment reminders to everyone registered but not yet paid (invited guests excluded).
// Anyone reminded in the last 12 hours is skipped, so a double click never sends twice.
const REMINDER_GAP_MS = 12 * 60 * 60 * 1000;
app.post('/api/admin/reminders', requireAdmin, rateLimit({ windowMs: 60_000, max: 3 }), async (_req, res) => {
  const due = listStmt.all().filter(needsReminder);
  let sent = 0, skipped = 0; const failed = [];
  for (const reg of due) {
    if (reg.reminder_sent_at && Date.now() - Date.parse(reg.reminder_sent_at) < REMINDER_GAP_MS) { skipped++; continue; }
    const r = await sendReminderAndRecord(reg);
    if (r.ok) sent++; else failed.push(`${reg.reference}: ${r.error}`);
    await new Promise((ok) => setTimeout(ok, 600)); // stay under the email provider's rate limit
  }
  const parts = [`Payment reminder sent to ${sent} registrant${sent === 1 ? '' : 's'}`];
  if (skipped) parts.push(`${skipped} skipped (already reminded in the last 12 hours)`);
  if (failed.length) parts.push(`${failed.length} failed: ${failed.join('; ')}`);
  res.status(failed.length && !sent ? 502 : 200).json({ success: !failed.length, message: parts.join('. ') + '.', sent, skipped, failed });
});
app.post('/api/admin/registrations/:id/reminder', requireAdmin, rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  if (!needsReminder(reg)) return res.status(409).json({ success: false, message: 'Only unpaid registrants get payment reminders', data: reg });
  const r = await sendReminderAndRecord(reg);
  const row = getStmt.get(reg.id);
  if (!r.ok) return res.status(502).json({ success: false, message: `Reminder not sent: ${r.error}`, data: row });
  res.json({ success: true, message: `Payment reminder sent to ${reg.email}`, data: row });
});
// Seating: set a guest's table, email everyone their table, or email one guest.
app.put('/api/admin/registrations/:id/table', requireAdmin, rateLimit({ windowMs: 60_000, max: 300 }), (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  const label = normaliseTable(req.body?.table);
  if (label && !needsTable(reg)) return res.status(409).json({ success: false, message: 'Only paid registrants and invited guests who have not declined get a table', data: reg });
  setTableStmt.run(label || null, reg.id);
  res.json({ success: true, data: getStmt.get(reg.id) });
});
app.put('/api/admin/settings/table-size', requireAdmin, rateLimit({ windowMs: 60_000, max: 30 }), (req, res) => {
  const n = Number(req.body?.tableSize);
  if (!Number.isInteger(n) || n < 1 || n > 30) return res.status(400).json({ success: false, message: 'Seats per table must be a whole number from 1 to 30' });
  putSettingStmt.run('table_size', String(n));
  res.json({ success: true, tableSize: n });
});
app.put('/api/admin/settings/table-capacity', requireAdmin, rateLimit({ windowMs: 60_000, max: 120 }), (req, res) => {
  const label = normaliseTable(req.body?.table);
  if (!label) return res.status(400).json({ success: false, message: 'Which table?' });
  const raw = req.body?.capacity;
  const caps = tableCapacities();
  const key = label.toLowerCase();
  if (raw === null || raw === '' || raw === undefined) delete caps[key];
  else {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 30) return res.status(400).json({ success: false, message: 'Seats at a table must be a whole number from 1 to 30' });
    if (!(key in caps) && Object.keys(caps).length >= 500) return res.status(400).json({ success: false, message: 'Too many tables' });
    caps[key] = n;
  }
  putSettingStmt.run('table_capacities', JSON.stringify(caps));
  res.json({ success: true, tableCapacities: caps });
});
// Bulk table emails run in the background (150+ emails outlast the proxy timeout); the dashboard polls the status.
let tableJob = { running: false, total: 0, sent: 0, failed: [], stoppedForQuota: false, startedAt: null, finishedAt: null };
const isQuotaError = (e) => /\b429\b|quota|rate limit/i.test(String(e || ''));
function tableJobMessage() {
  const j = tableJob, parts = [];
  if (j.running) parts.push(`Sending table emails: ${j.sent} of ${j.total} sent so far`);
  else parts.push(`Table email sent to ${j.sent} of ${j.total} guest${j.total === 1 ? '' : 's'}`);
  if (j.stoppedForQuota) parts.push('Stopped because the daily email limit was reached. Press the button again once the limit resets or the plan is upgraded; only the guests not yet emailed will get it');
  else if (j.failed.length) parts.push(`${j.failed.length} failed: ${j.failed.slice(0, 5).join('; ')}${j.failed.length > 5 ? '…' : ''}`);
  return parts.join('. ') + '.';
}
app.post('/api/admin/tables/send', requireAdmin, rateLimit({ windowMs: 60_000, max: 6 }), (_req, res) => {
  if (tableJob.running) return res.status(202).json({ success: true, ...tableJob, message: tableJobMessage() });
  const due = listStmt.all().filter(tableToSend);
  tableJob = { running: due.length > 0, total: due.length, sent: 0, failed: [], stoppedForQuota: false, startedAt: new Date().toISOString(), finishedAt: null };
  if (!due.length) return res.json({ success: true, ...tableJob, message: 'Everyone with a table already has the latest table email.' });
  (async () => {
    try {
      for (const reg of due) {
        const r = await sendTableAndRecord(reg);
        if (r.ok) tableJob.sent++;
        else if (isQuotaError(r.error)) { tableJob.stoppedForQuota = true; tableJob.failed.push(`${reg.reference}: ${r.error}`); break; }
        else tableJob.failed.push(`${reg.reference}: ${r.error}`);
        await new Promise((ok) => setTimeout(ok, 600));
      }
    } catch (err) { tableJob.failed.push(String(err?.message || err)); }
    finally { tableJob.running = false; tableJob.finishedAt = new Date().toISOString(); console.log(`[table] bulk send done: ${tableJobMessage()}`); }
  })();
  res.status(202).json({ success: true, ...tableJob, message: tableJobMessage() });
});
app.get('/api/admin/tables/send-status', requireAdmin, (_req, res) => res.json({ success: true, ...tableJob, message: tableJobMessage() }));
app.post('/api/admin/registrations/:id/table-email', requireAdmin, rateLimit({ windowMs: 60_000, max: 30 }), async (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  if (!needsTable(reg) || !reg.table_label) return res.status(409).json({ success: false, message: 'Give this guest a table first', data: reg });
  const r = await sendTableAndRecord(reg);
  const row = getStmt.get(reg.id);
  if (!r.ok) return res.status(502).json({ success: false, message: `Table email not sent: ${r.error}`, data: row });
  res.json({ success: true, message: `Table ${reg.table_label} sent to ${reg.email}`, data: row });
});
app.get('/api/admin/tables/preview', requireAdmin, (_req, res) => {
  const rows = listStmt.all();
  const sample = rows.find((r) => needsTable(r) && r.table_label) || { id: 0, ref_no: 101, full_name: 'Sample Guest', registration_type: 'Individual', invite_token: 'sample-token-preview-only', table_label: '7' };
  res.set('Cache-Control', 'no-store').type('html').send(buildTableEmail(sample).html);
});

app.get('/api/admin/reminders/preview', requireAdmin, (_req, res) => {
  const sample = listStmt.all().find(needsReminder) || { id: 0, ref_no: 101, full_name: 'Sample Registrant', registration_type: 'Individual', amount: 'Tsh 150,000' };
  res.set('Cache-Control', 'no-store').type('html').send(buildReminderEmail(sample).html);
});

// Add an invited guest (no payment) and email their invitation straight away.
app.post('/api/admin/guests', requireAdmin, rateLimit({ windowMs: 60_000, max: 30 }), async (req, res) => {
  const { data, errors } = validateGuest(req.body || {});
  if (Object.keys(errors).length) return res.status(400).json({ success: false, message: 'Please correct the highlighted fields.', errors });
  const result = insertGuestStmt.run(data.full_name, data.email, data.phone, data.organisation, data.job_title, data.registration_type, newInviteToken(), 'admin', null, null);
  const reg = getStmt.get(Number(result.lastInsertRowid));
  if (req.body?.attending) rsvpStmt.run('attending', new Date().toISOString(), reg.id);
  console.log(`[guest] #${reg.id} ${reg.reference} ${reg.email} invited (${reg.registration_type})`);
  const r = await sendInvitationAndRecord(reg);
  const row = getStmt.get(reg.id);
  if (!r.ok) return res.status(502).json({ success: false, message: `${reg.reference} added, but the invitation was not sent: ${r.error}. Use Resend invitation to try again.`, data: row });
  res.status(201).json({ success: true, message: `${reg.reference} added. Invitation sent to ${reg.email}`, data: row });
});

// Add someone who has already paid (e.g. paid before registering): recorded as paid, invitation sent, no payment email.
const registrantByEmailStmt = db.prepare(`${SELECT_ROW} WHERE complimentary = 0 AND email = ? ORDER BY id DESC LIMIT 1`);
app.post('/api/admin/paid-registrations', requireAdmin, rateLimit({ windowMs: 60_000, max: 30 }), async (req, res) => {
  const { data, errors } = validateGuest(req.body || {});
  if (Object.keys(errors).length) return res.status(400).json({ success: false, message: 'Please correct the highlighted fields.', errors });
  const existing = registrantByEmailStmt.get(data.email);
  if (existing) {
    return res.status(409).json({ success: false, message: `${data.email} is already registered as ${existing.reference}${existing.paid_at ? ' and marked paid' : ''}. ${existing.paid_at ? '' : 'Use Mark as paid on that row instead.'}`.trim(), errors: { email: `Already registered as ${existing.reference}` } });
  }
  const result = insertStmt.run(data.full_name, data.email, data.phone, data.organisation, data.job_title,
    data.registration_type, PAYMENT_METHODS[0], AMOUNT_BY_TYPE[data.registration_type], null, null, 'Added by admin (paid before registering)');
  const id = Number(result.lastInsertRowid);
  const now = new Date().toISOString();
  markPaidStmt.run(now, newInviteToken(), id);
  if (req.body?.attending) rsvpStmt.run('attending', now, id);
  const reg = getStmt.get(id);
  console.log(`[paid] #${id} ${reg.reference} ${reg.email} added as already paid (${reg.registration_type})`);
  const r = await sendInvitationAndRecord(reg);
  const row = getStmt.get(id);
  if (!r.ok) return res.status(502).json({ success: false, message: `${reg.reference} added as paid, but the invitation was not sent: ${r.error}. Use Resend invitation to try again.`, data: row });
  res.status(201).json({ success: true, message: `${reg.reference} added as paid. Invitation sent to ${reg.email}`, data: row });
});

// Edit a person's details. mode 'correct' fixes typos; mode 'replace' hands the seat to a representative:
// the original person is kept on record, the old invitation link stops working and the representative gets a new one.
const updateDetailsStmt = db.prepare(`UPDATE gala_registrations SET full_name = ?, email = ?, phone = ?, organisation = ?, job_title = ? WHERE id = ?`);
const replaceStmt = db.prepare(`UPDATE gala_registrations SET replaced_from = ?, replaced_at = ?, invite_token = COALESCE(?, invite_token),
  invite_status = NULL, invite_sent_at = NULL, table_sent_label = NULL, table_sent_at = NULL, table_status = NULL, table_final_at = NULL,
  rsvp_status = CASE WHEN ? THEN 'attending' ELSE rsvp_status END, rsvp_at = CASE WHEN ? THEN ? ELSE rsvp_at END WHERE id = ?`);
app.put('/api/admin/registrations/:id', requireAdmin, rateLimit({ windowMs: 60_000, max: 60 }), async (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  const body = req.body || {};
  const mode = body.mode === 'replace' ? 'replace' : 'correct';
  const { data, errors } = validateGuest({ ...body, registrationType: reg.registration_type });
  if (Object.keys(errors).length) return res.status(400).json({ success: false, message: 'Please correct the highlighted fields.', errors });
  const invited = invitationActive(reg);
  const now = new Date().toISOString();
  updateDetailsStmt.run(data.full_name, data.email, data.phone, data.organisation, data.job_title, reg.id);
  if (mode === 'replace') {
    const before = `${reg.full_name} <${reg.email}>${reg.phone ? `, ${reg.phone}` : ''}`;
    const history = reg.replaced_from ? `${reg.replaced_from}; then ${before}` : before;
    replaceStmt.run(history.slice(0, 1000), now, invited ? newInviteToken() : null, invited ? 1 : 0, invited ? 1 : 0, now, reg.id);
    console.log(`[replace] registration #${reg.id} ${reg.reference}: ${reg.email} -> ${data.email}`);
  } else {
    console.log(`[edit] registration #${reg.id} ${reg.reference} details corrected`);
  }
  const row = getStmt.get(reg.id);
  const send = invited && (mode === 'replace' || body.sendInvitation);
  if (!send) return res.json({ success: true, message: `${row.reference} updated`, data: row });
  const r = await sendInvitationAndRecord(row);
  const after = getStmt.get(reg.id);
  if (!r.ok) return res.status(502).json({ success: false, message: `${row.reference} updated, but the invitation was not sent: ${r.error}. Use Resend invitation to try again.`, data: after });
  res.json({ success: true, message: mode === 'replace'
    ? `${row.reference} now belongs to ${row.full_name}. A new invitation was sent to ${row.email}; the previous link no longer works.`
    : `${row.reference} updated. Invitation sent to ${row.email}`, data: after });
});

// Record an RSVP on someone's behalf (e.g. they replied by phone). null clears it.
app.post('/api/admin/registrations/:id/rsvp', requireAdmin, rateLimit({ windowMs: 60_000, max: 300 }), (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  if (!invitationActive(reg)) return res.status(409).json({ success: false, message: isYouth(reg) ? 'Approve this Youth Leader first' : 'Mark this registration as paid first', data: reg });
  const response = req.body?.response ?? null;
  if (response !== null && !RSVP_RESPONSES.includes(response)) return res.status(400).json({ success: false, message: 'Invalid response' });
  rsvpStmt.run(response, response ? new Date().toISOString() : null, reg.id);
  console.log(`[rsvp] registration #${reg.id} ${reg.reference} set to ${response || 'no reply'} by admin`);
  res.json({ success: true, data: getStmt.get(reg.id) });
});

// Resend the invitation to a paid registrant or invited guest.
app.post('/api/admin/registrations/:id/invitation', requireAdmin, rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  if (!invitationActive(reg) || !reg.invite_token) return res.status(409).json({ success: false, message: isYouth(reg) ? 'Approve this Youth Leader first' : 'Mark this registration as paid first', data: reg });
  const r = await sendInvitationAndRecord(reg);
  const row = getStmt.get(reg.id);
  if (!r.ok) return res.status(502).json({ success: false, message: `Invitation not sent: ${r.error}`, data: row });
  res.json({ success: true, message: `Invitation sent to ${reg.email}`, data: row });
});

// Undo a payment marked by mistake. The invitation link stops working until marked paid again.
app.post('/api/admin/registrations/:id/unpaid', requireAdmin, (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  if (reg.complimentary) return res.status(409).json({ success: false, message: 'Invited guests have no payment to undo. Delete the guest to withdraw the invitation.', data: reg });
  markUnpaidStmt.run(reg.id);
  console.log(`[invite] registration #${reg.id} ${reg.reference} marked unpaid`);
  res.json({ success: true, message: `${reg.reference} marked as not paid. Its invitation link is now inactive.`, data: getStmt.get(reg.id) });
});

// Public personal invitation page and its QR image (only while the registration is marked paid).
const activeInvite = (token) => {
  if (!isInviteToken(token)) return null;
  const reg = byTokenStmt.get(token);
  return reg && invitationActive(reg) ? reg : null;
};
app.get('/invite/:token', rateLimit({ windowMs: 60_000, max: 60 }), async (req, res) => {
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  const reg = activeInvite(req.params.token);
  if (!reg) return res.status(404).type('html').send(inactiveInvitationPage());
  res.type('html').send(await buildInvitationPage(reg));
});
// RSVP from the invitation page. Works as a plain form post (redirects back) or via fetch (JSON).
app.post('/invite/:token/rsvp', rateLimit({ windowMs: 60_000, max: 20 }), (req, res) => {
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
  const wantsJson = req.is('application/json');
  const reg = activeInvite(req.params.token);
  if (!reg) return wantsJson ? res.status(404).json({ success: false, message: 'This invitation is not active' }) : res.status(404).type('html').send(inactiveInvitationPage());
  const response = String(req.body?.response || '');
  if (!RSVP_RESPONSES.includes(response)) return wantsJson ? res.status(400).json({ success: false, message: 'Invalid response' }) : res.redirect(303, `/invite/${reg.invite_token}`);
  const at = new Date().toISOString();
  rsvpStmt.run(response, at, reg.id);
  console.log(`[rsvp] registration #${reg.id} ${reg.reference} ${response}`);
  if (wantsJson) return res.json({ success: true, rsvp_status: response, rsvp_at: at });
  res.redirect(303, `/invite/${reg.invite_token}?rsvp=${response}#rsvp`);
});
// ---------------------------------------------------------------------------
// Sponsored Youth Leaders: public application with university ID upload, reviewed in the dashboard.
// ---------------------------------------------------------------------------
const idUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: ID_MAX_BYTES, files: 2, fields: 12, fieldSize: 2000 } }).fields([{ name: 'idFile', maxCount: 1 }, { name: 'nidaFile', maxCount: 1 }]);
const youthPlacesLeft = () => Math.max(0, youthPlaces() - youthApprovedCountStmt.get().n);
app.get('/youthleaders', rateLimit({ windowMs: 60_000, max: 60 }), (_req, res) => {
  noIndex(res);
  if (!youthPlacesLeft()) return res.type('html').send(youthFullPage());
  res.type('html').send(youthFormPage({ placesLeft: youthPlacesLeft() }));
});
app.post('/youthleaders', rateLimit({ windowMs: 10 * 60_000, max: 8 }), (req, res) => {
  noIndex(res);
  idUpload(req, res, async (uploadErr) => {
    if (!youthPlacesLeft()) return res.type('html').send(youthFullPage());
    const body = req.body || {};
    if (clean(body.website)) return res.type('html').send(youthReceivedPage(clean(body.email))); // bot trap
    const data = {
      full_name: clean(body.fullName), email: clean(body.email).toLowerCase(), phone: clean(body.phone, 40),
      university: clean(body.university), position: clean(body.position),
    };
    const errors = {};
    if (data.full_name.length < 2) errors.fullName = 'Full name is required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = 'A valid email address is required';
    if (data.phone.replace(/\D/g, '').length < 7) errors.phone = 'A valid phone number is required';
    if (data.university.length < 2) errors.university = 'University is required';
    if (data.position.length < 2) errors.position = 'Your position in the university government is required';
    // Two documents: university ID and NIDA (national ID), compared side by side when reviewing.
    const docs = { idFile: { label: 'your university ID' }, nidaFile: { label: 'your NIDA ID' } };
    for (const [field, doc] of Object.entries(docs)) {
      const file = req.files?.[field]?.[0];
      if (uploadErr) errors[field] = uploadErr.code === 'LIMIT_FILE_SIZE' ? 'A file is larger than 10 MB. Please upload smaller photos or PDFs.' : 'The files could not be uploaded. Please try again.';
      else if (!file) errors[field] = `Please upload ${doc.label}`;
      else if (!(doc.kind = sniffIdFile(file.buffer))) errors[field] = `Please upload a photo (JPG, PNG, WEBP, HEIC) or a PDF of ${doc.label}`;
      doc.file = file;
    }
    const values = { fullName: data.full_name, email: data.email, phone: data.phone, university: data.university, position: data.position };
    if (Object.keys(errors).length) {
      return res.status(400).type('html').send(youthFormPage({ values, errors, message: 'Please check the highlighted fields.', placesLeft: youthPlacesLeft() }));
    }
    if (youthByEmailStmt.get(data.email)) return res.type('html').send(youthAlreadyAppliedPage(data.email));
    const save = (doc) => { const name = `${randomBytes(16).toString('hex')}.${doc.kind.ext}`; writeFileSync(resolve(ID_DIR, name), doc.file.buffer, { mode: 0o600 }); return name; };
    const idName = save(docs.idFile), nidaName = save(docs.nidaFile);
    const result = insertYouthStmt.run(data.full_name, data.email, data.phone, data.university, data.position,
      idName, docs.idFile.kind.mime, nidaName, docs.nidaFile.kind.mime, req.ip, clean(req.get('user-agent'), 300) || null);
    const reg = getStmt.get(Number(result.lastInsertRowid));
    console.log(`[youth] #${reg.id} ${reg.reference} ${reg.email} applied (${data.university})`);
    res.type('html').send(youthReceivedPage(data.email));
    sendYouthReceivedEmail(reg).then((r) => console.log(`[youth] received email #${reg.id} ${r.ok ? 'sent' : `failed: ${r.error}`}`));
  });
});

app.get('/api/admin/registrations/:id/id-document', requireAdmin, (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  const nida = req.query.doc === 'nida';
  const file = nida ? reg.nida_file : reg.id_file;
  if (!file) return res.status(404).json({ success: false, message: nida ? 'No NIDA ID uploaded' : 'No university ID uploaded' });
  const path = resolve(ID_DIR, file);
  if (!path.startsWith(ID_DIR + '/') || !existsSync(path)) return res.status(404).json({ success: false, message: 'File not found' });
  res.set({
    'Content-Type': (nida ? reg.nida_mime : reg.id_mime) || 'application/octet-stream', 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    'Content-Disposition': `inline; filename="${reg.reference}-${nida ? 'nida' : 'university-id'}.${file.split('.').pop()}"`,
  });
  res.send(readFileSync(path));
});
app.post('/api/admin/registrations/:id/youth/approve', requireAdmin, rateLimit({ windowMs: 60_000, max: 60 }), async (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  if (!isYouth(reg)) return res.status(409).json({ success: false, message: 'This is not a Youth Leader application', data: reg });
  if (reg.youth_status === 'approved') return res.json({ success: true, message: `${reg.reference} is already approved`, data: reg });
  if (!youthPlacesLeft()) return res.status(409).json({ success: false, message: `All ${youthPlaces()} sponsored places are already approved. Decline someone first to free a place.`, data: reg });
  const now = new Date().toISOString();
  youthDecisionStmt.run('approved', now, newInviteToken(), 'approved', 'approved', now, reg.id);
  const row = getStmt.get(reg.id);
  console.log(`[youth] #${reg.id} ${reg.reference} approved`);
  const r = await sendInvitationAndRecord(row);
  const after = getStmt.get(reg.id);
  if (!r.ok) return res.status(502).json({ success: false, message: `${reg.reference} approved, but the invitation was not sent: ${r.error}. Use Resend invitation to try again.`, data: after });
  res.json({ success: true, message: `${reg.reference} approved. Invitation sent to ${reg.email}. ${youthPlacesLeft()} sponsored place${youthPlacesLeft() === 1 ? '' : 's'} left.`, data: after });
});
app.post('/api/admin/registrations/:id/youth/decline', requireAdmin, rateLimit({ windowMs: 60_000, max: 60 }), async (req, res) => {
  const reg = findRegistration(req, res); if (!reg) return;
  if (!isYouth(reg)) return res.status(409).json({ success: false, message: 'This is not a Youth Leader application', data: reg });
  const now = new Date().toISOString();
  youthDecisionStmt.run('declined', now, null, 'declined', 'declined', now, reg.id);
  console.log(`[youth] #${reg.id} ${reg.reference} declined${reg.youth_status === 'approved' ? ' (was approved; invitation link now inactive)' : ''}`);
  const notify = req.body?.notify !== false;
  const r = notify ? await sendYouthDeclinedEmail(reg) : { ok: true };
  const row = getStmt.get(reg.id);
  if (!r.ok) return res.status(502).json({ success: false, message: `${reg.reference} declined, but the email was not sent: ${r.error}`, data: row });
  res.json({ success: true, message: `${reg.reference} declined${notify ? `. ${reg.email} has been told.` : '.'}`, data: row });
});

// Self-service guest link: details + RSVP, then straight to the personal invitation page.
const guestCodeOk = (code) => {
  if (!GUEST_INVITE_CODE || typeof code !== 'string') return false;
  const a = Buffer.from(code), b = Buffer.from(GUEST_INVITE_CODE);
  return a.length === b.length && timingSafeEqual(a, b);
};
const noIndex = (res) => res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
app.get('/rsvp/:code', rateLimit({ windowMs: 60_000, max: 60 }), (req, res) => {
  noIndex(res);
  if (!guestCodeOk(req.params.code)) return res.status(404).type('html').send(guestLinkInactivePage());
  res.type('html').send(guestFormPage({ action: `/rsvp/${req.params.code}` }));
});
app.post('/rsvp/:code', rateLimit({ windowMs: 10 * 60_000, max: 10 }), async (req, res) => {
  noIndex(res);
  if (!guestCodeOk(req.params.code)) return res.status(404).type('html').send(guestLinkInactivePage());
  const body = req.body || {};
  const action = `/rsvp/${req.params.code}`;
  if (clean(body.website)) return res.type('html').send(guestAlreadyListedPage(clean(body.email))); // bot trap
  const { data, errors } = validateGuest({ ...body, registrationType: 'Individual' });
  const response = String(body.response || '');
  if (!RSVP_RESPONSES.includes(response)) errors.response = 'Please choose whether you will attend';
  if (Object.keys(errors).length) {
    return res.status(400).type('html').send(guestFormPage({ action, values: { ...body }, errors, message: 'Please check the highlighted fields.' }));
  }
  const existing = guestByEmailStmt.get(data.email);
  if (existing) {
    // Never reveal someone's invitation link on this public page; email it to the address instead.
    const reg = getStmt.get(existing.id);
    console.log(`[guest] link signup for existing guest #${reg.id} ${reg.reference}, invitation re-sent`);
    sendInvitationAndRecord(reg);
    return res.type('html').send(guestAlreadyListedPage(data.email));
  }
  const result = insertGuestStmt.run(data.full_name, data.email, data.phone, data.organisation, data.job_title, 'Individual',
    newInviteToken(), 'link', req.ip, clean(req.get('user-agent'), 300) || null);
  const id = Number(result.lastInsertRowid);
  rsvpStmt.run(response, new Date().toISOString(), id);
  const reg = getStmt.get(id);
  console.log(`[guest] #${id} ${reg.reference} ${reg.email} signed up via guest link (${response})`);
  sendInvitationAndRecord(reg); // email in the background; the page opens straight away
  res.redirect(303, `/invite/${reg.invite_token}?rsvp=${response}#rsvp`);
});

app.get('/invite/:token/qr.png', rateLimit({ windowMs: 60_000, max: 60 }), async (req, res) => {
  const reg = activeInvite(req.params.token);
  if (!reg) return res.status(404).end();
  res.set({ 'Cache-Control': 'private, max-age=3600', 'X-Robots-Tag': 'noindex' });
  res.type('png').send(await qrPng(reg.invite_token));
});

app.post('/api/admin/registrations/:id/email', requireAdmin, rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ success: false, message: 'Invalid id' });
  const reg = getStmt.get(id);
  if (!reg) return res.status(404).json({ success: false, message: 'Not found' });
  if (reg.complimentary) return res.status(409).json({ success: false, message: 'Invited guests do not get the payment email. Use Resend invitation instead.', data: reg });
  const r = await sendAndRecord({ ...reg, created_at: new Date().toISOString() },
    { idempotencyKey: `iba-registration-${id}-manual-${Date.now()}` });
  const row = getStmt.get(id);
  if (!r.ok) return res.status(502).json({ success: false, message: `Email not sent: ${r.error}`, data: row });
  res.json({ success: true, message: `Email sent to ${reg.email}`, data: row });
});

// ---------------------------------------------------------------------------
// Questions from the tables (the same QR code on every table -> /ask -> venue screens at /screen).
// Anonymous: no name, organisation, table or IP address is stored with a question.
// ---------------------------------------------------------------------------
db.exec(`CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, table_label TEXT NOT NULL, question TEXT NOT NULL, name TEXT, organisation TEXT,
  hidden INTEGER NOT NULL DEFAULT 0, ip TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))`);
const addQuestionStmt = db.prepare(`INSERT INTO questions (table_label, question) VALUES ('', ?)`);
const visibleQuestionsStmt = db.prepare(`SELECT id, question, created_at FROM questions WHERE hidden = 0 ORDER BY id DESC LIMIT 20`);
const allVisibleQuestionsStmt = db.prepare(`SELECT id, question, created_at FROM questions WHERE hidden = 0 ORDER BY id DESC LIMIT 1000`);
const allQuestionsStmt = db.prepare(`SELECT id, question, hidden, created_at FROM questions ORDER BY id DESC`);
const hideQuestionStmt = db.prepare(`UPDATE questions SET hidden = ? WHERE id = ?`);
const noStore = (res) => res.set('Cache-Control', 'no-store');
/** Tables in the seating plan, in natural order (1, 2, 10, MCL…). */
const seatingTables = () => [...new Set(listStmt.all().filter((r) => needsTable(r) && r.table_label).map((r) => r.table_label))]
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

const askLimit = rateLimit({ windowMs: 60_000, max: 120 });
const postQuestion = (req, res) => {
  noStore(res).type('html');
  if (req.body?.website) return res.send(askThanksPage(String(req.body.question || ''))); // bot trap
  const { values, errors } = validateQuestion(req.body);
  if (Object.keys(errors).length) return res.status(422).send(askPage({ values, errors }));
  addQuestionStmt.run(values.question);
  console.log(`[ask] ${values.question.slice(0, 80)}`);
  res.send(askThanksPage(values.question));
};
app.get('/ask', askLimit, (_req, res) => noStore(res).type('html').send(askPage()));
app.post('/ask', rateLimit({ windowMs: 60_000, max: 40 }), postQuestion);
// Older per-table links (/ask/5) now open the same anonymous page.
app.get('/ask/:table', askLimit, (_req, res) => res.redirect(301, '/ask'));
app.post('/ask/:table', rateLimit({ windowMs: 60_000, max: 40 }), postQuestion);
// /screen (and /screen?all) lists every question on one page; /screen?latest shows only the newest question large.
app.get('/screen', (req, res) => noStore(res).type('html').send(req.query.latest !== undefined ? screenPage() : allQuestionsPage()));
app.get('/api/questions', rateLimit({ windowMs: 60_000, max: 120 }), (req, res) =>
  noStore(res).json({ success: true, data: (req.query.all ? allVisibleQuestionsStmt : visibleQuestionsStmt).all() }));
app.get('/api/admin/questions', requireAdmin, (_req, res) => noStore(res).json({ success: true, data: allQuestionsStmt.all() }));
app.post('/api/admin/questions/:id/hidden', requireAdmin, rateLimit({ windowMs: 60_000, max: 300 }), (req, res) => {
  const id = Number(req.params.id);
  const r = hideQuestionStmt.run(req.body?.hidden ? 1 : 0, id);
  if (!r.changes) return res.status(404).json({ success: false, message: 'Question not found' });
  res.json({ success: true });
});
const deleteQuestionStmt = db.prepare(`DELETE FROM questions WHERE id = ?`);
app.delete('/api/admin/questions/:id', requireAdmin, rateLimit({ windowMs: 60_000, max: 300 }), (req, res) => {
  const r = deleteQuestionStmt.run(Number(req.params.id));
  if (!r.changes) return res.status(404).json({ success: false, message: 'Question not found' });
  console.log(`[ask] question ${req.params.id} deleted by admin`);
  res.json({ success: true });
});
app.get('/api/admin/qr-tables', requireAdmin, (_req, res) => res.json({ success: true, tables: seatingTables() }));
app.get('/api/admin/qr-sheet', requireAdmin, async (_req, res) => {
  noStore(res).type('html').send(await qrSheetPage());
});

// ---------------------------------------------------------------------------
// Website feedback (ibbplus.com/feedback): saved here and emailed to the Secretariat.
// ---------------------------------------------------------------------------
db.exec(`CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, type TEXT NOT NULL, message TEXT NOT NULL,
  emailed_at TEXT, email_error TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))`);
const addFeedbackStmt = db.prepare(`INSERT INTO feedback (name, email, type, message) VALUES (?, ?, ?, ?) RETURNING *`);
const feedbackEmailedStmt = db.prepare(`UPDATE feedback SET emailed_at = ?, email_error = ? WHERE id = ?`);
const allFeedbackStmt = db.prepare(`SELECT * FROM feedback ORDER BY id DESC`);
const deleteFeedbackStmt = db.prepare(`DELETE FROM feedback WHERE id = ?`);

app.post('/api/feedback', rateLimit({ windowMs: 10 * 60_000, max: 10 }), async (req, res) => {
  if (req.body?.website) return res.json({ success: true, message: 'Thank you for your feedback.' }); // bot trap
  const { values, errors } = validateFeedback(req.body);
  if (Object.keys(errors).length) return res.status(422).json({ success: false, message: Object.values(errors)[0], errors });
  const fb = addFeedbackStmt.get(values.name, values.email, values.type, values.message);
  const sent = await sendFeedbackEmail(fb);
  feedbackEmailedStmt.run(sent.ok ? new Date().toISOString() : null, sent.ok ? null : sent.error, fb.id);
  if (!sent.ok) console.warn(`[feedback] ${fb.id} saved but email failed: ${sent.error}`);
  res.status(201).json({ success: true, message: 'Thank you for your feedback! We truly appreciate you taking the time to share your thoughts with us.' });
});
app.get('/api/admin/feedback', requireAdmin, (_req, res) => noStore(res).json({ success: true, data: allFeedbackStmt.all() }));
app.delete('/api/admin/feedback/:id', requireAdmin, (req, res) => {
  const r = deleteFeedbackStmt.run(Number(req.params.id));
  if (!r.changes) return res.status(404).json({ success: false, message: 'Feedback not found' });
  res.json({ success: true });
});
app.get('/api/admin/feedback.csv', requireAdmin, (_req, res) => {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cols = ['created_at', 'name', 'email', 'type', 'message', 'emailed_at'];
  const csv = [cols.join(','), ...allFeedbackStmt.all().map((f) => cols.map((c) => (c === 'type' ? FEEDBACK_TYPES[f.type] || f.type : f[c])).map(esc).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ibb-feedback-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\ufeff' + csv);
});

// ---------------------------------------------------------------------------
// IBB+ Community sign-ups (ibbplus.com/community) and the post-event thank-you email.
// ---------------------------------------------------------------------------
db.exec(`CREATE TABLE IF NOT EXISTS community_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL, organisation TEXT NOT NULL,
  role TEXT NOT NULL, interests TEXT, registration_id INTEGER, emailed_at TEXT, email_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), updated_at TEXT)`);
const findMemberStmt = db.prepare(`SELECT id FROM community_members WHERE email = ?`);
const upsertMemberStmt = db.prepare(`INSERT INTO community_members (name, email, phone, organisation, role, interests, registration_id)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
  ON CONFLICT(email) DO UPDATE SET name = ?1, phone = ?3, organisation = ?4, role = ?5, interests = ?6,
    registration_id = COALESCE(?7, registration_id), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  RETURNING *`);
const memberEmailedStmt = db.prepare(`UPDATE community_members SET emailed_at = ?, email_error = ? WHERE id = ?`);
const allMembersStmt = db.prepare(`SELECT * FROM community_members ORDER BY COALESCE(updated_at, created_at) DESC, id DESC`);
const deleteMemberStmt = db.prepare(`DELETE FROM community_members WHERE id = ?`);

// Fills in the community and feedback forms for guests who open them from their personal email link.
app.get('/api/guest-prefill', rateLimit({ windowMs: 60_000, max: 60 }), (req, res) => {
  const reg = activeInvite(String(req.query.t || ''));
  if (!reg) return res.status(404).json({ success: false, message: 'Not found' });
  noStore(res).json({ success: true, data: { name: reg.full_name, email: reg.email, phone: reg.phone || '', organisation: reg.organisation || '', role: reg.job_title || '' } });
});
app.post('/api/community', rateLimit({ windowMs: 10 * 60_000, max: 10 }), async (req, res) => {
  if (req.body?.website) return res.json({ success: true }); // bot trap
  const { values, errors } = validateCommunity(req.body);
  if (Object.keys(errors).length) return res.status(422).json({ success: false, message: Object.values(errors)[0], errors });
  const reg = req.body?.t ? activeInvite(String(req.body.t)) : null;
  const existed = Boolean(findMemberStmt.get(values.email));
  const m = upsertMemberStmt.get(values.name, values.email, values.phone, values.organisation, values.role, values.interests || null, reg?.id ?? null);
  const sent = await sendCommunityEmail(m, { updated: existed });
  memberEmailedStmt.run(sent.ok ? new Date().toISOString() : null, sent.ok ? null : sent.error, m.id);
  if (!sent.ok) console.warn(`[community] ${m.id} saved but email failed: ${sent.error}`);
  res.status(201).json({ success: true, updated: existed });
});
app.get('/api/admin/community', requireAdmin, (_req, res) => noStore(res).json({ success: true, data: allMembersStmt.all() }));
app.delete('/api/admin/community/:id', requireAdmin, (req, res) => {
  const r = deleteMemberStmt.run(Number(req.params.id));
  if (!r.changes) return res.status(404).json({ success: false, message: 'Not found' });
  res.json({ success: true });
});
app.get('/api/admin/community.csv', requireAdmin, (_req, res) => {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cols = ['created_at', 'updated_at', 'name', 'email', 'phone', 'organisation', 'role', 'interests'];
  const csv = [cols.join(','), ...allMembersStmt.all().map((m) => cols.map((c) => esc(m[c])).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ibb-community-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\ufeff' + csv);
});

// Thank-you email: everyone whose invitation was live and who did not decline, once each.
const thanksDue = (r) => invitationActive(r) && r.rsvp_status !== 'declined' && r.email && !r.thanks_sent_at;
const thanksStmt = db.prepare(`UPDATE gala_registrations SET thanks_sent_at = ?, thanks_status = ? WHERE id = ?`);
let thanksJob = { running: false, total: 0, sent: 0, failed: [], stoppedForQuota: false, startedAt: null, finishedAt: null };
function thanksJobMessage() {
  const j = thanksJob, parts = [];
  if (j.running) parts.push(`Sending thank-you emails: ${j.sent} of ${j.total} sent so far`);
  else parts.push(`Thank-you email sent to ${j.sent} of ${j.total} guest${j.total === 1 ? '' : 's'}`);
  if (j.stoppedForQuota) parts.push('Stopped because the daily email limit was reached. Press the button again once the limit resets or the plan is upgraded; only guests not yet emailed will get it');
  else if (j.failed.length) parts.push(`${j.failed.length} failed: ${j.failed.slice(0, 5).join('; ')}${j.failed.length > 5 ? '…' : ''}`);
  return parts.join('. ') + '.';
}
app.post('/api/admin/thanks/send', requireAdmin, rateLimit({ windowMs: 60_000, max: 6 }), (_req, res) => {
  if (thanksJob.running) return res.status(202).json({ success: true, ...thanksJob, message: thanksJobMessage() });
  const due = listStmt.all().filter(thanksDue);
  thanksJob = { running: due.length > 0, total: due.length, sent: 0, failed: [], stoppedForQuota: false, startedAt: new Date().toISOString(), finishedAt: null };
  if (!due.length) return res.json({ success: true, ...thanksJob, message: 'Everyone has already been sent the thank-you email.' });
  (async () => {
    try {
      for (const reg of due) {
        if (getStmt.get(reg.id)?.thanks_sent_at) continue;
        const r = await sendThankYouEmail(reg);
        thanksStmt.run(r.ok ? new Date().toISOString() : null, r.ok ? 'sent' : `failed: ${r.error}`.slice(0, 300), reg.id);
        if (r.ok) thanksJob.sent++;
        else if (isQuotaError(r.error)) { thanksJob.stoppedForQuota = true; thanksJob.failed.push(`${reg.reference}: ${r.error}`); break; }
        else thanksJob.failed.push(`${reg.reference}: ${r.error}`);
        await new Promise((ok) => setTimeout(ok, 600));
      }
    } catch (err) { thanksJob.failed.push(String(err?.message || err)); }
    finally { thanksJob.running = false; thanksJob.finishedAt = new Date().toISOString(); console.log(`[thanks] bulk send done: ${thanksJobMessage()}`); }
  })();
  res.status(202).json({ success: true, ...thanksJob, message: thanksJobMessage() });
});
app.get('/api/admin/thanks/send-status', requireAdmin, (_req, res) => res.json({ success: true, ...thanksJob, message: thanksJobMessage() }));
app.get('/api/admin/thanks/preview', requireAdmin, (_req, res) => {
  const sample = listStmt.all().find((r) => invitationActive(r) && r.rsvp_status !== 'declined') || { id: 0, full_name: 'Sample Guest', invite_token: '' };
  noStore(res).type('html').send(buildThankYouEmail(sample).html);
});

app.use('/api', (_req, res) => res.status(404).json({ success: false, message: 'Not found' }));
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ success: false, message: 'Invalid JSON' });
  console.error(err);
  res.status(500).json({ success: false, message: 'Server error' });
});

app.listen(PORT, '127.0.0.1', () => console.log(`ibbplus-api listening on http://127.0.0.1:${PORT} (db: ${DB_PATH})`));
