# AGENTS.md — Soundbox

## Contexte du projet

- Projet : **Soundbox pour Loups-Garous de Thiercelieux**.
- Objectif : fournir une interface graphique pour déclencher des sons selon les
  ambiances, les phases du jeu, les rôles, les événements et les fins de partie.
- Public cible : ordinateur et téléphone, avec une interface responsive et tactile.
- Distribution recherchée : **PWA installable sur le téléphone**, sans développement
  Android natif et sans backend.
- État actuel : prototype fonctionnel conservé **en local**, non publié.
- Catalogue actuel : **44 sons affichés** — 4 ambiances, **32 rôles**, 6 événements et 2 fins de partie,
  plus **1 effet technique masqué** (`cri-coq`) déclenché par le jour.
- Les 32 rôles reprennent les illustrations présentes dans le projet ; **Le Capitaine**
  réutilise celle du Villageois faute d’illustration dédiée. Cette liste ne prétend pas
  couvrir toutes les extensions officielles du jeu.
- Les événements **Élimination loup** et **Élimination villageois** remplacent l’ancienne
  carte unique et possèdent chacun un MP3 et une illustration dédiés. **Tomber amoureux**
  partage l’image et le MP3 de Cupidon ; **Mort du couple** réutilise aussi son image.
  **Victoire** et **Défaite** forment la
  catégorie séparée **Fin de partie** et conservent leur lecture exclusive sans retour du fond.

## Décisions et bilan de la session

- La session a abouti à un catalogue de **44 sons affichés + 1 effet masqué** : quatre
  ambiances streaming, 32 rôles, six événements ordinaires et deux fins de partie. Les
  intégrations détaillées ci-dessous couvrent les nouveaux MP3/JPG, les gains ciblés, les
  fondus, le ducking des événements, l’attaque différée et l’arrêt général immédiat.
- **Victoire** et **Défaite** ont été sortis des événements et disposent d’un encart
  **Fin de partie** distinct ; **Tomber amoureux** a été ajouté avec les assets partagés de
  Cupidon. Les tests et le validateur ont été synchronisés avec ces changements.
- L’ambition de **plusieurs playlists par bouton**, avec choix aléatoire pour varier
  continuellement le jeu, est un besoin futur. Les playlists aléatoires, le découpage des longs
  MP3, la détection automatique des frontières et un cache sélectif par playlist sont des pistes
  discutées, **pas des fonctionnalités implémentées**. Ne pas les présenter comme acquis. Pour
  une future playlist, clarifier le choix entre fichiers séparés et timecodes explicites ; ne pas
  promettre une détection automatique fiable des frontières de morceaux.
- Découper un long MP3 ne le rend pas hors ligne tant que `assets/audio/backgrounds/**`
  reste exclu du precache et que la piste conserve `stream: true`, même pour des fichiers de
  moins de 8 Mio. Aucun runtime cache n’est actuellement configuré pour ces fonds ; une réponse
  temporairement conservée par le navigateur n’est pas une garantie. Le volume total et les
  quotas de stockage restent à arbitrer avant tout précache d’une vaste bibliothèque.
- Le projet doit rester privé et local. Vite écoute par défaut sur localhost avec les scripts
  actuels sans `--host` ; ne pas ajouter `--host 0.0.0.0`, tunnel, redirection de port ou
  déploiement sans autorisation explicite. Avec `--host`, les appareils du même réseau local
  peuvent accéder au serveur via l’IP du PC, selon le pare-feu, et Vite n’a pas
  d’authentification. Sur un téléphone, `localhost` désigne le téléphone, pas le PC. Vérifier
  les licences des musiques non libres et des contenus générés par IA avant toute diffusion.

## Technologies et principes

- **Vite** pour le serveur de développement et le build.
- **TypeScript strict** pour la logique et le catalogue.
- **HTML/CSS natifs** pour l’interface ; pas de framework UI obligatoire.
- **Web Audio API** pour les effets, les gains, les fondus, le volume et le muet ;
  **HTMLAudioElement** en streaming pour les quatre longues musiques de fond.
