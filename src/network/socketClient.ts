import type { GameAction, GameState, PlayerSetup } from "../game/types";

export interface RoomPlayer extends PlayerSetup {
  id: string;
}

export interface RoomState {
  gameId: string;
  playerOrder: string[];
  players: RoomPlayer[];
  snapshot: GameState | null;
}

export type ServerEvent =
  | { type: "connected"; connectionId: string }
  | { type: "created"; gameId: string; accessCode: string; player: RoomPlayer; state: RoomState }
  | { type: "joined"; gameId: string; accessCode: string; player: RoomPlayer; state: RoomState }
  | { type: "room"; room: RoomState }
  | { type: "gameAction"; action: GameAction; actorPlayerId: string }
  | { type: "error"; message: string };

export class SocketClient {
  private socket: WebSocket | null = null;

  constructor(private readonly onEvent: (event: ServerEvent) => void) {}

  connect(): void {
    const explicitUrl = import.meta.env.VITE_WS_URL as string | undefined;
    const protocol = location.protocol === "https:" ? "wss" : "ws";
    const host = location.hostname || "localhost";
    const url = explicitUrl || `${protocol}://${host}:8787`;
    this.socket = new WebSocket(url);
    this.socket.addEventListener("message", (event) => {
      this.onEvent(JSON.parse(String(event.data)) as ServerEvent);
    });
    this.socket.addEventListener("close", () => {
      this.onEvent({ type: "error", message: "WebSocket connection closed." });
    });
  }

  createGame(name: string, color: string): void {
    this.send({ type: "createGame", name, color });
  }

  joinGame(gameId: string, accessCode: string, name: string, color: string): void {
    this.send({ type: "joinGame", gameId, accessCode, name, color });
  }

  sendAction(action: GameAction): void {
    this.send({ type: "gameAction", action });
  }

  syncState(snapshot: GameState): void {
    this.send({ type: "stateSync", snapshot });
  }

  private send(payload: unknown): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.onEvent({ type: "error", message: "WebSocket is not connected." });
      return;
    }
    this.socket.send(JSON.stringify(payload));
  }
}
