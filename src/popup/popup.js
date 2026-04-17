/**
 * Popup Controller — Design System Extractor
 */

import {
  getSession, getSettings, clearSession, saveSession, saveSettings,
  getSkill, saveSkill, clearSkill,
  getUiState, saveUiState,
} from '../lib/storage.js';
import { mergePageScan, buildSpacingScale } from '../lib/deduplicator.js';
import { formatAsCSS }      from '../lib/formatter-css.js';
import { formatAsTailwind } from '../lib/formatter-tailwind.js';
import { formatAsJSON }     from '../lib/formatter-json.js';

// ─── State ────────────────────────────────────────────────────────────────────

const STATE = {
  IDLE:        'idle',
  SCANNING:    'scanning',
  HAS_RESULTS: 'has_results',
  ENRICHING:   'enriching',
  DOWNLOADING: 'downloading',
};

let currentState   = STATE.IDLE;
let currentTab     = null;
let currentSession = null;
let settings       = null;
let activeTab      = 'colors';
let currentMode    = 'tokens';
let skillMarkdown  = null;

// ─── DOM refs ─────────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

const els = {
  badgeDot:       $('badge-dot'),
  badgeUrl:       $('badge-url'),
  badgeStatus:    $('badge-status'),
  btnScan:        $('btn-scan'),
  btnScanText:    $('btn-scan-text'),
  btnSettings:    $('btn-settings'),
  btnClear:       $('btn-clear'),
  btnDownload:    $('btn-download'),
  errorBanner:    $('error-banner'),
  errorText:      $('error-text'),
  resultsSection: $('results-section'),
  emptyState:     $('empty-state'),
  exportSection:  $('export-section'),
  metaPages:      $('meta-pages'),
  metaTokens:     $('meta-tokens'),
  // Format radios
  fmtJson:     $('fmt-json'),
  fmtCss:      $('fmt-css'),
  fmtTailwind: $('fmt-tailwind'),
  // Tab counts
  tabCountColors:  $('tab-count-colors'),
  tabCountType:    $('tab-count-type'),
  tabCountSpacing: $('tab-count-spacing'),
  tabCountEffects: $('tab-count-effects'),
  // Panels
  panelColors:  $('panel-colors'),
  panelType:    $('panel-type'),
  panelSpacing: $('panel-spacing'),
  panelEffects: $('panel-effects'),
  // Lists
  colorGrid:    $('color-grid'),
  typeList:     $('type-list'),
  spacingList:  $('spacing-list'),
  effectsPanel: $('effects-panel'),
  // Mode nav
  btnEnrich:           $('btn-enrich'),
  modeTokens:          $('mode-tokens'),
  modeAccessibility:   $('mode-accessibility'),
  modeSkill:           $('mode-skill'),
  panelTokens:         $('panel-tokens'),
  panelAccessibility:  $('panel-accessibility'),
  panelSkill:          $('panel-skill'),
  a11yScore:           $('a11y-score'),
  a11yIssues:          $('a11y-issues'),
  skillEmpty:          $('skill-empty'),
  skillLocked:         $('skill-locked'),
  skillReady:          $('skill-ready'),
  skillPreview:        $('skill-preview'),
  skillPreviewContent: $('skill-preview-content'),
  btnCreateSkill:      $('btn-create-skill'),
  btnCreateSkillText:  $('btn-create-skill-text'),
  btnDownloadSkill:    $('btn-download-skill'),
  btnRegenerateSkill:  $('btn-regenerate-skill'),
  skeletonState:       $('skeleton-state'),
  infoBanner:          $('info-banner'),
  infoText:            $('info-text'),
  skillApiKeyInput:    $('skill-api-key-input'),
  btnSaveKey:          $('btn-save-key'),
  skillKeyStatus:      $('skill-key-status'),
  linkOpenSettings:    $('link-open-settings'),
};

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  [currentTab]   = await chrome.tabs.query({ active: true, currentWindow: true });
  settings       = await getSettings();
  currentSession = await getSession();

  // Restore persisted skill + UI state
  skillMarkdown     = await getSkill();
  const uiState     = await getUiState();
  currentMode       = uiState.mode || 'tokens';

  renderPageBadge();
  renderSession();
  bindEvents();

  if (settings.claudeApiKey) {
    if (els.btnEnrich) els.btnEnrich.hidden = false;
  }

  // Restore saved format preference
  const fmt = settings.defaultFormat || 'json';
  if (fmt === 'css')      els.fmtCss.checked      = true;
  else if (fmt === 'tailwind') els.fmtTailwind.checked = true;
  else                    els.fmtJson.checked     = true;
}

