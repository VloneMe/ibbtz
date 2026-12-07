import { Fragment, useEffect, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Container } from '../common/Container';
import { findArticle, type ArticleBlock } from '@/data/articles';
import NotFound from './NotFound';

/** Renders *italic* and **bold** inside article text. */
function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i} className="font-semibold text-navy">{part.slice(2, -2)}</strong>;
    if (part.startsWith('*')) return <em key={i}>{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function Block({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case 'h':
      return (
        <div className="mt-10">
          <h2 className="font-sans text-sm font-bold uppercase tracking-[0.16em] text-navy">{block.text}</h2>
          {block.sub && <p className="mt-1 font-display text-lg italic text-ink-muted">{block.sub}</p>}
        </div>
      );
    case 'quote':
      return (
        <blockquote className="my-10 border-y border-stone py-6 text-center font-display text-2xl font-semibold italic leading-snug text-navy sm:text-3xl">
          {block.text}
        </blockquote>
      );
    case 'list':
      return (
        <ul className="mt-5 space-y-3">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-2.5 h-2 w-2 shrink-0 bg-gold" aria-hidden="true" />
              <span>{item.lead && <strong className="font-semibold text-navy">{item.lead}</strong>}{item.lead && item.text ? ' ' : ''}{item.text}</span>
            </li>
          ))}
        </ul>
      );
    default:
      return (
        <p className={`mt-5 ${block.dropCap ? 'first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:font-display first-letter:text-6xl first-letter:font-bold first-letter:leading-[0.8] first-letter:text-navy' : ''}`}>
          {inline(block.text)}
        </p>
      );
  }
}

export default function Article() {
  const { slug } = useParams();
  const article = findArticle(slug);
  useEffect(() => { if (article) document.title = `${article.title} | IBB+ Articles`; }, [article]);
  if (!article) return <NotFound />;

  return (
    <article className="bg-ivory">
      <header className="border-b border-stone bg-white">
        <Container className="py-12 sm:py-16">
          <Link to="/articles" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-navy">
            <ArrowLeft className="h-4 w-4" />All articles
          </Link>
          <p className="mt-8 border-b-2 border-gold pb-3 font-display text-xl font-semibold text-navy sm:text-2xl">{article.category}</p>
          <h1 className="mt-6 max-w-4xl font-display text-4xl font-bold leading-[1.08] text-ink sm:text-5xl lg:text-6xl">{article.title}</h1>
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-ink">{article.kicker}</p>
          <p className="mt-2 max-w-3xl font-display text-xl italic leading-snug text-ink-muted">{article.standfirst}</p>
        </Container>
      </header>

      <Container className="py-12 sm:py-16">
        <div className="grid gap-12 lg:grid-cols-12">
          <aside className="lg:col-span-3">
            <div className="lg:sticky lg:top-28">
              <p className="border-t-2 border-navy pt-3 text-xs font-semibold uppercase tracking-[0.18em] text-ink">Written by</p>
              <div className="mt-4 flex items-center gap-4 lg:block">
                <img src={article.author.photo} alt={article.author.name} width={390} height={384}
                  className="h-24 w-24 shrink-0 rounded-sm object-cover lg:h-auto lg:w-full" />
                <div className="lg:mt-4">
                  <p className="font-display text-lg font-semibold text-ink">{article.author.name}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{article.author.role}</p>
                </div>
              </div>
            </div>
          </aside>

          <div className="font-display text-lg leading-[1.75] text-ink lg:col-span-8 lg:col-start-5">
            {article.body.map((block, i) => <Block key={i} block={block} />)}

            {article.callToAction && (
              <div className="mt-14 border-t-4 border-navy bg-white p-6 sm:p-8">
                <p className="font-sans text-xs font-semibold uppercase tracking-[0.2em] text-ink">{article.callToAction.eyebrow}</p>
                <Link to={article.callToAction.to} className="mt-2 inline-flex items-center gap-2 font-display text-2xl font-bold text-navy hover:underline sm:text-3xl">
                  {article.callToAction.title}<ArrowRight className="h-6 w-6 shrink-0" />
                </Link>
                <p className="mt-2 font-sans text-base text-ink-muted">{article.callToAction.details}</p>
                {article.callToAction.note && <p className="mt-4 border-t border-gold pt-4 font-display text-lg font-semibold text-navy">{article.callToAction.note}</p>}
              </div>
            )}
          </div>
        </div>
      </Container>
    </article>
  );
}
