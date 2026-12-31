# Soundbox — Loups-Garous de Thiercelieux

Prototype de soundbox responsive et installable (PWA) pour jouer des ambiances,
signatures de rôles, signaux d’événements et fins de partie pendant une partie.

Technologies : **Vite, TypeScript strict, HTML/CSS, Web Audio API et HTMLAudioElement**.
La PWA et le service worker sont générés pendant le build avec `vite-plugin-pwa`.

Le catalogue affiche **44 sons** : **4 ambiances**, **32 rôles**, **6 événements** et **2 fins de partie**.
Un effet technique supplémentaire, le cri de coq, est déclenché par le jour sans carte
dédiée. Les rôles couverts reprennent les illustrations du projet ; **Le Capitaine**
utilise temporairement celle du Villageois, faute d’illustration dédiée. Les événements
**Élimination loup** et **Élimination villageois** ont chacun leur son et leur image.
L’événement **Tomber amoureux** réutilise l’image et le MP3 de Cupidon ; **Mort du couple**
réutilise aussi son image. **Victoire** et **Défaite** sont regroupés dans un encart visuel distinct **Fin de partie**,
avec deux colonnes sur grand écran et une sur téléphone. Ils restent exclus du cycle avec retour
du fond. Cette liste ne prétend pas inclure toutes les extensions officielles.

## Bilan de la session

Les travaux de cette session ont notamment abouti à :

- un catalogue de **44 sons affichés + 1 effet technique masqué**, avec 4 ambiances, 32 rôles,
  6 événements ordinaires et 2 fins de partie ;
- l’intégration des quatre musiques de fond en streaming, des fondus de transition, de la
  séquence différée de **Attaque de loup** et de l’arrêt général immédiat ;
- l’ajout des sons et illustrations personnalisés, des gains ciblés du Loup-garou, du Montreur
  d’Ours et du Corbeau, ainsi que la règle de nomenclature des paires audio/image ;
- la séparation de **Victoire** et **Défaite** dans un encart **Fin de partie** distinct, et
  l’ajout de **Tomber amoureux** avec l’image et le MP3 partagés de Cupidon ;
- le cycle **fondu du fond → événement → retour du fond** pour les six événements ordinaires,
  sans recharger ni réinitialiser la musique, et le comportement exclusif des fins de partie ;
- le durcissement des annulations et des arrêts pendant les chargements, les fondus et les
  relais, avec **32 tests Node**, le TypeScript strict, le build Vite et le validateur Python
  synchronisés.

L’ambition de **plusieurs playlists par bouton**, avec choix aléatoire pour varier continuellement
le jeu, est notée pour une évolution future. Les **playlists aléatoires**, le **découpage des
longs MP3**, la détection automatique des frontières de morceaux et un **cache sélectif par
playlist** ont été discutés, mais ne sont **pas implémentés**. Le projet reste local et non
publié ; la validation réelle sur navigateur et téléphone reste à effectuer.

## Prérequis sur PC Windows

### Node.js et npm

Ouvre **PowerShell** et installe la version **LTS** de Node.js avec `winget` :

```powershell
winget install --id OpenJS.NodeJS.LTS --exact
```

Le package installe également npm. Ferme puis rouvre PowerShell, puis vérifie les
installations :

```powershell
node --version
npm --version
```

Si `winget` n'est pas reconnu, installe d'abord l'extension **App Installer** depuis le
Microsoft Store, puis recommence.

### Git Bash

Dans **PowerShell**, installe **Git for Windows** avec `winget` :

```powershell
winget install --id Git.Git --exact
```

Ferme puis rouvre PowerShell. Le package Git for Windows comprend également **Git Bash**,
que tu peux lancer depuis le menu Démarrer. Vérifie Git dans PowerShell :

```powershell
git --version
```

Puis vérifie Git Bash depuis Git Bash :

```bash
bash --version
```

Utilise Git Bash pour exécuter les commandes du projet.

### Mistral Vibe en local

Mistral Vibe est un agent de développement en ligne de commande. Sur Windows, la
méthode officielle utilise `uv` et Python 3.14. Ouvre **PowerShell** et installe `uv` :

```powershell
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
```

Ouvre ensuite un nouveau terminal et installe Mistral Vibe :

```powershell
uv tool install --python 3.14 mistral-vibe
```

Si la commande `vibe` n'est pas reconnue, exécute :

```powershell
uv tool update-shell
```