// ─── Page Badge ───────────────────────────────────────────────────────────────

function renderPageBadge() {
  const url = currentTab?.url || '';
  try {
    els.badgeUrl.textContent = new URL(url).hostname;
  } catch {
    els.badgeUrl.textContent = url.slice(0, 40) || 'Unknown page';
  }

  const scanned = currentSession.scannedPages.some(p => p.url === url);
  els.badgeDot.className      = scanned ? 'badge-dot badge-dot--scanned' : 'badge-dot';
  els.badgeStatus.textContent = scanned ? 'Scanned' : '';
  els.btnScanText.textContent = scanned ? 'Scan Again' : 'Scan This Page';
}

// ─── Session Render ───────────────────────────────────────────────────────────

function renderSession() {
  const t     = currentSession.tokens || {};
  const pages = currentSession.scannedPages || [];

  const colorCount  = (t.colors       || []).length;
  const typeCount   = (t.typography   || []).length;
  const spacingCount = (t.spacing     || []).length;
  const effectsCount = (t.borderRadius || []).length + (t.shadows || []).length + (t.breakpoints || []).length;
  const totalCount  = colorCount + typeCount + spacingCount + effectsCount;

  if (totalCount === 0) {
    els.resultsSection.hidden = true;
    els.exportSection.hidden  = true;
    els.emptyState.hidden     = false;
    return;
  }

  els.emptyState.hidden     = true;
  els.resultsSection.hidden = false;

  els.metaPages.textContent  = `${pages.length} page${pages.length !== 1 ? 's' : ''}`;
  els.metaTokens.textContent = `${totalCount} token${totalCount !== 1 ? 's' : ''}`;

  // Tab counts
  els.tabCountColors.textContent  = colorCount  || '';
  els.tabCountType.textContent    = typeCount   || '';
  els.tabCountSpacing.textContent = spacingCount || '';
  els.tabCountEffects.textContent = effectsCount || '';

  // Render panels
  renderColors(t.colors || []);
  renderTypography(t.typography || []);
  renderSpacing(t.spacing || []);
  renderEffects(t.borderRadius || [], t.shadows || [], t.breakpoints || []);

  // Restore/set mode (also manages export section visibility)
  switchMode(currentMode);
}

// ─── Colors Panel ─────────────────────────────────────────────────────────────

function renderColorCard(c) {
  const name = c.semanticName ? `<span class="color-name">${escapeHtml(c.semanticName)}</span>` : '';
  const desc = c.description  ? `<span class="color-meta">${escapeHtml(c.description)}</span>` : '';
  const cssVar = c.cssVarNames?.[0] ? `<span class="color-meta">${escapeHtml(c.cssVarNames[0])}</span>` : '';
  return `
    <div class="color-row" data-hex="${escapeHtml(c.hex)}">
      <div class="color-swatch" style="background:${c.hex}" title="Click to copy ${c.hex}"></div>
      <div class="color-info">
        <div class="color-top">
          <span class="color-hex">${c.hex.toUpperCase()}</span>
          <span class="role-pill role-pill--${c.role}">${c.role}</span>
          ${name}
        </div>
        ${cssVar || desc}
      </div>
    </div>
  `;
}

