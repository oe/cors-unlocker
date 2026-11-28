"""Export transparent toolbar palettes from the installed product icons."""
import json
from pathlib import Path

from PIL import Image, ImageOps, ImageStat

EXTENSION = Path(__file__).resolve().parents[2] / "packages/browser-extension"
# Dark and light tones correspond to the two fills in the approved mark.
PALETTES = {
    "idle": ("#5b5b5b", "#818181"),
    "connecting": ("#99621c", "#d69332"),
    "connected": ("#27704e", "#47a078"),
    "error": ("#ac4149", "#dc686b"),
}


def main():
    manifest = json.loads((EXTENSION / "src/manifest.json").read_text())
    for path in manifest["icons"].values():
        source = EXTENSION / "public" / path
        with Image.open(source) as icon:
            gray = icon.convert("L")
            alpha = icon.getchannel("A")
            # Transparent edge pixels can have arbitrary RGB after rasterization.
            opaque = alpha.point(lambda a: 255 if a == 255 else 0)
            dark, light = ImageStat.Stat(gray, mask=opaque).extrema[0]
            for state, (shadow, highlight) in PALETTES.items():
                tinted = ImageOps.colorize(gray, shadow, highlight, blackpoint=dark, whitepoint=light)
                tinted.putalpha(alpha)
                target = source.parent / state / source.name
                target.parent.mkdir(exist_ok=True)
                tinted.save(target)


if __name__ == "__main__":
    main()