puis rouvre le terminal. Vérifie l'installation et lance Vibe depuis le dossier du projet :

```powershell
vibe --version
vibe
```

Connecte-toi ensuite avec ton compte Mistral ou une clé API. Documentation officielle :
<https://github.com/mistralai/mistral-vibe>.

> Mistral Vibe est un outil de développement facultatif : il n'est pas nécessaire pour
> exécuter la soundbox. Les commandes du projet nécessitent Node.js, npm et, pour la
> validation, Python 3.

## Installation et lancement

Node.js **22.12 ou plus récent** et npm sont nécessaires pour Vite et les tests TypeScript
natifs de Node.

```bash
npm install
npm run dev
```

Ouvre l’URL indiquée par Vite, généralement <http://localhost:5173>.

Autres commandes :

```bash
npm run typecheck   # Vérification TypeScript strict
npm run test:audio  # 32 tests du catalogue et du moteur audio (Node 22.12+)
npm run build       # Typecheck + build de production dans dist/
npm run preview     # Prévisualise le build de production
npm test            # Tests audio + typecheck + build
```

### Confidentialité et accès au serveur local

Les scripts `npm run dev` et `npm run preview` ne passent actuellement aucune option `--host` :
Vite écoute donc par défaut sur `localhost`, sans exposition volontaire au réseau. Sur un
téléphone, `localhost` désigne le téléphone lui-même, pas ton PC. Pour atteindre le serveur du
PC depuis un téléphone, il faut au contraire une connexion au réseau local et un serveur
accessible ; cela ne nécessite pas forcément un accès à Internet.

Ne pas utiliser `--host` / `--host 0.0.0.0`, un tunnel, une redirection de port ou un hébergeur
sans autorisation explicite. Avec `--host`, des appareils du même Wi-Fi peuvent accéder au
serveur via l’IP locale du PC, selon le pare-feu ; ce n’est pas automatiquement une exposition
publique, mais le serveur Vite n’a pas d’authentification. Pour préserver la confidentialité
des musiques non libres et des contenus générés par IA, conserver le projet en local, ne pas
diffuser `public/` ou `dist/` sans autorisation explicite et vérifier les licences avant toute
publication.

## Utiliser la soundbox

1. Touche **Activer le son** : cette interaction débloque l’audio sur mobile.
2. Attends le préchargement des sons courts. Les quatre musiques de fond sont chargées
   en streaming uniquement lorsque tu les utilises.
3. Choisis une ambiance, un rôle, un événement ou une fin de partie. Hors séquence spécifique
   de l’attaque, une nouvelle ambiance remplace l’ancienne avec un crossfade de **5 secondes**.
4. **Jour** lance le coq et *Medieval Village* ensemble ; **Nuit** lance le hurlement et
   *Tense Path* ensemble. **Attaque de loup** lance d’abord le hurlement et commence le
   fondu sortant de l’ancienne piste ; *Deadly Combat* démarre **2 secondes plus tard**,
   sans fondu entrant. Les bruitages courts ne sont pas fondus.
5. Pour chacun des six événements ordinaires — **Élimination loup**, **Élimination
   villageois**, **Tomber amoureux**, **Mort du couple**, **Révélation** et **Changement de
   phase** — le fond actif
   s’atténue jusqu’au silence pendant **5 secondes**. L’événement démarre ensuite ; à sa fin
   naturelle, le même flux revient avec un fondu de **5 secondes**, sans être rechargé ni
   réinitialisé. Il continue silencieusement pendant l’événement et reprend à sa position de
   lecture atteinte. Sans fond actif, l’événement démarre immédiatement. Pendant un cycle avec
   fond, un nouvel événement remplace le précédent après un nouveau fondu de **5 secondes**.
   Un nouveau fond ou une fin de partie prend le relais lorsqu’il est prêt et annule alors le
   retour automatique ; si sa préparation échoue, l’ancien cycle peut terminer normalement.
   Annuler une prise de relais encore en attente préserve l’ancien cycle. Une fois le relais
   commencé, une annulation ciblée ou une erreur de démarrage déclenche un **arrêt complet de
   sécurité** : les pistes et intros sont coupées immédiatement, sans restauration tardive ni
   voix silencieuse orpheline. **Tout arrêter** annule immédiatement le cycle et son retour.
   Toucher l’événement actif l’arrête et lance le retour du fond.
