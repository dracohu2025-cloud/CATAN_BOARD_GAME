import type {
  Board,
  BoardEdge,
  BoardNode,
  BuildAction,
  Building,
  DevelopmentCard,
  EdgeId,
  GameAction,
  GameState,
  HexId,
  HexTile,
  NodeId,
  PlayerId,
  PlayerSetup,
  PlayerState,
  Resource,
  ResourceBag,
  RuleResult,
  Terrain,
} from "./types";

const RESOURCES: Resource[] = ["brick", "lumber", "wool", "grain", "ore"];
const HEX_SIZE = 1;

export const TERRAIN_RESOURCE: Record<Terrain, Resource | null> = {
  forest: "lumber",
  hill: "brick",
  pasture: "wool",
  field: "grain",
  mountain: "ore",
  desert: null,
};

export const BUILD_COSTS = {
  road: { brick: 1, lumber: 1, wool: 0, grain: 0, ore: 0 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1, ore: 0 },
  city: { brick: 0, lumber: 0, wool: 0, grain: 2, ore: 3 },
  development: { brick: 0, lumber: 0, wool: 1, grain: 1, ore: 1 },
} satisfies Record<string, ResourceBag>;

const EMPTY_BAG: ResourceBag = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };

function createBag(value = 0): ResourceBag {
  return { brick: value, lumber: value, wool: value, grain: value, ore: value };
}

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function randomFromSeed(seed: string) {
  let value = hashSeed(seed) || 1;
  return () => {
    value = Math.imul(value ^ (value >>> 15), 1 | value);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], seed: string): T[] {
  const random = randomFromSeed(seed);
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function roundedKey(x: number, z: number): string {
  return `${Math.round(x * 1000)}:${Math.round(z * 1000)}`;
}

function axialCenter(q: number, r: number) {
  return {
    x: HEX_SIZE * 1.5 * q,
    z: HEX_SIZE * Math.sqrt(3) * (r + q / 2),
  };
}

function corner(center: { x: number; z: number }, index: number) {
  const angle = (Math.PI / 180) * (60 * index + 30);
  return {
    x: center.x + HEX_SIZE * Math.cos(angle),
    z: center.z + HEX_SIZE * Math.sin(angle),
  };
}

function sortedPair(a: NodeId, b: NodeId): [NodeId, NodeId] {
  return a < b ? [a, b] : [b, a];
}

function edgeKey(a: NodeId, b: NodeId): string {
  const [first, second] = sortedPair(a, b);
  return `${first}|${second}`;
}

export function createBoard(seed: string): Board {
  const terrains = shuffle<Terrain>(
    [
      "forest",
      "forest",
      "forest",
      "forest",
      "hill",
      "hill",
      "hill",
      "pasture",
      "pasture",
      "pasture",
      "pasture",
      "field",
      "field",
      "field",
      "field",
      "mountain",
      "mountain",
      "mountain",
      "desert",
    ],
    `${seed}:terrain`,
  );
  const numbers = shuffle([2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12], `${seed}:numbers`);
  const coords: Array<{ q: number; r: number }> = [];

  for (let q = -2; q <= 2; q += 1) {
    for (let r = -2; r <= 2; r += 1) {
      const s = -q - r;
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) <= 2) {
        coords.push({ q, r });
      }
    }
  }

  coords.sort((a, b) => a.r - b.r || a.q - b.q);

  const hexes: HexTile[] = coords.map((coord, index) => {
    const terrain = terrains[index];
    const center = axialCenter(coord.q, coord.r);
    return {
      id: `hex-${index}`,
      q: coord.q,
      r: coord.r,
      x: center.x,
      z: center.z,
      terrain,
      resource: TERRAIN_RESOURCE[terrain],
      number: terrain === "desert" ? null : numbers.shift() ?? null,
    };
  });

  const nodeByKey = new Map<string, BoardNode>();
  const edgeByKeyMap = new Map<string, BoardEdge>();

  for (const hex of hexes) {
    const center = { x: hex.x, z: hex.z };
    const cornerIds: NodeId[] = [];

    for (let index = 0; index < 6; index += 1) {
      const point = corner(center, index);
      const key = roundedKey(point.x, point.z);
      let node = nodeByKey.get(key);
      if (!node) {
        node = {
          id: `node-${nodeByKey.size}`,
          x: Number(point.x.toFixed(4)),
          z: Number(point.z.toFixed(4)),
          hexIds: [],
          edgeIds: [],
        };
        nodeByKey.set(key, node);
      }
      if (!node.hexIds.includes(hex.id)) {
        node.hexIds.push(hex.id);
      }
      cornerIds.push(node.id);
    }

    for (let index = 0; index < 6; index += 1) {
      const [a, b] = sortedPair(cornerIds[index], cornerIds[(index + 1) % 6]);
      const key = edgeKey(a, b);
      let edge = edgeByKeyMap.get(key);
      const first = [...nodeByKey.values()].find((node) => node.id === a)!;
      const second = [...nodeByKey.values()].find((node) => node.id === b)!;

      if (!edge) {
        edge = {
          id: `edge-${edgeByKeyMap.size}`,
          nodeIds: [a, b],
          x: Number(((first.x + second.x) / 2).toFixed(4)),
          z: Number(((first.z + second.z) / 2).toFixed(4)),
          angle: Math.atan2(second.z - first.z, second.x - first.x),
          hexIds: [],
        };
        edgeByKeyMap.set(key, edge);
        first.edgeIds.push(edge.id);
        second.edgeIds.push(edge.id);
      }
      if (!edge.hexIds.includes(hex.id)) {
        edge.hexIds.push(hex.id);
      }
    }
  }

  return {
    hexes,
    nodes: [...nodeByKey.values()],
    edges: [...edgeByKeyMap.values()],
  };
}