const COLOR_GROUPS = [
  { name: 'Brand',            roles: ['primary', 'secondary', 'accent'] },
  { name: 'Semantic',         roles: ['success', 'warning', 'error', 'info'] },
  { name: 'Text',             roles: ['text', 'text-muted'] },
  { name: 'Surface',          roles: ['surface', 'background'] },
  { name: 'Border & Neutral', roles: ['border', 'neutral', 'unknown'] },
];

function renderColors(colors) {
  els.colorGrid.innerHTML = '';
  if (!colors.length) {
    els.colorGrid.innerHTML = '<p style="font-size:12px;color:#9ca3af;padding:8px 0;">No colors found.</p>';
    return;
  }

  // Group colors
  const grouped = new Map();
  const allGroupedRoles = COLOR_GROUPS.flatMap(g => g.roles);
  COLOR_GROUPS.forEach(g => {
    const matches = colors.filter(c => g.roles.includes(c.role));
    if (matches.length > 0) grouped.set(g.name, matches);
  });
  const leftovers = colors.filter(c => !allGroupedRoles.includes(c.role));
  if (leftovers.length > 0) grouped.set('Other', leftovers);

  // Render groups
  let html = '';
  for (const [groupName, groupColors] of grouped) {
    html += `<details class="color-group" open>
      <summary class="color-group-summary">
        <span class="color-group-name">${groupName}</span>
        <span class="color-group-count">${groupColors.length}</span>
      </summary>
      <div class="color-grid-inner">${groupColors.map(c => renderColorCard(c)).join('')}</div>
    </details>`;
  }
  els.colorGrid.innerHTML = html;

  // Bind copy click handlers
  els.colorGrid.querySelectorAll('.color-swatch').forEach(swatch => {
    const row = swatch.closest('.color-row');
    const hex = row?.dataset.hex;
    if (!hex) return;
    swatch.addEventListener('click', () => {
      navigator.clipboard.writeText(hex).catch(() => {});
      const hexEl = row.querySelector('.color-hex');
      if (!hexEl) return;
      const orig = hexEl.textContent;
      hexEl.textContent = 'Copied!';
      setTimeout(() => { hexEl.textContent = orig; }, 1200);
    });
  });
}

// ─── Typography Panel ─────────────────────────────────────────────────────────

const ROLE_ORDER = ['h1','h2','h3','h4','h5','h6','display','body','caption','label','overline','code','unknown'];

