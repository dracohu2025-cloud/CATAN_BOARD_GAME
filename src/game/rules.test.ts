import { describe, expect, it } from "vitest";
import {
  BUILD_COSTS,
  applyBuild,
  createGameState,
  produceResources,
  scorePlayer,
} from "./rules";
import type { GameState, PlayerId } from "./types";

function player(id: PlayerId) {
  return {
    id,
    name: id,
    color: "#ffffff",
    isMaster: false,
  };
}

function richState(): GameState {
  const state = createGameState([player("p1"), player("p2"), player("p3")], "seed-a");
  state.players.p1.resources = { brick: 8, lumber: 8, wool: 8, grain: 8, ore: 8 };
  state.phase = "build";
  return state;
}

describe("CATAN core rules", () => {
  it("creates a 3-player game with the standard 19 hex distribution and robber on desert", () => {
    const state = createGameState([player("p1"), player("p2"), player("p3")], "seed-a");

    const terrainCounts = state.board.hexes.reduce<Record<string, number>>((counts, hex) => {
      counts[hex.terrain] = (counts[hex.terrain] ?? 0) + 1;
      return counts;
    }, {});

    expect(state.playerOrder).toEqual(["p1", "p2", "p3"]);
    expect(state.board.hexes).toHaveLength(19);
    expect(terrainCounts).toMatchObject({
      forest: 4,
      hill: 3,
      pasture: 4,
      field: 4,
      mountain: 3,
      desert: 1,
    });
    expect(state.robberHexId).toBe(state.board.hexes.find((hex) => hex.terrain === "desert")?.id);
  });

  it("produces one resource for a settlement, two for a city, and nothing from a robbed hex", () => {
    const state = createGameState([player("p1"), player("p2")], "seed-production");
    const producingHex = state.board.hexes.find((hex) => hex.resource && hex.number)!;
    const firstNode = state.board.nodes.find((node) => node.hexIds.includes(producingHex.id))!;
    const secondNode = state.board.nodes.find(
      (node) => node.hexIds.includes(producingHex.id) && node.id !== firstNode.id,
    )!;

    state.buildings[firstNode.id] = { ownerId: "p1", kind: "settlement" };
    state.buildings[secondNode.id] = { ownerId: "p2", kind: "city" };
    state.robberHexId = "elsewhere";

    produceResources(state, producingHex.number!);

    expect(state.players.p1.resources[producingHex.resource!]).toBe(1);
    expect(state.players.p2.resources[producingHex.resource!]).toBe(2);

    state.robberHexId = producingHex.id;
    produceResources(state, producingHex.number!);

    expect(state.players.p1.resources[producingHex.resource!]).toBe(1);
    expect(state.players.p2.resources[producingHex.resource!]).toBe(2);
  });

  it("spends resources, enforces road connectivity, and blocks adjacent settlements", () => {
    const state = richState();
    const startNode = Object.entries(state.buildings).find(([, building]) => building.ownerId === "p1")![0];
    const connectedEdge = state.board.edges.find((edge) => edge.nodeIds.includes(startNode) && !state.roads[edge.id])!;
    const farEdge = state.board.edges.find(
      (edge) => !edge.nodeIds.includes(startNode) && !state.roads[edge.id],
    )!;

    const isolatedRoad = applyBuild(state, "p1", { kind: "road", edgeId: farEdge.id });
    expect(isolatedRoad.ok).toBe(false);

    const road = applyBuild(state, "p1", { kind: "road", edgeId: connectedEdge.id });
    expect(road.ok).toBe(true);
    expect(state.players.p1.resources.brick).toBe(8 - BUILD_COSTS.road.brick);
    expect(state.players.p1.resources.lumber).toBe(8 - BUILD_COSTS.road.lumber);

    const adjacentNode = connectedEdge.nodeIds.find((id) => id !== startNode)!;
    const settlement = applyBuild(state, "p1", { kind: "settlement", nodeId: adjacentNode });
    expect(settlement.ok).toBe(false);
  });

  it("counts buildings, development points, longest road, and largest army toward victory", () => {
    const state = richState();
    const p1 = state.players.p1;
    p1.development.victoryPoints = 1;
    p1.specialCards.longestRoad = true;
    p1.specialCards.largestArmy = true;

    const ownBuildings = Object.entries(state.buildings)
      .filter(([, building]) => building.ownerId === "p1")
      .map(([nodeId]) => nodeId);
    state.buildings[ownBuildings[0]] = { ownerId: "p1", kind: "city" };

    expect(scorePlayer(state, "p1")).toBe(8);
  });
});
