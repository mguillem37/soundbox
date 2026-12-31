import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioEngine } from '../src/audio.ts';
import { SOUND_CATALOG, getSoundsByCategory } from '../src/sounds.ts';

const clock = {
  now: 0,
  nextId: 1,
  tasks: new Map(),
  setTimeout(callback, delay) {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.now + delay, callback });
    return id;
  },
  clearTimeout(id) {
    this.tasks.delete(id);
  },
  tick(duration) {
    const target = this.now + duration;
    while (true) {
      const due = [...this.tasks.entries()]
        .filter(([, task]) => task.at <= target)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, task] = due;
      this.now = task.at;
      this.tasks.delete(id);
      task.callback();
    }
    this.now = target;
  },
};

class FakeParam {
  value = 0;
  events = [];
  setValueAtTime(value, time) {
    this.value = value;
    this.events.push({ type: 'set', value, time });
  }
  linearRampToValueAtTime(value, time) {
    this.value = value;
    this.events.push({ type: 'linear', value, time });
  }
  cancelScheduledValues(time) {
    this.events.push({ type: 'cancel', time });
  }
  cancelAndHoldAtTime(time) {
    this.events.push({ type: 'hold', time });
  }
}

class FakeGain {
  gain = new FakeParam();
  connectedTo = null;
  disconnected = false;
  connect(target) { this.connectedTo = target; }
  disconnect() { this.disconnected = true; }
}

class FakeBufferSource {
  static throwOnStart = false;
  buffer = null;
  loop = false;
  onended = null;
  started = false;
  stopped = false;
  disconnected = false;
  startWhen = null;
  constructor(context) { this.context = context; }
  connect(target) { this.connectedTo = target; }
  disconnect() { this.disconnected = true; }
  start(when) {
    if (FakeBufferSource.throwOnStart) throw new Error('start refusé');
    this.started = true;
    this.startWhen = when ?? this.context.currentTime;
  }
  stop() { this.stopped = true; }
}

class FakeMediaSource {
  disconnected = false;
  constructor(audio) { this.audio = audio; }
  connect(target) { this.connectedTo = target; }
  disconnect() { this.disconnected = true; }
}

class FakeContext {
  static instances = [];
  static resumeSetsRunning = true;
  static freezeTime = false;
  static frozenTime = 0;
  static timeOffset = 0;
  state = 'suspended';
  destination = {};
  onstatechange = null;
  resumeCalls = 0;
  gains = [];
  sources = [];
  mediaSources = [];
  constructor() { FakeContext.instances.push(this); }
  get currentTime() {
    return FakeContext.freezeTime
      ? FakeContext.frozenTime
      : clock.now / 1000 + FakeContext.timeOffset;
  }
  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createBufferSource() {
    const source = new FakeBufferSource(this);
    this.sources.push(source);
    return source;
  }
  createMediaElementSource(audio) {
    const source = new FakeMediaSource(audio);
    this.mediaSources.push(source);
    return source;
  }
  async decodeAudioData() { return { duration: 1 }; }
  async resume() {
    this.resumeCalls += 1;
    if (FakeContext.resumeSetsRunning) this.state = 'running';
    this.onstatechange?.();
  }
}

class FakeAudio {
  static instances = [];
  static playCurrentTime = 0;
  static deferNextPlay = null;
  loop = false;
  preload = 'auto';
  currentTime = 0;
  src = '';
  paused = true;
  playCalls = 0;
  pauseCalls = 0;
  loadCalls = 0;
  onended = null;
  onerror = null;
  constructor() { FakeAudio.instances.push(this); }
  play() {
    this.playCalls += 1;
    this.paused = false;
    this.currentTime = FakeAudio.playCurrentTime;
    if (FakeAudio.deferNextPlay) {
      const deferred = FakeAudio.deferNextPlay;
      FakeAudio.deferNextPlay = null;
      return deferred.promise;
    }
    return Promise.resolve();
  }
  pause() {
    this.pauseCalls += 1;
    this.paused = true;
  }
  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
  load() { this.loadCalls += 1; }
}

let fetchCalls = [];
function okResponse() {
  return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
}
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
async function flush() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
}
function reset() {
  clock.now = 0;
  clock.nextId = 1;
  clock.tasks.clear();
  FakeContext.instances = [];
  FakeContext.resumeSetsRunning = true;
  FakeContext.freezeTime = false;
  FakeContext.frozenTime = 0;
  FakeContext.timeOffset = 0;
  FakeBufferSource.throwOnStart = false;
  FakeAudio.instances = [];
  FakeAudio.playCurrentTime = 0;
  FakeAudio.deferNextPlay = null;
  fetchCalls = [];
  globalThis.window = {
    AudioContext: FakeContext,
    setTimeout: (callback, delay) => clock.setTimeout(callback, delay),
    clearTimeout: (id) => clock.clearTimeout(id),
  };
  globalThis.Audio = FakeAudio;
  globalThis.fetch = async (url) => {
    fetchCalls.push(url);
    return okResponse();
  };
}
function effect(id) {
  return {
    id,
    name: id,
    description: '',
    file: `./assets/audio/${id}.wav`,
    category: 'event',
    loop: false,
    durationLabel: '1 s',
  };
}
function background(id) {
  return {
    ...effect(id),
    file: `./assets/audio/backgrounds/${id}.mp3`,
    category: 'atmosphere',
    loop: true,
    durationLabel: 'boucle',
    playback: 'background',
    stream: true,
    fadeDuration: 5,
  };
}
function linearEvent(gain, value) {
  return gain.gain.events.find((event) => event.type === 'linear' && event.value === value);
}
function assetStem(path) {
  return path.split('/').pop().replace(/\.[^.]+$/, '');
}

