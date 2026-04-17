/**
 * Accessibility — WCAG 2.1 contrast checking and audit runner
 */

/**
 * Convert a hex color to relative luminance (WCAG formula).
 */
export function getRelativeLuminance(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const toLinear = c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Contrast ratio between two hex colors.
 */
export function getContrastRatio(hex1, hex2) {
  const l1 = getRelativeLuminance(hex1);
  const l2 = getRelativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return parseFloat(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Determine WCAG level for a contrast ratio.
 * Returns { aa: bool, aaa: bool, isLargeText: bool }
 */
export function getWcagLevel(ratio, fontSize, fontWeight) {
  const fsPx = parseFloat(fontSize) || 16;
  const fw = parseInt(fontWeight) || 400;
  const isLargeText = fsPx >= 18 || (fsPx >= 14 && fw >= 700);
  const aaThreshold = isLargeText ? 3.0 : 4.5;
  const aaaThreshold = isLargeText ? 4.5 : 7.0;
  return {
    isLargeText,
    aa: ratio >= aaThreshold,
    aaa: ratio >= aaaThreshold,
    aaThreshold,
    aaaThreshold,
  };
}

/**
 * Check interactive elements for touch target size (WCAG 2.5.5: min 44x44px).
 */
export function checkTouchTargets(elements) {
  return elements
    .filter(el => el.width < 44 || el.height < 44)
    .map(el => ({
      type: 'touch-target',
      tagName: el.tagName,
      label: el.label,
      width: el.width,
      height: el.height,
      message: `${el.tagName}${el.label ? ' "' + el.label + '"' : ''} is ${el.width}×${el.height}px (minimum 44×44px recommended)`,
    }));
}

/**
 * Run the full accessibility audit on a session.
 * Returns { contrastIssues, contrastPasses, touchTargetIssues, score }
 */
export function runAccessibilityAudit(session) {
  const contrastIssues = [];
  const contrastPasses = [];

  const colorPairs = session.colorPairs || [];

  for (const pair of colorPairs) {
    const ratio = getContrastRatio(pair.fg, pair.bg);
    const wcag = getWcagLevel(ratio, pair.fontSize, pair.fontWeight);
    const entry = { ...pair, ratio, wcag };
    if (!wcag.aa) {
      contrastIssues.push(entry);
    } else {
      contrastPasses.push(entry);
    }
  }

  const touchTargetIssues = checkTouchTargets(session.interactiveElements || []);

  const totalChecks = contrastIssues.length + contrastPasses.length;
  const passCount = contrastPasses.length;
  const score = totalChecks > 0 ? Math.round((passCount / totalChecks) * 100) : 100;

  return { contrastIssues, contrastPasses, touchTargetIssues, score };
}