function renderTypography(typography) {
  els.typeList.innerHTML = '';
  if (!typography.length) {
    els.typeList.innerHTML = '<p style="font-size:12px;color:#9ca3af;padding:12px 14px;">No typography found.</p>';
    return;
  }

  const sorted = [...typography].sort((a, b) => {
    const ai = ROLE_ORDER.indexOf(a.role); const bi = ROLE_ORDER.indexOf(b.role);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  for (const t of sorted) {
    const row = document.createElement('div');
    row.className = 'type-row';

    const family    = t.fontFamily.split(',')[0].trim().replace(/['"]/g, '');
    const sizePx    = parseFloat(t.fontSize) || 16;
    const clampedPx = Math.min(Math.max(sizePx, 11), 20);
    const sample    = t.textSample?.slice(0, 30) || 'The quick brown fox';
    const name      = t.semanticName
      ? `<span class="meta-chip meta-chip--role">${escapeHtml(t.semanticName)}</span>`
      : `<span class="meta-chip meta-chip--role">${t.role}</span>`;

    row.innerHTML = `
      <div class="type-sample" style="font-family:${t.fontFamily};font-size:${clampedPx}px;font-weight:${t.fontWeight};line-height:1.3">
        ${escapeHtml(sample)}
      </div>
      <div class="type-meta">
        ${name}
        <span class="meta-chip">${escapeHtml(family)}</span>
        <span class="meta-chip">${t.fontSize}</span>
        <span class="meta-chip">${fontWeightLabel(t.fontWeight)}</span>
        <span class="meta-chip">lh ${t.lineHeight}</span>
      </div>
    `;
    els.typeList.appendChild(row);
  }
}

function fontWeightLabel(weight) {
  const map = { 100:'Thin', 200:'ExtraLight', 300:'Light', 400:'Regular', 500:'Medium', 600:'SemiBold', 700:'Bold', 800:'ExtraBold', 900:'Black' };
  return map[parseInt(weight, 10)] || `w${weight}`;
}

// ─── Spacing Panel ────────────────────────────────────────────────────────────

function renderSpacing(spacing) {
  els.spacingList.innerHTML = '';
  if (!spacing.length) {
    els.spacingList.innerHTML = '<p style="font-size:12px;color:#9ca3af;">No spacing values found.</p>';
    return;
  }

  const scale  = buildSpacingScale(spacing);
  const maxPx  = Math.max(...scale.map(s => s.value));

  for (const s of scale) {
    const row = document.createElement('div');
    row.className = 'spacing-row';
    const barWidth = Math.max(Math.round((s.value / Math.max(maxPx, 1)) * 180), 4);

    row.innerHTML = `
      <span class="spacing-label">${s.cssValue}</span>
      <div class="spacing-bar-track">
        <div class="spacing-bar" style="width:${barWidth}px"></div>
      </div>
      <span class="spacing-scale-label">${s.label}</span>
    `;
    els.spacingList.appendChild(row);
  }
}

// ─── Effects Panel ────────────────────────────────────────────────────────────

function renderEffects(borderRadius, shadows, breakpoints) {
  els.effectsPanel.innerHTML = '';

  // Border Radius
  if (borderRadius.length) {
    const section = document.createElement('div');
    section.innerHTML = `<div class="effects-section-title">Border Radius</div>`;
    const grid = document.createElement('div');
    grid.className = 'radius-grid';

    for (const r of borderRadius) {
      const chip = document.createElement('div');
      chip.className = 'radius-chip';
      chip.innerHTML = `
        <div class="radius-box" style="border-radius:${r.value}" title="${r.value}"></div>
        <span class="radius-chip-label">${r.label}<br>${r.value}</span>
      `;
      grid.appendChild(chip);
    }
    section.appendChild(grid);
    els.effectsPanel.appendChild(section);
  }

  // Shadows
  if (shadows.length) {
    const section = document.createElement('div');
    section.innerHTML = `<div class="effects-section-title">Box Shadows</div>`;
    const list = document.createElement('div');
    list.className = 'shadow-list';

    for (const s of shadows) {
      const row = document.createElement('div');
      row.className = 'shadow-row';
      // Truncate value for display
      const truncated = s.value.length > 50 ? s.value.slice(0, 50) + '…' : s.value;
      row.innerHTML = `
        <div class="shadow-box" style="box-shadow:${s.value}"></div>
        <span class="shadow-label">${s.label}</span>
        <span class="shadow-value" title="${escapeHtml(s.value)}">${escapeHtml(truncated)}</span>
      `;
      list.appendChild(row);
    }
    section.appendChild(list);
    els.effectsPanel.appendChild(section);
  }

  // Breakpoints
  if (breakpoints.length) {
    const section = document.createElement('div');
    section.innerHTML = `<div class="effects-section-title">Breakpoints</div>`;
    const grid = document.createElement('div');
    grid.className = 'bp-grid';

    // Common Tailwind labels
    const LABELS = { 640: 'sm', 768: 'md', 1024: 'lg', 1280: 'xl', 1536: '2xl' };
    for (const bp of breakpoints) {
      const label = LABELS[bp.valuePx] || bp.value;
      const chip  = document.createElement('span');
      chip.className = 'bp-chip';
      chip.innerHTML = `${label} <span class="bp-chip-type">${bp.value}</span>`;
      grid.appendChild(chip);
    }
    section.appendChild(grid);
    els.effectsPanel.appendChild(section);
  }

  if (!borderRadius.length && !shadows.length && !breakpoints.length) {
    els.effectsPanel.innerHTML = '<p style="font-size:12px;color:#9ca3af;">No effects found.</p>';
  }
}

// ─── Tab Switching ────────────────────────────────────────────────────────────

function switchTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('tab-btn--active', btn.dataset.tab === tabName);
  });
  els.panelColors.hidden  = tabName !== 'colors';
  els.panelType.hidden    = tabName !== 'type';
  els.panelSpacing.hidden = tabName !== 'spacing';
  els.panelEffects.hidden = tabName !== 'effects';
}

// ─── Mode Switching ───────────────────────────────────────────────────────────

function switchMode(mode) {
  currentMode = mode;
  saveUiState({ mode }).catch(() => {});
  ['tokens', 'accessibility', 'skill'].forEach(m => {
    const btn   = document.getElementById(`mode-${m}`);
    const panel = document.getElementById(`panel-${m}`);
    if (btn)   btn.classList.toggle('mode-btn--active', m === mode);
    if (panel) panel.hidden = m !== mode;
  });
  els.exportSection.hidden = mode !== 'tokens' || !currentSession || (currentSession.tokens?.colors?.length === 0 && currentSession.tokens?.typography?.length === 0);
  if (mode === 'accessibility') renderAccessibility();
  if (mode === 'skill')         renderSkillPanel();
}

// ─── Accessibility Renderer ───────────────────────────────────────────────────

function renderAccessibility() {
  if (!currentSession || !currentSession.colorPairs || currentSession.colorPairs.length === 0) {
    els.a11yScore.hidden = true;
    els.a11yIssues.innerHTML = '<p class="a11y-empty">No accessibility data yet. Scan a page first.</p>';
    return;
  }
  import('../lib/accessibility.js').then(({ runAccessibilityAudit }) => {
    const { contrastIssues, contrastPasses, touchTargetIssues, score } = runAccessibilityAudit(currentSession);
    els.a11yScore.hidden = false;
    const totalIssues = contrastIssues.length + touchTargetIssues.length;
    const scoreClass = score >= 90 ? 'good' : score >= 70 ? 'warn' : 'fail';
    els.a11yScore.innerHTML = `
      <div class="a11y-score-inner">
        <div class="a11y-score-num ${scoreClass}">${score}</div>
        <div class="a11y-score-label">WCAG AA Score</div>
      </div>
      <div class="a11y-score-issues">${totalIssues > 0 ? `${totalIssues} issue${totalIssues !== 1 ? 's' : ''}` : '✓ All passing'}</div>
    `;
    let html = '';
    if (contrastIssues.length > 0) {
      html += `<div class="a11y-section-title">CONTRAST ISSUES (${contrastIssues.length})</div>`;
      contrastIssues.slice(0, 20).forEach(issue => {
        html += `<div class="a11y-issue-row">
          <div class="a11y-swatches">
            <span class="a11y-swatch" style="background:${issue.fg}"></span>
            <span class="a11y-swatch" style="background:${issue.bg}"></span>
          </div>
          <div class="a11y-issue-info">
            <div class="a11y-issue-pair"><code>${issue.fg}</code> on <code>${issue.bg}</code> — <strong>${issue.ratio}:1</strong></div>
            <div class="a11y-issue-msg">Fails AA ${issue.wcag.isLargeText ? 'large text' : 'normal text'} (needs ${issue.wcag.aaThreshold}:1)</div>
            ${issue.sample ? `<div class="a11y-sample">"${escapeHtml(issue.sample)}"</div>` : ''}
          </div>
        </div>`;
      });
    }
    if (touchTargetIssues.length > 0) {
      html += `<div class="a11y-section-title">TOUCH TARGET ISSUES (${touchTargetIssues.length})</div>`;
      touchTargetIssues.slice(0, 10).forEach(issue => {
        html += `<div class="a11y-issue-row"><div class="a11y-issue-info"><div class="a11y-issue-msg">${escapeHtml(issue.message)}</div></div></div>`;
      });
    }
    if (contrastPasses.length > 0) {
      html += `<details class="a11y-passing">
        <summary class="a11y-passing-summary">PASSING (${contrastPasses.length})</summary>
        ${contrastPasses.slice(0, 20).map(p => `
          <div class="a11y-pass-row">
            <span class="a11y-swatch" style="background:${p.fg}"></span>
            <span class="a11y-swatch" style="background:${p.bg}"></span>
            <code>${p.fg}</code> on <code>${p.bg}</code> — ${p.ratio}:1
          </div>`).join('')}
      </details>`;
    }
    els.a11yIssues.innerHTML = html || '<p class="a11y-empty">No contrast issues found.</p>';
  });
}

// ─── Skill Panel Renderer ─────────────────────────────────────────────────────

function renderSkillPanel() {
  const hasTokens = currentSession && (currentSession.tokens?.colors?.length > 0 || currentSession.tokens?.typography?.length > 0);
  const hasKey    = !!(settings && settings.claudeApiKey);
  els.skillEmpty.hidden   = !!hasTokens;
  els.skillLocked.hidden  = !hasTokens || !!hasKey;
  els.skillReady.hidden   = !hasTokens || !hasKey || skillMarkdown !== null;
  els.skillPreview.hidden = skillMarkdown === null;
  if (skillMarkdown) {
    els.skillPreviewContent.textContent = skillMarkdown.slice(0, 600) + (skillMarkdown.length > 600 ? '\n\n...' : '');
  }
}

// ─── Skill Create / Download ──────────────────────────────────────────────────

async function handleCreateSkill() {
  if (!settings.claudeApiKey) return;
  els.btnCreateSkillText.textContent = '✦ Creating...';
  els.btnCreateSkill.disabled = true;
  chrome.runtime.sendMessage({
    type: 'SKILL_CREATE',
    payload: { tokens: currentSession.tokens, sourceUrl: currentTab.url, apiKey: settings.claudeApiKey },
  }, async (response) => {
    els.btnCreateSkillText.textContent = '✦ Create Design Skill';
    els.btnCreateSkill.disabled = false;
    if (response?.success) {
      skillMarkdown = response.skillMarkdown;
      await saveSkill(skillMarkdown);
      renderSkillPanel();
    } else {
      showError(`Skill creation failed: ${response?.error || 'Unknown error'}`);
    }
  });
}

async function handleRegenerateSkill() {
  if (!settings.claudeApiKey) return;
  skillMarkdown = null;
  await clearSkill();
  renderSkillPanel();
  handleCreateSkill();
}

async function handleSaveKey() {
  const input = els.skillApiKeyInput;
  const statusEl = els.skillKeyStatus;
  const key = (input.value || '').trim();
  if (!key) {
    statusEl.textContent = 'Enter your API key first.';
    statusEl.className = 'skill-key-status';
    return;
  }
  els.btnSaveKey.disabled = true;
  els.btnSaveKey.textContent = 'Saving…';
  statusEl.textContent = '';

  settings = { ...settings, claudeApiKey: key };
  await saveSettings(settings);

  els.btnSaveKey.disabled = false;
  els.btnSaveKey.textContent = 'Save';
  statusEl.textContent = '✓ API key saved';
  statusEl.className = 'skill-key-status ok';
  input.value = '';

  // Reveal header enrich button and refresh skill panel state
  if (els.btnEnrich) els.btnEnrich.hidden = false;
  setTimeout(() => { renderSkillPanel(); }, 400);
}

function handleDownloadSkill() {
  if (!skillMarkdown) return;
  let hostname = 'site';
  try { hostname = new URL(currentTab.url).hostname.replace(/\./g, '-'); } catch(e) {}
  const date = new Date().toISOString().slice(0, 10);
  chrome.runtime.sendMessage({
    type: 'DOWNLOAD_FILE',
    payload: { content: skillMarkdown, filename: `design-skill-${hostname}-${date}.md`, mimeType: 'text/markdown' },
  });
}

// ─── Scan ─────────────────────────────────────────────────────────────────────

async function handleScan() {
  if (currentState === STATE.SCANNING) return;
  setState(STATE.SCANNING);
  hideError();
  hideInfo();

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: currentTab.id },
      world:  'MAIN',
      files:  ['src/content/extractor.js'],
    });

    const rawScanResult = results?.[0]?.result;

    const totalRaw = (rawScanResult?.colors?.length || 0) +
                     (rawScanResult?.typography?.length || 0) +
                     (rawScanResult?.spacing?.length || 0);

    if (!rawScanResult || totalRaw === 0) {
      showError('No design tokens found on this page.');
      setState(STATE.IDLE);
      return;
    }

    const merged = await mergePageScan(rawScanResult, currentTab.url, currentTab.title);

    if (merged.__alreadyScanned) {
      showInfo('This page was already scanned — results below. Clear the session to start over.');
    }
    currentSession = merged;

    setState(STATE.HAS_RESULTS);
    renderPageBadge();
    renderSession();

  } catch (err) {
    showError(`Scan failed: ${err.message}`);
    setState(STATE.IDLE);
  }
}

