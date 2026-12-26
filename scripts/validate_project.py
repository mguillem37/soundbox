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
    }
    check(required_ids <= inspector.ids, "Des identifiants HTML nécessaires manquent.")
    check(
        {"atmosphere", "role", "event"} <= inspector.grids,
        "Une grille de catalogue est manquante.",
    )
    for reference in inspector.references:
        check(local_path(reference).exists(), f"Référence du build introuvable : {reference}")


def validate_audio_and_catalog() -> None:
    catalog = (ROOT / "src" / "sounds.ts").read_text(encoding="utf-8")
    audio_references = re.findall(r"file: '([^']+)'", catalog)
    check(len(audio_references) == 12, "Le catalogue doit contenir 12 sons.")
    check(len(set(audio_references)) == len(audio_references), "Des fichiers audio sont dupliqués.")

    image_references = re.findall(r"image: '([^']+)'", catalog)
    role_count = len(re.findall(r"role: '([^']+)'", catalog))
    role_blocks = [
        block
        for block in re.findall(r"  \{[\s\S]*?\n  \}", catalog)
        if re.search(r"role: '", block)
    ]
    check(
        len(role_blocks) == role_count
        and all(re.search(r"image: '", block) for block in role_blocks),
        "Chaque rôle doit avoir une carte image.",
    )
    check(len(set(image_references)) == len(image_references), "Des cartes sont dupliquées.")

    for reference in audio_references:
        for base, label in ((PUBLIC, "source"), (DIST, "build")):
            path = local_path(reference, base)
            check(path.is_file(), f"Fichier audio {label} absent : {reference}")
            if not path.is_file():
                continue
            if path.suffix.lower() == ".mp3":
                data = path.read_bytes()
                check(
                    data.startswith(b"ID3")
                    or (
                        len(data) > 1
                        and data[0] == 0xFF
                        and (data[1] & 0xE0) == 0xE0
                    ),
                    f"MP3 invalide : {reference}",
                )
                check(len(data) > 1000, f"MP3 vide ou trop court : {reference}")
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
        for reference in audio_references + image_references:
            filename = Path(reference).name
            check(filename in service_worker, f"Asset absent du precache PWA : {filename}")

    bundles = list((DIST / "assets").glob("index-*.js"))
    check(bool(bundles), "Le bundle JavaScript principal est introuvable.")
    if bundles:
        bundle = "\n".join(path.read_text(encoding="utf-8") for path in bundles)
        check("sound-card-image" in bundle, "Le rendu des cartes est absent du bundle UI.")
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
            "/assets/audio/nuit.wav",
            "/assets/audio/werewolf-howl-sound.mp3",
            "/assets/images/lg.jpg",
            "/assets/images/nuilt_tranquille.jpg",
        )
        for reference in references:
            with urlopen(f"http://127.0.0.1:{port}{reference}", timeout=5) as response:
                check(response.status == 200, f"HTTP {response.status} pour {reference}")
                check(len(response.read(1)) > 0, f"Réponse HTTP vide pour {reference}")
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
        "Validation réussie : build Vite, 12 sons audio, images de sons, icônes, "
        "manifeste, PWA et HTTP local."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
