import crypto from "node:crypto";

const COLORS = ["#d94a38", "#2f7ed8", "#2c9f5b"];

function createCode(bytes = 4) {
  return crypto
    .randomBytes(bytes)
    .toString("base64url")
    .replace(/[^A-Z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 6)
    .padEnd(6, "X");
}

function createGameId(seed) {
  const suffix = createCode(5);
  return `GAME-${seed ? `${seed.toUpperCase()}-` : ""}${suffix}`;
}

function createPlayer({ connectionId, name, color, isMaster }) {
  return {
    id: `P-${createCode(5)}`,
    connectionId,
    name: name?.trim() || (isMaster ? "Master" : "Player"),
    color: color || COLORS[0],
    isMaster,
  };
}

export class RoomManager {
  constructor(options = {}) {
    this.idSeed = options.idSeed ?? "";
    this.rooms = new Map();
    this.connectionIndex = new Map();
  }

  createGame({ connectionId, name, color }) {
    const gameId = createGameId(this.idSeed);
    const accessCode = createCode();
    const player = createPlayer({ connectionId, name, color: color || COLORS[0], isMaster: true });
    const room = {
      gameId,
      accessCode,
      players: [player],
      snapshot: null,
      actionLog: [],
      createdAt: Date.now(),
    };
    this.rooms.set(gameId, room);
    this.connectionIndex.set(connectionId, { gameId, playerId: player.id });
    return {
      gameId,
      accessCode,
      player,
      state: this.publicRoom(room),
    };
  }

  joinGame({ connectionId, gameId, accessCode, name, color }) {
    const room = this.rooms.get(gameId);
    if (!room) {
      throw new Error("Game not found.");
    }
    if (room.accessCode !== accessCode) {
      throw new Error("ACCESS Code is invalid.");
    }
    if (room.snapshot?.started) {
      throw new Error("Game has already started.");
    }
    if (room.players.length >= 3) {
      throw new Error("Room is full.");
    }
    const player = createPlayer({
      connectionId,
      name,
      color: color || COLORS[room.players.length % COLORS.length],
      isMaster: false,
    });
    room.players.push(player);
    this.connectionIndex.set(connectionId, { gameId, playerId: player.id });
    return {
      gameId,
      accessCode,
      player,
      state: this.publicRoom(room),
    };
  }

  getRoom(gameId) {
    return this.rooms.get(gameId) ?? null;
  }

  getRoomForConnection(connectionId) {
    const indexed = this.connectionIndex.get(connectionId);
    return indexed ? this.rooms.get(indexed.gameId) ?? null : null;
  }

  setSnapshot(gameId, snapshot) {
    const room = this.rooms.get(gameId);
    if (!room) {
      return null;
    }
    room.snapshot = snapshot;
    return this.publicRoom(room);
  }

  leave(connectionId) {
    const indexed = this.connectionIndex.get(connectionId);
    if (!indexed) {
      return null;
    }
    this.connectionIndex.delete(connectionId);
    const room = this.rooms.get(indexed.gameId);
    if (!room) {
      return null;
    }
    room.players = room.players.filter((player) => player.connectionId !== connectionId);
    if (room.players.length === 0) {
      this.rooms.delete(indexed.gameId);
      return null;
    }
    if (!room.players.some((player) => player.isMaster)) {
      room.players[0].isMaster = true;
    }
    return this.publicRoom(room);
  }

  publicRoom(room) {
    return {
      gameId: room.gameId,
      playerOrder: room.players.map((player) => player.id),
      players: room.players.map(({ connectionId: _connectionId, ...player }) => player),
      snapshot: room.snapshot,
    };
  }
}
