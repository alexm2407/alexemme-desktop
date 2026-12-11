#!/bin/zsh
set -euo pipefail

project_root="${0:A:h:h}"
cd "$project_root"
if (( $# > 2 )) || [[ $# -ge 1 && "$1" != --webkit ]]; then
  print -u2 'Uso: scripts/check.sh [--webkit [cartella-del-tema]]'
  exit 2
fi
work_dir=$(/usr/bin/mktemp -d "${TMPDIR:-/tmp}/alexemme-check.XXXXXXXX")
trap '/bin/rm -rf -- "$work_dir"' EXIT

python3 scripts/update-theme.py --check
for check in Tests/*.cjs; do
  node "$check"
done

sources=AlexEmmeDesktop
compiler=(/usr/bin/swiftc -module-cache-path "$work_dir/modules" -parse-as-library)
"${compiler[@]}" "$sources/DesktopInput.swift" Tests/DesktopInputGeometryTests.swift -o "$work_dir/desktop"
"$work_dir/desktop"
"${compiler[@]}" "$sources/WallpaperHost.swift" "$sources/WallpaperLibrary.swift" Tests/WallpaperCoverageTests.swift -o "$work_dir/coverage"
"$work_dir/coverage"
"${compiler[@]}" "$sources/WallpaperLibrary.swift" "$sources/Settings.swift" Tests/WallpaperLibraryTests.swift -o "$work_dir/library"
"$work_dir/library"

if [[ ${1:-} == --webkit ]]; then
  theme_dir="${2:-$project_root/theme}"
  "${compiler[@]}" Tests/NativeThemeSmoke.swift -o "$work_dir/smoke"
  for probe in Tests/native-*.js; do
    case "${probe:t}" in
      native-palette.js) continue ;;
      native-performance.js) "$work_dir/smoke" "$theme_dir" "$probe" --start-paused ;;
      *) "$work_dir/smoke" "$theme_dir" "$probe" ;;
    esac
  done
fi
