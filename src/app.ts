import { AudioEngine } from './audio.ts';
import type { AudioEngineState } from './audio.ts';
import { CATEGORIES, SOUND_CATALOG, getSoundsByCategory } from './sounds.ts';
import type { CategoryDefinition, SoundCategory, SoundDefinition } from './sounds.ts';

const STORAGE_KEY = 'soundbox-settings-v1';
const soundById = new Map<string, SoundDefinition>(
  SOUND_CATALOG.map((sound) => [sound.id, sound] as const),
);
const categoryById = new Map<SoundCategory, CategoryDefinition>(
  CATEGORIES.map((category) => [category.id, category] as const),
);

function getElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Élément HTML introuvable : ${selector}`);
  }
  return element;
}

const elements = {
  enableAudio: getElement<HTMLButtonElement>('#enable-audio'),
  stopAll: getElement<HTMLButtonElement>('#stop-all'),
  volume: getElement<HTMLInputElement>('#volume'),
  volumeValue: getElement<HTMLOutputElement>('#volume-value'),
  muteButton: getElement<HTMLButtonElement>('#mute-button'),
  statusIndicator: getElement<HTMLSpanElement>('#status-indicator'),
  statusTitle: getElement<HTMLParagraphElement>('#status-title'),
  statusDetail: getElement<HTMLParagraphElement>('#status-detail'),
  notice: getElement<HTMLDivElement>('#notice'),
  nowPlayingTitle: getElement<HTMLHeadingElement>('#now-playing-title'),
  nowPlayingDetail: getElement<HTMLParagraphElement>('#now-playing-detail'),
  installButton: getElement<HTMLButtonElement>('#install-button'),
  helpButton: getElement<HTMLButtonElement>('#help-button'),
  helpDialog: getElement<HTMLDialogElement>('#help-dialog'),
};

interface Settings {
  volume: number;
  muted: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
}

function readSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as
      | Partial<Settings>
      | null;
    const volume = Number(saved?.volume);
    return {
      volume: Number.isFinite(volume) ? Math.min(100, Math.max(0, volume)) : 70,
      muted: Boolean(saved?.muted),
    };
  } catch {
    return { volume: 70, muted: false };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Réessaie.';
}

const settings = readSettings();
let audioReady = false;
let noticeTimer: number | undefined;
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

const engine = new AudioEngine(updateInterface);

function saveSettings(): void {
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

function showNotice(message: string, type: 'success' | 'error' = 'success'): void {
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

function makeElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createSoundCard(sound: SoundDefinition): HTMLButtonElement {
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
  const action = makeElement('span', 'sound-action', '▶');
  action.setAttribute('aria-hidden', 'true');

  if (sound.image) {
    const image = makeElement('img', 'sound-card-image');
    image.src = sound.image;
    image.alt = `Carte ${sound.name}`;
    image.width = 180;
    image.height = 180;
    image.loading = 'lazy';
    image.decoding = 'async';
    top.append(image, action);
    button.classList.add('has-image');
  } else {
    top.append(makeElement('span', 'sound-icon', category?.icon || '♪'), action);
  }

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

function renderCatalog(): void {
  for (const category of CATEGORIES) {
    const grid = document.querySelector<HTMLElement>(`[data-grid="${category.id}"]`);
    if (!grid) continue;
    for (const sound of getSoundsByCategory(category.id)) {
      grid.append(createSoundCard(sound));
    }
  }
}

async function handleSoundClick(sound: SoundDefinition): Promise<void> {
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
    showNotice(`Impossible de lire « ${sound.name} ». ${errorMessage(error)}`, 'error');
  }
}

function updateInterface(state: AudioEngineState): void {
  const activeSounds = state.activeIds
    .map((id) => soundById.get(id))
    .filter((sound): sound is SoundDefinition => sound !== undefined);

  for (const button of document.querySelectorAll<HTMLButtonElement>('.sound-card')) {
    const soundId = button.dataset.soundId;
    const isActive = soundId ? state.activeIds.includes(soundId) : false;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
    const action = button.querySelector<HTMLSpanElement>('.sound-action');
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

async function activateAudio(): Promise<void> {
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
    showNotice(`Activation impossible. ${errorMessage(error)}`, 'error');
  } finally {
    elements.enableAudio.disabled = engine.enabled;
  }
}

function openHelp(): void {
  if (typeof elements.helpDialog.showModal === 'function') {
    elements.helpDialog.showModal();
  } else {
    elements.helpDialog.setAttribute('open', '');
  }
}

function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) {
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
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
  deferredInstallPrompt = event as BeforeInstallPromptEvent;
  elements.installButton.hidden = false;
});

elements.installButton.addEventListener('click', async () => {
  const prompt = deferredInstallPrompt;
  if (!prompt) {
    openHelp();
    return;
  }
  await prompt.prompt();
  await prompt.userChoice;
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
