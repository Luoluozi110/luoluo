# 《落墨听花》试听版

资源由项目工作区的 `落墨听花-背景音乐小样.wav` 转码。保留原始 22,050 Hz 立体声采样，MP3 128 kbps，开头 25 毫秒淡入，结尾 45 毫秒淡出。母带留在本地，游戏只按需请求 1,863,305 字节的 [试听版](luomo-tinghua.mp3)。

默认使用原有分层配乐。在首页设置或局内声音设置中选择「落墨听花」即可切换。切换不会同时播放两种配乐。总静音、音乐音量和音效音量独立保存。主题加载失败时允许手动重试，也可切回分层配乐。

用 `node tests/browser-audio.mjs` 验证按需加载、弱网、切场及开关。用 `node tests/browser-audio-loop.mjs` 在浏览器中离线渲染三次循环，检查解码长度、边界跳变与逐样本重复性。浏览器回归需要 Playwright。自动检查不能代替手机外放试听。

## 测量和盲听

两套音乐共用音量滑杆和关键音效触发的压低机制。主题小样在进入音乐总线前按场景标定，音效不经过这个节点。行棋、论战、揭榜使用同一段 38 秒操作序列，对主题文件的 0、38、76 秒位置调音，再以 19、57、95 秒起点复测。每个起点整段渲染后再分场景切分。最后一个起点跨越循环末端。

在网页根目录运行以下命令。重建需 Playwright、浏览器和带 libmp3lame 的 FFmpeg。可用环境变量 `FFMPEG` 指向可执行文件。只做内容校验时无需 FFmpeg。

```sh
node tests/build-listening.mjs --measure mix-candidate.json
node tests/build-listening.mjs
node tests/build-listening.mjs --check
node tests/check-listening.mjs
node --test tests/audio-feedback.test.mjs tests/listening-records.test.mjs
```

`--measure` 读取实际游戏混音，不改变配乐、音效或滑杆。默认构建把曲首那组渲染剪成三对片段，仅在盲听样本中使用固定增益和首尾短淡化。盲听页允许在开始前、播放中和重听时切换版本。每次只播放一个音源。

交付目录位于项目根目录的 `docs/wenxinqi-review-20261227/execution/`。其中 `listen.html` 是离线盲听页，`measurements/mix.json` 是校正前后的原始数据。