test('le catalogue expose 44 boutons et les bonnes introductions', () => {
  reset();
  assert.equal(SOUND_CATALOG.length, 45);
  assert.equal(SOUND_CATALOG.filter((sound) => !sound.hidden).length, 44);
  assert.equal(getSoundsByCategory('atmosphere').length, 4);
  assert.equal(getSoundsByCategory('role').length, 32);
  assert.equal(getSoundsByCategory('event').length, 6);
  assert.equal(getSoundsByCategory('ending').length, 2);
  assert.deepEqual(
    SOUND_CATALOG.filter((sound) => sound.duckBackground).map((sound) => sound.id).sort(),
    [
      'changement-phase',
      'elimination-loup',
      'elimination-villageois',
      'mort-du-couple',
      'revelation',
      'tomber-amoureux',
    ],
  );
  const backgrounds = SOUND_CATALOG.filter((sound) => sound.playback === 'background');
  assert.equal(backgrounds.length, 4);
  for (const sound of backgrounds) assert.equal(sound.fadeDuration, 5);
  const expectedIntros = { nuit: 'loup-garou', jour: 'cri-coq', 'attaque-loup': 'loup-garou' };
  for (const [id, introId] of Object.entries(expectedIntros)) {
    assert.equal(SOUND_CATALOG.find((sound) => sound.id === id)?.introId, introId);
  }
  assert.equal(SOUND_CATALOG.find((sound) => sound.id === 'vote')?.introId, undefined);
  assert.equal(SOUND_CATALOG.find((sound) => sound.id === 'cri-coq')?.hidden, true);
  assert.equal(SOUND_CATALOG.find((sound) => sound.id === 'cri-coq')?.duckBackground, undefined);
  const captain = SOUND_CATALOG.find((sound) => sound.id === 'capitaine');
  assert.equal(captain?.name, 'Le Capitaine');
  assert.equal(captain?.category, 'role');
  assert.equal(captain?.file, './assets/audio/fanfare-capitaine.mp3');
  assert.equal(captain?.image, './assets/images/villageois.jpg');
  assert.equal(captain?.loop, false);
  assert.equal(captain?.durationLabel, '17,9 s');
  const cupid = SOUND_CATALOG.find((sound) => sound.id === 'cupidon');
  assert.equal(cupid?.file, './assets/audio/cupidon.mp3');
  assert.equal(cupid?.image, './assets/images/cupidon.jpg');
  assert.equal(cupid?.loop, false);
  assert.equal(cupid?.durationLabel, '31,5 s');
  const fallingInLove = SOUND_CATALOG.find((sound) => sound.id === 'tomber-amoureux');
  assert.equal(fallingInLove?.name, 'Tomber amoureux');
  assert.equal(fallingInLove?.category, 'event');
  assert.equal(fallingInLove?.event, 'tomber-amoureux');
  assert.equal(fallingInLove?.file, './assets/audio/cupidon.mp3');
  assert.equal(fallingInLove?.image, './assets/images/cupidon.jpg');
  assert.equal(fallingInLove?.file, cupid?.file);
  assert.equal(fallingInLove?.image, cupid?.image);
  assert.equal(fallingInLove?.loop, false);
  assert.equal(fallingInLove?.durationLabel, '31,5 s');
  assert.equal(fallingInLove?.duckBackground, true);
  assert.equal(fallingInLove?.exclusive, undefined);
  assert.equal(fallingInLove?.playback, undefined);
  assert.equal(fallingInLove?.stream, undefined);
  assert.ok(fallingInLove);
  assert.equal(assetStem(fallingInLove.file), assetStem(fallingInLove.image));
  assert.deepEqual(
    SOUND_CATALOG.filter((sound) => sound.file === './assets/audio/cupidon.mp3')
      .map((sound) => sound.id)
      .sort(),
    ['cupidon', 'tomber-amoureux'],
  );
  const crow = SOUND_CATALOG.find((sound) => sound.id === 'corbeau');
  assert.equal(crow?.file, './assets/audio/corbeau.mp3');
  assert.equal(crow?.image, './assets/images/corbeau.jpg');
  assert.equal(crow?.loop, false);
  assert.equal(crow?.durationLabel, '7,5 s');
  assert.equal(crow?.gainDb, 8);
  const judge = SOUND_CATALOG.find((sound) => sound.id === 'juge');
  assert.equal(judge?.file, './assets/audio/juge.mp3');
  assert.equal(judge?.image, './assets/images/juge.jpg');
  assert.equal(judge?.loop, false);
  assert.equal(judge?.durationLabel, '2,1 s');
  const bear = SOUND_CATALOG.find((sound) => sound.id === 'montreur');
  assert.equal(bear?.file, './assets/audio/montreur.mp3');
  assert.equal(bear?.image, './assets/images/montreur.jpg');
  assert.equal(bear?.loop, false);
  assert.equal(bear?.durationLabel, '1,3 s');
  assert.equal(bear?.gainDb, 8);
  const wolfElimination = SOUND_CATALOG.find((sound) => sound.id === 'elimination-loup');
  assert.equal(wolfElimination?.name, 'Élimination loup');
  assert.equal(wolfElimination?.category, 'event');
  assert.equal(wolfElimination?.file, './assets/audio/crane-de-loup-garou-en-flammes.mp3');
  assert.equal(wolfElimination?.image, './assets/images/crane-de-loup-garou-en-flammes.jpg');
  assert.equal(wolfElimination?.loop, false);
  assert.equal(wolfElimination?.durationLabel, '12,9 s');
  assert.equal(wolfElimination?.exclusive, undefined);
  assert.equal(wolfElimination?.playback, undefined);
  const villagerElimination = SOUND_CATALOG.find((sound) => sound.id === 'elimination-villageois');
  assert.equal(villagerElimination?.name, 'Élimination villageois');
  assert.equal(villagerElimination?.category, 'event');
  assert.equal(villagerElimination?.file, './assets/audio/crane-de-humain-en-flammes.mp3');
  assert.equal(villagerElimination?.image, './assets/images/crane-de-humain-en-flammes.jpg');
  assert.equal(villagerElimination?.loop, false);
  assert.equal(villagerElimination?.durationLabel, '9,8 s');
  assert.equal(villagerElimination?.exclusive, undefined);
  assert.equal(villagerElimination?.playback, undefined);
  assert.ok(wolfElimination);
  assert.ok(villagerElimination);
  assert.equal(assetStem(wolfElimination.file), assetStem(wolfElimination.image));
  assert.equal(assetStem(villagerElimination.file), assetStem(villagerElimination.image));
  assert.equal(SOUND_CATALOG.some((sound) => sound.id === 'elimination'), false);
  const coupleDeath = SOUND_CATALOG.find((sound) => sound.id === 'mort-du-couple');
  assert.equal(coupleDeath?.name, 'Mort du couple');
  assert.equal(coupleDeath?.category, 'event');
  assert.equal(coupleDeath?.file, './assets/audio/desespoir-amoureux.mp3');
  assert.equal(coupleDeath?.image, './assets/images/cupidon.jpg');
  assert.equal(coupleDeath?.loop, false);
  assert.equal(coupleDeath?.durationLabel, '20,2 s');
  assert.equal(coupleDeath?.duckBackground, true);
  assert.equal(coupleDeath?.exclusive, undefined);
  assert.equal(coupleDeath?.playback, undefined);
  assert.equal(coupleDeath?.stream, undefined);
  assert.ok(coupleDeath);
  assert.notEqual(assetStem(coupleDeath.file), assetStem(coupleDeath.image));
  assert.equal(SOUND_CATALOG.filter((sound) => sound.image === './assets/images/cupidon.jpg').length, 3);
  assert.deepEqual(
    SOUND_CATALOG.filter((sound) => sound.image === './assets/images/cupidon.jpg')
      .map((sound) => sound.id)
      .sort(),
    ['cupidon', 'mort-du-couple', 'tomber-amoureux'],
  );
  const victory = SOUND_CATALOG.find((sound) => sound.id === 'victoire');
  assert.equal(victory?.category, 'ending');
  assert.equal(victory?.ending, 'victoire');
  assert.equal(victory?.event, undefined);
  assert.equal(victory?.duckBackground, undefined);
  assert.equal(victory?.file, './assets/audio/victoire.mp3');
  assert.equal(victory?.loop, false);
  assert.equal(victory?.durationLabel, '1 min 44 s');
  assert.equal(victory?.exclusive, true);
  const hunter = SOUND_CATALOG.find((sound) => sound.id === 'chasseur');
  assert.equal(hunter?.file, './assets/audio/chasseur.mp3');
  assert.equal(hunter?.image, './assets/images/chasseur.jpg');
  assert.equal(hunter?.loop, false);
  assert.equal(hunter?.durationLabel, '3 s');
  const defeat = SOUND_CATALOG.find((sound) => sound.id === 'defaite');
  assert.equal(defeat?.category, 'ending');
  assert.equal(defeat?.ending, 'defaite');
  assert.equal(defeat?.event, undefined);
  assert.equal(defeat?.duckBackground, undefined);
  assert.equal(defeat?.file, './assets/audio/defaite.mp3');
  assert.equal(defeat?.loop, false);
  assert.equal(defeat?.durationLabel, '5 min 46 s');
  assert.equal(defeat?.exclusive, true);
});

test('le préchargement ignore les quatre musiques streaming', async () => {
  reset();
  const engine = new AudioEngine();
  const result = await engine.preload(SOUND_CATALOG);
  assert.equal(result.loaded, 41);
  assert.equal(result.failed, 0);
  assert.equal(result.skipped, 4);
  assert.equal(fetchCalls.some((url) => url.includes('/backgrounds/')), false);
  assert.equal(FakeAudio.instances.length, 0);
});

