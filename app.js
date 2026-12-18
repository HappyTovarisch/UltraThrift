/**
 * UltraThrift - Frontend aggregator
 *
 * This app provides a unified search/filter UI across resale platforms.
 * It:
 *  - Builds platform-specific search URLs for eBay, Poshmark, Depop, Vinted, GOAT, Grailed, Mercari, ThredUp
 *  - Attempts to fetch live public listing results from eBay via a CORS-safe text proxy (best effort)
 *  - Includes a small built-in catalog of representative listings so the UI/demo works reliably
 *  - Applies client-side filters (size, color, price, brand, platform) and sorting
 *
 * Note: Direct scraping of many marketplaces is restricted from browsers. Live fetch is best-effort;
 * platform links always provide a reliable path to real-time results.
 */

(() => {
  'use strict';

  // -----------------------------
  // Platform config
  // -----------------------------
  const PLATFORMS = {
    ebay: {
      name: 'eBay',
      color: '#E53238',
      url: (q) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}&_sacat=11450&_sop=12`,
      desc: 'Huge marketplace, auctions + buy now'
    },
    poshmark: {
      name: 'Poshmark',
      color: '#B83A5E',
      url: (q) => `https://poshmark.com/search?query=${encodeURIComponent(q)}&type=listings&src=dir`,
      desc: 'Closet-style resale for fashion'
    },
    depop: {
      name: 'Depop',
      color: '#FF2300',
      url: (q) => `https://www.depop.com/search/?q=${encodeURIComponent(q)}`,
      desc: 'Trend-driven vintage & streetwear'
    },
    vinted: {
      name: 'Vinted',
      color: '#007782',
      url: (q) => `https://www.vinted.com/catalog?search_text=${encodeURIComponent(q)}`,
      desc: 'Peer-to-peer secondhand fashion'
    },
    goat: {
      name: 'GOAT',
      color: '#8A7CF6',
      url: (q) => `https://www.goat.com/search?query=${encodeURIComponent(q)}`,
      desc: 'Sneakers and streetwear'
    },
    grailed: {
      name: 'Grailed',
      color: '#6B7280',
      url: (q) => `https://www.grailed.com/shop?query=${encodeURIComponent(q)}`,
      desc: 'Menswear & designer resale'
    },
    mercari: {
      name: 'Mercari',
      color: '#4F8EF7',
      url: (q) => `https://www.mercari.com/search/?keyword=${encodeURIComponent(q)}`,
      desc: 'Everyday deals on used goods'
    },
    thredup: {
      name: 'ThredUp',
      color: '#2FA36B',
      url: (q) => `https://www.thredup.com/shop?text=${encodeURIComponent(q)}`,
      desc: 'Online thrift & consignment'
    }
  };

  // -----------------------------
  // Sample catalog (representative listings)
  // These make the aggregator usable/demoable without requiring fragile scraping.
  // Each item links to a real platform search/listing destination.
  // -----------------------------
  const SAMPLE_CATALOG = [
    {
      id: 's1',
      title: 'Vintage Floral Embroidered Bomber Jacket - Satin Souvenir Style',
      price: 48.00,
      platform: 'ebay',
      brand: 'Vintage',
      size: 'M',
      color: 'black',
      condition: 'Pre-owned',
      image: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.ebay.com/sch/i.html?_nkw=bomber+jacket+floral+embroidery&_sacat=11450',
      tags: ['bomber', 'jacket', 'floral', 'embroidery', 'embroidered', 'souvenir', 'satin'],
      date: '2026-04-10'
    },
    {
      id: 's2',
      title: 'Black Bomber Jacket with Rose Embroidery - Zip Up',
      price: 36.99,
      platform: 'depop',
      brand: 'Zara',
      size: 'S',
      color: 'black',
      condition: 'Used - Excellent',
      image: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.depop.com/search/?q=bomber%20jacket%20floral%20embroidery',
      tags: ['bomber', 'jacket', 'floral', 'embroidery', 'rose', 'black'],
      date: '2026-04-12'
    },
    {
      id: 's3',
      title: 'Floral Embroidered Bomber Jacket Green Satin',
      price: 62.00,
      platform: 'poshmark',
      brand: 'Free People',
      size: 'L',
      color: 'green',
      condition: 'Good condition',
      image: 'https://images.unsplash.com/photo-1520975958225-5f5f6f6f0f0b?auto=format&fit=crop&w=900&q=80',
      url: 'https://poshmark.com/search?query=bomber%20jacket%20floral%20embroidery&type=listings&src=dir',
      tags: ['bomber', 'jacket', 'floral', 'embroidery', 'green', 'satin'],
      date: '2026-04-08'
    },
    {
      id: 's4',
      title: 'Black Band Logo Hoodie - Vintage Wash Graphic Pullover',
      price: 28.50,
      platform: 'ebay',
      brand: 'Gildan',
      size: 'L',
      color: 'black',
      condition: 'Pre-owned',
      image: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.ebay.com/sch/i.html?_nkw=black+hoodie+band+logo&_sacat=11450',
      tags: ['black', 'hoodie', 'band', 'logo', 'graphic', 'pullover', 'music'],
      date: '2026-04-14'
    },
    {
      id: 's5',
      title: 'Oversized Black Hoodie with Band Graphic Print',
      price: 34.00,
      platform: 'grailed',
      brand: 'Tultex',
      size: 'XL',
      color: 'black',
      condition: 'Gently used',
      image: 'https://images.unsplash.com/photo-1578768079052-aa76e52ff62e?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.grailed.com/shop?query=black%20hoodie%20band%20logo',
      tags: ['black', 'hoodie', 'band', 'logo', 'graphic', 'oversized'],
      date: '2026-04-11'
    },
    {
      id: 's6',
      title: 'Band Logo Pullover Hoodie Black Cotton',
      price: 22.00,
      platform: 'mercari',
      brand: 'Hanes',
      size: 'M',
      color: 'black',
      condition: 'Good',
      image: 'https://images.unsplash.com/photo-1614975059251-992f11792b9f?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.mercari.com/search/?keyword=black%20hoodie%20band%20logo',
      tags: ['black', 'hoodie', 'band', 'logo', 'pullover'],
      date: '2026-04-13'
    },
    {
      id: 's7',
      title: 'Baggy Pink Jeans - Wide Leg Relaxed Fit Denim',
      price: 32.00,
      platform: 'depop',
      brand: 'ASOS',
      size: '28',
      color: 'pink',
      condition: 'Used - Excellent',
      image: 'https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.depop.com/search/?q=baggy%20pink%20jeans',
      tags: ['baggy', 'pink', 'jeans', 'wide', 'leg', 'denim', 'relaxed'],
      date: '2026-04-15'
    },
    {
      id: 's8',
      title: 'Pink Baggy Carpenter Jeans Y2K Style',
      price: 45.00,
      platform: 'poshmark',
      brand: 'BDG',
      size: '30',
      color: 'pink',
      condition: 'Like new',
      image: 'https://images.unsplash.com/photo-1582552938357-32b906df40cb?auto=format&fit=crop&w=900&q=80',
      url: 'https://poshmark.com/search?query=baggy%20pink%20jeans&type=listings&src=dir',
      tags: ['baggy', 'pink', 'jeans', 'carpenter', 'y2k', 'denim'],
      date: '2026-04-09'
    },
    {
      id: 's9',
      title: 'Levi\'s Baggy Jeans - Light Pink Wash',
      price: 39.99,
      platform: 'ebay',
      brand: "Levi's",
      size: '32',
      color: 'pink',
      condition: 'Pre-owned',
      image: 'https://images.unsplash.com/photo-1475178626620-a4d074967452?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.ebay.com/sch/i.html?_nkw=baggy+pink+jeans&_sacat=11450',
      tags: ['baggy', 'pink', 'jeans', 'levis', 'denim', 'light'],
      date: '2026-04-07'
    },
    {
      id: 's10',
      title: 'Nike Dunk High Retro Green - Size 11',
      price: 129.00,
      platform: 'goat',
      brand: 'Nike',
      size: '11',
      color: 'green',
      condition: 'Used',
      image: 'https://images.unsplash.com/photo-1600269452121-4f2416e55c28?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.goat.com/search?query=green%20high%20top%20sneakers%20size%2011',
      tags: ['green', 'high', 'top', 'sneakers', 'nike', 'dunk', 'shoes', '11'],
      date: '2026-04-12'
    },
    {
      id: 's11',
      title: 'Converse Chuck 70 High Top Green Canvas (Size 11)',
      price: 55.00,
      platform: 'ebay',
      brand: 'Converse',
      size: '11',
      color: 'green',
      condition: 'Pre-owned',
      image: 'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.ebay.com/sch/i.html?_nkw=green+high+top+sneakers+size+11&_sacat=15709',
      tags: ['green', 'high', 'top', 'sneakers', 'converse', 'chuck', 'canvas', '11', 'shoes'],
      date: '2026-04-10'
    },
    {
      id: 's12',
      title: 'Jordan 1 High Green White - Men\'s 11',
      price: 165.00,
      platform: 'goat',
      brand: 'Jordan',
      size: '11',
      color: 'green',
      condition: 'New with defects',
      image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.goat.com/search?query=jordan%201%20high%20green%20size%2011',
      tags: ['green', 'high', 'top', 'sneakers', 'jordan', '11', 'shoes'],
      date: '2026-04-16'
    },
    {
      id: 's13',
      title: 'Carhartt Work Jacket Brown Canvas - Distressed',
      price: 74.00,
      platform: 'grailed',
      brand: 'Carhartt',
      size: 'L',
      color: 'brown',
      condition: 'Used',
      image: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.grailed.com/shop?query=carhartt%20work%20jacket%20brown',
      tags: ['carhartt', 'work', 'jacket', 'brown', 'canvas', 'vintage'],
      date: '2026-04-06'
    },
    {
      id: 's14',
      title: 'Vintage Nike Crewneck Sweatshirt Gray Swoosh',
      price: 26.00,
      platform: 'thredup',
      brand: 'Nike',
      size: 'M',
      color: 'gray',
      condition: 'Good used condition',
      image: 'https://images.unsplash.com/photo-1578768079052-aa76e52ff62e?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.thredup.com/shop?text=nike%20crewneck%20sweatshirt%20gray',
      tags: ['nike', 'crewneck', 'sweatshirt', 'gray', 'swoosh', 'vintage'],
      date: '2026-04-05'
    },
    {
      id: 's15',
      title: 'Cream Cable Knit Sweater Oversized',
      price: 29.00,
      platform: 'vinted',
      brand: 'H&M',
      size: 'S',
      color: 'beige',
      condition: 'Very good',
      image: 'https://images.unsplash.com/photo-1434389677669-e08b4cac3105?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.vinted.com/catalog?search_text=cream%20cable%20knit%20sweater',
      tags: ['cream', 'cable', 'knit', 'sweater', 'oversized', 'beige', 'tan'],
      date: '2026-04-13'
    },
    {
      id: 's16',
      title: 'Adidas Samba White Green Gum - Size 10',
      price: 85.00,
      platform: 'goat',
      brand: 'Adidas',
      size: '10',
      color: 'white',
      condition: 'Used - Good',
      image: 'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.goat.com/search?query=adidas%20samba%20white%20green',
      tags: ['adidas', 'samba', 'white', 'green', 'sneakers', 'shoes', '10'],
      date: '2026-04-11'
    },
    {
      id: 's17',
      title: 'Blue Denim Trucker Jacket Vintage Style',
      price: 42.00,
      platform: 'mercari',
      brand: "Levi's",
      size: 'M',
      color: 'blue',
      condition: 'Good',
      image: 'https://images.unsplash.com/photo-1520975958225-5f5f6f6f0f0b?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.mercari.com/search/?keyword=blue%20denim%20trucker%20jacket',
      tags: ['blue', 'denim', 'trucker', 'jacket', 'vintage', 'jean'],
      date: '2026-04-04'
    },
    {
      id: 's18',
      title: 'Purple Hoodie Oversized Streetwear Pullover',
      price: 30.00,
      platform: 'depop',
      brand: 'Champion',
      size: 'XL',
      color: 'purple',
      condition: 'Used - Good',
      image: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=80',
      url: 'https://www.depop.com/search/?q=purple%20hoodie%20oversized',
      tags: ['purple', 'hoodie', 'oversized', 'streetwear', 'pullover'],
      date: '2026-04-15'
    }
  ];
  // -----------------------------
  // State
  // -----------------------------
  const state = {
    query: '',
    filters: {
      size: '',
      color: '',
      brand: '',
      minPrice: null,
      maxPrice: null,
      platforms: new Set(Object.keys(PLATFORMS))
    },
    sort: 'relevance',
    results: [],
    loading: false,
    hasSearched: false,
    lastLiveSource: null
  };

  // -----------------------------
  // DOM
  // -----------------------------
  const $ = (id) => document.getElementById(id);
  const form = $('search-form');
  const queryInput = $('query');
  const searchBtn = $('search-btn');
  const clearBtn = $('clear-btn');
  const resetFiltersBtn = $('reset-filters-btn');
  const sizeFilter = $('size-filter');
  const colorFilter = $('color-filter');
  const brandFilter = $('brand-filter');
  const minPriceInput = $('min-price');
  const maxPriceInput = $('max-price');
  const sortSelect = $('sort-select');
  const resultsGrid = $('results-grid');
  const statusEl = $('status');
  const activeFiltersEl = $('active-filters');
  const resultsTitle = $('results-title');
  const resultsSubtitle = $('results-subtitle');
  const resultsCount = $('results-count');
  const platformLinksSection = $('platform-links');
  const platformLinksList = $('platform-links-list');

  // -----------------------------
  // Helpers
  // -----------------------------
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalize(str) {
    return String(str || '').toLowerCase().trim();
  }

  function parsePrice(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  function formatPrice(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return 'Price N/A';
    return '$' + (Math.round(n * 100) % 100 === 0 ? n.toFixed(0) : n.toFixed(2));
  }

  function debounce(fn, ms) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
  }

  function getSelectedPlatforms() {
    return Array.from(document.querySelectorAll('input[name="platform"]:checked')).map(i => i.value);
  }

  function platformName(id) {
    return PLATFORMS[id]?.name || id;
  }

  function setLoading(isLoading) {
    state.loading = isLoading;
    searchBtn.classList.toggle('is-loading', isLoading);
    searchBtn.disabled = isLoading;
  }

  function setStatus(message, type) {
    statusEl.className = 'status';
    statusEl.textContent = '';
    if (!message) return;
    const div = document.createElement('div');
    div.className = type === 'error' ? 'status-error' : 'status-info';
    div.textContent = message;
    statusEl.appendChild(div);
  }

  function readFiltersFromUI() {
    state.query = queryInput.value.trim();
    state.filters.size = sizeFilter.value;
    state.filters.color = colorFilter.value;
    state.filters.brand = brandFilter.value.trim();
    state.filters.minPrice = parsePrice(minPriceInput.value);
    state.filters.maxPrice = parsePrice(maxPriceInput.value);
    state.filters.platforms = new Set(getSelectedPlatforms());
    state.sort = sortSelect.value;
  }

  function syncUIFromState() {
    queryInput.value = state.query;
    sizeFilter.value = state.filters.size;
    colorFilter.value = state.filters.color;
    brandFilter.value = state.filters.brand;
    minPriceInput.value = state.filters.minPrice ?? '';
    maxPriceInput.value = state.filters.maxPrice ?? '';
    sortSelect.value = state.sort;
    document.querySelectorAll('input[name="platform"]').forEach(cb => {
      cb.checked = state.filters.platforms.has(cb.value);
    });
  }
  // -----------------------------
  // Filtering & sorting
  // -----------------------------
  function matchesQuery(item, query) {
    const q = normalize(query);
    if (!q) return true;

    const haystack = [
      item.title,
      item.brand,
      item.color,
      item.platform,
      item.condition,
      item.size,
      ...(item.tags || [])
    ].join(' ').toLowerCase();

    // Token-based matching: every token must appear somewhere
    const tokens = q.split(/[\s,]+/).map(t => t.trim()).filter(Boolean);
    if (tokens.length === 0) return true;

    // Score: count how many tokens match
    let matched = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) matched++;
    }

    // Require all tokens for short queries, allow partial for longer ones
    const threshold = tokens.length <= 3 ? tokens.length : Math.ceil(tokens.length * 0.7);
    return matched >= threshold;
  }

  function scoreItem(item, query) {
    const q = normalize(query);
    if (!q) return 0;
    const tokens = q.split(/[\s,]+/).map(t => t.trim()).filter(Boolean);
    const title = normalize(item.title);
    const tags = (item.tags || []).map(normalize);
    let score = 0;
    for (const t of tokens) {
      if (title.includes(t)) score += 3;
      if (tags.includes(t)) score += 2;
      if (normalize(item.brand).includes(t)) score += 2;
      if (normalize(item.color) === t) score += 2;
      if (normalize(item.size) === t) score += 1;
      if (normalize(item.platform).includes(t)) score += 1;
    }
    // small boost for exact phrase
    if (title.includes(q)) score += 5;
    return score;
  }

  function applyFilters(items) {
    const { size, color, brand, minPrice, maxPrice, platforms } = state.filters;
    const q = state.query;

    return items.filter(item => {
      if (platforms.size > 0 && !platforms.has(item.platform)) return false;
      if (!matchesQuery(item, q)) return false;

      if (size) {
        const itemSize = normalize(item.size);
        const wantSize = normalize(size);
        if (itemSize !== wantSize) return false;
      }

      if (color) {
        const want = normalize(color);
        const itemColor = normalize(item.color);
        const text = normalize((item.title || '') + ' ' + (item.tags || []).join(' '));
        // allow match via color field or title/tags
        if (itemColor !== want && !text.includes(want)) return false;
      }

      if (brand) {
        const b = normalize(brand);
        const itemBrand = normalize(item.brand);
        const text = normalize((item.title || '') + ' ' + (item.tags || []).join(' '));
        if (!itemBrand.includes(b) && !text.includes(b)) return false;
      }

      if (minPrice !== null && Number.isFinite(item.price)) {
        if (item.price < minPrice) return false;
      }
      if (maxPrice !== null && Number.isFinite(item.price)) {
        if (item.price > maxPrice) return false;
      }
      // If price filter is set but item has no price, exclude it
      if ((minPrice !== null || maxPrice !== null) && !Number.isFinite(item.price)) {
        return false;
      }

      return true;
    });
  }

  function sortItems(items) {
    const sorted = [...items];
    switch (state.sort) {
      case 'price-asc':
        sorted.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
        break;
      case 'price-desc':
        sorted.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
        break;
      case 'newest':
        sorted.sort((a, b) => {
          const da = a.date ? new Date(a.date).getTime() : 0;
          const db = b.date ? new Date(b.date).getTime() : 0;
          return db - da;
        });
        break;
      case 'relevance':
      default:
        sorted.sort((a, b) => {
          const sa = scoreItem(a, state.query);
          const sb = scoreItem(b, state.query);
          if (sb !== sa) return sb - sa;
          // tie-breaker: newer first, then lower price
          const da = a.date ? new Date(a.date).getTime() : 0;
          const db = b.date ? new Date(b.date).getTime() : 0;
          if (db !== da) return db - da;
          return (a.price ?? Infinity) - (b.price ?? Infinity);
        });
        break;
    }
    return sorted;
  }

  function getVisibleResults() {
    return sortItems(applyFilters(state.results));
  }
  // -----------------------------
  // Rendering
  // -----------------------------
  function renderSkeletons(count = 8) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const card = document.createElement('article');
      card.className = 'item-card skeleton-card';
      card.innerHTML = `
        <div class="card-media"><div class="skeleton skeleton-media"></div></div>
        <div class="card-body">
          <div class="skeleton skeleton-line price"></div>
          <div class="skeleton skeleton-line title"></div>
          <div class="skeleton skeleton-line medium"></div>
          <div class="skeleton skeleton-line short"></div>
        </div>
      `;
      frag.appendChild(card);
    }
    resultsGrid.innerHTML = '';
    resultsGrid.appendChild(frag);
  }

  function buildMetaItem(iconSvg, text) {
    if (!text) return '';
    return `<span class="card-meta-item">${iconSvg}<span>${escapeHtml(text)}</span></span>`;
  }

  function renderResults() {
    const items = getVisibleResults();
    const total = state.results.length;
    const visible = items.length;

    // Count/meta
    if (!state.hasSearched) {
      resultsCount.textContent = '';
    } else if (visible === total) {
      resultsCount.textContent = `${visible} item${visible === 1 ? '' : 's'}`;
    } else {
      resultsCount.textContent = `${visible} of ${total} item${total === 1 ? '' : 's'}`;
    }

    // Title/subtitle
    if (state.hasSearched && state.query) {
      resultsTitle.textContent = `Results for “${state.query}”`;
      const platformCount = state.filters.platforms.size;
      resultsSubtitle.textContent = platformCount === 0
        ? 'No platforms selected. Pick at least one platform to see results.'
        : `Searching across ${platformCount} platform${platformCount === 1 ? '' : 's'}.`;
    } else if (state.hasSearched) {
      resultsTitle.textContent = 'Browse thrift finds';
      resultsSubtitle.textContent = 'Showing items based on your filters.';
    } else {
      resultsTitle.textContent = 'Find your next thrift score';
      resultsSubtitle.textContent = 'Search across resale platforms and filter down to the perfect piece.';
      resultsCount.textContent = '';
    }

    renderActiveFilters();
    renderPlatformLinks();

    // Empty states
    if (!state.hasSearched) {
      resultsGrid.innerHTML = `
        <div class="empty-state" id="empty-state">
          <div class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
              <path d="M6 7V6a4 4 0 0 1 8 0v1"></path>
              <path d="M3 7h14l-1 13H4L3 7Z"></path>
              <path d="M9 11a2 2 0 1 0 4 0"></path>
            </svg>
          </div>
          <h3>Start with a search</h3>
          <p>Describe what you want &mdash; like <em>"bomber jacket with floral embroidery"</em> or <em>"baggy pink jeans"</em> &mdash; then use filters to dial in size, color, price, brand, and platform.</p>
          <div class="empty-platforms" aria-label="Supported platforms">
            ${Object.values(PLATFORMS).map(p => `<span class="empty-platform">${escapeHtml(p.name)}</span>`).join('')}
          </div>
        </div>
      `;
      return;
    }

    if (state.filters.platforms.size === 0) {
      resultsGrid.innerHTML = `
        <div class="no-results">
          <h3>No platforms selected</h3>
          <p>Choose at least one platform to search. You can select eBay, Poshmark, Depop, Vinted, GOAT, Grailed, Mercari, or ThredUp.</p>
        </div>
      `;
      return;
    }

    if (items.length === 0) {
      resultsGrid.innerHTML = `
        <div class="no-results">
          <h3>No matching items</h3>
          <p>Try broadening your search or loosening a filter. You can also use the platform links below to search directly on each site.</p>
        </div>
      `;
      return;
    }

    const sizeIcon = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16v10H4z"/><path d="M8 7v3M12 7v2M16 7v3"/></svg>';
    const brandIcon = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12l-8 8-8-8 8-8 8 8Z"/><path d="M9 12h6"/></svg>';

    resultsGrid.innerHTML = items.map(item => {
      const pName = platformName(item.platform);
      const safeUrl = escapeHtml(item.url || PLATFORMS[item.platform]?.url(state.query) || '#');
      const safeTitle = escapeHtml(item.title || 'Untitled listing');
      const img = item.image
        ? `<img src="${escapeHtml(item.image)}" alt="${safeTitle}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
           <div class="card-media-fallback" style="display:none;" aria-hidden="true">
             <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
               <path d="M6 7V6a4 4 0 0 1 8 0v1"></path>
               <path d="M3 7h14l-1 13H4L3 7Z"></path>
               <path d="M9 11a2 2 0 1 0 4 0"></path>
             </svg>
           </div>`
        : `<div class="card-media-fallback" aria-hidden="true">
             <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
               <path d="M6 7V6a4 4 0 0 1 8 0v1"></path>
               <path d="M3 7h14l-1 13H4L3 7Z"></path>
               <path d="M9 11a2 2 0 1 0 4 0"></path>
             </svg>
           </div>`;

      const condition = item.condition ? `<span class="card-condition" title="${escapeHtml(item.condition)}">${escapeHtml(item.condition)}</span>` : '';
      const sizeMeta = item.size ? buildMetaItem(sizeIcon, `Size ${item.size}`) : '';
      const brandMeta = item.brand ? buildMetaItem(brandIcon, item.brand) : '';
      const colorMeta = item.color ? `<span class="card-meta-item"><span class="color-dot" aria-hidden="true" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:rgba(255,255,255,0.15);border:1px solid rgba(255,255,255,0.25);flex-shrink:0;"></span><span>${escapeHtml(item.color.charAt(0).toUpperCase() + item.color.slice(1))}</span></span>` : '';

      return `
        <article class="item-card" data-platform="${escapeHtml(item.platform)}">
          <a class="card-media" href="${safeUrl}" target="_blank" rel="noopener noreferrer" aria-label="Open ${safeTitle} on ${escapeHtml(pName)}">
            ${img}
            <span class="card-badge-source">${escapeHtml(pName)}</span>
          </a>
          <div class="card-body">
            <div class="card-top">
              <div class="card-price">${escapeHtml(formatPrice(item.price))}</div>
              ${condition}
            </div>
            <h3 class="card-title">
              <a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeTitle}</a>
            </h3>
            <div class="card-meta">
              ${sizeMeta}
              ${brandMeta}
              ${colorMeta}
            </div>
            <div class="card-footer">
              <span class="card-source-label">on ${escapeHtml(pName)}</span>
              <a class="card-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer">
                <span>View</span>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M7 17 17 7"/><path d="M7 7h10v10"/>
                </svg>
              </a>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }
  function renderActiveFilters() {
    const pills = [];
    const { size, color, brand, minPrice, maxPrice, platforms } = state.filters;

    if (size) pills.push({ key: 'size', label: 'Size', value: size });
    if (color) pills.push({ key: 'color', label: 'Color', value: color });
    if (brand) pills.push({ key: 'brand', label: 'Brand', value: brand });
    if (minPrice !== null || maxPrice !== null) {
      const val = minPrice !== null && maxPrice !== null
        ? `$${minPrice} - $${maxPrice}`
        : minPrice !== null ? `$${minPrice}+` : `Up to $${maxPrice}`;
      pills.push({ key: 'price', label: 'Price', value: val });
    }

    const allPlatforms = Object.keys(PLATFORMS);
    if (platforms.size > 0 && platforms.size < allPlatforms.length) {
      const names = Array.from(platforms).map(platformName).join(', ');
      pills.push({ key: 'platforms', label: 'Platforms', value: names });
    }

    if (pills.length === 0) {
      activeFiltersEl.innerHTML = '';
      return;
    }

    activeFiltersEl.innerHTML = pills.map(p => `
      <span class="filter-pill">
        <span>${escapeHtml(p.label)}: <strong>${escapeHtml(p.value)}</strong></span>
        <button type="button" class="filter-pill-remove" data-remove-filter="${escapeHtml(p.key)}" aria-label="Remove ${escapeHtml(p.label)} filter">&times;</button>
      </span>
    `).join('');
  }

  function renderPlatformLinks() {
    if (!state.hasSearched || !state.query) {
      platformLinksSection.hidden = true;
      platformLinksList.innerHTML = '';
      return;
    }

    const selected = Array.from(state.filters.platforms);
    if (selected.length === 0) {
      platformLinksSection.hidden = true;
      platformLinksList.innerHTML = '';
      return;
    }

    platformLinksSection.hidden = false;
    platformLinksList.innerHTML = selected.map(id => {
      const p = PLATFORMS[id];
      if (!p) return '';
      const href = p.url(buildPlatformQuery());
      return `
        <a class="platform-link-card" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">
          <div class="platform-link-main">
            <span class="platform-link-name">${escapeHtml(p.name)}</span>
            <span class="platform-link-desc">${escapeHtml(p.desc)}</span>
          </div>
          <span class="platform-link-arrow" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M7 17 17 7"/><path d="M7 7h10v10"/>
            </svg>
          </span>
        </a>
      `;
    }).join('');
  }

  /**
   * Build a platform-friendly query that includes relevant filters.
   * (We keep it natural so external sites handle it well.)
   */
  function buildPlatformQuery() {
    const parts = [];
    if (state.query) parts.push(state.query);
    if (state.filters.color && !normalize(state.query).includes(normalize(state.filters.color))) {
      parts.push(state.filters.color);
    }
    if (state.filters.brand && !normalize(state.query).includes(normalize(state.filters.brand))) {
      parts.push(state.filters.brand);
    }
    if (state.filters.size && !normalize(state.query).includes(normalize(state.filters.size))) {
      // Append size for platforms where it helps (shoes especially)
      const size = state.filters.size;
      // include "size" label for numeric sizes to be helpful
      if (/^\d+$/.test(size)) parts.push(`size ${size}`);
      else parts.push(size);
    }
    return parts.join(' ').trim() || state.query;
  }
  // -----------------------------
  // Live fetch (best effort)
  // -----------------------------
  function parseEbayHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const items = [];

    // eBay has used multiple card formats over time; try a few.
    const cards = Array.from(doc.querySelectorAll('.s-item, .s-card, li.s-card'));

    for (const card of cards) {
      // Title
      const titleEl = card.querySelector('.s-item__title, .s-card__title .su-styled-text, .s-card__title, [role="heading"]');
      let title = (titleEl?.textContent || '').trim();
      if (!title || title.toLowerCase() === 'shop on ebay' || title.toLowerCase() === 'results matching fewer words') continue;

      // URL
      const linkEl = card.querySelector('a.s-item__link, a.s-card__link, a[href*="/itm/"]');
      const url = linkEl?.href || '';
      if (!url) continue;

      // Price
      const priceEl = card.querySelector('.s-item__price, .s-card__price, .s-card__attribute-row .su-styled-text');
      const priceText = (priceEl?.textContent || '').replace(/[^0-9.,]/g, '').replace(',', '');
      const price = priceText ? parseFloat(priceText) : null;

      // Image
      const imgEl = card.querySelector('img.s-item__image-img, .s-card__image img, img');
      let image = imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src') || '';
      if (image && image.includes('s-l64') || image.includes('gif')) {
        // try to get a better image from srcset
        const srcset = imgEl?.getAttribute('srcset') || '';
        const match = srcset.match(/(https?:\/\/[^\s]+)\s+\d+w/);
        if (match) image = match[1];
      }

      // Condition / shipping hints
      const conditionEl = card.querySelector('.SECONDARY_INFO, .s-item__subtitle .SECONDARY_INFO, .s-card__subtitle-row .su-styled-text');
      const condition = (conditionEl?.textContent || '').trim() || 'Listing';

      // Try to extract size/color hints from title
      const detected = detectAttributesFromTitle(title);

      items.push({
        id: 'ebay-' + hashString(url),
        title,
        price: Number.isFinite(price) ? price : null,
        platform: 'ebay',
        brand: detected.brand || '',
        size: detected.size || '',
        color: detected.color || '',
        condition,
        image: image && image.startsWith('http') ? image : '',
        url: cleanEbayUrl(url),
        tags: tokenize(title),
        date: new Date().toISOString().slice(0, 10),
        live: true
      });
    }

    // Dedupe by URL
    const seen = new Set();
    return items.filter(it => {
      const k = it.url || it.title;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 24);
  }

  function cleanEbayUrl(url) {
    try {
      const u = new URL(url, 'https://www.ebay.com');
      // keep just the base item path if possible
      const m = u.pathname.match(/\/itm\/[^/?#]+\/\d+/);
      if (m) return `https://www.ebay.com${m[0]}`;
      return u.origin + u.pathname;
    } catch {
      return url;
    }
  }

  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h) + str.charCodeAt(i);
      h |= 0;
    }
    return Math.abs(h).toString(36);
  }

  function tokenize(text) {
    return normalize(text).split(/[^a-z0-9]+/).filter(t => t.length > 1).slice(0, 30);
  }

  function detectAttributesFromTitle(title) {
    const t = normalize(title);
    const colors = ['black','white','gray','grey','brown','beige','tan','red','pink','orange','yellow','green','blue','purple','navy','cream','ivory'];
    const foundColor = colors.find(c => t.includes(c));
    const mappedColor = foundColor === 'grey' ? 'gray' : (foundColor === 'navy' ? 'blue' : (foundColor === 'cream' || foundColor === 'ivory' ? 'beige' : (foundColor === 'tan' ? 'beige' : foundColor)));

    // size detection (simple)
    let size = '';
    const sizeMatch = t.match(/\b(size\s*)?(xxs|xs|s|m|l|xl|xxl|xxxl|\d{1,2})\b/i);
    if (sizeMatch) {
      const candidate = sizeMatch[2].toUpperCase();
      // avoid picking random numbers that are likely not sizes
      if (/^\d+$/.test(candidate)) {
        const n = parseInt(candidate, 10);
        if ((n >= 5 && n <= 15) || (n >= 24 && n <= 44)) size = candidate;
      } else {
        size = candidate;
      }
    }

    const brands = ['nike','adidas','jordan','levi\'s','levis','carhartt','zara','hm','h&m','uniqlo','patagonia','north face','supreme','stussy','new balance','converse','vans','champion'];
    const foundBrand = brands.find(b => t.includes(b.replace("'", '')));
    const brandMap = { "levi's": "Levi's", "levis": "Levi's", "h&m": "H&M", "hm": "H&M", "north face": "The North Face", "new balance": "New Balance" };
    const brand = foundBrand ? (brandMap[foundBrand] || foundBrand.charAt(0).toUpperCase() + foundBrand.slice(1)) : '';

    return { color: mappedColor || '', size, brand };
  }

  async function fetchLiveEbayResults(query) {
    const q = buildPlatformQuery() || query;
    const target = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}&_sacat=11450&_sop=12&_ipg=24`;
    // Use a CORS-friendly text proxy. This is best-effort and may fail.
    const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(proxyUrl, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      if (!html || html.length < 500) throw new Error('Empty response');
      // eBay bot pages are small or contain specific markers
      if (html.includes('Something went wrong on our end') || html.includes('Pardon Our Interruption')) {
        throw new Error('Blocked by source');
      }
      const parsed = parseEbayHtml(html);
      return parsed;
    } finally {
      clearTimeout(timeout);
    }
  }
  // -----------------------------
  // Search orchestration
  // -----------------------------
  function getLocalResults(query) {
    // When there's no query, show a curated subset
    if (!normalize(query)) {
      return SAMPLE_CATALOG.slice(0, 12);
    }
    return SAMPLE_CATALOG.filter(item => matchesQuery(item, query));
  }

  function mergeResults(liveItems, localItems) {
    const merged = [];
    const seen = new Set();
    const keyFor = (it) => {
      const url = (it.url || '').toLowerCase();
      if (url) return 'url:' + url;
      return 't:' + normalize(it.title) + '|p:' + (it.price ?? '') + '|s:' + it.platform;
    };

    for (const item of [...liveItems, ...localItems]) {
      const k = keyFor(item);
      if (seen.has(k)) continue;
      seen.add(k);
      merged.push(item);
    }
    return merged;
  }

  async function performSearch() {
    readFiltersFromUI();
    const query = state.query;

    // Allow filter-only browsing, but encourage a query
    state.hasSearched = true;
    setStatus('', null);
    setLoading(true);
    renderSkeletons(8);

    // Update URL hash for shareability
    syncHashFromState();

    const local = getLocalResults(query);
    let live = [];
    let liveError = null;

    // Only attempt live eBay fetch when query exists and eBay is selected
    const shouldFetchLive = query.length > 0 && state.filters.platforms.has('ebay');

    if (shouldFetchLive) {
      try {
        live = await fetchLiveEbayResults(query);
        state.lastLiveSource = 'ebay';
      } catch (err) {
        liveError = err;
        state.lastLiveSource = null;
      }
    }

    // Merge: live eBay results first (when available), then local catalog.
    // Local catalog is kept because other platforms don't have a browser-safe live API.
    let merged = mergeResults(live, local);

    // If user selected platforms that have no live fetch (all except ebay), 
    // the local catalog still gives representative cross-platform results.
    // Also include local items that match even if live fetch returned some.
    if (live.length === 0 && local.length === 0 && query) {
      // Fallback: create direct-search placeholder cards for selected platforms
      merged = buildSearchPlaceholderResults(query);
    }

    state.results = merged;
    setLoading(false);

    if (liveError && shouldFetchLive && live.length === 0) {
      // Not a fatal error: we still show local results + platform links.
      setStatus('Live eBay results couldn\u2019t be loaded right now (marketplaces limit direct browser access). Showing matching catalog results and direct platform links below.', 'info');
    } else if (live.length > 0) {
      setStatus(`Loaded ${live.length} live result${live.length === 1 ? '' : 's'} from eBay plus matching catalog listings from other platforms.`, 'info');
    } else if (query && local.length > 0) {
      setStatus('Showing matching catalog results. Use the platform links below to see real-time listings on each site.', 'info');
    } else if (query && local.length === 0) {
      setStatus('No local catalog matches for this exact search. Use the platform links below to search live on each site.', 'info');
    }

    renderResults();
  }

  function buildSearchPlaceholderResults(query) {
    // When we have nothing, generate one "search on X" card per selected platform
    // so the user still gets useful, actionable output.
    return Array.from(state.filters.platforms).map((platformId, idx) => {
      const p = PLATFORMS[platformId];
      return {
        id: `placeholder-${platformId}-${idx}`,
        title: `Search “${query}” on ${p.name}`,
        price: null,
        platform: platformId,
        brand: '',
        size: '',
        color: '',
        condition: 'Live search',
        image: '',
        url: p.url(buildPlatformQuery() || query),
        tags: tokenize(query),
        date: new Date().toISOString().slice(0, 10),
        isPlaceholder: true
      };
    });
  }
  // -----------------------------
  // URL hash (shareable state)
  // -----------------------------
  function syncHashFromState() {
    const params = new URLSearchParams();
    if (state.query) params.set('q', state.query);
    if (state.filters.size) params.set('size', state.filters.size);
    if (state.filters.color) params.set('color', state.filters.color);
    if (state.filters.brand) params.set('brand', state.filters.brand);
    if (state.filters.minPrice !== null) params.set('min', String(state.filters.minPrice));
    if (state.filters.maxPrice !== null) params.set('max', String(state.filters.maxPrice));
    if (state.sort && state.sort !== 'relevance') params.set('sort', state.sort);

    const all = Object.keys(PLATFORMS);
    const selected = Array.from(state.filters.platforms);
    if (selected.length !== all.length) {
      params.set('platforms', selected.join(','));
    }

    const hash = params.toString();
    const newUrl = hash ? `#${hash}` : location.pathname + location.search;
    history.replaceState(null, '', newUrl);
  }

  function loadStateFromHash() {
    const hash = location.hash.replace(/^#/, '');
    if (!hash) return false;
    const params = new URLSearchParams(hash);

    const q = params.get('q');
    if (q) state.query = q;

    const size = params.get('size');
    const color = params.get('color');
    const brand = params.get('brand');
    const min = params.get('min');
    const max = params.get('max');
    const sort = params.get('sort');
    const platforms = params.get('platforms');

    if (size) state.filters.size = size;
    if (color) state.filters.color = color;
    if (brand) state.filters.brand = brand;
    if (min !== null && min !== '') state.filters.minPrice = parsePrice(min);
    if (max !== null && max !== '') state.filters.maxPrice = parsePrice(max);
    if (sort) state.sort = sort;
    if (platforms !== null) {
      const list = platforms.split(',').map(s => s.trim()).filter(Boolean).filter(id => PLATFORMS[id]);
      state.filters.platforms = new Set(list);
    }

    syncUIFromState();
    return !!(q || size || color || brand || min || max || platforms);
  }

  // -----------------------------
  // Events
  // -----------------------------
  function onFilterChange() {
    readFiltersFromUI();
    syncHashFromState();
    if (state.hasSearched) {
      renderResults();
    } else {
      renderActiveFilters();
    }
  }

  function resetFilters() {
    state.filters.size = '';
    state.filters.color = '';
    state.filters.brand = '';
    state.filters.minPrice = null;
    state.filters.maxPrice = null;
    state.filters.platforms = new Set(Object.keys(PLATFORMS));
    state.sort = 'relevance';
    syncUIFromState();
    syncHashFromState();
    if (state.hasSearched) renderResults();
    else renderActiveFilters();
  }

  function clearAll() {
    state.query = '';
    resetFilters();
    state.results = [];
    state.hasSearched = false;
    state.lastLiveSource = null;
    setStatus('', null);
    syncUIFromState();
    history.replaceState(null, '', location.pathname + location.search);
    renderResults();
  }

  function wireEvents() {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      performSearch();
    });

    // Example chips
    document.querySelectorAll('.example-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-query') || btn.textContent || '';
        queryInput.value = q.trim();
        performSearch();
      });
    });

    // Filters
    sizeFilter.addEventListener('change', onFilterChange);
    colorFilter.addEventListener('change', onFilterChange);
    sortSelect.addEventListener('change', onFilterChange);

    brandFilter.addEventListener('input', debounce(onFilterChange, 250));
    minPriceInput.addEventListener('input', debounce(onFilterChange, 250));
    maxPriceInput.addEventListener('input', debounce(onFilterChange, 250));

    document.querySelectorAll('input[name="platform"]').forEach(cb => {
      cb.addEventListener('change', onFilterChange);
    });

    clearBtn.addEventListener('click', clearAll);
    resetFiltersBtn.addEventListener('click', resetFilters);

    // Remove filter pills
    activeFiltersEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-filter]');
      if (!btn) return;
      const key = btn.getAttribute('data-remove-filter');
      if (key === 'size') state.filters.size = '';
      if (key === 'color') state.filters.color = '';
      if (key === 'brand') state.filters.brand = '';
      if (key === 'price') { state.filters.minPrice = null; state.filters.maxPrice = null; }
      if (key === 'platforms') state.filters.platforms = new Set(Object.keys(PLATFORMS));
      syncUIFromState();
      syncHashFromState();
      renderResults();
    });

    // Allow Enter in filter inputs to trigger search (brand/price)
    [brandFilter, minPriceInput, maxPriceInput].forEach(input => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          performSearch();
        }
      });
    });
  }

  // -----------------------------
  // Init
  // -----------------------------
  function init() {
    wireEvents();
    const hadState = loadStateFromHash();
    renderResults();
    // Auto-run search if URL had a query/filters
    if (hadState && (state.query || state.filters.brand || state.filters.color || state.filters.size)) {
      performSearch();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
