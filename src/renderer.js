'use strict';

const view = document.querySelector('#view');
const nav = document.querySelector('nav');
const modal = document.querySelector('#game-dialog');
const urlDialog = document.querySelector('#url-dialog');
const urlInput = document.querySelector('#game-url');
const urlError = document.querySelector('#url-error');
const status = document.querySelector('#status');
let screen = 'library';
let state;
let revision = 0;
let requestActive = false;
let usage;
let diagnostics;
let lastFocus;
let libraryOverride = false;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(text, callback, options = {}) {
  const element = node('button', text, options.primary ? 'primary' : undefined);
  element.type = 'button';
  element.disabled = Boolean(options.disabled);
  if (options.key) element.dataset.focus = options.key;
  if (options.label) element.setAttribute('aria-label', options.label);
  element.addEventListener('click', callback);
  return element;
}

function message(text, error = false) {
  status.textContent = text ?? '';
  status.toggleAttribute('data-error', error);
}

async function action(name, payload) {
  const result = await window.launcher.action(name, payload);
  if (result.error) throw new Error(result.error);
  return result.value;
}

async function run(name, payload) {
  if (requestActive) return;
  requestActive = true;
  message('');
  try {
    const result = await action(name, payload);
    if (name === 'usage') usage = result;
    else if (name === 'diagnostics') diagnostics = result;
    else if (typeof result === 'string') message(result);
    if (name === 'choose' && result) {
      libraryOverride = false;
      usage = undefined;
    }
    if (['play', 'cache', 'reset'].includes(name)) usage = undefined;
    if (name === 'graphicsMode') diagnostics = undefined;
  } catch (error) {
    message(error.message, true);
  } finally {
    requestActive = false;
    await refresh();
  }
}

const formatBytes = bytes => bytes === undefined ? 'Not measured'
  : bytes < 1024 ? `${bytes} B`
    : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KiB`
      : bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MiB`
        : `${(bytes / 1024 ** 3).toFixed(2)} GiB`;

function openMenu(game, opener) {
  document.querySelector('#dialog-title').textContent = game.title;
  const controls = document.querySelector('#game-actions');
  const playable = !state.activity && !state.storageError;
  const command = (title, name, payload = { id: game.id }, options = {}) => button(title, () => {
    modal.close();
    void run(name, payload);
  }, options);
  controls.replaceChildren(
    ...(choices(game) ?? [{ id: '', title: 'Launch Game' }]).map(choice =>
      command(choice.title, 'play', { id: game.id, choice: choice.id }, { primary: true, disabled: !playable })),
    command('Open Game Storage Folder', 'open', undefined, { disabled: !playable }),
    button('View Storage Usage', () => { modal.close(); select('storage'); void run('usage'); }, { disabled: !playable }),
    command('Clear HTTP Cache', 'cache', undefined, { disabled: !playable }),
    command('Reset Game Data', 'reset', undefined, { disabled: !playable }),
    button('Edit Game URL', () => { modal.close(); editUrl(game, opener); }, { disabled: !!state.activity }),
    button('Back', () => modal.close())
  );
  modal.addEventListener('close', () => { if (!urlDialog.open) opener.focus(); }, { once: true });
  modal.showModal();
  controls.querySelector('button:not(:disabled)').focus();
}

function choices(game) {
  return state.config?.urls?.[game.id] ? undefined : game.choices;
}

