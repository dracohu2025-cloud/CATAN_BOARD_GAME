import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Texture,
  TextureLoader,
  Vector2,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { GameState, Terrain } from "../game/types";
import { edgeRenderPlan, nodeRenderPlan } from "./boardVisibility";

export type Selection =
  | { kind: "hex"; id: string }
  | { kind: "node"; id: string }
  | { kind: "edge"; id: string };

const TERRAIN_COLORS: Record<Terrain, string> = {
  forest: "#2f7d3c",
  hill: "#b75b34",
  pasture: "#78b845",
  field: "#d9a92f",
  mountain: "#737a84",
  desert: "#d9b168",
};

const ATLAS_CELLS: Record<Terrain, { col: number; row: number }> = {
  forest: { col: 0, row: 0 },
  hill: { col: 1, row: 0 },
  pasture: { col: 2, row: 0 },
  field: { col: 0, row: 1 },
  mountain: { col: 1, row: 1 },
  desert: { col: 2, row: 1 },
};

export class BoardScene {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(46, 1, 0.1, 100);
  private readonly renderer = new WebGLRenderer({ antialias: true });
  private readonly controls: OrbitControls;
  private readonly boardGroup = new Group();
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly selectables: Mesh[] = [];
  private readonly terrainMaterials = new Map<Terrain, MeshStandardMaterial>();
  private atlas: Texture | null = null;
  private currentState: GameState | null = null;
  private selectedMode: string | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly onSelect: (selection: Selection) => void,
  ) {
    this.scene.background = new Color("#d8e8df");
    this.camera.position.set(0, 7.3, 7.8);
    this.camera.lookAt(0, 0, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 4.8;
    this.controls.maxDistance = 12;
    this.controls.maxPolarAngle = Math.PI / 2.25;
    this.controls.target.set(0, 0, 0);

    const ambient = new AmbientLight("#ffffff", 1.7);
    const key = new DirectionalLight("#fff6df", 2.3);
    key.position.set(3, 8, 5);
    key.castShadow = true;
    this.scene.add(ambient, key, this.boardGroup);

    this.loadAtlas();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.renderer.domElement.addEventListener("pointerdown", (event) => this.pick(event));
    this.renderer.setAnimationLoop(() => this.tick(16));
  }

  draw(state: GameState, selectedMode: string | null): void {
    this.currentState = state;
    this.selectedMode = selectedMode;
    this.boardGroup.clear();
    this.selectables.length = 0;
    this.drawOcean();
    this.drawHexes(state);
    this.drawEdges(state);
    this.drawNodes(state);
    this.drawPieces(state);
  }

  tick(_ms: number): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.container;
    this.camera.aspect = clientWidth / Math.max(clientHeight, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(clientWidth, clientHeight, false);
  }

  private loadAtlas(): void {
    const loader = new TextureLoader();
    loader.load("/assets/terrain-atlas.png", (texture) => {
      texture.colorSpace = SRGBColorSpace;
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
      this.atlas = texture;
      this.terrainMaterials.clear();
      if (this.currentState) {
        this.draw(this.currentState, this.selectedMode);
      }
    });
  }

  private terrainMaterial(terrain: Terrain): MeshStandardMaterial {
    const cached = this.terrainMaterials.get(terrain);
    if (cached) {
      return cached;
    }

    const cell = ATLAS_CELLS[terrain];
    const texture = this.atlas?.clone() ?? null;
    if (texture) {
      texture.repeat.set(1 / 3, 1 / 2);
      texture.offset.set(cell.col / 3, cell.row === 0 ? 0.5 : 0);
      texture.needsUpdate = true;
    }

    const material = new MeshStandardMaterial({
      color: TERRAIN_COLORS[terrain],
      map: texture,
      roughness: 0.82,
      metalness: 0.02,
    });
    this.terrainMaterials.set(terrain, material);
    return material;
  }

  private drawOcean(): void {
    const material = new MeshStandardMaterial({ color: "#69a7b8", roughness: 0.95, metalness: 0.03 });
    const ocean = new Mesh(new CircleGeometry(5.35, 96), material);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.12;
    this.boardGroup.add(ocean);

    const table = new Mesh(new PlaneGeometry(13, 13), new MeshStandardMaterial({ color: "#d5c7ac", roughness: 1 }));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.18;
    this.boardGroup.add(table);
  }

  private drawHexes(state: GameState): void {
    for (const hex of state.board.hexes) {
      const tile = new Mesh(new CylinderGeometry(0.98, 0.98, 0.2, 6), this.terrainMaterial(hex.terrain));
      tile.position.set(hex.x, 0, hex.z);
      tile.rotation.y = Math.PI / 6;
      tile.receiveShadow = true;
      tile.castShadow = true;
      tile.userData = { kind: "hex", id: hex.id } satisfies Selection;
      this.selectables.push(tile);
      this.boardGroup.add(tile);

      if (hex.number) {
        const label = this.createLabel(String(hex.number), hex.number === 6 || hex.number === 8 ? "#fbe2d0" : "#fff7df", "#1f2933");
        label.position.set(hex.x, 0.18, hex.z);
        label.scale.set(0.48, 0.48, 0.48);
        this.boardGroup.add(label);
      }

      if (state.robberHexId === hex.id) {
        const robber = new Mesh(new ConeGeometry(0.18, 0.58, 16), new MeshStandardMaterial({ color: "#20242b", roughness: 0.6 }));
        robber.position.set(hex.x + 0.24, 0.48, hex.z - 0.12);
        robber.castShadow = true;
        this.boardGroup.add(robber);
      }
    }
  }

  private drawEdges(state: GameState): void {
    for (const edge of state.board.edges) {
      const road = state.roads[edge.id];
      const renderPlan = edgeRenderPlan(Boolean(road));
      const length = Math.hypot(
        state.board.nodes.find((node) => node.id === edge.nodeIds[0])!.x -
          state.board.nodes.find((node) => node.id === edge.nodeIds[1])!.x,
        state.board.nodes.find((node) => node.id === edge.nodeIds[0])!.z -
          state.board.nodes.find((node) => node.id === edge.nodeIds[1])!.z,
      );
      const marker = new Mesh(
        new BoxGeometry(length * 0.82, road ? 0.035 : 0.08, road ? 0.13 : 0.22),
        new MeshStandardMaterial({
          color: road ? state.players[road.ownerId].color : "#ffffff",
          roughness: 0.7,
          transparent: !renderPlan.drawVisual,
          opacity: renderPlan.drawVisual ? 1 : 0,
          depthWrite: renderPlan.drawVisual,
        }),
      );
      marker.position.set(edge.x, road ? 0.26 : 0.15, edge.z);
      marker.rotation.y = -edge.angle;
      marker.castShadow = renderPlan.drawVisual;
      marker.userData = { kind: "edge", id: edge.id } satisfies Selection;
      if (renderPlan.keepHitTarget) {
        this.selectables.push(marker);
      }
      if (renderPlan.drawVisual || renderPlan.keepHitTarget) {
        this.boardGroup.add(marker);
      }
    }
  }

  private drawNodes(state: GameState): void {
    const renderPlan = nodeRenderPlan();
    const geometry = new CylinderGeometry(0.16, 0.16, 0.05, 12);
    for (const node of state.board.nodes) {
      const marker = new Mesh(
        geometry,
        new MeshBasicMaterial({
          color: "#ffffff",
          transparent: true,
          opacity: renderPlan.drawVisual ? 0.64 : 0,
          depthWrite: renderPlan.drawVisual,
        }),
      );
      marker.position.set(node.x, 0.23, node.z);
      marker.userData = { kind: "node", id: node.id } satisfies Selection;
      if (renderPlan.keepHitTarget) {
        this.selectables.push(marker);
      }
      if (renderPlan.drawVisual || renderPlan.keepHitTarget) {
        this.boardGroup.add(marker);
      }
    }
  }

  private drawPieces(state: GameState): void {
    for (const [nodeId, building] of Object.entries(state.buildings)) {
      const node = state.board.nodes.find((candidate) => candidate.id === nodeId);
      if (!node) {
        continue;
      }
      const color = state.players[building.ownerId].color;
      if (building.kind === "settlement") {
        const settlement = new Mesh(new ConeGeometry(0.17, 0.36, 4), new MeshStandardMaterial({ color, roughness: 0.62 }));
        settlement.position.set(node.x, 0.44, node.z);
        settlement.rotation.y = Math.PI / 4;
        settlement.castShadow = true;
        this.boardGroup.add(settlement);
      } else {
        const base = new Mesh(new BoxGeometry(0.28, 0.22, 0.28), new MeshStandardMaterial({ color, roughness: 0.6 }));
        base.position.set(node.x, 0.39, node.z);
        base.castShadow = true;
        const roof = new Mesh(new ConeGeometry(0.2, 0.22, 4), new MeshStandardMaterial({ color: "#f8fafc", roughness: 0.7 }));
        roof.position.set(node.x, 0.61, node.z);
        roof.rotation.y = Math.PI / 4;
        roof.castShadow = true;
        this.boardGroup.add(base, roof);
      }
    }
  }

  private createLabel(text: string, background: string, foreground: string): Sprite {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d")!;
    context.fillStyle = background;
    context.beginPath();
    context.arc(64, 64, 48, 0, Math.PI * 2);
    context.fill();
    context.lineWidth = 6;
    context.strokeStyle = "rgba(31,41,51,0.26)";
    context.stroke();
    context.fillStyle = foreground;
    context.font = "700 48px Inter, Arial, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 64, 66);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return new Sprite(new SpriteMaterial({ map: texture, transparent: true }));
  }

  private pick(event: PointerEvent): void {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.selectables, false)[0];
    if (!hit) {
      return;
    }
    this.onSelect(hit.object.userData as Selection);
  }
}
