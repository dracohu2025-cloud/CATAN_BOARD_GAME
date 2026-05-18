import "./styles.css";
import { activePlayerId, applyGameAction, createGameState, resourceTotal, scorePlayer } from "./game/rules";
import type { BuildAction, GameAction, GameState, PlayerId, Resource } from "./game/types";
import { SocketClient, type RoomPlayer, type RoomState, type ServerEvent } from "./network/socketClient";
import { BoardScene, type Selection } from "./render/boardScene";

const RESOURCES: Resource[] = ["brick", "lumber", "wool", "grain", "ore"];
const RESOURCE_NAMES: Record<Resource, string> = {
  brick: "Brick",
  lumber: "Lumber",
  wool: "Wool",
  grain: "Grain",
  ore: "Ore",
};
const COLORS = ["#d94a38", "#2f7ed8", "#2c9f5b"];

let localPlayer: RoomPlayer | null = null;
let accessCode: string | null = null;
let room: RoomState | null = null;
let gameState: GameState | null = null;
let selectedBuild: BuildAction["kind"] | "robber" | null = null;
let toastTimer: number | null = null;

const panels = {
  connection: document.querySelector<HTMLSpanElement>("#connection-status")!,
  lobby: document.querySelector<HTMLElement>("#lobby-panel")!,
  room: document.querySelector<HTMLElement>("#room-panel")!,
  turn: document.querySelector<HTMLElement>("#turn-panel")!,
  resources: document.querySelector<HTMLElement>("#resources-panel")!,
  actions: document.querySelector<HTMLElement>("#actions-panel")!,
  log: document.querySelector<HTMLElement>("#log-panel")!,
  toast: document.querySelector<HTMLElement>("#toast")!,
};

const scene = new BoardScene(document.querySelector<HTMLElement>("#board-stage")!, handleSelection);
const socket = new SocketClient(handleServerEvent);
socket.connect();

renderPanels();

document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) {
    return;
  }
  event.preventDefault();
  const data = new FormData(form);
  if (form.id === "create-form") {
    socket.createGame(String(data.get("name") || "Master"), String(data.get("color") || COLORS[0]));
  }
  if (form.id === "join-form") {
    socket.joinGame(
      String(data.get("gameId") || "").trim(),
      String(data.get("accessCode") || "").trim().toUpperCase(),
      String(data.get("name") || "Player"),
      String(data.get("color") || COLORS[1]),
    );
  }
});

document.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
  if (!button) {
    return;
  }
  const action = button.dataset.action;
  if (action === "start") sendAction({ type: "startGame", playerId: requireLocalPlayer() });
  if (action === "roll") {
    sendAction({
      type: "rollDice",
      playerId: requireLocalPlayer(),
      d1: Math.floor(Math.random() * 6) + 1,
      d2: Math.floor(Math.random() * 6) + 1,
    });
  }
  if (action === "end") sendAction({ type: "endTurn", playerId: requireLocalPlayer() });
  if (action === "buy-development") sendAction({ type: "buyDevelopment", playerId: requireLocalPlayer() });
  if (action === "play-knight") sendAction({ type: "playKnight", playerId: requireLocalPlayer() });
  if (action === "trade") tradeWithBank();
  if (action === "build-road") selectBuild("road");
  if (action === "build-settlement") selectBuild("settlement");
  if (action === "build-city") selectBuild("city");
  if (action === "move-robber") selectBuild("robber");
});

function handleServerEvent(event: ServerEvent): void {
  if (event.type === "connected") {
    panels.connection.textContent = "已连接";
    return;
  }
  if (event.type === "error") {
    showToast(event.message);
    panels.connection.textContent = "需重连";
    return;
  }
  if (event.type === "created" || event.type === "joined") {
    localPlayer = event.player;
    accessCode = event.accessCode;
    room = event.state;
    gameState = deriveState(event.state);
    panels.connection.textContent = "房间中";
    selectedBuild = null;
    renderPanels();
    renderBoard();
    return;
  }
  if (event.type === "room") {
    room = event.room;
    if (!gameState || !event.room.snapshot || event.room.snapshot.turn >= gameState.turn) {
      gameState = deriveState(event.room);
    }
    renderPanels();
    renderBoard();
    return;
  }
  if (event.type === "gameAction") {
    if (!gameState) {
      return;
    }
    const result = applyGameAction(gameState, event.action);
    if (!result.ok && event.actorPlayerId === localPlayer?.id) {
      showToast(result.message);
    }
    if (result.ok) {
      selectedBuild = null;
      if (localPlayer?.isMaster) {
        socket.syncState(gameState);
      }
    }
    renderPanels();
    renderBoard();
  }
}

function deriveState(nextRoom: RoomState): GameState {
  if (nextRoom.snapshot) {
    return nextRoom.snapshot;
  }
  return createGameState(nextRoom.players, nextRoom.gameId);
}

function requireLocalPlayer(): PlayerId {
  if (!localPlayer) {
    throw new Error("Join a game first.");
  }
  return localPlayer.id;
}