- **vite-plugin-pwa / Workbox** pour le manifeste et le service worker.
- Node.js **22.12+** et npm sont requis pour Vite et les tests TypeScript natifs.
  Python 3 est utilisé seulement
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
src/audio.ts               Moteur audio typé (Web Audio API et streaming)
src/sounds.ts              Source de vérité du catalogue des sons
src/styles.css             Thème sombre et mise en page responsive
public/assets/audio/       Sons courts (WAV/MP3) et anciens assets
public/assets/audio/backgrounds/
                           Quatre longues musiques MP3 lues en streaming
public/assets/images/      Illustrations des sons et rôles
public/assets/icons/       Icônes PWA et favicon
dist/                      Build de production généré
scripts/generate_assets.py Génération des sons et icônes de démonstration
scripts/validate_project.py Validation du build dans dist/
tests/audio.test.mjs        Tests Node du catalogue et du moteur audio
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
- Chacun des 32 rôles possède une image référencée dans `src/sounds.ts` ; **Le Capitaine**
  partage `villageois.jpg` avec Le Villageois faute d’illustration dédiée. Certains
  identifiants techniques reprennent des noms de fichiers abrégés (`lg.jpg`, `gml.jpg`,
  `infect.jpg`, `villvill.jpg`) : la propriété `name` fait foi pour le nom affiché.
- Ambiances illustrées : `nuit` → `nuilt_tranquille.jpg` (orthographe du fichier
  conservée), `jour` → `jour-clair.jpg`, `vote` → `vote-agite.jpg` et
  `attaque-loup` → `lg.jpg` (image partagée avec le rôle Loup-garou).
- Les 36 fichiers JPG actuels — 31 illustrations de rôles, 3 illustrations d’ambiance et
  2 illustrations d’événement — sont des images carrées de **185 × 185 pixels**. Le
  catalogue compte 40 références d’images pour 36 fichiers uniques : `lg.jpg` et
  `villageois.jpg` sont utilisés deux fois, `cupidon.jpg` trois fois. Conserver ce format pour
  les nouvelles cartes et éviter de rogner les illustrations lors de leur normalisation.
- Événements illustrés : `elimination-loup` → `crane-de-loup-garou-en-flammes.jpg`,
  `elimination-villageois` → `crane-de-humain-en-flammes.jpg`, normalisés depuis les PNG
  fournis sans rogner les illustrations, `tomber-amoureux` → `cupidon.jpg` et `cupidon.mp3`
  (partagés avec le rôle Cupidon), et `mort-du-couple` → `cupidon.jpg` (image temporairement
  partagée avec le rôle Cupidon).
- Règle de nommage des nouvelles paires audio/image : le nom du PNG ou de l’image dédiée
  sert de référence. Normaliser la base en minuscules, sans accents et avec des tirets ;
  développer les élisions (`d’` → `de`). Le MP3 et le JPG doivent porter exactement cette
  même base, seule l’extension change. Si le nom audio initial est trop différent ou
  ambigu, renommer le MP3 pour suivre le PNG, sans modifier le PNG source, puis synchroniser
  `src/sounds.ts`, les tests, le validateur, `README.md` et ce fichier. Exemples actuels :
  `crane-de-loup-garou-en-flammes.jpg` / `.mp3` et
  `crane-de-humain-en-flammes.jpg` / `.mp3`.
- Les exceptions historiques (`lg.jpg`, `villageois.jpg`, fonds et anciens assets) ne sont
  pas renommées automatiquement. **Tomber amoureux** est une exception explicite au partage :
  sa carte réutilise exactement `cupidon.jpg` et `cupidon.mp3` du rôle Cupidon. **Mort du
  couple** est une autre exception : `desespoir-amoureux.mp3` utilise `cupidon.jpg`, image
  partagée avec Cupidon, et les deux bases peuvent différer. Toute autre image ou piste audio
  partagée doit être explicitement documentée et autorisée par le validateur.
- `src/styles.css` utilise `height: auto`, `aspect-ratio: 1` et
  `object-fit: contain` pour agrandir le cadre et montrer toute l’image. Ne pas
  réintroduire `object-fit: cover` si le rognage est indésirable.
- Les images sont dans `public/assets/images/` et les patterns Workbox doivent inclure
  les extensions `jpg` et `jpeg` pour les précacher hors ligne.

## Commandes de développement et de validation

Depuis la racine du projet :

