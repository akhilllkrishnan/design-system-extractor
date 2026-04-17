/**
 * Design System Extractor — Content Script
 * Injected on-demand via chrome.scripting.executeScript (MAIN world)
 * Returns a structured DesignTokens object with all token types.
 */

(function extractDesignSystem() {

  const MAX_ELEMENTS   = 3000;
  const MIN_TEXT_LEN   = 2;
  const IGNORED_TAGS   = new Set([
    'SCRIPT','STYLE','NOSCRIPT','META','LINK','BR','WBR','HEAD','HTML',
    'SVG','PATH','DEFS','SYMBOL','USE','G','CIRCLE','RECT','LINE',
    'POLYGON','POLYLINE','ELLIPSE',
  ]);
  const TRANSPARENT_RE = /^(transparent|rgba?\(0,\s*0,\s*0,\s*0\)|rgba?\(255,\s*255,\s*255,\s*0\))$/i;
  const COLOR_PROPS    = [
    { prop: 'color',            context: 'text'       },
    { prop: 'backgroundColor',  context: 'background' },
    { prop: 'borderTopColor',   context: 'border'     },
    { prop: 'outlineColor',     context: 'border'     },
    { prop: 'fill',             context: 'icon'       },
    { prop: 'stroke',           context: 'icon'       },
  ];
  const SPACING_PROPS  = [
    'marginTop','marginRight','marginBottom','marginLeft',
    'paddingTop','paddingRight','paddingBottom','paddingLeft',
    'gap','columnGap','rowGap',
  ];

  // ─── Utilities ───────────────────────────────────────────────────────────────

  function parseRgb(value) {
    const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 };
  }

  function rgbToHex({ r, g, b }) {
    return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
  }

  function rgbToHsl({ r, g, b }) {
    const rn = r/255, gn = g/255, bn = b/255;
    const max = Math.max(rn,gn,bn), min = Math.min(rn,gn,bn);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case rn: h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6; break;
        case gn: h = ((bn - rn) / d + 2) / 6; break;
        case bn: h = ((rn - gn) / d + 4) / 6; break;
      }
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function djb2(str) {
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash) + str.charCodeAt(i);
      hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
  }

  function parsePx(value) {
    if (!value || value === 'none' || value === 'normal' || value === 'auto') return null;
    const n = parseFloat(value);
    return isNaN(n) ? null : Math.round(n);
  }

  // ─── BFS DOM Traversal ───────────────────────────────────────────────────────

  function collectElements(root, limit) {
    const result = [], queue = [root];
    while (queue.length && result.length < limit) {
      const node = queue.shift();
      if (!node || node.nodeType !== Node.ELEMENT_NODE) continue;
      result.push(node);
      if (node.shadowRoot) Array.from(node.shadowRoot.children).forEach(c => queue.push(c));
      if (node.tagName === 'IFRAME') {
        try { if (node.contentDocument?.body) queue.push(node.contentDocument.body); }
        catch (e) { /* cross-origin */ }
      }
      Array.from(node.children).forEach(c => queue.push(c));
    }
    return result;
  }

  // ─── CSS Custom Property Colors ──────────────────────────────────────────────

  function extractCSSVarColors(colorMap) {
    try {
      const rootStyle = getComputedStyle(document.documentElement);
      for (const sheet of document.styleSheets) {
        let rules;
        try { rules = sheet.cssRules; } catch (e) { continue; }
        if (!rules) continue;
        for (const rule of rules) {
          if (rule.type !== CSSRule.STYLE_RULE) continue;
          const style = rule.style;
          for (let i = 0; i < style.length; i++) {
            const prop = style[i];
            if (!prop.startsWith('--')) continue;
            const resolved = rootStyle.getPropertyValue(prop).trim();
            if (!resolved) continue;
            addColor(colorMap, resolved, 'css-variable', null, prop);
          }
        }
      }
    } catch (e) { /* stylesheet access blocked */ }
  }

  // ─── Breakpoint Extraction ────────────────────────────────────────────────────

  function extractBreakpoints() {
    const bpMap = new Map();
    try {
      for (const sheet of document.styleSheets) {
        let rules;
        try { rules = sheet.cssRules; } catch (e) { continue; }
        if (!rules) continue;
        for (const rule of rules) {
          if (rule.type !== CSSRule.MEDIA_RULE) continue;
          const text = rule.conditionText || rule.media?.mediaText || '';
          // Extract min-width / max-width values
          const minMatch = text.match(/min-width:\s*([\d.]+px)/g);
          const maxMatch = text.match(/max-width:\s*([\d.]+px)/g);
          if (minMatch) minMatch.forEach(m => {
            const v = m.replace('min-width:', '').trim();
            if (!bpMap.has(v)) bpMap.set(v, 'min');
          });
          if (maxMatch) maxMatch.forEach(m => {
            const v = m.replace('max-width:', '').trim();
            if (!bpMap.has(v)) bpMap.set(v, 'max');
          });
        }
      }
    } catch (e) { /* stylesheet access blocked */ }
    return Array.from(bpMap.entries()).map(([value, type]) => ({ value, type }));
  }

  // ─── Color Adder ─────────────────────────────────────────────────────────────

  function addColor(colorMap, rawValue, context, el, cssVarName = null) {
    if (!rawValue || TRANSPARENT_RE.test(rawValue.trim())) return;
    const rgba = parseRgb(rawValue);
    if (!rgba || rgba.a < 0.05) return;

    const hex = rgbToHex(rgba);
    // Skip near-white browser defaults
    if (rgba.r > 252 && rgba.g > 252 && rgba.b > 252) return;

    const hsl = rgbToHsl(rgba);
    const id  = djb2(hex);

    if (colorMap.has(hex)) {
      const entry = colorMap.get(hex);
      entry.count++;
      if (context && !entry.contexts.includes(context)) entry.contexts.push(context);
      if (cssVarName && !entry.cssVarNames.includes(cssVarName)) entry.cssVarNames.push(cssVarName);
    } else {
      colorMap.set(hex, {
        id, hex,
        r: rgba.r, g: rgba.g, b: rgba.b,
        h: hsl.h, s: hsl.s, l: hsl.l,
        count: 1,
        contexts:    context    ? [context]    : [],
        cssVarNames: cssVarName ? [cssVarName] : [],
        sourceUrl:   location.href,
      });
    }
  }

  // ─── Main ─────────────────────────────────────────────────────────────────────

  async function run() {
    // Wait for web fonts
    try { await document.fonts.ready; } catch (e) { /* continue */ }

    const colorMap    = new Map();  // hex → entry
    const typoMap     = new Map();  // signature → entry
    const spacingMap  = new Map();  // px value → count
    const radiusMap   = new Map();  // value string → count
    const shadowMap   = new Map();  // value string → count

    const elements = collectElements(document.body, MAX_ELEMENTS);

    for (const el of elements) {
      if (IGNORED_TAGS.has(el.tagName)) continue;

      const computed = getComputedStyle(el);

      // ── Skip invisible ──────────────────────────────────────────────────────
      if (computed.display === 'none' || computed.visibility === 'hidden' || computed.opacity === '0') continue;

      // ── Colors ───────────────────────────────────────────────────────────────
      for (const { prop, context } of COLOR_PROPS) {
        const val = computed[prop];
        if (val) addColor(colorMap, val, context, el);
      }
      // Box shadow colors
      const shadow = computed.boxShadow;
      if (shadow && shadow !== 'none') {
        const rgbMatches = shadow.match(/rgba?\([^)]+\)/g);
        if (rgbMatches) rgbMatches.forEach(c => addColor(colorMap, c, 'shadow', el));
      }

      // ── Typography ───────────────────────────────────────────────────────────
      const text = (el.innerText || el.textContent || '').trim();
      if (text.length >= MIN_TEXT_LEN) {
        // Only record if element has direct text content
        let hasDirectText = false;
        for (const node of el.childNodes) {
          if (node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0) {
            hasDirectText = true; break;
          }
        }
        if (hasDirectText) {
          const fontFamily    = computed.fontFamily;
          const fontWeight    = computed.fontWeight;
          const fontSize      = computed.fontSize;
          const lineHeight    = computed.lineHeight;
          const letterSpacing = computed.letterSpacing;
          const textTransform = computed.textTransform;
          const fontStyle     = computed.fontStyle;

          const sig = [fontFamily, fontWeight, fontSize, lineHeight, letterSpacing, textTransform, fontStyle].join('|');
          const id  = djb2(sig);

          if (typoMap.has(sig)) {
            typoMap.get(sig).occurrenceCount++;
          } else {
            typoMap.set(sig, {
              id, fontFamily, fontWeight, fontSize, lineHeight,
              letterSpacing, textTransform, fontStyle,
              tagName:  el.tagName,
              textSample: text.slice(0, 80),
              occurrenceCount: 1,
              sourceUrl: location.href,
            });
          }
        }
      }

      // ── Spacing ───────────────────────────────────────────────────────────────
      for (const prop of SPACING_PROPS) {
        const px = parsePx(computed[prop]);
        if (px !== null && px > 0 && px <= 320) {
          spacingMap.set(px, (spacingMap.get(px) || 0) + 1);
        }
      }

      // ── Border Radius ─────────────────────────────────────────────────────────
      const radius = computed.borderTopLeftRadius;
      if (radius && radius !== '0px') {
        // Normalize very large values to 9999px
        const px = parseFloat(radius);
        const normalized = px >= 1000 ? '9999px' : radius;
        radiusMap.set(normalized, (radiusMap.get(normalized) || 0) + 1);
      }

      // ── Box Shadows ───────────────────────────────────────────────────────────
      if (shadow && shadow !== 'none') {
        shadowMap.set(shadow, (shadowMap.get(shadow) || 0) + 1);
      }
    }

    // ── CSS variable colors ───────────────────────────────────────────────────
    extractCSSVarColors(colorMap);

    // ── All spacing values (filtering by minSpacingOccurrences happens in deduplicator) ──
    const spacingItems = Array.from(spacingMap.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => a.value - b.value);

    // ── Top shadows by occurrence (max 6) ─────────────────────────────────────
    const shadowItems = Array.from(shadowMap.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    // ── Border radius (max 8 most common) ─────────────────────────────────────
    const radiusItems = Array.from(radiusMap.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    // ── Color pairs for accessibility contrast checking ──────────────────
    const colorPairs = [];
    const pairSeen = new Set();

    function resolveBackground(el) {
      let node = el;
      while (node && node !== document.documentElement) {
        const bg = window.getComputedStyle(node).backgroundColor;
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
        node = node.parentElement;
      }
      return 'rgb(255, 255, 255)';
    }

    function rgbToHexLocal(rgb) {
      const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!m) return null;
      return '#' + [m[1], m[2], m[3]].map(n => parseInt(n).toString(16).padStart(2, '0')).join('');
    }

    function isPureContainer(el) {
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0) return false;
      }
      return true;
    }

    for (const el of elements) {
      if (IGNORED_TAGS.has(el.tagName)) continue;
      const text = (el.innerText || '').trim();
      if (text.length < 2) continue;
      if (isPureContainer(el)) continue;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const fg = rgbToHexLocal(cs.color);
      const bg = rgbToHexLocal(resolveBackground(el));
      if (!fg || !bg || fg === bg) continue;
      const pairKey = `${fg}|${bg}|${cs.fontSize}`;
      if (pairSeen.has(pairKey)) continue;
      pairSeen.add(pairKey);
      colorPairs.push({ fg, bg, fontSize: cs.fontSize, fontWeight: cs.fontWeight, sample: text.slice(0, 40) });
      if (colorPairs.length >= 80) break;
    }

    // ── Interactive elements for touch target checking ───────────────────
    const interactiveElements = [];
    const interactiveTags = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'LABEL']);
    for (const el of elements) {
      if (!interactiveTags.has(el.tagName)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      interactiveElements.push({
        tagName: el.tagName,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        label: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 30) || '',
      });
      if (interactiveElements.length >= 50) break;
    }

    return {
      colors:             Array.from(colorMap.values()),
      typography:         Array.from(typoMap.values()),
      spacing:            spacingItems,
      borderRadius:       radiusItems,
      shadows:            shadowItems,
      breakpoints:        extractBreakpoints(),
      colorPairs,
      interactiveElements,
    };
  }

  return run();

})();