test('les éliminations sont des effets courts indépendants et arrêtables', async () => {
  reset();
  const wolf = SOUND_CATALOG.find((sound) => sound.id === 'elimination-loup');
  const villager = SOUND_CATALOG.find((sound) => sound.id === 'elimination-villageois');
  assert.ok(wolf);
  assert.ok(villager);
  const engine = new AudioEngine();
  const wolfSource = await engine.play(wolf);
  const villagerSource = await engine.play(villager);
  const context = FakeContext.instances[0];
  assert.ok(wolfSource);
  assert.ok(villagerSource);
  assert.equal(context.sources.length, 2);
  assert.equal(wolfSource.loop, false);
  assert.equal(villagerSource.loop, false);
  assert.equal(wolfSource.connectedTo, context.gains[0]);
  assert.equal(villagerSource.connectedTo, context.gains[0]);
  assert.equal(context.gains.length, 1);
  assert.deepEqual(engine.state.activeIds, ['elimination-loup', 'elimination-villageois']);
  await engine.stopAll();
  assert.equal(wolfSource.stopped, true);
  assert.equal(villagerSource.stopped, true);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);
});

test('une intro et son fond démarrent au même t0 avec un fondu adouci de 5 s', async () => {
  reset();
  FakeAudio.playCurrentTime = 5;
  const engine = new AudioEngine();
  const started = await engine.playBackground(background('jour'), effect('cri-coq'));
  assert.equal(started, true);
  const context = FakeContext.instances[0];
  const audio = FakeAudio.instances[0];
  const trackGain = context.gains[1];
  const fadeStart = trackGain.gain.events.find((event) => event.type === 'set' && event.value === 0);
  const fadeEnd = linearEvent(trackGain, 1);
  const quarter = trackGain.gain.events.find(
    (event) => event.type === 'linear' && event.time === fadeStart.time + 1.25,
  );
  const midpoint = trackGain.gain.events.find(
    (event) => event.type === 'linear' && event.time === fadeStart.time + 2.5,
  );
  assert.equal(audio.currentTime, 0);
  assert.equal(audio.loop, true);
  assert.equal(audio.preload, 'none');
  assert.equal(fadeEnd.time, fadeStart.time + 5);
  assert.ok(quarter);
  assert.ok(midpoint);
  assert.ok(Math.abs(quarter.value - 0.24298017990326387) < 1e-12);
  assert.ok(Math.abs(midpoint.value - Math.SQRT1_2) < 1e-12);
  assert.equal(context.sources[0].startWhen, fadeStart.time);
  assert.deepEqual([...engine.state.activeIds].sort(), ['cri-coq', 'jour']);
  assert.equal(engine.state.pendingIds.length, 0);
  assert.equal(fetchCalls.some((url) => url.includes('/backgrounds/')), false);
});

test('le crossfade adouci attend la nouvelle piste et conserve la puissance', async () => {
  reset();
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  const context = FakeContext.instances[0];
  const oldAudio = FakeAudio.instances[0];
  const outgoingEventCount = context.gains[1].gain.events.length;
  const pendingPlay = deferred();
  FakeAudio.deferNextPlay = pendingPlay;
  const nextPlay = engine.playBackground(background('nuit'));
  await flush();
  assert.equal(linearEvent(context.gains[1], 0), undefined);
  assert.equal(oldAudio.pauseCalls, 0);
  assert.deepEqual(engine.state.activeIds, ['jour']);
  assert.deepEqual(engine.state.pendingIds, ['nuit']);

  pendingPlay.resolve();
  assert.equal(await nextPlay, true);
  const outgoingEvents = context.gains[1].gain.events.slice(outgoingEventCount);
  const crossfadeStart = outgoingEvents.find((event) => event.type === 'hold')?.time;
  const outgoingFade = linearEvent(context.gains[1], 0);
  const incomingFade = linearEvent(context.gains[2], 1);
  const outgoingMidpoint = outgoingEvents.find(
    (event) => event.type === 'linear' && event.time === crossfadeStart + 2.5,
  );
  const incomingMidpoint = context.gains[2].gain.events.find(
    (event) => event.type === 'linear' && event.time === crossfadeStart + 2.5,
  );
  assert.equal(crossfadeStart, 0);
  assert.equal(outgoingFade.time, crossfadeStart + 5);
  assert.equal(incomingFade.time, crossfadeStart + 5);
  assert.ok(outgoingMidpoint);
  assert.ok(incomingMidpoint);
  assert.ok(Math.abs(outgoingMidpoint.value - Math.SQRT1_2) < 1e-12);
  assert.ok(Math.abs(incomingMidpoint.value - Math.SQRT1_2) < 1e-12);
  assert.ok(Math.abs(outgoingMidpoint.value ** 2 + incomingMidpoint.value ** 2 - 1) < 1e-12);
  assert.deepEqual(engine.state.activeIds, ['nuit']);
  assert.deepEqual(engine.state.stoppingIds, ['jour']);
  assert.equal(oldAudio.pauseCalls, 0);
  clock.tick(4990);
  assert.equal(oldAudio.pauseCalls, 0);
  assert.deepEqual(engine.state.stoppingIds, ['jour']);
  clock.tick(50);
  assert.equal(oldAudio.pauseCalls, 1);
  assert.equal(oldAudio.loadCalls, 1);
  assert.deepEqual(engine.state.stoppingIds, []);
});

test('Victoire coupe les bruitages, fond le fond puis démarre après 5 s', async () => {
  reset();
  const victory = SOUND_CATALOG.find((sound) => sound.id === 'victoire');
  assert.ok(victory);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  await engine.play(effect('bruit'));
  const context = FakeContext.instances[0];
  const backgroundAudio = FakeAudio.instances[0];
  const backgroundGain = context.gains[1];
  const shortSource = context.sources[0];

  const playing = engine.play(victory);
  await flush();
  assert.equal(shortSource.stopped, true);
  assert.deepEqual(engine.state.pendingIds, ['victoire']);
  assert.equal(context.sources.length, 1);
  assert.equal(backgroundAudio.pauseCalls, 0);
  const outgoingFade = linearEvent(backgroundGain, 0);
  assert.ok(outgoingFade);
  assert.equal(outgoingFade.time, 5);

  clock.tick(4990);
  await flush();
  assert.equal(context.sources.length, 1);
  clock.tick(10);
  await flush();
  const victorySource = await playing;
  assert.ok(victorySource);
  assert.equal(context.sources.length, 2);
  assert.equal(victorySource.startWhen, 5);
  const victoryGain = context.gains[2];
  assert.equal(victorySource.connectedTo, victoryGain);
  assert.equal(victoryGain.connectedTo, context.gains[0]);
  assert.equal(victoryGain.gain.events.some((event) => event.type === 'linear'), false);
  assert.deepEqual(engine.state.activeIds, ['victoire']);
  assert.deepEqual(engine.state.stoppingIds, ['jour']);
  clock.tick(40);
  assert.equal(backgroundAudio.pauseCalls, 1);
  assert.deepEqual(engine.state.stoppingIds, []);
});

