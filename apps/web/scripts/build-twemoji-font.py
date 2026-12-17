"""Construit src/assets/fonts/twemoji-kzzt.woff2 à partir du paquet npm twemoji-colr-font.

Pourquoi : dans la police d'origine, les caractères invisibles des emojis (sélecteur de variante FE0F,
liant ZWJ 200D, étiquettes des drapeaux de régions) ont la largeur d'un emoji entier. Chrome les fusionne
avec l'emoji, mais WebKit (Safari, app de bureau sur Mac) leur réserve un espace : ❤️ ou ⚠️ paraissaient
décalés. Ici, leur largeur passe à zéro. La police modifiée reste sous licence SIL OFL 1.1 (LICENSE à côté)
et prend un autre nom (« Twemoji KZZT »).

Usage (depuis apps/web, Python 3 avec fonttools et brotli) :
    python3 -m venv /tmp/ft && /tmp/ft/bin/pip install fonttools brotli
    /tmp/ft/bin/python scripts/build-twemoji-font.py
"""
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "node_modules" / "twemoji-colr-font" / "twemoji.woff2"
TARGET = ROOT / "src" / "assets" / "fonts" / "twemoji-kzzt.woff2"
FAMILY = "Twemoji KZZT"

# Characters that must never take up space on screen
ZERO_WIDTH = [0x200D, 0xFE0E, 0xFE0F, *range(0xE0020, 0xE0080)]


def main() -> None:
    font = TTFont(SOURCE)
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    changed = 0
    for codepoint in ZERO_WIDTH:
        glyph = cmap.get(codepoint)
        if glyph and hmtx[glyph][0] != 0:
            hmtx[glyph] = (0, hmtx[glyph][1])
            changed += 1

    for record in font["name"].names:
        if record.nameID in (1, 4, 16):
            record.string = FAMILY
        elif record.nameID == 6:
            record.string = FAMILY.replace(" ", "")

    font.flavor = "woff2"
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    font.save(TARGET)
    print(f"{changed} glyphes ramenés à une largeur nulle -> {TARGET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