function isLocalTurn(): boolean {
  return Boolean(gameState && localPlayer && activePlayerId(gameState) === localPlayer.id);
}

function sendAction(action: GameAction): void {
  if (!localPlayer || !room) {
    showToast("请先创建或加入游戏。");
    return;
  }
  socket.sendAction(action);
}

function selectBuild(kind: BuildAction["kind"] | "robber"): void {
  selectedBuild = selectedBuild === kind ? null : kind;
  renderPanels();
  renderBoard();
}

function handleSelection(selection: Selection): void {
  if (!gameState || !localPlayer) {
    return;
  }
  if (gameState.phase === "moveRobber" && selection.kind === "hex") {
    sendAction({ type: "moveRobber", playerId: localPlayer.id, hexId: selection.id });
    return;
  }
  if (!isLocalTurn() || gameState.phase !== "build") {
    return;
  }
  if (selectedBuild === "road" && selection.kind === "edge") {
    sendAction({ type: "build", playerId: localPlayer.id, build: { kind: "road", edgeId: selection.id } });
  }
  if (selectedBuild === "settlement" && selection.kind === "node") {
    sendAction({ type: "build", playerId: localPlayer.id, build: { kind: "settlement", nodeId: selection.id } });
  }
  if (selectedBuild === "city" && selection.kind === "node") {
    sendAction({ type: "build", playerId: localPlayer.id, build: { kind: "city", nodeId: selection.id } });
  }
  if (selectedBuild === "robber" && selection.kind === "hex") {
    sendAction({ type: "moveRobber", playerId: localPlayer.id, hexId: selection.id });
  }
}

function tradeWithBank(): void {
  const give = document.querySelector<HTMLSelectElement>("#trade-give")?.value as Resource | undefined;
  const receive = document.querySelector<HTMLSelectElement>("#trade-receive")?.value as Resource | undefined;
  if (!give || !receive) {
    return;
  }
  sendAction({ type: "bankTrade", playerId: requireLocalPlayer(), give, receive });
}

function renderBoard(): void {
  if (gameState) {
    scene.draw(gameState, selectedBuild);
  }
}

function renderPanels(): void {
  renderLobby();
  renderRoom();
  renderTurn();
  renderResources();
  renderActions();
  renderLog();
  window.render_game_to_text = renderGameToText;
  window.advanceTime = (ms: number) => scene.tick(ms);
}

function renderLobby(): void {
  if (localPlayer) {
    panels.lobby.innerHTML = "";
    return;
  }
  panels.lobby.innerHTML = `
    <h2>开局或接入</h2>
    <form id="create-form" class="form-grid">
      <label>名称<input name="name" value="Master" maxlength="18" /></label>
      <label>颜色<input name="color" type="color" value="${COLORS[0]}" /></label>
      <button class="wide" type="submit">创建 Master 游戏</button>
    </form>
    <div class="divider"></div>
    <form id="join-form" class="form-grid">
      <label>GameID<input name="gameId" placeholder="GAME-..." autocomplete="off" /></label>
      <label>ACCESS<input name="accessCode" maxlength="6" placeholder="ABC123" autocomplete="off" /></label>
      <label>名称<input name="name" value="Player" maxlength="18" /></label>
      <label>颜色<input name="color" type="color" value="${COLORS[1]}" /></label>
      <button class="wide" type="submit">加入游戏</button>
    </form>
  `;
}

function renderRoom(): void {
  if (!room || !localPlayer) {
    panels.room.innerHTML = "";
    return;
  }
  const players = room.players
    .map(
      (player) => `
        <div class="player-row">
          <div class="player-name">
            <span class="swatch" style="background:${player.color}"></span>
            <span>${escapeHtml(player.name)}</span>
          </div>
          <span class="muted">${player.isMaster ? "Master" : `${scoreFor(player.id)} VP`}</span>
        </div>
      `,
    )
    .join("");
  panels.room.innerHTML = `
    <h2>房间</h2>
    <div class="room-code">
      <span class="muted">GameID</span>
      <strong>${room.gameId}</strong>
      <span class="muted">ACCESS Code</span>
      <strong>${accessCode ?? "******"}</strong>
    </div>
    <div class="divider"></div>
    <div class="players">${players}</div>
  `;
}

function renderTurn(): void {
  if (!gameState || !room) {
    panels.turn.innerHTML = "";
    return;
  }
  const activeId = activePlayerId(gameState);
  const active = room.players.find((player) => player.id === activeId);
  const roll = gameState.lastRoll ? `${gameState.lastRoll.d1} + ${gameState.lastRoll.d2} = ${gameState.lastRoll.total}` : "未掷骰";
  panels.turn.innerHTML = `
    <h2>回合</h2>
    <div class="player-row">
      <span>${gameState.phase === "lobby" ? "等待开始" : escapeHtml(active?.name ?? "Unknown")}</span>
      <span class="pill">${phaseText(gameState.phase)}</span>
    </div>
    <div class="player-row">
      <span>骰子</span>
      <span>${roll}</span>
    </div>
    ${gameState.winnerId ? `<div class="player-row"><strong>胜利</strong><strong>${escapeHtml(gameState.players[gameState.winnerId].name)}</strong></div>` : ""}
  `;
}