test('Victoire remplace Défaite avec un fondu sortant de 5 s', async () => {
  reset();
  const victory = SOUND_CATALOG.find((sound) => sound.id === 'victoire');
  const defeat = SOUND_CATALOG.find((sound) => sound.id === 'defaite');
  assert.ok(victory);
  assert.ok(defeat);
  const engine = new AudioEngine();
  const defeatSource = await engine.play(defeat);
  assert.ok(defeatSource);
  const context = FakeContext.instances[0];
  const defeatGain = context.gains[1];
  assert.equal(defeatSource.connectedTo, defeatGain);
  await engine.play(effect('bruit'));
  const shortSource = context.sources[1];

  const playing = engine.play(victory);
  await flush();
  assert.equal(shortSource.stopped, true);
  assert.deepEqual(engine.state.pendingIds, ['victoire']);
  assert.deepEqual(engine.state.stoppingIds, ['defaite']);
  assert.equal(context.sources.length, 2);
  const outgoingFade = linearEvent(defeatGain, 0);
  assert.ok(outgoingFade);
  assert.equal(outgoingFade.time, 5);

  clock.tick(5000);
  await flush();
  const victorySource = await playing;
  assert.ok(victorySource);
  assert.equal(victorySource.startWhen, 5);
  assert.equal(context.sources.length, 3);
  const victoryGain = context.gains[2];
  assert.equal(victorySource.connectedTo, victoryGain);
  assert.equal(victoryGain.gain.events.some((event) => event.type === 'linear'), false);
  assert.deepEqual(engine.state.activeIds, ['defaite', 'victoire']);
  assert.deepEqual(engine.state.stoppingIds, ['defaite']);

  clock.tick(40);
  await flush();
  assert.equal(defeatSource.stopped, true);
  assert.deepEqual(engine.state.activeIds, ['victoire']);
  assert.deepEqual(engine.state.stoppingIds, []);
});

test('stopAll ou un nouveau choix annule le démarrage exclusif en attente', async () => {
  reset();
  const victory = SOUND_CATALOG.find((sound) => sound.id === 'victoire');
  assert.ok(victory);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  const context = FakeContext.instances[0];
  const audio = FakeAudio.instances[0];
  const pendingVictory = engine.play(victory);
  await flush();
  assert.deepEqual(engine.state.pendingIds, ['victoire']);
  await engine.stopAll();
  assert.equal(await pendingVictory, null);
  assert.equal(audio.pauseCalls, 1);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(clock.tasks.size, 0);
  clock.tick(5000);
  assert.equal(context.sources.length, 0);

  reset();
  const nextEngine = new AudioEngine();
  await nextEngine.playBackground(background('jour'));
  const nextContext = FakeContext.instances[0];
  const cancelledVictory = nextEngine.play(victory);
  await flush();
  const otherSource = await nextEngine.play(effect('autre'));
  assert.ok(otherSource);
  assert.deepEqual(nextEngine.state.pendingIds, []);
  clock.tick(5000);
  await flush();
  assert.equal(await cancelledVictory, null);
  assert.equal(nextContext.sources.length, 1);
  assert.equal(otherSource.stopped, false);
  assert.deepEqual(nextEngine.state.activeIds, ['autre']);
});

test('un titre exclusif actif est arrêté avec son fondu de 5 s', async () => {
  reset();
  const defeat = SOUND_CATALOG.find((sound) => sound.id === 'defaite');
  assert.ok(defeat);
  const engine = new AudioEngine();
  const source = await engine.play(defeat);
  assert.ok(source);
  const context = FakeContext.instances[0];
  const gain = context.gains[1];

  const stopping = engine.stop('defaite');
  await flush();
  assert.equal(source.stopped, false);
  assert.deepEqual(engine.state.activeIds, ['defaite']);
  assert.deepEqual(engine.state.stoppingIds, ['defaite']);
  const outgoingFade = linearEvent(gain, 0);
  assert.ok(outgoingFade);
  assert.equal(outgoingFade.time, 5);
  clock.tick(4990);
  await flush();
  assert.equal(source.stopped, false);
  clock.tick(50);
  await flush();
  await stopping;
  assert.equal(source.stopped, true);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);
});

test('une suspension retarde le fondu et le démarrage exclusif', async () => {
  reset();
  const victory = SOUND_CATALOG.find((sound) => sound.id === 'victoire');
  assert.ok(victory);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  const context = FakeContext.instances[0];
  const audio = FakeAudio.instances[0];
  const playing = engine.play(victory);
  await flush();

  clock.tick(2000);
  FakeContext.frozenTime = context.currentTime;
  FakeContext.freezeTime = true;
  context.state = 'suspended';
  clock.tick(5000);
  await flush();
  assert.equal(context.currentTime, 2);
  assert.equal(context.sources.length, 0);
  assert.equal(audio.pauseCalls, 0);
  assert.deepEqual(engine.state.pendingIds, ['victoire']);

  FakeContext.timeOffset = FakeContext.frozenTime - clock.now / 1000;
  FakeContext.freezeTime = false;
  await context.resume();
  clock.tick(2990);
  await flush();
  assert.equal(context.sources.length, 0);
  assert.equal(audio.pauseCalls, 0);
  clock.tick(10);
  await flush();
  const victorySource = await playing;
  assert.ok(victorySource);
  assert.equal(victorySource.startWhen, 5);
  assert.equal(audio.pauseCalls, 0);
  clock.tick(40);
  await flush();
  assert.equal(audio.pauseCalls, 1);
});

test('un fondu streaming remplacé résout l’ancienne attente et rafraîchit l’état', async () => {
  reset();
  const states = [];
  const engine = new AudioEngine((state) => states.push(state));
  await engine.playBackground(background('jour'));
  const oldAudio = FakeAudio.instances[0];
  let firstStopDone = false;
  const firstStop = engine.stop('jour').then(() => { firstStopDone = true; });
  await flush();
  assert.deepEqual(engine.state.stoppingIds, ['jour']);

  const nextPlay = engine.playBackground(background('nuit'));
  await flush();
  assert.equal(await nextPlay, true);
  await flush();
  assert.equal(firstStopDone, true);
  assert.equal(oldAudio.pauseCalls, 0);
  await firstStop;

  clock.tick(5040);
  await flush();
  assert.equal(oldAudio.pauseCalls, 1);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.deepEqual(states.at(-1)?.stoppingIds, []);
});

test('stopAll coupe immédiatement les effets et les musiques', async () => {
  reset();
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  await engine.play(effect('effet'));
  const context = FakeContext.instances[0];
  const audio = FakeAudio.instances[0];
  const pendingFetch = deferred();
  globalThis.fetch = () => pendingFetch.promise;
  const pendingPlay = engine.play(effect('pending'));
  await flush();

  let stopped = false;
  const stopping = engine.stopAll().then(() => { stopped = true; });
  assert.equal(context.sources[0].stopped, true);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(audio.pauseCalls, 1);
  assert.equal(audio.loadCalls, 1);
  assert.equal(clock.tasks.size, 0);
  pendingFetch.resolve(okResponse());
  assert.equal(await pendingPlay, null);
  assert.equal(context.sources.length, 1);
  await stopping;
  assert.equal(stopped, true);
});