function createPlayer(setup: PlayerSetup): PlayerState {
  return {
    ...setup,
    resources: createBag(0),
    development: {
      hand: [],
      victoryPoints: 0,
      knightsPlayed: 0,
    },
    specialCards: {
      longestRoad: false,
      largestArmy: false,
    },
    pieces: {
      roads: 15,
      settlements: 5,
      cities: 4,
    },
  };
}

function developmentDeck(seed: string): DevelopmentCard[] {
  return shuffle<DevelopmentCard>(
    [
      ...Array<DevelopmentCard>(14).fill("knight"),
      ...Array<DevelopmentCard>(2).fill("roadBuilding"),
      ...Array<DevelopmentCard>(2).fill("yearOfPlenty"),
      ...Array<DevelopmentCard>(2).fill("monopoly"),
      ...Array<DevelopmentCard>(5).fill("victoryPoint"),
    ],
    `${seed}:development`,
  );
}

function adjacentNodeIds(board: Board, nodeId: NodeId): NodeId[] {
  const node = board.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) {
    return [];
  }
  return node.edgeIds
    .map((edgeId) => board.edges.find((edge) => edge.id === edgeId))
    .filter((edge): edge is BoardEdge => Boolean(edge))
    .map((edge) => (edge.nodeIds[0] === nodeId ? edge.nodeIds[1] : edge.nodeIds[0]));
}

function canPlaceSettlementAt(state: GameState, nodeId: NodeId): boolean {
  if (state.buildings[nodeId]) {
    return false;
  }
  return adjacentNodeIds(state.board, nodeId).every((adjacentId) => !state.buildings[adjacentId]);
}

function hasOwnRoadAtNode(state: GameState, playerId: PlayerId, nodeId: NodeId): boolean {
  const node = state.board.nodes.find((candidate) => candidate.id === nodeId);
  return Boolean(node?.edgeIds.some((edgeId) => state.roads[edgeId]?.ownerId === playerId));
}

function roadConnects(state: GameState, playerId: PlayerId, edge: BoardEdge): boolean {
  return edge.nodeIds.some((nodeId) => {
    const building = state.buildings[nodeId];
    if (building?.ownerId === playerId) {
      return true;
    }

    const node = state.board.nodes.find((candidate) => candidate.id === nodeId);
    return Boolean(node?.edgeIds.some((edgeId) => edgeId !== edge.id && state.roads[edgeId]?.ownerId === playerId));
  });
}

function hasResources(player: PlayerState, cost: ResourceBag): boolean {
  return RESOURCES.every((resource) => player.resources[resource] >= cost[resource]);
}