6. Dans **Fin de partie**, **Victoire** et **Défaite** coupent immédiatement les bruitages et
   les démarrages en attente. Toutes les musiques actives, y compris l’autre titre de fin,
   s’affaiblissent pendant **5 secondes** ; le titre choisi démarre ensuite seul, sans fondu
   entrant. Sans musique active, il démarre dès que son fichier est prêt. **Tout arrêter** ou
   un nouveau choix pendant la préparation annule ce démarrage. Après le début du relais, un
   arrêt ciblé ou une erreur applique l’arrêt complet de sécurité décrit au point 5. Toucher le
   titre actif l’arrête avec le même fondu sortant. Ces deux boutons sont **exclus de la règle
   des événements** et ne restaurent pas le fond.
7. Touche à nouveau une ambiance pour l’arrêter avec un fondu de **5 secondes**. **Tout
   arrêter** coupe instantanément toutes les musiques et tous les bruitages, y compris un
   démarrage en attente ou un cycle événement en cours.
8. Règle le volume général ou active le muet. Les réglages sont conservés localement.

**Élimination loup** et **Élimination villageois** remplacent l’ancienne carte unique.
Chacune joue son MP3 une seule fois, sans boucle, fondu propre ni mode exclusif, et affiche
sa propre illustration. Avec un fond actif, elles suivent la séquence de mise en silence et de
retour décrite ci-dessus.

Les fondus utilisent une courbe **égal-puissance adoucie** (sinus/cosinus avec des
extrémités progressives) plutôt qu’une rampe linéaire. Cela limite les à-coups et le creux
de volume pendant les transitions ; les effets eux-mêmes restent sans fondu, tandis que les
événements ordinaires font varier le gain de leur fond.

Le hurlement du Loup-garou bénéficie d’un gain ciblé de **+12 dB** sur sa carte et dans
les intros **Nuit** et **Attaque de loup**, sans réencodage du MP3. Le grondement du
Montreur d’Ours et les croassements du Corbeau reçoivent chacun un gain ciblé de **+8 dB**
(environ ×2,5) sur leur carte, également sans réencodage. Le réglage de l’ours porte son
pic mesuré de **−9,9 à −1,9 dB** avant le volume général, en conservant environ **1,9 dB
de marge à 100 %** ; celui du Corbeau le porte de **−16 à −8 dB**, soit environ **8 dB de
marge à 100 %**. Les autres effets et les musiques conservent leur niveau.

## Rôles actuellement affichés

- **Rôles initiaux (4)** : Loup-garou, Voyante, Sorcière et Cupidon.
- **Ajouts — série 1 (16)** : L’Ancien, L’Ange, Le Bouc émissaire, Le Chasseur,
  Le Chevalier à l’épée rouillée, Le Chien-loup, Le Comédien, Le Corbeau,
  L’Enfant sauvage, Le Joueur de flûte, Les 3 Frères, La Gitane,
  Le Grand Méchant Loup, L’Idiot du Village, L’Infect Père des Loups et Le Juge Bègue.
- **Ajouts — série 2 (3)** : Le Loup-blanc, Le Montreur d’Ours et La Petite Fille.
- **Ajouts — série 3 (8)** : Le Renard, Le Salvateur, L’Abominable Sectaire,
  La Servante Dévouée, Les 2 Sœurs, Le Villageois, Le Villageois-Villageois et Le Voleur.
- **Ajout — série 4 (1)** : Le Capitaine, avec une fanfare de trompette et, faute
  d’illustration dédiée, l’image du Villageois.

## Personnaliser les sons

### Fichiers audio

