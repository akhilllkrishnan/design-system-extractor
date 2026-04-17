/**
 * Storage — chrome.storage.local abstraction for Design System Extractor
 */

const SESSION_KEY   = 'ds_session';
const SETTINGS_KEY  = 'ds_settings';
const SKILL_KEY     = 'ds_skill';
const UI_STATE_KEY  = 'ds_ui_state';

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function createEmptySession() {
  return {
    sessionId:    generateId(),
    createdAt:    Date.now(),
    scannedPages: [],
    tokens: {
      colors:       [],
      typography:   [],
      spacing:      [],
      borderRadius: [],
      shadows:      [],
      breakpoints:  [],
    },
    colorPairs:          [],
    interactiveElements: [],
  };
}

function defaultSettings() {
  return {
    claudeApiKey:          '',
    defaultFormat:         'json',
    minSpacingOccurrences: 3,
    includeBreakpoints:    true,
  };
}

export async function getSession() {
  const result = await chrome.storage.local.get(SESSION_KEY);
  return result[SESSION_KEY] || createEmptySession();
}

export async function saveSession(session) {
  await chrome.storage.local.set({ [SESSION_KEY]: session });
}

export async function clearSession() {
  await chrome.storage.local.remove(SESSION_KEY);
}

export async function getSettings() {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...defaultSettings(), ...(result[SETTINGS_KEY] || {}) };
}

export async function saveSettings(settings) {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function isPageScanned(url) {
  const session = await getSession();
  return session.scannedPages.some(p => p.url === url);
}

// ─── Skill persistence ────────────────────────────────────────────────────────

export async function getSkill() {
  const result = await chrome.storage.local.get(SKILL_KEY);
  return result[SKILL_KEY] || null;
}

export async function saveSkill(skill) {
  await chrome.storage.local.set({ [SKILL_KEY]: skill });
}

export async function clearSkill() {
  await chrome.storage.local.remove(SKILL_KEY);
}

// ─── Lightweight UI state (current mode, etc.) ────────────────────────────────

export async function getUiState() {
  const result = await chrome.storage.local.get(UI_STATE_KEY);
  return result[UI_STATE_KEY] || { mode: 'tokens' };
}

export async function saveUiState(state) {
  await chrome.storage.local.set({ [UI_STATE_KEY]: state });
}
