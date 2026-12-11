#!/bin/sh
set -eu

source_theme="${SRCROOT:?}/theme"
built_theme="${TARGET_BUILD_DIR:?}/${UNLOCALIZED_RESOURCES_FOLDER_PATH:?}/theme"

mkdir -p "$built_theme"
if [ "${MAREE_PUBLIC_THEME:-NO}" = YES ]; then
    public_theme="$SRCROOT/StoreResources"
    atlas="$public_theme/leccamuffo-run.png"
    expected_hash=48a3239306fe3586b14997e36cfa808d59d7d47d29b8010ce61e669c977b4a17
    echo "$expected_hash  $atlas" | /usr/bin/shasum -a 256 -c -
    /usr/bin/rsync -r --delete --delete-excluded \
        --exclude=/assets/leccamuffo-run.png --exclude=/assets/alexemme-logo.png \
        --exclude=/NOTICE.txt --exclude=/thumb.webp \
        "$source_theme/" "$built_theme/"
    /usr/bin/install -m 644 "$atlas" "$built_theme/assets/leccamuffo-run.png"
    /usr/bin/install -m 644 "$public_theme/NOTICE.txt" "$built_theme/NOTICE.txt"
else
    /usr/bin/rsync -r --delete "$source_theme/" "$built_theme/"
fi