```bash
npm install
npm run dev
npm run typecheck
npm run test:audio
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

Le script génère **39 WAV** et **3 icônes PNG**. Les configurations des 27 rôles
ajoutés sont regroupées dans `ROLE_SOUNDS`. Il ne régénère ni les 36 illustrations JPG
ni les 18 MP3 ajoutés manuellement, et il écrase les WAV portant les mêmes noms :
sauvegarder les enregistrements personnalisés avant de l’exécuter. Les treize anciens
WAV `loup-garou`, `enfant`, `nuit`, `jour`, `vote`, `cupidon`, `corbeau`, `juge`, `montreur`,
`victoire`, `chasseur`, `defaite` et `elimination` sont générés mais **non référencés**
par le catalogue.

Le validateur Python attend la présence de `dist/` ; exécuter `npm run build` avant.
Il contrôle actuellement **45 définitions audio (44 affichées + 1 masquée)**, **32 rôles**,
**6 événements**, **2 fins de partie**, les quatre grilles, l’encart dédié **Fin de partie** et
les six drapeaux `duckBackground`, l’unicité des chemins audio hors exception `cupidon.mp3`
documentée, la présence des assets dans le bundle, les révisions et l’absence de doublons dans
le precache, l’exclusion des 4 musiques streaming, les icônes, le manifeste et le HTTP local.
`npm run test:audio` exécute 32 tests supplémentaires.

## Conventions à respecter

- Conserver une interface en français, responsive et utilisable au toucher.
- Conserver l’encart visuel `.ending-section` pour **Fin de partie**, avec `aria-labelledby="ending-title"`
  et la grille `.ending-grid[data-grid="ending"]`. Victoire et Défaite y ont deux colonnes sur
  grand écran et une seule à `max-width: 600px` ; ne pas les réintégrer aux événements.
- Garder le catalogue typé dans `src/sounds.ts` et les sons dans
  `public/assets/audio/`.
- Pour ajouter un rôle, fournir son illustration JPG 185 × 185 et un fichier audio
  WAV ou MP3 distinct, puis compléter l’objet correspondant dans `src/sounds.ts`
  (`id`, `name`, `description`, `file`, `image`, `category`, `role`, `loop` et
  `durationLabel`). Conserver un fichier audio distinct par entrée, sauf exception explicite
  validée ; la seule actuelle est `cupidon.mp3`, partagé par Cupidon et Tomber amoureux. La
  propriété optionnelle `gainDb` règle le gain propre à un effet court en décibels ; elle est
  ignorée pour les musiques streaming. Ne partager une image ou une piste existante que sur
  demande explicite et si le validateur l’autorise.
- Après toute modification du catalogue, synchroniser le compteur de `index.html`,
  `README.md`, le présent fichier et les valeurs attendues dans
  `scripts/validate_project.py` — actuellement **44 sons affichés**, **1 effet masqué**,
  **32 rôles**, **6 événements** et **2 fins de partie**. Les partages d’images actuels sont
  `lg.jpg` (Loup-garou/Attaque), `villageois.jpg` (Villageois/Capitaine) et `cupidon.jpg`
  (Cupidon/Tomber amoureux/Mort du couple). Le seul partage audio autorisé est `cupidon.mp3`
  (Cupidon/Tomber amoureux).
- Après toute modification du comportement audio, du streaming, du cache PWA ou des
  commandes, mettre également à jour `README.md` et le présent fichier. Distinguer
  clairement les tests Node avec doublures des validations sur navigateur réel.
- Les musiques de fond ont `playback: 'background'`, `stream: true`, `loop: true` et
  `fadeDuration: 5` pour le fondu sortant. `fadeInDuration` vaut ce fondu par défaut et
  `startDelay` vaut 0. Ne pas les envoyer à `decodeAudioData()`, au preload ou au precache.
- Hors attaque, l’intro et le fond démarrent au même `t0`. Les fondus de **5 s** approximent
  par 64 segments une courbe égal-puissance adoucie (`smoothstep` + sinus/cosinus). Ne pas
  revenir à une rampe linéaire sans test d’écoute.
- `attaque-loup` utilise `startDelay: 2`, `fadeInDuration: 0` et `introId: 'loup-garou'`.
  Au démarrage du hurlement, l’ancienne piste commence son fondu sortant de 5 s. Deux
  secondes plus tard, réinitialiser `currentTime` à 0 et mettre le gain du combat à 1 sans
  rampe ; ne pas relancer le fondu de l’ancienne piste.
- Les six événements ordinaires (`elimination-loup`, `elimination-villageois`,
  `tomber-amoureux`, `mort-du-couple`, `revelation` et `changement-phase`) portent
  `duckBackground: true`.
  Avec un fond actif, appliquer exactement **fondu sortant de 5 s → démarrage de l’événement
  → fin naturelle → fondu entrant de 5 s**. Conserver le même `HTMLAudioElement`, les mêmes
  nœuds et la même voix par identité : ne pas la disposer, la recharger ni réinitialiser son
  `currentTime`. Seul son `GainNode` varie ; la piste continue silencieusement et reprend à sa
  position atteinte. Sans fond actif, jouer immédiatement. Le chargement et `resume()` sont
  lancés dans le geste avant le premier `await` ; attendre à la fois le buffer et le fondu.
  Chaque nouvel événement remplace le précédent après son propre fondu de 5 s. Un nouveau fond
  ou une fin exclusive ne prend le relais que lorsqu’il est prêt ; il invalide alors le cycle
  et empêche tout retour tardif. Si sa préparation échoue, l’ancien cycle conserve la
  restauration. `stopAll()` annule immédiatement la séquence, y compris une attente réseau ou
  `resume()` sans fin. Les préparations de fond, de fin et les effets ordinaires ont leurs
  propres signaux d’annulation, déclenchés par remplacement, arrêt ciblé ou `stopAll()`. Annuler
  une prise de relais encore en attente avec `stop(id)` préserve le cycle précédent. Une fois le
  relais validé (`backgroundCommittedRequest` ou `exclusiveCommittedRequest`), toute erreur ou
  annulation ciblée encore rattachée à cette requête appelle `stopAll()` : couper aussi l’intro,
  disposer les voix et ne laisser aucune promesse pendante ni voix muette sans propriétaire. Ne
  pas restaurer automatiquement l’ancien cycle après ce point ; une requête plus récente devient
  responsable du nettoyage. Arrêter l’événement actif lance le retour. Ne jamais appliquer ce
  cycle au `cri-coq` masqué, qui reste l’intro de Jour.
- `victoire` et `defaite` ont `category: 'ending'`, une métadonnée `ending` et
  `exclusive: true`, sans `duckBackground`. Ils forment la section **Fin de partie** et sont
  exclus de la règle ci-dessus. À leur activation, couper immédiatement les bruitages courts
  et les démarrages en attente, appliquer le fondu sortant de **5 s** à toutes les musiques
  actives (fond streaming et autre titre de fin compris), puis démarrer le titre choisi seul
  sans fondu entrant et sans retour du fond. Sans musique active, démarrer dès que le buffer
  est prêt. `stopAll()` ou un nouveau choix annule le démarrage en attente ; un appui sur le
  titre exclusif actif l’arrête avec le même fondu.
- Les fondus de fond, y compris le ducking et le retour d’événement, et l’attente exclusive
  suivent `AudioContext.currentTime` : pendant une suspension, les minuteurs se réarment au
  lieu de nettoyer ou démarrer trop tôt. Une transition qui remplace un fondu résout son
  ancienne attente et émet le nouvel état. Vérifier l’identité de la voix et de la transaction
  après chaque `await` pour empêcher une restauration obsolète.
- `startEffect()` est transactionnel : si `start()` ou une notification échoue, retirer la
  source des registres, l’arrêter et la déconnecter avant de propager l’erreur. Démarrer une
  intro avant d’annuler l’ancien cycle permet à ce cycle de conserver la restauration en cas
  d’échec. Toute sortie prématurée de `playBackground()` après le démarrage d’une intro arrête
  cette source dans `finally`. Les préparations de fond, de fin et les effets ordinaires attendent
  leurs promesses avec le signal d’annulation correspondant, y compris pour un réseau ou un
  `resume()` qui ne se termine pas.
- `stopAll()` dispose immédiatement les effets, les musiques, les fondus, les cycles
  événement et tous leurs minuteurs, sans fondu ni retour automatique. Conserver en revanche
  le fondu sortant lors d’un changement de piste et lors de l’arrêt d’une ambiance ou d’un
  titre exclusif actif avec `stop(id)`. Exception : arrêter une prise de relais déjà validée
  utilise l’arrêt complet de sécurité immédiat, sans fondu, pour ne laisser aucune voix orpheline.
  Arrêter un événement ordinaire actif avec `stop(id)` coupe l’effet et lance le fondu de retour
  du fond. Les bruitages eux-mêmes restent sans fondu.
- `elimination-loup` et `elimination-villageois` sont des effets courts ordinaires :
  `loop: false` et `duckBackground: true`, sans `exclusive`, `playback`, `stream` ni fondu
  propre. Leur activation utilise `engine.play()`, leur préchargement suit les autres effets
  et `stopAll()` les coupe immédiatement. Avec un fond actif, ils suivent le cycle de ducking
  documenté ; sans fond, ils restent indépendants. Ne pas restaurer l’ancienne entrée `elimination`.
- Les WAV de démonstration sont synthétiques. Le hurlement du Loup-garou est le MP3
  SoundDino `werewolf-howl-sound.mp3`.
  Source : https://sounddino.com/fr/effects/werewolves/. L’Enfant sauvage utilise le
  MP3 personnalisé `enfant.mp3`, copié depuis `enfant sauvage.mp3` dans les
  Téléchargements. Remplace les fichiers ou mets à jour les chemins dans le
  catalogue.
- Cupidon utilise `cupidon.mp3` (**31,5 s**, stéréo 44,1 kHz, 256 kbps), copié sans
  réencodage depuis `samuelfjohanns-in-love-116205.mp3` dans les Téléchargements.
  L’ancien `cupidon.wav` est conservé mais n’est plus référencé ; l’illustration
  `cupidon.jpg` est inchangée. Vérifier la licence de la piste avant publication.
- L’événement **Tomber amoureux** utilise les mêmes `cupidon.jpg` et `cupidon.mp3` que le
  rôle Cupidon (**31,5 s**), sans copie ni réencodage. Il porte `duckBackground: true`, sans
  boucle ni mode exclusif ; ce partage explicite est la seule duplication de chemin audio
  autorisée par le validateur.
- L’événement **Mort du couple** utilise `desespoir-amoureux.mp3` (**20,2 s**, stéréo 44,1 kHz),
  copié sans réencodage depuis `désespoir amoureux.mp3` dans les Téléchargements. Il utilise
  `cupidon.jpg`, partagé avec la carte Cupidon ; cette association et les bases différentes
  constituent une exception de nomenclature documentée. Vérifier la licence de la piste avant
  publication.
- La fanfare du Capitaine est `fanfare-capitaine.mp3` (**17,9 s**, stéréo 192 kbps),
  copiée sans réencodage depuis `Fanfare Trumpet Announcement Sound Effect.mp3` dans
  les Téléchargements. Faute d’illustration dédiée, sa carte utilise `villageois.jpg`.
  Vérifier sa licence avant publication.
- Le Corbeau utilise `corbeau.mp3` (**7,5 s**, stéréo 24 kHz), copié sans réencodage
  depuis `freesound_community-crows-6371.mp3` dans les Téléchargements. L’ancien
  `corbeau.wav` est conservé mais n’est plus référencé ; l’illustration `corbeau.jpg`
  est inchangée. Sa propriété `gainDb: 8` applique environ ×2,51 sur sa carte sans
  réencodage. Avec FFmpeg, son pic passe de **−16 à −8 dB** avant le volume général.
  Vérifier le rendu à l’écoute et la licence Freesound avant publication.
- Le Juge Bègue utilise `juge.mp3` (**2,1 s**, stéréo 44,1 kHz), copié sans réencodage
  depuis `intrepidmedia-gavel-of-justice-124029.mp3` dans les Téléchargements. L’ancien
  `juge.wav` est conservé mais n’est plus référencé ; l’illustration `juge.jpg` est
  inchangée. Vérifier la licence de la piste avant publication.
- Le Montreur d’Ours utilise `montreur.mp3` (**1,3 s**, stéréo 44,1 kHz), copié sans
  réencodage depuis `universfield-bear-growl-191995.mp3` dans les Téléchargements.
  L’ancien `montreur.wav` est conservé mais n’est plus référencé ; l’illustration
  `montreur.jpg` est inchangée. Sa propriété `gainDb: 8` applique environ ×2,51 sur sa
  carte sans réencodage. Avec FFmpeg, son pic passe de **−9,9 à −1,9 dB** avant le volume
  général. Vérifier le rendu à l’écoute et la licence de la piste avant publication.
- Le bouton Victoire utilise `victoire.mp3` (**1 min 44 s**, stéréo 192 kbps), copié sans
  réencodage depuis `Victory At Last  Epic Music  Medieval Victory.mp3` dans les
  Téléchargements. L’ancien `victoire.wav` est conservé mais n’est plus référencé.
  Vérifier la licence de la musique avant publication.
- Le Chasseur utilise `chasseur.mp3` (**3 s**, stéréo 48 kHz), copié sans réencodage depuis
  `universfield-shotgun-blast-352038.mp3` dans les Téléchargements. L’ancien
  `chasseur.wav` est conservé mais n’est plus référencé ; l’illustration `chasseur.jpg`
  est inchangée. Vérifier la licence de la piste avant publication.
- Le bouton Défaite utilise `defaite.mp3` (**5 min 46 s**, stéréo 192 kbps), copié sans
  réencodage depuis `Music for a Brutal Betrayal - To The Gallows.mp3` dans les
  Téléchargements. L’ancien `defaite.wav` est conservé mais n’est plus référencé.
  Vérifier la licence de la musique avant publication.
- Les cartes Élimination loup et Élimination villageois utilisent respectivement
  `crane-de-loup-garou-en-flammes.mp3` (**12,9 s**, stéréo 44,1 kHz), copié sans réencodage depuis
  `mort loup.mp3`, et `crane-de-humain-en-flammes.mp3` (**9,8 s**, stéréo 44,1 kHz), copié sans
  réencodage depuis `mort village.mp3`, le fichier présent pour le son humain. Leurs JPG
  185 × 185 sont `crane-de-loup-garou-en-flammes.jpg` et `crane-de-humain-en-flammes.jpg`, normalisés depuis
  `Crâne de loup-garou en flammes.png` et `Crâne d'humain en flammes.png`. L’ancien
  `elimination.wav` reste généré mais n’est plus référencé. Vérifier les licences avant
  publication.
