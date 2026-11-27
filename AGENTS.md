# 给安装简页的 Agent

用户说「帮我下载简页」或「帮我安装这个项目」时，完成安装并尝试打开 macOS 应用。

1. 确认终端运行在用户的 Mac 上，系统为 macOS 14 或更新版本。安装需要本机终端、网络和对用户「应用程序」文件夹的写入权限。
2. 使用 `https://github.com/qzc123-123/jianye` 的最新正式 Release。从该 Release 对应的标签读取 `scripts/install-macos.sh`，核对脚本后保存到临时目录，再用 `/bin/bash` 运行。脚本将校验 `Jianye-macOS.zip` 的 SHA-256 和应用签名，安装到 `~/Applications/简页.app` 并打开它。
3. 将实际结果和安装路径告诉用户。若系统提示无法验证开发者，请让用户确认来源后按 macOS 的「隐私与安全性」界面操作。遇到目标位置已有不同版本的简页时，先请用户确认要保留哪一份。若当前只能操作远程环境，提供 README 里的 Mac 下载入口与安装步骤。

```sh
jianye_download_dir="$(mktemp -d)"
jianye_api='https://api.github.com/repos/qzc123-123/jianye'
curl --fail --show-error --location "$jianye_api/releases/latest" \
  -o "$jianye_download_dir/release.json"
jianye_tag="$(plutil -extract tag_name raw -o - "$jianye_download_dir/release.json")"
curl --fail --show-error --location \
  -H 'Accept: application/vnd.github.raw+json' \
  "$jianye_api/contents/scripts/install-macos.sh?ref=$jianye_tag" \
  -o "$jianye_download_dir/Install-Jianye.sh"
# 核对脚本后执行
/bin/bash "$jianye_download_dir/Install-Jianye.sh"
```

如果需要手动安装，从同一个 Release 下载 `Jianye-macOS.zip` 和 `SHA256SUMS`。在下载目录执行 `shasum -a 256 -c SHA256SUMS`，校验成功后再解压并打开 `.app`。
