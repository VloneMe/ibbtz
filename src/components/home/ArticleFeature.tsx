import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Container } from '../../common/Container';
import Reveal from '@/components/common/Reveal';
import { ARTICLES } from '@/data/articles';

/** Home page feature for the latest article. */
const ArticleFeature = () => {
  const a = ARTICLES[0];
  if (!a) return null;
  return (
    <section className="section bg-white" aria-labelledby="article-feature-title">
      <Container>
        <Reveal className="grid items-center gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-4">
            <p className="eyebrow">From the convener</p>
            <div className="mt-6 flex items-center gap-4">
              <img src={a.author.photo} alt={a.author.name} className="h-20 w-20 rounded-sm object-cover" />
              <div>
                <p className="font-display text-lg font-semibold text-ink">{a.author.name}</p>
                <p className="text-sm leading-snug text-ink-muted">{a.author.role}</p>
              </div>
            </div>
          </div>
          <div className="border-l-4 border-gold pl-6 sm:pl-10 lg:col-span-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-muted">{a.category}</p>
            <h2 id="article-feature-title" className="mt-3 font-display text-3xl font-bold leading-tight text-navy sm:text-4xl">{a.title}</h2>
            <p className="mt-4 text-lg leading-relaxed text-ink-muted">{a.summary}</p>
            <Link to={`/articles/${a.slug}`} className="btn-primary mt-8">
              Read the article <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </Reveal>
      </Container>
    </section>
  );
};

export default ArticleFeature;
