"""Validation du build Vite, sans dépendance Python tierce.

Usage : npm run build puis python scripts/validate_project.py
Le test HTTP utilise uniquement un serveur local éphémère.
"""

from __future__ import annotations

import json
import re
import struct
import sys
import wave
from functools import partial
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
DIST = ROOT / "dist"
ERRORS: list[str] = []


def check(condition: bool, message: str) -> None:
    if not condition:
        ERRORS.append(message)


def local_path(reference: str, base: Path = DIST) -> Path:
    clean_reference = reference.split("?", 1)[0].split("#", 1)[0]
    clean_reference = clean_reference.lstrip("/").removeprefix("./")
    return base / clean_reference


class PageInspector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.ids: set[str] = set()
        self.references: list[str] = []
        self.grids: set[str] = set()
        self.ending_sections = 0
        self.ending_grids = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        element_id = attributes.get("id")
        if element_id:
            check(element_id not in self.ids, f"ID HTML dupliqué : {element_id}")
            self.ids.add(element_id)
        for attribute in ("src", "href"):
            value = attributes.get(attribute)
            if value and not value.startswith(("http:", "https:", "#", "data:")):
                self.references.append(value)
        grid = attributes.get("data-grid")
        if grid:
            self.grids.add(grid)
        classes = set((attributes.get("class") or "").split())
        if (
            tag == "section"
            and "ending-section" in classes
            and attributes.get("aria-labelledby") == "ending-title"
        ):
            self.ending_sections += 1
        if grid == "ending" and "ending-grid" in classes:
            self.ending_grids += 1


def validate_html() -> None:
    inspector = PageInspector()
    inspector.feed((DIST / "index.html").read_text(encoding="utf-8"))
    required_ids = {
        "enable-audio",
        "stop-all",
        "volume",
        "volume-value",
        "mute-button",
        "status-title",
        "status-detail",
        "notice",
        "now-playing-title",
        "now-playing-detail",
        "install-button",
        "help-button",
        "help-dialog",
        "ending-title",
    }
    check(required_ids <= inspector.ids, "Des identifiants HTML nécessaires manquent.")
    check(
        {"atmosphere", "role", "event", "ending"} <= inspector.grids,
        "Une grille de catalogue est manquante.",
    )
    check(
        inspector.ending_sections == 1 and inspector.ending_grids == 1,
        "L’encart Fin de partie et sa grille dédiée doivent être présents une fois.",
    )
    for reference in inspector.references:
        check(local_path(reference).exists(), f"Référence du build introuvable : {reference}")


