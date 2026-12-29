/**
 * UltraThrift API (Cloudflare Worker)
 *
 * Provides real listing data (with real product images) without requiring any
 * marketplace developer account:
 *
 * - Poshmark: parses the public server-rendered search page (48 real listings /
 *   page, with images, titles, prices, sizes and listing links). If direct
 *   access is blocked from Cloudflare IPs, falls back to Jina Reader's public
 *   text proxy. No API keys required.
 * - eBay: optional official Browse API when EBAY_CLIENT_ID / EBAY_CLIENT_SECRET
 *   are set as Worker secrets; otherwise returns a direct search link.
 * - Depop, Vinted, GOAT, Grailed, Mercari, ThredUp: direct search links.
 *   These sites currently require approved partner APIs / paid scraping APIs.
 *
 * Deploy: `cd worker && npx wrangler deploy` (or paste into Cloudflare Dashboard).
 * Then point the frontend at the worker URL via window.ULTRATHRIFT_API_BASE or ?api=...
 *
 * Note: parsing a public HTML page can break if Poshmark changes its markup or
 * blocks automated requests. It is intended for a personal/demo project; check
 * the platform's Terms of Service before higher-volume use.
 */

const PLATFORM_META = {
  ebay: { name: 'eBay' },
  poshmark: { name: 'Poshmark' },
  depop: { name: 'Depop' },
  vinted: { name: 'Vinted' },
  goat: { name: 'GOAT' },
  grailed: { name: 'Grailed' },
  mercari: { name: 'Mercari' },
  thredup: { name: 'ThredUp' },
};

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = env.ALLOWED_ORIGIN || '*';
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'public, max-age=120',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      return json({ ok: true, service: 'ultrathrift-api', endpoints: ['/api/search'] }, 200, cors);
    }

    if (url.pathname === '/api/search') {
      try {
        const cache = caches.default;
        const cached = request.method === 'GET' ? await cache.match(request) : null;
        if (cached) return cached;

        const q = (url.searchParams.get('q') || '').trim();
        const platforms = parsePlatforms(url.searchParams.get('platforms'));
        const limit = clampInt(url.searchParams.get('limit'), 48, 1, 96);
        const offset = clampInt(url.searchParams.get('offset'), 0, 0, 500);
        const filters = {
          size: (url.searchParams.get('size') || '').trim(),
          color: (url.searchParams.get('color') || '').trim(),
          brand: (url.searchParams.get('brand') || '').trim(),
          minPrice: toNum(url.searchParams.get('minPrice')),
          maxPrice: toNum(url.searchParams.get('maxPrice')),
          sort: (url.searchParams.get('sort') || 'relevance').trim(),
        };

        if (!q) return json({ ok: false, error: 'Missing q parameter' }, 400, cors);

        const result = await searchAll({ q, platforms, limit, offset, filters, env });
        const response = json(result, 200, cors);
        if (result.ok && result.total > 0) {
          response.headers.set('Cache-Control', 'public, max-age=300');
          await cache.put(request, response.clone());
        }
        return response;
      } catch (err) {
        return json({ ok: false, error: err?.message || 'Search failed' }, 500, cors);
      }
    }

    return json({ ok: false, error: 'Not found' }, 404, cors);
  }
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders }
  });
}

