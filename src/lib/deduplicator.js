/**
 * Deduplicator — merges a new page scan into the session tokens.
 */

import { getSession, saveSession, getSettings } from './storage.js';

// ─── Color role assignment (HSL heuristics) ───────────────────────────────────

function assignColorRole(h, s, l) {
  if (s < 8) {
    if (l > 92) return 'background';
    if (l < 15) return 'text';
    return 'neutral';
  }
  if (l > 88) return 'surface';
  if (l < 12) return 'text';
  if (h >= 340 || h < 15)  return 'error';      // red
  if (h >= 15  && h < 50)  return 'warning';    // orange / yellow
  if (h >= 50  && h < 155) return 'success';    // green
  if (h >= 155 && h < 200) return 'info';       // cyan
  if (h >= 200 && h < 265) return 'primary';    // blue
  if (h >= 265 && h < 330) return 'secondary';  // purple / violet
  return 'accent';                               // pink / magenta
}

// ─── Typography role assignment (font-size heuristics) ────────────────────────

function assignTypographyRole(fontSizePx, fontWeight, tagName) {
  const tag = (tagName || '').toUpperCase();
  const w   = parseInt(fontWeight, 10) || 400;

  if (tag === 'H1' || fontSizePx >= 36) return 'h1';
  if (tag === 'H2' || fontSizePx >= 28) return 'h2';
  if (tag === 'H3' || fontSizePx >= 22) return 'h3';
  if (tag === 'H4' || fontSizePx >= 18) return 'h4';
  if (tag === 'H5' || fontSizePx >= 16) return (w >= 600 ? 'h5' : 'body');
  if (tag === 'CODE' || tag === 'PRE')  return 'code';
  if (fontSizePx >= 14) return 'body';
  return 'caption';
}

// ─── Spacing label generation (Tailwind-compatible where possible) ─────────────

export function buildSpacingScale(spacingItems) {
  const sorted = [...spacingItems].sort((a, b) => a.value - b.value);

  // Detect 4px grid
  const is4Grid = sorted.every(s => s.value % 4 === 0);

  return sorted.map((item, i) => ({
    ...item,
    label: is4Grid ? String(item.value / 4) : String(i + 1),
    cssValue: `${item.value}px`,
  }));
}

// ─── Border radius semantic labels ────────────────────────────────────────────

export function getRadiusLabel(valuePx) {
  if (valuePx >= 9000) return 'full';
  if (valuePx <= 0)    return 'none';
  if (valuePx <= 2)    return 'xs';
  if (valuePx <= 4)    return 'sm';
  if (valuePx <= 8)    return 'md';
  if (valuePx <= 14)   return 'lg';
  if (valuePx <= 22)   return 'xl';
  if (valuePx <= 32)   return '2xl';
  return '3xl';
}

// ─── Shadow semantic labels ────────────────────────────────────────────────────

export function getShadowLabel(index) {
  return ['sm', 'md', 'lg', 'xl', '2xl'][index] ?? `shadow-${index + 1}`;
}

// ─── Merge page scan into session ────────────────────────────────────────────

