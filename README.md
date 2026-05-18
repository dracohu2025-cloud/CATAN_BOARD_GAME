# CATAN 3D Board Game

基于 Web 的 3D 卡坦岛桌游原型，支持 Master 创建房间，其他玩家通过 `gameID` 和 `ACCESS Code` 加入同一局游戏。当前实现面向最多 3 名玩家的小规模联机试玩。

## 功能

- 3D CATAN 棋盘，使用 Three.js 渲染。
- 标准基础版 19 个地形六边形格子：
  - 4 森林
  - 4 牧场
  - 4 麦田
  - 3 丘陵
  - 3 山地
  - 1 沙漠
- 使用生成图片素材作为地形纹理：`public/assets/terrain-atlas.png`。
- Master 创建游戏并获得：
  - `gameID`
  - `ACCESS Code`
- 其他玩家使用 `gameID` + `ACCESS Code` 加入。
- 房间最多 3 人。
- 开局后禁止新玩家加入，避免房间成员和游戏状态不一致。
- 核心规则：
  - 掷骰与资源生产
  - 强盗阻塞资源
  - 道路、定居点、城市建造
  - 4:1 银行交易
  - 发展卡购买
  - 骑士、最大军队
  - 最长道路
  - 10 分胜利

## 技术栈

- Vite
- TypeScript
- Three.js
- Node.js
- `ws` WebSocket 服务
- Vitest

## 本地运行

安装依赖：

```bash
npm install
```

启动前端和 WebSocket 服务：

```bash
npm run dev
```

默认地址：

- 前端：`http://localhost:5173`
- WebSocket 服务：`ws://localhost:8787`

## 多人联机流程

1. Master 打开页面，点击“创建 Master 游戏”。
2. 页面显示 `gameID` 和 `ACCESS Code`。
3. 其他玩家打开同一前端地址，输入 `gameID` 和 `ACCESS Code` 加入。
4. 至少 2 名玩家进入后，Master 可以开始游戏。

## 测试与构建

运行测试：

```bash
npm test
```

生产构建：

```bash
npm run build
```

预览构建产物：

```bash
npm run preview
```

## 部署说明

当前架构不能只靠 Vercel 完整承载多人联机，因为 Vercel Functions 不适合作为长期 WebSocket server。

推荐部署方式：

- 前端部署到 Vercel。
- `server/index.mjs` 部署到 VPS、Fly.io、Render、Railway 或其他可运行常驻 Node WebSocket 服务的平台。
- 前端配置 `VITE_WS_URL` 指向后端 WebSocket 地址，例如：

```bash
VITE_WS_URL=wss://your-catan-server.example.com
```

小范围试玩也可以把前端构建产物和 Node WebSocket 服务部署到同一台 VPS。

## 项目结构

```text
server/
  index.mjs              WebSocket 服务入口
  roomManager.mjs        房间创建、加入、人数限制

src/game/
  rules.ts               CATAN 核心规则
  types.ts               游戏状态类型
  rules.test.ts          规则测试

src/render/
  boardScene.ts          Three.js 棋盘渲染
  boardVisibility.ts     棋盘辅助视觉显示策略

src/network/
  socketClient.ts        浏览器 WebSocket 客户端

public/assets/
  terrain-atlas.png      生成的地形纹理图集
```

## 当前限制

- 房间状态保存在 Node 进程内存中，服务重启会丢失房间。
- 服务端当前负责房间和消息转发，客户端执行规则状态更新；生产化应改为服务端权威规则执行。
- 暂未实现完整玩家间交易 UI。
- 暂未实现手动初始摆放流程。
- 发展卡中的“丰收”、“垄断”、“道路建设”交互仍可继续补齐。

## 规则参考

- CATAN 官方规则页：<https://www.catan.com/understand-catan/game-rules>
- CATAN 官方规则 PDF：<https://www.catan.com/sites/default/files/2021-06/catan-family-rules-overview.pdf>
