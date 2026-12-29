# UltraThrift API (Cloudflare Worker)

This worker gives the UltraThrift frontend a real backend endpoint for listing search with real product images — **no API keys or developer account required**.

## Endpoint

`GET /api/search?q=baggy+pink+jeans&platforms=poshmark&limit=48&size=M&color=pink&minPrice=10&maxPrice=100&sort=relevance`

Response includes:
- `items[]`: normalized real listing objects (`title`, `price`, `image`, `url`, `platform`, etc.)
- `platforms[]`: per-platform status, source, and direct search URL

## Real sources

- **Poshmark (no keys):** parses Poshmark's public server-rendered search page (48 real listings per page with images, prices, sizes, titles, and listing links). Falls back to the public [Jina Reader](https://r.jina.ai/) text proxy if blocked.
- **Depop, Vinted (UK), GOAT (no keys):** parses their public search pages via Jina Reader for real product photos, titles, prices, and links. Best-effort (subject to proxy rate limits/bot protection).
- **eBay (optional):** official Browse API if `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET` secrets are configured. Otherwise a direct eBay search link is returned.
- **Grailed, Mercari, ThredUp:** direct search links only — these platforms require approved partner APIs / paid data feeds for live aggregation. No fake listings are returned.

Results are interleaved round-robin across platforms so the first page isn't dominated by a single site, and responses are cached for 5 minutes.

## Deploy (no keys needed)

In the Cloudflare Dashboard: **Workers & Pages → Create → Worker → Start with Hello World**, replace the editor contents with `worker/index.js`, and click **Deploy**.

Or with Wrangler (requires Node.js):

```bash
cd worker
npx wrangler login
npx wrangler deploy
```

Copy the deployed worker URL (e.g. `https://ultrathrift-api.<your-subdomain>.workers.dev`).

### Recommended free secret: `JINA_API_KEY`

Jina Reader's keyless tier works from residential IPs but often returns `401` from shared Cloudflare Worker IPs. To enable Depop, Vinted, and GOAT from the Worker:

1. Sign up at https://jina.ai/api-dashboard/ (free tier: 10M tokens, no credit card).
2. Create an API key (`jina_...`).
3. In your Worker → **Settings → Variables and Secrets → Add**, add secret `JINA_API_KEY` with that value, then **Deploy**.

Optional: add `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET` as Worker **Secrets** if you later get eBay developer access.

## Connect frontend

The frontend reads the API base from:

1. `?api=https://YOUR-WORKER-URL` (saved to localStorage), or
2. `window.ULTRATHRIFT_API_BASE` in `config.js`

Quick test:

`https://happytovarisch.github.io/UltraThrift/?api=https://YOUR-WORKER-URL`

For a permanent config, set `window.ULTRATHRIFT_API_BASE` in `config.js` before `app.js` loads.

## Notes

- Parsing a public HTML page is best-effort and can break if Poshmark changes its markup or blocks automated traffic; check Poshmark's Terms of Service before higher-volume use.
- Live coverage is currently Poshmark for real listings/images; all other selected platforms still provide working direct search links.
- Do not commit API secrets to the repository.