function parsePlatforms(value) {
  const raw = (value || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const allowed = raw.filter(p => PLATFORM_META[p]);
  return allowed.length ? Array.from(new Set(allowed)) : Object.keys(PLATFORM_META);
}

function clampInt(v, fallback, min, max) {
  const n = parseInt(v ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function buildQuery(q, filters) {
  const parts = [q];
  if (filters.brand && !q.toLowerCase().includes(filters.brand.toLowerCase())) parts.push(filters.brand);
  if (filters.color && !q.toLowerCase().includes(filters.color.toLowerCase())) parts.push(filters.color);
  if (filters.size && !q.toLowerCase().includes(filters.size.toLowerCase())) {
    parts.push(/^\d+$/.test(filters.size) ? `size ${filters.size}` : filters.size);
  }
  return parts.join(' ').trim();
}

function platformSearchUrl(platform, q) {
  const enc = encodeURIComponent(q);
  switch (platform) {
    case 'ebay': return `https://www.ebay.com/sch/i.html?_nkw=${enc}&_sacat=11450&_sop=12`;
    case 'poshmark': return `https://poshmark.com/search?query=${enc}&type=listings&src=dir`;
    case 'depop': return `https://www.depop.com/search/?q=${enc}`;
    case 'vinted': return `https://www.vinted.com/catalog?search_text=${enc}`;
    case 'goat': return `https://www.goat.com/search?query=${enc}`;
    case 'grailed': return `https://www.grailed.com/shop?query=${enc}`;
    case 'mercari': return `https://www.mercari.com/search/?keyword=${enc}`;
    case 'thredup': return `https://www.thredup.com/shop?text=${enc}`;
    default: return '#';
  }
}

async function searchAll({ q, platforms, limit, offset, filters, env }) {
  const query = buildQuery(q, filters);

  const tasks = platforms.map(async (platform) => {
    const searchUrl = platformSearchUrl(platform, query);
    try {
      if (platform === 'poshmark') {
        const out = await searchPoshmark({ q: query, limit, offset });
        return { platform, ok: true, items: out.items, searchUrl, source: out.source };
      }
      if (platform === 'ebay' && env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET) {
        const items = await searchEbayBrowseApi({ q: query, limit, offset, filters, env });
        return { platform, ok: true, items, searchUrl, source: 'ebay_browse_api' };
      }
      // No approved public API for this platform: provide a real destination, no fake listings.
      return {
        platform,
        ok: true,
        items: [],
        searchUrl,
        note: 'Direct link only (requires an approved partner API for live listings).',
      };
    } catch (err) {
      return { platform, ok: false, items: [], searchUrl, error: err?.message || 'Failed' };
    }
  });

  const results = await Promise.all(tasks);
  const items = dedupe(results.flatMap(r => r.items || []));

  // Apply filters server-side as well (especially for mixed sources)
  const filtered = applyFilters(items, { ...filters, q });
  const sorted = sortItems(filtered, filters.sort, q);

  return {
    ok: true,
    query: q,
    effectiveQuery: query,
    platforms: results.map(r => ({
      platform: r.platform,
      name: PLATFORM_META[r.platform]?.name || r.platform,
      ok: r.ok,
      count: (r.items || []).length,
      searchUrl: r.searchUrl,
      source: r.source || null,
      note: r.note || null,
      error: r.error || null,
    })),
    total: sorted.length,
    items: sorted,
  };
}

function dedupe(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = (item.url || '').toLowerCase() || `${item.platform}|${item.title}|${item.price}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function normalize(str) { return String(str || '').toLowerCase().trim(); }

function applyFilters(items, filters) {
  return items.filter(item => {
    if (filters.color) {
      const want = normalize(filters.color);
      const hay = normalize(`${item.color || ''} ${item.title || ''} ${(item.tags||[]).join(' ')}`);
      if (!hay.includes(want)) return false;
    }
    if (filters.brand) {
      const b = normalize(filters.brand);
      const hay = normalize(`${item.brand || ''} ${item.title || ''}`);
      if (!hay.includes(b)) return false;
    }
    if (filters.size) {
      const want = normalize(filters.size);
      const hay = normalize(`${item.size || ''} ${item.title || ''}`);
      if (!hay.includes(want)) return false;
    }
    if (filters.minPrice !== null && Number.isFinite(item.price) && item.price < filters.minPrice) return false;
    if (filters.maxPrice !== null && Number.isFinite(item.price) && item.price > filters.maxPrice) return false;
    if ((filters.minPrice !== null || filters.maxPrice !== null) && !Number.isFinite(item.price)) return false;
    return true;
  });
}

function scoreItem(item, q) {
  const tokens = normalize(q).split(/[\s,]+/).filter(Boolean);
  const hay = normalize(`${item.title || ''} ${(item.tags||[]).join(' ')} ${item.brand || ''}`);
  let score = 0;
  for (const t of tokens) if (hay.includes(t)) score += 1;
  return score;
}

function sortItems(items, sort, q) {
  const arr = [...items];
  if (sort === 'price-asc') arr.sort((a,b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  else if (sort === 'price-desc') arr.sort((a,b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
  else if (sort === 'newest') arr.sort((a,b) => new Date(b.date||0) - new Date(a.date||0));
  else arr.sort((a,b) => scoreItem(b,q) - scoreItem(a,q));
  return arr;
}

function detectAttributes(title) {
  const t = normalize(title);
  const colors = ['black','white','gray','grey','brown','beige','tan','red','pink','orange','yellow','green','blue','purple','navy','cream','ivory','multi'];
  let color = colors.find(c => t.includes(c)) || '';
  if (color === 'grey') color = 'gray';
  if (color === 'navy') color = 'blue';
  if (['cream','ivory','tan'].includes(color)) color = 'beige';

  let size = '';
  const m = t.match(/\b(?:size\s*)?(xxs|xs|s|m|l|xl|xxl|xxxl|\d{1,2})\b/i);
  if (m) {
    const cand = m[1].toUpperCase();
    if (/^\d+$/.test(cand)) {
      const n = parseInt(cand, 10);
      if ((n >= 5 && n <= 15) || (n >= 24 && n <= 44)) size = cand;
    } else {
      size = cand;
    }
  }

  const brands = ["levi's","levis","nike","adidas","jordan","carhartt","zara","h&m","hm","uniqlo","patagonia","north face","new balance","converse","vans","dr. martens","doc martens","coach","supreme","stussy","gap","madewell","urban outfitters","bdg","asos","dickies","ralph lauren","wild fable","american eagle","victoria's secret"];
  const found = brands.find(b => t.includes(b.replace("'", '')));
  const brandMap = {"levi's":"Levi's","levis":"Levi's","h&m":"H&M","hm":"H&M","north face":"The North Face","new balance":"New Balance","dr. martens":"Dr. Martens","doc martens":"Dr. Martens","ralph lauren":"Ralph Lauren","bdg":"BDG","wild fable":"Wild Fable","american eagle":"American Eagle","victoria's secret":"Victoria's Secret"};
  const brand = found ? (brandMap[found] || found.replace(/\b\w/g, c => c.toUpperCase())) : '';

  return { color, size, brand };
}

function cleanImage(url) {
  if (!url) return '';
  let u = String(url).trim();
  if (u.startsWith('//')) u = 'https:' + u;
  if (!/^https?:\/\//i.test(u)) return '';
  u = u.replace(/s-l\d+\.(jpg|png|webp)/i, 's-l500.$1');
  return u;
}

function firstMatch(str, regex) {
  const m = str.match(regex);
  return m ? m[1] : '';
}

function decodeHtml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x2F;/g, '/')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '');
}

function parsePrice(text) {
  if (!text) return null;
  const m = String(text).replace(/,/g, '').match(/([0-9]+(?:\.[0-9]+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function tokenize(text) {
  return normalize(text).split(/[^a-z0-9]+/).filter(t => t.length > 1).slice(0, 30);
}

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = ((h << 5) - h) + str.charCodeAt(i); h |= 0; }
  return Math.abs(h).toString(36);
}

// -----------------------------
// Poshmark (public search page, no API key)
// -----------------------------
async function searchPoshmark({ q, limit, offset }) {
  const startPage = Math.floor(offset / 48) + 1;
  const pagesNeeded = Math.min(2, Math.max(1, Math.ceil(Math.min(limit, 96) / 48)));
  const all = [];
  let source = 'poshmark_html';

  for (let i = 0; i < pagesNeeded; i++) {
    const page = startPage + i;
    const searchUrl = `https://www.poshmark.com/search?query=${encodeURIComponent(q)}&type=listings&src=dir&page=${page}`;
    let html = '';
    try {
      const res = await fetch(searchUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        }
      });
      if (!res.ok) throw new Error(`Poshmark returned ${res.status}`);
      html = await res.text();
      if (!html.includes('tile-grid-redesign__title')) throw new Error('Poshmark markup changed or request was blocked');
      const items = parsePoshmarkHtml(html);
      if (items.length === 0) throw new Error('No parsing matches in Poshmark HTML');
      source = 'poshmark_html';
      all.push(...items);
    } catch (err) {
      // Fallback: Jina Reader proxy (fetches the public page from its own IPs).
      console.log('Poshmark direct fetch failed:', err?.message);
      const markdown = await fetchJinaPoshmark(q, page);
      const items = parsePoshmarkMarkdown(markdown);
      if (items.length === 0) throw new Error(`Poshmark unavailable: ${err?.message}`);
      source = 'poshmark_jina_proxy';
      all.push(...items);
    }
    if (all.length >= limit) break;
  }

  return { items: dedupe(all).slice(0, limit), source };
}