Le catalogue contient **45 définitions audio** pour **44 boutons visibles** et l’effet masqué
`cri-coq`. Elles référencent **44 fichiers distincts** — **26 WAV synthétiques** et **18 MP3** —
car `cupidon.mp3` est volontairement partagé par Cupidon et Tomber amoureux. Le dossier
`public/assets/audio/` contient **39 WAV** et **18 MP3** ; les anciens WAV `loup-garou`,
`enfant`, `nuit`, `jour`, `vote`, `cupidon`, `corbeau`, `juge`, `montreur`, `victoire`, `chasseur`,
`defaite` et `elimination` sont conservés mais ne sont plus référencés. Hors MP3 ajoutés manuellement, les signatures
des rôles restent des créations de démonstration. Le hurlement `werewolf-howl-sound.mp3` et
la piste `enfant.mp3` (**23,2 s**) sont conservés. Cupidon utilise `cupidon.mp3` (**31,5 s**,
stéréo 44,1 kHz, 256 kbps), copié sans réencodage depuis `samuelfjohanns-in-love-116205.mp3` ;
l’ancien `cupidon.wav` est conservé mais n’est plus référencé et l’illustration `cupidon.jpg`
est inchangée. L’événement **Tomber amoureux** partage volontairement `cupidon.jpg` et
`cupidon.mp3` avec ce rôle, sans copier ni réencoder les fichiers. Vérifier la licence de la
piste avant publication. L’événement **Mort du couple**
utilise `desespoir-amoureux.mp3` (**20,2 s**, stéréo 44,1 kHz), copié sans réencodage depuis
`désespoir amoureux.mp3`, avec `cupidon.jpg` partagé avec la carte Cupidon. Vérifier la licence
de cette piste avant publication. La fanfare `fanfare-capitaine.mp3`
(**17,9 s**, stéréo 192 kbps) est copiée sans réencodage depuis
`Fanfare Trumpet Announcement Sound Effect.mp3` et alimente la carte de rôle **Le Capitaine**.
Le Corbeau utilise `corbeau.mp3` (**7,5 s**, stéréo 24 kHz), copié sans réencodage depuis
`freesound_community-crows-6371.mp3` ; l’ancien `corbeau.wav` est conservé mais n’est plus
référencé. Le Juge Bègue utilise `juge.mp3` (**2,1 s**, stéréo 44,1 kHz), copié sans
réencodage depuis `intrepidmedia-gavel-of-justice-124029.mp3` ; l’ancien `juge.wav` est
conservé mais n’est plus référencé et l’illustration `juge.jpg` est inchangée. Le Montreur
d’Ours utilise `montreur.mp3` (**1,3 s**, stéréo 44,1 kHz), copié sans
réencodage depuis `universfield-bear-growl-191995.mp3` ; l’ancien `montreur.wav` est conservé
mais n’est plus référencé. Le bouton **Victoire** utilise `victoire.mp3` (**1 min 44 s**,
stéréo 192 kbps), copié sans réencodage depuis `Victory At Last  Epic Music  Medieval Victory.mp3` ;
l’ancien `victoire.wav` est conservé mais n’est plus référencé. Le Chasseur utilise
`chasseur.mp3` (**3 s**, stéréo 48 kHz), copié sans réencodage depuis
`universfield-shotgun-blast-352038.mp3` ; l’ancien `chasseur.wav` est conservé mais n’est plus
référencé. Le bouton **Défaite** utilise `defaite.mp3` (**5 min 46 s**, stéréo 192 kbps), copié
sans réencodage depuis `Music for a Brutal Betrayal - To The Gallows.mp3` ; l’ancien
`defaite.wav` est conservé mais n’est plus référencé.

Les cartes **Élimination loup** et **Élimination villageois** utilisent respectivement
`crane-de-loup-garou-en-flammes.mp3` (**12,9 s**, stéréo 44,1 kHz), copié sans réencodage depuis
`mort loup.mp3`, et `crane-de-humain-en-flammes.mp3` (**9,8 s**, stéréo 44,1 kHz), copié sans
réencodage depuis `mort village.mp3`, le fichier téléchargé correspondant au son humain.
Leurs illustrations dédiées sont `crane-de-loup-garou-en-flammes.jpg` et `crane-de-humain-en-flammes.jpg`,
normalisées en **185 × 185** depuis les PNG fournis. Ce sont des effets courts à lecture
unique, sans boucle, fondu propre ou mode exclusif ; elles suivent la règle des événements
ordinaires. L’ancien `elimination.wav` est conservé mais
n’est plus référencé.

Les quatre musiques de fond ont été converties en **MP3 stéréo 96 kbps**, sans modifier
les originaux 192 kbps dans Téléchargements. Leur poids total est de **230 978 530
octets** (environ **220 Mio**), contre 462 041 308 octets pour les originaux :

| Bouton | Fichier dans `assets/audio/backgrounds/` | Durée | Séquence |
| --- | --- | --- | --- |
| Nuit paisible | `tense-path.mp3` | 20 min 42 s | Hurlement du Loup-garou en même temps |
| Jour clair | `medieval-village.mp3` | 3 h 21 min 28 s | `cry-chicken.mp3` en même temps |
| Vote chaotique | `stressful-talks.mp3` | 31 min 54 s | Aucune introduction |
| Attaque de loup | `deadly-combat.mp3` | 1 h 06 min 44 s | Hurlement, puis combat après 2 s sans fondu |

