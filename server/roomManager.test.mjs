import { describe, expect, it } from "vitest";
import { RoomManager } from "./roomManager.mjs";

describe("RoomManager", () => {
  it("creates a master-owned room with a game id and access code", () => {
    const rooms = new RoomManager({ idSeed: "test" });
    const created = rooms.createGame({ connectionId: "c1", name: "Master", color: "#ef4444" });

    expect(created.gameId).toMatch(/^GAME-/);
    expect(created.accessCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(created.player.isMaster).toBe(true);
    expect(created.state.playerOrder).toEqual([created.player.id]);
  });

  it("requires the access code and caps a room at three players", () => {
    const rooms = new RoomManager({ idSeed: "test" });
    const created = rooms.createGame({ connectionId: "c1", name: "Master", color: "#ef4444" });

    expect(() =>
      rooms.joinGame({
        connectionId: "bad",
        gameId: created.gameId,
        accessCode: "WRONG1",
        name: "Nope",
        color: "#22c55e",
      }),
    ).toThrow(/ACCESS/i);

    rooms.joinGame({ connectionId: "c2", gameId: created.gameId, accessCode: created.accessCode, name: "A", color: "#22c55e" });
    rooms.joinGame({ connectionId: "c3", gameId: created.gameId, accessCode: created.accessCode, name: "B", color: "#3b82f6" });

    expect(() =>
      rooms.joinGame({
        connectionId: "c4",
        gameId: created.gameId,
        accessCode: created.accessCode,
        name: "C",
        color: "#f97316",
      }),
    ).toThrow(/full/i);
  });

  it("rejects late joins after a game snapshot has started", () => {
    const rooms = new RoomManager({ idSeed: "test" });
    const created = rooms.createGame({ connectionId: "c1", name: "Master", color: "#ef4444" });
    const room = rooms.getRoom(created.gameId);
    room.snapshot = { started: true };

    expect(() =>
      rooms.joinGame({
        connectionId: "c2",
        gameId: created.gameId,
        accessCode: created.accessCode,
        name: "Late",
        color: "#22c55e",
      }),
    ).toThrow(/started/i);
  });
});