async function fetchJinaPoshmark(q, page) {
  const target = `https://www.poshmark.com/search?query=${encodeURIComponent(q)}&type=listings&src=dir&page=${page}`;
  const res = await fetch(`https://r.jina.ai/${target}`, {
    headers: { 'Accept': 'text/plain', 'User-Agent': USER_AGENT }
  });
  if (!res.ok) throw new Error(`Poshmark proxy returned ${res.status}`);
  return await res.text();
}

function parsePoshmarkHtml(html) {
  // Poshmark SSR repeats data-et-prop-listing_id 4x per tile; accumulate per ID.
  const parts = html.split(/data-et-prop-listing_id="([0-9a-f]+)"/);
  const map = new Map();
  for (let i = 1; i < parts.length - 1; i += 2) {
    const id = parts[i];
    const chunk = parts[i + 1].slice(0, 25000);
    let entry = map.get(id);
    if (!entry) { entry = { id }; map.set(id, entry); }

    if (!entry.url) entry.url = firstMatch(chunk, /<a href="(\/listing\/[^"]+)"/i);
    if (!entry.image) {
      entry.image =
        firstMatch(chunk, /<img[^>]*?(?:src|data-src)="(https:\/\/di2ponv0v5otw\.cloudfront\.net\/posts\/[^"]+_l_[^"]+\.(?:jpg|jpeg|png|webp))"/i)
        || firstMatch(chunk, /<img[^>]*?(?:src|data-src)="(https:\/\/di2ponv0v5otw\.cloudfront\.net\/posts\/[^"]+)"/i)
        || firstMatch(chunk, /(https:\/\/di2ponv0v5otw\.cloudfront\.net\/posts\/[^"]+_l_[^"]+\.(?:jpg|jpeg|png|webp))/i);
    }
    if (!entry.title) {
      entry.title = decodeHtml(firstMatch(chunk, /class="tile-grid-redesign__title">\s*([\s\S]*?)\s*<\/span>/i))
        || decodeHtml(firstMatch(chunk, /<img[^>]*alt="([^"]+)"/i));
    }
    if (!entry.price) entry.price = firstMatch(chunk, /class="tile-grid-redesign__price-current">\s*([^<]+?)\s*<\/span>/i);
    if (!entry.size) entry.size = decodeHtml(firstMatch(chunk, /class="tile-grid-redesign__size">\s*([\s\S]*?)\s*<\/div>/i));
    if (!entry.condition && chunk.includes('tile-grid-redesign__condition-nwt')) entry.condition = 'New with tags';
  }

  const out = [];
  for (const entry of map.values()) {
    if (!entry.url || !entry.title || !entry.image) continue;
    out.push(mapPoshmarkItem(entry));
  }
  return out;
}

