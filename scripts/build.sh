#!/bin/zsh
set -euo pipefail

project_root="${0:A:h:h}"
output_dir="$project_root/dist"
derived_dir="$project_root/build"
if [[ -z "${DEVELOPER_DIR:-}" && -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi

xcodebuild -project "$project_root/AlexEmmeDesktop.xcodeproj" \
  -scheme AlexEmmeDesktop -configuration Release -destination 'platform=macOS' \
  -derivedDataPath "$derived_dir" build

app_name='AlexEmme Desktop.app'
built="$derived_dir/Build/Products/Release/$app_name"
compiled="$output_dir/$app_name"
mkdir -p "$output_dir"
work_dir=$(/usr/bin/mktemp -d "$output_dir/.alexemme-build.XXXXXXXX")
previous="$work_dir/previous.app"
cleanup() {
  if [[ -d "$previous" && ! -e "$compiled" ]]; then
    /bin/mv "$previous" "$compiled" || return
  fi
  /bin/rm -rf -- "$work_dir"
}
trap cleanup EXIT

/usr/bin/ditto "$built" "$work_dir/$app_name"
/usr/bin/codesign --verify --deep --strict "$work_dir/$app_name"
if [[ -e "$compiled" ]]; then
  /bin/mv "$compiled" "$previous"
fi
/bin/mv "$work_dir/$app_name" "$compiled"
print -r -- "$compiled"
