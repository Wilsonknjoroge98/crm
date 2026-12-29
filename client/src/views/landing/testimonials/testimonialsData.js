// testimonialsData.js
// Not named testimonials.js: Windows treats that as the same name as
// Testimonials.js, so extensionless imports of the component resolved here.
// Every agent quote on the landing page, as data only. How a quote looks is
// decided once, in Testimonials.jsx, so no entry can restyle itself.
//
// To add one: use the wording the agent approved, word for word. The first
// entry is the section's lead quote, so keep that one short.
//   quote     the approved text, without quotation marks
//   emphasis  the phrase to darken: must appear in the quote exactly
//   photo     square headshot, 160px, in client/public/testimonials/
//   disclosure  if they were given anything for the quote, say so here
export const TESTIMONIALS = [
  {
    id: 'sam-atherton',
    name: 'Sam Atherton',
    photo: '/testimonials/sam-atherton.webp',
    quote:
      'I’ve tried every lead source out there. Get these on the phone, and pound for pound, they’re the best leads I’ve seen.',
  },
  {
    id: 'gio-tradito',
    name: 'Gio Tradito',
    photo: '/testimonials/gio-tradito.webp',
    quote:
      'These leads have worked best for me. The clients have better awareness and higher intent, and the AP is higher too. The producer page is one of my favorite features, it helps me build a reputation before meeting the prospect. The lead flow switch and the reviews system are also awesome.',
    emphasis: 'These leads have worked best for me.',
  },
  {
    id: 'cameron-johnson',
    name: 'Cameron Johnson',
    photo: '/testimonials/cameron-johnson.webp',
    quote:
      'Before GSQ I spent most of 2025 working aged leads and wasn’t making any money. By January I had $700 to my name, and I told myself if things didn’t turn around by May, I was done. These changed the game. Week in, week out, I average $5–7K in AP.',
    emphasis: 'These changed the game.',
  },
  {
    id: 'antonio-brancato',
    name: 'Antonio Brancato',
    photo: '/testimonials/antonio-brancato.webp',
    quote:
      'There was a month I paid my rent and had $14 left in my account. I was working nothing but aged leads at the time. On January 3rd I closed three GSQ second chance leads, used that to start buying fresh leads, and never looked back. GSQ played a big role in my recovery, and I put it above any other lead source. I love that the team is fair and transparent.',
    emphasis: 'I put it above any other lead source.',
  },
  {
    id: 'garrett-plekenpol',
    name: 'Garrett Plekenpol',
    photo: '/testimonials/garrett-plekenpol.webp',
    quote:
      'At our office, GSQs are the gold standard. I worked aged leads just to save up for my first pack, and the difference was obvious. I connect with GSQ clients on a deeper level than any other leads, and it helps that they can look up the reviews online. What I appreciate most is that it’s run by responsible people. It feels like a small, family-run business.',
    emphasis: 'GSQs are the gold standard.',
  },
];

// Split a quote around its emphasis so the text itself is never retyped.
export function quoteParts({ quote, emphasis }) {
  const at = emphasis ? quote.indexOf(emphasis) : -1;
  if (at < 0) return { before: quote, strong: '', after: '' };
  return {
    before: quote.slice(0, at),
    strong: emphasis,
    after: quote.slice(at + emphasis.length),
  };
}