test('les gains ciblés du hurlement, du grondement et des croassements sont appliqués', async () => {
  reset();
  const howl = SOUND_CATALOG.find((sound) => sound.id === 'loup-garou');
  assert.ok(howl);
  assert.equal(howl.gainDb, 12);
  const expectedGain = 10 ** (12 / 20);
  const engine = new AudioEngine();
  const directSource = await engine.play(howl);
  const context = FakeContext.instances[0];
  const directGain = context.gains[1];
  assert.ok(directSource);
  assert.ok(Math.abs(directGain.gain.value - expectedGain) < 1e-12);
  assert.equal(directSource.connectedTo, directGain);
  assert.equal(directGain.connectedTo, context.gains[0]);
  await engine.stop('loup-garou');
  assert.equal(directSource.stopped, true);
  assert.equal(directGain.disconnected, true);

  reset();
  const introEngine = new AudioEngine();
  const started = await introEngine.playBackground(background('nuit'), howl);
  assert.equal(started, true);
  const introContext = FakeContext.instances[0];
  const introSource = introContext.sources[0];
  const introGain = introContext.gains[2];
  assert.ok(Math.abs(introGain.gain.value - expectedGain) < 1e-12);
  assert.equal(introSource.connectedTo, introGain);
  assert.equal(introGain.connectedTo, introContext.gains[0]);
  introSource.onended();
  assert.equal(introGain.disconnected, true);
  assert.deepEqual(introEngine.state.activeIds, ['nuit']);

  reset();
  const bear = SOUND_CATALOG.find((sound) => sound.id === 'montreur');
  assert.ok(bear);
  assert.equal(bear.gainDb, 8);
  const expectedBearGain = 10 ** (8 / 20);
  const bearEngine = new AudioEngine();
  const bearSource = await bearEngine.play(bear);
  const bearContext = FakeContext.instances[0];
  const bearGain = bearContext.gains[1];
  assert.ok(bearSource);
  assert.ok(Math.abs(bearGain.gain.value - expectedBearGain) < 1e-12);
  assert.equal(bearSource.connectedTo, bearGain);
  assert.equal(bearGain.connectedTo, bearContext.gains[0]);
  await bearEngine.stop('montreur');
  assert.equal(bearSource.stopped, true);
  assert.equal(bearGain.disconnected, true);

  reset();
  const crow = SOUND_CATALOG.find((sound) => sound.id === 'corbeau');
  assert.ok(crow);
  assert.equal(crow.gainDb, 8);
  const expectedCrowGain = 10 ** (8 / 20);
  const crowEngine = new AudioEngine();
  const crowSource = await crowEngine.play(crow);
  const crowContext = FakeContext.instances[0];
  const crowGain = crowContext.gains[1];
  assert.ok(crowSource);
  assert.ok(Math.abs(crowGain.gain.value - expectedCrowGain) < 1e-12);
  assert.equal(crowSource.connectedTo, crowGain);
  assert.equal(crowGain.connectedTo, crowContext.gains[0]);
  await crowEngine.stop('corbeau');
  assert.equal(crowSource.stopped, true);
  assert.equal(crowGain.disconnected, true);
});

test('l’attaque lance le combat après 2 s sans fondu et stopAll annule le délai', async () => {
  reset();
  const attack = SOUND_CATALOG.find((sound) => sound.id === 'attaque-loup');
  const howl = SOUND_CATALOG.find((sound) => sound.id === 'loup-garou');
  assert.ok(attack);
  assert.ok(howl);
  assert.equal(attack.startDelay, 2);
  assert.equal(attack.fadeInDuration, 0);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  const context = FakeContext.instances[0];
  const oldAudio = FakeAudio.instances[0];
  const oldGain = context.gains[1];
  const outgoingEventCount = oldGain.gain.events.length;
  const playing = engine.playBackground(attack, howl);
  let completed = false;
  void playing.then(() => { completed = true; });
  await flush();
  await flush();

  const attackAudio = FakeAudio.instances[1];
  const attackGain = context.gains[2];
  const howlSource = context.sources[0];
  const outgoingEvents = oldGain.gain.events.slice(outgoingEventCount);
  const outgoingHold = outgoingEvents.find((event) => event.type === 'hold');
  assert.ok(outgoingHold);
  assert.equal(outgoingHold.time, 0);
  assert.equal(linearEvent(oldGain, 0).time, 5);
  assert.equal(howlSource.startWhen, 0);
  assert.equal(attackGain.gain.events.some((event) => event.type === 'linear'), false);
  assert.deepEqual(engine.state.activeIds, ['loup-garou']);
  assert.deepEqual(engine.state.pendingIds, ['attaque-loup']);
  assert.deepEqual(engine.state.stoppingIds, ['jour']);
  assert.equal(completed, false);

  attackAudio.currentTime = 1.5;
  clock.tick(1990);
  await flush();
  assert.equal(completed, false);
  assert.equal(attackGain.gain.events.some((event) => event.type === 'set' && event.value === 1), false);
  assert.equal(oldAudio.pauseCalls, 0);
  clock.tick(10);
  assert.equal(await playing, true);
  const startEvent = attackGain.gain.events.find(
    (event) => event.type === 'set' && event.value === 1,
  );
  assert.ok(startEvent);
  assert.equal(startEvent.time, 2);
  assert.equal(attackAudio.currentTime, 0);
  assert.equal(attackGain.gain.events.some((event) => event.type === 'linear'), false);
  assert.deepEqual(engine.state.activeIds, ['loup-garou', 'attaque-loup']);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, ['jour']);
  assert.equal(oldAudio.pauseCalls, 0);
  clock.tick(3000);
  assert.equal(oldAudio.pauseCalls, 0);
  clock.tick(40);
  assert.equal(oldAudio.pauseCalls, 1);

  reset();
  const stopEngine = new AudioEngine();
  const pendingAttack = stopEngine.playBackground(attack, howl);
  await flush();
  await flush();
  const stopContext = FakeContext.instances[0];
  const stopAudio = FakeAudio.instances[0];
  const stopSource = stopContext.sources[0];
  assert.deepEqual(stopEngine.state.pendingIds, ['attaque-loup']);
  await stopEngine.stopAll();
  assert.equal(stopSource.stopped, true);
  assert.equal(stopAudio.pauseCalls, 1);
  assert.equal(stopAudio.loadCalls, 1);
  assert.deepEqual(stopEngine.state.activeIds, []);
  assert.deepEqual(stopEngine.state.pendingIds, []);
  assert.deepEqual(stopEngine.state.stoppingIds, []);
  assert.equal(clock.tasks.size, 0);
  clock.tick(2000);
  assert.equal(await pendingAttack, false);
  assert.equal(stopContext.gains[1].gain.events.some(
    (event) => event.type === 'set' && event.value === 1,
  ), false);
  assert.equal(stopAudio.pauseCalls, 1);
});

test('un fond pendant peut être annulé avant la résolution de play()', async () => {
  reset();
  const engine = new AudioEngine();
  const pendingPlay = deferred();
  FakeAudio.deferNextPlay = pendingPlay;
  const playing = engine.playBackground(background('nuit'));
  await flush();
  const audio = FakeAudio.instances[0];
  assert.deepEqual(engine.state.pendingIds, ['nuit']);
  await engine.stop('nuit');
  assert.equal(audio.pauseCalls, 1);
  pendingPlay.resolve();
  assert.equal(await playing, false);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);
});

test('une ancienne voix ne peut pas effacer la nouvelle voix du même ID', async () => {
  reset();
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  const oldAudio = FakeAudio.instances[0];
  await engine.playBackground(background('jour'));
  const newAudio = FakeAudio.instances[1];
  oldAudio.onended();
  assert.deepEqual(engine.state.activeIds, ['jour']);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(newAudio.pauseCalls, 0);
});

test('une interruption du contexte est reprise et un resume inefficace est refusé', async () => {
  reset();
  const engine = new AudioEngine();
  await engine.enable();
  const context = FakeContext.instances[0];
  context.state = 'interrupted';
  await engine.play(effect('reprise'));
  assert.equal(context.resumeCalls, 2);
  assert.equal(context.sources[0].started, true);

  reset();
  FakeContext.resumeSetsRunning = false;
  const blocked = new AudioEngine();
  await assert.rejects(() => blocked.enable(), /pas autorisé/);
  assert.equal(blocked.enabled, false);
});