Ces longues pistes utilisent `HTMLAudioElement` en streaming et un `GainNode` individuel
pour les fondus ; elles ne sont **ni décodées en `AudioBuffer`, ni préchargées, ni incluses
dans le precache initial**. Leur lecture hors ligne n’est donc pas garantie.

Dans le catalogue, `fadeDuration` règle le fondu sortant, `fadeInDuration` le fondu entrant
et `startDelay` le délai avant le démarrage audible du fond, en secondes. L’attaque utilise
respectivement **5**, **0** et **2**.

Pour utiliser tes propres sons :

- remplace les fichiers en conservant leurs noms, ou
- modifie le catalogue typé `src/sounds.ts` et les chemins correspondants.

### Règle de nommage des paires audio/image

Pour toute **nouvelle carte avec une illustration dédiée**, le nom de l’image sert de
référence. On utilise une base normalisée en minuscules, sans accents et avec des tirets ;
les élisions sont développées pour rester lisibles (`d’` → `de`). Le fichier audio et le
JPG doivent partager **exactement la même base**, seule l’extension change. Exemples :

- `crane-de-loup-garou-en-flammes.jpg` ↔ `crane-de-loup-garou-en-flammes.mp3` ;
- `crane-de-humain-en-flammes.jpg` ↔ `crane-de-humain-en-flammes.mp3`.

Si le nom du son téléchargé est trop différent ou ambigu, **renomme le MP3 pour suivre le
nom normalisé du PNG**, sans modifier le PNG source. Mets ensuite à jour `file` et `image`
dans `src/sounds.ts`, les tests, `scripts/validate_project.py`, ce README et `AGENTS.md`.
Les exceptions historiques (`lg.jpg`, `villageois.jpg`, les fonds et les anciens assets)
ne sont pas renommées automatiquement. **Tomber amoureux** est une exception explicite au
partage de fichiers : sa carte réutilise exactement `cupidon.jpg` et `cupidon.mp3` du rôle
Cupidon. **Mort du couple** est une autre exception : `desespoir-amoureux.mp3` utilise
`cupidon.jpg`, image partagée avec Cupidon, et les deux bases peuvent différer. Toute autre
nouvelle exception, image partagée ou piste audio partagée doit être explicitement documentée
et autorisée par le validateur.

### Images des cartes

Chaque entrée peut référencer une illustration avec la propriété `image` dans
`src/sounds.ts`. Les **36 fichiers JPG actuels** — 31 illustrations de rôles, 3
illustrations d’ambiance et 2 illustrations d’événement — sont des images carrées de
**185 × 185 pixels**. **Attaque de loup** réutilise `lg.jpg`, **Le Capitaine** réutilise
`villageois.jpg`, et **Tomber amoureux** comme **Mort du couple** réutilisent `cupidon.jpg` :
le catalogue compte donc **40 références pour 36 fichiers uniques**. `lg.jpg` et
`villageois.jpg` sont utilisées deux fois, tandis que `cupidon.jpg` l’est trois fois.

- **Nuit paisible** : `assets/images/nuilt_tranquille.jpg` (orthographe conservée) ;
- **Jour clair** : `assets/images/jour-clair.jpg` ;
- **Vote chaotique** : `assets/images/vote-agite.jpg` ;
- **Attaque de loup** : `assets/images/lg.jpg` (image partagée avec le Loup-garou) ;
- **Le Capitaine** : `assets/images/villageois.jpg` (image partagée avec le Villageois) ;
- **Tomber amoureux** : `assets/images/cupidon.jpg` et `assets/audio/cupidon.mp3` (partagés avec Cupidon) ;
- **Mort du couple** : `assets/images/cupidon.jpg` (image temporairement partagée avec Cupidon) ;
- **Élimination loup** : `assets/images/crane-de-loup-garou-en-flammes.jpg` ;
- **Élimination villageois** : `assets/images/crane-de-humain-en-flammes.jpg`.

Les illustrations des rôles et leurs chemins sont indiqués dans `src/sounds.ts`.
Certains fichiers gardent un nom technique abrégé (`lg.jpg`, `gml.jpg`, `infect.jpg`,
`villvill.jpg`) : la propriété `name` fait foi pour le nom affiché. Le CSS utilise
`height: auto`, `aspect-ratio: 1` et `object-fit: contain` pour montrer toute l’image
dans un cadre agrandi.

### Ajouter un rôle

