import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ElementType, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Container } from '../common/Container';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, LogOut, RefreshCw, Download, Search, Trash2, Loader2, Users, AlertCircle, Mail, MailCheck, MailX, CheckCircle2, BadgeCheck, Clock, Undo2, Send, UserPlus, X, Gift, Copy, Link2, BellRing, ExternalLink, Armchair, Check, Pencil, UserCog, GraduationCap, IdCard, XCircle, MessageSquareText, QrCode, Monitor, Eye, EyeOff, Inbox, HeartHandshake } from 'lucide-react';
import { adminApi, adminAuth, ApiError, type GalaRegistration, type GalaStats, type GuestInput, type TableQuestion, type SiteFeedback, type CommunityMember } from '@/services/galaApi';
import { GALA_QUESTIONS, OTHER, parseInterests } from '@/data/galaQuestions';
import { ChevronDown, ChevronUp } from 'lucide-react';

const fmtTsh = (n: number) => `Tsh ${n.toLocaleString('en-US')}`;
const fmtDate = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' });

function LoginCard({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await adminAuth.login(password); onSuccess(); }
    catch (err) { setError((err as ApiError).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="max-w-md mx-auto bg-white p-8 rounded-sm border border-stone shadow-sm">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 bg-navy rounded-full flex items-center justify-center"><Lock className="h-6 w-6 text-white" /></div>
        <div>
          <h1 className="font-display text-2xl font-semibold text-navy">IBA Dashboard</h1>
          <p className="text-sm text-ink-muted">Enter the admin password to continue.</p>
        </div>
      </div>
      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-600 text-sm">
          <AlertCircle className="h-4 w-4" />{error}
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="admin-password" className="field-label">Password</Label>
          <Input id="admin-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password"
            className="field" />
        </div>
        <Button type="submit" disabled={busy || !password} className="btn-primary w-full py-3">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Sign in'}
        </Button>
      </form>
    </div>
  );
}

/** Paid registrants and invited guests get a table unless they declined (same rule as the server). */
const isYouth = (r: GalaRegistration) => r.category === 'youth';
/** Invitation is live: paid or invited, and (for Youth Leaders) approved. Same rule as the server. */
const invitationActive = (r: GalaRegistration) => (!!r.paid_at || !!r.complimentary) && (!isYouth(r) || r.youth_status === 'approved');
const needsTable = (r: GalaRegistration) => invitationActive(r) && r.rsvp_status !== 'declined';
/** Same clean-up the server applies, so "Table 5" and "5" are the same table. */
const normaliseTable = (v: string) => v.trim().replace(/^table\s*[:#-]?\s*/i, '').replace(/\s+/g, ' ').slice(0, 30);
const tableKey = (v: string | null | undefined) => normaliseTable(v || '').toLowerCase();
const isCorporate = (r: GalaRegistration) => r.registration_type === 'Corporate Table';
/** Seats one row takes: a corporate table booking fills a whole table. */
const seatsFor = (r: GalaRegistration, size: number) => (isCorporate(r) ? size : 1);
type SeatTable = { key: string; label: string; people: GalaRegistration[]; seats: number; cap: number; custom: boolean };
/** Where a table stands: tells the dashboard who's seated where and which tables are too full. */
type Seating = { size: number; capOf: (key: string) => number; tables: SeatTable[]; byKey: Map<string, SeatTable>; over: SeatTable[]; unassigned: GalaRegistration[] };
function buildSeating(rows: GalaRegistration[], size: number, caps: Record<string, number>): Seating {
  const capOf = (key: string) => caps[key] ?? size;
  const byKey = new Map<string, SeatTable>();
  for (const r of rows) {
    if (!needsTable(r) || !r.table_label) continue;
    const key = tableKey(r.table_label);
    const t = byKey.get(key) ?? { key, label: r.table_label, people: [], seats: 0, cap: capOf(key), custom: key in caps };
    t.people.push(r); t.seats += seatsFor(r, t.cap); byKey.set(key, t);
  }
  const tables = [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  for (const t of tables) t.people.sort((a, b) => a.full_name.localeCompare(b.full_name));
  return { size, capOf, tables, byKey, over: tables.filter((t) => t.seats > t.cap), unassigned: rows.filter((r) => needsTable(r) && !r.table_label) };
}
/** Has the final table email for their current table (same rule as the server). */
const hasFinalTable = (r: GalaRegistration) => !!r.table_label && r.table_sent_label === r.table_label && !!r.table_final_at;
const tableToSend = (r: GalaRegistration) => needsTable(r) && !!r.table_label && !hasFinalTable(r);

/** Which status view a row belongs to. */
function matchesStatus(r: GalaRegistration, f: 'all' | 'registered' | 'unpaid' | 'paid' | 'guests' | 'youth' | 'attending' | 'notable') {
  switch (f) {
    case 'registered': return !r.complimentary;
    case 'unpaid': return !r.paid_at && !r.complimentary;
    case 'paid': return !!r.paid_at && !r.complimentary;
    case 'guests': return !!r.complimentary && !isYouth(r);
    case 'youth': return isYouth(r);
    case 'notable': return needsTable(r) && !r.table_label;
    case 'attending': return invitationActive(r) && r.rsvp_status === 'attending';
    default: return true;
  }
}

const TONES = { navy: 'bg-sand text-navy', amber: 'bg-amber-50 text-amber-800', green: 'bg-green-50 text-green-700' } as const;
function StatusTile({ icon: Icon, label, value, sub, active, onClick, tone = 'navy', action }: {
  icon: ElementType; label: string; value: number; sub?: string; active: boolean; onClick: () => void;
  tone?: keyof typeof TONES; action?: { label: string; onClick: () => void };
}) {
  return (
    <div role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      aria-pressed={active} title={`Show ${label.toLowerCase()}`}
      className={`cursor-pointer bg-white p-5 rounded-sm border text-left transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy ${active ? 'border-navy ring-1 ring-navy' : 'border-stone'}`}>
      <div className="flex items-center gap-3 mb-2">
        <div className={`w-9 h-9 rounded-full flex items-center justify-center ${TONES[tone]}`}><Icon className="h-4 w-4" /></div>
        <span className="text-sm text-ink-muted">{label}</span>
      </div>
      <div className="font-display text-3xl font-semibold tabular-nums text-navy">{value}</div>
      {sub && <div className="text-xs text-ink-muted mt-1">{sub}</div>}
      {action && (
        <button type="button" onClick={(e) => { e.stopPropagation(); action.onClick(); }}
          className="mt-3 inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100">
          <BellRing className="h-3.5 w-3.5" />{action.label}
        </button>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const [signedIn, setSignedIn] = useState(adminAuth.isSignedIn());
  const [rows, setRows] = useState<GalaRegistration[]>([]);
  const [stats, setStats] = useState<GalaStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  type StatusFilter = 'all' | 'registered' | 'unpaid' | 'paid' | 'guests' | 'youth' | 'attending' | 'notable';
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [showInterests, setShowInterests] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<number | null>(null);
  const [sendingEmail, setSendingEmail] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  type PayAction = 'paid' | 'invite' | 'unpaid' | 'remind' | 'approve' | 'decline';
  const [pendingPay, setPendingPay] = useState<{ id: number; action: PayAction } | null>(null);
  const [busyPay, setBusyPay] = useState<number | null>(null);

  const [showGuestForm, setShowGuestForm] = useState(false);
  const [showReminder, setShowReminder] = useState(false);
  const [showTables, setShowTables] = useState(false);
  const [sendingTables, setSendingTables] = useState(false);
  const [showSeating, setShowSeating] = useState(true);
  const [showQuestions, setShowQuestions] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showCommunity, setShowCommunity] = useState(false);
  const [showThanks, setShowThanks] = useState(false);
  const [sendingThanks, setSendingThanks] = useState(false);
  const thanksDue = useMemo(() => rows.filter((r) => needsTable(r) && !r.thanks_sent_at).length, [rows]);
  const thanksSent = useMemo(() => rows.filter((r) => r.thanks_sent_at).length, [rows]);
  const sendThanks = async () => {
    setSendingThanks(true); setError(null); setNotice(null);
    try {
      let job = await adminApi.sendThanks();
      setNotice(job.message);
      while (job.running) {
        await new Promise((ok) => setTimeout(ok, 4000));
        job = await adminApi.thanksSendStatus();
        setNotice(job.message);
      }
      if (job.stoppedForQuota || job.failed.length) { setNotice(null); setError(job.message); }
      setShowThanks(false);
    }
    catch (err) { const e = err as ApiError; if (e.status === 401) setSignedIn(false); else setError(e.message); }
    finally { setSendingThanks(false); await load(); }
  };
  const updateRow = (row: GalaRegistration) => setRows((prev) => prev.map((x) => (x.id === row.id ? row : x)));
  const sendTables = async () => {
    setSendingTables(true); setError(null); setNotice(null);
    try {
      let job = await adminApi.sendTables();
      setNotice(job.message); setShowTables(false);
      // The server sends in the background; follow its progress until it finishes.
      while (job.running) {
        await new Promise((ok) => setTimeout(ok, 4000));
        job = await adminApi.tableSendStatus();
        setNotice(job.message);
      }
      if (job.stoppedForQuota || job.failed.length) { setNotice(null); setError(job.message); }
    }
    catch (err) { const e = err as ApiError; if (e.status === 401) setSignedIn(false); else setError(e.message); }
    finally { setSendingTables(false); await load(); }
  };
  const [sendingReminders, setSendingReminders] = useState(false);
  const unpaid = useMemo(() => rows.filter((r) => !r.paid_at && !r.complimentary), [rows]);
  const sendReminders = async () => {
    setSendingReminders(true); setError(null); setNotice(null);
    try { const res = await adminApi.sendReminders(); setNotice(res.message); setShowReminder(false); }
    catch (err) { const e = err as ApiError; if (e.status === 401) setSignedIn(false); else setError(e.message); }
    finally { setSendingReminders(false); await load(); }
  };

  useEffect(() => { document.title = 'IBA Registrations | Admin | IBB+'; }, []);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await adminApi.list();
      setRows(res.data); setStats(res.stats);
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 401) setSignedIn(false);
      else setError(e.message);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);

  const signOut = () => { adminAuth.clear(); setSignedIn(false); setRows([]); setStats(null); };

  const remove = async (id: number) => {
    try { await adminApi.remove(id); setPendingDelete(null); setError(null); setNotice('Registration deleted.'); await load(); }
    catch (err) { setError((err as ApiError).message); }
  };

  const sendEmail = async (id: number) => {
    setSendingEmail(id); setPendingEmail(null); setError(null); setNotice(null);
    try {
      const res = await adminApi.sendEmail(id);
      setRows((prev) => prev.map((r) => (r.id === id ? res.data : r)));
      setNotice(res.message);
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 401) setSignedIn(false);
      else { setError(e.message); await load(); }
    } finally { setSendingEmail(null); }
  };

  const runPayAction = async (id: number, action: PayAction) => {
    setBusyPay(id); setPendingPay(null); setError(null); setNotice(null);
    try {
      const call = { paid: adminApi.markPaid, invite: adminApi.sendInvitation, remind: adminApi.sendReminder, unpaid: adminApi.markUnpaid, approve: adminApi.approveYouth, decline: adminApi.declineYouth }[action];
      const res = await call(id);
      setNotice(res.message);
      await load();
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 401) setSignedIn(false);
      else { setError(e.message); await load(); }
    } finally { setBusyPay(null); }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) =>
      (typeFilter === 'All' || r.registration_type === typeFilter) &&
      matchesStatus(r, statusFilter) &&
      (!q || [r.reference, r.legacy_reference, r.full_name, r.email, r.phone, r.organisation, r.job_title, r.payment_method, r.amount, r.interests].some((v) => (v || '').toLowerCase().includes(q))),
    );
  }, [rows, query, typeFilter, statusFilter]);

  const counts = useMemo(() => {
    const registered = rows.filter((r) => !r.complimentary);
    const invited = rows.filter(invitationActive);
    return {
      all: rows.length,
      registered: registered.length,
      individual: registered.filter((r) => r.registration_type === 'Individual').length,
      corporate: registered.filter((r) => r.registration_type === 'Corporate Table').length,
      unpaid: rows.filter((r) => matchesStatus(r, 'unpaid')).length,
      neverReminded: rows.filter((r) => matchesStatus(r, 'unpaid') && !r.reminder_sent_at).length,
      paid: rows.filter((r) => matchesStatus(r, 'paid')).length,
      guests: rows.filter((r) => matchesStatus(r, 'guests')).length,
      guestsViaLink: rows.filter((r) => r.complimentary && !isYouth(r) && r.guest_source === 'link').length,
      youth: rows.filter(isYouth).length,
      youthPending: rows.filter((r) => isYouth(r) && r.youth_status === 'pending').length,
      youthApproved: rows.filter((r) => isYouth(r) && r.youth_status === 'approved').length,
      attending: invited.filter((r) => r.rsvp_status === 'attending').length,
      declined: invited.filter((r) => r.rsvp_status === 'declined').length,
      noReply: invited.filter((r) => !r.rsvp_status).length,
      seated: rows.filter((r) => needsTable(r)).length,
      withTable: rows.filter((r) => needsTable(r) && r.table_label).length,
      noTable: rows.filter((r) => matchesStatus(r, 'notable')).length,
      tableReady: rows.filter(tableToSend).length,
      tableSent: rows.filter((r) => needsTable(r) && hasFinalTable(r)).length,
    };
  }, [rows]);
  const seating = useMemo(() => buildSeating(rows, stats?.tableSize ?? 8, stats?.tableCapacities ?? {}), [rows, stats?.tableSize, stats?.tableCapacities]);
  const saveTableCapacity = async (table: string, capacity: number | null) => {
    const res = await adminApi.setTableCapacity(table, capacity);
    setStats((s) => (s ? { ...s, tableCapacities: res.tableCapacities } : s));
  };
  const saveTableSize = async (n: number) => {
    const res = await adminApi.setTableSize(n);
    setStats((s) => (s ? { ...s, tableSize: res.tableSize } : s));
  };
  const openSeating = () => {
    setShowTables(true); setShowSeating(true); setShowReminder(false); setShowGuestForm(false);
    setTimeout(() => document.getElementById('seating-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  const showStatus = (f: StatusFilter) => {
    setStatusFilter(f); setTypeFilter('All');
    document.getElementById('registrations-table')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (!signedIn) {
    return (
      <main className="min-h-screen bg-ivory text-ink">
        <Container className="py-24 px-4"><LoginCard onSuccess={() => setSignedIn(true)} /></Container>
      </main>
    );
  }


  return (
    <main className="min-h-screen bg-ivory text-ink">
      <Container className="py-12 px-4">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display text-3xl font-semibold text-navy">IBA Registrations</h1>
            <p className="text-ink-muted text-sm">Impact Business Awards sign-ups submitted on ibbplus.com</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowQuestions((v) => !v)} className="btn-outline">
              <MessageSquareText className="h-4 w-4 mr-2" />Questions
            </Button>
            <Button variant="outline" onClick={() => setShowFeedback((v) => !v)} className="btn-outline">
              <Inbox className="h-4 w-4 mr-2" />Feedback
            </Button>
            <Button variant="outline" onClick={() => setShowCommunity((v) => !v)} className="btn-outline">
              <Users className="h-4 w-4 mr-2" />Community
            </Button>
            <Button variant="outline" onClick={() => setShowThanks((v) => !v)} className="btn-outline">
              <HeartHandshake className="h-4 w-4 mr-2" />Thank-you email
            </Button>
            <Button variant="outline" onClick={() => { setShowTables((v) => !v); setShowReminder(false); setShowGuestForm(false); setNotice(null); }} className="btn-outline">
              <Armchair className="h-4 w-4 mr-2" />Table numbers
            </Button>
            <Button variant="outline" onClick={() => { setShowReminder((v) => !v); setShowTables(false); setShowGuestForm(false); setNotice(null); }} className="btn-outline">
              <BellRing className="h-4 w-4 mr-2" />Payment reminder
            </Button>
            <Button onClick={() => { setShowGuestForm((v) => !v); setShowReminder(false); setShowTables(false); setNotice(null); }} className="btn-primary">
              <UserPlus className="h-4 w-4 mr-2" />Add attendee
            </Button>
            <Button variant="outline" onClick={load} disabled={loading} className="btn-outline">
              <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />Refresh
            </Button>
            <a href={adminApi.csvUrl()} download>
              <Button className="btn-primary"><Download className="h-4 w-4 mr-2" />Export CSV</Button>
            </a>
            <Button variant="outline" onClick={signOut} className="btn-outline"><LogOut className="h-4 w-4 mr-2" />Sign out</Button>
          </div>
        </motion.div>

        {showThanks && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-8 rounded-sm border border-gold/60 bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-navy">Thank-you email</h2>
                <p className="mt-1 text-sm text-ink-muted">Angel Mbogoro&rsquo;s thank-you for joining us yesterday, with two personal links: <strong>Share your perspective</strong> (ibbplus.com/feedback) and <strong>Join the IBB+ Community</strong> (ibbplus.com/community). Both pages fill in the guest&rsquo;s details for them. It goes to every paid or invited guest who did not decline, once each.{' '}
                  <a href={adminApi.thanksPreviewUrl()} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-navy hover:underline">Preview email <ExternalLink className="h-3.5 w-3.5" /></a>
                </p>
              </div>
              <button type="button" onClick={() => setShowThanks(false)} title="Close" className="p-1.5 rounded text-ink-muted hover:bg-sand"><X className="h-4 w-4" /></button>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 sm:max-w-md">
              {([['Still to send', thanksDue], ['Already sent', thanksSent]] as const).map(([label, n]) => (
                <div key={label} className="rounded-sm bg-sand/60 px-4 py-3"><dt className="text-xs text-ink-muted">{label}</dt><dd className="font-display text-2xl font-semibold tabular-nums text-navy">{n}</dd></div>
              ))}
            </dl>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button onClick={sendThanks} disabled={sendingThanks || thanksDue === 0} className="btn-primary">
                {sendingThanks ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                {sendingThanks ? 'Sending… keep this page open' : `Send thank-you email to ${thanksDue}`}
              </Button>
              <Button variant="outline" onClick={() => setShowThanks(false)} className="btn-outline">Cancel</Button>
              <span className="text-xs text-ink-muted">Sending starts as soon as you click. Each guest gets it once; if the daily email limit stops it, click again later to send to the rest.</span>
            </div>
          </motion.div>
        )}
        {showCommunity && <CommunityPanel onClose={() => setShowCommunity(false)} onAuthLost={() => setSignedIn(false)} />}
        {showFeedback && <FeedbackPanel onClose={() => setShowFeedback(false)} onAuthLost={() => setSignedIn(false)} />}
        {showQuestions && <QuestionsPanel onClose={() => setShowQuestions(false)} onAuthLost={() => setSignedIn(false)} />}

        {seating.over.length > 0 && (
          <div role="alert" className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border border-red-300 bg-red-50 px-5 py-4 text-sm text-red-800">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p className="flex-1">
              <strong>{seating.over.length === 1 ? '1 table has' : `${seating.over.length} tables have`} more people than seats:</strong>{' '}
              {seating.over.map((t) => `Table ${t.label} (${t.seats} people, ${t.cap} seats)`).join(', ')}. Move someone to another table or add seats.
            </p>
            <button type="button" onClick={openSeating} className="font-semibold underline">Open seating plan</button>
          </div>
        )}

        {showTables && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-8 rounded-sm border border-gold/60 bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-navy">Table numbers</h2>
                <p className="mt-1 text-sm text-ink-muted">Type each guest&rsquo;s table in the <strong>Table</strong> box in the list below (press Enter to save and jump to the next guest). Paid registrants and invited guests get a table, except anyone who declined. The table also shows on their invitation page and QR scan as soon as it is saved.</p>
              </div>
              <button type="button" onClick={() => setShowTables(false)} title="Close" className="p-1.5 rounded text-ink-muted hover:bg-sand"><X className="h-4 w-4" /></button>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([['Need a table', counts.seated], ['Table assigned', counts.withTable], ['No table yet', counts.noTable], ['Already emailed', counts.tableSent]] as const).map(([label, n]) => (
                <div key={label} className="rounded-sm bg-sand/60 px-4 py-3"><dt className="text-xs text-ink-muted">{label}</dt><dd className="font-display text-2xl font-semibold tabular-nums text-navy">{n}</dd></div>
              ))}
            </dl>
            <SeatingPlan seating={seating} open={showSeating} onToggle={() => setShowSeating((v) => !v)} onSaveSize={saveTableSize} onSaveCapacity={saveTableCapacity}
              onSaved={updateRow} onAuthLost={() => setSignedIn(false)} />
            {counts.noTable > 0 && (
              <p className="mt-4 text-sm text-amber-800">{counts.noTable} guest{counts.noTable === 1 ? ' has' : 's have'} no table yet and will not be emailed. <button type="button" onClick={() => { setShowTables(false); showStatus('notable'); }} className="font-semibold underline">Show them</button></p>
            )}
            <p className="mt-4 text-sm text-ink-muted">
              This is the final &ldquo;See you this Friday&rdquo; email from the Secretariat: their table number (replacing any sent before), date, venue, breakfast time and tips for the morning, with a link to their QR entry pass.{' '}
              <a href={adminApi.tablePreviewUrl()} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-navy hover:underline">Preview email <ExternalLink className="h-3.5 w-3.5" /></a>
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button onClick={sendTables} disabled={sendingTables || counts.tableReady === 0} className="btn-primary">
                {sendingTables ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                {sendingTables ? 'Sending… keep this page open' : `Send final email to ${counts.tableReady}`}
              </Button>
              <Button variant="outline" onClick={() => setShowTables(false)} className="btn-outline">Cancel</Button>
              <span className="text-xs text-ink-muted">Everyone with a table gets the final email once, including anyone emailed before. After that, only guests whose table changes are emailed again.</span>
            </div>
          </motion.div>
        )}

        {showReminder && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-8 rounded-sm border border-gold/60 bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-navy">Send a payment reminder</h2>
                <p className="mt-1 text-sm text-ink-muted">Emails everyone who has registered but not paid. Invited guests and paid registrants are not included. Anyone reminded in the last 12 hours is skipped.</p>
              </div>
              <button type="button" onClick={() => setShowReminder(false)} title="Close" className="p-1.5 rounded text-ink-muted hover:bg-sand"><X className="h-4 w-4" /></button>
            </div>
            <blockquote className="mt-4 border-l-4 border-gold bg-sand/50 px-4 py-3 text-sm text-ink">
              “Thank you from the IBB+ and IBA Secretariat for registering for the Impact Business Awards 2026. Registration closes on <strong>Wednesday, 9 December 2026 at midnight</strong>.” Followed by their reference, amount due, the Pay Bill numbers and who to call about payment.
              <a href={adminApi.reminderPreviewUrl()} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 font-semibold text-navy hover:underline">Preview email <ExternalLink className="h-3.5 w-3.5" /></a>
            </blockquote>
            {unpaid.length === 0 ? (
              <p className="mt-4 text-sm text-ink-muted">Everyone has paid. There is no one to remind.</p>
            ) : (
              <>
                <p className="mt-5 text-sm font-semibold text-ink">{unpaid.length} unpaid registrant{unpaid.length === 1 ? '' : 's'}</p>
                <ul className="mt-2 divide-y divide-stone border-y border-stone text-sm">
                  {unpaid.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                      <span><span className="font-semibold text-navy">{r.reference}</span> · {r.full_name} <span className="text-ink-muted">· {r.email}</span></span>
                      <span className="text-xs text-ink-muted">{r.reminder_sent_at ? `Last reminded ${fmtDate(r.reminder_sent_at)}` : 'Not reminded yet'}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-5 flex gap-2">
                  <Button onClick={sendReminders} disabled={sendingReminders} className="btn-primary">
                    {sendingReminders ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                    {sendingReminders ? 'Sending…' : `Send reminder to ${unpaid.length}`}
                  </Button>
                  <Button variant="outline" onClick={() => setShowReminder(false)} className="btn-outline">Cancel</Button>
                </div>
              </>
            )}
          </motion.div>
        )}

        {showGuestForm && (
          <GuestForm
            onCancel={() => setShowGuestForm(false)}
            onDone={async (message) => { setShowGuestForm(false); setError(null); setNotice(message); setTypeFilter('All'); setStatusFilter('all'); await load(); }}
            onAuthLost={() => setSignedIn(false)}
          />
        )}

        {notice && (
          <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-green-700"><CheckCircle2 className="h-5 w-5" />{notice}</div>
        )}
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-600"><AlertCircle className="h-5 w-5" />{error}</div>
        )}

        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
            <StatusTile icon={Users} label="Registered" value={counts.registered} active={statusFilter === 'registered'} onClick={() => showStatus('registered')}
              sub={`${counts.individual} individual · ${counts.corporate} corporate table${counts.corporate === 1 ? '' : 's'}`} />
            <StatusTile icon={Clock} tone="amber" label="Awaiting payment" value={counts.unpaid} active={statusFilter === 'unpaid'} onClick={() => showStatus('unpaid')}
              sub={counts.unpaid ? (counts.neverReminded ? `${counts.neverReminded} not reminded yet` : 'All have been reminded') : 'Nobody to remind'}
              action={counts.unpaid ? { label: 'Send reminder', onClick: () => { setShowReminder(true); setShowGuestForm(false); setNotice(null); window.scrollTo({ top: 0, behavior: 'smooth' }); } } : undefined} />
            <StatusTile icon={BadgeCheck} tone="green" label="Paid" value={counts.paid} active={statusFilter === 'paid'} onClick={() => showStatus('paid')}
              sub={`${fmtTsh(stats.receivedTsh)} received of ${fmtTsh(stats.expectedRevenueTsh)}`} />
            <StatusTile icon={Gift} label="Invited guests" value={counts.guests} active={statusFilter === 'guests'} onClick={() => showStatus('guests')}
              sub={`No payment · ${counts.guestsViaLink} via guest link`} />
            <StatusTile icon={GraduationCap} tone={counts.youthPending ? 'amber' : 'navy'} label="Youth leaders" value={counts.youthApproved} active={statusFilter === 'youth'} onClick={() => showStatus('youth')}
              sub={`approved of ${stats.youth?.places ?? 30} places · ${counts.youthPending} to review`} />
            <StatusTile icon={CheckCircle2} tone="green" label="Attending (RSVP)" value={counts.attending} active={statusFilter === 'attending'} onClick={() => showStatus('attending')}
              sub={`${counts.declined} declined · ${counts.noReply} no reply yet`} />
          </div>
        )}

        {stats && (
          <div className="mb-8 bg-white rounded-sm border border-stone">
            <button type="button" onClick={() => setShowInterests((v) => !v)} className="flex w-full items-center justify-between px-5 py-4 text-left">
              <span>
                <span className="block font-display text-lg font-semibold text-navy">Career, business &amp; leadership interests</span>
                <span className="text-sm text-ink-muted">How registrants answered questions 2 to 9</span>
              </span>
              {showInterests ? <ChevronUp className="h-5 w-5 text-ink-muted" /> : <ChevronDown className="h-5 w-5 text-ink-muted" />}
            </button>
            {showInterests && (
              <div className="grid gap-8 border-t border-stone p-5 lg:grid-cols-2">
                {GALA_QUESTIONS.map((q) => {
                  const counts = stats.byQuestion?.[q.id] || {};
                  const total = Object.values(counts).reduce((a, b) => a + b, 0);
                  const max = Math.max(1, ...Object.values(counts));
                  const opts = q.allowOther ? [...q.options, OTHER] : q.options;
                  return (
                    <div key={q.id}>
                      <p className="font-semibold text-ink"><span className="mr-2 font-display text-gold">{q.number}.</span>{q.title}</p>
                      <p className="mt-1 text-xs text-ink-muted">{total} selection{total === 1 ? '' : 's'}</p>
                      <ul className="mt-3 space-y-2">
                        {opts.map((o) => {
                          const n = counts[o] || 0;
                          return (
                            <li key={o} className="text-sm">
                              <div className="flex items-baseline justify-between gap-3">
                                <span className="text-ink">{o}</span>
                                <span className="shrink-0 tabular-nums text-ink-muted">{n}</span>
                              </div>
                              <div className="mt-1 h-1.5 rounded-full bg-sand"><div className="h-1.5 rounded-full bg-navy" style={{ width: `${(n / max) * 100}%` }} /></div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div id="registrations-table" className="scroll-mt-24 bg-white rounded-sm border border-stone">
          <div className="p-4 flex flex-wrap gap-3 items-center border-b border-stone">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, phone, organisation..."
                className="field pl-9" />
            </div>
            <div className="flex flex-wrap gap-1">
              {([['all', 'Everyone', counts.all], ['registered', 'Registered', counts.registered], ['unpaid', 'Awaiting payment', counts.unpaid], ['paid', 'Paid', counts.paid], ['guests', 'Invited guests', counts.guests], ['youth', 'Youth leaders', counts.youth], ['attending', 'Attending', counts.attending], ['notable', 'Needs a table', counts.noTable]] as const).map(([f, label, n]) => (
                <button key={f} onClick={() => setStatusFilter(f)}
                  className={`px-3 py-1.5 rounded-md text-sm transition-colors ${statusFilter === f ? 'bg-navy text-white' : 'bg-sand text-ink-muted hover:bg-stone'}`}>
                  {label} <span className="tabular-nums opacity-70">{n}</span>
                </button>
              ))}
            </div>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Registration type"
              className="h-9 rounded-md border border-stone bg-white px-2 text-sm text-ink">
              <option value="All">All types</option>
              <option value="Individual">Individual</option>
              <option value="Corporate Table">Corporate table</option>
            </select>
            <span className="text-sm text-ink-muted ml-auto">{filtered.length} of {rows.length}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-ink-muted bg-sand/60">
                <tr>
                  {['Reference', 'Name', 'Contact', 'Organisation', 'Type', 'Email', 'Status'].map((h) => (
                    <th key={h} className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && rows.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-ink-muted"><Loader2 className="h-5 w-5 animate-spin inline mr-2" />Loading...</td></tr>
                )}
                {!loading && filtered.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-ink-muted">{rows.length ? 'Nobody matches this view.' : 'No registrations yet.'}</td></tr>
                )}
                {filtered.map((r) => {
                  const { answers, other } = parseInterests(r.interests);
                  const answered = Object.keys(answers).length;
                  const isOpen = expanded === r.id;
                  return (
                  <Fragment key={r.id}>
                  <tr className="border-t border-stone hover:bg-sand/40 align-top">
                    <td className="px-4 py-3 text-ink-muted">
                      <button type="button" onClick={() => setExpanded(isOpen ? null : r.id)} title={answered ? `${answered} interest answers` : 'No interest answers'} className="flex items-center gap-1 hover:text-navy">
                        <span className="font-semibold text-navy whitespace-nowrap">{r.reference}</span>{answered > 0 && (isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />)}
                      </button>
                      {r.legacy_reference && <div className="mt-0.5 text-[11px] whitespace-nowrap" title="Reference quoted in the first confirmation email">was {r.legacy_reference}</div>}
                      <div className="mt-1 text-[11px] whitespace-nowrap" title={`Submitted ${fmtDate(r.created_at)}`}>{fmtDate(r.created_at)}</div>
                      <div className="mt-2">
                      {pendingDelete === r.id ? (
                        <span className="flex flex-col items-start gap-1">
                          <span className="text-[11px] text-ink-muted">Delete {r.reference}?<br />This can't be undone.</span>
                          <button onClick={() => remove(r.id)} className="px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-xs">Yes, delete</button>
                          <button onClick={() => setPendingDelete(null)} className="px-2 py-1 rounded bg-sand hover:bg-stone text-xs">Cancel</button>
                        </span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          <button onClick={() => { setEditing(editing === r.id ? null : r.id); setNotice(null); }} aria-label={`Edit ${r.full_name}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone text-xs font-semibold text-navy hover:bg-sand">
                            <Pencil className="h-3.5 w-3.5" />Edit
                          </button>
                          <button onClick={() => setPendingDelete(r.id)} aria-label={`Delete ${r.full_name}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50">
                            <Trash2 className="h-3.5 w-3.5" />Delete
                          </button>
                        </span>
                      )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{r.full_name}</div>
                      {r.job_title && <div className="text-xs text-ink-muted">{r.job_title}</div>}
                      {r.replaced_from && (
                        <div className="mt-1 inline-flex items-center gap-1 rounded bg-sand px-1.5 py-0.5 text-[11px] text-ink" title={`Originally ${r.replaced_from}${r.replaced_at ? ` · changed ${fmtDate(r.replaced_at)}` : ''}`}>
                          <UserCog className="h-3 w-3" />Representing {r.replaced_from.split(';').pop()!.replace(/^ then /, '').split(' <')[0]}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-[16rem] break-words">
                      <a href={`mailto:${r.email}`} className="text-navy hover:underline block">{r.email}</a>
                      <a href={`tel:${r.phone}`} className="text-ink-muted hover:underline">{r.phone}</a>
                    </td>
                    <td className="px-4 py-3 text-ink max-w-[12rem]">{r.organisation}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`px-2 py-1 rounded text-xs font-semibold ${r.registration_type === 'Corporate Table' ? 'bg-gold/20 text-navy' : 'bg-sand text-ink'}`}>
                        {r.registration_type}
                      </span>
                      <div className="mt-1.5 text-xs text-ink-muted tabular-nums">{isYouth(r) ? 'Sponsored' : r.complimentary ? 'No payment' : r.amount || '—'}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.complimentary || (r.paid_at && !r.email_status) ? <span className="text-xs text-ink-muted" title={r.complimentary ? 'Invited guests get the invitation only, not the payment email' : 'Added as already paid, so no payment email is needed'}>Not needed</span> : (<>
                      <EmailStatus row={r} />
                      <div className="mt-1.5">
                        {sendingEmail === r.id ? (
                          <span className="inline-flex items-center gap-1 text-xs text-ink-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" />Sending…</span>
                        ) : pendingEmail === r.id ? (
                          <span className="flex gap-1">
                            <button onClick={() => sendEmail(r.id)} className="px-2 py-1 rounded bg-navy hover:bg-navy-soft text-white text-xs">Confirm send</button>
                            <button onClick={() => setPendingEmail(null)} className="px-2 py-1 rounded bg-sand hover:bg-stone text-xs">Cancel</button>
                          </span>
                        ) : (
                          <button onClick={() => { setPendingEmail(r.id); setNotice(null); }} disabled={sendingEmail !== null}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone text-xs font-semibold text-navy hover:bg-sand disabled:opacity-50">
                            <Mail className="h-3.5 w-3.5" />{r.email_status === 'sent' ? 'Resend' : 'Send email'}
                          </button>
                        )}
                      </div>
                      </>)}
                    </td>
                    <td className="px-4 py-3 min-w-[14rem] w-[17rem]">
                      <PaymentStatus row={r} />
                      {invitationActive(r) ? <RsvpField row={r} onSaved={updateRow} onAuthLost={() => setSignedIn(false)} /> : null}
                      {needsTable(r) && <TableField row={r} seating={seating} onSaved={updateRow} onAuthLost={() => setSignedIn(false)} />}
                      <div className="mt-1.5">
                        {busyPay === r.id ? (
                          <span className="inline-flex items-center gap-1 text-xs text-ink-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" />Working…</span>
                        ) : pendingPay?.id === r.id ? (
                          <span className="flex flex-col items-start gap-1">
                            <span className="text-[11px] text-ink-muted">
                              {{ paid: 'Mark paid and email the invitation?', invite: 'Email the invitation again?', remind: 'Email a payment reminder?', unpaid: 'Mark as not paid? The invitation link stops working.',
                                approve: 'Approve and email their invitation?', decline: r.youth_status === 'approved' ? 'Decline? Their invitation stops working and they are emailed.' : 'Decline and email them?' }[pendingPay.action]}
                            </span>
                            <span className="flex gap-1">
                              <button onClick={() => runPayAction(r.id, pendingPay.action)}
                                className={`px-2 py-1 rounded text-white text-xs ${pendingPay.action === 'unpaid' || pendingPay.action === 'decline' ? 'bg-red-600 hover:bg-red-500' : 'bg-navy hover:bg-navy-soft'}`}>Confirm</button>
                              <button onClick={() => setPendingPay(null)} className="px-2 py-1 rounded bg-sand hover:bg-stone text-xs">Cancel</button>
                            </span>
                          </span>
                        ) : isYouth(r) ? (
                          <span className="flex flex-wrap gap-1">
                            {r.id_file && (
                              <a href={adminApi.idDocumentUrl(r.id, 'university')} target="_blank" rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone text-xs font-semibold text-navy hover:bg-sand">
                                <IdCard className="h-3.5 w-3.5" />University ID
                              </a>
                            )}
                            {r.nida_file ? (
                              <a href={adminApi.idDocumentUrl(r.id, 'nida')} target="_blank" rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone text-xs font-semibold text-navy hover:bg-sand">
                                <IdCard className="h-3.5 w-3.5" />NIDA
                              </a>
                            ) : <span className="inline-flex items-center px-1 py-1 text-[11px] text-ink-muted" title="Applied before NIDA was required">No NIDA</span>}
                            {r.youth_status !== 'approved' && (
                              <button onClick={() => { setPendingPay({ id: r.id, action: 'approve' }); setNotice(null); }} disabled={busyPay !== null}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-green-700 text-white text-xs font-semibold hover:bg-green-600 disabled:opacity-50">
                                <BadgeCheck className="h-3.5 w-3.5" />Approve
                              </button>
                            )}
                            {r.youth_status === 'approved' && (
                              <button onClick={() => { setPendingPay({ id: r.id, action: 'invite' }); setNotice(null); }} disabled={busyPay !== null}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone text-xs font-semibold text-navy hover:bg-sand disabled:opacity-50">
                                <Send className="h-3.5 w-3.5" />Resend invitation
                              </button>
                            )}
                            {r.youth_status !== 'declined' && (
                              <button onClick={() => { setPendingPay({ id: r.id, action: 'decline' }); setNotice(null); }} disabled={busyPay !== null}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                                <XCircle className="h-3.5 w-3.5" />Decline
                              </button>
                            )}
                          </span>
                        ) : r.paid_at || r.complimentary ? (
                          <span className="flex flex-wrap gap-1">
                            <button onClick={() => { setPendingPay({ id: r.id, action: 'invite' }); setNotice(null); }} disabled={busyPay !== null}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone text-xs font-semibold text-navy hover:bg-sand disabled:opacity-50">
                              <Send className="h-3.5 w-3.5" />{r.invite_status === 'sent' ? 'Resend invitation' : 'Send invitation'}
                            </button>
                            {!r.complimentary && (
                            <button onClick={() => { setPendingPay({ id: r.id, action: 'unpaid' }); setNotice(null); }} disabled={busyPay !== null} title="Undo: mark as not paid"
                              className="inline-flex items-center px-1.5 py-1 rounded text-xs text-ink-muted hover:text-red-600 hover:bg-red-500/10 disabled:opacity-50">
                              <Undo2 className="h-3.5 w-3.5" />
                            </button>
                            )}
                          </span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                          <button onClick={() => { setPendingPay({ id: r.id, action: 'paid' }); setNotice(null); }} disabled={busyPay !== null}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-navy text-white text-xs font-semibold hover:bg-navy-soft disabled:opacity-50">
                            <BadgeCheck className="h-3.5 w-3.5" />Mark as paid
                          </button>
                          <button onClick={() => { setPendingPay({ id: r.id, action: 'remind' }); setNotice(null); }} disabled={busyPay !== null} title="Email a payment reminder"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone text-xs font-semibold text-navy hover:bg-sand disabled:opacity-50">
                            <BellRing className="h-3.5 w-3.5" />Remind
                          </button>
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                  {editing === r.id && (
                    <tr className="bg-sand/30">
                      <td colSpan={7} className="px-6 py-5">
                        <EditDetails row={r} onCancel={() => setEditing(null)} onAuthLost={() => setSignedIn(false)}
                          onDone={async (message) => { setEditing(null); setError(null); setNotice(message); await load(); }} />
                      </td>
                    </tr>
                  )}
                  {isOpen && (
                    <tr className="bg-sand/30">
                      <td colSpan={7} className="px-6 py-5">
                        {answered === 0 ? (
                          <p className="text-sm text-ink-muted">This registrant did not answer the interest questions.</p>
                        ) : (
                          <dl className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
                            {GALA_QUESTIONS.filter((q) => answers[q.id]?.length).map((q) => (
                              <div key={q.id}>
                                <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">{q.number}. {q.title}</dt>
                                <dd className="mt-1 text-sm text-ink">{answers[q.id].map((v) => (v === OTHER && other ? `Other: ${other}` : v)).join('; ')}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Container>
    </main>
  );
}

function EmailStatus({ row }: { row: GalaRegistration }) {
  if (row.email_status === 'sent') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-green-50 px-2 py-1 text-xs font-semibold text-green-700"
        title={row.email_sent_at ? `Sent ${fmtDate(row.email_sent_at)}` : 'Sent'}>
        <MailCheck className="h-3.5 w-3.5" />Sent{row.email_sent_at ? ` · ${new Date(row.email_sent_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Dar_es_Salaam' })}` : ''}
      </span>
    );
  }
  if (row.email_status?.startsWith('failed')) {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700" title={row.email_status}>
        <MailX className="h-3.5 w-3.5" />Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-sand px-2 py-1 text-xs font-semibold text-ink-muted">
      <Mail className="h-3.5 w-3.5" />Not sent
    </span>
  );
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Dar_es_Salaam' });

function PaymentStatus({ row }: { row: GalaRegistration }) {
  if (isYouth(row)) {
    const s = row.youth_status === 'approved' ? { cls: 'bg-green-50 text-green-700', text: 'Approved' }
      : row.youth_status === 'declined' ? { cls: 'bg-red-50 text-red-700', text: 'Declined' }
      : { cls: 'bg-amber-50 text-amber-800', text: 'To review' };
    return (
      <span className="flex flex-col items-start gap-0.5">
        <span className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold ${s.cls}`} title={row.youth_decided_at ? `Decided ${fmtDate(row.youth_decided_at)}` : `Applied ${fmtDate(row.created_at)}`}>
          <GraduationCap className="h-3.5 w-3.5" />Youth leader · {s.text}
        </span>
        {row.youth_status === 'approved' && (
          <span className={`text-[11px] font-medium ${row.invite_status === 'sent' ? 'text-green-700' : row.invite_status?.startsWith('failed') ? 'text-red-700' : 'text-ink-muted'}`}>
            {row.invite_status === 'sent' ? `Invitation sent${row.invite_sent_at ? ` · ${shortDate(row.invite_sent_at)}` : ''}` : row.invite_status?.startsWith('failed') ? 'Invitation failed' : 'Invitation not sent'}
          </span>
        )}
      </span>
    );
  }
  if (!row.paid_at && !row.complimentary) {
    const failed = row.reminder_status?.startsWith('failed');
    return (
      <span className="flex flex-col items-start gap-0.5">
        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">
          <Clock className="h-3.5 w-3.5" />Awaiting payment
        </span>
        {(row.reminder_sent_at || failed) && (
          <span className={`text-[11px] font-medium ${failed ? 'text-red-700' : 'text-ink-muted'}`} title={failed ? row.reminder_status || undefined : row.reminder_sent_at ? fmtDate(row.reminder_sent_at) : undefined}>
            {failed ? 'Last reminder failed' : `Reminded ${shortDate(row.reminder_sent_at!)}${row.reminder_count > 1 ? ` · ${row.reminder_count} times` : ''}`}
          </span>
        )}
      </span>
    );
  }
  const invite = row.invite_status === 'sent'
    ? { cls: 'text-green-700', text: `Invitation sent${row.invite_sent_at ? ` · ${shortDate(row.invite_sent_at)}` : ''}` }
    : row.invite_status?.startsWith('failed')
      ? { cls: 'text-red-700', text: 'Invitation failed' }
      : { cls: 'text-ink-muted', text: 'Invitation not sent' };
  return (
    <span className="flex flex-col items-start gap-0.5">
      {row.paid_at ? (
        <span className="inline-flex items-center gap-1 rounded bg-green-50 px-2 py-1 text-xs font-semibold text-green-700" title={`Marked paid ${fmtDate(row.paid_at)}`}>
          <BadgeCheck className="h-3.5 w-3.5" />Paid · {shortDate(row.paid_at)}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded bg-gold/20 px-2 py-1 text-xs font-semibold text-navy" title={`Added ${fmtDate(row.created_at)}`}>
          <Gift className="h-3.5 w-3.5" />Invited guest{row.guest_source === 'link' ? ' · via link' : ''}
        </span>
      )}
      <span className={`text-[11px] font-medium ${invite.cls}`} title={row.invite_status || undefined}>{invite.text}</span>
    </span>
  );
}

const EMPTY_GUEST: GuestInput = { fullName: '', email: '', phone: '', organisation: '', jobTitle: '', registrationType: 'Individual' };

function GuestForm({ onCancel, onDone, onAuthLost }: { onCancel: () => void; onDone: (message: string) => void; onAuthLost: () => void }) {
  const [form, setForm] = useState<GuestInput>(EMPTY_GUEST);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'paid' | 'guest'>('paid');
  const [attending, setAttending] = useState(true);
  const [link, setLink] = useState<string | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  useEffect(() => { adminApi.guestLink().then((r) => setLink(r.url)).catch(() => setLink(null)); }, []);
  const copy = async () => { if (!link) return; await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  const set = (k: keyof GuestInput) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true); setErrors({}); setFormError(null);
    try {
      const res = mode === 'paid' ? await adminApi.addPaid({ ...form, attending }) : await adminApi.addGuest({ ...form, attending });
      onDone(res.message);
    } catch (err) {
      const ae = err as ApiError;
      if (ae.status === 401) onAuthLost();
      else if (ae.status === 502) onDone(ae.message);
      else { setErrors(ae.fieldErrors || {}); setFormError(ae.message); }
    } finally { setSaving(false); }
  };

  const field = (k: keyof GuestInput, label: string, opts: { type?: string; required?: boolean; placeholder?: string } = {}) => (
    <div>
      <Label htmlFor={`guest-${k}`} className="text-sm font-medium text-ink">{label}{opts.required && <span className="text-red-600"> *</span>}</Label>
      <Input id={`guest-${k}`} type={opts.type || 'text'} value={form[k]} onChange={set(k)} required={opts.required} placeholder={opts.placeholder} className="field mt-1" />
      {errors[k] && <p className="mt-1 text-xs text-red-600">{errors[k]}</p>}
    </div>
  );

  return (
    <motion.form initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} onSubmit={submit}
      className="mb-8 rounded-sm border border-gold/60 bg-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-navy">Add an attendee</h2>
          <p className="mt-1 text-sm text-ink-muted">They get their invitation with the RSVP and QR entry pass straight away, and no payment email.</p>
        </div>
        <button type="button" onClick={onCancel} title="Close" className="p-1.5 rounded text-ink-muted hover:bg-sand"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-5 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Who are you adding?">
        {([['paid', 'Already paid', 'Paid before registering. Recorded as paid with the amount for their registration type.'], ['guest', 'Invited guest', 'Attends without paying. Not counted in revenue.']] as const).map(([m, title, text]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => { setMode(m); setErrors({}); setFormError(null); }}
            className={`rounded-sm border p-4 text-left transition-colors ${mode === m ? 'border-navy bg-navy/5 ring-1 ring-navy' : 'border-stone hover:bg-sand/50'}`}>
            <span className="flex items-center gap-2 font-semibold text-ink">{m === 'paid' ? <BadgeCheck className="h-4 w-4 text-green-700" /> : <Gift className="h-4 w-4 text-navy" />}{title}</span>
            <span className="mt-1 block text-sm text-ink-muted">{text}</span>
          </button>
        ))}
      </div>
      {mode === 'guest' && <div className="mt-5 rounded-sm bg-sand/60 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Link2 className="h-4 w-4" />Guest link</p>
        <p className="mt-1 text-sm text-ink-muted">Share this private link with your guests (WhatsApp, email). Each guest enters their own details and RSVPs, then gets their invitation. Anyone with the link can sign up, so share it only with people you invite.</p>
        {link === undefined ? <p className="mt-3 text-sm text-ink-muted"><Loader2 className="inline h-4 w-4 animate-spin" /></p> : link ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="rounded border border-stone bg-white px-3 py-2 text-sm text-navy break-all">{link}</code>
            <Button type="button" variant="outline" onClick={copy} className="btn-outline"><Copy className="h-4 w-4 mr-2" />{copied ? 'Copied' : 'Copy link'}</Button>
          </div>
        ) : <p className="mt-3 text-sm text-ink-muted">The guest link is switched off.</p>}
      </div>}
      <p className="mt-6 text-sm font-semibold text-ink">{mode === 'paid' ? 'Their details' : 'Or add a guest yourself'}</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {field('fullName', 'Full name', { required: true })}
        {field('email', 'Personal email', { type: 'email', required: true })}
        {field('phone', 'Personal phone number', { type: 'tel', required: true })}
        {field('organisation', 'Organisation / company', { required: true })}
        {field('jobTitle', 'Job title', { required: true })}
        <div>
          <Label htmlFor="guest-registrationType" className="text-sm font-medium text-ink">{mode === 'paid' ? 'Registration type paid for' : 'Admits'}</Label>
          <select id="guest-registrationType" value={form.registrationType} onChange={set('registrationType')}
            className="field mt-1 h-10 w-full rounded-md border border-stone bg-white px-3 text-sm">
            <option value="Individual">{mode === 'paid' ? 'Individual · Tsh 150,000' : 'One guest (Individual)'}</option>
            <option value="Corporate Table">{mode === 'paid' ? 'Corporate table · Tsh 2,000,000' : 'A corporate table'}</option>
          </select>
        </div>
      </div>
      <label className="mt-4 inline-flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={attending} onChange={(e) => setAttending(e.target.checked)} className="h-4 w-4 accent-navy" />
        They have confirmed they will attend (RSVP: Attending)
      </label>
      {formError && <p className="mt-4 text-sm text-red-600">{formError}</p>}
      <div className="mt-6 flex gap-2">
        <Button type="submit" disabled={saving} className="btn-primary">
          {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}{saving ? 'Sending…' : mode === 'paid' ? 'Add as paid and send invitation' : 'Add guest and send invitation'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} className="btn-outline">Cancel</Button>
      </div>
    </motion.form>
  );
}

/** IBB+ Community sign-ups from ibbplus.com/community (each one is also emailed to the Secretariat). */
function CommunityPanel({ onClose, onAuthLost }: { onClose: () => void; onAuthLost: () => void }) {
  const [list, setList] = useState<CommunityMember[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const authLost = useRef(onAuthLost);
  useEffect(() => { authLost.current = onAuthLost; }, [onAuthLost]);
  const refresh = useCallback(async () => {
    try { const res = await adminApi.community(); setList(res.data); setErr(null); }
    catch (e) { if ((e as ApiError).status === 401) authLost.current(); else setErr((e as ApiError).message); }
  }, []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => { void refresh(); }, 30000);
    return () => clearInterval(t);
  }, [refresh]);
  const remove = async (id: number) => {
    setBusy(id);
    try { await adminApi.deleteCommunityMember(id); setConfirmDel(null); await refresh(); }
    catch (e) { if ((e as ApiError).status === 401) onAuthLost(); else setErr((e as ApiError).message); }
    finally { setBusy(null); }
  };
  return (
    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-8 rounded-sm border border-gold/60 bg-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-navy">IBB+ Community</h2>
          <p className="mt-1 text-sm text-ink-muted">Everyone who registered at <a href="/community" target="_blank" rel="noreferrer" className="font-semibold text-navy hover:underline">ibbplus.com/community</a>, newest first. Each sign-up is also emailed to the Secretariat; replying to that email goes straight to the person. Signing up again with the same email updates their details.</p>
        </div>
        <button type="button" onClick={onClose} title="Close" className="p-1.5 rounded text-ink-muted hover:bg-sand"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="text-sm font-semibold text-navy">{list ? `${list.length} member${list.length === 1 ? '' : 's'}` : 'Loading…'}</p>
        {list && list.length > 0 && (
          <a href={adminApi.communityCsvUrl()} download className="inline-flex items-center gap-1.5 rounded border border-navy px-3 py-1.5 text-sm font-semibold text-navy hover:bg-sand"><Download className="h-3.5 w-3.5" />Export CSV</a>
        )}
      </div>
      {err && <p className="mt-3 text-sm text-red-700">{err}</p>}
      {list && list.length > 0 && (
        <ul className="mt-3 max-h-[32rem] divide-y divide-stone overflow-y-auto rounded-sm border border-stone">
          {list.map((m) => (
            <li key={m.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{m.name} <span className="font-normal text-ink-muted">· {m.role}, {m.organisation}</span>
                  {m.emailed_at
                    ? <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-xs font-normal text-green-800">Emailed</span>
                    : <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-normal text-amber-800" title={m.email_error || ''}>Email not sent</span>}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  <a href={`mailto:${m.email}`} className="text-navy hover:underline">{m.email}</a> · <a href={`tel:${m.phone}`} className="text-navy hover:underline">{m.phone}</a> · {new Date(m.updated_at || m.created_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{m.updated_at ? ' (updated)' : ''}
                </p>
                {m.interests && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{m.interests}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {confirmDel === m.id ? (
                  <>
                    <span className="text-xs text-red-700">Delete for good?</span>
                    <button type="button" onClick={() => remove(m.id)} disabled={busy === m.id}
                      className="inline-flex items-center gap-1 rounded border border-red-700 bg-red-700 px-2 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
                      {busy === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Delete
                    </button>
                    <button type="button" onClick={() => setConfirmDel(null)} className="rounded border border-stone px-2 py-1 text-xs font-semibold text-ink hover:bg-sand">Cancel</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmDel(m.id)} title="Delete this sign-up"
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50">
                    <Trash2 className="h-3.5 w-3.5" />Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {list && list.length === 0 && <p className="mt-3 text-sm text-ink-muted">No sign-ups yet.</p>}
    </motion.div>
  );
}

const FEEDBACK_TYPE_LABEL: Record<string, string> = { event: 'Event feedback', general: 'General feedback', service: 'Service feedback' };

/** Feedback sent from ibbplus.com/feedback (each one is also emailed to the Secretariat). */
function FeedbackPanel({ onClose, onAuthLost }: { onClose: () => void; onAuthLost: () => void }) {
  const [list, setList] = useState<SiteFeedback[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const authLost = useRef(onAuthLost);
  useEffect(() => { authLost.current = onAuthLost; }, [onAuthLost]);
  const refresh = useCallback(async () => {
    try { const res = await adminApi.feedback(); setList(res.data); setErr(null); }
    catch (e) { if ((e as ApiError).status === 401) authLost.current(); else setErr((e as ApiError).message); }
  }, []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => { void refresh(); }, 30000);
    return () => clearInterval(t);
  }, [refresh]);
  const remove = async (id: number) => {
    setBusy(id);
    try { await adminApi.deleteFeedback(id); setConfirmDel(null); await refresh(); }
    catch (e) { if ((e as ApiError).status === 401) onAuthLost(); else setErr((e as ApiError).message); }
    finally { setBusy(null); }
  };
  return (
    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-8 rounded-sm border border-gold/60 bg-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-navy">Feedback from the website</h2>
          <p className="mt-1 text-sm text-ink-muted">Everything sent from <a href="/feedback" target="_blank" rel="noreferrer" className="font-semibold text-navy hover:underline">ibbplus.com/feedback</a>, newest first. Each one is also emailed to the Secretariat; replying to that email goes straight to the sender.</p>
        </div>
        <button type="button" onClick={onClose} title="Close" className="p-1.5 rounded text-ink-muted hover:bg-sand"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="text-sm font-semibold text-navy">{list ? `${list.length} message${list.length === 1 ? '' : 's'}` : 'Loading…'}</p>
        {list && list.length > 0 && (
          <a href={adminApi.feedbackCsvUrl()} download className="inline-flex items-center gap-1.5 rounded border border-navy px-3 py-1.5 text-sm font-semibold text-navy hover:bg-sand"><Download className="h-3.5 w-3.5" />Export CSV</a>
        )}
      </div>
      {err && <p className="mt-3 text-sm text-red-700">{err}</p>}
      {list && list.length > 0 && (
        <ul className="mt-3 max-h-[32rem] divide-y divide-stone overflow-y-auto rounded-sm border border-stone">
          {list.map((f) => (
            <li key={f.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-gold">
                  {FEEDBACK_TYPE_LABEL[f.type] || f.type} · {new Date(f.created_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {f.emailed_at
                    ? <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 normal-case tracking-normal text-green-800">Emailed</span>
                    : <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 normal-case tracking-normal text-amber-800" title={f.email_error || ''}>Email not sent</span>}
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">{f.name} <a href={`mailto:${f.email}`} className="font-normal text-navy hover:underline">{f.email}</a></p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{f.message}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {confirmDel === f.id ? (
                  <>
                    <span className="text-xs text-red-700">Delete for good?</span>
                    <button type="button" onClick={() => remove(f.id)} disabled={busy === f.id}
                      className="inline-flex items-center gap-1 rounded border border-red-700 bg-red-700 px-2 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
                      {busy === f.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Delete
                    </button>
                    <button type="button" onClick={() => setConfirmDel(null)} className="rounded border border-stone px-2 py-1 text-xs font-semibold text-ink hover:bg-sand">Cancel</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmDel(f.id)} title="Delete this feedback"
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50">
                    <Trash2 className="h-3.5 w-3.5" />Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {list && list.length === 0 && <p className="mt-3 text-sm text-ink-muted">No feedback yet.</p>}
    </motion.div>
  );
}

/** Questions sent from the table QR codes: hide/show them on the venue screen, open the screen, print the QR codes. */
function QuestionsPanel({ onClose, onAuthLost }: { onClose: () => void; onAuthLost: () => void }) {
  const [list, setList] = useState<TableQuestion[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const authLost = useRef(onAuthLost);
  useEffect(() => { authLost.current = onAuthLost; }, [onAuthLost]);
  const refresh = useCallback(async () => {
    try { const res = await adminApi.questions(); setList(res.data); setErr(null); }
    catch (e) { if ((e as ApiError).status === 401) authLost.current(); else setErr((e as ApiError).message); }
  }, []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => { void refresh(); }, 5000);
    return () => clearInterval(t);
  }, [refresh]);
  const toggle = async (q: TableQuestion) => {
    setBusy(q.id);
    try { await adminApi.setQuestionHidden(q.id, !q.hidden); await refresh(); }
    catch (e) { if ((e as ApiError).status === 401) onAuthLost(); else setErr((e as ApiError).message); }
    finally { setBusy(null); }
  };
  const remove = async (q: TableQuestion) => {
    setBusy(q.id);
    try { await adminApi.deleteQuestion(q.id); setConfirmDel(null); await refresh(); }
    catch (e) { if ((e as ApiError).status === 401) onAuthLost(); else setErr((e as ApiError).message); }
    finally { setBusy(null); }
  };
  const onScreen = (list || []).filter((q) => !q.hidden).slice(0, 4).map((q) => q.id);
  return (
    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-8 rounded-sm border border-gold/60 bg-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-navy">Questions from the tables</h2>
          <p className="mt-1 text-sm text-ink-muted">Guests scan the QR code on their table and type a question. Questions are anonymous: no name, organisation or table is asked for or stored. They go straight to the venue screens; the newest is shown large with the three before it underneath. Click <strong>Hide</strong> to take a question off the screen (you can show it again), or <strong>Delete</strong> to remove it for good.</p>
        </div>
        <button type="button" onClick={onClose} title="Close" className="p-1.5 rounded text-ink-muted hover:bg-sand"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="rounded-sm bg-sand/60 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-navy"><Monitor className="h-4 w-4" />Venue screen</p>
          <p className="mt-1 text-xs text-ink-muted">Open this on the computer connected to the screens and press <strong>F</strong> for full screen. It lists every question, newest first, and updates by itself every few seconds.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <a href="/screen" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded border border-navy bg-navy px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90">Open screen <ExternalLink className="h-3.5 w-3.5" /></a>
            <a href="/screen?latest" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded border border-navy px-3 py-1.5 text-sm font-semibold text-navy hover:bg-sand">Newest only <ExternalLink className="h-3.5 w-3.5" /></a>
            <code className="text-xs text-ink">ibbplus.com/screen</code>
          </div>
        </div>
        <div className="rounded-sm bg-sand/60 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-navy"><QrCode className="h-4 w-4" />Table QR code to print</p>
          <p className="mt-1 text-xs text-ink-muted">One QR code for every table (it opens <code>ibbplus.com/ask</code>) on one A4 page. Print it at 100% and photocopy it for the other tables.</p>
          <a href={adminApi.qrSheetUrl()} target="_blank" rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1.5 rounded border border-navy bg-navy px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90">
            Open the QR code to print <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
      {err && <p className="mt-4 text-sm text-red-700">{err}</p>}
      <div className="mt-5">
        <p className="text-sm font-semibold text-navy">{list ? `${list.length} question${list.length === 1 ? '' : 's'} so far` : 'Loading…'}</p>
        {list && list.length > 0 && (
          <ul className="mt-2 max-h-[28rem] divide-y divide-stone overflow-y-auto rounded-sm border border-stone">
            {list.map((q) => (
              <li key={q.id} className={`flex items-start gap-3 px-4 py-3 ${q.hidden ? 'bg-sand/50 opacity-60' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gold">
                    {new Date(q.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {onScreen.includes(q.id) && <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 normal-case tracking-normal text-green-800">On screen</span>}
                    {!!q.hidden && <span className="ml-2 rounded bg-stone px-1.5 py-0.5 normal-case tracking-normal text-ink">Hidden</span>}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{q.question}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {confirmDel === q.id ? (
                    <>
                      <span className="text-xs text-red-700">Delete for good?</span>
                      <button type="button" onClick={() => remove(q)} disabled={busy === q.id}
                        className="inline-flex items-center gap-1 rounded border border-red-700 bg-red-700 px-2 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
                        {busy === q.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Delete
                      </button>
                      <button type="button" onClick={() => setConfirmDel(null)} className="rounded border border-stone px-2 py-1 text-xs font-semibold text-ink hover:bg-sand">Cancel</button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => toggle(q)} disabled={busy === q.id}
                        className="inline-flex items-center gap-1 rounded border border-stone px-2 py-1 text-xs font-semibold text-navy hover:bg-sand disabled:opacity-50">
                        {busy === q.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : q.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        {q.hidden ? 'Show' : 'Hide'}
                      </button>
                      <button type="button" onClick={() => setConfirmDel(q.id)} disabled={busy === q.id} title="Delete this question"
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                        <Trash2 className="h-3.5 w-3.5" />Delete
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </motion.div>
  );
}

/** The seating plan: every table with its people and seat count, plus who still needs a table. */
function SeatingPlan({ seating, open, onToggle, onSaveSize, onSaveCapacity, onSaved, onAuthLost }: {
  seating: Seating; open: boolean; onToggle: () => void; onSaveSize: (n: number) => Promise<void>;
  onSaveCapacity: (table: string, capacity: number | null) => Promise<void>;
  onSaved: (r: GalaRegistration) => void; onAuthLost: () => void;
}) {
  const [size, setSize] = useState(String(seating.size));
  const [sizeState, setSizeState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  useEffect(() => { setSize(String(seating.size)); }, [seating.size]);
  const saveSize = async () => {
    const n = Number(size);
    if (n === seating.size) return;
    if (!Number.isInteger(n) || n < 1 || n > 30) { setSizeState('error'); return; }
    setSizeState('saving');
    try { await onSaveSize(n); setSizeState('saved'); setTimeout(() => setSizeState('idle'), 1500); }
    catch (err) { if ((err as ApiError).status === 401) onAuthLost(); setSizeState('error'); }
  };
  const seated = seating.tables.reduce((n, t) => n + t.seats, 0);
  const free = seating.tables.filter((t) => t.seats < t.cap);
  return (
    <section id="seating-plan" className="mt-6 scroll-mt-24 rounded-sm border border-stone">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone bg-sand/40 px-4 py-3">
        <button type="button" onClick={onToggle} className="inline-flex items-center gap-2 font-display text-lg font-semibold text-navy">
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}Seating plan
          <span className="font-sans text-sm font-normal text-ink-muted">
            {seating.tables.length} table{seating.tables.length === 1 ? '' : 's'} · {seated} seat{seated === 1 ? '' : 's'} filled
            {seating.over.length > 0 && <span className="font-semibold text-red-700"> · {seating.over.length} too full</span>}
          </span>
        </button>
        <label className="inline-flex items-center gap-2 text-sm text-ink">
          Seats per table (default)
          <input type="number" min={1} max={30} value={size} aria-label="Seats per table"
            onChange={(e) => { setSize(e.target.value); setSizeState('idle'); }}
            onBlur={() => { void saveSize(); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void saveSize(); } }}
            className={`w-16 rounded border px-2 py-1 text-sm font-semibold text-navy ${sizeState === 'error' ? 'border-red-400' : 'border-stone'}`} />
          {sizeState === 'saving' && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-muted" />}
          {sizeState === 'saved' && <Check className="h-3.5 w-3.5 text-green-700" />}
          {sizeState === 'error' && <span className="text-xs text-red-700">1–30</span>}
        </label>
      </div>
      {open && (
        <div className="p-4">
          {seating.unassigned.length > 0 && (
            <div className="mb-5 rounded-sm border border-amber-300 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-900">Still need a table ({seating.unassigned.length})</p>
              <p className="mt-0.5 text-xs text-amber-900/80">
                {free.length ? <>Free seats: {free.map((t) => `Table ${t.label} (${t.cap - t.seats})`).join(', ')}. </> : null}
                Type a table and press Enter.
              </p>
              <ul className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
                {seating.unassigned.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 py-1.5 text-sm">
                    <PersonLabel r={r} />
                    <TableField row={r} seating={seating} compact onSaved={onSaved} onAuthLost={onAuthLost} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {seating.tables.length === 0 ? (
            <p className="text-sm text-ink-muted">No tables yet. Type a table number for each guest, here or in the list below.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {seating.tables.map((t) => {
                const over = t.seats > t.cap, full = t.seats === t.cap;
                const tone = over ? 'border-red-400 bg-red-50' : full ? 'border-green-400 bg-green-50/60' : 'border-stone bg-white';
                return (
                  <div key={t.key} className={`rounded-sm border-2 p-3 ${tone}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-lg font-semibold text-navy">Table {t.label}</h3>
                      <span className={`text-sm font-bold tabular-nums ${over ? 'text-red-700' : full ? 'text-green-700' : 'text-ink-muted'}`}>{t.seats}/{t.cap}</span>
                    </div>
                    <CapacityField table={t} defaultSize={seating.size} onSave={onSaveCapacity} onAuthLost={onAuthLost} />
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-stone/60">
                      <div className={`h-full ${over ? 'bg-red-600' : full ? 'bg-green-600' : 'bg-gold'}`} style={{ width: `${Math.min(100, (t.seats / t.cap) * 100)}%` }} />
                    </div>
                    <p className={`mt-1 text-xs font-semibold ${over ? 'text-red-700' : full ? 'text-green-700' : 'text-ink-muted'}`}>
                      {over ? `${t.seats - t.cap} too many: move someone` : full ? 'Full' : `${t.cap - t.seats} seat${t.cap - t.seats === 1 ? '' : 's'} free`}
                    </p>
                    <ul className="mt-2 divide-y divide-stone/70">
                      {t.people.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5 text-sm">
                          <PersonLabel r={r} />
                          <TableField row={r} seating={seating} compact onSaved={onSaved} onAuthLost={onAuthLost} />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Seats at one table: blank means the default for every table. */
function CapacityField({ table, defaultSize, onSave, onAuthLost }: { table: SeatTable; defaultSize: number; onSave: (table: string, capacity: number | null) => Promise<void>; onAuthLost: () => void }) {
  const current = table.custom ? String(table.cap) : '';
  const [value, setValue] = useState(current);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  useEffect(() => { setValue(current); }, [current]);
  const save = async () => {
    const v = value.trim();
    if (v === current || (v === String(defaultSize) && !table.custom)) { setValue(current); return; }
    const n = v === '' ? null : Number(v);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 30)) { setState('error'); return; }
    setState('saving');
    try { await onSave(table.label, n); setState('saved'); setTimeout(() => setState('idle'), 1500); }
    catch (err) { if ((err as ApiError).status === 401) onAuthLost(); setState('error'); }
  };
  return (
    <label className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
      Seats at this table
      <input type="number" min={1} max={30} value={value} placeholder={String(defaultSize)} aria-label={`Seats at Table ${table.label}`}
        onChange={(e) => { setValue(e.target.value); setState('idle'); }}
        onBlur={() => { void save(); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } if (e.key === 'Escape') setValue(current); }}
        className={`w-14 rounded border bg-white px-1.5 py-0.5 text-xs font-semibold text-navy ${state === 'error' ? 'border-red-400' : 'border-stone'}`} />
      {state === 'saving' && <Loader2 className="h-3 w-3 animate-spin" />}
      {state === 'saved' && <Check className="h-3 w-3 text-green-700" />}
      {state === 'error' && <span className="text-red-700">1–30</span>}
      {state === 'idle' && (table.custom
        ? <button type="button" onClick={() => { setValue(''); void onSave(table.label, null).catch(() => setState('error')); }} className="underline hover:text-navy" title={`Go back to the default of ${defaultSize}`}>use default</button>
        : <span>(default)</span>)}
    </label>
  );
}

function PersonLabel({ r }: { r: GalaRegistration }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="font-medium text-ink">{r.full_name}</span>
      {r.rsvp_status === 'attending' && !isCorporate(r) && <span className="ml-1.5 text-[10px] font-semibold text-green-700">Attending</span>}
      {isCorporate(r) && (
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <span className="whitespace-nowrap rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-semibold text-navy">Corporate · whole table</span>
          {r.rsvp_status === 'attending' && <span className="text-[10px] font-semibold text-green-700">Attending</span>}
        </span>
      )}
      {r.organisation && <span className="block truncate text-xs text-ink-muted">{r.organisation}</span>}
    </span>
  );
}

function TableField({ row, seating, compact, onSaved, onAuthLost }: { row: GalaRegistration; seating: Seating; compact?: boolean; onSaved: (r: GalaRegistration) => void; onAuthLost: () => void }) {
  const [value, setValue] = useState(row.table_label || '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [sending, setSending] = useState(false);
  useEffect(() => { setValue(row.table_label || ''); }, [row.table_label]);

  const save = async () => {
    if (value.trim() === (row.table_label || '')) return true;
    setState('saving');
    try {
      const res = await adminApi.setTable(row.id, value);
      onSaved(res.data); setValue(res.data.table_label || ''); setState('saved');
      setTimeout(() => setState('idle'), 1500);
      return true;
    } catch (err) {
      if ((err as ApiError).status === 401) onAuthLost();
      setState('error'); return false;
    }
  };
  const next = async (el: HTMLInputElement) => {
    if (!(await save())) return;
    const all = [...document.querySelectorAll<HTMLInputElement>('input[data-table-input]')];
    all[all.indexOf(el) + 1]?.focus();
  };
  const email = async () => {
    setSending(true);
    try { const res = await adminApi.sendTableEmail(row.id); onSaved(res.data); }
    catch (err) { if ((err as ApiError).status === 401) onAuthLost(); }
    finally { setSending(false); }
  };

  const sentSame = hasFinalTable(row);
  const changed = !!row.table_label && !!row.table_sent_label && row.table_sent_label !== row.table_label;
  const oldEmailOnly = !!row.table_label && row.table_sent_label === row.table_label && !row.table_final_at;
  // Seat check: what the table looks like with this guest at it.
  const typedKey = tableKey(value);
  const savedKey = tableKey(row.table_label);
  const target = typedKey ? seating.byKey.get(typedKey) : undefined;
  const cap = typedKey ? seating.capOf(typedKey) : seating.size;
  const seatsWithMe = (target?.seats ?? 0) + (typedKey === savedKey ? 0 : seatsFor(row, cap));
  const overBy = typedKey ? seatsWithMe - cap : 0;
  const seatNote = !typedKey ? null : overBy > 0
    ? <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700" role="status">{typedKey === savedKey ? `Table full: ${seatsWithMe}/${cap}` : `Table ${normaliseTable(value)} would have ${seatsWithMe}/${cap}`}</span>
    : typedKey !== savedKey ? <span className="text-[11px] text-ink-muted">{seatsWithMe}/{cap} with this guest</span>
    : !compact ? <span className="text-[11px] tabular-nums text-ink-muted">{seatsWithMe}/{cap}</span> : null;
  if (compact) {
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
        {seatNote && typedKey !== savedKey ? seatNote : null}
        <input data-seat-input value={value} maxLength={30} placeholder="Table" aria-label={`Table for ${row.full_name}`}
          onChange={(e) => { setValue(e.target.value); setState('idle'); }}
          onBlur={() => { void save(); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } if (e.key === 'Escape') setValue(row.table_label || ''); }}
          className={`w-16 rounded border px-1.5 py-0.5 text-xs font-semibold text-navy ${state === 'error' ? 'border-red-400' : overBy > 0 ? 'border-red-400' : 'border-stone'}`} />
        {state === 'saving' && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-muted" />}
        {state === 'error' && <span className="text-[11px] text-red-700">Not saved</span>}
      </span>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted">
        <Armchair className="h-3.5 w-3.5" />Table
        <input data-table-input value={value} maxLength={30} placeholder="—" aria-label={`Table for ${row.full_name}`}
          onChange={(e) => { setValue(e.target.value); setState('idle'); }}
          onBlur={() => { void save(); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void next(e.currentTarget); } if (e.key === 'Escape') setValue(row.table_label || ''); }}
          className={`w-20 rounded border px-1.5 py-0.5 text-xs font-semibold text-navy ${state === 'error' || overBy > 0 ? 'border-red-400' : 'border-stone'}`} />
      </label>
      {seatNote}
      {state === 'saving' && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-muted" />}
      {state === 'saved' && <Check className="h-3.5 w-3.5 text-green-700" />}
      {state === 'error' && <span className="text-[11px] text-red-700">Not saved</span>}
      {state === 'idle' && row.table_label && (
        sentSame ? <span className="text-[11px] font-medium text-green-700" title={row.table_sent_at ? fmtDate(row.table_sent_at) : undefined}>Emailed{row.table_sent_at ? ` · ${shortDate(row.table_sent_at)}` : ''}</span>
          : row.table_status?.startsWith('failed') ? <span className="text-[11px] font-medium text-red-700" title={row.table_status}>Email failed</span>
          : <span className="text-[11px] text-ink-muted">{changed ? 'Changed · not emailed' : oldEmailOnly ? 'Final email not sent' : 'Not emailed'}</span>
      )}
      {row.table_label && !sentSame && state === 'idle' && (
        <button type="button" onClick={email} disabled={sending} title="Email this guest their table now"
          className="inline-flex items-center gap-1 rounded border border-stone px-1.5 py-0.5 text-[11px] font-semibold text-navy hover:bg-sand disabled:opacity-50">
          {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}Email
        </button>
      )}
    </div>
  );
}

function RsvpField({ row, onSaved, onAuthLost }: { row: GalaRegistration; onSaved: (r: GalaRegistration) => void; onAuthLost: () => void }) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const value = row.rsvp_status || '';
  const change = async (next: string) => {
    setSaving(true); setFailed(false);
    try { const res = await adminApi.setRsvp(row.id, (next || null) as 'attending' | 'declined' | null); onSaved(res.data); }
    catch (err) { if ((err as ApiError).status === 401) onAuthLost(); setFailed(true); }
    finally { setSaving(false); }
  };
  const tone = value === 'attending' ? 'text-green-700 border-green-300' : value === 'declined' ? 'text-red-700 border-red-300' : 'text-ink-muted border-stone';
  return (
    <div className="mt-1.5 flex items-center gap-1.5">
      <label className="text-[11px] font-semibold text-ink-muted" htmlFor={`rsvp-${row.id}`}>RSVP</label>
      <select id={`rsvp-${row.id}`} value={value} disabled={saving} onChange={(e) => change(e.target.value)}
        title={row.rsvp_at ? `Last updated ${fmtDate(row.rsvp_at)}` : 'No reply yet'}
        className={`rounded border bg-white px-1 py-0.5 text-[11px] font-semibold ${tone}`}>
        <option value="">No reply yet</option>
        <option value="attending">Attending</option>
        <option value="declined">Not attending</option>
      </select>
      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-muted" />}
      {failed && <span className="text-[11px] text-red-700">Not saved</span>}
    </div>
  );
}

function EditDetails({ row, onCancel, onDone, onAuthLost }: { row: GalaRegistration; onCancel: () => void; onDone: (message: string) => void; onAuthLost: () => void }) {
  const invited = invitationActive(row);
  const [mode, setMode] = useState<'correct' | 'replace'>('correct');
  const [form, setForm] = useState({ fullName: row.full_name, email: row.email, phone: row.phone || '', organisation: row.organisation || '', jobTitle: row.job_title || '' });
  const [sendInvitation, setSendInvitation] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  type K = keyof typeof form;
  const pick = (m: 'correct' | 'replace') => {
    setMode(m); setErrors({}); setFormError(null);
    // A representative usually comes from the same organisation, so keep that and clear the personal details.
    setForm(m === 'replace'
      ? { fullName: '', email: '', phone: '', organisation: row.organisation || '', jobTitle: '' }
      : { fullName: row.full_name, email: row.email, phone: row.phone || '', organisation: row.organisation || '', jobTitle: row.job_title || '' });
  };
  const emailChanged = form.email.trim().toLowerCase() !== row.email.toLowerCase();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true); setErrors({}); setFormError(null);
    try {
      const res = await adminApi.updateDetails(row.id, { ...form, mode, sendInvitation: mode === 'correct' && sendInvitation });
      onDone(res.message);
    } catch (err) {
      const ae = err as ApiError;
      if (ae.status === 401) onAuthLost();
      else if (ae.status === 502) onDone(ae.message);
      else { setErrors(ae.fieldErrors || {}); setFormError(ae.message); }
    } finally { setSaving(false); }
  };
  const field = (k: K, label: string, type = 'text') => (
    <div>
      <Label htmlFor={`edit-${row.id}-${k}`} className="text-sm font-medium text-ink">{label}<span className="text-red-600"> *</span></Label>
      <Input id={`edit-${row.id}-${k}`} type={type} value={form[k]} required onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} className="field mt-1 bg-white" />
      {errors[k] && <p className="mt-1 text-xs text-red-600">{errors[k]}</p>}
    </div>
  );
  return (
    <form onSubmit={submit} className="rounded-sm border border-gold/60 bg-white p-5">
      <div className="flex items-start justify-between gap-4">
        <h3 className="font-display text-lg font-semibold text-navy">Edit {row.reference}</h3>
        <button type="button" onClick={onCancel} title="Close" className="p-1.5 rounded text-ink-muted hover:bg-sand"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="What are you changing?">
        {([['correct', 'Correct details', 'Fix a typo in the name, email, phone, company or job title. Same person.'],
          ['replace', 'Replace with a representative', `Someone else attends instead of ${row.full_name}. Payment, reference${invited ? ', table and seat' : ''} stay the same.`]] as const).map(([m, title, text]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => pick(m)}
            className={`rounded-sm border p-3 text-left text-sm transition-colors ${mode === m ? 'border-navy bg-navy/5 ring-1 ring-navy' : 'border-stone hover:bg-sand/50'}`}>
            <span className="flex items-center gap-2 font-semibold text-ink">{m === 'correct' ? <Pencil className="h-4 w-4" /> : <UserCog className="h-4 w-4" />}{title}</span>
            <span className="mt-1 block text-ink-muted">{text}</span>
          </button>
        ))}
      </div>
      {mode === 'replace' && (
        <p className="mt-3 rounded-sm bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Enter the representative&rsquo;s details. {row.full_name} stays on record as the original registrant.
          {invited ? ' Their invitation link and QR code stop working, and the representative is emailed a new invitation and QR code, marked as attending.' : ' They have not paid yet, so no invitation is sent.'}
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {field('fullName', 'Full name')}
        {field('email', 'Personal email', 'email')}
        {field('phone', 'Personal phone number', 'tel')}
        {field('organisation', 'Organisation / company')}
        {field('jobTitle', 'Job title')}
      </div>
      {mode === 'correct' && invited && (
        <label className="mt-4 inline-flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={sendInvitation || false} onChange={(e) => setSendInvitation(e.target.checked)} className="h-4 w-4 accent-navy" />
          Send their invitation again{emailChanged ? ' to the new email' : ''} (same link)
        </label>
      )}
      {formError && <p className="mt-3 text-sm text-red-600">{formError}</p>}
      <div className="mt-5 flex gap-2">
        <Button type="submit" disabled={saving} className="btn-primary">
          {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : mode === 'replace' ? <UserCog className="h-4 w-4 mr-2" /> : <Check className="h-4 w-4 mr-2" />}
          {saving ? 'Saving…' : mode === 'replace' ? (invited ? 'Replace and send new invitation' : 'Replace') : 'Save changes'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} className="btn-outline">Cancel</Button>
      </div>
    </form>
  );
}