function renderResources(): void {
  if (!gameState || !localPlayer) {
    panels.resources.innerHTML = "";
    return;
  }
  const player = gameState.players[localPlayer.id];
  const rows = RESOURCES.map(
    (resource) => `
      <div class="resource-row">
        <span>${RESOURCE_NAMES[resource]}</span>
        <strong>${player.resources[resource]}</strong>
      </div>
    `,
  ).join("");
  panels.resources.innerHTML = `
    <h2>资源</h2>
    <div class="resources">${rows}</div>
    <div class="resource-row"><span>合计</span><strong>${resourceTotal(player.resources)}</strong></div>
  `;
}

function renderActions(): void {
  if (!gameState || !localPlayer || !room) {
    panels.actions.innerHTML = "";
    return;
  }
  const canStart = localPlayer.isMaster && gameState.phase === "lobby" && room.players.length >= 2;
  const canRoll = isLocalTurn() && gameState.phase === "roll";
  const canBuild = isLocalTurn() && gameState.phase === "build";
  const canMoveRobber = gameState.phase === "moveRobber" && gameState.pendingRobber?.playerId === localPlayer.id;
  panels.actions.innerHTML = `
    <h2>操作</h2>
    <div class="control-grid">
      <button data-action="start" ${canStart ? "" : "disabled"}>开始游戏</button>
      <button data-action="roll" ${canRoll ? "" : "disabled"}>掷骰</button>
      <button data-action="build-road" ${canBuild ? "" : "disabled"}>${selectedBuild === "road" ? "取消道路" : "道路"}</button>
      <button data-action="build-settlement" ${canBuild ? "" : "disabled"}>${selectedBuild === "settlement" ? "取消定居点" : "定居点"}</button>
      <button data-action="build-city" ${canBuild ? "" : "disabled"}>${selectedBuild === "city" ? "取消城市" : "城市"}</button>
      <button data-action="buy-development" ${canBuild ? "" : "disabled"}>发展卡</button>
      <button data-action="play-knight" ${canBuild ? "" : "disabled"}>骑士</button>
      <button data-action="move-robber" ${canMoveRobber ? "" : "disabled"}>${selectedBuild === "robber" ? "取消强盗" : "移动强盗"}</button>
      <label>付出<select id="trade-give">${resourceOptions()}</select></label>
      <label>获得<select id="trade-receive">${resourceOptions("grain")}</select></label>
      <button data-action="trade" ${canBuild ? "" : "disabled"}>4:1 银行交易</button>
      <button data-action="end" ${canBuild ? "" : "disabled"}>结束回合</button>
    </div>
  `;
}

function renderLog(): void {
  if (!gameState) {
    panels.log.innerHTML = "";
    return;
  }
  panels.log.innerHTML = `
    <h2>记录</h2>
    <div class="log">
      ${gameState.log.map((entry) => `<div class="log-row">${escapeHtml(entry)}</div>`).join("")}
    </div>
  `;
}

function resourceOptions(selected: Resource = "brick"): string {
  return RESOURCES.map(
    (resource) => `<option value="${resource}" ${resource === selected ? "selected" : ""}>${RESOURCE_NAMES[resource]}</option>`,
  ).join("");
}

function scoreFor(playerId: PlayerId): string {
  return gameState ? String(scorePlayer(gameState, playerId)) : "0";
}

function phaseText(phase: GameState["phase"]): string {
  if (phase === "lobby") return "大厅";
  if (phase === "roll") return "掷骰";
  if (phase === "build") return "建造";
  if (phase === "moveRobber") return "强盗";
  return "结束";
}

function showToast(message: string): void {
  panels.toast.textContent = message;
  panels.toast.dataset.visible = "true";
  if (toastTimer) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    panels.toast.dataset.visible = "false";
  }, 3200);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return entities[char];
  });
}

function renderGameToText(): string {
  if (!gameState || !room) {
    return JSON.stringify({ mode: "lobby", connected: Boolean(localPlayer) });
  }
  return JSON.stringify({
    coordinateSystem: "Board coordinates use x/z on the tabletop plane; y is vertical.",
    gameId: room.gameId,
    localPlayerId: localPlayer?.id ?? null,
    phase: gameState.phase,
    activePlayerId: activePlayerId(gameState),
    selectedBuild,
    lastRoll: gameState.lastRoll,
    robberHexId: gameState.robberHexId,
    winnerId: gameState.winnerId,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      victoryPoints: scorePlayer(gameState!, player.id),
      resources: gameState!.players[player.id]?.resources ?? null,
    })),
    visibleBoard: {
      hexes: gameState.board.hexes.map((hex) => ({
        id: hex.id,
        terrain: hex.terrain,
        number: hex.number,
        x: hex.x,
        z: hex.z,
      })),
      buildings: gameState.buildings,
      roads: gameState.roads,
    },
  });
}

declare global {
  interface Window {
    render_game_to_text: () => string;
    advanceTime: (ms: number) => void;
  }
}
