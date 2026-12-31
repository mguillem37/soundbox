"""Génère les sons et icônes de démonstration sans dépendance externe.

Les WAV sont des créations synthétiques destinées au prototype. Remplace-les par
tes propres enregistrements en conservant les noms du catalogue si nécessaire.
"""

from __future__ import annotations

import math
import random
import struct
import wave
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIO_DIR = ROOT / "public" / "assets" / "audio"
ICON_DIR = ROOT / "public" / "assets" / "icons"
RATE = 22_050

ROLE_SOUNDS: dict[str, tuple[float, list[float], str]] = {
    "ancien": (1.5, [82.41, 123.47, 164.81], "pad"),
    "ange": (1.5, [523.25, 659.25, 783.99, 1046.5], "chime"),
    "bouc": (1.5, [130.81, 196.0], "pulse"),
    "chasseur": (1.5, [392.0, 523.25], "sweep"),
    "chevalier": (1.5, [196.0, 293.66, 392.0], "arpeggio"),
    "chienloup": (1.5, [92.5, 138.59], "growl"),
    "comedien": (1.5, [440.0, 554.37, 659.25], "arpeggio"),
    "corbeau": (1.5, [170.0, 255.0], "growl"),
    "enfant": (1.5, [330.0, 440.0, 550.0], "chime"),
    "flute": (1.5, [587.33, 739.99, 880.0], "arpeggio"),
    "freres": (1.5, [220.0, 277.18, 329.63], "pad"),
    "gitane": (1.5, [311.13, 466.16, 622.25], "chime"),
    "gml": (1.5, [65.41, 98.0, 130.81], "growl"),
    "idiot": (1.5, [240.0, 320.0, 480.0], "pulse"),
    "infect": (1.5, [75.0, 112.5, 150.0], "growl"),
    "juge": (1.5, [180.0, 270.0, 360.0], "pulse"),
    "loupblanc": (1.5, [87.31, 130.81, 174.61], "growl"),
    "montreur": (1.5, [103.83, 155.56, 207.65], "pad"),
    "petitefille": (1.5, [659.25, 830.61, 987.77], "chime"),
    "renard": (1.5, [349.23, 466.16, 698.46], "sweep"),
    "salvateur": (1.5, [261.63, 392.0, 523.25], "pad"),
    "sectaire": (1.5, [146.83, 220.0, 293.66], "pulse"),
    "servante": (1.5, [293.66, 440.0, 587.33], "chime"),
    "soeurs": (1.5, [246.94, 369.99, 493.88], "pad"),
    "villageois": (1.5, [196.0, 246.94, 293.66], "pad"),
    "villvill": (1.5, [196.0, 246.94, 293.66, 392.0], "chime"),
    "voleur": (1.5, [277.18, 415.3, 554.37], "sweep"),
}