function editUrl(game, opener) {
  const form = urlDialog.querySelector('form');
  const reset = document.querySelector('#reset-url');
  const override = state.config?.urls?.[game.id];
  const original = game.launch;
  document.querySelector('#url-title').textContent = `Edit Game URL: ${game.title}`;
  urlInput.value = override ?? original;
  urlError.textContent = '';
  reset.disabled = !override;
  async function saveUrl(url) {
    const controls = [...form.querySelectorAll('button, input')];
    controls.forEach(control => { control.disabled = true; });
    try {
      const result = await action('gameUrl', { id: game.id, url });
      urlDialog.close();
      message(result);
      await refresh();
    } catch (error) {
      urlError.textContent = error.message;
    } finally {
      controls.forEach(control => { control.disabled = false; });
      reset.disabled = !override;
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    void saveUrl(urlInput.value.trim() === original ? null : urlInput.value);
  };
  reset.onclick = () => void saveUrl(null);
  document.querySelector('#close-url').onclick = () => urlDialog.close();
  urlDialog.addEventListener('close', () => opener.focus(), { once: true });
  urlDialog.showModal();
  urlInput.focus();
}

function library() {
  const grid = node('div', undefined, 'grid');
  for (const [index, game] of state.catalogue.entries()) {
    const card = node('article', undefined, 'card');
    card.style.setProperty('--accent', game.accent);
    const play = button(choices(game) ? 'Choose Game' : 'Play', () => choices(game)
      ? openMenu(game, play) : void run('play', { id: game.id }), {
      primary: true, disabled: Boolean(state.activity || state.storageError),
      key: `play-${game.id}`, label: `Play ${game.title}`
    });
    const options = button('Options', () => openMenu(game, options), {
      key: `options-${game.id}`, label: `Options for ${game.title}`
    });
    const controls = node('div', undefined, 'actions');
    controls.append(play, options);
    card.append(node('span', `// ${String(index + 1).padStart(2, '0')}`, 'badge'),
      node('h3', game.title), node('p', state.config.urls?.[game.id]
        ? `${new URL(state.config.urls[game.id]).hostname} (custom URL)` : game.hostname));
    if (game.note) card.append(node('p', game.note));
    card.append(controls);
    grid.append(card);
  }
  view.append(node('h2', 'Game Library'), grid);
}

function storage() {
  const panel = node('section', undefined, 'panel');
  const controls = node('div', undefined, 'actions');
  const disabled = Boolean(state.activity);
  controls.append(
    button('Change Storage Folder', () => void run('choose'), { primary: true, key: 'choose', disabled }),
    button('Open Storage Folder', () => void run('open'), { key: 'open', disabled: disabled || !!state.storageError }),
    button('Measure Storage Usage', () => void run('usage'), { key: 'measure', disabled: disabled || !!state.storageError })
  );
  panel.append(node('h2', 'Storage Location'), node('p', state.config.storage.root, 'path'), controls);
  if (usage) {
    const list = node('ul', undefined, 'storage-list');
    for (const game of state.catalogue) list.append(node('li', `${game.title}: ${formatBytes(usage.rows[game.id])}`));
    panel.append(node('h3', `Total: ${formatBytes(usage.total)}`),
      node('p', 'Totals are file sizes, including reset backups. Per-game figures show active profiles.'), list);
  }
  view.append(panel);
}

function settings() {
  const panel = node('section', undefined, 'panel');
  const mode = state.config.graphics;
  const disabled = Boolean(state.activity);
  const controls = node('div', undefined, 'actions');
  controls.append(
    button('Steam Deck Graphics', () => void run('graphicsMode', { mode: 'steam-deck' }),
      { primary: mode === 'steam-deck', key: 'steam-deck', disabled }),
    button('Chromium Defaults', () => void run('graphicsMode', { mode: 'default' }),
      { primary: mode === 'default', key: 'default', disabled }),
    button('Run Graphics Check', () => void run('diagnostics'), { key: 'diagnostics', disabled }),
    button('Export Diagnostics', () => void run('export'), { key: 'export', disabled })
  );
  panel.append(node('h2', 'Graphics & Diagnostics'),
    node('p', `Launcher ${state.version} | Chromium ${state.chrome} | Electron ${state.electron}`),
    node('p', 'Steam Deck Graphics requests Vulkan and WebGPU on Linux. Chromium Defaults removes those overrides.'),
    controls);
  if (diagnostics) {
    const { webgpu, software, renderer, vulkan } = diagnostics;
    const identity = webgpu.identity;
    panel.append(node('p', webgpu.status),
      node('p', `WebGPU adapter: ${[identity?.vendor, identity?.architecture, identity?.description].filter(Boolean).join(' / ') || 'not identified'}`),
      node('p', `Graphics renderer: ${renderer || 'not reported'} | Chromium Vulkan: ${vulkan}`));
    if (software) panel.append(node('p', 'Warning: WebGPU returned a software or fallback adapter.', 'warning'));
    if (webgpu.features?.length) panel.append(node('p', `WebGPU features: ${webgpu.features.join(', ')}`));
  }
  view.append(panel);
}

function select(next) {
  screen = next;
  render(false);
  view.querySelector('button:not(:disabled)')?.focus();
}

function render(restore = true) {
  if (!state) return;
  const focused = document.activeElement?.dataset.focus ?? lastFocus;
  view.replaceChildren();
  const blocked = state.configError || !state.config?.storage || (state.storageError && !libraryOverride);
  nav.hidden = Boolean(blocked);
  for (const tab of nav.querySelectorAll('button')) {
    if (tab.dataset.section === screen) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (blocked) {
    const panel = node('section', undefined, 'panel');
    const controls = node('div', undefined, 'actions');
    panel.append(node('h2', state.configError ? 'Recover launcher configuration'
      : state.storageError ? 'Reconnect game storage' : 'Your classic Need for Speed games, all in one place.'),
    node('p', state.configError || state.storageError || 'Choose where you want to store your game data.', 'path'));
    controls.append(button('Choose Storage Folder', () => void run('choose'),
      { primary: true, key: 'choose', disabled: Boolean(state.activity) }));
    if (state.storageError) {
      controls.append(button('Retry', () => void refresh(), { key: 'retry' }),
        button('Back to Library', () => { libraryOverride = true; select('library'); }, { key: 'back' }));
    }
    panel.append(controls);
    view.append(panel);
  } else {
    if (state.storageError) view.append(node('p', state.storageError, 'warning'));
    ({ library, storage, settings })[screen]();
  }
  if (state.activity && !state.activity.startsWith('Playing ')) view.prepend(node('p', state.activity, 'eyebrow'));
  if (restore && !modal.open) {
    const target = [...view.querySelectorAll('button:not(:disabled)')].find(item => item.dataset.focus === focused);
    if (target || document.activeElement === document.body) (target ?? view.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
  }
}

async function refresh() {
  const request = ++revision;
  try {
    const next = await action('state');
    if (request === revision) { state = next; render(); }
  } catch (error) {
    message(error.message, true);
  }
}

function back() {
  if (urlDialog.open) urlDialog.close();
  else if (modal.open) modal.close();
  else if (screen !== 'library') select('library');
}

function move(dx, dy) {
  const root = urlDialog.open ? urlDialog : modal.open ? modal : document;
  let buttons = [...root.querySelectorAll('button:not(:disabled)')].filter(item => item.getClientRects().length);
  const current = document.activeElement;
  if (!buttons.includes(current)) { buttons[0]?.focus(); return; }
  if (current.closest('.grid')) {
    const launches = [...view.querySelectorAll('.card .primary:not(:disabled)')];
    if (launches.includes(current)) {
      buttons = buttons.filter(item => !item.closest('.grid') || launches.includes(item));
    }
  }
  const rectangle = current.getBoundingClientRect();
  const x = rectangle.left + rectangle.width / 2;
  const y = rectangle.top + rectangle.height / 2;
  const scored = buttons.flatMap(item => {
    const box = item.getBoundingClientRect();
    const px = box.left + box.width / 2 - x;
    const py = box.top + box.height / 2 - y;
    const forward = px * dx + py * dy;
    const across = Math.abs(px * dy + py * dx);
    return forward > 8 ? [{ item, score: forward + across * 4 }] : [];
  });
  scored.sort((a, b) => a.score - b.score)[0]?.item.focus();
}

for (const tab of nav.querySelectorAll('button')) tab.addEventListener('click', () => select(tab.dataset.section));
document.addEventListener('focusin', event => { if (event.target.dataset.focus) lastFocus = event.target.dataset.focus; });
document.addEventListener('keydown', event => {
  if (event.target === urlInput && event.key !== 'Escape') return;
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (Object.hasOwn(directions, event.key)) { event.preventDefault(); move(...directions[event.key]); }
  else if (event.key === 'Escape') { event.preventDefault(); back(); }
});

let lastPad = [];
let nextMove = 0;
function poll(ms) {
  if (document.hasFocus() && document.visibilityState === 'visible') {
    const pad = navigator.getGamepads().find(item => item?.mapping === 'standard');
    if (pad) {
      const pressed = index => Boolean(pad.buttons[index]?.pressed);
      const x = Number(pressed(15) || pad.axes[0] > .55) - Number(pressed(14) || pad.axes[0] < -.55);
      const y = Number(pressed(13) || pad.axes[1] > .55) - Number(pressed(12) || pad.axes[1] < -.55);
      if (!x && !y) nextMove = 0;
      else if (ms >= nextMove) { move(x, x ? 0 : y); nextMove = ms + 210; }
      if (pressed(0) && !lastPad[0]) document.activeElement?.click();
      if (pressed(1) && !lastPad[1]) back();
      if (pressed(2) && !lastPad[2] && !modal.open && !urlDialog.open) {
        document.activeElement?.closest('.card')?.querySelector('[data-focus^="options-"]')?.click();
      }
      if (!nav.hidden && !modal.open && !urlDialog.open && ((pressed(4) && !lastPad[4]) || (pressed(5) && !lastPad[5]))) {
        const sections = ['library', 'storage', 'settings'];
        select(sections[(sections.indexOf(screen) + (pressed(4) ? 2 : 1)) % sections.length]);
      }
      lastPad = [0, 1, 2, 3, 4, 5].map(pressed);
    } else lastPad = [];
  }
  requestAnimationFrame(poll);
}

window.launcher.onRefresh(() => void refresh());
void refresh();
requestAnimationFrame(poll);
