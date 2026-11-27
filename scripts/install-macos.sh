#!/bin/bash
set -euo pipefail

repo=qzc123-123/jianye
api="https://api.github.com/repos/$repo"
app_name='简页.app'
install_dir=${JIANYE_INSTALL_DIR:-"$HOME/Applications"}
destination="$install_dir/$app_name"

if [[ $(/usr/bin/uname -s) != Darwin ]]; then
  echo '简页需要 macOS 14 或更新版本。' >&2
  exit 1
fi
macos_version=$(/usr/bin/sw_vers -productVersion)
if (( ${macos_version%%.*} < 14 )); then
  echo '简页需要 macOS 14 或更新版本。' >&2
  exit 1
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/jianye-install.XXXXXX")
trap 'rm -rf -- "$work"' EXIT

download() {
  /usr/bin/curl --proto '=https' --proto-redir '=https' --fail --show-error \
    --silent --location --retry 2 --connect-timeout 15 --speed-limit 512 --speed-time 45 \
    "$@"
}

download "$api/releases/latest" -o "$work/release.json"
for file in SHA256SUMS Jianye-macOS.zip; do
  index=0
  id=''
  while name=$(/usr/bin/plutil -extract "assets.$index.name" raw -o - "$work/release.json" 2>/dev/null); do
    if [[ "$name" == "$file" ]]; then
      id=$(/usr/bin/plutil -extract "assets.$index.id" raw -o - "$work/release.json")
      break
    fi
    index=$((index + 1))
  done
  if [[ ! "$id" =~ ^[0-9]+$ ]]; then
    printf 'GitHub 最新发布里缺少 %s。\n' "$file" >&2
    exit 1
  fi
  download -H 'Accept: application/octet-stream' "$api/releases/assets/$id" -o "$work/$file"
done
(
  cd "$work"
  /usr/bin/shasum -a 256 -c SHA256SUMS
)
/usr/bin/ditto -x -k "$work/Jianye-macOS.zip" "$work/unpacked"
app="$work/unpacked/$app_name"
plist="$app/Contents/Info.plist"
[[ $(/usr/bin/plutil -extract CFBundleIdentifier raw -o - "$plist") == com.qzc.jianye ]]
/usr/bin/codesign --verify --deep --strict "$app"
version=$(/usr/bin/plutil -extract CFBundleShortVersionString raw -o - "$plist")

if [[ -e "$destination" || -L "$destination" ]]; then
  local_version=$(/usr/bin/plutil -extract CFBundleShortVersionString raw -o - \
    "$destination/Contents/Info.plist" 2>/dev/null || true)
  if [[ "$local_version" != "$version" ]] || ! /usr/bin/cmp -s \
    "$app/Contents/_CodeSignature/CodeResources" "$destination/Contents/_CodeSignature/CodeResources" || \
    ! /usr/bin/cmp -s "$app/Contents/MacOS/Jianye" "$destination/Contents/MacOS/Jianye" || \
    ! /usr/bin/codesign --verify --deep --strict "$destination"; then
    printf '已有应用位于 %s。请先移走该副本，再运行安装。\n' "$destination" >&2
    exit 1
  fi
else
  mkdir -p "$install_dir"
  /bin/mv -n "$app" "$install_dir/"
  if [[ -e "$app" ]]; then
    printf '安装位置刚刚被占用，请确认后重试。\n%s\n' "$destination" >&2
    exit 1
  fi
fi

printf '简页 %s 已安装到 %s\n' "$version" "$destination"
/usr/bin/open -a "$destination"
