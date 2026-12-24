// Offline "writing assistant" for review text. Pure templates: no network calls, no AI service.

export const QUICK_PHRASES = [
  'Great quality tiles',
  'Wide range of designs',
  'Helpful and polite staff',
  'Best prices in town',
  'Quick delivery',
  'Clean and well-organised showroom',
  'Explained every option patiently',
  'Highly recommended',
];

// Last word typed -> words/phrases that commonly follow it.
const NEXT_WORDS = {
  great: ['quality', 'service', 'collection'],
  good: ['quality', 'service', 'prices'],
  excellent: ['quality', 'service', 'collection'],
  best: ['prices in town', 'quality', 'service'],
  amazing: ['collection', 'designs', 'service'],
  wide: ['range of designs', 'variety of tiles', 'collection'],
  staff: ['was very helpful', 'was polite and friendly', 'explained everything patiently'],
  team: ['was very helpful', 'was polite and friendly', 'delivered on time'],
  very: ['helpful staff', 'good quality', 'friendly service'],
  quick: ['delivery', 'service', 'billing'],
  fast: ['delivery', 'service', 'billing'],
  timely: ['delivery', 'service', 'support'],
  highly: ['recommended', 'recommended to everyone', 'satisfied with the service'],
  tiles: ['are of great quality', 'look beautiful', 'were delivered on time'],
  quality: ['is excellent', 'is very good', 'tiles at a fair price'],
  prices: ['are very reasonable', 'are the best in town', 'are fair'],
  price: ['is very reasonable', 'is fair for the quality', 'is the best in town'],
  showroom: ['is clean and well organised', 'has a wide range of designs', 'is easy to visit'],
  delivery: ['was quick and safe', 'was on time', 'was well handled'],
  service: ['was excellent', 'was quick and friendly', 'is truly great'],
  helpful: ['and polite staff', 'and friendly team', 'in choosing the right tiles'],
  friendly: ['and helpful staff', 'service', 'behaviour'],
  thank: ['you BDM Tiles', 'you for the great service', 'you to the whole team'],
  thanks: ['to the whole team', 'for the great service', 'for the help'],
  i: ['am very happy with', 'highly recommend BDM Tiles', 'loved the collection'],
  we: ['are very happy with', 'loved the designs', 'got everything we needed'],
  happy: ['with the quality', 'with the service', 'with my purchase'],
  recommend: ['BDM Tiles to everyone', 'this shop', 'them for good tiles'],
  designs: ['are beautiful', 'are modern and stylish', 'were many to choose from'],
  collection: ['is amazing', 'is very good', 'has something for everyone'],
};

const DEFAULT_NEXT = ['Great quality tiles', 'Helpful and polite staff', 'Highly recommended'];

const POSITIVE = [
  'The quality of the tiles is great.',
  'There is a wide range of designs to choose from.',
  'The staff was helpful and polite.',
  'The prices are the best in town.',
  'The delivery was quick and safe.',
  'The showroom is clean and well organised.',
  'Every option was explained patiently.',
];

const CLOSERS = ['Highly recommended!', 'I would happily recommend BDM Tiles to everyone.'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

const shuffle = (list) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Append a phrase as a sentence: fixes spacing, capital letter and the full stop. */
export function appendSentence(text, phrase) {
  const clean = String(phrase || '').trim();
  if (!clean) return text;
  const sentence = `${capitalise(clean)}${/[.!?]$/.test(clean) ? '' : '.'}`;
  const base = String(text || '').replace(/\s+$/, '');
  if (!base) return sentence;
  const ended = /[.!?]$/.test(base) ? base : `${base}.`;
  return `${ended} ${sentence}`;
}

/** Up to 3 completions for the last word typed. Empty when the text is empty or ends with punctuation. */
export function nextPhraseSuggestions(text) {
  const raw = String(text || '');
  if (!raw.trim() || /[.!?]\s*$/.test(raw)) return [];
  const words = raw.trim().toLowerCase().replace(/[^a-z\s']/g, ' ').split(/\s+/).filter(Boolean);
  const last = words[words.length - 1];
  return (NEXT_WORDS[last] || (words.length < 2 ? DEFAULT_NEXT : [])).slice(0, 3);
}

/** Insert a completion after the current text (adds a space when needed). */
export function applyCompletion(text, completion) {
  const base = String(text || '').replace(/\s+$/, '');
  return `${base} ${completion}`.trim();
}

/** A short 2-3 sentence review from random positive phrases. */
export function composeReview() {
  const [a, b, c] = shuffle(POSITIVE);
  return [a, b, `${c} ${pick(CLOSERS)}`].join(' ');
}

/** WhatsApp message text. `link` may be empty. */
export function buildWhatsAppMessage(name, link) {
  const who = String(name || '').trim();
  const hello = who ? `Hello ${who}, thank you` : 'Hello, thank you';
  if (link) return `${hello} for visiting BDM Tiles! Please share your experience here: ${link}`;
  return `${hello} for visiting BDM Tiles! We hope you liked our tiles and service.`;
}