def write_wav(name: str, duration: float, frequencies: list[float], kind: str) -> None:
    """Créé un court WAV mono 16 bits avec une enveloppe anti-clic."""
    rng = random.Random(name)
    frame_count = int(RATE * duration)
    frames = bytearray()

    for index in range(frame_count):
        t = index / RATE
        progress = t / duration

        if kind == "sweep":
            start, end = frequencies[0], frequencies[-1]
            frequency = start * (end / start) ** progress
            signal = math.sin(2 * math.pi * frequency * t)
            signal += 0.25 * math.sin(2 * math.pi * frequency * 2 * t)
        elif kind == "arpeggio":
            note_length = duration / len(frequencies)
            note_index = min(int(t / note_length), len(frequencies) - 1)
            note_t = t - note_index * note_length
            frequency = frequencies[note_index]
            signal = math.sin(2 * math.pi * frequency * note_t)
            signal += 0.35 * math.sin(2 * math.pi * frequency * 2 * note_t)
            signal *= math.exp(-2.2 * note_t)
        elif kind == "chime":
            signal = sum(
                math.sin(2 * math.pi * frequency * t) * math.exp(-1.5 * t)
                for frequency in frequencies
            ) / len(frequencies)
            signal += 0.18 * math.sin(2 * math.pi * frequencies[0] * 2 * t)
        elif kind == "growl":
            frequency = frequencies[0] * (1 + 0.08 * math.sin(2 * math.pi * 3 * t))
            signal = math.sin(2 * math.pi * frequency * t)
            signal += 0.35 * math.sin(2 * math.pi * frequency * 1.5 * t)
            signal += rng.uniform(-0.22, 0.22)
        elif kind == "pulse":
            pulse = 0.55 + 0.45 * math.sin(2 * math.pi * 2 * t) ** 2
            signal = sum(math.sin(2 * math.pi * f * t) for f in frequencies)
            signal *= pulse / len(frequencies)
            signal += rng.uniform(-0.035, 0.035)
        else:  # pad
            lfo = 0.78 + 0.22 * math.sin(2 * math.pi * 0.22 * t)
            signal = sum(
                math.sin(2 * math.pi * f * t + 0.2 * math.sin(2 * math.pi * 0.1 * t))
                for f in frequencies
            ) / len(frequencies)
            signal *= lfo

        attack = min(1.0, t / 0.035)
        release = min(1.0, (duration - t) / 0.12)
        envelope = max(0.0, min(attack, release))
        sample = int(max(-1.0, min(1.0, signal * envelope * 0.72)) * 32_767)
        frames.extend(struct.pack("<h", sample))

    path = AUDIO_DIR / f"{name}.wav"
    with wave.open(str(path), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(RATE)
        output.writeframes(frames)


def png_chunk(kind: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + kind
        + data
        + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    )


def inside_polygon(x: float, y: float, points: list[tuple[float, float]]) -> bool:
    inside = False
    previous = points[-1]
    for current in points:
        x1, y1 = previous
        x2, y2 = current
        if (y1 > y) != (y2 > y):
            intersection = (x2 - x1) * (y - y1) / (y2 - y1) + x1
            if x < intersection:
                inside = not inside
        previous = current
    return inside


def write_icon(path: Path, size: int) -> None:
    """Dessine une icône PNG simple : haut-parleur et ondes dorées."""
    rows = []
    speaker = [(0.34, 0.41), (0.51, 0.27), (0.51, 0.73), (0.34, 0.59)]

    for y in range(size):
        row = bytearray([0])  # filtre PNG : aucun
        ny = (y + 0.5) / size
        for x in range(size):
            nx = (x + 0.5) / size
            glow = max(0.0, 1.0 - math.hypot(nx - 0.5, ny - 0.45))
            color = [int(12 + glow * 12), int(20 + glow * 16), int(35 + glow * 22)]

            is_speaker = (0.24 < nx < 0.35 and 0.41 < ny < 0.59) or inside_polygon(
                nx, ny, speaker
            )
            distance = math.hypot(nx - 0.51, ny - 0.5)
            angle = math.atan2(ny - 0.5, nx - 0.51)
            is_wave = (
                -0.85 < angle < 0.85
                and any(abs(distance - radius) < 0.014 for radius in (0.13, 0.21, 0.29))
            )
            if is_speaker or is_wave:
                color = [244, 190, 92]

            row.extend(color)
        rows.append(bytes(row))

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", header)
        + png_chunk(b"IDAT", zlib.compress(b"".join(rows), 9))
        + png_chunk(b"IEND", b"")
    )
    path.write_bytes(png)


def main() -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    ICON_DIR.mkdir(parents=True, exist_ok=True)

    sounds = {
        "nuit": (4.0, [110.0, 164.81, 220.0], "pad"),
        "jour": (4.0, [261.63, 329.63, 392.0], "pad"),
        "vote": (3.0, [180.0, 240.0], "pulse"),
        "loup-garou": (1.5, [75.0], "growl"),
        "voyante": (1.8, [659.25, 880.0, 1318.51], "chime"),
        "sorciere": (1.6, [220.0, 277.18, 329.63], "pad"),
        "cupidon": (1.4, [523.25, 659.25, 783.99], "arpeggio"),
        "elimination": (1.2, [300.0, 90.0], "sweep"),
        "revelation": (1.4, [440.0, 880.0], "sweep"),
        "victoire": (2.0, [261.63, 329.63, 392.0, 523.25], "arpeggio"),
        "defaite": (2.0, [220.0, 174.61, 130.81], "arpeggio"),
        "changement-phase": (1.0, [440.0, 659.25], "chime"),
    }
    sounds.update(ROLE_SOUNDS)
    for name, (duration, frequencies, kind) in sounds.items():
        write_wav(name, duration, frequencies, kind)

    write_icon(ICON_DIR / "icon-192.png", 192)
    write_icon(ICON_DIR / "icon-512.png", 512)
    write_icon(ICON_DIR / "apple-touch-icon.png", 180)
    print(f"{len(sounds)} sons WAV et 3 icônes PNG générés dans {ROOT}")


if __name__ == "__main__":
    main()
