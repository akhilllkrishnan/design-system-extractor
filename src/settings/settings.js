/**
 * Settings page controller — Design System Extractor
 */

const SETTINGS_KEY = 'ds_settings';

function defaultSettings() {
  return {
    claudeApiKey:          '',
    defaultFormat:         'json',
    minSpacingOccurrences: 3,
    includeBreakpoints:    true,
  };
}

async function loadSettings() {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...defaultSettings(), ...(result[SETTINGS_KEY] || {}) };
}

async function saveSettings(settings) {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  const s = await loadSettings();

  document.getElementById('api-key').value              = s.claudeApiKey || '';
  document.getElementById('default-format').value       = s.defaultFormat || 'json';
  document.getElementById('min-spacing').value          = String(s.minSpacingOccurrences || 3);
  document.getElementById('include-breakpoints').checked = s.includeBreakpoints !== false;

  document.getElementById('btn-save').addEventListener('click', handleSave);
  document.getElementById('btn-test-key').addEventListener('click', handleTestKey);
}

// ─── Save ─────────────────────────────────────────────────────────────────────

async function handleSave() {
  const settings = {
    claudeApiKey:          document.getElementById('api-key').value.trim(),
    defaultFormat:         document.getElementById('default-format').value,
    minSpacingOccurrences: parseInt(document.getElementById('min-spacing').value, 10) || 3,
    includeBreakpoints:    document.getElementById('include-breakpoints').checked,
  };

  await saveSettings(settings);

  const banner = document.getElementById('saved-banner');
  banner.textContent = 'Settings saved ✓';
  setTimeout(() => { banner.textContent = ''; }, 2500);
}

// ─── Test API Key ─────────────────────────────────────────────────────────────

async function handleTestKey() {
  const apiKey     = document.getElementById('api-key').value.trim();
  const statusEl   = document.getElementById('api-status');
  const btn        = document.getElementById('btn-test-key');

  if (!apiKey) {
    statusEl.textContent  = 'Enter an API key first.';
    statusEl.className    = 'api-status api-status--error';
    return;
  }

  btn.textContent      = 'Testing...';
  btn.disabled         = true;
  statusEl.textContent = '';
  statusEl.className   = 'api-status';

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model:      'claude-haiku-4-5-20251001',
        max_tokens: 10,
        messages:   [{ role: 'user', content: 'Hi' }],
      }),
    });

    if (response.ok) {
      statusEl.textContent = '✓ API key is valid';
      statusEl.className   = 'api-status api-status--ok';
    } else {
      const err = await response.json().catch(() => ({}));
      statusEl.textContent = `✗ ${err?.error?.message || `Error ${response.status}`}`;
      statusEl.className   = 'api-status api-status--error';
    }
  } catch (err) {
    statusEl.textContent = `✗ ${err.message}`;
    statusEl.className   = 'api-status api-status--error';
  } finally {
    btn.textContent = 'Test';
    btn.disabled    = false;
  }
}

init();
