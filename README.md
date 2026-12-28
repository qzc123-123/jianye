# 简页

简页是一个离线 macOS EPUB 阅读器。书像纸书一样左右展开。遇到太密的文字，可以舒展段落。想跳过的句子可以淡去，随时恢复。自己的想法可以用颜色写在原文中，也可以连同原句拖到旁边的画布，回看时再跳到原来的位置。

[访问简页官网](https://qzc123-123.github.io/jianye/) · [在线试读](https://qzc123-123.github.io/jianye/#upload) · [下载 Mac 版](https://github.com/qzc123-123/jianye/releases/latest/download/Jianye-macOS.zip)

## 0.7 在书桌前读书

打开书后，点右上角「场景」选一处书桌。图书馆的雨落在窗上，雪夜的台灯照着书角，海边的树影会掠过书页。

![雪夜暖灯](website/media/winter.webp)

[看图书馆的俯视视角](website/media/library.webp) · [看夏日海边](website/media/beach.webp)

- 拖动书页边缘翻页，轻拖再放手会弹回。点击正文或按方向键可以随时跳过开书镜头。
- 点右下角咖啡杯抬头，拖动环顾，滚动调整远近。按 Esc 或点「继续阅读」回到原处。
- 点扬声器开启环境声。每次启动默认静音。可在「场景」调音量和光线，切换桌边、俯视、近读，或回到纯净书页。
- 实时书桌使用 WebGL 2。设备不支持时保留平面场景和可编辑书页。系统的「减少动态效果」或关闭「环境动态」可停用开书、翻页及环境动画。参见[模型、声音与纹理来源](assets/scenes/README.md)。

## 交给 Agent 安装

在 Mac 上打开能操作本机终端和文件的 Agent，复制这句话。

> 帮我从 https://github.com/qzc123-123/jianye 下载并安装最新的简页 macOS 应用，装好后帮我打开，告诉我装在什么位置。

仓库公开，无需 GitHub 账号。Agent 可以按照 [安装约定](AGENTS.md) 从 GitHub Release 取得 `.app`，核对校验值，安装到 Finder 的个人「应用程序」文件夹 `~/Applications`，然后打开简页。

## 自己安装

1. [下载简页 macOS 安装包](https://github.com/qzc123-123/jianye/releases/latest/download/Jianye-macOS.zip)。所有版本在 [Releases](https://github.com/qzc123-123/jianye/releases)。
2. 在 Finder 中双击 `Jianye-macOS.zip`，把解压得到的「简页」拖进「应用程序」，再双击打开。
3. 点「试读一本」即可体验。也可以把自己的 `.epub` 拖进窗口，或者按 `⌘O` 选择文件。

需要 macOS 14 或更新版本。同一个安装包包含 Apple 芯片和 Intel 版本。下载后可离线使用。

当前版本使用临时签名，部分 Mac 会在首次打开时提示无法验证开发者。确认安装包来自本仓库后，按系统提示到「系统设置 → 隐私与安全性」选择「仍要打开」。这一步需要你在 Mac 上确认。 [Apple 的说明](https://support.apple.com/zh-cn/102445)

## 试读与编辑

- 在 Finder 中选择「打开方式 → 简页」，或把 EPUB 拖到应用图标。按 `⇧⌘O` 打开最近阅读，选一本书就能接着读。
- 用 `←` 和 `→` 或空格翻页。移到窗口上沿唤出目录、搜索和排版设置。Aa 可切换单页、双页、行距和纸色。窄窗自动切为单页。
- 按 `⌘D` 加书签，从目录里的「书签」回看。按 `⌘F` 全文搜索，或拖动底部进度条跳页，再点「返回」找回之前的位置。
- 选中文字可删减或恢复。删减的原文以淡色保留位置。也可以把光标放进正文，用回车分段，直接输入自己的想法，再用 `⌘Z` 撤销操作。
- 选中文字按 `⌘E` 摘到画布，留在书里继续读。也可以把文字拖到左侧画布，摆放和连线。点画布右边的「回到阅读」返回书页。摘录有位置记录，可以跳回来源。
- 双击画布空白处写字，选中文字后可切换手写或简洁字形、调整字号和颜色。短句按字宽收紧，长摘录随文本框换行。拖动多段摘录时保留分段，落点会避开工具栏和窗口边缘。双指平移、捏合缩放，点左下角的缩放百分比看全画布。旧笔记保留原有字形和位置。
- 阅读进度、书签、编辑记录和画布保存在这台 Mac。用 `⌘S` 保存包含原文与编辑记录的 `.jianye.json` 阅读副本，便于备份和迁移。「更多 → 导出编辑后的 EPUB」则只导出整理后的电子书。

支持无 DRM、可重排的文字 EPUB 2 / 3，包括带插图的文字书。PDF、固定版式和纯扫描书暂不支持。随应用附带的《雨停以后》可以用来试读。

## 从源码构建

在 Mac 上准备受 Vite 支持的 Node.js 22（22.12 及以上）或更新版本，以及 Xcode Command Line Tools。然后在仓库根目录运行。

```sh
npm ci
npm test
npm run package:mac
```

`release/` 会生成通用安装包 `Jianye-macOS.zip`、`SHA256SUMS` 和 `Install-Jianye.sh`。本地修改界面时，可用 `npm run dev` 预览。画布基于 Excalidraw，第三方许可随应用一起分发。见 [Excalidraw 许可](native/EXCALIDRAW-LICENSE.txt)、[Three.js 许可](licenses/Three-MIT.txt) 和 [字体许可](licenses/README.md)。

构建后运行 `npm run preview`，另开一个终端执行 `JIANYE_CHROME_CHANNEL=chrome npm run test:release`，可在独立的 Chrome 环境检查导入、换书、分页、摘录和旧书恢复。

## 官网与更新短片

[《下一行》48 秒更新短片](https://qzc123-123.github.io/jianye/media/next.mp4) 从海边列车上的一次阅读开始。摘录留在画布，下一行还在眼前。到站时加一枚书签，晚上从最近阅读打开这本书，顺着摘录回到原文。

短片结合纸雕动画与简页 0.6.1 的实际界面，部分操作按影片节奏重排。配乐由 Sound 为本片生成。官网可直接试读片中的[《靠海的那一边》](https://qzc123-123.github.io/jianye/#upload)。

官网源文件在 [website](website/)，使用本地的 [书页主视觉](assets/website-art.md) 和 [Noto Serif SC 字体子集](licenses/NotoSerifSC-OFL.txt)。不需要外部字体或视频服务。试读页运行同一套阅读器，书籍和笔记保留在当前浏览器。Mac 应用与试读网页各自保存进度。

构建网站前先准备版本匹配的 `release/Jianye-macOS.zip` 和 `release/SHA256SUMS`，可从对应 Release 下载，或运行上面的打包命令。使用 Node 22.19 及以上，在仓库根目录执行以下命令预览。

```sh
npm run build:website
python3 -m http.server 48207 --bind 127.0.0.1 --directory website-dist
```

在另一个终端运行 `JIANYE_CHROME_CHANNEL=chrome node tests/website.e2e.mjs` 检查桌面、手机、影片、试读和下载。

[GitHub Pages 工作流](.github/workflows/pages.yml) 在正式版发布或手动运行时取得对应版本的安装包，校验 SHA-256，并用 `npm run build:website -- /jianye/` 构建项目子路径。发布标签只验证构建。在 `main` 上运行 `gh workflow run pages.yml --ref main` 部署，只有 `website-dist/` 进入部署包。
