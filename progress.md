Original prompt: 请调研卡坦岛（CATAN_BOARD_GAME）的游戏规则，并制作一个基于Web的3D版本的卡坦岛游戏出来，允许最多三个人一起玩（其中有一个玩家是Master，Master可以发起一局游戏，每个游戏有自己的gameID；由Master生成ACCESS Code发给其他玩家，其他玩家用ACCESS Code并访问特定gameID来接入游戏）～ 游戏图片素材请使用你自带的generate_image的能力完成. 如果依然有不确定的问题，请随时和我讨论确认！

## Progress

- 2026-05-18: 仓库为空，仅有 `.git` 与 `.spec-workflow`。决定实现 Vite + Three.js 前端、Node `ws` 房间服务、规则内核测试。
- 2026-05-18: 规则调研参考 CATAN 官方规则概览与 FAQ；实现会采用基础版核心机制，并用生成图片作为地形纹理素材。
- 2026-05-18: 已先写规则/房间测试并确认 RED；随后实现规则内核与房间管理，`npm test` 通过 6 个测试。
- 2026-05-18: 已用内置 image generation 生成 `public/assets/terrain-atlas.png`，用于森林、丘陵、牧场、麦田、山地、沙漠六类地形。
- 2026-05-18: 已实现 Three.js 3D 棋盘、房间 UI、WebSocket 消息转发、建造/交易/掷骰/强盗操作入口；`npm test` 和 `npm run build` 均通过，构建有 Three.js chunk 大小提示但不影响产物。
- 2026-05-18: Playwright 双页面验证通过：Master 创建房间，第二玩家使用 GameID/ACCESS Code 加入，Master 开始游戏并掷骰后，第二玩家页面同步到建造阶段。
- 2026-05-18: 补充开局后拒绝新玩家加入的测试并修复，避免快照和房间成员不一致。
- 2026-05-18: `develop-web-game` Playwright 脚本重新验证截图与 `render_game_to_text`，无页面 console error，截图位于 `output/web-game/shot-1.png`。

## TODO

- 可选后续：补完整玩家间交易 UI、手动初始摆放、发展卡进阶效果（丰收/垄断/道路建设）的交互。
