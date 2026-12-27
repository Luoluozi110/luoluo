# 开局字体

Wenxin Opening 是文心棋菜单使用的常用字子集。源字库为项目自带的 Noto Serif SC Regular，保留在 `fonts/noto-serif-sc/NotoSerifSC-400.woff2`。版权归 Adobe，© 2017–2023。随包附带 [SIL Open Font License 1.1](OFL.txt)，[原始授权文件](https://github.com/notofonts/noto-cjk/blob/main/Serif/LICENSE)来自 Noto CJK 项目。

在网页根目录安装 fontTools、brotli 后，使用 `python tests/build-opening-font.py` 重新提取开局、择派和设置常用字，使用 `python tests/build-opening-font.py --check` 检查覆盖和大小。重建后运行 `node tests/build-web-map.mjs`，按字体文件内容同步生成预载与样式表的版本。保留大字库和最后的系统字体回退。通过 `node tests/browser-fonts.mjs` 验证首屏用量、长尾按需加载和请求失败。
