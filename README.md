# campus-ppt

**[下载 Skill 完整包](https://github.com/Eren168-ui/campus-ppt/releases/download/v2026.12.18.1/campus-ppt-v2026.12.18.1.zip)**　解压后双击 **start.html**，改好项目要求，一键复制给 AI。浏览示例和填写需求都能离线操作。

## 第一次使用

1. 下载后选择一种使用方式。用本地 Agent 时，将包解压到项目目录，让它能看到 `campus-ppt/SKILL.md` 和你的材料。用聊天工具时，上传完整包和项目资料。若工具读不了 ZIP，解压后上传 SKILL.md、slides.md 和材料，按需补相关文件。仅发本机路径无法让在线聊天工具读到文件。
2. 附上原答辩稿、评分表、实物照片和软件截图等已有材料。下面这句话换成自己的项目就能用。

> 用 campus-ppt 把我的［项目名称和用途］做成一套比赛答辩 PPT。面向［评委］，限时［时长］，要求［页数、匿名、必讲功能或演示要求］。请参考附件中的原稿和真实素材。

3. 确认助手能读到真实文件。新作或整体重做时，Skill 默认让助手先生成统一风格的无字底图，再制作离线 HTML，检查后导出图片型 PPTX。双击交付目录里的 index.html 放映，按 F 全屏。想改字就改 HTML 再导出。视频和交互在 HTML 内使用，PowerPoint 每页是一张静态图。

工具能力取决于当前入口。没有生图工具时，助手会给出项目专用提示词，拿到无字原图后传回同一对话即可。不能运行代码或导出文件时，可将项目目录交给能执行本地脚本的 Agent。只需要网页时说“只交 HTML”。局部修改和原样导出不会重新设计。

## 先看成品

下载或克隆后，双击 [examples/index.html](examples/index.html) 就能浏览三套示例，无需安装依赖。下面的图取自实际导出的 PPTX。点击链接可以查看 HTML 源码。

| 项目与讲法 | 封面 | 证据页 |
| --- | --- | --- |
| [纹现](examples/wenxian/index.html) · 7 页<br>从纹样档案到团扇，固定载体和配色，对比排布。 | ![纹现封面](examples/wenxian/cover.jpg) | ![两种扇面排布](examples/wenxian/evidence.jpg) |
| [职业罗盘](examples/compass/index.html) · 6 页<br>暖金背景配实机截图，现场读完一道选择题。 | ![职业罗盘封面](examples/compass/cover.jpg) | ![场景选择题](examples/compass/evidence.jpg) |
| [智简](examples/zhijian/index.html) · 6 页<br>纸白水墨底，先交代操作流程，再放大原文批注。 | ![智简封面](examples/zhijian/cover.jpg) | ![满意度批注](examples/zhijian/evidence.jpg) |

这三套是从原项目重新编排的公开节选，省去了原参赛编号、组别和个人身份栏。示例里的数据、测评和项目结论只属于对应案例。空白起稿可用 [5 页通用模板](assets/template.html)。

## 经常使用时可选安装

把仓库解压为 `campus-ppt`，放进助手的技能目录，如 `~/.agents/skills/campus-ppt` 或 `~/.claude/skills/campus-ppt`。确认这个目录下能直接看到 `SKILL.md`。也可以直接让支持本地文件的助手读取该文件。

安装仓库公开版可选择以下一种方式。测试本地新版请直接用本次解压的目录，核对 SKILL.md 中的版本。已有同名目录时先检查是否有自己的修改。

```sh
npx skills add Eren168-ui/campus-ppt
# 或用 Git 克隆到个人技能目录
git clone https://github.com/Eren168-ui/campus-ppt.git ~/.agents/skills/campus-ppt
```

## 自己动手

在本目录打开终端。使用 Node.js 20 或更高版本。以下命令会新建一个可独立搬走的放映目录，已有目录不会被覆盖。

```sh
node scripts/init-deck.mjs starter ./my-talk
```

把 `starter` 换成 `compass`、`zhijian` 或 `wenxian` 即可换底稿。打开 `my-talk/index.html` 放映，修改副本里的文字、图片和样式。交付前清除示例内容和无关附件。也可以直接复制整个仓库在本地试用，单独复制示例的 index.html 会丢失样式和素材。

### 导出 PPTX

首次导出安装依赖。已有桌面 Chrome 时执行下面两条命令。只打开 HTML 不需要 Node 或 Chrome 专用扩展。

```sh
npm ci
node scripts/export-deck.mjs ./my-talk/index.html ./my-talk.pptx --channel chrome
```

没有 Chrome 时，安装 Playwright 配套的 Chromium，然后省略 `--channel chrome`。

```sh
npx playwright install chromium
node scripts/export-deck.mjs ./my-talk/index.html ./my-talk.pptx
```

- 默认 1920 × 1080。可选 `--width 1280`、`2560` 或 `3840`。大图会增加文件大小，低清截图的细节不会随之增加。
- 单独预检可运行 `node scripts/export-deck.mjs ./my-talk/index.html --check --channel chrome`。正式导出已包含预检。已有输出默认保留，需要替换时才加 `--force`。
- 导出只收录带 `data-print-slide` 的页面，按源码顺序排列。页码保留原稿编号。只给信任的本地 HTML 运行导出脚本。旧工程请先按[幻灯片规范](slides.md#验收与交付)适配结构。
- PDF 可用浏览器打印，启用背景图形、使用 CSS 纸型、关闭页眉页脚，核对选中页数。浏览器打印可能与放映略有差别。

### 手动补无字底图时

> 16∶9 横版，目标 2560 × 1440。根据项目主题设计单一视觉主体，置于右侧三分之一。左侧压低反差，给两行标题留白。主色取自项目实物或真实界面。画面中不要出现文字、数字、标志、水印、边框或模拟软件界面。

按[底图接入说明](slides.md#背景与截图分别处理)检查成图和实际尺寸，再把文字与真实证据排进 HTML。背景与正文争夺视线时，优先降低背景对比。

### 基础版和可选的动态增强版

动态视频可选，静态底图与真实证据先按默认流程完成。现场想增强画面时，可以直接这样问助手。

> 用 $campus-ppt 先做好静态可用的 HTML。增强封面和答疑页，保留正文与证据。能图生视频就沿用定稿图，只有生图能力就先做好静图。我可以代生成视频，需要时把可直接上传的首帧图和每条 Prompt 按优先级给我。回片后先核对再接入，图片型 PPTX 保留静态画面。

[动态增强指南](references/motion-video.md)包含选页、首帧与 Prompt、回片筛选、素材处理和放映检查。只在本地加工视频时使用 Node.js、FFmpeg 与 ffprobe。播放器按页播放标记的装饰视频，缺片、减少动态效果或打印时沿用静图。

### 现场操作

方向键和 Page Up / Down 翻页，Home 回首页，End 或 0 到末页，1–9 直达。F 全屏，O 打开选页列表，Esc 关闭。鼠标移至屏幕底部显示控制栏。触屏可左右滑动，点中间显示控制栏。视频页按 P 播放或暂停，翻页时自动暂停。

将整个放映目录搬到演示电脑，断网重开，核对中文字体、最密页、视频声音和结束后的切页。跨电脑缺字体时优先用图片版 PPTX 备用。匿名提交时删除学校、姓名、私有链接、备注和不应随包分发的文件，隐藏页面依然会留在源文件内。

### 展板与海报

[单张设计规范](references/posters.md)和 [sheet.css](assets/sheet.css) 适用于展板和海报。单张导出脚本使用独立的 Python 环境。

```sh
python -m pip install playwright pymupdf pillow
python scripts/export_sheet.py board.html board.pdf --size 800x1800mm --channel chrome
python scripts/export_sheet.py board.html board.png --size 800x1800mm --ppi 150 --channel chrome
python scripts/export_sheet.py poster.html poster.jpg --size 1080x1350px --channel chrome
```

## 授权与素材

代码和文档见 [MIT License](LICENSE)。示例用于演示排版与讲解方法。使用真实项目截图、作品图或第三方标识前，请核对相应素材的使用许可，不要把示例成果作为自己的参赛作品。
