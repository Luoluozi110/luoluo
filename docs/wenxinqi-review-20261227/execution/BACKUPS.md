# 《文心棋》版本与回退点

[返回试玩指南](README.md)　·　[GitHub 备份分支](https://github.com/Luoluozi110/luoluo/tree/codex/wenxinqi-execution-20261227)　·　[远端标签](https://github.com/Luoluozi110/luoluo/tags)

本表覆盖原方案及其后的 44 次实现提交。每个标签都带注释，并固定指向当时的提交。清单收录至最后一次可玩内容更新。本表自身所在的交付提交与标签见交付消息，避免把自身的提交号写入提交内容。

## 如何查看或恢复

先复制需要的标签，在独立工作目录中取回标签并创建恢复分支。下面示范最后一版可玩内容。分支已存在时请换一个新名字。

```sh
git fetch origin tag backup/20261227-1131-mix-levels
git switch -c restore/wenxinqi-from-playtest backup/20261227-1131-mix-levels
```

这样可以先检查、复测和比较改动，保留共享分支历史和所有备份标签。

## 提交索引

| 序号 | 变更 | GitHub 提交 SHA | 带注释标签 |
|---:|---|---|---|
| 0 | 最初审查、样稿与优化方案 | [`9df867c551c5b360accc51a60ce01d64fab10b30`](https://github.com/Luoluozi110/luoluo/commit/9df867c551c5b360accc51a60ce01d64fab10b30) | `backup/20261227-0123-wenxinqi-review` |
| 1 | 修复微信端存储与云服务适配，核对页面入口 | [`c6136c602187ba330476a7d6f8c98797a32b596c`](https://github.com/Luoluozi110/luoluo/commit/c6136c602187ba330476a7d6f8c98797a32b596c) | `backup/20261227-0149-mp-entry` |
| 2 | 等待玩家答题与支线选择，防止重复提交 | [`32ca7ee40cf77764eb44e7345f67ee2b235c4541`](https://github.com/Luoluozi110/luoluo/commit/32ca7ee40cf77764eb44e7345f67ee2b235c4541) | `backup/20261227-0152-mp-decisions` |
| 3 | 统一双端引擎与配置的生成和检查 | [`b47e6e40b59d33bbc3b36ebc9fc80fcff145a0a5`](https://github.com/Luoluozi110/luoluo/commit/b47e6e40b59d33bbc3b36ebc9fc80fcff145a0a5) | `backup/20261227-0153-shared-build` |
| 4 | 隔离教学进度，正式存档落盘后确认传灯 | [`71e1430b632d5de33c54274708beb32a337275f1`](https://github.com/Luoluozi110/luoluo/commit/71e1430b632d5de33c54274708beb32a337275f1) | `backup/20261227-0157-tutorial-flame` |
| 5 | 修复小屏、横屏遮挡和入门卷滚动 | [`8ed8b4d4d824a7f5467aa96bd812d55372e5d40c`](https://github.com/Luoluozi110/luoluo/commit/8ed8b4d4d824a7f5467aa96bd812d55372e5d40c) | `backup/20261227-0201-mobile-controls` |
| 6 | 原始整数合并配置，错误版本保留原工程 | [`50427d62ec179ce08c86c5d459b59c00113fd969`](https://github.com/Luoluozi110/luoluo/commit/50427d62ec179ce08c86c5d459b59c00113fd969) | `backup/20261227-0204-content-roundtrip` |
| 7 | 统一教学选敌与羁绊补位资格 | [`525d95f243dbb2a7fc1e5f9ae1df57966060ddc0`](https://github.com/Luoluozi110/luoluo/commit/525d95f243dbb2a7fc1e5f9ae1df57966060ddc0) | `backup/20261227-0206-first-chapter` |
| 8 | 更新数值与旧版读取测试，消除重复请求 | [`fc3c6852bcad37eab16893c4738e0a115910af5d`](https://github.com/Luoluozi110/luoluo/commit/fc3c6852bcad37eab16893c4738e0a115910af5d) | `backup/20261227-0212-rule-baseline` |
| 9 | 书院封面与三派同屏择派 | [`54c00c7bf076220afece2414b0d5076b4a11d411`](https://github.com/Luoluozi110/luoluo/commit/54c00c7bf076220afece2414b0d5076b4a11d411) | `backup/20261227-0217-opening` |
| 10 | 以前方六格预览路线与跨门走法 | [`2dc6a660bfbb6712620c00938a92e506fbc680fb`](https://github.com/Luoluozi110/luoluo/commit/2dc6a660bfbb6712620c00938a92e506fbc680fb) | `backup/20261227-0220-route-preview` |
| 11 | 检查存档码入口 | [`c897cb1a7e54de5c9754dbf2fa010cc6cfc97ecb`](https://github.com/Luoluozi110/luoluo/commit/c897cb1a7e54de5c9754dbf2fa010cc6cfc97ecb) | `backup/20261227-0227-save-entry-test` |
| 12 | 双端共用掷骰、追加、收笔、明细与破绽提示 | [`df673df7c8d6b5dc8689867bfd51259e983e4ee7`](https://github.com/Luoluozi110/luoluo/commit/df673df7c8d6b5dc8689867bfd51259e983e4ee7) | `backup/20261227-0230-battle-commands` |
| 13 | 周小满试笔、第三回合邀请和复盘 | [`346f376b5843ad08445df88b164354239425bbbe`](https://github.com/Luoluozi110/luoluo/commit/346f376b5843ad08445df88b164354239425bbbe) | `backup/20261227-0236-practice-duel` |
| 14 | 陈砚秋和王侍郎的常态与破招表情 | [`6ca9676c9322bbfa1562b59d8478aac8ea48a833`](https://github.com/Luoluozi110/luoluo/commit/6ca9676c9322bbfa1562b59d8478aac8ea48a833) | `backup/20261227-0241-duel-portraits` |
| 15 | 配乐切换、独立音量和《落墨听花》小样 | [`9ec88299024e723e515aef0be2abecad7ca6ad15`](https://github.com/Luoluozi110/luoluo/commit/9ec88299024e723e515aef0be2abecad7ca6ad15) | `backup/20261227-0244-sound-mixer` |
| 16 | 小程序短音与文心精进 | [`97eb15105df148547109ef06ba36b685221c32e2`](https://github.com/Luoluozi110/luoluo/commit/97eb15105df148547109ef06ba36b685221c32e2) | `backup/20261227-0246-mp-sfx-talents` |
| 17 | 按完整回合续演随机序列，分开自动和手动档 | [`1edbdca9fa9d757e96af8e767f00e95e8cab7e0d`](https://github.com/Luoluozi110/luoluo/commit/1edbdca9fa9d757e96af8e767f00e95e8cab7e0d) | `backup/20261227-0254-turn-checkpoints` |
| 18 | 跨局奖励去重和导入失败回退 | [`4e85a458aa8fb285a3b4159108d6271a35fb52ee`](https://github.com/Luoluozi110/luoluo/commit/4e85a458aa8fb285a3b4159108d6271a35fb52ee) | `backup/20261227-0257-progress-safety` |
| 19 | 为还笔留笔与添油掩卷保留选择编号 | [`5acf966d580299a0c15f4352ba55d7f47e909a3e`](https://github.com/Luoluozi110/luoluo/commit/5acf966d580299a0c15f4352ba55d7f47e909a3e) | `backup/20261227-0301-echo-choices` |
| 20 | 四幅分支小景与行卷短音 | [`e4426a249dd37767bd3b130d0a45285f842f214b`](https://github.com/Luoluozi110/luoluo/commit/e4426a249dd37767bd3b130d0a45285f842f214b) | `backup/20261227-0305-story-art` |
| 21 | 按真实结算生成复盘，允许换派再来 | [`16079b3121421ed5a7a7bc09f1328fcefc350fad`](https://github.com/Luoluozi110/luoluo/commit/16079b3121421ed5a7a7bc09f1328fcefc350fad) | `backup/20261227-0308-run-recap` |
| 22 | 统一联力 8 点门槛 | [`d7330aa0d2824f0db4b0e59e9981c0659c9dcbff`](https://github.com/Luoluozi110/luoluo/commit/d7330aa0d2824f0db4b0e59e9981c0659c9dcbff) | `backup/20261227-0312-lian-threshold` |
| 23 | 明确单场殿试和心得奖励 | [`1d62545ae656f1dd6ac7da286b22300ee47678bb`](https://github.com/Luoluozi110/luoluo/commit/1d62545ae656f1dd6ac7da286b22300ee47678bb) | `backup/20261227-0319-palace-copy` |
| 24 | 校验局部配置沿用的文心引用 | [`9d781fbe81c9564856f74ab4124e61e520329770`](https://github.com/Luoluozi110/luoluo/commit/9d781fbe81c9564856f74ab4124e61e520329770) | `backup/20261227-0321-partial-talents` |
| 25 | 提供可撤销的四套本机试验方案 | [`ae36aa5babc0a51208c4d02a13fb77c28a8e46f6`](https://github.com/Luoluozi110/luoluo/commit/ae36aa5babc0a51208c4d02a13fb77c28a8e46f6) | `backup/20261227-0329-trial-packs` |
| 26 | 保存首轮平衡模拟和受控殿试数据 | [`98abe665fb79f77e7e041316ba6d2f440d5b41e1`](https://github.com/Luoluozi110/luoluo/commit/98abe665fb79f77e7e041316ba6d2f440d5b41e1) | `backup/20261227-0334-balance-study` |
| 27 | 首屏字库与缺字回退 | [`a88caae3564d117ef77497b4f395b41742c14f2a`](https://github.com/Luoluozi110/luoluo/commit/a88caae3564d117ef77497b4f395b41742c14f2a) | `backup/20261227-0337-opening-font` |
| 28 | 并行加载和按内容更新缓存 | [`dfc3293632ba363ae1599c40304d4ec677432195`](https://github.com/Luoluozi110/luoluo/commit/dfc3293632ba363ae1599c40304d4ec677432195) | `backup/20261227-0341-startup-cache` |
| 29 | 八项可选配置断网回退与恢复 | [`75ea9c02e3212b32a93d6c5c075abf5a8617bbc3`](https://github.com/Luoluozi110/luoluo/commit/75ea9c02e3212b32a93d6c5c075abf5a8617bbc3) | `backup/20261227-0344-optional-content` |
| 30 | 弹窗键盘焦点和关闭后归还 | [`344aae6ac3fd6833b1f4ea33855052c672d2c495`](https://github.com/Luoluozi110/luoluo/commit/344aae6ac3fd6833b1f4ea33855052c672d2c495) | `backup/20261227-0346-dialog-focus` |
| 31 | 编辑器发布版本与导入导出回归 | [`9055ed56e4b2c5d51e19410b825f223045dafdbb`](https://github.com/Luoluozi110/luoluo/commit/9055ed56e4b2c5d51e19410b825f223045dafdbb) | `backup/20261227-0352-editor-verify` |
| 32 | 避免入场动画移动操作按钮 | [`1949bf7118f061bda29b1d630e839b06826f0d0b`](https://github.com/Luoluozi110/luoluo/commit/1949bf7118f061bda29b1d630e839b06826f0d0b) | `backup/20261227-1031-modal-size` |
| 33 | 三派长局读档与两套配乐切后台测试 | [`66e98453ce1b6df4e4c84e1eb5792471dc69dda1`](https://github.com/Luoluozi110/luoluo/commit/66e98453ce1b6df4e4c84e1eb5792471dc69dda1) | `backup/20261227-1032-long-run-audio` |
| 34 | 统一朱砂主动作，六种尺寸检查文字对比度 | [`60134e14ca553e3cd227bd300c3e57f9b1b32ec5`](https://github.com/Luoluozi110/luoluo/commit/60134e14ca553e3cd227bd300c3e57f9b1b32ec5) | `backup/20261227-1040-seal-actions` |
| 35 | 还原三名对手的追加响应分数上限 | [`7726e94db89cefd3ebf6a4bc6b0562fe6498f15c`](https://github.com/Luoluozi110/luoluo/commit/7726e94db89cefd3ebf6a4bc6b0562fe6498f15c) | `backup/20261227-1042-npc-score-units` |
| 36 | 记录 v28 修复前后平衡对照 | [`4e9154981c4be681082ee1273900861839d3d33c`](https://github.com/Luoluozi110/luoluo/commit/4e9154981c4be681082ee1273900861839d3d33c) | `backup/20261227-1048-balance-v28` |
| 37 | 打包单文件游戏与可关闭的本地试玩记录 | [`93c5d12f8e2b98380206ec1e5e470d63493dd813`](https://github.com/Luoluozi110/luoluo/commit/93c5d12f8e2b98380206ec1e5e470d63493dd813) | `backup/20261227-1051-offline-playtest` |
| 38 | 检查旧档保留和旧规则读取 | [`a223d90b92adc34afd4b4fc911dcb40efdfe0733`](https://github.com/Luoluozi110/luoluo/commit/a223d90b92adc34afd4b4fc911dcb40efdfe0733) | `backup/20261227-1057-legacy-archive` |
| 39 | 本地试玩观察簿、去重和表格导出 | [`3d4a9ffe0221d55414aae54f137f2c18aa3ee4e8`](https://github.com/Luoluozi110/luoluo/commit/3d4a9ffe0221d55414aae54f137f2c18aa3ee4e8) | `backup/20261227-1100-observation-sheet` |
| 40 | 补齐异常提示用字，并同步字体缓存版本 | [`184bd323a6cc12cbdd36feeda20879404617ad96`](https://github.com/Luoluozi110/luoluo/commit/184bd323a6cc12cbdd36feeda20879404617ad96) | `backup/20261227-1105-opening-font-cache` |
| 41 | 六段同操作配乐盲听与表格导出 | [`944180b79c18187b945533edccf0050d9ea1d8e7`](https://github.com/Luoluozi110/luoluo/commit/944180b79c18187b945533edccf0050d9ea1d8e7) | `backup/20261227-1112-music-blind-test` |
| 42 | 问心扣费与选择一并存档，比较候选并复盘 | [`2545fe6fe274a8289714a8b99cc148d2824f4c10`](https://github.com/Luoluozi110/luoluo/commit/2545fe6fe274a8289714a8b99cc148d2824f4c10) | `backup/20261227-1121-talent-receipts` |
| 43 | 分开记录首次问心后的再试意愿和实际重试 | [`69b07c44b113973a20e44197e83be378ec9bc824`](https://github.com/Luoluozi110/luoluo/commit/69b07c44b113973a20e44197e83be378ec9bc824) | `backup/20261227-1127-inquiry-observer` |
| 44 | 校正主题曲与分层配乐的游戏混音，更新盲听与响度复测 | [`c01ce981566042296458df4e24971dac86db87d7`](https://github.com/Luoluozi110/luoluo/commit/c01ce981566042296458df4e24971dac86db87d7) | `backup/20261227-1131-mix-levels` |
