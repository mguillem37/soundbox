export type SoundCategory = 'atmosphere' | 'role' | 'event';

export interface CategoryDefinition {
  id: SoundCategory;
  title: string;
  description: string;
  icon: string;
}

export interface SoundDefinition {
  id: string;
  name: string;
  description: string;
  file: string;
  image?: string;
  category: SoundCategory;
  phase?: string;
  role?: string;
  event?: string;
  loop: boolean;
  durationLabel: string;
}

export const CATEGORIES: readonly CategoryDefinition[] = Object.freeze([
  {
    id: 'atmosphere',
    title: 'Atmosphère',
    description: 'Des ambiances en boucle pour changer le décor.',
    icon: '◐',
  },
  {
    id: 'role',
    title: 'Rôles',
    description: 'Une signature sonore pour chaque personnage.',
    icon: '♙',
  },
  {
    id: 'event',
    title: 'Événements',
    description: 'Les moments forts de la partie.',
    icon: '✦',
  },
]);

/** Catalogue unique utilisé par l’interface et le préchargement audio. */
export const SOUND_CATALOG: readonly SoundDefinition[] = Object.freeze([
  {
    id: 'nuit',
    name: 'Nuit paisible',
    description: 'Une nappe grave et feutrée.',
    file: './assets/audio/nuit.wav',
    image: './assets/images/nuilt_tranquille.jpg',
    category: 'atmosphere',
    phase: 'nuit',
    loop: true,
    durationLabel: 'boucle · 4 s',
  },
  {
    id: 'jour',
    name: 'Jour clair',
    description: 'Une ambiance douce et lumineuse.',
    file: './assets/audio/jour.wav',
    category: 'atmosphere',
    phase: 'jour',
    loop: true,
    durationLabel: 'boucle · 4 s',
  },
  {
    id: 'vote',
    name: 'Vote agité',
    description: 'Une pulsation tendue pour les discussions.',
    file: './assets/audio/vote.wav',
    category: 'atmosphere',
    phase: 'vote',
    loop: true,
    durationLabel: 'boucle · 3 s',
  },
  {
    id: 'loup-garou',
    name: 'Loup-garou',
    description: 'Un hurlement de loup-garou.',
    file: './assets/audio/werewolf-howl-sound.mp3',
    // Correspondance approchée : « lg » désigne la carte Loup-garou.
    image: './assets/images/lg.jpg',
    category: 'role',
    role: 'loup-garou',
    loop: false,
    durationLabel: '10 s',
  },
  {
    id: 'voyante',
    name: 'Voyante',
    description: 'Un carillon clair et mystérieux.',
    file: './assets/audio/voyante.wav',
    image: './assets/images/voyante.jpg',
    category: 'role',
    role: 'voyante',
    loop: false,
    durationLabel: '1,8 s',
  },
  {
    id: 'sorciere',
    name: 'Sorcière',
    description: 'Une vibration ensorcelée.',
    file: './assets/audio/sorciere.wav',
    image: './assets/images/sorciere.jpg',
    category: 'role',
    role: 'sorciere',
    loop: false,
    durationLabel: '1,6 s',
  },
  {
    id: 'cupidon',
    name: 'Cupidon',
    description: 'Trois notes joyeuses.',
    file: './assets/audio/cupidon.wav',
    image: './assets/images/cupidon.jpg',
    category: 'role',
    role: 'cupidon',
    loop: false,
    durationLabel: '1,4 s',
  },
  {
    id: 'elimination',
    name: 'Élimination',
    description: 'Une chute sonore dramatique.',
    file: './assets/audio/elimination.wav',
    category: 'event',
    event: 'elimination',
    loop: false,
    durationLabel: '1,2 s',
  },
  {
    id: 'revelation',
    name: 'Révélation',
    description: 'Une montée de carillons.',
    file: './assets/audio/revelation.wav',
    category: 'event',
    event: 'revelation',
    loop: false,
    durationLabel: '1,4 s',
  },
  {
    id: 'victoire',
    name: 'Victoire',
    description: 'Un accord triomphant.',
    file: './assets/audio/victoire.wav',
    category: 'event',
    event: 'victoire',
    loop: false,
    durationLabel: '2 s',
  },
  {
    id: 'defaite',
    name: 'Défaite',
    description: 'Une descente mélancolique.',
    file: './assets/audio/defaite.wav',
    category: 'event',
    event: 'defaite',
    loop: false,
    durationLabel: '2 s',
  },
  {
    id: 'changement-phase',
    name: 'Changement de phase',
    description: 'Un signal pour annoncer la transition.',
    file: './assets/audio/changement-phase.wav',
    category: 'event',
    event: 'transition',
    loop: false,
    durationLabel: '1 s',
  },
]);

export function getSoundsByCategory(category: SoundCategory): SoundDefinition[] {
  return SOUND_CATALOG.filter((sound) => sound.category === category);
}
