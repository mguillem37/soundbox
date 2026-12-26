import { AudioEngine } from './audio.js';
import { CATEGORIES, SOUND_CATALOG, getSoundsByCategory } from './sounds.js';

const STORAGE_KEY = 'soundbox-settings-v1';
const soundById = new Map(SOUND_CATALOG.map((sound) => [sound.id, sound]));
const categoryById = new Map(CATEGORIES.map((category) => [category.id, category]));

const elements = {
  enableAudio: document.querySelector('#enable-audio'),
  stopAll: document.querySelector('#stop-all'),
  volume: document.querySelector('#volume'),
  volumeValue: document.querySelector('#volume-value'),
  muteButton: document.querySelector('#mute-button'),
  statusIndicator: document.querySelector('#status-indicator'),
  statusTitle: document.querySelector('#status-title'),
  statusDetail: document.querySelector('#status-detail'),
  notice: document.querySelector('#notice'),
  nowPlayingTitle: document.querySelector('#now-playing-title'),
  nowPlayingDetail: document.querySelector('#now-playing-detail'),
  installButton: document.querySelector('#install-button'),
  helpButton: document.querySelector('#help-button'),
  helpDialog: document.querySelector('#help-dialog'),
};

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    const volume = Number(saved?.volume);
    return {
      volume: Number.isFinite(volume) ? Math.min(100, Math.max(0, volume)) : 70,
      muted: Boolean(saved?.muted),
    };
  } catch {
    return { volume: 70, muted: false };
  }
}

const settings = readSettings();
let audioReady = false;
let noticeTimer;
let deferredInstallPrompt = null;

const engine = new AudioEngine(updateInterface);

function saveSettings() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        volume: Math.round(engine.volume * 100),
        muted: engine.muted,
      }),
    );
  } catch {
    // La soundbox reste utilisable si le stockage local est indisponible.
  }
}

