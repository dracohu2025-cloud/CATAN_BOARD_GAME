export type PlayerId = string;
export type HexId = string;
export type NodeId = string;
export type EdgeId = string;

export type Resource = "brick" | "lumber" | "wool" | "grain" | "ore";
export type Terrain = "forest" | "hill" | "pasture" | "field" | "mountain" | "desert";
export type BuildingKind = "settlement" | "city";
export type GamePhase = "lobby" | "roll" | "build" | "moveRobber" | "ended";
export type DevelopmentCard = "knight" | "roadBuilding" | "yearOfPlenty" | "monopoly" | "victoryPoint";

export type ResourceBag = Record<Resource, number>;

export interface PlayerSetup {
  id: PlayerId;
  name: string;
  color: string;
  isMaster: boolean;
}

export interface PlayerState extends PlayerSetup {
  resources: ResourceBag;
  development: {
    hand: Array<{ card: DevelopmentCard; boughtTurn: number }>;
    victoryPoints: number;
    knightsPlayed: number;
  };
  specialCards: {
    longestRoad: boolean;
    largestArmy: boolean;
  };
  pieces: {
    roads: number;
    settlements: number;
    cities: number;
  };
}

export interface HexTile {
  id: HexId;
  q: number;
  r: number;
  x: number;
  z: number;
  terrain: Terrain;
  resource: Resource | null;
  number: number | null;
}

export interface BoardNode {
  id: NodeId;
  x: number;
  z: number;
  hexIds: HexId[];
  edgeIds: EdgeId[];
}

export interface BoardEdge {
  id: EdgeId;
  nodeIds: [NodeId, NodeId];
  x: number;
  z: number;
  angle: number;
  hexIds: HexId[];
}

export interface Board {
  hexes: HexTile[];
  nodes: BoardNode[];
  edges: BoardEdge[];
}

export interface Building {
  ownerId: PlayerId;
  kind: BuildingKind;
}

export interface Road {
  ownerId: PlayerId;
}

export interface GameState {
  id: string;
  seed: string;
  board: Board;
  players: Record<PlayerId, PlayerState>;
  playerOrder: PlayerId[];
  activePlayerIndex: number;
  turn: number;
  phase: GamePhase;
  started: boolean;
  robberHexId: HexId;
  buildings: Record<NodeId, Building>;
  roads: Record<EdgeId, Road>;
  developmentDeck: DevelopmentCard[];
  lastRoll: { d1: number; d2: number; total: number } | null;
  winnerId: PlayerId | null;
  longestRoad: { ownerId: PlayerId | null; length: number };
  largestArmy: { ownerId: PlayerId | null; knights: number };
  pendingRobber: { playerId: PlayerId; source: "roll" | "knight" } | null;
  log: string[];
}

export type BuildAction =
  | { kind: "road"; edgeId: EdgeId }
  | { kind: "settlement"; nodeId: NodeId }
  | { kind: "city"; nodeId: NodeId }
  | { kind: "development" };

export type GameAction =
  | { type: "startGame"; playerId: PlayerId }
  | { type: "rollDice"; playerId: PlayerId; d1?: number; d2?: number }
  | { type: "build"; playerId: PlayerId; build: BuildAction }
  | { type: "bankTrade"; playerId: PlayerId; give: Resource; receive: Resource }
  | { type: "buyDevelopment"; playerId: PlayerId }
  | { type: "playKnight"; playerId: PlayerId }
  | { type: "moveRobber"; playerId: PlayerId; hexId: HexId }
  | { type: "endTurn"; playerId: PlayerId };

export interface RuleResult {
  ok: boolean;
  message: string;
}