// ─── Download ─────────────────────────────────────────────────────────────────

async function handleDownload() {
  if (currentState === STATE.DOWNLOADING) return;
  setState(STATE.DOWNLOADING);

  const s         = await getSettings();
  const tokens    = currentSession.tokens;
  const pages     = currentSession.scannedPages.map(p => p.url);
  const format    = els.fmtCss.checked ? 'css' : els.fmtTailwind.checked ? 'tailwind' : 'json';

  let content, mimeType, ext;
  if (format === 'css') {
    content  = formatAsCSS(tokens, s, pages);
    mimeType = 'text/css';
    ext      = 'css';
  } else if (format === 'tailwind') {
    content  = formatAsTailwind(tokens, s, pages);
    mimeType = 'text/javascript';
    ext      = 'js';
  } else {
    content  = formatAsJSON(tokens, s, pages);
    mimeType = 'application/json';
    ext      = 'json';
  }

  const hostname = (() => {
    try { return new URL(currentTab.url).hostname.replace(/\./g, '-'); }
    catch { return 'site'; }
  })();
  const date     = new Date().toISOString().slice(0, 10);
  const filename = `design-system-${hostname}-${date}.${ext}`;

  chrome.runtime.sendMessage(
    { type: 'DOWNLOAD_FILE', payload: { content, filename, mimeType } },
    () => setState(STATE.HAS_RESULTS)
  );
}