function showNotice(message, type = 'success') {
  window.clearTimeout(noticeTimer);
  elements.notice.textContent = message;
  elements.notice.classList.toggle('is-error', type === 'error');
  elements.notice.hidden = false;
  noticeTimer = window.setTimeout(
    () => {
      elements.notice.hidden = true;
    },
    type === 'error' ? 10_000 : 6_000,
  );
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createSoundCard(sound) {
  const category = categoryById.get(sound.category);
  const button = makeElement('button', `sound-card ${sound.category}`);
  button.type = 'button';
  button.dataset.soundId = sound.id;
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute(
    'aria-label',
    `${sound.name}. ${sound.description}${sound.loop ? ' Lecture en boucle.' : ''}`,
  );

  const top = makeElement('span', 'sound-card-top');
  top.append(
    makeElement('span', 'sound-icon', category?.icon || '♪'),
    makeElement('span', 'sound-action', '▶'),
  );
  top.lastElementChild.setAttribute('aria-hidden', 'true');

  const copy = makeElement('span', 'sound-copy');
  copy.append(
    makeElement('span', 'sound-name', sound.name),
    makeElement('span', 'sound-description', sound.description),
  );

  const meta = makeElement('span', 'sound-meta');
  const association = sound.phase || sound.role || sound.event;
  if (association) {
    meta.append(makeElement('span', 'tag', association));
  }
  meta.append(makeElement('span', 'sound-duration', sound.durationLabel));

  button.append(top, copy, meta);
  button.addEventListener('click', () => handleSoundClick(sound));
  return button;
}

function renderCatalog() {
  for (const category of CATEGORIES) {
    const grid = document.querySelector(`[data-grid="${category.id}"]`);
    if (!grid) continue;
    for (const sound of getSoundsByCategory(category.id)) {
      grid.append(createSoundCard(sound));
    }
  }
}

async function handleSoundClick(sound) {
  if (engine.isActive(sound.id)) {
    engine.stop(sound.id);
    return;
  }

  try {
    await engine.play(sound);
    showNotice(
      sound.loop
        ? `${sound.name} est en lecture en boucle.`
        : `${sound.name} est en lecture.`,
    );
  } catch (error) {
    console.error('Lecture audio impossible', error);
    showNotice(
      `Impossible de lire « ${sound.name} ». ${error.message || 'Réessaie.'}`,
      'error',
    );
  }
}

function updateInterface(state) {
  const activeSounds = state.activeIds
    .map((id) => soundById.get(id))
    .filter(Boolean);

  for (const button of document.querySelectorAll('.sound-card')) {
    const isActive = state.activeIds.includes(button.dataset.soundId);
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
    const action = button.querySelector('.sound-action');
    if (action) action.textContent = isActive ? '■' : '▶';
  }

  elements.statusIndicator.classList.toggle('is-active', state.enabled);
  elements.statusTitle.textContent = state.enabled ? 'Audio activé' : 'Audio non activé';
  elements.statusDetail.textContent = state.enabled
    ? audioReady
      ? 'Les sons sont disponibles. Choisis ce que tu veux entendre.'
      : 'Les sons se chargent à la première utilisation.'
    : 'Touche « Activer le son » pour débloquer l’audio sur ton appareil.';

  elements.enableAudio.disabled = state.enabled;
  elements.enableAudio.textContent = state.enabled ? '✓ Audio activé' : '▶ Activer le son';
  elements.stopAll.disabled = activeSounds.length === 0;
  elements.muteButton.setAttribute('aria-pressed', String(state.muted));
  elements.muteButton.textContent = state.muted ? 'Son coupé' : 'Muet';

  const volumePercent = Math.round(state.volume * 100);
  elements.volume.value = String(volumePercent);
  elements.volumeValue.textContent = `${volumePercent} %`;

  elements.nowPlayingTitle.textContent = activeSounds.length
    ? activeSounds.map((sound) => sound.name).join(' · ')
    : 'Aucun son en cours';
  elements.nowPlayingDetail.textContent = activeSounds.length
    ? `${activeSounds.length} son${activeSounds.length > 1 ? 's' : ''} en lecture. Touche un bouton actif pour l’arrêter.`
    : 'Choisis une ambiance, un rôle ou un événement.';
}

async function activateAudio() {
  elements.enableAudio.disabled = true;
  try {
    await engine.enable();
    elements.enableAudio.textContent = 'Chargement des sons…';
    const result = await engine.preload(SOUND_CATALOG);
    audioReady = result.failed === 0;
    updateInterface(engine.state);

    if (result.failed > 0) {
      showNotice(
        `${result.loaded} sons chargés, ${result.failed} en échec. Vérifie les fichiers audio.`,
        'error',
      );
    } else {
      showNotice(`Audio activé : ${result.loaded} sons sont prêts.`);
    }
  } catch (error) {
    console.error('Activation audio impossible', error);
    audioReady = false;
    updateInterface(engine.state);
    showNotice(
      `Activation impossible. ${error.message || 'Vérifie les paramètres audio du navigateur.'}`,
      'error',
    );
  } finally {
    elements.enableAudio.disabled = engine.enabled;
  }
}

function openHelp() {
  if (typeof elements.helpDialog.showModal === 'function') {
    elements.helpDialog.showModal();
  } else {
    elements.helpDialog.setAttribute('open', '');
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) {
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Le service worker n’a pas pu être enregistré', error);
    });
  });
}

elements.enableAudio.addEventListener('click', activateAudio);
elements.stopAll.addEventListener('click', () => {
  engine.stopAll();
  showNotice('Tous les sons ont été arrêtés.');
});
elements.volume.addEventListener('input', () => {
  engine.setVolume(Number(elements.volume.value) / 100);
  saveSettings();
});
elements.muteButton.addEventListener('click', () => {
  engine.setMuted(!engine.muted);
  saveSettings();
});
elements.helpButton.addEventListener('click', openHelp);

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  elements.installButton.hidden = false;
});

elements.installButton.addEventListener('click', async () => {
  if (!deferredInstallPrompt) {
    openHelp();
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  elements.installButton.hidden = true;
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  elements.installButton.hidden = true;
  showNotice('Soundbox a été installée sur cet appareil.');
});

renderCatalog();
engine.setVolume(settings.volume / 100);
engine.setMuted(settings.muted);
updateInterface(engine.state);
registerServiceWorker();
