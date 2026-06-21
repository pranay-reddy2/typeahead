// Auto-detects localhost vs production
export const API_BASE =
  window.location.hostname === 'localhost'
    ? 'http://localhost:8000'
    : import.meta.env.VITE_API_URL || 'http://localhost:8000'

// ── Mock data (used when backend is unreachable) ──────────────────────
const MOCK = {
  '':    ['youtube','google','chatgpt','amazon','instagram','ipl final','netflix','github','zomato','spotify'],
  f:     ['facebook','flipkart','flight booking','fastapi','face cream','fortnite','freepik'],
  fa:    ['facebook','face cream','facetime','facts','fantasy cricket','fastapi'],
  fac:   ['facebook','facetime','face cream','facts'],
  face:  ['facebook','facetime','face cream','face mask'],
  faceb: ['facebook','facebook marketplace','facebook login'],
  g:     ['google','gmail','google maps','github','gpt','groww'],
  go:    ['google','google maps','google translate','google drive','goodreads'],
  gi:    ['github','giphy'],
  git:   ['github','git commands','gitlab'],
  y:     ['youtube','youtube music','yahoo','yelp','yarn'],
  yo:    ['youtube','youtube music','yoga poses'],
  you:   ['youtube','youtube music','youtube shorts'],
  n:     ['netflix','nykaa','nba','node js','npm'],
  ne:    ['netflix','netlify','news'],
  p:     ['python tutorial','prime video','pinterest','paytm'],
  py:    ['python tutorial','python download','pypi'],
  s:     ['spotify','stackoverflow','swiggy','snapchat'],
  sp:    ['spotify','splitwise'],
  z:     ['zomato','zerodha','zoom'],
  zo:    ['zomato','zoom'],
  i:     ['instagram','ipl 2025','ipl final','indigo flights'],
  ip:    ['ipl 2025','ipl final','iphone 16'],
  u:     ['uber','udemy','upstox'],
  c:     ['chatgpt','coursera','cricbuzz','cricket score'],
  ch:    ['chatgpt','chrome','chess'],
  a:     ['amazon','amazon prime','airtel','asus'],
  am:    ['amazon','amazon prime','amazon fresh'],
  t:     ['twitter','typeform','trello','tata motors'],
  r:     ['reddit','react js','razorpay','replit'],
  re:    ['reddit','react js','replit'],
  w:     ['whatsapp','walmart','wikipedia'],
  wh:    ['whatsapp','whatsapp web'],
}

const SCORES = {
  youtube:9.4,google:9.5,chatgpt:8.9,amazon:9.0,instagram:8.8,
  'ipl final':8.9,netflix:8.5,twitter:8.6,github:8.3,zomato:7.8,
  facebook:9.2,gmail:9.1,flipkart:8.4,facetime:6.8,'face cream':7.0,
  spotify:7.9,swiggy:7.7,uber:7.5,groww:7.0,zerodha:7.2,
  'google maps':8.6,'youtube music':8.0,'ipl 2025':8.0,
  'cricket score':7.8,'python tutorial':7.5,'react js':7.3,
  stackoverflow:8.1,'node js':7.1,fastapi:6.9,
}

export const ICONS = {
  youtube:'▶️', google:'🔍', gmail:'📧', facebook:'👤', amazon:'📦',
  instagram:'📸', twitter:'🐦', netflix:'🎬', github:'💻', zomato:'🍽️',
  spotify:'🎵', flipkart:'🛒', swiggy:'🛵', uber:'🚗', groww:'📈',
  zerodha:'📊', chatgpt:'🤖', 'node js':'🟢', 'react js':'⚛️',
  'python tutorial':'🐍', 'google maps':'🗺️', 'youtube music':'🎶',
  'ipl final':'🏆', 'ipl 2025':'🏏', 'cricket score':'🏏',
  stackoverflow:'💬', whatsapp:'💬', reddit:'🤜',
}

export function getIcon(q) {
  for (const [k, v] of Object.entries(ICONS)) {
    if (q.toLowerCase().includes(k)) return v
  }
  return '🔍'
}

export function mockSuggest(prefix) {
  const q = prefix.toLowerCase().trim()
  for (let l = q.length; l >= 0; l--) {
    const key = q.slice(0, l)
    if (MOCK[key]) {
      return MOCK[key].map(s => ({
        query: s,
        score: SCORES[s] ?? (5 + Math.random() * 2),
        source: 'mock',
      }))
    }
  }
  return []
}

export const TRENDING_INIT = {
  'ipl final': 47, 'world cup 2026': 38, chatgpt: 35,
  'budget 2025': 29, 'ipl 2025': 24, 'cricket score': 18,
  netflix: 15, github: 12, zomato: 10, youtube: 9,
}

export const SIMULATE_POOL = [
  'ipl final','chatgpt','github','netflix','swiggy',
  'zerodha','youtube','cricket score','amazon','zomato',
]

export const RANDOM_POOL = [
  'facebook','google','youtube','netflix','amazon','github',
  'chatgpt','python tutorial','react js','cricket score',
  'zomato','swiggy','ipl final','spotify',
]