// ─── Enrich ───────────────────────────────────────────────────────────────────

async function handleEnrich() {
  if (currentState === STATE.ENRICHING) return;
  const s = await getSettings();
  if (!s.claudeApiKey) { showError('Add a Claude API key in settings first.'); return; }

  setState(STATE.ENRICHING);
  hideError();
  if (els.btnEnrich) els.btnEnrich.classList.add('is-loading');

  chrome.runtime.sendMessage(
    { type: 'CLAUDE_ENRICH', payload: { tokens: currentSession.tokens, apiKey: s.claudeApiKey } },
    async response => {
      if (els.btnEnrich) els.btnEnrich.classList.remove('is-loading');
      if (response?.success) {
        currentSession.tokens = response.result;
        await saveSession(currentSession);
        renderSession();
      } else {
        showError(`Enrichment failed: ${response?.error || 'Unknown error'}`);
      }
      setState(STATE.HAS_RESULTS);
    }
  );
}

// ─── Clear ────────────────────────────────────────────────────────────────────

async function handleClear() {
  await Promise.all([clearSession(), clearSkill(), saveUiState({ mode: 'tokens' })]);
  currentSession = {
    sessionId: '', createdAt: 0, scannedPages: [],
    tokens: { colors: [], typography: [], spacing: [], borderRadius: [], shadows: [], breakpoints: [] },
    colorPairs: [], interactiveElements: [],
  };
  skillMarkdown = null;
  currentMode   = 'tokens';
  hideError();
  hideInfo();
  setState(STATE.IDLE);
  renderPageBadge();
  renderSession();
}

