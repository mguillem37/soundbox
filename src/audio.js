/**
 * Petit moteur Web Audio partagé par tous les boutons.
 * Le contexte est créé/resumé dans enable(), appelé depuis un geste utilisateur.
 */
export class AudioEngine {
  constructor(onStateChange = () => {}) {
    this.context = null;
    this.masterGain = null;
    this.buffers = new Map();
    this.pendingLoads = new Map();
    this.activeSources = new Map();
    this.enabled = false;
    this.volume = 0.7;
    this.muted = false;
    this.onStateChange = onStateChange;
  }

  get state() {
    return {
      enabled: this.enabled,
      activeIds: [...this.activeSources.keys()],
      volume: this.volume,
      muted: this.muted,
    };
  }

  emit() {
    this.onStateChange(this.state);
  }

  async enable() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      throw new Error('Ce navigateur ne prend pas en charge la Web Audio API.');
    }

    if (!this.context) {
      this.context = new AudioContextClass();
      this.masterGain = this.context.createGain();
      this.masterGain.connect(this.context.destination);
      this.applyVolume();
    }

    if (this.context.state === 'closed') {
      throw new Error('Le contexte audio est fermé. Recharge la page.');
    }
    if (this.context.state !== 'running') {
      // Safari peut aussi utiliser l’état « interrupted » après une interruption.
      await this.context.resume();
    }

    this.enabled = true;
    this.emit();
  }

  async load(sound) {
    if (!this.enabled) {
      await this.enable();
    }
    if (this.buffers.has(sound.id)) {
      return this.buffers.get(sound.id);
    }
    if (this.pendingLoads.has(sound.id)) {
      return this.pendingLoads.get(sound.id);
    }

    const request = (async () => {
      const response = await fetch(sound.file);
      if (!response.ok) {
        throw new Error(`Impossible de charger « ${sound.name} » (${response.status}).`);
      }
      const data = await response.arrayBuffer();
      const buffer = await this.context.decodeAudioData(data);
      this.buffers.set(sound.id, buffer);
      return buffer;
    })();

    this.pendingLoads.set(sound.id, request);
    try {
      return await request;
    } finally {
      this.pendingLoads.delete(sound.id);
    }
  }

  async play(sound) {
    const buffer = await this.load(sound);
    this.stop(sound.id);

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = Boolean(sound.loop);
    source.connect(this.masterGain);
    this.activeSources.set(sound.id, source);

    source.onended = () => {
      if (this.activeSources.get(sound.id) === source) {
        this.activeSources.delete(sound.id);
        this.emit();
      }
    };

    try {
      source.start();
    } catch (error) {
      this.activeSources.delete(sound.id);
      source.disconnect();
      this.emit();
      throw error;
    }

    this.emit();
    return source;
  }

  stop(id) {
    const source = this.activeSources.get(id);
    if (!source) {
      return;
    }

    this.activeSources.delete(id);
    source.onended = null;
    try {
      source.stop();
    } catch {
      // Le source peut déjà être terminé : l’état local reste correct.
    }
    source.disconnect();
    this.emit();
  }

  stopAll() {
    const sources = [...this.activeSources.values()];
    this.activeSources.clear();
    for (const source of sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignorer une source déjà terminée.
      }
      source.disconnect();
    }
    this.emit();
  }

  isActive(id) {
    return this.activeSources.has(id);
  }

  setVolume(value) {
    const numericValue = Number(value);
    this.volume = Number.isFinite(numericValue)
      ? Math.min(1, Math.max(0, numericValue))
      : 0;
    this.applyVolume();
    this.emit();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.applyVolume();
    this.emit();
  }

  applyVolume() {
    if (!this.masterGain || !this.context) {
      return;
    }
    const value = this.muted ? 0 : this.volume;
    this.masterGain.gain.setValueAtTime(value, this.context.currentTime);
  }

  async preload(sounds) {
    if (!this.enabled) {
      await this.enable();
    }

    const results = await Promise.all(
      sounds.map(async (sound) => {
        try {
          await this.load(sound);
          return { id: sound.id, ok: true };
        } catch (error) {
          return { id: sound.id, ok: false, error };
        }
      }),
    );

    return {
      loaded: results.filter((result) => result.ok).length,
      failed: results.filter((result) => !result.ok).length,
      errors: results.filter((result) => !result.ok),
    };
  }
}
