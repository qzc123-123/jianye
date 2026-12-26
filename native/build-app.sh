#!/bin/zsh
set -euo pipefail

project_dir="${0:A:h:h}"
app_dir="${JIANYE_APP_DIR:-$project_dir/简页.app}"
minimum_macos=14.0
version=$(/usr/bin/plutil -extract version raw -o - "$project_dir/package.json")
[[ -f "$project_dir/app-dist/index.html" && -f "$project_dir/app-dist/books/jianye-sample.epub" ]] || { echo '请先运行 npm run build。' >&2; exit 1; }
mkdir -p "$app_dir/Contents/MacOS" "$app_dir/Contents/Resources/web"

binary="$app_dir/Contents/MacOS/Jianye"
swift_args=(-O -framework AppKit -framework WebKit -framework Network "$project_dir/native/Jianye.swift")
if [[ "${1:-}" == --release ]]; then
  objects=$(mktemp -d "${TMPDIR:-/tmp}/jianye-build.XXXXXX")
  trap 'rm -rf -- "$objects"' EXIT
  for machine in arm64 x86_64; do
    /usr/bin/xcrun swiftc "${swift_args[@]}" -target "${machine}-apple-macos${minimum_macos}" -o "$objects/$machine"
  done
  /usr/bin/xcrun lipo -create "$objects/arm64" "$objects/x86_64" -output "$binary"
else
  /usr/bin/xcrun swiftc "${swift_args[@]}" -target "$(uname -m)-apple-macos${minimum_macos}" -D JIANYE_QA -o "$binary"
fi

/usr/bin/rsync -a --delete "$project_dir/app-dist/" "$app_dir/Contents/Resources/web/"
if [[ ! -f "$app_dir/Contents/Resources/AppIcon.icns" ]]; then
  icon_dir="$project_dir/native/AppIcon.iconset"
  mkdir -p "$icon_dir"
  /usr/bin/swift "$project_dir/native/Icon.swift" "$project_dir/native/icon-1024.png"
  for size in 16 32 128 256 512; do
    /usr/bin/sips -z "$size" "$size" "$project_dir/native/icon-1024.png" --out "$icon_dir/icon_${size}x${size}.png" >/dev/null
    retina=$((size * 2))
    /usr/bin/sips -z "$retina" "$retina" "$project_dir/native/icon-1024.png" --out "$icon_dir/icon_${size}x${size}@2x.png" >/dev/null
  done
  /usr/bin/iconutil -c icns "$icon_dir" -o "$app_dir/Contents/Resources/AppIcon.icns"
fi
cp "$project_dir/native/EXCALIDRAW-LICENSE.txt" "$app_dir/Contents/Resources/EXCALIDRAW-LICENSE.txt"
if [[ -d "$project_dir/licenses" ]]; then
  /usr/bin/rsync -a "$project_dir/licenses/" "$app_dir/Contents/Resources/Licenses/"
fi
/usr/bin/python3 - "$app_dir/Contents/Info.plist" "$version" "$minimum_macos" <<'PY'
import plistlib
import sys
from pathlib import Path

version = sys.argv[2]
major, minor, patch = map(int, version.split('.'))
data = {
    'CFBundleName': '简页',
    'CFBundleDisplayName': '简页',
    'CFBundleIdentifier': 'com.qzc.jianye',
    'CFBundleVersion': str(major * 10000 + minor * 100 + patch),
    'CFBundleShortVersionString': version,
    'CFBundleExecutable': 'Jianye',
    'CFBundlePackageType': 'APPL',
    'CFBundleIconFile': 'AppIcon',
    'CFBundleDocumentTypes': [{
        'CFBundleTypeName': 'EPUB 电子书',
        'CFBundleTypeRole': 'Viewer',
        'LSHandlerRank': 'Alternate',
        'LSItemContentTypes': ['org.idpf.epub-container'],
    }],
    'NSHighResolutionCapable': True,
    'LSMinimumSystemVersion': sys.argv[3],
    'NSAppTransportSecurity': {'NSAllowsLocalNetworking': True},
    'NSHumanReadableCopyright': '简页 · 本机阅读与思考',
}
Path(sys.argv[1]).write_bytes(plistlib.dumps(data))
PY
/usr/bin/codesign --force --sign - "$app_dir"
/usr/bin/codesign --verify --deep --strict "$app_dir"
print -r -- "$app_dir"
