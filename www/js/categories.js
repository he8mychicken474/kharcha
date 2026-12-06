// Spending brackets and the keywords that map merchants into them.
// Longest keyword match wins, so "barbeque nation" beats "bar".

export const CATEGORIES = [
  { id: 'food', name: 'Food delivery', icon: '🍔', color: '#f97316',
    keywords: ['zomato', 'swiggy', 'eatsure', 'dominos', 'domino', 'pizza hut', 'kfc', 'mcdonald', 'burger king', 'faasos', 'box8', 'eatfit', 'behrouz', 'ovenstory', 'lunchbox', 'magicpin'] },
  { id: 'groceries', name: 'Groceries', icon: '🛒', color: '#22c55e',
    keywords: ['zepto', 'blinkit', 'grofers', 'bigbasket', 'instamart', 'swiggy instamart', 'dmart', 'jiomart', 'reliance fresh', 'reliance smart', 'more retail', 'spencers', 'supermarket', 'kirana', 'general store', 'flipkart minutes', 'bb now', 'dunzo'] },
  { id: 'transport', name: 'Transport', icon: '🛺', color: '#3b82f6',
    keywords: ['uber', 'ola', 'olacabs', 'rapido', 'namma yatri', 'blusmart', 'yulu', 'irctc', 'metro', 'redbus', 'abhibus', 'indigo', 'air india', 'akasa', 'makemytrip', 'ixigo', 'fastag', 'petrol', 'hpcl', 'bpcl', 'iocl', 'indian oil', 'fuel', 'parking'] },
  { id: 'dining', name: 'Restaurants & cafes', icon: '☕', color: '#eab308',
    keywords: ['restaurant', 'cafe', 'café', 'starbucks', 'chaayos', 'third wave', 'blue tokai', 'barbeque', 'barbeque nation', 'dineout', 'eazydiner', 'bistro', 'dhaba', 'canteen', 'mess', 'bakery', 'haldiram', 'theobroma', 'chai point', 'tea', 'juice', 'kitchen', 'diner', 'eatery', 'food court'] },
  { id: 'nightlife', name: 'Going out & alcohol', icon: '🍻', color: '#a855f7',
    keywords: ['bar', 'pub', 'brewery', 'brewing', 'brew', 'wine', 'liquor', 'beer', 'club', 'lounge', 'spirits', 'toit', 'hard rock', 'social', 'tavern', 'taproom', 'wines', 'drinks'] },
  { id: 'shopping', name: 'Shopping', icon: '🛍️', color: '#ec4899',
    keywords: ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'decathlon', 'h&m', 'zara', 'uniqlo', 'croma', 'reliance digital', 'tata cliq', 'snitch', 'bewakoof', 'souled store', 'lenskart', 'ikea'] },
  { id: 'subscriptions', name: 'Subscriptions', icon: '🔁', color: '#06b6d4',
    keywords: ['netflix', 'spotify', 'hotstar', 'jiohotstar', 'disney', 'prime video', 'amazon prime', 'youtube', 'youtube premium', 'apple', 'google play', 'google one', 'chatgpt', 'openai', 'notion', 'linkedin', 'sonyliv', 'zee5', 'audible', 'icloud', 'adobe', 'canva', 'github', 'claude', 'anthropic'] },
  { id: 'bills', name: 'Bills & recharge', icon: '📱', color: '#64748b',
    keywords: ['airtel', 'jio', 'vodafone', 'vi prepaid', 'bsnl', 'recharge', 'electricity', 'bescom', 'tata power', 'adani electricity', 'act fibernet', 'broadband', 'rent', 'maintenance', 'hostel', 'water bill', 'gas bill', 'mahanagar gas', 'indane'] },
  { id: 'entertainment', name: 'Movies & fun', icon: '🎬', color: '#f43f5e',
    keywords: ['bookmyshow', 'pvr', 'inox', 'cinepolis', 'paytm insider', 'district', 'steam', 'playstation', 'xbox', 'gaming', 'smaaash', 'timezone', 'bowling', 'concert'] },
  { id: 'education', name: 'Education', icon: '📚', color: '#14b8a6',
    keywords: ['coursera', 'udemy', 'college', 'university', 'institute', 'fees', 'tuition', 'stationery', 'xerox', 'photocopy', 'book', 'books', 'leetcode', 'unacademy', 'byju', 'physicswallah', 'exam'] },
  { id: 'health', name: 'Health & fitness', icon: '💊', color: '#84cc16',
    keywords: ['pharmacy', 'chemist', 'medical', 'apollo', 'medplus', '1mg', 'tata 1mg', 'pharmeasy', 'netmeds', 'hospital', 'clinic', 'gym', 'cult', 'cultfit', 'practo', 'diagnostic'] },
  { id: 'transfers', name: 'Sent to people', icon: '👥', color: '#94a3b8', keywords: [] },
  { id: 'other', name: 'Other', icon: '📦', color: '#78716c', keywords: [] },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
export const INCOME = { id: 'income', name: 'Money in', icon: '💰', color: '#10b981' };

const PERSON_VPA = /^(\d{10}|[a-z]+(\.[a-z]+)?\d{0,4})@(ok(sbi|axis|hdfcbank|icici)|ybl|ibl|axl|paytm|apl|upi|yapl|fam|naviaxis|superyes|kotak|sbi|icici|hdfcbank|axisbank)$/i;

function matches(text, kw) {
  if (kw.length <= 4) {
    return new RegExp(`(^|[^a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text);
  }
  return text.includes(kw);
}

/** Pick a category for a merchant. `rules` maps merchantKey -> categoryId (user overrides). */
export function categorize(merchantKey, rawVpa = '', rules = {}) {
  if (!merchantKey) return 'other';
  if (rules[merchantKey]) return rules[merchantKey];
  const text = `${merchantKey} ${rawVpa}`.toLowerCase();
  let best = null, bestLen = 0;
  for (const cat of CATEGORIES) {
    for (const kw of cat.keywords) {
      if (kw.length > bestLen && matches(text, kw)) { best = cat.id; bestLen = kw.length; }
    }
  }
  if (best) return best;
  if (rawVpa && PERSON_VPA.test(rawVpa)) return 'transfers';
  return 'other';
}
