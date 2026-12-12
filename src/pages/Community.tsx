import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle, Loader2, Users } from 'lucide-react';
import { Container } from '../common/Container';
import Reveal from '@/components/common/Reveal';
import { guestPrefill, joinCommunity, CommunityError, type CommunityInput } from '@/services/communityApi';

const EMPTY: CommunityInput = { name: '', email: '', phone: '', organisation: '', role: '', interests: '' };

export default function Community() {
  useEffect(() => { document.title = 'Join the IBB+ Community | IBB+ Impact Business Breakfast'; }, []);
  const [params] = useSearchParams();
  const token = params.get('t');
  const [form, setForm] = useState<CommunityInput>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { updated: boolean }>(null);

  // Opened from the thank-you email: fill in what we already know.
  useEffect(() => {
    let live = true;
    guestPrefill(token).then((p) => { if (live && p) setForm((f) => ({ ...f, ...p })); });
    return () => { live = false; };
  }, [token]);

  const set = (k: keyof CommunityInput) => (e: { target: { value: string } }) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: '' })); };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true); setError(null); setErrors({});
    try {
      const website = (e.currentTarget.elements.namedItem('website') as HTMLInputElement | null)?.value || '';
      setDone(await joinCommunity({ ...form, website, t: token || undefined }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const ce = err as CommunityError;
      setErrors(ce.errors || {}); setError(ce.message);
    } finally { setBusy(false); }
  };

  const field = (k: keyof CommunityInput, label: string, opts: { type?: string; auto?: string; placeholder?: string } = {}) => (
    <div>
      <label htmlFor={`c-${k}`} className="field-label">{label} *</label>
      <input id={`c-${k}`} type={opts.type || 'text'} value={form[k] as string} onChange={set(k)} autoComplete={opts.auto} placeholder={opts.placeholder}
        className={`field ${errors[k] ? 'border-red-500' : ''}`} aria-invalid={!!errors[k]} />
      {errors[k] && <p className="mt-1 text-sm text-red-600">{errors[k]}</p>}
    </div>
  );

  return (
    <>
      <section className="border-b border-stone bg-ivory">
        <Container className="py-16 sm:py-20">
          <p className="eyebrow">IBB+ Community</p>
          <h1 className="mt-5 max-w-2xl font-display text-4xl font-semibold leading-[1.1] text-navy sm:text-5xl">Join the IBB+ Community</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-muted">A community of leaders committed to serious conversation about our people, our institutions, our enterprises and our nation. Register below and our Secretariat will be in touch with further information.</p>
        </Container>
      </section>
      <section className="section bg-ivory">
        <Container>
          <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
            <Reveal className="lg:col-span-4">
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink">What happens next</h2>
              <ul className="mt-5 space-y-4 text-ink-muted">
                <li><span className="font-semibold text-ink">We receive your details.</span> They go straight to the IBB+ Secretariat.</li>
                <li><span className="font-semibold text-ink">We get in touch.</span> The Secretariat will contact you with further information about the community.</li>
                <li><span className="font-semibold text-ink">See you at IBB+ 2027.</span> We look forward to continuing this journey together.</li>
              </ul>
              <p className="mt-8 text-sm leading-relaxed text-ink-muted">Questions? Call <a href="tel:+255748111183" className="font-semibold text-navy">+255 748 111 183</a> or email <a href="mailto:ibb@impactadvisory.co.tz" className="font-semibold text-navy">ibb@impactadvisory.co.tz</a>.</p>
            </Reveal>
            <Reveal delay={0.1} className="lg:col-span-8">
              <div className="rounded-sm border border-stone bg-white p-6 sm:p-8">
                {done ? (
                  <div className="py-8 text-center sm:py-12">
                    <div className="mb-6 flex justify-center"><div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-green-200 bg-green-50"><CheckCircle className="h-12 w-12 text-green-600" /></div></div>
                    <h3 className="mb-4 font-display text-2xl font-semibold text-ink sm:text-3xl">{done.updated ? 'Your details are updated' : 'Welcome to the IBB+ Community'}</h3>
                    <p className="mx-auto max-w-xl text-lg leading-relaxed text-ink-muted">Thank you, {form.name.split(/\s+/)[0] || 'and welcome'}. Our Secretariat has received your details and will be in touch with further information.</p>
                  </div>
                ) : (
                  <>
                    <div className="mb-6 flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-navy"><Users className="h-6 w-6 text-white" /></div>
                      <h3 className="font-display text-2xl font-semibold text-ink sm:text-3xl">Register your interest</h3>
                    </div>
                    {error && <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">{error}</div>}
                    <form onSubmit={submit} noValidate className="space-y-5">
                      <div className="grid gap-5 sm:grid-cols-2">
                        {field('name', 'Full name', { auto: 'name' })}
                        {field('email', 'Email address', { type: 'email', auto: 'email' })}
                        {field('phone', 'Phone number', { type: 'tel', auto: 'tel', placeholder: '+255 7XX XXX XXX' })}
                        {field('organisation', 'Organisation', { auto: 'organization' })}
                      </div>
                      {field('role', 'Role / title', { auto: 'organization-title' })}
                      <div>
                        <label htmlFor="c-interests" className="field-label">What would you like from IBB+? <span className="font-normal normal-case tracking-normal text-ink-muted">(optional)</span></label>
                        <textarea id="c-interests" rows={4} maxLength={1500} value={form.interests} onChange={set('interests')} className="field resize-none"
                          placeholder="Topics you care about, how you would like to take part, or how you could contribute." />
                      </div>
                      <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
                        <label htmlFor="c-website">Website</label><input id="c-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
                      </div>
                      <button type="submit" disabled={busy} className="btn-primary w-full py-3.5 text-base">
                        {busy ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />Sending…</> : 'Join the IBB+ Community'}
                      </button>
                    </form>
                  </>
                )}
              </div>
            </Reveal>
          </div>
        </Container>
      </section>
    </>
  );
}
