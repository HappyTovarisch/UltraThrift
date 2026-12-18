# UltraThrift API (Cloudflare Worker)

This worker gives the UltraThrift frontend a real backend endpoint for listing search.

## Endpoint

`GET /api/search?q=jeans&platforms=ebay,depop&limit=24&size=M&color=black&minPrice=10&maxPrice=100&sort=relevance`

Response includes:
- `items[]`: normalized listing objects (`title`, `price`, `image`, `url`, `platform`, etc.)
- `platforms[]`: per-platform status/search URL

## Real sources

- **eBay (real images + real listings, recommended):** uses the official eBay Browse API when credentials are set.
- **eBay fallback:** best-effort server-side HTML parse (may be blocked by eBay).
- **Depop:** best-effort server-side fetch of public web endpoint (may be blocked).
- **Other platforms:** returns platform search URLs (no fake listings). Add official/approved connectors as you get API access.

## Setup (eBay official API)

1. Create an eBay developer app and get Client ID/Secret (Browse API scope).
2. Deploy worker:

```bash
cd worker
npx wrangler login
npx wrangler secret put EBAY_CLIENT_ID
npx wrangler secret put EBAY_CLIENT_SECRET
npx wrangler deploy
```

3. Copy the deployed worker URL (e.g. `https://ultrathrift-api.<your-subdomain>.workers.dev`).

## Connect frontend

The frontend reads the API base from:

1. `?api=https://YOUR-WORKER-URL` (saved to localStorage), or
2. `window.ULTRATHRIFT_API_BASE`

Quick test:

`https://happytovarisch.github.io/UltraThrift/?api=https://YOUR-WORKER-URL`

For a permanent config, set `window.ULTRATHRIFT_API_BASE` before `app.js` loads.

## Notes

- Do not scrape sites in ways that violate their terms. Prefer official APIs/partner feeds.
- Poshmark/Vinted/GOAT/Grailed/Mercari/ThredUp generally require approved API access or partner data feeds for reliable production aggregation.