// ─── State Machine ────────────────────────────────────────────────────────────

function setState(state) {
  currentState = state;
  els.btnScan.disabled     = state === STATE.SCANNING || state === STATE.ENRICHING;
  els.btnDownload.disabled = state !== STATE.HAS_RESULTS;
  if (els.btnEnrich) els.btnEnrich.disabled = state === STATE.ENRICHING;

  const isScanning = state === STATE.SCANNING;
  els.btnScan.classList.toggle('btn-primary--scanning', isScanning);

  // Skeleton: show while scanning, hide otherwise
  if (els.skeletonState) {
    els.skeletonState.hidden = !isScanning;
    if (isScanning) els.emptyState.hidden = true;
  }

  switch (state) {
    case STATE.SCANNING:
      els.btnScanText.textContent = 'Scanning…';
      break;
    case STATE.ENRICHING:
      // Header icon button — no text to update
      break;
    case STATE.DOWNLOADING:
      els.btnDownload.textContent = 'Downloading…';
      break;
    default:
      els.btnScanText.textContent = 'Scan This Page';
      els.btnDownload.textContent = 'Download Token File';
  }
}

function showError(msg) { els.errorText.textContent = msg; els.errorBanner.hidden = false; }
function hideError()    { els.errorBanner.hidden = true; }
function showInfo(msg)  { if (!els.infoBanner) return; els.infoText.textContent = msg; els.infoBanner.hidden = false; }
function hideInfo()     { if (!els.infoBanner) return; els.infoBanner.hidden = true; }

function escapeHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ─── Events ───────────────────────────────────────────────────────────────────

function bindEvents() {
  els.btnScan.addEventListener('click', handleScan);
  els.btnDownload.addEventListener('click', handleDownload);
  if (els.btnEnrich) els.btnEnrich.addEventListener('click', handleEnrich);
  els.btnClear.addEventListener('click', handleClear);
  els.btnSettings.addEventListener('click', () => chrome.runtime.openOptionsPage());

  // Tab switching
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Mode switching
  if (els.modeTokens)        els.modeTokens.addEventListener('click', () => switchMode('tokens'));
  if (els.modeAccessibility) els.modeAccessibility.addEventListener('click', () => switchMode('accessibility'));
  if (els.modeSkill)         els.modeSkill.addEventListener('click', () => switchMode('skill'));

  // Skill creator
  if (els.btnCreateSkill)     els.btnCreateSkill.addEventListener('click', handleCreateSkill);
  if (els.btnDownloadSkill)   els.btnDownloadSkill.addEventListener('click', handleDownloadSkill);
  if (els.btnRegenerateSkill) els.btnRegenerateSkill.addEventListener('click', handleRegenerateSkill);

  // Inline API-key capture in the Skill Creator locked state
  if (els.btnSaveKey) els.btnSaveKey.addEventListener('click', handleSaveKey);
  if (els.skillApiKeyInput) {
    els.skillApiKeyInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); handleSaveKey(); }
    });
  }
  if (els.linkOpenSettings) {
    els.linkOpenSettings.addEventListener('click', e => {
      e.preventDefault();
      chrome.runtime.openOptionsPage();
    });
  }
}

// ─── Boot ─────────────────────────────────────────────────────────────────────

init();
