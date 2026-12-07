import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Container } from '../common/Container';
import Reveal from '@/components/common/Reveal';
import { ARTICLES } from '@/data/articles';

export default function Articles() {
  useEffect(() => { document.title = 'Articles | IBB+ Impact Business Breakfast Tanzania'; }, []);
  return (
    <>
      <section className="bg-navy-deep text-white">
        <Container className="py-16 sm:py-24">
          <p className="eyebrow text-gold-soft">Articles</p>
          <h1 className="mt-5 max-w-3xl font-display text-4xl font-semibold leading-[1.1] sm:text-5xl">Ideas on leadership, institutions and Tanzania&rsquo;s future</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-white/80">Columns and commentary from the conveners of IBB+ and the Impact Business Awards.</p>
        </Container>
      </section>
      <section className="section bg-ivory">
        <Container>
          <div className="grid gap-8">
            {ARTICLES.map((a) => (
              <Reveal key={a.slug}>
                <Link to={`/articles/${a.slug}`} className="group grid gap-6 rounded-sm border border-stone bg-white p-6 transition-shadow hover:shadow-lg sm:grid-cols-[auto,1fr] sm:p-8">
                  <img src={a.author.photo} alt="" aria-hidden="true" className="h-28 w-28 rounded-sm object-cover" />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold">{a.category}</p>
                    <h2 className="mt-2 font-display text-2xl font-bold leading-tight text-navy group-hover:underline sm:text-3xl">{a.title}</h2>
                    <p className="mt-3 leading-relaxed text-ink-muted">{a.summary}</p>
                    <p className="mt-4 text-sm text-ink"><span className="font-semibold">{a.author.name}</span> · {a.author.role}</p>
                    <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-navy">Read the article <ArrowRight className="h-4 w-4" /></span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>
    </>
  );
}