test('les événements ordinaires mettent le fond en silence puis le restaurent après leur fin', async () => {
  const eventIds = [
    'elimination-loup',
    'elimination-villageois',
    'mort-du-couple',
    'revelation',
    'changement-phase',
    'tomber-amoureux',
  ];
  for (const id of eventIds) {
    reset();
    const sound = SOUND_CATALOG.find((candidate) => candidate.id === id);
    assert.ok(sound);
    assert.equal(sound.duckBackground, true);
    const engine = new AudioEngine();
    await engine.playBackground(background('jour'));
    clock.tick(5040);
    await flush();
    const context = FakeContext.instances[0];
    const audio = FakeAudio.instances[0];
    const backgroundGain = context.gains[1];
    const backgroundSource = context.mediaSources[0];
    const startedAt = context.currentTime;
    const playing = engine.play(sound);
    await flush();

    assert.equal(context.sources.length, 0);
    assert.deepEqual(engine.state.pendingIds, [id]);
    const outgoingFade = linearEvent(backgroundGain, 0);
    assert.ok(outgoingFade);
    assert.equal(outgoingFade.time, startedAt + 5);
    assert.equal(audio.pauseCalls, 0);
    clock.tick(4990);
    await flush();
    assert.equal(context.sources.length, 0);
    clock.tick(10);
    await flush();

    const source = await playing;
    assert.ok(source);
    assert.equal(source.startWhen, startedAt + 5);
    assert.equal(context.sources.length, 1);
    assert.equal(FakeAudio.instances.length, 1);
    assert.equal(context.mediaSources.length, 1);
    assert.equal(audio.pauseCalls, 0);
    assert.equal(audio.loadCalls, 0);
    assert.equal(backgroundSource.disconnected, false);
    assert.equal(backgroundGain.disconnected, false);

    const restoreEventCount = backgroundGain.gain.events.length;
    source.onended();
    await flush();
    const restoreEvents = backgroundGain.gain.events.slice(restoreEventCount);
    const restoreEnd = restoreEvents.find((event) => event.type === 'linear' && event.value === 1);
    assert.ok(restoreEnd);
    assert.equal(restoreEnd.time, startedAt + 10);
    assert.deepEqual(engine.state.activeIds, ['jour']);
    assert.deepEqual(engine.state.stoppingIds, ['jour']);
    assert.equal(audio.pauseCalls, 0);
    assert.equal(audio.loadCalls, 0);
    clock.tick(4990);
    await flush();
    assert.deepEqual(engine.state.stoppingIds, ['jour']);
    clock.tick(50);
    await flush();
    assert.deepEqual(engine.state.stoppingIds, []);
    assert.deepEqual(engine.state.activeIds, ['jour']);
    assert.equal(FakeAudio.instances.length, 1);
    assert.equal(audio.pauseCalls, 0);
    assert.equal(audio.loadCalls, 0);
    assert.equal(backgroundSource.disconnected, false);
    assert.equal(backgroundGain.disconnected, false);
  }
});

test('stopAll annule le cycle événement et empêche tout retour tardif', async () => {
  reset();
  const sound = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  assert.ok(sound);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const context = FakeContext.instances[0];
  const audio = FakeAudio.instances[0];
  const backgroundGain = context.gains[1];
  const playing = engine.play(sound);
  await flush();
  assert.deepEqual(engine.state.pendingIds, [sound.id]);

  await engine.stopAll();
  assert.equal(await playing, null);
  assert.equal(audio.pauseCalls, 1);
  assert.equal(audio.loadCalls, 1);
  assert.equal(context.sources.length, 0);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(clock.tasks.size, 0);
  const eventCount = backgroundGain.gain.events.length;
  clock.tick(10000);
  await flush();
  assert.equal(context.sources.length, 0);
  assert.equal(backgroundGain.gain.events.length, eventCount);

  reset();
  const nextEngine = new AudioEngine();
  await nextEngine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const nextContext = FakeContext.instances[0];
  const nextAudio = FakeAudio.instances[0];
  const nextPlaying = nextEngine.play(sound);
  await flush();
  clock.tick(5000);
  await flush();
  const source = await nextPlaying;
  assert.ok(source);
  await nextEngine.stopAll();
  assert.equal(source.stopped, true);
  assert.equal(source.onended, null);
  assert.equal(nextAudio.pauseCalls, 1);
  assert.deepEqual(nextEngine.state.activeIds, []);
  assert.deepEqual(nextEngine.state.pendingIds, []);
  assert.deepEqual(nextEngine.state.stoppingIds, []);
  assert.equal(nextContext.sources.length, 1);
  clock.tick(10000);
  await flush();
  assert.equal(nextContext.sources.length, 1);
});

test('un nouvel événement ou un nouveau fond annule l’ancien cycle', async () => {
  reset();
  const first = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  const second = SOUND_CATALOG.find((candidate) => candidate.id === 'revelation');
  assert.ok(first);
  assert.ok(second);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const context = FakeContext.instances[0];
  const firstPlaying = engine.play(first);
  await flush();
  clock.tick(5000);
  await flush();
  const firstSource = await firstPlaying;
  assert.ok(firstSource);
  const secondPlaying = engine.play(second);
  await flush();
  assert.equal(firstSource.stopped, true);
  assert.equal(context.sources.length, 1);
  clock.tick(4990);
  await flush();
  assert.equal(context.sources.length, 1);
  clock.tick(10);
  await flush();
  const secondSource = await secondPlaying;
  assert.ok(secondSource);
  assert.equal(secondSource.stopped, false);
  assert.equal(FakeAudio.instances.length, 1);
  assert.deepEqual(engine.state.activeIds, ['revelation', 'jour']);
  secondSource.onended();
  clock.tick(5040);
  await flush();
  assert.deepEqual(engine.state.activeIds, ['jour']);
  assert.deepEqual(engine.state.stoppingIds, []);

  reset();
  const nextEngine = new AudioEngine();
  await nextEngine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const nextContext = FakeContext.instances[0];
  const oldAudio = FakeAudio.instances[0];
  const eventPlaying = nextEngine.play(first);
  await flush();
  clock.tick(5000);
  await flush();
  const eventSource = await eventPlaying;
  assert.ok(eventSource);
  const backgroundPlaying = nextEngine.playBackground(background('nuit'));
  assert.equal(await backgroundPlaying, true);
  assert.equal(eventSource.stopped, true);
  assert.equal(FakeAudio.instances.length, 2);
  clock.tick(5040);
  await flush();
  assert.equal(oldAudio.pauseCalls, 1);
  assert.deepEqual(nextEngine.state.activeIds, ['nuit']);
  assert.deepEqual(nextEngine.state.stoppingIds, []);
  assert.equal(nextContext.sources.length, 1);
});

test('un échec de chargement restaure le fond sans lire l’événement', async () => {
  reset();
  const sound = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  assert.ok(sound);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const context = FakeContext.instances[0];
  const audio = FakeAudio.instances[0];
  const backgroundGain = context.gains[1];
  const pendingFetch = deferred();
  globalThis.fetch = () => pendingFetch.promise;
  const playing = engine.play(sound);
  await flush();
  assert.deepEqual(engine.state.pendingIds, [sound.id]);
  const restoreEventCount = backgroundGain.gain.events.length;

  pendingFetch.reject(new Error('réseau indisponible'));
  await assert.rejects(playing, /réseau indisponible/);
  await flush();
  assert.equal(context.sources.length, 0);
  assert.equal(audio.pauseCalls, 0);
  assert.equal(audio.loadCalls, 0);
  assert.deepEqual(engine.state.pendingIds, []);
  const restoreEvents = backgroundGain.gain.events.slice(restoreEventCount);
  const restoreEnd = restoreEvents.find((event) => event.type === 'linear' && event.value === 1);
  assert.ok(restoreEnd);
  clock.tick(5040);
  await flush();
  assert.deepEqual(engine.state.activeIds, ['jour']);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(FakeAudio.instances.length, 1);
});