1. Ajoute une illustration JPG de **185 × 185** dans `public/assets/images/` et un
   fichier audio WAV ou MP3 distinct dans `public/assets/audio/`.
2. Ajoute son objet dans `SOUND_CATALOG`, dans `src/sounds.ts`, avec `category: 'role'`
   et les propriétés `id`, `name`, `description`, `file`, `image`, `role`, `loop` et
   `durationLabel`. Fais correspondre le libellé de durée au fichier réel. La propriété
   optionnelle `gainDb` règle le gain propre à l’effet en décibels (`12` pour le hurlement,
   `8` pour le Montreur d’Ours et le Corbeau).
3. Pour un son synthétique, ajoute aussi sa configuration dans `ROLE_SOUNDS`, dans
   `scripts/generate_assets.py`.
4. Synchronise le compteur de `index.html`, ce README, `AGENTS.md` et les nombres
   attendus dans `scripts/validate_project.py` — actuellement **44 sons affichés**,
   **1 effet technique masqué**, **32 rôles** et **6 événements**. Une image peut être partagée
   sur demande explicite si le validateur l’autorise : `lg.jpg` (Loup-garou/Attaque),
   `villageois.jpg` (Villageois/Capitaine) et `cupidon.jpg` (Cupidon/Tomber amoureux/Mort du
   couple). Seule exception audio actuelle : `cupidon.mp3` est partagé par Cupidon et Tomber
   amoureux.

### Cache PWA et fonctionnement hors ligne

Les fichiers de `public/` sont copiés dans `dist/`. Le plugin PWA précache les JS, CSS,
images et sons courts avec une révision et sans URL dupliquée. La limite
`maximumFileSizeToCacheInBytes` est fixée à **8 Mio** pour inclure `victoire.mp3` et
`defaite.mp3` (**8 312 626 octets**). Les fichiers de `assets/audio/backgrounds/` sont
explicitement exclus par `globIgnores` et chargés en streaming à la demande ; ils ne sont
pas garantis hors ligne. Il n’y a pas de liste `APP_SHELL` à maintenir manuellement.

Après une première visite depuis un serveur accessible, il faut laisser le service worker
s’activer et terminer le precache. Les ressources précachées — interface, images, effets et fins de partie — peuvent ensuite
être utilisées sans Internet. Cette disponibilité dépend du navigateur,
du stockage disponible et de la conservation du cache sur l’appareil.

Aucun runtime cache n’est configuré pour les quatre fonds exclus. Le navigateur peut conserver
temporairement certaines réponses, mais cela ne garantit pas leur disponibilité hors ligne.
Découper ces MP3 ne change rien tant que le dossier reste exclu par `globIgnores` et que les
entrées conservent `stream: true`, même si chaque nouveau fichier fait moins de 8 Mio. Le poids
total de la bibliothèque reste également à prendre en compte.

Pour un grand nombre de playlists, une approche possible serait de télécharger explicitement
les playlists choisies et de limiter la lecture aléatoire aux morceaux disponibles hors ligne.
C’est une **piste de conception discutée, non implémentée** ; tout précache complet ou runtime
cache devra être arbitré selon le poids, les quotas, les requêtes Range et les tests sur appareil.

### Régénérer les assets de démonstration

```bash
python scripts/generate_assets.py
```

Le script génère **39 WAV** et **3 icônes PNG**. Il ne régénère ni les 36 illustrations
JPG ni les 18 MP3 ajoutés manuellement. Il écrase les WAV portant les mêmes noms,
y compris les treize anciens WAV désormais non référencés : sauvegarde tes
enregistrements personnalisés avant de l’exécuter.

## Valider le build

```bash
npm run build
python scripts/validate_project.py
```

Le validateur Python utilise uniquement la bibliothèque standard. Il contrôle le HTML
compilé, les **44 sons affichés et l’effet masqué**, les **32 rôles**, les **6 événements**
et les **2 fins de partie**, les quatre grilles et l’encart dédié **Fin de partie**, l’unicité
des chemins audio hors exception Cupidon documentée, la présence des assets dans `public/` et
`dist/`, leurs références dans le bundle, les icônes PNG, le manifeste et le chargement HTTP
local. Il vérifie aussi que les **4 musiques streaming sont exclues du precache**, que les
autres assets publics ont une révision et qu’aucune URL Workbox n’est dupliquée. Il contrôle
les six drapeaux `duckBackground` et l’exclusion des
fins de partie. Il vérifie la signature des JPEG, pas leurs dimensions : conserve le contrôle
**185 × 185** lors de l’ajout d’images. Les **32 tests Node** couvrent le catalogue, les
cycles fondu → événement → retour pour les six événements, les annulations, les échecs de
chargement, les préparations infinies (effets ordinaires compris), les arrêts de sécurité après
relais, les rollbacks de démarrage, les suspensions, les transitions exclusives de Fin de partie,
la séquence différée de l’attaque, l’arrêt général immédiat, les gains ciblés du hurlement, du
Montreur d’Ours et du Corbeau, les fondus successifs et la reprise du contexte audio à l’aide de
doublures Web Audio et `HTMLAudioElement`.

