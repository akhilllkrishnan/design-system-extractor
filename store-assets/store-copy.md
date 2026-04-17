# Chrome Web Store — Design System Extractor

---

## Name
Design System Extractor

---

## Short Description (128 / 132 chars)
Extract design tokens, audit accessibility, and generate a Claude design skill from any website — all in one click.

---

## Full Description

Design System Extractor turns any webpage into a complete, production-ready design system. Three modes in one extension:

**🎨 Tokens Mode**
Scan any page and extract every design token — colors (grouped by role: brand, semantic, text, surface, border), typography (h1–h6, body, caption…), spacing scale, border radius, shadows, and breakpoints. Export as:
• Design Tokens JSON (W3C DTCG format)
• CSS Custom Properties
• Tailwind Config

**♿ Accessibility Mode**
Instant WCAG 2.1 contrast audit on every text/background pair the scanner finds. Flags touch targets smaller than 44×44px. See a single accessibility score, every failing pair with its exact ratio, and the threshold it needs to hit.

**✨ Skill Creator Mode**
Connect your Claude API key and generate a `.md` design skill file you can drop into any Claude project. Ask Claude to build a new page, component, or whole site that matches the source's visual quality, brand feel, and patterns — automatically.

**What makes it different**
→ Multi-page scanning — accumulate tokens across an entire site into one unified system
→ Smart deduplication with semantic role assignment
→ Optional AI enrichment via Claude: auto-generates names like "brand-primary" or "danger-red"
→ All data stays local unless you opt into Claude features
→ Scans the full DOM including Shadow DOM and same-origin iframes

**Perfect for**
→ Designers auditing visual consistency or reverse-engineering a site's system
→ Developers migrating a codebase to design tokens
→ Teams reviewing a site's accessibility before shipping
→ Anyone using Claude to build high-quality websites from a reference

**Privacy**
Everything stays in your browser (chrome.storage.local). Your Claude API key is stored locally and is only sent to api.anthropic.com when you trigger an AI feature. No tracking, no analytics, no telemetry.

---

## Category
Developer Tools

## Language
English

---

## Privacy Policy (suggested text for a hosted page)

Design System Extractor does not collect, store, or transmit any personal data.

- Extracted design tokens, color pairs, and interactive element metadata are stored locally in your browser (chrome.storage.local) and never leave your device.
- If you choose to use the "Enrich with Claude" or "Create Design Skill" features, token summaries are sent directly from your browser to api.anthropic.com using the API key you provide. This key is stored locally on your device and is never shared with or accessible by the extension developer.
- The extension does not use analytics, tracking pixels, or telemetry of any kind.
- No data is ever sent to any server operated by the extension developer.

---

## Permissions Justification (for Chrome Web Store review)

| Permission | Why it's needed |
|---|---|
| `activeTab` | To scan the currently visible page when you click "Scan This Page". |
| `scripting` | To inject the extraction script into the page on demand. |
| `storage` | To save extracted tokens, your Claude API key, and UI preferences locally. |
| `downloads` | To save the exported token file or skill markdown to disk. |
| Host access | Only the active tab — the extension does not run in the background. |

---

## Keywords / Tags
design tokens, design system, CSS variables, Tailwind, accessibility, WCAG, contrast checker, color palette, typography, Claude AI, Anthropic, design skill, design-to-code
