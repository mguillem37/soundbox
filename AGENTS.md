# AGENTS.md — Soundbox

## Contexte du projet

- Projet : **Soundbox pour Loups-Garous de Thiercelieux**.
- Objectif : fournir une interface graphique pour déclencher des sons selon les
  ambiances, les phases du jeu, les rôles et les événements.
- Public cible : ordinateur et téléphone, avec une interface responsive et tactile.
- Distribution recherchée : **PWA installable sur le téléphone**, sans développement
  Android natif et sans backend.
- État actuel : prototype fonctionnel conservé **en local**, non publié.

## Technologies et principes

- **Vite** pour le serveur de développement et le build.
- **TypeScript strict** pour la logique et le catalogue.
- **HTML/CSS natifs** pour l’interface ; pas de framework UI obligatoire.
- **Web Audio API** pour la lecture, les boucles, le volume et le muet.
- **vite-plugin-pwa / Workbox** pour le manifeste et le service worker.
- Node.js et npm sont requis pour le développement. Python 3 est utilisé seulement
  pour la génération des assets de démo et la validation du build.
- Ne pas ajouter de backend, de compte utilisateur ou de secret sans nécessité.
- Ne pas modifier les fichiers générés dans `dist/` ou `node_modules/`.

## Structure de référence

```text
index.html                 Interface principale
vite.config.ts             Configuration Vite, manifeste PWA et Workbox
tsconfig.json              Configuration TypeScript strict
package.json               Scripts npm et dépendances
src/main.ts                Point d’entrée Vite
src/app.ts                 Rendu, interactions, réglages et installation PWA
src/audio.ts               Moteur Web Audio API typé
src/sounds.ts              Source de vérité du catalogue des sons
src/styles.css             Thème sombre et mise en page responsive
public/assets/audio/       Sons audio (WAV/MP3) utilisés par l’application
public/assets/images/      Illustrations des sons et rôles
public/assets/icons/       Icônes PWA et favicon
dist/                      Build de production généré
scripts/generate_assets.py Génération des sons et icônes de démonstration
scripts/validate_project.py Validation du build dans dist/
```

Les anciens fichiers `src/app.js`, `src/audio.js` et `src/sounds.js` sont conservés
comme anciennes versions mais **ne sont plus référencés par Vite**. Les fichiers
`.ts` sont la source de vérité ; ne pas développer dans les anciens `.js`.
Les imports entre fichiers TypeScript doivent utiliser l’extension explicite `.ts`
(par exemple `./app.ts`) pour empêcher Vite de résoudre les anciens fichiers `.js`.

## Images des sons

- Le catalogue typé `src/sounds.ts` référence chaque image avec la propriété `image` ;
  `src/app.ts` affiche cette image dans la carte du son et `src/styles.css` gère son
  rendu responsive.
- Associations de rôles : `loup-garou` → `lg.jpg` (nom approximatif), `voyante` →
  `voyante.jpg`, `sorciere` → `sorciere.jpg` et `cupidon` → `cupidon.jpg`.
- L’ambiance `nuit` utilise `nuilt_tranquille.jpg`.
- Les images sont dans `public/assets/images/` et les patterns Workbox doivent inclure
  les extensions `jpg` et `jpeg` pour les précacher hors ligne.

## Commandes de développement et de validation

Depuis la racine du projet :

```bash
npm install
npm run dev
npm run typecheck
npm run build
npm run preview
npm test
```

Après un build, lancer également :

```bash
python scripts/validate_project.py
```

Pour régénérer les sons et icônes synthétiques de démonstration :

```bash
python scripts/generate_assets.py
```

Le validateur Python attend la présence de `dist/` ; exécuter `npm run build` avant.

## Conventions à respecter

- Conserver une interface en français, responsive et utilisable au toucher.
- Garder le catalogue typé dans `src/sounds.ts` et les sons dans
  `public/assets/audio/`.
- Les sons de démonstration sont des WAV synthétiques, sauf le hurlement du
  Loup-garou, qui est le MP3 SoundDino `werewolf-howl-sound.mp3`.
  Source : https://sounddino.com/fr/effects/werewolves/.
  Remplace les fichiers ou mets à jour les chemins dans le catalogue.
- Le manifeste PWA est configuré dans `vite.config.ts`. Ne pas éditer manuellement
  `dist/manifest.webmanifest` ou `dist/sw.js`.
- Les patterns Workbox dans `vite.config.ts` précachent automatiquement les JS, CSS,
  images, WAV et MP3. Ne pas réintroduire de liste `APP_SHELL` manuelle.
- L’activation audio doit rester déclenchée par un geste utilisateur. Conserver la
  gestion de `webkitAudioContext` et des états `suspended`/`interrupted` de Safari.
- Ne pas supprimer ou modifier les anciens fichiers JavaScript sans autorisation
  explicite ; ils peuvent servir de sauvegarde pendant la migration.
- Conserver le projet en local par défaut. Toute publication ou deployment sur un
  hébergeur nécessite une autorisation et une cible explicites de l’utilisateur.

## Limites et points de contrôle

- Les 11 sons de démonstration sont des WAV synthétiques ; le hurlement du
  Loup-garou est un clip MP3 SoundDino.
- Les tests sur téléphone réel restent nécessaires pour la latence, Safari/iOS, le
  déblocage audio et le fonctionnement hors ligne après installation.
- La lecture en arrière-plan avec l’écran verrouillé dépend des navigateurs.
- L’audit npm indique 0 vulnérabilité en production et 4 alertes modérées dans
  l’outillage de développement Workbox/glob. Ne pas appliquer `npm audit fix --force`
  sans examiner les changements de dépendances.

## Critère de fin d’une modification

Une modification est considérée comme vérifiée lorsque :

1. `npm test` passe sans erreur TypeScript ni erreur de build ;
2. `python scripts/validate_project.py` passe après le build ;
3. les fonctionnalités touchées sont relues et, si possible, testées sur un navigateur
   et sur téléphone réel ;
4. aucun fichier généré dans `dist/` ou `node_modules/` n’a été édité manuellement.