### État des vérifications

Les contrôles automatisés documentés passent : **32/32 tests Node**, TypeScript strict,
build Vite et validateur Python. Les quatre MP3 de fond ainsi que les pistes Cupidon,
Mort du couple, Capitaine, Corbeau, Juge Bègue, Montreur d’Ours, Victoire, Chasseur,
Défaite et les deux éliminations ont aussi été décodés intégralement avec FFmpeg sans erreur.

Les tests Node vérifient la logique du moteur, mais pas la lecture réelle dans un
navigateur. Ils ne remplacent donc pas les contrôles suivants sur ordinateur et téléphone.

### Checklist de validation manuelle

Ces scénarios restent à cocher sur un navigateur de bureau puis sur un téléphone réel,
notamment avec Safari/iOS :

- [ ] **Jour** : le coq et *Medieval Village* démarrent ensemble, le fond monte pendant
  5 secondes et le coq reste sans fondu.
- [ ] **Jour → Nuit** : les deux musiques se croisent pendant 5 secondes et le hurlement
  du Loup-garou joue simultanément, sans fondu.
- [ ] **Vote chaotique** : *Stressful Talks* démarre sans introduction.
- [ ] **Cupidon** : la piste de 31,5 s se lance une fois, sans boucle, et la carte conserve
  `cupidon.jpg`.
- [ ] **Tomber amoureux** : la carte affiche `cupidon.jpg` et utilise le même `cupidon.mp3`
  que le rôle ; le fond s’atténue pendant 5 s, la piste de 31,5 s se lance une fois, puis le
  même fond revient avec un fondu de 5 s.
- [ ] **Mort du couple** : le fond s’atténue pendant 5 s, la piste de 20,2 s se lance une
  fois, puis le même fond revient avec un fondu de 5 s ; la carte affiche `cupidon.jpg`,
  image temporairement partagée avec Cupidon.
- [ ] **Le Capitaine** : la fanfare de 17,9 s se lance une fois, sans boucle, et la carte
  affiche bien `villageois.jpg`.
- [ ] **Le Corbeau** : le croassement de 7,5 s avec un gain de **+8 dB** se lance une fois,
  sans boucle ni saturation, et la carte conserve `corbeau.jpg`.
- [ ] **Le Juge Bègue** : le coup de marteau de 2,1 s se lance une fois, sans boucle, et
  la carte conserve `juge.jpg`.
- [ ] **Le Montreur d’Ours** : le grondement de 1,3 s avec un gain de **+8 dB** se lance
  une fois, sans boucle ni saturation, et la carte conserve `montreur.jpg`.
- [ ] **Élimination loup / Élimination villageois** : chaque carte affiche sa propre image
  et joue son MP3 une seule fois, sans boucle ; avec un fond actif, le fondu sortant précède
  l’effet et le fondu entrant suit sa fin. **Tout arrêter** les coupe immédiatement.
- [ ] **Révélation / Changement de phase** : ces deux événements suivent exactement la même
  séquence fondu du fond → effet → retour du fond que les trois autres événements.
- [ ] **Fin de partie — affichage** : l’encart est visuellement distinct, contient uniquement
  Victoire et Défaite, affiche deux colonnes sur grand écran et une seule sur téléphone.
- [ ] **Fin de partie — Victoire** : les bruitages sont coupés, les musiques actives
  (Défaite comprise) s’affaiblissent pendant 5 s, puis la musique de 1 min 44 s démarre seule
  sans fondu entrant et sans retour du fond ; **Tout arrêter** l’interrompt immédiatement.
- [ ] **Le Chasseur** : le coup de fusil de 3 s se lance une fois, sans boucle, et la carte
  conserve `chasseur.jpg`.
