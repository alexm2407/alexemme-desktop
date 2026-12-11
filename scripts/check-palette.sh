#!/bin/zsh
set -euo pipefail

project_root="${0:A:h:h}"
work_dir=$(/usr/bin/mktemp -d "${TMPDIR:-/tmp}/alexemme-palette.XXXXXXXX")
trap '/bin/rm -rf -- "$work_dir"' EXIT
historical_theme="$work_dir/theme"
mkdir "$historical_theme"

download() {
  local url="$1" destination="$2" digest="$3"
  /usr/bin/curl --fail --silent --show-error --location --max-time 30 "$url" --output "$destination"
  print -r -- "$digest  $destination" | /usr/bin/shasum -a 256 -c -
}

upstream='https://raw.githubusercontent.com/BLEZZ0102/Deskland/024cef23eaacf4bcc8a887f55683166a27b32832/prototype'
historical='https://raw.githubusercontent.com/alexm2407/alexemme-desktop/17082b74f3d45549a99af8119f487acc8c5bc04b/theme'
download "$upstream/flat.html" "$work_dir/flat.html" 99dd496c037a41b9d5d525352afb47524f450cb7fc71a0b355728805290c9a9e
download "$historical/beach-shader.js" "$historical_theme/beach-shader.js" b942e3de6f7cc6d42f23fdd453c5c9220996c42faef3a36689329a2011afeac0
download "$historical/daylight.js" "$historical_theme/daylight.js" 5d5a9238d2d022c7716bf37815bd2db28eb6efe1da8b9287d15bd0ebdd921304

python3 "$project_root/Tests/palette-fixture.py" "$work_dir/flat.html" "$work_dir/comparison.html" --theme "$historical_theme"
/usr/bin/swiftc -module-cache-path "$work_dir/modules" -parse-as-library "$project_root/Tests/PaletteSmoke.swift" -o "$work_dir/palette"
"$work_dir/palette" "$work_dir/comparison.html" "$project_root/Tests/native-palette.js"
