#!/usr/bin/env python3
"""Genera una pagina locale per confrontare gli shader di Spiaggia in WebKit."""

import argparse
import json
from pathlib import Path
import re


def extract_shaders(source: str) -> dict[str, str]:
    shaders = {}
    for key in ("VS", "FS"):
        match = re.search(r"const " + key + r" = `(#version 300 es.*?)`;", source, re.S)
        if match is None:
            raise ValueError(f"Sorgente GLSL senza la definizione {key}")
        shaders[key] = match[1]
    return shaders


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("originale", type=Path, help="Percorso del flat.html di Deskland")
    arguments.add_argument("output", type=Path, help="File HTML temporaneo da generare")
    arguments.add_argument(
        "--theme", type=Path, default=Path(__file__).resolve().parents[1] / "theme",
        help="Cartella con beach-shader.js e daylight.js",
    )
    paths = arguments.parse_args()

    theme = paths.theme
    lighting = (theme / "daylight.js").read_text(encoding="utf-8")
    shaders = {
        "original": extract_shaders(paths.originale.read_text(encoding="utf-8")),
        "revised": extract_shaders((theme / "beach-shader.js").read_text(encoding="utf-8")),
    }
    encoded = json.dumps(shaders).replace("<", "\\u003c")
    paths.output.write_text(
        '<!doctype html>\n<html lang="it"><meta charset="utf-8">\n'
        '<title>Confronto shader Spiaggia</title>\n'
        f'<script>\n{lighting}\nwindow.shaderSets = {encoded};\n</script>\n',
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