- Le pic du hurlement mesuré avec FFmpeg est de **−20,5 dB**. Sa propriété `gainDb: 12`
  applique environ ×4 sur la carte et les intros Nuit/Attaque, sans réencoder le fichier.
  Vérifier le rendu et l’absence de saturation à l’écoute.
- Musiques de fond ajoutées en MP3 stéréo 96 kbps, sans modifier les originaux des
  Téléchargements : `nuit` → `backgrounds/tense-path.mp3`, `jour` →
  `backgrounds/medieval-village.mp3`, `vote` → `backgrounds/stressful-talks.mp3` et
  `attaque-loup` → `backgrounds/deadly-combat.mp3`. Le coq est `cry-chicken.mp3`.
  Les quatre fonds pèsent ensemble 230 978 530 octets (environ 220 Mio). Vérifier les
  licences de toutes les nouvelles pistes avant toute publication.
- Le manifeste PWA est configuré dans `vite.config.ts`. Ne pas éditer manuellement
  `dist/manifest.webmanifest` ou `dist/sw.js`.
- Les patterns Workbox dans `vite.config.ts` précachent les JS, CSS, images et sons
  courts avec révision et sans URL dupliquée. `maximumFileSizeToCacheInBytes` vaut
  **8 Mio** (`8 * 1024 * 1024`) pour inclure `victoire.mp3` et `defaite.mp3`
  (8 312 626 octets). `assets/audio/backgrounds/**` est exclu par `globIgnores` : ne pas
  réintégrer ces longs MP3 au precache initial ni à un runtime cache sans avoir validé
  leur poids et les requêtes Range. Ne pas réintroduire de liste `APP_SHELL` manuelle.
