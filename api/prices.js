const { kv } = require('@vercel/kv')

const CACHE_KEY = 'prices_v1'
const CACHE_TTL = 7200 // 2h

// Shopify stores only — Zara/Bershka bloquent le scraping serveur
const PRODUCTS = [
  { id: 'knit-808',               host: '808.vision',        handle: 'knit-mesh-black' },
  { id: 'pull-rose-scuffers',     host: 'scuffers.com',       handle: 'original-pink-hoodie' },
  { id: 'pull-mariniere-scuffers',host: 'scuffers.com',       handle: 'carpet-yellow-hoodie' },
  { id: 'jogging-divinbydivin',   host: 'divinbydivin.com',   handle: 'black-line-jogger' },
  { id: 'akimbo-lows',            host: 'www.vicinityclo.de', handle: 'akimbo-lows-serge-blues' },
  { id: 'jogger-vicinity-black',  host: 'www.vicinityclo.de', handle: 'inside-out-jogger-black-1', variant: '52076776554762' },
  { id: 'bentley-navy-scuffers',  host: 'scuffers.com',       handle: 'bentley-navy-zipper' },
  { id: 'ivory-denim-pepe',       host: 'pepestudio.store',   handle: 'ivory-raw-denim-pant-copie', variant: '53498221756759' },
  { id: 'darkblue-denim-pepe',    host: 'pepestudio.store',   handle: 'dark-blue-raw-denim-pant', variant: '51223403299159' },
]

function fmt(raw) {
  const n = parseFloat(raw)
  if (isNaN(n)) return null
  return n.toFixed(n % 1 === 0 ? 0 : 2).replace('.', ',') + '€'
}

async function shopifyPrice({ host, handle, variant }) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 5000)
  try {
    const r = await fetch(`https://${host}/products/${handle}.json`, {
      headers: { Accept: 'application/json' },
      signal: ctrl.signal
    })
    clearTimeout(timer)
    if (!r.ok) return null
    const data = await r.json()
    const vars = data.product?.variants || []
    const v = variant ? (vars.find(x => x.id.toString() === variant) || vars[0]) : vars[0]
    return v ? fmt(v.price) : null
  } catch {
    clearTimeout(timer)
    return null
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  res.setHeader('Cache-Control', 'no-store')

  try {
    const cached = await kv.get(CACHE_KEY)
    if (cached?.fetchedAt && Date.now() - cached.fetchedAt < CACHE_TTL * 1000) {
      return res.json(cached.prices)
    }

    const entries = await Promise.all(
      PRODUCTS.map(async p => [p.id, await shopifyPrice(p)])
    )
    const prices = Object.fromEntries(entries.filter(([, v]) => v))

    await kv.set(CACHE_KEY, { prices, fetchedAt: Date.now() }, { ex: CACHE_TTL })
    res.json(prices)
  } catch (err) {
    console.error('prices error:', err)
    res.json({})
  }
}
