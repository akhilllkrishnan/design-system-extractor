# Design System Extractor

> Extract design tokens, audit accessibility, and generate a Claude design skill from any website — all in one Chrome extension.

![Design System Extractor](store-assets/promo-tile.html)

---

## What it does

Design System Extractor turns any webpage into a complete, production-ready design system. It works in three modes:

### 🎨 Tokens Mode
Scan any page and extract every design token — colors (grouped by role: brand, semantic, text, surface, border), typography (h1–h6, body, caption…), spacing scale, border radius, shadows, and breakpoints.

Export as:
- **Design Tokens JSON** (W3C DTCG format)
- **CSS Custom Properties**
- **Tailwind Config**

### ♿ Accessibility Mode
Instant WCAG 2.1 AA audit on every text/background pair the scanner finds. Flags touch targets smaller than 44×44px. See a single accessibility score, every failing pair with its exact contrast ratio, and the threshold it needs to hit.

### ✨ Skill Creator Mode
Connect your Claude API key and generate a `.md` design skill file you can drop into any Claude project. Claude can then build new pages, components, or whole sites that match the source's visual quality, brand feel, and patterns — automatically.

---

## Features

- Multi-page scanning — accumulate tokens across an entire site into one unified system
- Smart deduplication with semantic role assignment
- Optional AI enrichment via Claude (auto-generates names like `brand-primary` or `danger-red`)
- Scans full DOM including Shadow DOM and same-origin iframes
- 100% local — data never leaves your browser unless you opt into Claude features

---

## Install

### From source (unpacked)

1. Clone this repo
   ```bash
   git clone https://github.com/akhilllkrishnan/design-system-extractor.git
   ```
2. Open `chrome://extensions/` and toggle **Developer mode** on
3. Click **Load unpacked** and select the cloned folder
4. Pin the extension and click its icon on any page

### Claude API key (optional)

The Tokens and Accessibility modes work fully offline. The AI features (semantic naming, Skill Creator) need a Claude API key — grab one at [console.anthropic.com](https://console.anthropic.com/). It's stored locally in your browser and only sent to `api.anthropic.com` when you trigger an AI feature.

You can enter the key directly in the Skill Creator tab, or in the Settings page.

---

## Project structure

```
.
├── manifest.json              # MV3 manifest
├── icons/                     # 16 / 48 / 128 px PNGs
├── logo.png                   # Source logo
└── src/
    ├── popup/                 # Popup UI (HTML / CSS / JS)
    ├── settings/              # Options page
    ├── content/
    │   └── extractor.js       # Injected into the page — extracts all tokens
    ├── background/
    │   └── service-worker.js  # Handles downloads + Claude API calls
    └── lib/
        ├── storage.js         # chrome.storage.local abstraction
        ├── deduplicator.js    # Merge / dedupe / role assignment
        ├── accessibility.js   # WCAG contrast + touch target checks
        ├── formatter-json.js  # W3C DTCG JSON exporter
        ├── formatter-css.js   # CSS variables exporter
        └── formatter-tailwind.js # Tailwind config exporter
```

---

## Privacy

Design System Extractor does **not** collect, store, or transmit any personal data.

- All extracted tokens are stored in `chrome.storage.local` on your device.
- Your Claude API key is stored locally and only sent to `api.anthropic.com` when you trigger "Enrich with Claude" or "Create Design Skill."
- No analytics, telemetry, or tracking of any kind.
- No server operated by this project ever sees your data.

---

## Tech

- Manifest V3 Chrome extension
- ES modules, no build step — load directly as unpacked
- `chrome.scripting.executeScript` in MAIN world for DOM inspection
- WCAG 2.1 AA contrast math (relative luminance formula)
- `claude-haiku-4-5` for token enrichment
- `claude-sonnet-4-5` for design skill generation

---

## License

MIT

---

## Related

Also check out **[Typography Extractor](https://github.com/akhilllkrishnan/typography-extractor)** — the lighter, type-only ancestor of this project.
