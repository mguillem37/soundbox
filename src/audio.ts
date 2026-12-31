import type { SoundDefinition } from './sounds.ts';

export interface AudioEngineState {
  enabled: boolean;
  activeIds: string[];
  pendingIds: string[];
  stoppingIds: string[];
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
  skipped: number;
  errors: PreloadFailure[];
}

type StateListener = (state: AudioEngineState) => void;
type AudioContextWindow = Window & {
  AudioContext: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

interface BackgroundVoice {
  id: string;
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  fadeDuration: number;
  fadeInDuration: number;
  pending: boolean;
  stopping: boolean;
  disposed: boolean;
  startTimer: number | undefined;
  startResolvers: Set<() => void>;
  fadeTimer: number | undefined;
  fadeResolvers: Set<() => void>;
  /** La voix est conservée à gain zéro pendant un événement ordinaire. */
  ducked: boolean;
}

interface EventSequence {
  request: number;
  soundId: string;
  returnVoice: BackgroundVoice | null;
  returnBackgroundId: string | null;
  voices: BackgroundVoice[];
  source: AudioBufferSourceNode | null;
  phase: 'preparing' | 'playing' | 'returning' | 'cancelled';
  duckStarted: boolean;
  cancellation: Promise<void>;
  cancel: () => void;
}

interface CancellationSignal {
  promise: Promise<void>;
  cancel: () => void;
}

interface EffectFade {
  timer: number | undefined;
  resolvers: Set<() => void>;
}

function createCancellationSignal(): CancellationSignal {
  let cancel = () => {};
  const promise = new Promise<void>((resolve) => {
    cancel = () => resolve();
  });
  return { promise, cancel };
}

export const BACKGROUND_FADE_SECONDS = 5;

const FADE_CURVE_STEPS = 64;
const EVENT_CANCELLED = Symbol('event-cancelled');

// Smoothstep adoucit les extrémités ; sinus/cosinus conservent une puissance
// constante pendant un crossfade. Les segments approximent ces courbes sans
// dépendre de setValueCurveAtTime(), dont le comportement varie selon Safari.
function easedFadeAngle(progress: number): number {
  const eased = progress * progress * (3 - 2 * progress);
  return eased * Math.PI / 2;
}

function scheduleFadeInFrom(
  param: AudioParam,
  startTime: number,
  duration: number,
  initialVolume: number,
): void {
  param.cancelScheduledValues(startTime);
  param.setValueAtTime(initialVolume, startTime);
  for (let step = 1; step <= FADE_CURVE_STEPS; step += 1) {
    const progress = step / FADE_CURVE_STEPS;
    const value = step === FADE_CURVE_STEPS
      ? 1
      : initialVolume + (1 - initialVolume) * Math.sin(easedFadeAngle(progress));
    param.linearRampToValueAtTime(value, startTime + duration * progress);
  }
}

function scheduleFadeIn(param: AudioParam, startTime: number, duration: number): void {
  scheduleFadeInFrom(param, startTime, duration, 0);
}

function scheduleBackgroundStart(param: AudioParam, startTime: number, duration: number): void {
  if (duration <= 0) {
    param.cancelScheduledValues(startTime);
    param.setValueAtTime(1, startTime);
    return;
  }
  scheduleFadeIn(param, startTime, duration);
}

function scheduleFadeOut(
  param: AudioParam,
  startTime: number,
  duration: number,
  initialVolume: number,
): void {
  for (let step = 1; step <= FADE_CURVE_STEPS; step += 1) {
    const progress = step / FADE_CURVE_STEPS;
    const value = step === FADE_CURVE_STEPS
      ? 0
      : initialVolume * Math.cos(easedFadeAngle(progress));
    param.linearRampToValueAtTime(value, startTime + duration * progress);
  }
}

function remainingAudioTimeMs(context: BaseAudioContext, targetTime: number): number {
  if (context.state === 'closed') return 0;
  const remainingMs = (targetTime - context.currentTime) * 1000;
  // Ignore uniquement les résidus de virgule flottante (au maximum 1 µs).
  return remainingMs > 0.001 ? remainingMs : 0;
}

function audioTimerRetryMs(remainingMs: number): number {
  return Math.max(20, Math.min(1000, remainingMs));
}

/** Moteur Web Audio partagé par les effets et les musiques de fond. */
export class AudioEngine {
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private pendingLoads = new Map<string, Promise<AudioBuffer>>();
  private activeSources = new Map<string, AudioBufferSourceNode>();
  private activeEffectGains = new Map<string, GainNode>();
  private effectFades = new Map<string, EffectFade>();
  private effectRequests = new Map<string, number>();
  private pendingEffects = new Set<string>();
  private effectGeneration = 0;
  private requestCounter = 0;
  private exclusiveIds = new Set<string>();
  private exclusiveRequest = 0;
  private pendingExclusiveId: string | null = null;
  private exclusiveTimer: number | undefined;
  private exclusiveWaitResolvers = new Set<() => void>();
  private backgroundIds = new Set<string>();
  private backgroundRequest = 0;
  private pendingBackgroundId: string | null = null;
  private currentBackgroundId: string | null = null;
  private currentVoice: BackgroundVoice | null = null;
  private voices = new Set<BackgroundVoice>();
  private eventSequence: EventSequence | null = null;
  private backgroundCancellation: CancellationSignal | null = null;
  private exclusiveCancellation: CancellationSignal | null = null;
  private effectCancellations = new Map<number, CancellationSignal>();
  private backgroundCommittedRequest: number | null = null;
  private exclusiveCommittedRequest: number | null = null;
  private onStateChange: StateListener;

  enabled = false;
  volume = 0.7;
  muted = false;

  constructor(onStateChange: StateListener = () => {}) {
    this.onStateChange = onStateChange;
  }

  get state(): AudioEngineState {
    const activeIds = [...this.activeSources.keys()];
    if (this.currentBackgroundId) activeIds.push(this.currentBackgroundId);
    const pendingIds = [...this.pendingEffects];
    if (this.pendingBackgroundId) pendingIds.push(this.pendingBackgroundId);
    if (this.pendingExclusiveId) pendingIds.push(this.pendingExclusiveId);
    const stoppingIds = [...new Set([
      ...[...this.voices]
        .filter((voice) => voice.stopping && !voice.disposed)
        .map((voice) => voice.id),
      ...this.effectFades.keys(),
    ])];
    return {
      enabled: this.enabled,
      activeIds,
      pendingIds,
      stoppingIds,
      volume: this.volume,
      muted: this.muted,
    };
  }

  private emit(): void {
    this.onStateChange(this.state);
  }

  private ensureContext(): { context: AudioContext; masterGain: GainNode } {
    if (this.context?.state === 'closed') {
      throw new Error('Le contexte audio est fermé. Recharge la page.');
    }
    if (!this.context) {
      const audioWindow = window as AudioContextWindow;
      const AudioContextClass = audioWindow.AudioContext || audioWindow.webkitAudioContext;
      if (!AudioContextClass) {
        throw new Error('Ce navigateur ne prend pas en charge la Web Audio API.');
      }
      const context = new AudioContextClass();
      const masterGain = context.createGain();
      masterGain.connect(context.destination);
      this.context = context;
      this.masterGain = masterGain;
      context.onstatechange = () => {
        this.enabled = context.state === 'running';
        this.emit();
      };
      this.applyVolume();
    }
    const context = this.context;
    const masterGain = this.masterGain;
    if (!context || !masterGain) {
      throw new Error('Le contexte audio n’est pas initialisé.');
    }
    return { context, masterGain };
  }

  async enable(): Promise<void> {
    const { context } = this.ensureContext();
    if (context.state !== 'running') {
      // Safari peut aussi utiliser l’état « interrupted » après une interruption.
      await context.resume();
    }
    if (context.state !== 'running') {
      throw new Error('Le navigateur n’a pas autorisé la reprise du contexte audio.');
    }
    this.enabled = true;
    this.emit();
  }

  async load(sound: SoundDefinition): Promise<AudioBuffer> {
    if (sound.stream) {
      throw new Error(`« ${sound.name} » doit être lu en streaming.`);
    }
    if (!this.enabled || this.context?.state !== 'running') {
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

  private isEffectRequestCurrent(id: string, request: number, generation: number): boolean {
    return this.effectGeneration === generation && this.effectRequests.get(id) === request;
  }

  private clearEffectFade(id: string): void {
    const fade = this.effectFades.get(id);
    if (!fade) return;
    if (fade.timer !== undefined) {
      window.clearTimeout(fade.timer);
      fade.timer = undefined;
    }
    for (const resolve of fade.resolvers) resolve();
    fade.resolvers.clear();
    this.effectFades.delete(id);
  }

  private stopEffectSource(id: string): void {
    this.clearEffectFade(id);
    const source = this.activeSources.get(id);
    const effectGain = this.activeEffectGains.get(id);
    this.activeSources.delete(id);
    this.activeEffectGains.delete(id);
    if (!source) {
      effectGain?.disconnect();
      return;
    }
    source.onended = null;
    try {
      source.stop();
    } catch {
      // La source peut déjà être terminée.
    }
    source.disconnect();
    effectGain?.disconnect();
  }

  private fadeOutEffect(id: string, duration: number, startTime?: number): Promise<void> {
    const source = this.activeSources.get(id);
    const effectGain = this.activeEffectGains.get(id);
    const context = this.context;
    if (!source || !effectGain || !context) {
      this.stopEffectSource(id);
      return Promise.resolve();
    }

    this.clearEffectFade(id);
    const now = startTime ?? context.currentTime;
    const currentVolume = effectGain.gain.value;
    if (typeof effectGain.gain.cancelAndHoldAtTime === 'function') {
      effectGain.gain.cancelAndHoldAtTime(now);
    } else {
      effectGain.gain.cancelScheduledValues(now);
      effectGain.gain.setValueAtTime(currentVolume, now);
    }
    scheduleFadeOut(effectGain.gain, now, duration, currentVolume);

    const endTime = now + duration + 0.04;
    return new Promise((resolve) => {
      const fade: EffectFade = { timer: undefined, resolvers: new Set([resolve]) };
      this.effectFades.set(id, fade);
      const finishFade = () => {
        const remaining = remainingAudioTimeMs(context, endTime);
        if (remaining > 0) {
          fade.timer = window.setTimeout(finishFade, audioTimerRetryMs(remaining));
          return;
        }
        this.stopEffectSource(id);
        this.emit();
      };
      fade.timer = window.setTimeout(
        finishFade,
        remainingAudioTimeMs(context, endTime),
      );
    });
  }

  private startEffect(
    sound: SoundDefinition,
    buffer: AudioBuffer,
    when?: number,
    onEnded?: () => void,
  ): AudioBufferSourceNode {
    const { context, masterGain } = this.ensureContext();
    this.stopEffectSource(sound.id);
    const source = context.createBufferSource();
    let effectGain: GainNode | null = null;
    try {
      source.buffer = buffer;
      source.loop = Boolean(sound.loop);
      const gainDb = sound.gainDb ?? 0;
      if (gainDb === 0 && !sound.exclusive) {
        source.connect(masterGain);
      } else {
        effectGain = context.createGain();
        effectGain.gain.setValueAtTime(10 ** (gainDb / 20), context.currentTime);
        source.connect(effectGain);
        effectGain.connect(masterGain);
        this.activeEffectGains.set(sound.id, effectGain);
      }
      this.activeSources.set(sound.id, source);
      source.onended = () => {
        if (this.activeSources.get(sound.id) === source) {
          this.clearEffectFade(sound.id);
          const activeGain = this.activeEffectGains.get(sound.id);
          this.activeSources.delete(sound.id);
          this.activeEffectGains.delete(sound.id);
          source.disconnect();
          activeGain?.disconnect();
          this.emit();
          onEnded?.();
        }
      };
      if (when === undefined) source.start();
      else source.start(when);
      this.emit();
      return source;
    } catch (error) {
      source.onended = null;
      if (this.activeSources.get(sound.id) === source) {
        this.activeSources.delete(sound.id);
        this.activeEffectGains.delete(sound.id);
      }
      try {
        source.stop();
      } catch {
        // La source peut ne jamais avoir démarré.
      }
      source.disconnect();
      effectGain?.disconnect();
      throw error;
    }
  }

  /** Joue un effet court ou une musique exclusive selon sa configuration. */
  async play(sound: SoundDefinition): Promise<AudioBufferSourceNode | null> {
    if (sound.stream) {
      throw new Error(`Utilise playBackground() pour « ${sound.name} ».`);
    }
    if (sound.exclusive) return this.playExclusive(sound);
    if (sound.duckBackground) {
      if (this.hasBackground()) return this.playEvent(sound);
      this.cancelEventSequence(false);
    }
    this.cancelExclusiveRequest();
    const previousRequest = this.effectRequests.get(sound.id);
    if (previousRequest !== undefined) this.cancelEffectRequest(previousRequest);
    const request = ++this.requestCounter;
    const generation = this.effectGeneration;
    const cancellation = createCancellationSignal();
    this.effectCancellations.set(request, cancellation);
    this.effectRequests.set(sound.id, request);
    this.pendingEffects.add(sound.id);
    this.emit();

    try {
      const enabling = await this.waitForRequest(cancellation.promise, this.enable());
      if (enabling === EVENT_CANCELLED || !this.isEffectRequestCurrent(sound.id, request, generation)) {
        return null;
      }
      const loaded = await this.waitForRequest(cancellation.promise, this.load(sound));
      if (loaded === EVENT_CANCELLED || !this.isEffectRequestCurrent(sound.id, request, generation)) {
        return null;
      }
      const buffer = loaded;
      const { context } = this.ensureContext();
      if (context.state !== 'running') {
        const resuming = await this.waitForRequest(cancellation.promise, this.enable());
        if (resuming === EVENT_CANCELLED || !this.isEffectRequestCurrent(sound.id, request, generation)) {
          return null;
        }
      }
      return this.startEffect(sound, buffer);
    } catch (error) {
      if (!this.isEffectRequestCurrent(sound.id, request, generation)) return null;
      this.stopEffectSource(sound.id);
      throw error;
    } finally {
      this.effectCancellations.delete(request);
      if (this.effectRequests.get(sound.id) === request) {
        this.effectRequests.delete(sound.id);
        this.pendingEffects.delete(sound.id);
        this.emit();
      }
    }
  }

  private waitForRequest<T>(
    cancellation: Promise<void>,
    promise: Promise<T>,
  ): Promise<T | typeof EVENT_CANCELLED> {
    return Promise.race([
      promise,
      cancellation.then(() => EVENT_CANCELLED),
    ]) as Promise<T | typeof EVENT_CANCELLED>;
  }

  private waitForEvent<T>(
    sequence: EventSequence,
    promise: Promise<T>,
  ): Promise<T | typeof EVENT_CANCELLED> {
    return this.waitForRequest(sequence.cancellation, promise);
  }

  private invalidateBackgroundRequest(): number {
    this.backgroundCancellation?.cancel();
    this.backgroundCancellation = null;
    this.backgroundRequest += 1;
    return this.backgroundRequest;
  }

  private cancelEffectRequest(request: number): void {
    this.effectCancellations.get(request)?.cancel();
    this.effectCancellations.delete(request);
  }

  private cancelAllEffectRequests(): void {
    for (const cancellation of this.effectCancellations.values()) cancellation.cancel();
    this.effectCancellations.clear();
  }

  private async abortCommittedTakeover(
    kind: 'background' | 'exclusive',
    request: number,
  ): Promise<void> {
    const committed = kind === 'background'
      ? this.backgroundRequest === request && this.backgroundCommittedRequest === request
      : this.exclusiveRequest === request && this.exclusiveCommittedRequest === request;
    if (committed) await this.stopAll();
  }

  private hasBackground(): boolean {
    return this.currentBackgroundId !== null
      || this.pendingBackgroundId !== null
      || this.voices.size > 0;
  }

  private restoreEventBackground(sequence: EventSequence): void {
    const voice = sequence.returnVoice;
    if (
      !voice
      || voice.disposed
      || this.currentVoice !== voice
      || this.currentBackgroundId !== sequence.returnBackgroundId
      || (!sequence.duckStarted && !voice.ducked && !voice.stopping)
    ) {
      return;
    }
    void this.fadeInVoice(voice, voice.fadeDuration).catch(() => {});
  }

  private holdVoiceForCancellation(voice: BackgroundVoice): void {
    const context = this.context;
    if (context && !voice.disposed) {
      const now = context.currentTime;
      const currentVolume = voice.gain.gain.value;
      if (typeof voice.gain.gain.cancelAndHoldAtTime === 'function') {
        voice.gain.gain.cancelAndHoldAtTime(now);
      } else {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(currentVolume, now);
      }
    }
    this.clearVoiceFade(voice);
  }

  private cancelEventSequence(restore: boolean): void {
    const sequence = this.eventSequence;
    if (!sequence) return;
    sequence.cancel();
    this.eventSequence = null;
    sequence.phase = 'cancelled';
    for (const voice of sequence.voices) {
      if (voice === sequence.returnVoice) {
        this.holdVoiceForCancellation(voice);
      } else if (restore && !voice.disposed) {
        this.disposeVoice(voice);
      }
    }
    if (sequence.source && this.activeSources.get(sequence.soundId) === sequence.source) {
      this.stopEffectSource(sequence.soundId);
    }
    if (this.effectRequests.get(sequence.soundId) === sequence.request) {
      this.effectRequests.delete(sequence.soundId);
      this.pendingEffects.delete(sequence.soundId);
    }
    if (restore) this.restoreEventBackground(sequence);
    this.emit();
  }

  private finishEventSequence(sequence: EventSequence): void {
    if (this.eventSequence !== sequence || sequence.phase !== 'playing') return;
    sequence.phase = 'returning';
    sequence.source = null;
    const voice = sequence.returnVoice;
    if (
      !voice
      || voice.disposed
      || this.currentVoice !== voice
      || this.currentBackgroundId !== sequence.returnBackgroundId
    ) {
      this.eventSequence = null;
      this.emit();
      return;
    }
    void this.fadeInVoice(voice, voice.fadeDuration).then(() => {
      if (this.eventSequence === sequence) {
        this.eventSequence = null;
        this.emit();
      }
    }).catch(() => {
      if (this.eventSequence === sequence) {
        this.eventSequence = null;
        this.emit();
      }
    });
    this.emit();
  }

  private async playEvent(sound: SoundDefinition): Promise<AudioBufferSourceNode | null> {
    const { context } = this.ensureContext();
    this.cancelExclusiveRequest();
    this.cancelEventSequence(false);
    const returnVoice = this.currentVoice && !this.currentVoice.pending && !this.currentVoice.disposed
      ? this.currentVoice
      : null;
    const returnBackgroundId = returnVoice ? this.currentBackgroundId : null;
    const request = ++this.requestCounter;
    let cancelSequence = () => {};
    const cancellation = new Promise<void>((resolve) => {
      cancelSequence = () => resolve();
    });
    const sequence: EventSequence = {
      request,
      soundId: sound.id,
      returnVoice,
      returnBackgroundId,
      voices: [],
      source: null,
      phase: 'preparing',
      duckStarted: false,
      cancellation,
      cancel: cancelSequence,
    };
    this.eventSequence = sequence;
    this.effectRequests.set(sound.id, request);
    this.pendingEffects.add(sound.id);

    // Annule une préparation de fond sans détruire la voix actuellement audible.
    this.invalidateBackgroundRequest();
    this.pendingBackgroundId = null;
    for (const voice of [...this.voices]) {
      if (voice.pending) this.disposeVoice(voice);
    }
    if (!returnVoice) {
      this.currentBackgroundId = null;
      this.currentVoice = null;
    }
    sequence.voices = [...this.voices].filter((voice) => !voice.pending && !voice.disposed);
    this.emit();

    // resume() et le chargement sont lancés dans le geste, avant le premier await.
    const enabling = this.enable();
    void enabling.catch(() => {});
    const bufferPromise = this.load(sound);
    void bufferPromise.catch(() => {});

    try {
      const enablingResult = await this.waitForEvent(sequence, enabling);
      if (enablingResult === EVENT_CANCELLED || this.eventSequence !== sequence) return null;
      sequence.duckStarted = true;
      const ducking = Promise.all(sequence.voices.map((voice) => (
        this.fadeOutVoice(voice, voice.fadeDuration, undefined, true)
      )));
      void ducking.catch(() => {});

      const buffer = await this.waitForEvent(sequence, bufferPromise);
      if (buffer === EVENT_CANCELLED || this.eventSequence !== sequence) return null;
      const duckingResult = await this.waitForEvent(sequence, ducking);
      if (duckingResult === EVENT_CANCELLED || this.eventSequence !== sequence) return null;

      // Seule la voix courante doit revenir ; les anciennes voix sortantes sont terminées.
      for (const voice of sequence.voices) {
        if (voice !== returnVoice && !voice.disposed) this.disposeVoice(voice);
      }
      if (context.state !== 'running') {
        const resumeResult = await this.waitForEvent(sequence, this.enable());
        if (resumeResult === EVENT_CANCELLED || this.eventSequence !== sequence) return null;
      }

      sequence.phase = 'playing';
      const source = this.startEffect(
        sound,
        buffer,
        undefined,
        () => this.finishEventSequence(sequence),
      );
      sequence.source = source;
      return source;
    } catch (error) {
      if (this.eventSequence !== sequence) return null;
      this.stopEffectSource(sound.id);
      this.cancelEventSequence(true);
      throw error;
    } finally {
      if (this.effectRequests.get(sound.id) === request) {
        this.effectRequests.delete(sound.id);
        this.pendingEffects.delete(sound.id);
        this.emit();
      }
    }
  }

  private clearVoiceFade(voice: BackgroundVoice): void {
    if (voice.fadeTimer !== undefined) {
      window.clearTimeout(voice.fadeTimer);
      voice.fadeTimer = undefined;
    }
    for (const resolve of voice.fadeResolvers) resolve();
    voice.fadeResolvers.clear();
  }

  private disposeVoice(voice: BackgroundVoice): void {
    if (voice.disposed) return;
    voice.disposed = true;
    voice.stopping = false;
    voice.ducked = false;
    if (voice.startTimer !== undefined) {
      window.clearTimeout(voice.startTimer);
      voice.startTimer = undefined;
    }
    for (const resolve of voice.startResolvers) resolve();
    voice.startResolvers.clear();
    this.clearVoiceFade(voice);
    voice.audio.onended = null;
    voice.audio.onerror = null;
    voice.audio.pause();
    voice.audio.removeAttribute('src');
    voice.audio.load();
    voice.source.disconnect();
    voice.gain.disconnect();
    if (this.currentVoice === voice) {
      this.currentVoice = null;
      if (this.currentBackgroundId === voice.id) this.currentBackgroundId = null;
    }
    this.voices.delete(voice);
  }

  private fadeOutVoice(
    voice: BackgroundVoice,
    duration: number,
    startTime?: number,
    duck = false,
  ): Promise<void> {
    if (voice.disposed) return Promise.resolve();
    if (voice.pending) {
      this.disposeVoice(voice);
      return Promise.resolve();
    }
    const context = this.context;
    if (!context) {
      this.disposeVoice(voice);
      return Promise.resolve();
    }
    this.clearVoiceFade(voice);

    const now = startTime ?? context.currentTime;
    const currentVolume = voice.gain.gain.value;
    voice.stopping = true;
    voice.ducked = false;
    if (typeof voice.gain.gain.cancelAndHoldAtTime === 'function') {
      voice.gain.gain.cancelAndHoldAtTime(now);
    } else {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(currentVolume, now);
    }
    scheduleFadeOut(voice.gain.gain, now, duration, currentVolume);

    const endTime = now + duration + (duck ? 0 : 0.04);
    return new Promise((resolve) => {
      voice.fadeResolvers.add(resolve);
      const finishFade = () => {
        const remaining = remainingAudioTimeMs(context, endTime);
        if (remaining > 0) {
          voice.fadeTimer = window.setTimeout(finishFade, audioTimerRetryMs(remaining));
          return;
        }
        voice.fadeTimer = undefined;
        voice.fadeResolvers.delete(resolve);
        if (duck && !voice.disposed) {
          // Ne pas disposer la voix : elle restera silencieuse puis sera restaurée.
          voice.stopping = false;
          voice.ducked = true;
        } else if (!voice.disposed) {
          this.disposeVoice(voice);
        }
        this.emit();
        resolve();
      };
      voice.fadeTimer = window.setTimeout(
        finishFade,
        remainingAudioTimeMs(context, endTime),
      );
    });
  }

  private fadeInVoice(voice: BackgroundVoice, duration: number, startTime?: number): Promise<void> {
    if (voice.disposed) return Promise.resolve();
    const context = this.context;
    if (!context) {
      voice.stopping = false;
      voice.ducked = false;
      return Promise.resolve();
    }
    this.clearVoiceFade(voice);

    const now = startTime ?? context.currentTime;
    const currentVolume = voice.gain.gain.value;
    voice.stopping = true;
    voice.ducked = false;
    if (typeof voice.gain.gain.cancelAndHoldAtTime === 'function') {
      voice.gain.gain.cancelAndHoldAtTime(now);
    } else {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(currentVolume, now);
    }
    if (duration <= 0) {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(1, now);
    } else {
      scheduleFadeInFrom(voice.gain.gain, now, duration, currentVolume);
    }

    const endTime = now + duration + 0.04;
    return new Promise((resolve) => {
      voice.fadeResolvers.add(resolve);
      const finishFade = () => {
        const remaining = remainingAudioTimeMs(context, endTime);
        if (remaining > 0) {
          voice.fadeTimer = window.setTimeout(finishFade, audioTimerRetryMs(remaining));
          return;
        }
        voice.fadeTimer = undefined;
        voice.fadeResolvers.delete(resolve);
        if (!voice.disposed) {
          voice.stopping = false;
          voice.ducked = false;
        }
        this.emit();
        resolve();
      };
      voice.fadeTimer = window.setTimeout(
        finishFade,
        remainingAudioTimeMs(context, endTime),
      );
    });
  }

  private waitForStart(voice: BackgroundVoice, duration: number): Promise<void> {
    if (duration <= 0 || voice.disposed) return Promise.resolve();
    return new Promise((resolve) => {
      voice.startResolvers.add(resolve);
      voice.startTimer = window.setTimeout(() => {
        voice.startTimer = undefined;
        voice.startResolvers.delete(resolve);
        resolve();
      }, duration * 1000);
    });
  }

  /** Prépare une scène et applique son délai et son fondu entrant configurés. */
  async playBackground(sound: SoundDefinition, intro?: SoundDefinition): Promise<boolean> {
    if (sound.playback !== 'background' || !sound.stream) {
      throw new Error(`« ${sound.name} » n’est pas une musique streaming.`);
    }
    if (intro && (intro.playback === 'background' || intro.stream)) {
      throw new Error(`« ${intro.name} » ne peut pas être une intro streaming.`);
    }
    this.cancelExclusiveRequest();
    const { context, masterGain } = this.ensureContext();
    const previousVoice = this.currentVoice;
    const previousBackgroundId = this.currentBackgroundId;
    const request = this.invalidateBackgroundRequest();
    this.backgroundCommittedRequest = null;
    const cancellation = createCancellationSignal();
    this.backgroundCancellation = cancellation;
    const startDelay = Math.max(0, sound.startDelay ?? 0);
    this.backgroundIds.add(sound.id);
    this.pendingBackgroundId = sound.id;

    // L’ancienne musique continue pendant la préparation de la nouvelle scène.
    for (const voice of [...this.voices]) {
      if (voice.pending) this.disposeVoice(voice);
    }
    this.emit();

    // resume() et play() sont appelés dans le même geste utilisateur, avant tout await.
    const enabling = this.enable();
    void enabling.catch(() => {});
    const audio = new Audio();
    audio.loop = Boolean(sound.loop);
    audio.preload = 'none';
    audio.src = sound.file;
    const source = context.createMediaElementSource(audio);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    source.connect(gain);
    gain.connect(masterGain);
    const voice: BackgroundVoice = {
      id: sound.id,
      audio,
      source,
      gain,
      fadeDuration: sound.fadeDuration ?? BACKGROUND_FADE_SECONDS,
      fadeInDuration: Math.max(
        0,
        sound.fadeInDuration ?? sound.fadeDuration ?? BACKGROUND_FADE_SECONDS,
      ),
      pending: true,
      stopping: false,
      disposed: false,
      startTimer: undefined,
      startResolvers: new Set(),
      fadeTimer: undefined,
      fadeResolvers: new Set(),
      ducked: false,
    };
    this.voices.add(voice);
    audio.onerror = () => {
      this.disposeVoice(voice);
      this.emit();
    };
    audio.onended = () => {
      this.disposeVoice(voice);
      this.emit();
    };

    let introRequest = 0;
    const introGeneration = this.effectGeneration;
    let introSource: AudioBufferSourceNode | null = null;
    let transitionStarted = false;
    let succeeded = false;
    if (intro) {
      introRequest = ++this.requestCounter;
      this.effectRequests.set(intro.id, introRequest);
      this.pendingEffects.add(intro.id);
      this.emit();
    }
    const clearIntroRequest = (): void => {
      if (intro && this.effectRequests.get(intro.id) === introRequest) {
        this.effectRequests.delete(intro.id);
        this.pendingEffects.delete(intro.id);
        this.emit();
      }
    };
    const preparationIsCurrent = (): boolean => (
      request === this.backgroundRequest
      && !voice.disposed
      && (!intro || this.isEffectRequestCurrent(intro.id, introRequest, introGeneration))
    );

    try {
      const playback = audio.play();
      void playback.catch(() => {});
      const introBufferPromise = intro ? this.load(intro) : Promise.resolve(null);
      void introBufferPromise.catch(() => {});
      const enablingResult = await this.waitForRequest(cancellation.promise, enabling);
      if (enablingResult === EVENT_CANCELLED) {
        this.disposeVoice(voice);
        return false;
      }
      const preparation = await this.waitForRequest(
        cancellation.promise,
        Promise.all([playback, introBufferPromise]),
      );
      if (preparation === EVENT_CANCELLED) {
        this.disposeVoice(voice);
        return false;
      }
      const [, introBuffer] = preparation;
      if (!preparationIsCurrent()) {
        this.disposeVoice(voice);
        return false;
      }
      if (context.state !== 'running') {
        const resumeResult = await this.waitForRequest(cancellation.promise, this.enable());
        if (resumeResult === EVENT_CANCELLED) {
          this.disposeVoice(voice);
          return false;
        }
        if (!preparationIsCurrent()) {
          this.disposeVoice(voice);
          return false;
        }
      }

      const introStart = context.currentTime;
      const outgoing = [...this.voices].filter((candidate) => candidate !== voice);
      audio.currentTime = 0;

      // Démarrer l'intro avant le relais évite de perdre l'ancien propriétaire si elle échoue.
      if (intro && introBuffer) {
        introSource = this.startEffect(intro, introBuffer, introStart);
        clearIntroRequest();
      }

      // Le nouveau fond prend le relais seulement lorsqu'il est prêt ; en cas d’échec
      // pendant la préparation, le cycle précédent conserve la restauration.
      // Après ce point, toute annulation ou erreur déclenche l'arrêt complet de sécurité.
      this.backgroundCommittedRequest = request;
      this.cancelEventSequence(false);
      if (startDelay > 0) {
        // L’intro et le fondu sortant commencent ensemble ; le fond reste muet.
        transitionStarted = true;
        gain.gain.cancelScheduledValues(introStart);
        gain.gain.setValueAtTime(0, introStart);
        this.currentBackgroundId = null;
        this.currentVoice = null;
        for (const candidate of outgoing) {
          void this.fadeOutVoice(candidate, candidate.fadeDuration, introStart);
        }
        this.emit();
        const startResult = await this.waitForRequest(
          cancellation.promise,
          this.waitForStart(voice, startDelay),
        );
        if (startResult === EVENT_CANCELLED) {
          await this.abortCommittedTakeover('background', request);
          this.disposeVoice(voice);
          return false;
        }
        if (request !== this.backgroundRequest || voice.disposed) {
          await this.abortCommittedTakeover('background', request);
          this.disposeVoice(voice);
          return false;
        }
        if (context.state !== 'running') {
          const resumeResult = await this.waitForRequest(cancellation.promise, this.enable());
          if (resumeResult === EVENT_CANCELLED) {
            await this.abortCommittedTakeover('background', request);
            this.disposeVoice(voice);
            return false;
          }
          if (request !== this.backgroundRequest || voice.disposed) {
            await this.abortCommittedTakeover('background', request);
            this.disposeVoice(voice);
            return false;
          }
        }

        // Réinitialiser la piste muette évite de démarrer le morceau à 2 s.
        const startTime = context.currentTime;
        audio.currentTime = 0;
        scheduleBackgroundStart(gain.gain, startTime, voice.fadeInDuration);
        voice.pending = false;
        this.pendingBackgroundId = null;
        this.currentBackgroundId = sound.id;
        this.currentVoice = voice;
      } else {
        transitionStarted = true;
        scheduleBackgroundStart(gain.gain, introStart, voice.fadeInDuration);
        voice.pending = false;
        this.pendingBackgroundId = null;
        this.currentBackgroundId = sound.id;
        this.currentVoice = voice;
        for (const candidate of outgoing) {
          void this.fadeOutVoice(candidate, candidate.fadeDuration, introStart);
        }
      }

      this.emit();
      succeeded = true;
      return true;
    } catch (error) {
      const cancelled = request !== this.backgroundRequest;
      await this.abortCommittedTakeover('background', request);
      this.disposeVoice(voice);
      if (!cancelled) {
        if (this.pendingBackgroundId === sound.id) this.pendingBackgroundId = null;
        if (!transitionStarted && (!previousVoice || !previousVoice.disposed)) {
          this.currentVoice = previousVoice;
          this.currentBackgroundId = previousBackgroundId;
        }
        this.emit();
        throw error;
      }
      return false;
    } finally {
      if (!succeeded && intro && introSource && this.activeSources.get(intro.id) === introSource) {
        this.stopEffectSource(intro.id);
      }
      if (this.backgroundCommittedRequest === request) this.backgroundCommittedRequest = null;
      if (this.backgroundCancellation === cancellation) this.backgroundCancellation = null;
      clearIntroRequest();
    }
  }

  private cancelExclusiveRequest(): void {
    const hadPending = this.pendingExclusiveId !== null
      || this.exclusiveTimer !== undefined
      || this.exclusiveWaitResolvers.size > 0;
    this.exclusiveCancellation?.cancel();
    this.exclusiveCancellation = null;
    this.exclusiveRequest += 1;
    this.pendingExclusiveId = null;
    if (this.exclusiveTimer !== undefined) {
      window.clearTimeout(this.exclusiveTimer);
      this.exclusiveTimer = undefined;
    }
    for (const resolve of this.exclusiveWaitResolvers) resolve();
    this.exclusiveWaitResolvers.clear();
    if (hadPending) this.emit();
  }

  private waitForExclusive(targetTime: number): Promise<void> {
    const context = this.context;
    if (!context) return Promise.resolve();
    const initialDelay = remainingAudioTimeMs(context, targetTime);
    if (initialDelay <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      this.exclusiveWaitResolvers.add(resolve);
      const finishWait = () => {
        const remaining = remainingAudioTimeMs(context, targetTime);
        if (remaining > 0) {
          this.exclusiveTimer = window.setTimeout(finishWait, audioTimerRetryMs(remaining));
          return;
        }
        this.exclusiveTimer = undefined;
        this.exclusiveWaitResolvers.delete(resolve);
        resolve();
      };
      this.exclusiveTimer = window.setTimeout(finishWait, initialDelay);
    });
  }

  private async playExclusive(sound: SoundDefinition): Promise<AudioBufferSourceNode | null> {
    const { context } = this.ensureContext();
    this.cancelExclusiveRequest();
    this.exclusiveCommittedRequest = null;
    const request = this.exclusiveRequest;
    const cancellation = createCancellationSignal();
    this.exclusiveCancellation = cancellation;
    const duckedSequence = this.eventSequence;
    const duckedRequest = duckedSequence
      ? this.effectRequests.get(duckedSequence.soundId)
      : undefined;
    const duckedPending = duckedSequence
      ? this.pendingEffects.has(duckedSequence.soundId)
      : false;
    this.exclusiveIds.add(sound.id);
    this.pendingExclusiveId = sound.id;

    // Invalide les démarrages en attente et coupe immédiatement les bruitages courts.
    this.effectGeneration += 1;
    this.cancelAllEffectRequests();
    this.effectRequests.clear();
    this.pendingEffects.clear();
    if (duckedSequence && duckedPending && this.eventSequence === duckedSequence) {
      // Conserver l’état du cycle jusqu’au relais ou jusqu’à son propre échec.
      if (duckedRequest !== undefined) {
        this.effectRequests.set(duckedSequence.soundId, duckedRequest);
      }
      this.pendingEffects.add(duckedSequence.soundId);
    }
    this.invalidateBackgroundRequest();
    this.pendingBackgroundId = null;
    for (const id of [...this.activeSources.keys()]) {
      if (duckedSequence && this.eventSequence === duckedSequence && id === duckedSequence.soundId) {
        continue;
      }
      if (!this.exclusiveIds.has(id)) this.stopEffectSource(id);
    }
    for (const voice of [...this.voices]) {
      if (voice.pending) this.disposeVoice(voice);
    }
    this.emit();

    // resume() et le chargement sont lancés dans le geste, avant le premier await.
    const enabling = this.enable();
    void enabling.catch(() => {});
    const bufferPromise = this.load(sound);
    void bufferPromise.catch(() => {});

    try {
      const enablingResult = await this.waitForRequest(cancellation.promise, enabling);
      if (enablingResult === EVENT_CANCELLED || request !== this.exclusiveRequest) return null;
      const buffer = await this.waitForRequest(cancellation.promise, bufferPromise);
      if (buffer === EVENT_CANCELLED || request !== this.exclusiveRequest) return null;

      // Ne couper le cycle précédent qu’au moment où la fin exclusive prend le relais.
      // Après ce point, toute annulation ou erreur déclenche l'arrêt complet de sécurité.
      this.exclusiveCommittedRequest = request;
      this.cancelEventSequence(false);
      const startTime = context.currentTime;
      let hasMusicFade = false;
      this.currentBackgroundId = null;
      this.currentVoice = null;
      for (const id of [...this.activeSources.keys()]) {
        if (this.exclusiveIds.has(id) && this.activeEffectGains.has(id)) {
          hasMusicFade = true;
          void this.fadeOutEffect(id, BACKGROUND_FADE_SECONDS, startTime);
        } else {
          this.stopEffectSource(id);
        }
      }
      for (const voice of [...this.voices]) {
        if (voice.pending || voice.disposed) continue;
        hasMusicFade = true;
        void this.fadeOutVoice(voice, BACKGROUND_FADE_SECONDS, startTime);
      }
      this.emit();

      if (hasMusicFade) {
        const fadeResult = await this.waitForRequest(
          cancellation.promise,
          this.waitForExclusive(startTime + BACKGROUND_FADE_SECONDS),
        );
        if (fadeResult === EVENT_CANCELLED || request !== this.exclusiveRequest) {
          await this.abortCommittedTakeover('exclusive', request);
          return null;
        }
      }
      if (context.state !== 'running') {
        const resumeResult = await this.waitForRequest(cancellation.promise, this.enable());
        if (resumeResult === EVENT_CANCELLED || request !== this.exclusiveRequest) {
          await this.abortCommittedTakeover('exclusive', request);
          return null;
        }
      }

      this.pendingExclusiveId = null;
      return this.startEffect(sound, buffer);
    } catch (error) {
      const cancelled = request !== this.exclusiveRequest;
      await this.abortCommittedTakeover('exclusive', request);
      if (cancelled) return null;
      this.pendingExclusiveId = null;
      this.emit();
      throw error;
    } finally {
      if (this.exclusiveCommittedRequest === request) this.exclusiveCommittedRequest = null;
      if (this.exclusiveCancellation === cancellation) this.exclusiveCancellation = null;
      if (request === this.exclusiveRequest && this.pendingExclusiveId === sound.id) {
        this.pendingExclusiveId = null;
        this.emit();
      }
    }
  }

  private async stopBackground(id: string): Promise<void> {
    const wasPending = this.pendingBackgroundId === id;
    const wasCurrent = this.currentBackgroundId === id;
    if (!wasPending && !wasCurrent) return;

    this.invalidateBackgroundRequest();
    this.pendingBackgroundId = null;
    if (wasCurrent) {
      this.currentBackgroundId = null;
      if (this.currentVoice?.id === id) this.currentVoice = null;
    }
    for (const voice of [...this.voices]) {
      if (voice.pending) this.disposeVoice(voice);
    }

    const fades = [...this.voices]
      .filter((voice) => voice.id === id && !voice.pending)
      .map((voice) => this.fadeOutVoice(voice, voice.fadeDuration));
    this.emit();
    await Promise.all(fades);
    this.emit();
  }

  /** Arrête un effet court immédiatement ou une musique avec son fondu sortant. */
  async stop(id: string): Promise<void> {
    const backgroundCommitted = this.backgroundCommittedRequest === this.backgroundRequest;
    const exclusiveCommitted = this.exclusiveCommittedRequest === this.exclusiveRequest;
    const isCommittedTakeover = (
      (backgroundCommitted && (this.pendingBackgroundId === id || this.currentBackgroundId === id))
      || (exclusiveCommitted && this.pendingExclusiveId === id)
    );
    if (isCommittedTakeover) {
      await this.stopAll();
      return;
    }
    const isPendingTakeover = (
      (!backgroundCommitted && this.pendingBackgroundId === id && this.currentBackgroundId !== id)
      || (!exclusiveCommitted && this.pendingExclusiveId === id && !this.activeSources.has(id))
    );
    this.cancelExclusiveRequest();
    if (this.eventSequence?.soundId === id && this.eventSequence.phase !== 'returning') {
      this.cancelEventSequence(true);
      return;
    }
    if (!isPendingTakeover && (this.backgroundIds.has(id) || this.exclusiveIds.has(id))) {
      this.cancelEventSequence(false);
    }
    if (this.backgroundIds.has(id)) {
      await this.stopBackground(id);
      return;
    }
    if (this.exclusiveIds.has(id) && this.activeSources.has(id)) {
      const fading = this.fadeOutEffect(id, BACKGROUND_FADE_SECONDS);
      this.emit();
      await fading;
      this.emit();
      return;
    }
    const effectRequest = this.effectRequests.get(id);
    if (effectRequest !== undefined) this.cancelEffectRequest(effectRequest);
    this.effectRequests.delete(id);
    this.pendingEffects.delete(id);
    this.stopEffectSource(id);
    this.emit();
  }

  /** Coupe immédiatement les effets, les musiques et les démarrages en attente. */
  async stopAll(): Promise<void> {
    this.cancelExclusiveRequest();
    this.cancelEventSequence(false);
    this.cancelAllEffectRequests();
    this.backgroundCommittedRequest = null;
    this.exclusiveCommittedRequest = null;
    this.effectGeneration += 1;
    this.effectRequests.clear();
    this.pendingEffects.clear();
    for (const id of [...this.activeSources.keys()]) this.stopEffectSource(id);
    for (const id of [...this.effectFades.keys()]) this.clearEffectFade(id);

    this.invalidateBackgroundRequest();
    this.pendingBackgroundId = null;
    this.currentBackgroundId = null;
    this.currentVoice = null;
    for (const voice of [...this.voices]) this.disposeVoice(voice);
    this.emit();
  }

  isActive(id: string): boolean {
    return this.activeSources.has(id)
      || this.pendingEffects.has(id)
      || this.pendingBackgroundId === id
      || this.pendingExclusiveId === id
      || this.currentBackgroundId === id;
  }

  isPending(id: string): boolean {
    return this.pendingEffects.has(id)
      || this.pendingBackgroundId === id
      || this.pendingExclusiveId === id;
  }

  isBackground(id: string): boolean {
    return this.backgroundIds.has(id);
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
    if (!this.masterGain || !this.context) return;
    const value = this.muted ? 0 : this.volume;
    this.masterGain.gain.setValueAtTime(value, this.context.currentTime);
  }

  async preload(sounds: readonly SoundDefinition[]): Promise<PreloadResult> {
    const preloadable = sounds.filter((sound) => !sound.stream);
    const skipped = sounds.length - preloadable.length;
    if (!this.enabled || this.context?.state !== 'running') {
      await this.enable();
    }

    const errors: PreloadFailure[] = [];
    let loaded = 0;
    await Promise.all(
      preloadable.map(async (sound) => {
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
      failed: preloadable.length - loaded,
      skipped,
      errors,
    };
  }
}
