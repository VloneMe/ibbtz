import angelMbogoro from '@/assets/people/angel-mbogoro.jpg';

/** A piece of an article body. Inline text may use *italic* and **bold**. */
export type ArticleBlock =
  | { type: 'p'; text: string; dropCap?: boolean }
  | { type: 'h'; text: string; sub?: string }
  | { type: 'quote'; text: string }
  | { type: 'list'; items: { lead?: string; text?: string }[] };

export interface Article {
  slug: string;
  category: string;
  title: string;
  kicker: string;
  standfirst: string;
  summary: string;
  author: { name: string; role: string; photo: string };
  body: ArticleBlock[];
  callToAction?: { eyebrow: string; title: string; to: string; details: string; note?: string };
}

export const ARTICLES: Article[] = [
  {
    slug: 'two-architects-one-code',
    category: 'Leadership & National Development',
    title: 'Two Architects, One Code: The Builders and the Inheritors',
    kicker: 'The Impact Business Awards 2026',
    standfirst: 'From Blueprint to Next Chapter: The Architects of Legacy Meet the Architects of Tomorrow',
    summary: 'An institution is a decision that outlives its decision-makers. Ahead of the Impact Business Awards 2026, Angel Mbogoro asks how the builders and the inheritors of our institutions can carry what works forward.',
    author: { name: 'Angel Mbogoro', role: 'Founder and Managing Director, Impact Advisory Africa; Convener, IBB+ and IBA', photo: angelMbogoro },
    body: [
      { type: 'p', dropCap: true, text: 'In our previous column, we asked what legacy we are leaving. This time we turn to the people who hold the answer. An institution is a decision that outlives its decision-makers. Behind every functioning system, whether a ministry, a bank, a hospital or a board, are years of drafting, testing, correcting and persuading. Most of that work was quiet and left no photographs. The question for any leader is whether that success depends on exceptional individuals, or on people and systems able to carry it forward. It is the question at the heart of *The Legacy Code: People, Institutions and the Future We Build*, the theme of the Impact Business Awards 2026 on 11 December.' },
      { type: 'h', text: 'What a manual cannot hold' },
      { type: 'p', text: 'Institutions keep records, but records carry only part of what a builder knows. The philosopher Michael Polanyi argued that we know more than we can tell. A seasoned leader senses when a negotiation is about to turn, which risk is real and which is noise, and when to wait. This tacit knowledge moves only through conversation, observation and trust. A policy can be archived, but the judgment behind it has to be heard.' },
      { type: 'quote', text: 'What will remain useful because we chose to build it?' },
      { type: 'h', text: 'Panel one: The Architects of Legacy', sub: 'Institutions, People and Enterprises That Endure' },
      { type: 'p', text: 'Leaders who have served, built and given more than they took share what they know, in three parts.' },
      { type: 'list', items: [
        { lead: 'Institutions and trust.', text: 'How trust is built in routine moments, such as a permit issued on time, long before a crisis tests it.' },
        { lead: 'People and leadership.', text: 'Leadership is a pipeline and not a position, and the managers closest to the team carry the culture.' },
        { lead: 'Enterprises that endure.', text: 'What allows a business to keep creating jobs and value long after its founders have stepped back.' },
      ] },
      { type: 'p', text: 'All three serve Tanzania Development Vision 2050, an ambition that will outlive every officeholder and whose custodians are its institutions.' },
      { type: 'h', text: 'Panel two: The Architects of Tomorrow', sub: 'Receiving the Legacy, Shaping the Code' },
      { type: 'p', text: 'If the first panel tells us what was built, the second asks what comes next. Emerging leaders speak about how the next generation receives what has been built and shapes what comes after. The two verbs matter: receive, then shape. A legacy is not a finished building to be guarded. It is a code to be understood first, then carried forward and improved.' },
      { type: 'p', text: 'The writer G.K. Chesterton advised finding out why a fence was put up before taking it down. The builders know why each fence stands, and the inheritors know where the road now leads. Each needs the other to decide wisely which fences to keep.' },
      { type: 'h', text: 'What leaders can do' },
      { type: 'p', text: 'The concept note behind the day points to three practices that any organisation can start now:' },
      { type: 'list', items: [
        { lead: 'Prepare successors before they are needed.' },
        { lead: 'Transfer knowledge instead of protecting it.' },
        { lead: 'Trust people to grow beyond the roles in which they began.' },
      ] },
      { type: 'p', text: 'The Swahili proverb *haba na haba hujaza kibaba* says that little by little fills the measure. Institutions are built that way, one patient contribution after another. Legacy begins with the choices we make now, long before a leader leaves office.' },
      { type: 'h', text: 'An invitation' },
      { type: 'p', text: 'Both conversations take place on 11 December at the Hyatt Hotel in Dar es Salaam, convened by **Impact Business Breakfast Plus (IBB+)** and the **Impact Business Awards**. We warmly invite partners, leaders, institutions and young professionals to join us.' },
    ],
    callToAction: {
      eyebrow: 'Join the conversation',
      title: 'Register to RSVP: ibbplus.com/award',
      to: '/award',
      details: 'Friday, 11 December 2026  |  Hyatt Hotel, Dar es Salaam',
      note: 'Under the patronage of Ambassador Ami R. Mpungwe',
    },
  },
];

export const findArticle = (slug?: string) => ARTICLES.find((a) => a.slug === slug);