function spend(player: PlayerState, cost: ResourceBag): void {
  for (const resource of RESOURCES) {
    player.resources[resource] -= cost[resource];
  }
}

function addResource(player: PlayerState, resource: Resource, amount: number): void {
  player.resources[resource] += amount;
}

function pushLog(state: GameState, message: string): void {
  state.log.unshift(message);
  state.log = state.log.slice(0, 8);
}

function initialPlacement(state: GameState): void {
  const sortedNodes = [...state.board.nodes].sort((a, b) => {
    const aScore = Math.abs(a.x) + Math.abs(a.z);
    const bScore = Math.abs(b.x) + Math.abs(b.z);
    return bScore - aScore || a.id.localeCompare(b.id);
  });

  for (let round = 0; round < 2; round += 1) {
    for (const playerId of state.playerOrder) {
      const node = sortedNodes.find((candidate) => canPlaceSettlementAt(state, candidate.id));
      if (!node) {
        continue;
      }
      state.buildings[node.id] = { ownerId: playerId, kind: "settlement" };
      state.players[playerId].pieces.settlements -= 1;

      const roadEdge = state.board.edges.find((edge) => edge.nodeIds.includes(node.id) && !state.roads[edge.id]);
      if (roadEdge) {
        state.roads[roadEdge.id] = { ownerId: playerId };
        state.players[playerId].pieces.roads -= 1;
      }
    }
  }
}

export function createGameState(players: PlayerSetup[], seed = "default"): GameState {
  if (players.length < 1 || players.length > 3) {
    throw new Error("CATAN 3D supports 1 to 3 players in this implementation.");
  }

  const board = createBoard(seed);
  const desert = board.hexes.find((hex) => hex.terrain === "desert");
  if (!desert) {
    throw new Error("Generated board is missing the desert.");
  }

  const state: GameState = {
    id: `state-${seed}`,
    seed,
    board,
    players: Object.fromEntries(players.map((setup) => [setup.id, createPlayer(setup)])),
    playerOrder: players.map((setup) => setup.id),
    activePlayerIndex: 0,
    turn: 0,
    phase: "lobby",
    started: false,
    robberHexId: desert.id,
    buildings: {},
    roads: {},
    developmentDeck: developmentDeck(seed),
    lastRoll: null,
    winnerId: null,
    longestRoad: { ownerId: null, length: 0 },
    largestArmy: { ownerId: null, knights: 0 },
    pendingRobber: null,
    log: ["Waiting for the Master to start the game."],
  };

  initialPlacement(state);
  updateLongestRoad(state);
  return state;
}

export function activePlayerId(state: GameState): PlayerId {
  return state.playerOrder[state.activePlayerIndex];
}

export function produceResources(state: GameState, roll: number): void {
  for (const hex of state.board.hexes) {
    if (hex.number !== roll || !hex.resource || hex.id === state.robberHexId) {
      continue;
    }

    const nodes = state.board.nodes.filter((node) => node.hexIds.includes(hex.id));
    for (const node of nodes) {
      const building = state.buildings[node.id];
      if (!building) {
        continue;
      }
      addResource(state.players[building.ownerId], hex.resource, building.kind === "city" ? 2 : 1);
    }
  }
}