- L’activation audio doit rester déclenchée par un geste utilisateur. Conserver la
  gestion de `webkitAudioContext` et des états `suspended`/`interrupted` de Safari.
- Ne pas supprimer ou modifier les anciens fichiers JavaScript sans autorisation
  explicite ; ils peuvent servir de sauvegarde pendant la migration.
- Conserver le projet en local par défaut. Toute publication ou déploiement sur un
  hébergeur nécessite une autorisation et une cible explicites de l’utilisateur.

## Limites et points de contrôle

- Les 26 WAV référencés sont des signatures synthétiques de démonstration, pas des
  enregistrements officiels des rôles. Les 18 MP3 sont ajoutés manuellement.
- Victoire et Défaite restent des fins de partie Web Audio préchargées et décodées, et non des
  fonds streaming. Vérifier leur latence et leur empreinte mémoire sur téléphone,
  surtout pour Défaite (5 min 46 s).
- Les quatre longs MP3 de fond sont lus en streaming 96 kbps et exclus du precache ;
  leur fonctionnement hors ligne n’est pas garanti. Ils ajoutent environ 220 Mio dans
  `public/` et autant dans `dist/` après chaque build.
- Les 32 tests Node utilisent des doublures Web Audio et `HTMLAudioElement`. Les contrôles
  automatisés documentés passent (tests, TypeScript, build et validateur Python), mais ils
  ne valident pas la lecture réelle, le décodage navigateur ou les gestes utilisateur.
