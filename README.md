# Soundbox — Loups-Garous de Thiercelieux

Prototype de soundbox responsive et installable (PWA) pour jouer des ambiances,
signatures de rôles et signaux d’événements pendant une partie.

Technologies : **Vite, TypeScript strict, HTML/CSS et Web Audio API**. La PWA et le
service worker sont générés pendant le build avec `vite-plugin-pwa`.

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

Node.js et npm sont nécessaires.

```bash
npm install
npm run dev
```

Ouvre l’URL indiquée par Vite, généralement <http://localhost:5173>.

Autres commandes :

```bash
npm run typecheck   # Vérification TypeScript strict
npm run build       # Typecheck + build de production dans dist/
npm run preview     # Prévisualise le build de production
npm test            # Typecheck + build
```

## Utiliser la soundbox

1. Touche **Activer le son** : cette interaction débloque l’audio sur mobile.
2. Attends le préchargement des 12 sons de démonstration.
3. Choisis une ambiance en boucle, un rôle ou un événement.
4. Touche à nouveau un bouton actif pour l’arrêter, ou utilise **Tout arrêter**.
5. Règle le volume général ou active le muet. Les réglages sont conservés localement.

## Personnaliser les sons

Les WAV de démonstration présents dans `public/assets/audio/` sont des créations
synthétiques, sans licence externe. Le hurlement du Loup-garou est un MP3 SoundDino.
Pour utiliser tes propres sons :

- remplace les fichiers en conservant leurs noms, ou
- modifie le catalogue typé `src/sounds.ts` et les chemins correspondants.

Les fichiers de `public/` sont copiés dans `dist/`. Le plugin PWA ajoute automatiquement
les JS, CSS, images (notamment les cartes JPG des rôles) et formats audio WAV/MP3
au precache Workbox ;
il n’y a pas de liste `APP_SHELL` à maintenir manuellement.

Les images des sons sont référencées par la propriété `image` dans `src/sounds.ts`.
La carte du Loup-garou utilise `assets/images/lg.jpg`, correspondance approximative
validée avec le fichier fourni. L’ambiance **Nuit paisible** utilise
`assets/images/nuilt_tranquille.jpg`.

Pour régénérer les sons et icônes de démonstration :

```bash
python scripts/generate_assets.py
```

## Valider le build

```bash
npm run build
python scripts/validate_project.py
```

Le validateur Python utilise uniquement la bibliothèque standard. Il contrôle le
dossier `dist/` : HTML compilé, 12 sons audio (WAV et MP3), images de sons dans le
bundle et le precache,
icônes PNG, manifeste généré et chargement HTTP local.

## Installer sur le téléphone

La PWA doit être servie en **HTTPS** pour être installée sur un téléphone (localhost
est une exception pour les tests locaux). Après mise en ligne :

- **Android / Chrome :** menu ⋮ → « Installer l’application » ou « Ajouter à
  l’écran d’accueil » ;
- **iPhone / Safari :** Partager → « Sur l’écran d’accueil ».

La première visite en ligne est nécessaire pour que le service worker mette en cache
la page et les sons. La lecture en arrière-plan avec l’écran verrouillé dépend des
limitations de chaque navigateur.

## Structure

```text
index.html                  Interface principale
vite.config.ts              Configuration Vite et PWA
tsconfig.json               Configuration TypeScript strict
package.json                Scripts npm et dépendances
src/main.ts                 Point d’entrée Vite
src/app.ts                  Rendu, interactions, réglages et installation
src/audio.ts                Moteur Web Audio API typé
src/sounds.ts               Catalogue des sons, phases, rôles et événements
src/styles.css              Thème sombre et mise en page responsive
public/assets/              Sons audio (WAV/MP3), cartes et icônes copiés dans le build
dist/                       Build de production généré
scripts/                    Génération des assets et validation du build
```

## Limites du prototype

- Les sons de démonstration sont synthétiques, sauf le hurlement du Loup-garou,
  qui est un MP3 SoundDino.
- Le test sur un téléphone réel reste nécessaire pour la latence, Safari/iOS et le
  comportement lorsque l’écran est verrouillé.
- La publication sur un hébergeur statique reste à effectuer depuis `dist/` vers
  l’URL de ton choix.