function parsePoshmarkMarkdown(markdown) {
  // Jina Reader output pattern per listing:
  // [![Image 15: Title](IMAGE_URL)](LISTING_URL)
  // [Title $48 $79 US 4](LISTING_URL)
  const imgRegex = /\[!\[Image[^\]]*:\s*([^\]]+)\]\((https:\/\/di2ponv0v5otw\.cloudfront\.net\/posts\/[^)]+)\)\]\((https:\/\/poshmark\.com\/listing\/[^)]+)\)/g;
  const metaByUrl = new Map();
  const metaRegex = /\[([^\]]+\$[0-9][^\]]*)\]\((https:\/\/poshmark\.com\/listing\/[^)]+)\)/g;
  let m;
  while ((m = metaRegex.exec(markdown)) !== null) metaByUrl.set(m[2], m[1]);

  const out = [];
  while ((m = imgRegex.exec(markdown)) !== null) {
    const [, alt, image, url] = m;
    const meta = metaByUrl.get(url) || '';
    const price = parsePrice(firstMatch(meta, /(\$[0-9,]+(?:\.[0-9]+)?)/));
    const sizeMatch = meta.match(/\$[0-9,]+(?:\.[0-9]+)?\s+([A-Za-z0-9]{1,6})\s*$/);
    out.push(mapPoshmarkItem({
      id: hashString(url),
      title: decodeHtml(alt).trim(),
      image,
      url,
      price,
      size: sizeMatch ? sizeMatch[1] : '',
      condition: /\bNWT\b/i.test(alt) ? 'New with tags' : 'Listing',
    }));
  }
  return out;
}