export function applyBuild(state: GameState, playerId: PlayerId, build: BuildAction): RuleResult {
  const player = state.players[playerId];
  if (!player) {
    return { ok: false, message: "Unknown player." };
  }

  if (build.kind === "road") {
    const edge = state.board.edges.find((candidate) => candidate.id === build.edgeId);
    if (!edge || state.roads[build.edgeId]) {
      return { ok: false, message: "Road edge is not available." };
    }
    if (player.pieces.roads < 1) {
      return { ok: false, message: "No roads left in supply." };
    }
    if (!roadConnects(state, playerId, edge)) {
      return { ok: false, message: "Road must connect to your network." };
    }
    if (!hasResources(player, BUILD_COSTS.road)) {
      return { ok: false, message: "Not enough resources for a road." };
    }
    spend(player, BUILD_COSTS.road);
    state.roads[edge.id] = { ownerId: playerId };
    player.pieces.roads -= 1;
    updateLongestRoad(state);
    pushLog(state, `${player.name} built a road.`);
    return { ok: true, message: "Road built." };
  }

  if (build.kind === "settlement") {
    const node = state.board.nodes.find((candidate) => candidate.id === build.nodeId);
    if (!node || !canPlaceSettlementAt(state, node.id)) {
      return { ok: false, message: "Settlement violates the distance rule." };
    }
    if (player.pieces.settlements < 1) {
      return { ok: false, message: "No settlements left in supply." };
    }
    if (!hasOwnRoadAtNode(state, playerId, node.id)) {
      return { ok: false, message: "Settlement must connect to your road." };
    }
    if (!hasResources(player, BUILD_COSTS.settlement)) {
      return { ok: false, message: "Not enough resources for a settlement." };
    }
    spend(player, BUILD_COSTS.settlement);
    state.buildings[node.id] = { ownerId: playerId, kind: "settlement" };
    player.pieces.settlements -= 1;
    checkWinner(state, playerId);
    pushLog(state, `${player.name} built a settlement.`);
    return { ok: true, message: "Settlement built." };
  }

  if (build.kind === "city") {
    const building = state.buildings[build.nodeId];
    if (!building || building.ownerId !== playerId || building.kind !== "settlement") {
      return { ok: false, message: "City must upgrade your settlement." };
    }
    if (player.pieces.cities < 1) {
      return { ok: false, message: "No cities left in supply." };
    }
    if (!hasResources(player, BUILD_COSTS.city)) {
      return { ok: false, message: "Not enough resources for a city." };
    }
    spend(player, BUILD_COSTS.city);
    state.buildings[build.nodeId] = { ownerId: playerId, kind: "city" };
    player.pieces.cities -= 1;
    player.pieces.settlements += 1;
    checkWinner(state, playerId);
    pushLog(state, `${player.name} upgraded a city.`);
    return { ok: true, message: "City built." };
  }

  return buyDevelopment(state, playerId);
}

export function scorePlayer(state: GameState, playerId: PlayerId): number {
  const player = state.players[playerId];
  if (!player) {
    return 0;
  }

  const buildingPoints = Object.values(state.buildings)
    .filter((building) => building.ownerId === playerId)
    .reduce((sum, building) => sum + (building.kind === "city" ? 2 : 1), 0);

  return (
    buildingPoints +
    player.development.victoryPoints +
    (player.specialCards.longestRoad ? 2 : 0) +
    (player.specialCards.largestArmy ? 2 : 0)
  );
}

function checkWinner(state: GameState, playerId: PlayerId): void {
  if (state.winnerId) {
    return;
  }
  if (playerId === activePlayerId(state) && scorePlayer(state, playerId) >= 10) {
    state.winnerId = playerId;
    state.phase = "ended";
    pushLog(state, `${state.players[playerId].name} reached 10 victory points.`);
  }
}

function roadGraph(state: GameState, playerId: PlayerId) {
  const byNode = new Map<NodeId, Array<{ edgeId: EdgeId; next: NodeId }>>();
  for (const edge of state.board.edges) {
    if (state.roads[edge.id]?.ownerId !== playerId) {
      continue;
    }
    const [a, b] = edge.nodeIds;
    byNode.set(a, [...(byNode.get(a) ?? []), { edgeId: edge.id, next: b }]);
    byNode.set(b, [...(byNode.get(b) ?? []), { edgeId: edge.id, next: a }]);
  }
  return byNode;
}

function longestRoadLength(state: GameState, playerId: PlayerId): number {
  const graph = roadGraph(state, playerId);
  let best = 0;

  const walk = (nodeId: NodeId, usedEdges: Set<EdgeId>, length: number) => {
    best = Math.max(best, length);
    for (const next of graph.get(nodeId) ?? []) {
      if (usedEdges.has(next.edgeId)) {
        continue;
      }
      const building = state.buildings[next.next];
      if (building && building.ownerId !== playerId && length > 0) {
        best = Math.max(best, length + 1);
        continue;
      }
      usedEdges.add(next.edgeId);
      walk(next.next, usedEdges, length + 1);
      usedEdges.delete(next.edgeId);
    }
  };

  for (const nodeId of graph.keys()) {
    walk(nodeId, new Set(), 0);
  }

  return best;
}

