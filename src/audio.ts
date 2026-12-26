import type { SoundDefinition } from './sounds.ts';

export interface AudioEngineState {
  enabled: boolean;
  activeIds: string[];
  volume: number;
  muted: boolean;
}

export interface PreloadFailure {
  id: string;
  ok: false;
  error: unknown;
}

export interface PreloadResult {
  loaded: number;
  failed: number;
  errors: PreloadFailure[];
}

type StateListener = (state: AudioEngineState) => void;
type AudioContextWindow = Window & {
  AudioContext: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

/** Moteur Web Audio partagé par tous les boutons. */
export class AudioEngine {
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private pendingLoads = new Map<string, Promise<AudioBuffer>>();
  private activeSources = new Map<string, AudioBufferSourceNode>();
  private onStateChange: StateListener;

  enabled = false;
  volume = 0.7;
  muted = false;

  constructor(onStateChange: StateListener = () => {}) {
    this.onStateChange = onStateChange;
  }

  get state(): AudioEngineState {
    return {
      enabled: this.enabled,
      activeIds: [...this.activeSources.keys()],
      volume: this.volume,
      muted: this.muted,
    };
  }

  private emit(): void {
    this.onStateChange(this.state);
  }

  async enable(): Promise<void> {
    const audioWindow = window as AudioContextWindow;
    const AudioContextClass = audioWindow.AudioContext || audioWindow.webkitAudioContext;
    if (!AudioContextClass) {
      throw new Error('Ce navigateur ne prend pas en charge la Web Audio API.');
    }

    if (!this.context) {
      const context = new AudioContextClass();
      const masterGain = context.createGain();
      masterGain.connect(context.destination);
      this.context = context;
      this.masterGain = masterGain;
      this.applyVolume();
    }

    const context = this.context;
    if (!context) {
      throw new Error('Le contexte audio est introuvable.');
    }
    if (context.state === 'closed') {
      throw new Error('Le contexte audio est fermé. Recharge la page.');
    }
    if (context.state !== 'running') {
      // Safari peut aussi utiliser l’état « interrupted » après une interruption.
      await context.resume();
    }

    this.enabled = true;
    this.emit();
  }

  async load(sound: SoundDefinition): Promise<AudioBuffer> {
    if (!this.enabled) {
      await this.enable();
    }
    const context = this.context;
    if (!context) {
      throw new Error('Le contexte audio est introuvable.');
    }
    if (this.buffers.has(sound.id)) {
      return this.buffers.get(sound.id) as AudioBuffer;
    }
    if (this.pendingLoads.has(sound.id)) {
      return this.pendingLoads.get(sound.id) as Promise<AudioBuffer>;
    }

    const request = (async (): Promise<AudioBuffer> => {
      const response = await fetch(sound.file);
      if (!response.ok) {
        throw new Error(`Impossible de charger « ${sound.name} » (${response.status}).`);
      }
      const data = await response.arrayBuffer();
      const buffer = await context.decodeAudioData(data);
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

  async play(sound: SoundDefinition): Promise<AudioBufferSourceNode> {
    const buffer = await this.load(sound);
    const context = this.context;
    const masterGain = this.masterGain;
    if (!context || !masterGain) {
      throw new Error('Le contexte audio n’est pas initialisé.');
    }

    this.stop(sound.id);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = Boolean(sound.loop);
    source.connect(masterGain);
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

  stop(id: string): void {
    const source = this.activeSources.get(id);
    if (!source) {
      return;
    }

    this.activeSources.delete(id);
    source.onended = null;
    try {
      source.stop();
    } catch {
      // La source peut déjà être terminée : l’état local reste correct.
    }
    source.disconnect();
    this.emit();
  }

  stopAll(): void {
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

  isActive(id: string): boolean {
    return this.activeSources.has(id);
  }

  setVolume(value: number): void {
    this.volume = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    this.applyVolume();
    this.emit();
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.applyVolume();
    this.emit();
  }

  private applyVolume(): void {
    if (!this.masterGain || !this.context) {
      return;
    }
    const value = this.muted ? 0 : this.volume;
    this.masterGain.gain.setValueAtTime(value, this.context.currentTime);
  }

  async preload(sounds: readonly SoundDefinition[]): Promise<PreloadResult> {
    if (!this.enabled) {
      await this.enable();
    }

    const errors: PreloadFailure[] = [];
    let loaded = 0;
    await Promise.all(
      sounds.map(async (sound) => {
        try {
          await this.load(sound);
          loaded += 1;
        } catch (error) {
          errors.push({ id: sound.id, ok: false, error });
        }
      }),
    );

    return {
      loaded,
      failed: sounds.length - loaded,
      errors,
    };
  }
}
