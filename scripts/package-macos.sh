#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
project_dir="$PWD"
work=$(mktemp -d "${TMPDIR:-/tmp}/jianye-package.XXXXXX")
trap 'rm -rf -- "$work"' EXIT

app="$work/简页.app"
JIANYE_APP_DIR="$app" "$project_dir/native/build-app.sh" --release
architectures=$(/usr/bin/xcrun lipo -archs "$app/Contents/MacOS/Jianye")
case "$architectures" in
  'x86_64 arm64'|'arm64 x86_64') ;;
  *) printf '安装包缺少 Apple 芯片或 Intel 版本。\n' >&2; exit 1 ;;
esac

# The sample is the only book permitted in a distributed app.
books=$(find "$app/Contents/Resources/web/books" -type f)
if [[ "$books" != "$app/Contents/Resources/web/books/jianye-sample.epub" ]]; then
  echo '发布包含有未预期的电子书，打包已停止。' >&2
  exit 1
fi
mkdir -p "$project_dir/release"
/usr/bin/ditto -c -k --keepParent "$app" "$work/Jianye-macOS.zip"
(
  cd "$work"
  /usr/bin/shasum -a 256 Jianye-macOS.zip > SHA256SUMS
)
cp "$work/Jianye-macOS.zip" "$work/SHA256SUMS" "$project_dir/release/"
cp "$project_dir/scripts/install-macos.sh" "$project_dir/release/Install-Jianye.sh"
printf '发布文件位于 %s/release\n' "$project_dir"