def validate_audio_and_catalog() -> None:
    catalog = (ROOT / "src" / "sounds.ts").read_text(encoding="utf-8")
    audio_references = re.findall(r"file: '([^']+)'", catalog)
    check(len(audio_references) == 45, "Le catalogue doit contenir 45 définitions audio.")
    check(len(set(audio_references)) == 44, "Le catalogue doit référencer 44 fichiers audio distincts.")
    shared_audio = "./assets/audio/cupidon.mp3"
    duplicated_audio = sorted(
        reference for reference in set(audio_references) if audio_references.count(reference) > 1
    )
    check(duplicated_audio == [shared_audio], "Seul cupidon.mp3 peut être partagé entre deux cartes.")
    check(audio_references.count(shared_audio) == 2, "cupidon.mp3 doit servir à Cupidon et à Tomber amoureux.")

    image_references = re.findall(r"image: '([^']+)'", catalog)
    check(len(image_references) == 40, "Le catalogue doit contenir 40 références d’images.")
    check(len(set(image_references)) == 36, "Seules les images lg.jpg, villageois.jpg et cupidon.jpg doivent être partagées.")
    check(image_references.count("./assets/images/lg.jpg") == 2, "lg.jpg doit servir au Loup-garou et à l’Attaque.")
    check(image_references.count("./assets/images/villageois.jpg") == 2, "villageois.jpg doit servir au Villageois et au Capitaine.")
    check(image_references.count("./assets/images/cupidon.jpg") == 3, "cupidon.jpg doit servir à Cupidon, Tomber amoureux et Mort du couple.")
    role_count = len(re.findall(r"role: '([^']+)'", catalog))
    check(role_count == 32, "Le catalogue doit contenir 32 rôles.")
    sound_blocks = re.findall(r"  \{[\s\S]*?\n  \}", catalog)
    role_blocks = [block for block in sound_blocks if re.search(r"role: '", block)]
    check(
        len(role_blocks) == role_count
        and all(re.search(r"image: '", block) for block in role_blocks),
        "Chaque rôle doit avoir une carte image.",
    )

    def reference_in_block(block: str, property_name: str) -> str:
        match = re.search(rf"{property_name}: '([^']+)'", block)
        return match.group(1) if match else ""

    captain_blocks = [block for block in sound_blocks if "id: 'capitaine'" in block]
    check(
        len(captain_blocks) == 1
        and reference_in_block(captain_blocks[0], "file") == "./assets/audio/fanfare-capitaine.mp3"
        and reference_in_block(captain_blocks[0], "image") == "./assets/images/villageois.jpg",
        "Le Capitaine doit utiliser la fanfare et l’image du Villageois.",
    )
    cupidon_blocks = [block for block in sound_blocks if "id: 'cupidon'" in block]
    check(
        len(cupidon_blocks) == 1
        and reference_in_block(cupidon_blocks[0], "file") == "./assets/audio/cupidon.mp3"
        and reference_in_block(cupidon_blocks[0], "image") == "./assets/images/cupidon.jpg"
        and "loop: false" in cupidon_blocks[0]
        and "durationLabel: '31,5 s'" in cupidon_blocks[0]
        and "exclusive:" not in cupidon_blocks[0]
        and "stream:" not in cupidon_blocks[0]
        and "playback:" not in cupidon_blocks[0],
        "Cupidon doit utiliser son MP3 personnalisé et son illustration en lecture unique.",
    )
    falling_in_love_blocks = [block for block in sound_blocks if "id: 'tomber-amoureux'" in block]
    check(
        len(falling_in_love_blocks) == 1
        and reference_in_block(falling_in_love_blocks[0], "name") == "Tomber amoureux"
        and reference_in_block(falling_in_love_blocks[0], "file") == shared_audio
        and reference_in_block(falling_in_love_blocks[0], "image") == "./assets/images/cupidon.jpg"
        and reference_in_block(falling_in_love_blocks[0], "category") == "event"
        and reference_in_block(falling_in_love_blocks[0], "event") == "tomber-amoureux"
        and "loop: false" in falling_in_love_blocks[0]
        and "durationLabel: '31,5 s'" in falling_in_love_blocks[0]
        and "duckBackground: true" in falling_in_love_blocks[0]
        and "exclusive:" not in falling_in_love_blocks[0]
        and "stream:" not in falling_in_love_blocks[0]
        and "playback:" not in falling_in_love_blocks[0],
        "Tomber amoureux doit partager les assets de Cupidon et suivre le cycle des événements.",
    )
    couple_death_blocks = [block for block in sound_blocks if "id: 'mort-du-couple'" in block]
    check(
        len(couple_death_blocks) == 1
        and reference_in_block(couple_death_blocks[0], "name") == "Mort du couple"
        and reference_in_block(couple_death_blocks[0], "file") == "./assets/audio/desespoir-amoureux.mp3"
        and reference_in_block(couple_death_blocks[0], "image") == "./assets/images/cupidon.jpg"
        and reference_in_block(couple_death_blocks[0], "event") == "mort-du-couple"
        and "loop: false" in couple_death_blocks[0]
        and "durationLabel: '20,2 s'" in couple_death_blocks[0]
        and "exclusive:" not in couple_death_blocks[0]
        and "stream:" not in couple_death_blocks[0]
        and "playback:" not in couple_death_blocks[0],
        "Mort du couple doit utiliser son MP3 et l’image partagée de Cupidon en lecture unique.",
    )
    crow_blocks = [block for block in sound_blocks if "id: 'corbeau'" in block]
    check(
        len(crow_blocks) == 1
        and reference_in_block(crow_blocks[0], "file") == "./assets/audio/corbeau.mp3"
        and reference_in_block(crow_blocks[0], "image") == "./assets/images/corbeau.jpg"
        and "gainDb: 8" in crow_blocks[0],
        "Le Corbeau doit utiliser son MP3 et son illustration avec un gain de +8 dB.",
    )
    judge_blocks = [block for block in sound_blocks if "id: 'juge'" in block]
    check(
        len(judge_blocks) == 1
        and reference_in_block(judge_blocks[0], "file") == "./assets/audio/juge.mp3"
        and reference_in_block(judge_blocks[0], "image") == "./assets/images/juge.jpg"
        and "loop: false" in judge_blocks[0]
        and "durationLabel: '2,1 s'" in judge_blocks[0],
        "Le Juge Bègue doit utiliser le coup de marteau MP3 et conserver son illustration.",
    )
    bear_blocks = [block for block in sound_blocks if "id: 'montreur'" in block]
    check(
        len(bear_blocks) == 1
        and reference_in_block(bear_blocks[0], "file") == "./assets/audio/montreur.mp3"
        and reference_in_block(bear_blocks[0], "image") == "./assets/images/montreur.jpg"
        and "gainDb: 8" in bear_blocks[0],
        "Le Montreur d’Ours doit conserver son MP3 et son image avec un gain de +8 dB.",
    )
    elimination_expectations = {
        "elimination-loup": (
            "./assets/audio/crane-de-loup-garou-en-flammes.mp3",
            "./assets/images/crane-de-loup-garou-en-flammes.jpg",
            "12,9 s",
        ),
        "elimination-villageois": (
            "./assets/audio/crane-de-humain-en-flammes.mp3",
            "./assets/images/crane-de-humain-en-flammes.jpg",
            "9,8 s",
        ),
    }
    for sound_id, (audio, image, duration) in elimination_expectations.items():
        blocks = [block for block in sound_blocks if f"id: '{sound_id}'" in block]
        check(
            len(blocks) == 1
            and reference_in_block(blocks[0], "file") == audio
            and reference_in_block(blocks[0], "image") == image
            and Path(audio).stem == Path(image).stem
            and "loop: false" in blocks[0]
            and f"durationLabel: '{duration}'" in blocks[0]
            and "exclusive:" not in blocks[0]
            and "stream:" not in blocks[0]
            and "playback:" not in blocks[0],
            f"Le bouton {sound_id} doit être un effet court avec des assets portant la même base.",
        )
    check(
        not any("id: 'elimination'" in block for block in sound_blocks),
        "L’ancienne carte Élimination unique ne doit plus être référencée.",
    )
    victory_blocks = [block for block in sound_blocks if "id: 'victoire'" in block]
    check(
        len(victory_blocks) == 1
        and reference_in_block(victory_blocks[0], "file") == "./assets/audio/victoire.mp3"
        and "category: 'ending'" in victory_blocks[0]
        and "ending: 'victoire'" in victory_blocks[0]
        and "duckBackground:" not in victory_blocks[0]
        and "loop: false" in victory_blocks[0]
        and "exclusive: true" in victory_blocks[0],
        "Le bouton Victoire doit utiliser son MP3 sans boucle et en lecture exclusive.",
    )
    hunter_blocks = [block for block in sound_blocks if "id: 'chasseur'" in block]
    check(
        len(hunter_blocks) == 1
        and reference_in_block(hunter_blocks[0], "file") == "./assets/audio/chasseur.mp3"
        and reference_in_block(hunter_blocks[0], "image") == "./assets/images/chasseur.jpg",
        "Le Chasseur doit utiliser le nouveau MP3 et conserver son illustration.",
    )
    defeat_blocks = [block for block in sound_blocks if "id: 'defaite'" in block]
    check(
        len(defeat_blocks) == 1
        and reference_in_block(defeat_blocks[0], "file") == "./assets/audio/defaite.mp3"
        and "category: 'ending'" in defeat_blocks[0]
        and "ending: 'defaite'" in defeat_blocks[0]
        and "duckBackground:" not in defeat_blocks[0]
        and "loop: false" in defeat_blocks[0]
        and "exclusive: true" in defeat_blocks[0],
        "Le bouton Défaite doit utiliser son MP3 sans boucle et en lecture exclusive.",
    )
    exclusive_blocks = [block for block in sound_blocks if "exclusive: true" in block]
    check(
        len(exclusive_blocks) == 2
        and any("id: 'victoire'" in block for block in exclusive_blocks)
        and any("id: 'defaite'" in block for block in exclusive_blocks),
        "Seuls Victoire et Défaite doivent être des lectures exclusives.",
    )

    streamed_blocks = [block for block in sound_blocks if "stream: true" in block]
    streamed_references = [reference_in_block(block, "file") for block in streamed_blocks]
    check(len(streamed_references) == 4, "Quatre musiques de fond doivent être en streaming.")
    check(
        all(reference.startswith("./assets/audio/backgrounds/") for reference in streamed_references),
        "Les musiques streaming doivent être dans assets/audio/backgrounds/.",
    )
    check(
        all(
            "playback: 'background'" in block
            and "fadeDuration: 5" in block
            and "loop: true" in block
            for block in streamed_blocks
        ),
        "Chaque musique de fond doit boucler avec un fondu de 5 secondes.",
    )
    attack_blocks = [block for block in sound_blocks if "id: 'attaque-loup'" in block]
    check(
        len(attack_blocks) == 1
        and "startDelay: 2" in attack_blocks[0]
        and "fadeInDuration: 0" in attack_blocks[0]
        and "fadeDuration: 5" in attack_blocks[0]
        and "introId: 'loup-garou'" in attack_blocks[0],
        "L’attaque doit démarrer après 2 s sans fondu entrant et garder un fondu sortant de 5 s.",
    )
    hidden_blocks = [block for block in sound_blocks if "hidden: true" in block]
    check(len(hidden_blocks) == 1, "Un seul effet technique masqué est attendu.")
    check(len(audio_references) - len(hidden_blocks) == 44, "Le catalogue doit afficher 44 sons.")
    check(len(re.findall(r"category: 'atmosphere'", catalog)) == 4, "Quatre ambiances sont attendues.")
    check(len(re.findall(r"category: 'event'", catalog)) == 7, "Six événements et un effet masqué sont attendus.")
    check(len(re.findall(r"category: 'ending'", catalog)) == 2, "Deux fins de partie sont attendues.")
    ducked_blocks = [block for block in sound_blocks if "duckBackground: true" in block]
    check(
        len(ducked_blocks) == 6
        and all(
            "category: 'event'" in block and "hidden: true" not in block
            for block in ducked_blocks
        ),
        "Seuls les six événements ordinaires doivent activer le ducking.",
    )
    check(
        all(
            "duckBackground: true" in block
            for block in sound_blocks
            if "category: 'event'" in block and "hidden: true" not in block
        ),
        "Tous les événements visibles doivent mettre le fond en silence puis le restaurer.",
    )

    for reference in audio_references:
        for base, label in ((PUBLIC, "source"), (DIST, "build")):
            path = local_path(reference, base)
            check(path.is_file(), f"Fichier audio {label} absent : {reference}")
            if not path.is_file():
                continue
            if path.suffix.lower() == ".mp3":
                with path.open("rb") as audio_file:
                    data = audio_file.read(1024)
                check(
                    data.startswith(b"ID3")
                    or (
                        len(data) > 1
                        and data[0] == 0xFF
                        and (data[1] & 0xE0) == 0xE0
                    ),
                    f"MP3 invalide : {reference}",
                )
                check(path.stat().st_size > 1000, f"MP3 vide ou trop court : {reference}")
                continue
            if path.suffix.lower() != ".wav":
                check(False, f"Format audio non pris en charge : {reference}")
                continue
            try:
                with wave.open(str(path), "rb") as audio:
                    check(audio.getnchannels() == 1, f"WAV non mono : {reference}")
                    check(audio.getsampwidth() == 2, f"WAV non 16 bits : {reference}")
                    check(audio.getframerate() > 0, f"Fréquence WAV invalide : {reference}")
                    check(audio.getnframes() > 0, f"WAV vide : {reference}")
            except (wave.Error, EOFError) as error:
                ERRORS.append(f"WAV invalide {reference} : {error}")

    for reference in image_references:
        for base, label in ((PUBLIC, "source"), (DIST, "build")):
            path = local_path(reference, base)
            check(path.is_file(), f"Carte {label} absente : {reference}")
            if path.is_file():
                check(
                    path.read_bytes().startswith(b"\xff\xd8\xff"),
                    f"Carte non JPEG : {reference}",
                )

    service_worker_path = DIST / "sw.js"
    check(service_worker_path.is_file(), "Le service worker sw.js est absent du build.")
    if service_worker_path.is_file():
        service_worker = service_worker_path.read_text(encoding="utf-8")
        entries = re.findall(r'\{url:"([^"]+)",revision:(null|"[^"]+")\}', service_worker)
        entry_urls = [url for url, _ in entries]
        entry_revisions = dict(entries)
        check(bool(entries), "Le manifeste de precache Workbox est illisible.")
        check(len(entry_urls) == len(set(entry_urls)), "Des URLs sont dupliquées dans le precache Workbox.")
        for reference in audio_references + image_references:
            url = reference.removeprefix("./")
            if reference in streamed_references:
                check(url not in entry_urls, f"Musique streaming indûment précachée : {url}")
                continue
            check(url in entry_urls, f"Asset absent du precache PWA : {url}")
            if url in entry_revisions:
                check(entry_revisions[url] != "null", f"Asset public sans révision : {url}")

    bundles = list((DIST / "assets").glob("index-*.js"))
    check(bool(bundles), "Le bundle JavaScript principal est introuvable.")
    if bundles:
        bundle = "\n".join(path.read_text(encoding="utf-8") for path in bundles)
        check("sound-card-image" in bundle, "Le rendu des cartes est absent du bundle UI.")
        for reference in audio_references:
            check(
                Path(reference).name in bundle,
                f"Audio absent du bundle UI : {reference}",
            )
        for reference in image_references:
            check(
                Path(reference).name in bundle,
                f"Carte absente du bundle UI : {reference}",
            )