- [ ] **Fin de partie — Défaite** : les bruitages sont coupés, les musiques actives
  (Victoire comprise) s’affaiblissent pendant 5 s, puis la musique de 5 min 46 s démarre seule
  sans fondu entrant et sans retour du fond ; **Tout arrêter** l’interrompt immédiatement.
- [ ] **Attaque de loup** : le hurlement démarre et le fondu sortant de l’ancienne piste
  commence ; *Deadly Combat* démarre 2 secondes plus tard sans fondu entrant et la carte
  affiche bien `lg.jpg`.
- [ ] **Annulations pendant un relais** : avant le relais, l’ancien cycle est préservé ; après
  le relais, arrêter le titre ou l’attaque en attente coupe aussi l’intro et toutes les voix
  immédiatement, sans démarrage tardif ni retour automatique.
- [ ] **Hurlement** : le gain de **+12 dB** est audible sur la carte, dans Nuit et Attaque,
  sans saturation.
- [ ] **Changement ou arrêt d’une ambiance** : le fondu sortant de 5 secondes est conservé
  et aucune ancienne voix ne redémarre.
- [ ] **Tout arrêter** : toutes les musiques et tous les bruitages sont coupés immédiatement,
  y compris pendant le délai de l’attaque, l’attente de Victoire/Défaite ou un cycle
  événement, sans fondu ni redémarrage ni retour automatique du fond.
- [ ] **Réglages et clics rapides** : volume et muet agissent sur les effets et les fonds ;
  aucune ancienne scène ni notification obsolète n’apparaît après des appuis successifs.
- [ ] **Mobile et PWA** : déblocage audio, latence, boucles et streaming sont vérifiés sur
  téléphone ; après installation, les sons courts fonctionnent hors ligne tandis que les
  quatre longs fonds restent non garantis hors ligne.

## Installer sur le téléphone

La PWA doit être servie en **HTTPS** pour être installée sur un téléphone (localhost
est une exception pour les tests locaux). Ouvre l’URL du serveur choisi sur le téléphone :

- **Android / Chrome :** menu ⋮ → « Installer l’application » ou « Ajouter à
  l’écran d’accueil » ;
- **iPhone / Safari :** Partager → « Sur l’écran d’accueil ».

La première visite depuis un serveur accessible est nécessaire pour que le service worker
mette en cache la page et les sons courts. Les quatre longues musiques sont chargées à la demande et
ne sont pas garanties hors ligne. La lecture en arrière-plan avec l’écran verrouillé
dépend des limitations de chaque navigateur.

## Structure

```text
index.html                  Interface principale
vite.config.ts              Configuration Vite et PWA
tsconfig.json               Configuration TypeScript strict
package.json                Scripts npm et dépendances
src/main.ts                 Point d’entrée Vite
src/app.ts                  Rendu, interactions, réglages et installation
src/audio.ts                Moteur audio typé (Web Audio API et streaming)
src/sounds.ts               Catalogue des sons, phases, rôles, événements et fins de partie
src/styles.css              Thème sombre et mise en page responsive
public/assets/audio/        Sons courts (WAV/MP3) et anciens assets
public/assets/audio/backgrounds/
                            Quatre longues musiques MP3 lues en streaming
public/assets/images/       Illustrations des cartes
public/assets/icons/        Icônes PWA et favicon
dist/                       Build de production généré
scripts/                    Génération des assets et validation du build
tests/audio.test.mjs        Tests Node du catalogue et du moteur audio
```

## Limites du prototype

- Les 26 WAV référencés sont synthétiques et ne constituent pas des voix officielles
  des rôles. Les 18 MP3 sont ajoutés manuellement ; vérifie leurs licences avant
  publication.
- Les musiques de Victoire et Défaite sont préchargées et décodées comme les autres
  fins de partie exclusives ; vérifie leur latence et leur empreinte mémoire sur téléphone, surtout
  pour Défaite.
- Les quatre musiques de fond sont en streaming 96 kbps, exclues du precache initial et
  non garanties hors ligne. Leur poids total est d’environ 220 Mio dans `public/` et à
  nouveau dans `dist/` après le build.
- La validation manuelle sur navigateur et téléphone réel reste à effectuer : utilise la
  checklist ci-dessus. Les tests Node avec doublures ne la remplacent pas et la lecture
  avec l’écran verrouillé dépend du navigateur.
- Le projet reste **local et non publié**. Toute publication de `dist/` ou exposition du
  serveur nécessite une autorisation et une cible explicites ; les licences des assets doivent
  être vérifiées avant diffusion.
