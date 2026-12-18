/**
 * UltraThrift API (Cloudflare Worker)
 *
 * Provides real listing data (with images) for the UltraThrift frontend.
 *
 * Strategy (no scraping fragile client-side):
 * - eBay: use the official Browse API when EBAY_CLIENT_ID/EBAY_CLIENT_SECRET are configured.
 *   If not configured, fall back to best-effort eBay RSS parsing (server-side).
 * - Depop: best-effort server-side fetch of public web API (may be blocked by Depop).
 * - Other platforms: return direct platform search links (reliable) so the UI always has real destinations.
 *
 * Deploy: `cd worker && npx wrangler deploy`
 * Then point frontend at the worker URL via window.ULTRATHRIFT_API_BASE or ?api=...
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
        const q = (url.searchParams.get('q') || '').trim();
        const platforms = parsePlatforms(url.searchParams.get('platforms'));
        const limit = clampInt(url.searchParams.get('limit'), 12, 1, 60);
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
        return json(result, 200, cors);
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
    try {
      if (platform === 'ebay') {
        const items = await searchEbay({ q: query, limit, offset, filters, env });
        return { platform, ok: true, items, searchUrl: platformSearchUrl(platform, query) };
      }
      if (platform === 'depop') {
        const items = await searchDepop({ q: query, limit, offset });
        return { platform, ok: true, items, searchUrl: platformSearchUrl(platform, query) };
      }
      // Reliable fallback: no fake listings, but provide a real destination.
      return { platform, ok: true, items: [], searchUrl: platformSearchUrl(platform, query), note: 'Direct link only (no public API integration configured).' };
    } catch (err) {
      return { platform, ok: false, items: [], searchUrl: platformSearchUrl(platform, query), error: err?.message || 'Failed' };
    }
  });

  const results = await Promise.all(tasks);
  const items = dedupe(results.flatMap(r => r.items || []));

  // Apply filters server-side too (especially for mixed sources)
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

  const brands = ["levi's","levis","nike","adidas","jordan","carhartt","zara","h&m","hm","uniqlo","patagonia","north face","new balance","converse","vans","dr. martens","doc martens","coach","supreme","stussy","gap","madewell","urban outfitters","asos","dickies","ralph lauren"];
  const found = brands.find(b => t.includes(b.replace("'", '')));
  const brandMap = {"levi's":"Levi's","levis":"Levi's","h&m":"H&M","hm":"H&M","north face":"The North Face","new balance":"New Balance","dr. martens":"Dr. Martens","doc martens":"Dr. Martens","ralph lauren":"Ralph Lauren"};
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
// -----------------------------
// eBay
// -----------------------------
async function searchEbay({ q, limit, offset, filters, env }) {
  // Prefer official Browse API when credentials are configured.
  if (env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET) {
    try {
      return await searchEbayBrowseApi({ q, limit, offset, filters, env });
    } catch (err) {
      // Fall through to HTML/RSS fallback.
      console.log('Browse API failed, falling back:', err?.message);
    }
  }
  return await searchEbayPublicFallback({ q, limit, offset, filters });
}

async function getEbayAccessToken(env) {
  const cacheKey = '__ebay_token';
  // Workers don't keep global memory reliably across isolates, but it's a small optimization.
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
  params.set('limit', String(limit));
  params.set('offset', String(offset));
  // category 11450 = Clothing, Shoes & Accessories
  params.set('category_ids', '11450');

  const filterParts = [];
  if (filters.minPrice !== null || filters.maxPrice !== null) {
    const min = filters.minPrice !== null ? filters.minPrice : '';
    const max = filters.maxPrice !== null ? filters.maxPrice : '';
    filterParts.push(`price:[${min}..${max}]`);
    filterParts.push('priceCurrency:USD');
  }
  // condition filter could be added; keep simple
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
  const condition = item.condition || item.conditionId || 'Listing';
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
    condition,
    image,
    url,
    tags: tokenize(title),
    date: item.itemCreationDate || new Date().toISOString(),
    shipping: item.shippingOptions?.[0]?.shippingCost?.value ? Number(item.shippingOptions[0].shippingCost.value) : null,
    location: item.itemLocation?.country || '',
    seller: item.seller?.username || '',
    source: 'ebay_browse_api',
  };
}

function extractAspect(item, names) {
  const aspects = item.localizedAspects || item.aspects || [];
  for (const name of names) {
    const found = aspects.find(a => normalize(a.name) === normalize(name));
    if (found) {
      if (Array.isArray(found.value)) return found.value[0] || '';
      return found.value || '';
    }
  }
  return '';
}

function tokenize(text) {
  return normalize(text).split(/[^a-z0-9]+/).filter(t => t.length > 1).slice(0, 30);
}

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = ((h << 5) - h) + str.charCodeAt(i); h |= 0; }
  return Math.abs(h).toString(36);
}
async function searchEbayPublicFallback({ q, limit, offset, filters }) {
  // Public fallback 1: eBay search page HTML (best-effort, server-side).
  // This can be blocked by eBay; when it fails we return [] and the frontend uses direct links.
  const params = new URLSearchParams();
  params.set('_nkw', q);
  params.set('_sacat', '11450');
  params.set('_ipg', String(Math.min(limit, 60)));
  params.set('_pgn', String(Math.floor(offset / Math.max(limit, 1)) + 1));
  if (filters.sort === 'price-asc') params.set('_sop', '15');
  else if (filters.sort === 'price-desc') params.set('_sop', '16');
  else if (filters.sort === 'newest') params.set('_sop', '10');
  else params.set('_sop', '12');

  const url = `https://www.ebay.com/sch/i.html?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Cache-Control': 'no-cache',
    }
  });
  if (!res.ok) throw new Error(`eBay fallback fetch failed (${res.status})`);
  const html = await res.text();
  if (!html || html.includes('Pardon Our Interruption') || html.includes('Something went wrong on our end')) {
    throw new Error('eBay blocked the fallback request');
  }
  return parseEbayHtml(html, limit);
}

function parseEbayHtml(html, limit) {
  const items = [];
  // Try to capture s-card blocks (current eBay markup) and legacy s-item blocks.
  const cardRegex = /<li[^>]*class="[^"]*\bs-card\b[^"]*"[\s\S]*?<\/li>/g;
  const cards = html.match(cardRegex) || [];

  for (const block of cards) {
    const title = decodeHtml(
      firstMatch(block, /class="[^"]*s-card__title[^"]*"[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i)
      || firstMatch(block, /aria-label="([^"]+)"/i)
      || firstMatch(block, /alt="([^"]+)"/i)
    ).replace(/\s+/g, ' ').trim();

    if (!title || /^shop on ebay$/i.test(title) || /^results matching fewer words$/i.test(title)) continue;

    const href = decodeHtml(firstMatch(block, /href="(https:\/\/www\.ebay\.com\/itm\/[^"]+)"/i) || firstMatch(block, /href="([^"]+)"/i));
    const url = cleanEbayUrl(href);
    if (!url) continue;

    const image = cleanImage(
      decodeHtml(
        firstMatch(block, /<img[^>]*class="[^"]*s-card__image[^"]*"[^>]*src="([^"]+)"/i)
        || firstMatch(block, /<img[^>]*src="([^"]+)"[^>]*class="[^"]*s-card__image[^"]*"/i)
        || firstMatch(block, /data-src="([^"]+)"/i)
        || firstMatch(block, /src="(https:\/\/i\.ebayimg\.com[^"]+)"/i)
      )
    );

    const priceText = decodeHtml(firstMatch(block, /s-card__price[^"]*"[\s\S]*?>\s*([^<]+)/i) || firstMatch(block, />\s*(US\s*\$[0-9,.]+|[$£€][0-9,.]+)\s*</i));
    const price = parsePrice(priceText);

    const condition = decodeHtml(firstMatch(block, /s-card__subtitle[^"]*"[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i)).replace(/\s+/g,' ').trim() || 'Listing';
    const attrs = detectAttributes(title);

    items.push({
      id: `ebay-${hashString(url)}`,
      title,
      price,
      currency: 'USD',
      platform: 'ebay',
      brand: attrs.brand || '',
      size: attrs.size || '',
      color: attrs.color || '',
      condition,
      image,
      url,
      tags: tokenize(title),
      date: new Date().toISOString(),
      source: 'ebay_html_fallback',
    });
    if (items.length >= limit) break;
  }

  // Legacy fallback
  if (items.length === 0) {
    const legacyRegex = /<li[^>]*class="[^"]*\bs-item\b[^"]*"[\s\S]*?<\/li>/g;
    const legacy = html.match(legacyRegex) || [];
    for (const block of legacy) {
      const title = decodeHtml(firstMatch(block, /class="s-item__title"[^>]*>([\s\S]*?)<\/h3>/i) || firstMatch(block, /role="heading"[^>]*>([\s\S]*?)<\//i)).replace(/<[^>]+>/g,'').trim();
      if (!title || /^shop on ebay$/i.test(title)) continue;
      const url = cleanEbayUrl(decodeHtml(firstMatch(block, /class="s-item__link"[^>]*href="([^"]+)"/i)));
      if (!url) continue;
      const image = cleanImage(decodeHtml(firstMatch(block, /class="s-item__image-img"[^>]*src="([^"]+)"/i) || firstMatch(block, /data-src="([^"]+)"/i)));
      const price = parsePrice(decodeHtml(firstMatch(block, /class="s-item__price"[^>]*>([\s\S]*?)<\/span>/i)));
      const attrs = detectAttributes(title);
      items.push({
        id: `ebay-${hashString(url)}`,
        title, price, currency: 'USD', platform: 'ebay', brand: attrs.brand, size: attrs.size, color: attrs.color,
        condition: decodeHtml(firstMatch(block, /SECONDARY_INFO[^>]*>([\s\S]*?)<\/span>/i)).replace(/<[^>]+>/g,'').trim() || 'Listing',
        image, url, tags: tokenize(title), date: new Date().toISOString(), source: 'ebay_html_legacy'
      });
      if (items.length >= limit) break;
    }
  }

  return dedupe(items);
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
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x2F;/g, '/')
    .replace(/<[^>]+>/g, '');
}

function parsePrice(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/,/g, '');
  const m = cleaned.match(/([0-9]+(?:\.[0-9]+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function cleanEbayUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/itm\/(?:[^/]+\/)?(\d+)/);
    if (m) return `https://www.ebay.com/itm/${m[1]}`;
    return u.href;
  } catch {
    return url.startsWith('http') ? url : '';
  }
}
// -----------------------------
// Depop (best-effort public endpoint)
// -----------------------------
async function searchDepop({ q, limit, offset }) {
  const params = new URLSearchParams();
  params.set('what', q);
  params.set('itemsPerPage', String(Math.min(limit, 24)));
  params.set('page', String(Math.floor(offset / Math.max(limit, 1)) + 1));
  params.set('currency', 'USD');
  params.set('country', 'us');

  const url = `https://webapi.depop.com/api/v2/search/products/?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Origin': 'https://www.depop.com',
      'Referer': 'https://www.depop.com/',
    }
  });
  if (!res.ok) {
    throw new Error(`Depop search failed (${res.status})`);
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    throw new Error(`Depop returned non-JSON response (${text.slice(0, 40)})`);
  }
  const data = await res.json();
  const products = data?.products || data?.items || [];
  return (Array.isArray(products) ? products : []).map(mapDepopProduct).filter(Boolean);
}

function mapDepopProduct(p) {
  if (!p) return null;
  const id = p.id || p.slug || hashString(JSON.stringify(p).slice(0, 100));
  const title = (p.description || p.title || p.slug || 'Depop listing').toString().trim();
  const slug = p.slug || id;
  const url = `https://www.depop.com/products/${slug}/`;
  const price = p.price?.priceAmount ? Number(p.price.priceAmount) : (p.price?.amount ? Number(p.price.amount) : null);
  const image = cleanImage(
    p.preview?.url
    || p.preview?.uri
    || p.pictures?.[0]?.formats?.P0?.url
    || p.pictures?.[0]?.formats?.P1?.url
    || p.pictures?.[0]?.url
    || ''
  );
  const attrs = detectAttributes(title);
  const size = p.size?.name || p.size || attrs.size || '';
  const brand = p.brand?.name || p.brand || attrs.brand || '';
  return {
    id: `depop-${id}`,
    title,
    price: Number.isFinite(price) ? price : null,
    currency: p.price?.currencyName || p.price?.currency || 'USD',
    platform: 'depop',
    brand,
    size,
    color: attrs.color || '',
    condition: p.condition?.name || 'Listing',
    image,
    url,
    tags: tokenize(title),
    date: p.createdAt || p.dateUpdated || new Date().toISOString(),
    seller: p.seller?.username || '',
    source: 'depop_web_api',
  };
}
