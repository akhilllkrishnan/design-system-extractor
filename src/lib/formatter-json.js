/**
 * Formatter — Design Token JSON (compatible with Figma Token Importer)
 * Follows the W3C Design Tokens Community Group format (simplified).
 */

import { buildSpacingScale, getRadiusLabel } from './deduplicator.js';

export function formatAsJSON(tokens, settings, sourcePages = []) {
  const meta = {
    source:     sourcePages[0] ? new URL(sourcePages[0]).hostname : 'unknown',
    sourcePages,
    extractedAt: new Date().toISOString(),
    generator:  'Design System Extractor v1.0.0',
  };

  const output = { meta };

  // ── Colors ───────────────────────────────────────────────────────────────────
  if (tokens.colors.length) {
    const colors = {};
    const seen   = new Set();
    for (const c of tokens.colors) {
      const key = (c.semanticName || c.role).replace(/\s+/g, '-').toLowerCase();
      const uniqueKey = seen.has(key) ? `${key}-${c.hex.slice(1, 4)}` : key;
      seen.add(uniqueKey);
      colors[uniqueKey] = {
        value:       c.hex,
        type:        'color',
        role:        c.role,
        ...(c.semanticName   ? { semanticName:  c.semanticName  } : {}),
        ...(c.description    ? { description:   c.description   } : {}),
        cssVarNames: c.cssVarNames,
      };
    }
    output.colors = colors;
  }

  // ── Typography ────────────────────────────────────────────────────────────────
  if (tokens.typography.length) {
    const typography = {};
    const seen = new Set();
    for (const t of tokens.typography) {
      const slug = (t.semanticName || t.role).replace(/\s+/g, '-').toLowerCase();
      const key  = seen.has(slug) ? `${slug}-${t.fontSize.replace('px', '')}` : slug;
      seen.add(key);
      typography[key] = {
        fontFamily:    { value: t.fontFamily,    type: 'fontFamilies' },
        fontSize:      { value: t.fontSize,      type: 'fontSizes'    },
        fontWeight:    { value: t.fontWeight,     type: 'fontWeights'  },
        lineHeight:    { value: t.lineHeight,     type: 'lineHeights'  },
        letterSpacing: { value: t.letterSpacing,  type: 'letterSpacing'},
        role:          t.role,
        ...(t.semanticName ? { semanticName: t.semanticName } : {}),
      };
    }
    output.typography = typography;
  }

  // ── Spacing ───────────────────────────────────────────────────────────────────
  if (tokens.spacing.length) {
    const scale   = buildSpacingScale(tokens.spacing);
    const spacing = {};
    for (const s of scale) {
      spacing[s.label] = { value: s.cssValue, type: 'spacing' };
    }
    output.spacing = spacing;
  }

  // ── Border Radius ─────────────────────────────────────────────────────────────
  if (tokens.borderRadius.length) {
    const borderRadius = {};
    const seen = new Set();
    for (const r of tokens.borderRadius) {
      const label = getRadiusLabel(r.valuePx);
      if (!seen.has(label)) {
        seen.add(label);
        borderRadius[label] = { value: r.value, type: 'borderRadius' };
      }
    }
    output.borderRadius = borderRadius;
  }

  // ── Shadows ───────────────────────────────────────────────────────────────────
  if (tokens.shadows.length) {
    const shadows = {};
    for (const s of tokens.shadows) {
      shadows[s.label] = { value: s.value, type: 'boxShadow' };
    }
    output.shadows = shadows;
  }

  // ── Breakpoints ───────────────────────────────────────────────────────────────
  if (tokens.breakpoints.length && settings.includeBreakpoints !== false) {
    const LABELS = { 640: 'sm', 768: 'md', 1024: 'lg', 1280: 'xl', 1536: '2xl' };
    const breakpoints = {};
    for (const bp of tokens.breakpoints) {
      const label = LABELS[bp.valuePx] || `bp-${bp.valuePx}`;
      breakpoints[label] = { value: bp.value, type: 'breakpoint', mediaType: bp.type };
    }
    output.breakpoints = breakpoints;
  }

  return JSON.stringify(output, null, 2);
}
