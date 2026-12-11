#!/usr/bin/env python3
"""Allinea i valori del renderer al manifest usato da AlexEmme Desktop."""
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true", help="Verifica che il file generato sia aggiornato")
options = parser.parse_args()
theme = Path(__file__).resolve().parent.parent / "theme"
manifest = json.loads((theme / "deskland.json").read_text(encoding="utf-8"))
bounds = {}
for group in manifest["groups"]:
    for param in group["params"]:
        key, initial = param["key"], param["default"]
        if key in bounds:
            raise ValueError(f"Impostazione duplicata: {key}")
        if "options" in param:
            maximum = len(param["options"]) - 1
            if not isinstance(initial, int) or not 0 <= initial <= maximum:
                raise ValueError(f"Opzione iniziale non valida: {key}")
            bounds[key] = [initial, 0, maximum, 1]
        else:
            minimum, maximum = param["min"], param["max"]
            if not minimum < maximum or not minimum <= initial <= maximum or param["step"] <= 0:
                raise ValueError(f"Intervallo del controllo non valido: {key}")
            bounds[key] = [initial, minimum, maximum]

header = "'use strict';\n\n// Creato da scripts/update-theme.py a partire da deskland.json.\n"
entries = [f"  {json.dumps(key)}: {json.dumps(value)}" for key, value in bounds.items()]
output = theme / "manifest-bounds.js"
expected = header + "const manifestBounds = {\n" + ",\n".join(entries) + "\n};\n"
if options.check:
    if not output.is_file() or output.read_text(encoding="utf-8") != expected:
        parser.exit(1, "Rigenera theme/manifest-bounds.js con scripts/update-theme.py.\n")
else:
    output.write_text(expected, encoding="utf-8")