export function updateLongestRoad(state: GameState): void {
  let ownerId: PlayerId | null = state.longestRoad.ownerId;
  let length = ownerId ? longestRoadLength(state, ownerId) : 0;

  for (const playerId of state.playerOrder) {
    const candidateLength = longestRoadLength(state, playerId);
    if (candidateLength >= 5 && candidateLength > length) {
      ownerId = playerId;
      length = candidateLength;
    }
  }

  state.longestRoad = { ownerId, length };
  for (const player of Object.values(state.players)) {
    player.specialCards.longestRoad = player.id === ownerId;
  }
}

function updateLargestArmy(state: GameState): void {
  let ownerId: PlayerId | null = state.largestArmy.ownerId;
  let knights = ownerId ? state.players[ownerId]?.development.knightsPlayed ?? 0 : 0;

  for (const playerId of state.playerOrder) {
    const candidate = state.players[playerId].development.knightsPlayed;
    if (candidate >= 3 && candidate > knights) {
      ownerId = playerId;
      knights = candidate;
    }
  }

  state.largestArmy = { ownerId, knights };
  for (const player of Object.values(state.players)) {
    player.specialCards.largestArmy = player.id === ownerId;
  }
}

function buyDevelopment(state: GameState, playerId: PlayerId): RuleResult {
  const player = state.players[playerId];
  if (!player) {
    return { ok: false, message: "Unknown player." };
  }
  if (!hasResources(player, BUILD_COSTS.development)) {
    return { ok: false, message: "Not enough resources for a development card." };
  }
  const card = state.developmentDeck.shift();
  if (!card) {
    return { ok: false, message: "Development deck is empty." };
  }
  spend(player, BUILD_COSTS.development);
  if (card === "victoryPoint") {
    player.development.victoryPoints += 1;
    checkWinner(state, playerId);
  } else {
    player.development.hand.push({ card, boughtTurn: state.turn });
  }
  pushLog(state, `${player.name} bought a development card.`);
  return { ok: true, message: "Development card bought." };
}

function discardOverLimit(state: GameState): void {
  for (const player of Object.values(state.players)) {
    const total = RESOURCES.reduce((sum, resource) => sum + player.resources[resource], 0);
    if (total <= 7) {
      continue;
    }
    let toDiscard = Math.floor(total / 2);
    for (const resource of RESOURCES) {
      const amount = Math.min(player.resources[resource], toDiscard);
      player.resources[resource] -= amount;
      toDiscard -= amount;
      if (toDiscard === 0) {
        break;
      }
    }
  }
}

function stealFromRobberHex(state: GameState, playerId: PlayerId, hexId: HexId): void {
  const victimIds = state.board.nodes
    .filter((node) => node.hexIds.includes(hexId))
    .map((node) => state.buildings[node.id])
    .filter((building): building is Building => Boolean(building) && building.ownerId !== playerId)
    .map((building) => building.ownerId);
  const victimId = [...new Set(victimIds)].find((id) =>
    RESOURCES.some((resource) => state.players[id].resources[resource] > 0),
  );

  if (!victimId) {
    return;
  }

  const victim = state.players[victimId];
  const stolen = RESOURCES.find((resource) => victim.resources[resource] > 0);
  if (!stolen) {
    return;
  }

  victim.resources[stolen] -= 1;
  state.players[playerId].resources[stolen] += 1;
  pushLog(state, `${state.players[playerId].name} stole 1 ${stolen}.`);
}

