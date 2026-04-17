/**
 * Service Worker — handles downloads and Claude API enrichment.
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'DOWNLOAD_FILE') {
    handleDownload(message.payload).then(sendResponse);
    return true;
  }
  if (message.type === 'CLAUDE_ENRICH') {
    handleClaudeEnrich(message.payload, sendResponse);
    return true;
  }
  if (message.type === 'SKILL_CREATE') {
    handleSkillCreate(message.payload, sendResponse);
    return true;
  }
});

// ─── Download ─────────────────────────────────────────────────────────────────

async function handleDownload({ content, filename, mimeType }) {
  try {
    const dataUrl    = `data:${mimeType};charset=utf-8,${encodeURIComponent(content)}`;
    const downloadId = await new Promise((resolve, reject) => {
      chrome.downloads.download({ url: dataUrl, filename, saveAs: true }, id => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(id);
      });
    });
    return { success: true, downloadId };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ─── Claude Enrichment ────────────────────────────────────────────────────────

async function handleClaudeEnrich({ tokens, apiKey }, sendResponse) {
  try {
    const result = await callClaudeAPI(tokens, apiKey);
    sendResponse({ success: true, result });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

// ─── Skill Creator ────────────────────────────────────────────────────────────

async function handleSkillCreate({ tokens, sourceUrl, apiKey }, sendResponse) {
  try {
    const colorSummary = (tokens.colors || []).slice(0, 24).map(c => ({
      hex: c.hex, role: c.role, name: c.semanticName || c.role,
      contexts: c.contexts, cssVars: (c.cssVarNames || []).slice(0, 2),
    }));
    const typeSummary = (tokens.typography || []).map(t => ({
      role: t.role, name: t.semanticName || t.role,
      fontFamily: t.styles?.fontFamily || t.fontFamily,
      fontSize: t.styles?.fontSize || t.fontSize,
      fontWeight: t.styles?.fontWeight || t.fontWeight,
      lineHeight: t.styles?.lineHeight || t.lineHeight,
      sample: (t.styles?.textSample || t.textSample || '').slice(0, 40),
    }));
    let hostname = sourceUrl;
    try { hostname = new URL(sourceUrl).hostname; } catch(e) {}
    const tokenData = {
      source: sourceUrl,
      colors: colorSummary,
      typography: typeSummary,
      spacing: tokens.spacing || [],
      borderRadius: tokens.borderRadius || [],
      shadows: (tokens.shadows || []).slice(0, 6),
      breakpoints: tokens.breakpoints || [],
    };
    const prompt = `You are a design systems expert. I have extracted the complete design tokens from ${sourceUrl}.

Your task is to write a Design Skill document in Markdown. This document will be imported into a Claude project as a knowledge file. When Claude reads this skill, it must be able to build a new website that matches the same visual quality, design language, and patterns as the source.

The document MUST include these sections:

# Design Skill: ${hostname}

## 1. Design Language Overview
Describe the overall personality, brand feel, and visual principles.

## 2. Color System
Document the full palette with semantic roles, usage rules, combinations to use/avoid.

## 3. Typography System
Font choices, size scale, weight usage, line height rules.

## 4. Spacing System
Grid logic, which values for component padding vs section gaps vs inline spacing.

## 5. Visual Effects
Border radius philosophy, shadow usage, when to apply.

## 6. Responsive Breakpoints
List breakpoints and layout changes at each.

## 7. Implementation Rules for Claude
Write 12-15 specific, actionable rules as a checklist. Be prescriptive — use actual values.

Be specific. Use actual token values. Write this as a practical style guide Claude can follow.

Extracted design tokens:
\`\`\`json
${JSON.stringify(tokenData, null, 2)}
\`\`\``;

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-5',
        max_tokens: 4096,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `API error ${response.status}`);
    }
    const data = await response.json();
    const skillMarkdown = data.content?.[0]?.text || '';
    sendResponse({ success: true, skillMarkdown });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function callClaudeAPI(tokens, apiKey) {
  // Summarize colors + typography for Claude
  const colorSummary = tokens.colors.slice(0, 30).map(c => ({
    id:   c.id,
    hex:  c.hex,
    hsl:  `hsl(${c.h},${c.s}%,${c.l}%)`,
    role: c.role,
    cssVarNames: c.cssVarNames.slice(0, 2),
    contexts:    c.contexts,
    count:       c.count,
  }));

  const typoSummary = tokens.typography.slice(0, 20).map(t => ({
    id:         t.id,
    fontFamily: t.fontFamily.split(',')[0].trim().replace(/['"]/g, ''),
    fontSize:   t.fontSize,
    fontWeight: t.fontWeight,
    lineHeight: t.lineHeight,
    textSample: t.textSample?.slice(0, 40),
    count:      t.count,
  }));

  const prompt = `You are a design systems expert. Below are colors and typography styles extracted from a website.

For each COLOR provide:
- semanticName: short kebab-case name (e.g. "brand-blue", "danger-red", "surface-gray")
- description: one sentence about its purpose

For each TYPOGRAPHY STYLE provide:
- role: one of display, h1, h2, h3, h4, h5, h6, body, caption, label, code, overline
- semanticName: short kebab-case name (e.g. "page-title", "body-text", "caption-small")

Return ONLY valid JSON, no markdown:
{
  "colors": [{ "id": "<id>", "semanticName": "<name>", "description": "<desc>" }],
  "typography": [{ "id": "<id>", "role": "<role>", "semanticName": "<name>" }]
}

COLORS:
${JSON.stringify(colorSummary, null, 2)}

TYPOGRAPHY:
${JSON.stringify(typoSummary, null, 2)}`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method:  'POST',
    headers: {
      'Content-Type':      'application/json',
      'x-api-key':         apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model:      'claude-haiku-4-5-20251001',
      max_tokens: 2048,
      messages:   [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || `API error ${response.status}`);
  }

  const data      = await response.json();
  const rawText   = data.content?.[0]?.text || '';
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Could not parse Claude response');

  const enriched = JSON.parse(jsonMatch[0]);

  // Apply color enrichments
  const updatedColors = tokens.colors.map(c => {
    const match = enriched.colors?.find(e => e.id === c.id);
    return match
      ? { ...c, semanticName: match.semanticName, description: match.description }
      : c;
  });

  // Apply typography enrichments
  const updatedTypography = tokens.typography.map(t => {
    const match = enriched.typography?.find(e => e.id === t.id);
    return match
      ? { ...t, role: match.role || t.role, semanticName: match.semanticName }
      : t;
  });

  return { ...tokens, colors: updatedColors, typography: updatedTypography };
}