def validate_manifest_and_icons() -> None:
    manifest_path = DIST / "manifest.webmanifest"
    check(manifest_path.is_file(), "Le manifeste est absent du build.")
    if not manifest_path.is_file():
        return
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    check(manifest.get("display") == "standalone", "Le manifeste n’est pas en mode standalone.")
    check(manifest.get("start_url") == "./", "start_url du manifeste invalide.")
    icons = manifest.get("icons", [])
    check(len(icons) >= 2, "Le manifeste doit contenir deux icônes.")
    for icon in icons:
        path = local_path(icon["src"])
        check(path.is_file(), f"Icône PWA absente : {icon['src']}")
        if not path.is_file():
            continue
        data = path.read_bytes()
        check(data.startswith(b"\x89PNG\r\n\x1a\n"), f"Icône non PNG : {icon['src']}")
        if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) >= 24:
            width, height = struct.unpack(">II", data[16:24])
            expected = tuple(int(part) for part in icon["sizes"].split("x"))
            check((width, height) == expected, f"Dimensions incorrectes : {icon['src']}")


def validate_http() -> None:
    handler = partial(SimpleHTTPRequestHandler, directory=str(DIST))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        port = server.server_address[1]
        references = (
            "/",
            "/manifest.webmanifest",
            "/sw.js",
            "/assets/audio/cry-chicken.mp3",
            "/assets/audio/crane-de-loup-garou-en-flammes.mp3",
            "/assets/audio/crane-de-humain-en-flammes.mp3",
            "/assets/audio/fanfare-capitaine.mp3",
            "/assets/audio/cupidon.mp3",
            "/assets/audio/desespoir-amoureux.mp3",
            "/assets/audio/corbeau.mp3",
            "/assets/audio/juge.mp3",
            "/assets/audio/montreur.mp3",
            "/assets/audio/victoire.mp3",
            "/assets/audio/chasseur.mp3",
            "/assets/audio/defaite.mp3",
            "/assets/audio/werewolf-howl-sound.mp3",
            "/assets/audio/enfant.mp3",
            "/assets/images/crane-de-loup-garou-en-flammes.jpg",
            "/assets/images/crane-de-humain-en-flammes.jpg",
            "/assets/images/lg.jpg",
            "/assets/images/nuilt_tranquille.jpg",
        )
        for reference in references:
            with urlopen(f"http://127.0.0.1:{port}{reference}", timeout=5) as response:
                check(response.status == 200, f"HTTP {response.status} pour {reference}")
                payload = response.read()
                check(len(payload) > 0, f"Réponse HTTP vide pour {reference}")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def main() -> int:
    if not DIST.is_dir():
        print("Le dossier dist/ est absent. Exécute d’abord : npm run build", file=sys.stderr)
        return 1

    validate_html()
    validate_audio_and_catalog()
    validate_manifest_and_icons()
    validate_http()

    if ERRORS:
        print("Échec de la validation :", file=sys.stderr)
        for error in ERRORS:
            print(f"- {error}", file=sys.stderr)
        return 1

    print(
        "Validation réussie : build Vite, 44 sons affichés (+1 effet technique), "
        "4 musiques streaming exclues du precache, images, icônes, manifeste, "
        "precache Workbox sans doublon et HTTP local."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