- Vérifier sur navigateur et téléphone la piste de Cupidon (**31,5 s**) avec `cupidon.jpg`,
  en lecture unique sans boucle.
- Vérifier aussi **Tomber amoureux** (**31,5 s**) : mêmes `cupidon.jpg` et `cupidon.mp3` que
  le rôle, fondu du fond pendant 5 s, lecture unique sans boucle, puis retour du même fond
  avec un fondu de 5 s.
- Vérifier aussi **Mort du couple** (**20,2 s**) : fondu du fond pendant 5 s, lecture unique
  sans boucle avec `desespoir-amoureux.mp3`, puis retour du même fond avec un fondu de 5 s ;
  l’image partagée est `cupidon.jpg`.
- La checklist manuelle du `README.md` reste à exécuter sur navigateur de bureau et sur
  téléphone réel, notamment Safari/iOS : intros Jour/Nuit, fanfare du Capitaine avec
  `villageois.jpg`, croassement du Corbeau (**+8 dB**) avec `corbeau.jpg`, coup de marteau du
  Juge Bègue (2,1 s) avec `juge.jpg`, grondement du Montreur d’Ours (**+8 dB**) avec
  `montreur.jpg`, cycles fondu → événement → retour pour les six événements, fins de partie
  exclusives Victoire (1 min 44 s) et Défaite (5 min 46 s) sans retour du fond : bruitages
  coupés, fondus de 5 s puis titre seul, coup de fusil du Chasseur avec
  `chasseur.jpg`, délai de 2 s de l’attaque, fondus sortants de 5 s, arrêt général immédiat, gain
  du hurlement (+12 dB), volume/muet, clics rapides, streaming, boucles et hors ligne des
  sons courts.
- Vérifier aussi sur navigateur et téléphone les deux éliminations, **Révélation** et
  **Changement de phase** : bonne association image/MP3, lecture unique sans boucle, fondu du
  fond avant l’effet puis retour après sa fin, et arrêt général immédiat sans retour tardif.
- La lecture en arrière-plan avec l’écran verrouillé dépend des navigateurs.
- Dernier audit documenté : 0 vulnérabilité en production et 4 alertes modérées dans
  l’outillage de développement Workbox/glob, à revérifier avant publication. Ne pas
  appliquer `npm audit fix --force` sans examiner les changements de dépendances.

## Critère de fin d’une modification

Une modification est considérée comme vérifiée lorsque :

1. `npm test` passe : 32 tests audio, TypeScript strict et build de production ;
2. `python scripts/validate_project.py` passe après le build ;
3. les fonctionnalités touchées sont relues et les scénarios manuels du `README.md` sont
   exécutés sur navigateur et téléphone réel avant de déclarer la validation complète ;
4. aucun fichier généré dans `dist/` ou `node_modules/` n’a été édité manuellement ;
5. les compteurs, `README.md`, le présent fichier et `scripts/validate_project.py`
   sont synchronisés avec le catalogue.