export function applyGameAction(state: GameState, action: GameAction): RuleResult {
  const player = state.players[action.playerId];
  if (!player) {
    return { ok: false, message: "Unknown player." };
  }
  if (state.phase === "ended") {
    return { ok: false, message: "Game has ended." };
  }

  if (action.type === "startGame") {
    if (!player.isMaster) {
      return { ok: false, message: "Only the Master can start the game." };
    }
    if (state.playerOrder.length < 2) {
      return { ok: false, message: "At least two players are required." };
    }
    state.started = true;
    state.phase = "roll";
    state.activePlayerIndex = 0;
    pushLog(state, "Game started.");
    return { ok: true, message: "Game started." };
  }

  if (action.playerId !== activePlayerId(state) && action.type !== "moveRobber") {
    return { ok: false, message: "It is not your turn." };
  }

  if (action.type === "rollDice") {
    if (state.phase !== "roll") {
      return { ok: false, message: "Dice can only be rolled at the start of a turn." };
    }
    const d1 = action.d1 ?? Math.floor(Math.random() * 6) + 1;
    const d2 = action.d2 ?? Math.floor(Math.random() * 6) + 1;
    const total = d1 + d2;
    state.lastRoll = { d1, d2, total };
    if (total === 7) {
      discardOverLimit(state);
      state.pendingRobber = { playerId: action.playerId, source: "roll" };
      state.phase = "moveRobber";
      pushLog(state, `${player.name} rolled 7 and must move the robber.`);
    } else {
      produceResources(state, total);
      state.phase = "build";
      pushLog(state, `${player.name} rolled ${total}.`);
    }
    return { ok: true, message: `Rolled ${total}.` };
  }

  if (action.type === "build") {
    if (state.phase !== "build") {
      return { ok: false, message: "Build during the build phase." };
    }
    const result = applyBuild(state, action.playerId, action.build);
    checkWinner(state, action.playerId);
    return result;
  }

  if (action.type === "buyDevelopment") {
    if (state.phase !== "build") {
      return { ok: false, message: "Buy development during the build phase." };
    }
    return buyDevelopment(state, action.playerId);
  }

  if (action.type === "bankTrade") {
    if (state.phase !== "build") {
      return { ok: false, message: "Trade during the build phase." };
    }
    if (action.give === action.receive) {
      return { ok: false, message: "Choose different resources." };
    }
    if (player.resources[action.give] < 4) {
      return { ok: false, message: "A bank trade requires four matching resources." };
    }
    player.resources[action.give] -= 4;
    player.resources[action.receive] += 1;
    pushLog(state, `${player.name} traded with the bank.`);
    return { ok: true, message: "Bank trade complete." };
  }

  if (action.type === "playKnight") {
    const index = player.development.hand.findIndex((entry) => entry.card === "knight" && entry.boughtTurn < state.turn);
    if (index === -1) {
      return { ok: false, message: "No eligible knight card." };
    }
    player.development.hand.splice(index, 1);
    player.development.knightsPlayed += 1;
    updateLargestArmy(state);
    state.pendingRobber = { playerId: action.playerId, source: "knight" };
    state.phase = "moveRobber";
    pushLog(state, `${player.name} played a knight.`);
    return { ok: true, message: "Move the robber." };
  }

  if (action.type === "moveRobber") {
    if (state.phase !== "moveRobber" || state.pendingRobber?.playerId !== action.playerId) {
      return { ok: false, message: "This player is not moving the robber." };
    }
    if (action.hexId === state.robberHexId || !state.board.hexes.some((hex) => hex.id === action.hexId)) {
      return { ok: false, message: "Robber must move to a different hex." };
    }
    state.robberHexId = action.hexId;
    stealFromRobberHex(state, action.playerId, action.hexId);
    state.phase = "build";
    state.pendingRobber = null;
    pushLog(state, `${player.name} moved the robber.`);
    return { ok: true, message: "Robber moved." };
  }

  if (action.type === "endTurn") {
    if (state.phase !== "build") {
      return { ok: false, message: "End the turn after rolling and building." };
    }
    checkWinner(state, action.playerId);
    if (!state.winnerId) {
      state.activePlayerIndex = (state.activePlayerIndex + 1) % state.playerOrder.length;
      state.turn += 1;
      state.phase = "roll";
      state.lastRoll = null;
      pushLog(state, `${state.players[activePlayerId(state)].name}'s turn.`);
    }
    return { ok: true, message: "Turn ended." };
  }

  return { ok: false, message: "Unsupported action." };
}

export function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

export function resourceTotal(resources: ResourceBag): number {
  return RESOURCES.reduce((sum, resource) => sum + resources[resource], 0);
}

export function emptyResources(): ResourceBag {
  return { ...EMPTY_BAG };
}