function mapPoshmarkItem(entry) {
  const url = entry.url.startsWith('http') ? entry.url : `https://poshmark.com${entry.url}`;
  const title = String(entry.title || '').replace(/\s+/g, ' ').trim();
  const image = cleanImage(entry.image);
  const price = typeof entry.price === 'number' ? entry.price : parsePrice(entry.price);
  const attrs = detectAttributes(title);
  const rawSize = String(entry.size || attrs.size || '').replace(/^US\s+/i, '').trim();
  return {
    id: `poshmark-${entry.id || hashString(url)}`,
    title,
    price: Number.isFinite(price) ? price : null,
    currency: 'USD',
    platform: 'poshmark',
    brand: attrs.brand,
    size: rawSize || attrs.size || '',
    color: attrs.color,
    condition: entry.condition || 'Listing',
    image,
    url,
    tags: tokenize(title),
    date: new Date().toISOString(),
    source: 'poshmark_public_search',
  };
}

// -----------------------------
// eBay (optional official Browse API)
// -----------------------------
async function getEbayAccessToken(env) {
  const basic = btoa(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`);
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    scope: 'https://api.ebay.com/oauth/api_scope'
  });
  const res = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`eBay OAuth failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.access_token;
}

async function searchEbayBrowseApi({ q, limit, offset, filters, env }) {
  const token = await getEbayAccessToken(env);
  const params = new URLSearchParams();
  params.set('q', q);
  params.set('limit', String(Math.min(limit, 50)));
  params.set('offset', String(offset));
  params.set('category_ids', '11450'); // Clothing, Shoes & Accessories

  const filterParts = [];
  if (filters.minPrice !== null || filters.maxPrice !== null) {
    const min = filters.minPrice !== null ? filters.minPrice : '';
    const max = filters.maxPrice !== null ? filters.maxPrice : '';
    filterParts.push(`price:[${min}..${max}]`, 'priceCurrency:USD');
  }
  if (filterParts.length) params.set('filter', filterParts.join(','));
  if (filters.sort === 'price-asc') params.set('sort', 'price');
  else if (filters.sort === 'price-desc') params.set('sort', '-price');
  else if (filters.sort === 'newest') params.set('sort', 'newlyListed');

  const marketplace = env.EBAY_MARKETPLACE || 'EBAY_US';
  const res = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params.toString()}`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'X-EBAY-C-MARKETPLACE-ID': marketplace,
      'Accept': 'application/json',
    }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`eBay Browse API failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  const items = Array.isArray(data.itemSummaries) ? data.itemSummaries : [];
  return items.map(mapEbayBrowseItem).filter(Boolean);
}

function mapEbayBrowseItem(item) {
  if (!item) return null;
  const title = item.title || '';
  const url = item.itemWebUrl || item.itemAffiliateWebUrl || '';
  if (!title || !url) return null;
  const price = item.price?.value !== undefined ? Number(item.price.value) : null;
  const image = cleanImage(item.image?.imageUrl || item.thumbnailImages?.[0]?.imageUrl || item.additionalImages?.[0]?.imageUrl || '');
  const attrs = detectAttributes(title);
  const brand = item.brand || attrs.brand || '';
  const size = extractAspect(item, ['Size', 'US Shoe Size', 'UK Shoe Size', 'EU Shoe Size']) || attrs.size || '';
  const color = extractAspect(item, ['Color', 'Colour'])?.toLowerCase() || attrs.color || '';
  return {
    id: `ebay-${item.itemId || hashString(url)}`,
    title,
    price: Number.isFinite(price) ? price : null,
    currency: item.price?.currency || 'USD',
    platform: 'ebay',
    brand,
    size,
    color,
    condition: item.condition || 'Listing',
    image,
    url,
    tags: tokenize(title),
    date: item.itemCreationDate || new Date().toISOString(),
    source: 'ebay_browse_api',
  };
}

function extractAspect(item, names) {
  const aspects = item.localizedAspects || item.aspects || [];
  for (const name of names) {
    const found = aspects.find(a => normalize(a.name) === normalize(name));
    if (found) return Array.isArray(found.value) ? (found.value[0] || '') : (found.value || '');
  }
  return '';
}
