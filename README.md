# UltraThrift

UltraThrift is a secondhand shopping aggregator that lets you search for clothing across multiple resale platforms from one place.

## Features

- **Unified search**: One search bar for items like "bomber jacket with floral embroidery" or "green high-top sneakers size 11".
- **Filters**: Filter by size, color, price range, brand, and platform.
- **Multi-platform coverage**: Quick access to results on eBay, Poshmark, Depop, Vinted, GOAT, Grailed, Mercari, and ThredUp.
- **Live + catalog results**: Attempts to load live public eBay results in-browser (best effort) and also shows matching catalog listings for a smooth demo experience.
- **Direct platform links**: Every search generates direct links to the same query on each selected platform.
- **Shareable searches**: Search state is stored in the URL hash.

## Platforms

- eBay
- Poshmark
- Depop
- Vinted
- GOAT
- Grailed
- Mercari
- ThredUp

## Tech

- Plain HTML, CSS, and JavaScript (no build step)
- Styled to match the SoundScout color scheme (dark/neon purple theme)
- Deployable as a static site (GitHub Pages)

## Local development

Open `index.html` in a browser, or serve the folder with any static file server:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Notes on live aggregation

Many resale marketplaces block direct browser requests (CORS/bot protection) and/or require authenticated APIs. UltraThrift handles this by:

1. Attempting a best-effort live fetch for eBay results through a public CORS proxy.
2. Showing built-in matching catalog listings so the interface remains useful.
3. Always providing direct "search on platform" links for real-time results on the source sites.

For a production version, the recommended architecture is a small backend/API aggregator with official partner APIs or server-side connectors per platform, plus caching and rate limiting.

## Deployment

This repository is ready for GitHub Pages. Once pushed to the `main` branch, enable GitHub Pages in repository settings (Deploy from branch: `main` / root).

## License

MIT