test('une suspension retarde le fondu et le retour d’un événement', async () => {
  reset();
  const sound = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  assert.ok(sound);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const context = FakeContext.instances[0];
  const audio = FakeAudio.instances[0];
  const startedAt = context.currentTime;
  const playing = engine.play(sound);
  await flush();
  clock.tick(2000);
  FakeContext.frozenTime = context.currentTime;
  FakeContext.freezeTime = true;
  context.state = 'suspended';
  clock.tick(5000);
  await flush();
  assert.equal(context.currentTime, FakeContext.frozenTime);
  assert.equal(context.sources.length, 0);
  assert.equal(audio.pauseCalls, 0);
  assert.deepEqual(engine.state.pendingIds, [sound.id]);

  FakeContext.timeOffset = FakeContext.frozenTime - clock.now / 1000;
  FakeContext.freezeTime = false;
  await context.resume();
  clock.tick(2990);
  await flush();
  assert.equal(context.sources.length, 0);
  clock.tick(10);
  await flush();
  const source = await playing;
  assert.ok(source);
  assert.equal(source.startWhen, startedAt + 5);

  source.onended();
  await flush();
  assert.deepEqual(engine.state.stoppingIds, ['jour']);
  clock.tick(2000);
  FakeContext.frozenTime = context.currentTime;
  FakeContext.freezeTime = true;
  context.state = 'suspended';
  clock.tick(5000);
  await flush();
  assert.equal(context.currentTime, FakeContext.frozenTime);
  assert.deepEqual(engine.state.stoppingIds, ['jour']);
  assert.equal(audio.pauseCalls, 0);

  FakeContext.timeOffset = FakeContext.frozenTime - clock.now / 1000;
  FakeContext.freezeTime = false;
  await context.resume();
  clock.tick(2990);
  await flush();
  assert.deepEqual(engine.state.stoppingIds, ['jour']);
  clock.tick(50);
  await flush();
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.deepEqual(engine.state.activeIds, ['jour']);
  assert.equal(audio.pauseCalls, 0);
  assert.equal(audio.loadCalls, 0);
});

test('stopAll résout une attente de chargement qui ne se termine jamais', async () => {
  reset();
  const sound = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  assert.ok(sound);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  globalThis.fetch = () => new Promise(() => {});
  const playing = engine.play(sound);
  let settled = false;
  void playing.then(() => { settled = true; });
  await flush();

  await engine.stopAll();
  await flush();
  assert.equal(settled, true);
  assert.equal(await playing, null);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(clock.tasks.size, 0);
});

test('un nouveau fond en échec laisse l’ancien cycle restaurer sa voix', async () => {
  reset();
  const sound = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  assert.ok(sound);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const audio = FakeAudio.instances[0];
  const playing = engine.play(sound);
  await flush();
  clock.tick(5000);
  await flush();
  const eventSource = await playing;
  assert.ok(eventSource);

  const pendingPlay = deferred();
  FakeAudio.deferNextPlay = pendingPlay;
  const backgroundPlaying = engine.playBackground(background('nuit'));
  await flush();
  pendingPlay.reject(new Error('fond indisponible'));
  await assert.rejects(backgroundPlaying, /fond indisponible/);
  assert.equal(eventSource.stopped, false);
  assert.equal(audio.pauseCalls, 0);

  eventSource.onended();
  clock.tick(5040);
  await flush();
  assert.deepEqual(engine.state.activeIds, ['jour']);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(FakeAudio.instances.length, 2);
  assert.equal(audio.pauseCalls, 0);
  assert.equal(audio.loadCalls, 0);
});

test('une fin exclusive pendant un événement garde son fondu sans retour du fond', async () => {
  reset();
  const event = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  const victory = SOUND_CATALOG.find((candidate) => candidate.id === 'victoire');
  assert.ok(event);
  assert.ok(victory);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const context = FakeContext.instances[0];
  const audio = FakeAudio.instances[0];
  const backgroundGain = context.gains[1];
  const eventPlaying = engine.play(event);
  await flush();
  clock.tick(5000);
  await flush();
  const eventSource = await eventPlaying;
  assert.ok(eventSource);

  const pendingFetch = deferred();
  globalThis.fetch = () => pendingFetch.promise;
  const victoryPlaying = engine.play(victory);
  await flush();
  assert.equal(eventSource.stopped, false);
  const exclusiveEventCount = backgroundGain.gain.events.length;
  const exclusiveStart = context.currentTime;
  pendingFetch.resolve(okResponse());
  await flush();
  assert.equal(eventSource.stopped, true);
  assert.deepEqual(engine.state.pendingIds, ['victoire']);
  const exclusiveEvents = backgroundGain.gain.events.slice(exclusiveEventCount);
  const outgoingFade = exclusiveEvents.find(
    (entry) => entry.type === 'linear' && entry.value === 0 && entry.time === exclusiveStart + 5,
  );
  assert.ok(outgoingFade);
  assert.equal(outgoingFade.time, exclusiveStart + 5);

  clock.tick(5000);
  await flush();
  const victorySource = await victoryPlaying;
  assert.ok(victorySource);
  clock.tick(40);
  await flush();
  assert.equal(audio.pauseCalls, 1);
  assert.deepEqual(engine.state.activeIds, ['victoire']);
  const finalEventCount = backgroundGain.gain.events.length;
  clock.tick(10000);
  await flush();
  assert.equal(
    backgroundGain.gain.events.slice(finalEventCount).some((entry) => entry.type === 'linear' && entry.value === 1),
    false,
  );
  assert.deepEqual(engine.state.activeIds, ['victoire']);

  reset();
  const nextEngine = new AudioEngine();
  await nextEngine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const nextAudio = FakeAudio.instances[0];
  const nextEventPlaying = nextEngine.play(event);
  await flush();
  clock.tick(5000);
  await flush();
  const nextEventSource = await nextEventPlaying;
  assert.ok(nextEventSource);
  const failedFetch = deferred();
  globalThis.fetch = () => failedFetch.promise;
  const failedVictory = nextEngine.play(victory);
  await flush();
  failedFetch.reject(new Error('fin indisponible'));
  await assert.rejects(failedVictory, /fin indisponible/);
  assert.equal(nextEventSource.stopped, false);
  nextEventSource.onended();
  clock.tick(5040);
  await flush();
  assert.deepEqual(nextEngine.state.activeIds, ['jour']);
  assert.deepEqual(nextEngine.state.stoppingIds, []);
  assert.equal(nextAudio.pauseCalls, 0);
  assert.equal(nextAudio.loadCalls, 0);
});

test('annuler une prise de relais en attente préserve le cycle événement', async () => {
  const event = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  const victory = SOUND_CATALOG.find((candidate) => candidate.id === 'victoire');
  assert.ok(event);
  assert.ok(victory);

  reset();
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const audio = FakeAudio.instances[0];
  const eventPlaying = engine.play(event);
  await flush();
  clock.tick(5000);
  await flush();
  const eventSource = await eventPlaying;
  assert.ok(eventSource);
  const pendingPlay = deferred();
  FakeAudio.deferNextPlay = pendingPlay;
  const backgroundPlaying = engine.playBackground(background('nuit'));
  await flush();
  await engine.stop('nuit');
  assert.equal(await backgroundPlaying, false);
  assert.equal(eventSource.stopped, false);
  eventSource.onended();
  clock.tick(5040);
  await flush();
  assert.deepEqual(engine.state.activeIds, ['jour']);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(audio.pauseCalls, 0);

  reset();
  const nextEngine = new AudioEngine();
  await nextEngine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const nextAudio = FakeAudio.instances[0];
  const nextEventPlaying = nextEngine.play(event);
  await flush();
  clock.tick(5000);
  await flush();
  const nextEventSource = await nextEventPlaying;
  assert.ok(nextEventSource);
  const pendingFetch = deferred();
  globalThis.fetch = () => pendingFetch.promise;
  const victoryPlaying = nextEngine.play(victory);
  await flush();
  await nextEngine.stop('victoire');
  assert.equal(await victoryPlaying, null);
  assert.equal(nextEventSource.stopped, false);
  nextEventSource.onended();
  clock.tick(5040);
  await flush();
  assert.deepEqual(nextEngine.state.activeIds, ['jour']);
  assert.deepEqual(nextEngine.state.stoppingIds, []);
  assert.equal(nextAudio.pauseCalls, 0);
});

