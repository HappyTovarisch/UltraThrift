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

Browsers cannot reliably fetch most resale marketplaces directly (CORS/bot protection/terms). To show real listing photos and real listing data, UltraThrift uses a small backend with **no API keys required**:

- `worker/` contains a **Cloudflare Worker** API (`/api/search`)
- **Poshmark (real listings + real images):** parses Poshmark's public server-rendered search page (48 listings/page) with an automatic Jina Reader proxy fallback if the Worker's IP is blocked.
- **Depop, Vinted, GOAT (real listings/product images):** parsed from their public search pages via the Jina Reader proxy (best-effort, no keys required).
- **eBay (optional):** official Browse API when `EBAY_CLIENT_ID`/`EBAY_CLIENT_SECRET` are configured
- **Grailed, Mercari, ThredUp:** returns real platform search links until approved partner APIs are available

Results across platforms are interleaved so the first page shows a mix of sites, and responses are cached for 5 minutes.

The frontend is already wired to use the backend when configured.

## Deploy the backend (Cloudflare Worker — no keys needed)

In the Cloudflare Dashboard: **Workers & Pages → Create → Worker → Start with Hello World**, replace the code with `worker/index.js`, and click **Deploy**.

Or with Wrangler (requires Node.js):

```bash
cd worker
npx wrangler login
npx wrangler deploy
```

This gives you a URL like:

`https://ultrathrift-api.<your-subdomain>.workers.dev`

Recommended: add a free `JINA_API_KEY` secret (from https://jina.ai/api-dashboard/) so the Worker can fetch Depop, Vinted, and GOAT — keyless Jina requests often return `401` from Cloudflare IPs. Optional: add `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET` if you later have eBay developer access.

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

- Live listings/images are currently provided by Poshmark (direct), plus Depop, Vinted, and GOAT via the Jina Reader proxy; eBay works if API credentials are set. Grailed, Mercari, and ThredUp provide direct search links until approved partner APIs/feeds are available.
- Public HTML parsing is best-effort (markup or bot-protection changes can break it); check each platform's Terms of Service before higher-volume use.
- The static-only fallback (when no API is configured) shows catalog/demo matches and direct platform links; real listing photos require the backend.

## License

MIT
