#!/bin/zsh
set -euo pipefail

project_root="${0:A:h:h}"
if (( $# != 1 )) || [[ "$1" != /* || ! -d "$1" || -L "$1" || -n "$(/bin/ls -A "$1")" ]]; then
  print -ru2 'Uso: scripts/export-public-source.sh /percorso/assoluto/cartella-vuota'
  exit 2
fi
target="$1"
work_dir=$(/usr/bin/mktemp -d "${TMPDIR:-/tmp}/maree-public.XXXXXXXX")
trap '/bin/rm -rf -- "$work_dir"' EXIT
cd "$project_root"

# Start from an explicit set of tracked source paths, with no working-tree or Git metadata.
/usr/bin/git archive HEAD -- \
  .gitignore AUDIT.md DISTRIBUZIONE.md LICENSE LICENZA-STORE.md PREPARAZIONE-STORE.md PRIVACY.md README.md VERIFICHE.md \
  Info.plist AlexEmmeDesktop.entitlements MareeStore.entitlements MareeStoreFinder.entitlements PrivacyInfo.xcprivacy \
  AlexEmmeDesktop AlexEmmeDesktop.xcodeproj StoreResources Tests examples scripts theme |
  /usr/bin/tar -xf - -C "$work_dir"

atlas="$work_dir/StoreResources/leccamuffo-run.png"
expected_hash=48a3239306fe3586b14997e36cfa808d59d7d47d29b8010ce61e669c977b4a17
print -r -- "$expected_hash  $atlas" | /usr/bin/shasum -a 256 -c -
/usr/bin/install -m 644 "$atlas" "$work_dir/theme/assets/leccamuffo-run.png"
/usr/bin/install -m 644 "$work_dir/StoreResources/NOTICE.txt" "$work_dir/theme/NOTICE.txt"
/bin/rm -f -- "$work_dir/theme/thumb.webp" "$work_dir/theme/assets/alexemme-logo.png"
/usr/bin/cmp "$work_dir/LICENSE" "$work_dir/theme/LICENSE.txt"
/usr/bin/rsync -a "$work_dir/" "$target/"