test('stopAll résout les préparations de fond et de fin infinies', async () => {
  reset();
  const engine = new AudioEngine();
  FakeAudio.deferNextPlay = deferred();
  const backgroundPlaying = engine.playBackground(background('nuit'));
  let backgroundSettled = false;
  void backgroundPlaying.then(() => { backgroundSettled = true; });
  await flush();
  await engine.stopAll();
  await flush();
  assert.equal(backgroundSettled, true);
  assert.equal(await backgroundPlaying, false);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);

  reset();
  const victory = SOUND_CATALOG.find((candidate) => candidate.id === 'victoire');
  assert.ok(victory);
  globalThis.fetch = () => new Promise(() => {});
  const nextEngine = new AudioEngine();
  const victoryPlaying = nextEngine.play(victory);
  let victorySettled = false;
  void victoryPlaying.then(() => { victorySettled = true; });
  await flush();
  await nextEngine.stopAll();
  await flush();
  assert.equal(victorySettled, true);
  assert.equal(await victoryPlaying, null);
  assert.deepEqual(nextEngine.state.activeIds, []);
  assert.deepEqual(nextEngine.state.pendingIds, []);
});

test('un démarrage en échec nettoie la source et préserve le cycle', async () => {
  reset();
  const victory = SOUND_CATALOG.find((candidate) => candidate.id === 'victoire');
  assert.ok(victory);
  FakeBufferSource.throwOnStart = true;
  const engine = new AudioEngine();
  await assert.rejects(engine.play(victory), /start refusé/);
  const context = FakeContext.instances[0];
  assert.equal(context.sources.length, 1);
  assert.equal(context.sources[0].stopped, true);
  assert.equal(context.sources[0].disconnected, true);
  assert.equal(context.gains[1].disconnected, true);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);

  reset();
  const event = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  assert.ok(event);
  const nextEngine = new AudioEngine();
  await nextEngine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const audio = FakeAudio.instances[0];
  const eventPlaying = nextEngine.play(event);
  await flush();
  clock.tick(5000);
  await flush();
  const eventSource = await eventPlaying;
  assert.ok(eventSource);
  FakeBufferSource.throwOnStart = true;
  const introPlaying = nextEngine.playBackground(background('nuit'), effect('cri-coq'));
  await assert.rejects(introPlaying, /start refusé/);
  assert.equal(eventSource.stopped, false);
  assert.equal(audio.pauseCalls, 0);
  FakeBufferSource.throwOnStart = false;
  eventSource.onended();
  clock.tick(5040);
  await flush();
  assert.deepEqual(nextEngine.state.activeIds, ['jour']);
  assert.deepEqual(nextEngine.state.stoppingIds, []);
  assert.equal(audio.pauseCalls, 0);
  assert.equal(audio.loadCalls, 0);
});

test('un échec exclusif après le relais déclenche un arrêt complet sans voix orpheline', async () => {
  reset();
  const event = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  const victory = SOUND_CATALOG.find((candidate) => candidate.id === 'victoire');
  assert.ok(event);
  assert.ok(victory);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const audio = FakeAudio.instances[0];
  const eventPlaying = engine.play(event);
  await flush();
  clock.tick(5000);
  await flush();
  const eventSource = await eventPlaying;
  assert.ok(eventSource);

  FakeBufferSource.throwOnStart = true;
  const victoryPlaying = engine.play(victory);
  await flush();
  assert.equal(eventSource.stopped, true);
  clock.tick(5000);
  await flush();
  await assert.rejects(victoryPlaying, /start refusé/);
  assert.equal(eventSource.stopped, true);
  assert.equal(audio.paused, true);
  assert.equal(audio.pauseCalls, 1);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);
  assert.equal(FakeContext.instances[0].mediaSources.every((source) => source.disconnected), true);

  clock.tick(10000);
  await flush();
  assert.deepEqual(engine.state.activeIds, []);
  assert.equal(audio.pauseCalls, 1);
});

test('stop pendant le fondu exclusif après relais annule le titre et coupe tout immédiatement', async () => {
  reset();
  const event = SOUND_CATALOG.find((candidate) => candidate.id === 'mort-du-couple');
  const victory = SOUND_CATALOG.find((candidate) => candidate.id === 'victoire');
  assert.ok(event);
  assert.ok(victory);
  const engine = new AudioEngine();
  await engine.playBackground(background('jour'));
  clock.tick(5040);
  await flush();
  const audio = FakeAudio.instances[0];
  const eventPlaying = engine.play(event);
  await flush();
  clock.tick(5000);
  await flush();
  const eventSource = await eventPlaying;
  assert.ok(eventSource);

  const victoryPlaying = engine.play(victory);
  await flush();
  assert.equal(eventSource.stopped, true);
  assert.deepEqual(engine.state.pendingIds, ['victoire']);
  await engine.stop('victoire');
  assert.equal(await victoryPlaying, null);
  assert.equal(eventSource.stopped, true);
  assert.equal(audio.paused, true);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);

  clock.tick(10000);
  await flush();
  assert.equal(FakeContext.instances[0].sources.length, 1);
  assert.deepEqual(engine.state.activeIds, []);
});

test('stop pendant le délai de l’attaque coupe aussi son intro et ne laisse aucun retour tardif', async () => {
  reset();
  const attack = SOUND_CATALOG.find((candidate) => candidate.id === 'attaque-loup');
  const howl = SOUND_CATALOG.find((candidate) => candidate.id === 'loup-garou');
  assert.ok(attack);
  assert.ok(howl);
  const engine = new AudioEngine();
  const playing = engine.playBackground(attack, howl);
  await flush();
  const context = FakeContext.instances[0];
  const introSource = context.sources[0];
  const audio = FakeAudio.instances[0];
  assert.ok(introSource.started);
  assert.deepEqual(engine.state.pendingIds, ['attaque-loup']);

  await engine.stop('attaque-loup');
  assert.equal(await playing, false);
  assert.equal(introSource.stopped, true);
  assert.equal(introSource.disconnected, true);
  assert.equal(audio.paused, true);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);
  assert.deepEqual(engine.state.stoppingIds, []);

  clock.tick(10000);
  await flush();
  assert.equal(context.sources.length, 1);
  assert.equal(audio.pauseCalls, 1);
  assert.deepEqual(engine.state.activeIds, []);
});

test('stopAll et stop résolvent un effet ordinaire dont le chargement ne termine jamais', async () => {
  reset();
  globalThis.fetch = () => new Promise(() => {});
  const engine = new AudioEngine();
  const playing = engine.play(effect('ordinary'));
  let settled = false;
  void playing.then(() => { settled = true; });
  await flush();
  await engine.stopAll();
  await flush();
  assert.equal(settled, true);
  assert.equal(await playing, null);
  assert.deepEqual(engine.state.activeIds, []);
  assert.deepEqual(engine.state.pendingIds, []);

  reset();
  globalThis.fetch = () => new Promise(() => {});
  const nextEngine = new AudioEngine();
  const nextPlaying = nextEngine.play(effect('ordinary'));
  let nextSettled = false;
  void nextPlaying.then(() => { nextSettled = true; });
  await flush();
  await nextEngine.stop('ordinary');
  await flush();
  assert.equal(nextSettled, true);
  assert.equal(await nextPlaying, null);
  assert.deepEqual(nextEngine.state.activeIds, []);
  assert.deepEqual(nextEngine.state.pendingIds, []);
});
