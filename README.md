# UltraThrift

UltraThrift is a secondhand shopping aggregator that lets you search for clothing across multiple resale platforms from one place.

## Features

- **Unified search**: One search bar for items like "bomber jacket with floral embroidery" or "green high-top sneakers size 11".
- **Filters**: Filter by size, color, price range, brand, and platform.
- **Multi-platform coverage**: eBay, Poshmark, Depop, Vinted, GOAT, Grailed, Mercari, and ThredUp.
- **Real listings + real images (via backend)**: Frontend calls the UltraThrift API worker for real listing data.
- **Direct platform links**: Every search generates direct links to the same query on each selected platform.
- **Shareable searches**: Search state is stored in the URL hash.

## How real listings/images work

Browsers cannot reliably scrape most resale marketplaces directly (CORS/bot protection/terms). To show real listing photos and real listing data, UltraThrift uses a small backend:

- `worker/` contains a **Cloudflare Worker** API (`/api/search`)
- **eBay (real images + real listings):** uses the official eBay Browse API when `EBAY_CLIENT_ID`/`EBAY_CLIENT_SECRET` are configured (recommended)
- **Depop:** best-effort server-side public endpoint connector (may be blocked/rate-limited)
- **Other platforms:** returns real platform search links (and can be upgraded to official/partner APIs)

The frontend is already wired to use the backend when configured.

## Deploy the backend (Cloudflare Worker)

```bash
cd worker
npx wrangler login
npx wrangler secret put EBAY_CLIENT_ID
npx wrangler secret put EBAY_CLIENT_SECRET
# optional: npx wrangler secret put EBAY_MARKETPLACE   # default EBAY_US
npx wrangler deploy
```

This gives you a URL like:

`https://ultrathrift-api.<your-subdomain>.workers.dev`

## Connect the frontend to the backend

Option A (quick, no code change):
- Open: `https://happytovarisch.github.io/UltraThrift/?api=https://YOUR-WORKER-URL`

Option B (permanent):
- Edit `config.js` and set:

```js
window.ULTRATHRIFT_API_BASE = "https://YOUR-WORKER-URL";
```

## Local development

Frontend:

```bash
python3 -m http.server 8000
```

Worker (local):

```bash
cd worker
npx wrangler dev
```

Then open `http://localhost:8000/?api=http://127.0.0.1:8787`

## Notes

- For production-quality aggregation across Poshmark/Vinted/GOAT/Grailed/Mercari/ThredUp, use official APIs/partner feeds and server-side connectors + caching/rate limiting.
- The current static-only fallback (when no API is configured) shows catalog/demo matches and direct platform links; real listing photos require the backend.

## License

MIT
