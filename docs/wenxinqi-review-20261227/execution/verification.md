# 《文心棋》验证记录

[返回试玩说明](README.md)　·　[规则和平衡复测](balance.md)　·　[冷启动逐次数据](measurements/startup.json)

## 自动化复核结果

下表将[可玩版本 c01ce98](https://github.com/Luoluozi110/luoluo/commit/c01ce981566042296458df4e24971dac86db87d7)和保留并行改动的本机工程分列。离线游戏取自可玩版本。工作目录还包含引导文案和微信适配改动，测试清单有差异。相同测试在两个目录复跑，数量不相加。

| 检查 | GitHub 备份分支 | 本机工程 |
|---|---|---|
| 网页与小程序规则 | 203 / 203 通过，跳过 0 | 201 / 201 通过，跳过 0 |
| 内容编辑器 | 18 / 18 通过 | 19 / 19 通过 |
| 小程序独立检查 | 8 / 8 通过，云端模拟 22 / 22 | 8 / 8 通过，云端模拟 32 / 32 |
| 微信编译器 | 编译 10 份 WXML、11 份 WXSS | 编译 11 份 WXML、12 份 WXSS，检查 20 个渲染状态，三派合计操作 385 次 |
| 构建与配置 | 核对 49 个网页模块、21 项包内配置、23 个引擎文件 | 核对 50 个网页模块、20 项包内配置、23 个引擎文件，源工程 17 个配置块无错误、无警告 |

工作目录根部另有 3 项回归全部通过，其中旧存档脚本覆盖 56 条检查。微信编译和打包均在电脑上进行，云端使用模拟数据。未写入正式云端，也未上传体验版。

- **网页**　Edge 实际加载页面，15 组测试均通过。开局、练习、触控、故事与结局覆盖 320 × 740、375 × 667、390 × 844、768 × 1024、844 × 390 和 1440 × 900。键盘、问心、音频、配置异常与资源回退另按场景检查。
- **离线**　禁止网络后从文件打开，覆盖 320 × 740、390 × 844、844 × 390 和 1440 × 900。逐一试用四份配置，刷新并恢复原盘，播放主题，完成教学收笔、保存及续玩。四轮均未发出 HTTP 请求，无脚本异常。将实际导出的回执带入观察簿，检查去重、续局、未完局、再次投入及表格导出。
- **盲听**　用四档窗口检查界面，完整播放六段配乐，复核暂停、切段、隐藏、失败重试和结果导出。全程外部请求为 0，同时播放的音源最多 1 个。

以上是桌面自动化记录。手机触控、系统音频中断、低端设备帧率与新玩家能否独立完成首战，还需真机和真人观察。

### 论战与规则对照

对照重构前的 [c897cb1](https://github.com/Luoluozi110/luoluo/commit/c897cb1a7e54de5c9754dbf2fa010cc6cfc97ecb)，旧版 16 份引擎文件均已核对。两版使用同一份现行配置，传入相同的流派、文体、骰面与效果组合。1,296 组普通论战的结算明细和后续随机数逐项一致。这个对照用于验证掷骰与收笔流程，无法单独验证历史配置的数值换算。

另用可玩版本重跑七套方案，共 63,000 局。三种流派、三种策略、每组 1,000 个种子。再用四组指定文心、两种收笔策略和三套殿试规则复跑 24,000 场定向殿试。新旧报告中的每个分组汇总及分位数分别与[追加骰修复后的记录](measurements/after-cap.json)和[受控殿试记录](measurements/forced-palace.json)一致。两次使用相同种子，不能当作两份独立样本相加。对照只比较报告中的汇总字段，未逐局保存全部动作。

## 三个可离线使用的文件

本机版本和 GitHub 备份中的以下文件按字节核对。中文名旁的长度是单文件大小。完整性校验采用 SHA-256。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| [离线游戏](wenxinqi.html) | 11,776,591 | `299596e49bdbf68ca8e8dd2a638c102ce5ba6f1ef74869cb00d4f50ba1d2b683` |
| [配乐盲听](listen.html) | 1,643,181 | `a8f9358594602f4ee4ceaccc39ade68931b60849b39c239c630796ce98890278` |
| [试玩观察簿](playtest.html) | 18,236 | `b16e001b70926a519c5a496b8d0eece92cc8f1dc6bcbc57056afc17a4c447ea6` |

## 首次审查的 22 项失败

最初从工作目录运行网页测试，91 项中通过 69 项。GitHub 网页目录单独测得 110 项中通过 87 项。两个目录的文件清单不同，以下只对照方案里的 22 项。表中每个文件名都省略了 `tests/` 和 `.test.mjs`。本轮复跑保留这些文件，另加独立的用户操作与规则回归。

| 验证范围 | 原失败文件 | 处理和复核方法 |
|---|---|---|
| 数值换算，6 项 | `ability-system`、`extra-dice-pct`、`normal-dice-pct`、`wenxin-bond-ui`、`wenxin-copy-redesign`、`wenxin-strong-feedback` | 区分落盘万分比与运行时比例。用正式换算入口检查低骰倍率、追加 6%、普通骰每点 4%、连捷提示、复制倍率和掉落率。对导出文件仍断言整数。 |
| 进度单位，3 项 | `creative-choice-study`、`sky-strategy`、`wenxin-dice-pattern` | 用当前研修与残页刻度。复核 36／75 的研修进度、天象首次触发、再次触发和文心奖励。 |
| 旧档和跨局，2 项 | `album-growth`、`reincarnate` | 旧版本由旧读取器验证，当前入口保留原件。传灯按净属性继承，扣除博览常驻加成。检查教学隔离、正式档可靠写入与重复进入。 |
| 配置与支线，3 项 | `config-contract`、`sidequest-presentation`、`talent-upgrade` | 给旧夹具补齐单位版本，另测错误版本拒绝、补丁输入不被改写、引用完整和支线预览。用编辑器导入导出和下一局实际题面检查单位只转换一次。 |
| 内容数量，3 项 | `choice-echo`、`synergy-effects`、`wenxin-bond-coverage` | 覆盖新增事件与 74 组羁绊，检查每条回应、候选、触发来源和效果。奇遇 E006、E012 增加稳定选项标识，验证旧档中性分支。 |
| 旧试验与正式配置，2 项 | `board-cell-mix-v3`、`palace-wenxin-migration` | 分开检查原盘和候选包。十二格替换、三场合计回复、24% 加成只参加对照。核对单场殿试实际收费与奖励。 |
| 网页表现，3 项 | `boot-perf`、`font-fallback`、`talent-detail-refresh` | 更新旧版入口文本、字体加载与面板报价依赖，增加浏览器可点性、断网字体和面板开关检查。 |

原目录的编辑器还有一项独立的 `npc-recovery-contract` 旧断言，它把工程版本锁在 14。现在检查恢复版本下界、数值版本、两名对手的全部属性与机制、三处原始数据和游戏读到的值。它暴露了追加骰响应封顶被缩小一万倍的问题。`npc-cap` 用 0 至 3 次追加核验未破招、完全破招、保留一半这三种情况，并检查旧编辑草稿与新导出的分数。

## 网页冷启动

对照 [9df867c](https://github.com/Luoluozi110/luoluo/commit/9df867c551c5b360accc51a60ce01d64fab10b30) 与 [2545fe6](https://github.com/Luoluozi110/luoluo/commit/2545fe6fe274a8289714a8b99cc148d2824f4c10)。每版冷启动 20 次，每轮交替先后次序。对照目录中 111 个入口、脚本、配置与素材文件逐一比对 Git 对象。两版均由同一台电脑通过本机服务提供。每轮新建 Edge 无头浏览器上下文，清除缓存效应，禁用后台服务和声音。视口 390 × 844，网络模拟每秒 1,250,000 字节、延迟 40 毫秒。远程工程请求由本地副本应答。浏览器版本、每次原值与统计量见[原始记录](measurements/startup.json)。

| 指标 | 对照 | 优化后 | 观察 |
|---|---:|---:|---|
| 主菜单可点 P50 | 2,755 ms | 2,116 ms | 取开始按钮已启用且中心可命中的首帧 |
| 主菜单可点 P75 | 2,784 ms | 2,141 ms | 缩短 23.1% |
| 字体就绪 P75 | 8,790 ms | 663 ms | 首屏子集优先加载 |
| 点击设置到面板插入后的首帧 P95 | 11 ms | 30 ms | 慢 19 ms，仍在 100 ms 的试验目标内 |
| 首屏已完成的字体响应正文 | 8,573,768 B | 128,048 B | 减少 98.5%，生僻字仍可按需加载完整字库 |
| 采样时同源子资源传输量 P75 | 10,206,028 B | 1,868,148 B | 取菜单和字体都就绪后的快照 |
| 已完成的脚本／配置请求 | 33／20 | 49／20 | 两版同路径重复加载均为 0 |

百分位取有序样本第 ⌈样本数 × 百分位⌉ 项并四舍五入。传输量不含主文档、跨域请求与采样时尚未完成的资源，不能推算整局总流量。面板反馈记录点击后的动画帧，无法测量从手指接触屏幕到屏幕实际发光的耗时。以上均为联网版网页在模拟网络中的结果。离线整包直接带齐字体、美术、音频，体积另计。

### 三轮交替对照

每轮都是 20 对独立冷启动，设备、浏览器版本和网络设定相同。下面分别列出每轮对照值，不用最快一轮替代其他结果。最后一轮是问心复盘接入后的网页，后续盲听校准和观察簿单独测试。

| 版本与逐次数据 | 可点 P75，旧 → 新 | 缩短 | 设置反馈 P95，旧 → 新 |
|---|---:|---:|---:|
| [4e91549 · 首次对照](measurements/startup-first.json) | 2,788 → 2,130 ms | 23.6% | 10 → 20 ms |
| [184bd32 · 字库补全](measurements/startup-opening.json) | 2,937 → 2,230 ms | 24.1% | 27 → 55 ms |
| [2545fe6 · 问心复盘](measurements/startup.json) | 2,784 → 2,141 ms | 23.1% | 11 → 30 ms |

三轮模拟均超过可点时间缩短 20% 的目标。设置反馈三轮都变慢，仍低于 100 ms。启动时完成请求的脚本数有所增加。将来再拆模块，需要同时检查首屏体积、请求次数和实际点击时间。不能用桌面模拟替代中低端手机的首局实测。

## 规则、存档与声音

- **移动与论战**　验证三圈 192 个位置的六种步数，跨门先考试再走余步。普通论战对照 1,296 组输入。收笔、连点追加、余额不足、自动连掷和主动文心检查费用与回执。
- **双端**　博闻、奇士、辞宗各跑种子 301 和 7。每个组合比较网页连续局、小程序连续局、小程序存读档局。种子 7 的三派均走到 53 回合。每条读档路径实际恢复十次，其中长局分布在第 1、5、10、15、20、25、30、35、40、45 回合。逐回合对比分支、余额、属性、文心、骰面、账单、结局与随机序列，检查奖励编号去重。
- **问心与取舍**　0、1、2、3 枚候选逐项验证。触发问心后，在选取和替换窗口中禁止写入半份结果。用固定存档在 320 × 740、390 × 844 与 844 × 390 下强制重开，8 点心得和三枚候选的内容、顺序保持一致。选择或主动放弃后只扣一次。战后文心拒收时不再自动给第一枚，保留累计的保底次数。复盘读取实际收取或放弃的结果。
- **存储异常**　检查写入失败、写后读不回、会话或内存降级、回合中断、重复发奖、导入失败保留旧档及手动自动分槽。浏览器拒绝持久存储时，内存副本无法跨页面恢复。
- **声音**　Edge 通过实际播放链检查静音、零音量、加载失败后手动重试、10 次切场、两种配乐分别模拟 20 次前后台切换及快速切回。主题曲解码约 116.36 秒，循环音源并发峰值 1。三次离线渲染循环逐样本最大差值为 0。设备外放、人耳听感和系统中断仍需真机测试。

## 两套音乐的响度对照

[原始混音记录](measurements/mix.json)保留两版的文件指纹、动作时序、播放起点、综合响度和真峰值。用浏览器离线渲染器以 44.1 kHz 立体声运行游戏实际的音频模块。在 38 秒内按固定时序触发行棋、论战和揭榜。同一动作的噪声种子相同，保留关键音效对配乐的压低。测量包含音乐和音效。

从主题曲第 0、38、76 秒分别开始播放以校正各场景音量。再从第 19、57、95 秒开始复测，最后一组经过循环边界。参考是同一段分层配乐与音效。用 FFmpeg 的响度分析读取原始渲染的输入值，对同场景两版的综合响度差取绝对值，然后求平均和最大值。单位为 LU。

| 场景 | 旧版平均差 | 本版平均差 | 旧版最大差 | 本版最大差 |
|---|---:|---:|---:|---:|
| 行棋 | 11.38 | 1.06 | 13.08 | 1.86 |
| 论战 | 12.31 | 0.34 | 13.52 | 0.59 |
| 揭榜 | 5.47 | 0.93 | 6.90 | 2.51 |
| 18 组整体 | 9.72 | 0.77 | 13.52 | 2.51 |

17 组差距缩小。例外在从主题曲第 19 秒开始播放的揭榜段，差距由 1.68 增至 2.51 LU，主题曲版比参考版轻。建议外放时留意这段的揭榜钟声与尾句。测量没有覆盖所有进度、设备和音量，无法保证任何时刻两版听起来一样响。

[配乐盲听页](listen.html)额外校准六个样本到约 −27 LUFS，在编码后复测。每一对相差不超过 0.05 LU，真峰值最高 −2.94 dBTP。盲听用于比较偏好和辨认动作，游戏实际混音以表格为准。结果由听者主动导出。现阶段没有真人偏好结论。

运行 `node tests/build-listening.mjs --measure mix-candidate.json` 可复测本版。复测旧版时，在独立测试副本中仅把 `js/ui/music.js` 换成 [69b07c4](https://github.com/Luoluozi110/luoluo/commit/69b07c44b113973a20e44197e83be378ec9bc824) 的文件，保留现有测试脚本和资源。构建说明在网页目录的 `assets/music/README.md`。

## 复跑方法

以下命令在 GitHub 备份分支根目录执行。测试需要 Node 24、`tests/package.json` 所列依赖及浏览器。运行字库检查需 Python、fontTools 与 Brotli。可以使用已安装的 Edge，令 `PLAYWRIGHT_CHANNEL` 为 `msedge`。若使用另一处已安装的 Playwright，给 `PLAYWRIGHT_MODULE` 指定模块的文件 URL。浏览器检查使用独立会话，不读写日常浏览器中的玩家进度。

```powershell
node --test --test-concurrency=1 tests/*.test.mjs feihuaqi-miniprogram/test/*.test.mjs
node --test --test-concurrency=1 feihua-editors/tests/*.mjs
node tests/build-web-map.mjs --check
node tests/export-trials.mjs --check
python tests/build-opening-font.py --check
node feihuaqi-miniprogram/scripts/sync-config.mjs --check
node feihuaqi-miniprogram/scripts/build-engine.mjs --check
foreach ($test in @('check-config','smoke-runtime','smoke-interactive','smoke-cloud','smoke-run','smoke-album','smoke-save','check-syntax')) {
  node "feihuaqi-miniprogram/test/$test.mjs"
  if ($LASTEXITCODE) { throw $test }
}
node tests/build-offline.mjs --check
foreach ($size in @('320x740','390x844','844x390','1440x900')) {
  $env:OFFLINE_VIEWPORT = $size
  node tests/check-offline.mjs
  if ($LASTEXITCODE) { throw $size }
}
node tests/build-listening.mjs --check
node tests/check-listening.mjs
Get-ChildItem tests/browser-*.mjs -Exclude browser-host.mjs | ForEach-Object {
  node $_.FullName
  if ($LASTEXITCODE) { throw $_.Name }
}
```

测冷启动时，另找一个空目录放置对照提交的网页文件，执行 `node tests/measure-startup.mjs <对照网页目录> 20 <结果文件.json>`。只有对照组和候选组使用同一设备、浏览器与网络条件时才宜比较。自动化不会接触正式排行榜、发布云端内容或代替真人完成问卷。

如需快速核对下载的文件、指南链接、截图尺寸、启动时间和混音统计，执行 `node tests/check-review.mjs`。如需复跑完整模拟，在同一环境运行以下命令。两个报告写入新建的临时目录，不会覆盖仓库里的原始记录。

```powershell
$run = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$board = Join-Path $run.FullName 'balance.json'
$palace = Join-Path $run.FullName 'palace.json'
node tests/simulate-balance.mjs --jobs=3 --seeds=1000 --variants=original,early-four,interactive,palace,poetry,qishi-test,extra-four "--out=$board"
if ($LASTEXITCODE) { throw '对局模拟失败' }
node tests/simulate-palace.mjs $palace
if ($LASTEXITCODE) { throw '殿试模拟失败' }
node tests/check-review.mjs $board $palace
```

复跑 1,296 组论战时，先将 `c897cb1` 的网页文件导出到单独目录，再执行 `node tests/battle-parity.mjs <旧版网页目录>`。