export async function mergePageScan(rawScanResult, sourceUrl, sourceTitle) {
  const session  = await getSession();
  const settings = await getSettings();
  const minSpacing = Math.max(1, parseInt(settings.minSpacingOccurrences, 10) || 3);

  // Support both old shape (rawTokens) and new shape (rawScanResult with colorPairs etc.)
  const rawTokens = rawScanResult;

  // Skip re-scanning the same URL — return session unchanged with a flag
  if (session.scannedPages.some(p => p.url === sourceUrl)) {
    return { ...session, __alreadyScanned: true };
  }

  const t = session.tokens;

  // ── Colors ──────────────────────────────────────────────────────────────────
  for (const raw of (rawTokens.colors || [])) {
    const existing = t.colors.find(c => c.hex === raw.hex);
    if (existing) {
      existing.count += raw.count;
      raw.contexts.forEach(ctx => { if (!existing.contexts.includes(ctx)) existing.contexts.push(ctx); });
      raw.cssVarNames.forEach(v  => { if (!existing.cssVarNames.includes(v)) existing.cssVarNames.push(v); });
      if (!existing.sourcePages.includes(sourceUrl)) existing.sourcePages.push(sourceUrl);
    } else {
      t.colors.push({
        id:          raw.id,
        hex:         raw.hex,
        r: raw.r, g: raw.g, b: raw.b,
        h: raw.h, s: raw.s, l: raw.l,
        count:       raw.count,
        contexts:    [...raw.contexts],
        cssVarNames: [...raw.cssVarNames],
        role:        assignColorRole(raw.h, raw.s, raw.l),
        sourcePages: [sourceUrl],
        semanticName:  null,
        description:   null,
      });
    }
  }

  // Sort colors by role then by occurrence count
  const ROLE_ORDER = ['primary','secondary','accent','info','success','warning','error','text','text-muted','border','surface','background','neutral','unknown'];
  t.colors.sort((a, b) => {
    const ai = ROLE_ORDER.indexOf(a.role); const bi = ROLE_ORDER.indexOf(b.role);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || b.count - a.count;
  });

  // ── Typography ───────────────────────────────────────────────────────────────
  for (const raw of (rawTokens.typography || [])) {
    const existing = t.typography.find(tok => tok.id === raw.id);
    if (existing) {
      existing.count += raw.occurrenceCount;
      if (!existing.sourcePages.includes(sourceUrl)) existing.sourcePages.push(sourceUrl);
    } else {
      const sizePx = parseFloat(raw.fontSize) || 16;
      t.typography.push({
        id:          raw.id,
        role:        assignTypographyRole(sizePx, raw.fontWeight, raw.tagName),
        fontFamily:  raw.fontFamily,
        fontSize:    raw.fontSize,
        fontWeight:  raw.fontWeight,
        lineHeight:  raw.lineHeight,
        letterSpacing: raw.letterSpacing,
        textTransform: raw.textTransform,
        textSample:  raw.textSample,
        count:       raw.occurrenceCount,
        sourcePages: [sourceUrl],
        semanticName:  null,
        description:   null,
      });
    }
  }

  // Sort typography by font size descending
  t.typography.sort((a, b) => (parseFloat(b.fontSize) || 0) - (parseFloat(a.fontSize) || 0));

  // ── Spacing (apply minSpacingOccurrences filter from settings) ──────────────
  for (const raw of (rawTokens.spacing || [])) {
    const existing = t.spacing.find(s => s.value === raw.value);
    if (existing) {
      existing.count += raw.count;
    } else {
      t.spacing.push({ value: raw.value, count: raw.count });
    }
  }
  // Drop spacing values below the user-configured occurrence threshold
  t.spacing = t.spacing.filter(s => s.count >= minSpacing).sort((a, b) => a.value - b.value);

  // ── Border Radius ─────────────────────────────────────────────────────────────
  for (const raw of (rawTokens.borderRadius || [])) {
    const existing = t.borderRadius.find(r => r.value === raw.value);
    if (existing) {
      existing.count += raw.count;
    } else {
      t.borderRadius.push({
        value:    raw.value,
        valuePx:  parseFloat(raw.value) || 0,
        count:    raw.count,
        label:    getRadiusLabel(parseFloat(raw.value) || 0),
      });
    }
  }
  t.borderRadius.sort((a, b) => a.valuePx - b.valuePx);

  // ── Shadows ───────────────────────────────────────────────────────────────────
  for (const raw of (rawTokens.shadows || [])) {
    const existing = t.shadows.find(s => s.value === raw.value);
    if (existing) {
      existing.count += raw.count;
    } else {
      t.shadows.push({ value: raw.value, count: raw.count });
    }
  }
  // Sort by visual complexity (rough proxy: string length)
  t.shadows.sort((a, b) => a.value.length - b.value.length);
  // Assign labels after sort
  t.shadows.forEach((s, i) => { s.label = getShadowLabel(i); });

  // ── Breakpoints ───────────────────────────────────────────────────────────────
  for (const raw of (rawTokens.breakpoints || [])) {
    if (!t.breakpoints.find(bp => bp.value === raw.value)) {
      t.breakpoints.push({ value: raw.value, valuePx: parseFloat(raw.value) || 0, type: raw.type });
    }
  }
  t.breakpoints.sort((a, b) => a.valuePx - b.valuePx);

  // ── Color Pairs & Interactive Elements (for accessibility audit) ─────────────
  session.colorPairs = [...(session.colorPairs || []), ...(rawScanResult.colorPairs || [])];
  session.interactiveElements = [...(session.interactiveElements || []), ...(rawScanResult.interactiveElements || [])];

  // ── Finalize ─────────────────────────────────────────────────────────────────
  const tokenCount =
    t.colors.length + t.typography.length + t.spacing.length +
    t.borderRadius.length + t.shadows.length + t.breakpoints.length;

  session.scannedPages.push({
    url:        sourceUrl,
    title:      sourceTitle,
    scannedAt:  Date.now(),
    tokenCount,
  });

  await saveSession(session);
  return session;
}
