"use client";

import { Component, type ReactNode } from "react";
import type { BlockedVolumeMm, CargoLine, EffectiveLoadSpace, Placement } from "@cbm/domain";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Edges, Environment, OrbitControls, PerspectiveCamera, TransformControls } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

const MM_SCALE = 0.001;

const PALETTE = ["#c45c26", "#2f6f4e", "#3d4f8a", "#8a3d6b", "#a6842c", "#2f6f7a", "#6b4a2a", "#4a628a"];

export function colorForLine(lineId: string): string {
  let h = 0;
  for (let i = 0; i < lineId.length; i++) h = (h * 33 + lineId.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length] ?? PALETTE[0];
}

function hashColor(lineId: string): THREE.Color {
  return new THREE.Color(colorForLine(lineId));
}

function ContainerShell({ space }: { space: EffectiveLoadSpace }) {
  const { l, w, h } = space.innerMm;
  const L = l * MM_SCALE;
  const W = w * MM_SCALE;
  const H = h * MM_SCALE;
  return (
    <group position={[L / 2, H / 2, W / 2]}>
      <mesh>
        <boxGeometry args={[L, H, W]} />
        <meshStandardMaterial color="#3b82f6" transparent opacity={0.12} depthWrite={false} />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[new THREE.BoxGeometry(L, H, W)]} />
        <lineBasicMaterial color="#1d4ed8" linewidth={1} />
      </lineSegments>
    </group>
  );
}

function EquipmentObstacles({ volumes }: { volumes: BlockedVolumeMm[] }) {
  return <>{volumes.map((volume, index) => {
    const l = volume.lengthMm * MM_SCALE, w = volume.widthMm * MM_SCALE, h = volume.heightMm * MM_SCALE;
    return <group key={`${volume.xMm}-${volume.yMm}-${volume.zMm}-${index}`} position={[(volume.xMm + volume.lengthMm / 2) * MM_SCALE, (volume.yMm + volume.heightMm / 2) * MM_SCALE, (volume.zMm + volume.widthMm / 2) * MM_SCALE]}>
      <mesh><boxGeometry args={[l, h, w]} /><meshStandardMaterial color="#f97316" transparent opacity={0.58} depthWrite={false} /></mesh>
      <lineSegments><edgesGeometry args={[new THREE.BoxGeometry(l, h, w)]} /><lineBasicMaterial color="#c2410c" /></lineSegments>
    </group>;
  })}</>;
}

function DoorOpening({ space, clearance }: { space: EffectiveLoadSpace; clearance: { w: number; h: number } }) {
  const geometry = useMemo(() => {
    const x = (space.innerMm.l + 8) * MM_SCALE;
    const openingW = clearance.w * MM_SCALE;
    const z0 = (space.innerMm.w * MM_SCALE - openingW) / 2;
    const z1 = z0 + openingW;
    const y1 = clearance.h * MM_SCALE;
    const points = [
      new THREE.Vector3(x, 0, z0), new THREE.Vector3(x, y1, z0),
      new THREE.Vector3(x, y1, z0), new THREE.Vector3(x, y1, z1),
      new THREE.Vector3(x, y1, z1), new THREE.Vector3(x, 0, z1),
      new THREE.Vector3(x, 0, z1), new THREE.Vector3(x, 0, z0),
    ];
    return new THREE.BufferGeometry().setFromPoints(points);
  }, [space.innerMm.l, space.innerMm.w, clearance.w, clearance.h]);
  const L = space.innerMm.l * MM_SCALE;
  const W = space.innerMm.w * MM_SCALE;
  const openingW = clearance.w * MM_SCALE;
  const openingH = clearance.h * MM_SCALE;
  return <group>
    <mesh position={[L + 0.008, openingH / 2, W / 2]} rotation={[0, Math.PI / 2, 0]}>
      <planeGeometry args={[openingW, openingH]} />
      <meshBasicMaterial color="#22d3ee" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
    <lineSegments geometry={geometry}><lineBasicMaterial color="#0891b2" linewidth={2} /></lineSegments>
  </group>;
}

function CoGMarker({ cog }: { cog?: { x: number; y: number; z: number } }) {
  if (!cog) return null;
  return (
    <mesh position={[cog.x * MM_SCALE, cog.y * MM_SCALE, cog.z * MM_SCALE]}>
      <sphereGeometry args={[0.08, 16, 16]} />
      <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.6} />
    </mesh>
  );
}

export type SceneViewMode = "operational" | "realistic" | "xray";
export type CameraPreset = "operational" | "top" | "side";

export interface LoadPlanSceneProps {
  space: EffectiveLoadSpace;
  placements: Placement[];
  cargoLines?: CargoLine[];
  blockedVolumes?: BlockedVolumeMm[];
  doorClearance?: { w: number; h: number };
  cameraPreset?: CameraPreset;
  focusTargetMm?: { x: number; y: number; z: number };
  cogMm?: { x: number; y: number; z: number };
  maxSequence?: number;
  sequenceProgress?: number;
  fallbackMessage?: string;
  emptyMessage?: string;
  viewMode?: SceneViewMode;
  selectedPlacementKey?: string;
  onPlacementMove?: (placement: Placement, centerMm: { x: number; y: number; z: number }) => void;
  onHoverPlacement?: (placement: Placement | null) => void;
  onCanvasReady?: (canvas: HTMLCanvasElement) => void;
}

class SceneErrorBoundary extends Component<{ children: ReactNode; fallbackMessage: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <div role="status" className="flex h-full min-h-64 items-center justify-center rounded-lg bg-slate-100 p-6 text-center text-sm text-slate-700">{this.props.fallbackMessage}</div>;
    }
    return this.props.children;
  }
}

function CargoUnit({ placement, selected, hovered, viewMode, palletBaseHeightMm = 0, onMove, onHover }: {
  placement: Placement;
  selected: boolean;
  hovered: boolean;
  viewMode: SceneViewMode;
  palletBaseHeightMm?: number;
  onMove?: LoadPlanSceneProps["onPlacementMove"];
  onHover?: LoadPlanSceneProps["onHoverPlacement"];
}) {
  const meshRef = useRef<THREE.Group>(null);
  const didMove = useRef(false);
  const xray = viewMode === "xray";
  const environment = viewMode === "realistic";
  const pointerHandlers = {
    onPointerOver: (event: { stopPropagation: () => void }) => { event.stopPropagation(); onHover?.(placement); },
    onPointerOut: (event: { stopPropagation: () => void }) => { event.stopPropagation(); onHover?.(null); },
  };
  const baseMm = placement.shape === "box" ? Math.min(palletBaseHeightMm, placement.heightMm * 0.35) : 0;
  const payloadHeightMm = Math.max(placement.heightMm - baseMm, 1);
  const payloadY = (placement.yMm + baseMm + payloadHeightMm / 2) * MM_SCALE;
  const center: [number, number, number] = [(placement.xMm + placement.lengthMm / 2) * MM_SCALE, (placement.yMm + placement.heightMm / 2) * MM_SCALE, (placement.zMm + placement.widthMm / 2) * MM_SCALE];
  const mesh = <group ref={meshRef} position={center} {...pointerHandlers}>
    {baseMm > 0 ? <PalletBase lengthMm={placement.lengthMm} widthMm={placement.widthMm} heightMm={baseMm} fullHeightMm={placement.heightMm} environment={environment} /> : null}
    <mesh position={[0, payloadY - center[1], 0]} castShadow={environment} receiveShadow={environment}>
      {placement.shape === "cylinder"
        ? <cylinderGeometry args={[Math.min(placement.lengthMm, placement.widthMm) * MM_SCALE * 0.4925, Math.min(placement.lengthMm, placement.widthMm) * MM_SCALE * 0.4925, placement.heightMm * MM_SCALE * 0.985, 24]} />
        : <boxGeometry args={[placement.lengthMm * MM_SCALE * 0.985, payloadHeightMm * MM_SCALE * 0.985, placement.widthMm * MM_SCALE * 0.985]} />}
      <meshStandardMaterial color={hovered ? "#fde047" : hashColor(placement.lineId)} emissive={hovered ? "#ca8a04" : "#000000"} emissiveIntensity={hovered ? 0.35 : 0} roughness={environment ? 0.45 : 0.8} metalness={0.02} transparent={xray} opacity={xray ? 0.42 : 1} depthWrite={!xray} />
      {placement.shape !== "cylinder" ? <Edges color={hovered ? "#facc15" : xray ? "#172033" : "#241c14"} threshold={1} /> : null}
    </mesh>
  </group>;

  if (!selected || !onMove) return mesh;
  return <TransformControls mode="translate" translationSnap={0.01} onObjectChange={() => { didMove.current = true; }} onMouseUp={() => {
    if (!didMove.current) return;
    didMove.current = false;
    const center = meshRef.current?.position;
    if (center) onMove(placement, { x: center.x / MM_SCALE, y: center.y / MM_SCALE, z: center.z / MM_SCALE });
  }}>{mesh}</TransformControls>;
}

function PalletBase({ lengthMm, widthMm, heightMm, fullHeightMm, environment }: { lengthMm: number; widthMm: number; heightMm: number; fullHeightMm: number; environment: boolean }) {
  const length = lengthMm * MM_SCALE * 0.96;
  const width = widthMm * MM_SCALE * 0.96;
  const height = heightMm * MM_SCALE;
  const runnerWidth = Math.min(0.09, width / 5);
  const deckHeight = Math.min(0.025, height / 3);
  const runnerHeight = Math.max(height - deckHeight, height * 0.55);
  return <group position={[0, (-fullHeightMm / 2 + heightMm / 2) * MM_SCALE, 0]}>
    {[-1, 0, 1].map((slot) => <mesh key={slot} position={[0, -height / 2 + runnerHeight / 2, slot * width / 3]} castShadow={environment} receiveShadow={environment}>
      <boxGeometry args={[length, runnerHeight, runnerWidth]} /><meshStandardMaterial color="#9a6038" roughness={0.9} /><Edges color="#633b24" />
    </mesh>)}
    <mesh position={[0, height / 2 - deckHeight / 2, 0]} castShadow={environment} receiveShadow={environment}>
      <boxGeometry args={[length, deckHeight, width]} /><meshStandardMaterial color="#c18a5b" roughness={0.88} /><Edges color="#70452b" />
    </mesh>
  </group>;
}

function IncomingCargoUnit({ placement, viewMode, progress, space }: {
  placement: Placement;
  viewMode: SceneViewMode;
  progress: number;
  space: EffectiveLoadSpace;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const xStart = (space.innerMm.l + placement.lengthMm / 2) * MM_SCALE;
  const xEnd = (placement.xMm + placement.lengthMm / 2) * MM_SCALE;
  const y = (placement.yMm + placement.heightMm / 2) * MM_SCALE;
  const z = (placement.zMm + placement.widthMm / 2) * MM_SCALE;
  const xray = viewMode === "xray";
  const environment = viewMode === "realistic";
  useFrame(() => {
    if (!meshRef.current) return;
    const eased = THREE.MathUtils.smoothstep(progress, 0, 1);
    meshRef.current.position.set(THREE.MathUtils.lerp(xStart, xEnd, eased), y, z);
  });
  return <mesh ref={meshRef} position={[xStart, y, z]} castShadow={environment} receiveShadow={environment}>
    {placement.shape === "cylinder"
      ? <cylinderGeometry args={[Math.min(placement.lengthMm, placement.widthMm) * MM_SCALE * 0.4925, Math.min(placement.lengthMm, placement.widthMm) * MM_SCALE * 0.4925, placement.heightMm * MM_SCALE * 0.985, 24]} />
      : <boxGeometry args={[placement.lengthMm * MM_SCALE * 0.985, placement.heightMm * MM_SCALE * 0.985, placement.widthMm * MM_SCALE * 0.985]} />}
    <meshStandardMaterial color={hashColor(placement.lineId)} roughness={environment ? 0.45 : 0.8} metalness={0.02} transparent={xray} opacity={xray ? 0.28 : 0.88} depthWrite={!xray} />
    {placement.shape !== "cylinder" ? <Edges color={xray ? "#172033" : "#241c14"} threshold={1} /> : null}
  </mesh>;
}

function CargoBoxes({ placements, cargoLines = [], viewMode, selectedPlacementKey, hoveredPlacementKey, onPlacementMove, onHoverPlacement }: {
  placements: Placement[];
  cargoLines?: CargoLine[];
  viewMode: SceneViewMode;
  selectedPlacementKey?: string;
  hoveredPlacementKey?: string;
  onPlacementMove?: LoadPlanSceneProps["onPlacementMove"];
  onHoverPlacement?: LoadPlanSceneProps["onHoverPlacement"];
}) {
  const lineById = useMemo(() => new Map(cargoLines.map((line) => [line.lineId, line])), [cargoLines]);
  const byLine = useMemo(() => {
    const map = new Map<string, Placement[]>();
    for (const p of placements) {
      const items = map.get(p.lineId) ?? [];
      items.push(p);
      map.set(p.lineId, items);
    }
    return map;
  }, [placements]);
  return <>
    {Array.from(byLine.values()).flatMap((items) => items.map((placement) => <CargoUnit
      key={`${placement.lineId}-${placement.instanceIndex}`}
      placement={placement}
      palletBaseHeightMm={lineById.get(placement.lineId)?.loadedPallet?.baseHeightMm}
      viewMode={viewMode}
      selected={`${placement.lineId}-${placement.instanceIndex}` === selectedPlacementKey}
      hovered={`${placement.lineId}-${placement.instanceIndex}` === hoveredPlacementKey}
      onMove={onPlacementMove}
      onHover={onHoverPlacement}
    />))}
  </>;
}

export function LoadPlanScene({ space, placements, cargoLines = [], blockedVolumes = [], doorClearance, cameraPreset = "operational", focusTargetMm, cogMm, maxSequence, sequenceProgress, fallbackMessage = "3D view unavailable in this browser.", emptyMessage = "No placed cargo to preview yet.", viewMode = "operational", selectedPlacementKey, onPlacementMove, onHoverPlacement, onCanvasReady }: LoadPlanSceneProps) {
  const [webglAvailable, setWebglAvailable] = useState(false);
  const [hoveredPlacementKey, setHoveredPlacementKey] = useState<string>();
  const visible =
    maxSequence == null
      ? placements
      : placements.filter((p) => p.placementOrder <= maxSequence);
  // Do not even probe WebGL until there is cargo to draw. In locked-down or
  // server-rendered browsers, probing an empty preview can itself emit errors.
  useEffect(() => {
    if (placements.length === 0 || typeof document === "undefined") {
      setWebglAvailable(false);
      return;
    }
    try {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      if (!context) { setWebglAvailable(false); return; }
      // Some sandboxed browsers return a WebGL context object even though the
      // GPU backend is explicitly disabled. R3F then throws while constructing
      // its renderer, after this probe would otherwise have allowed <Canvas>.
      // Detect that state here so the planner can show its translated fallback.
      const renderer = String(context.getParameter(context.RENDERER) ?? "").toLowerCase();
      const vendor = String(context.getParameter(context.VENDOR) ?? "").toLowerCase();
      // Chromium can expose a WebKit/ANGLE wrapper through the standard
      // constants while the underlying GPU reports itself as disabled. R3F
      // still fails when it creates its own context, so inspect the unmasked
      // driver values too before mounting <Canvas>.
      const debugInfo = context.getExtension("WEBGL_debug_renderer_info");
      const actualRenderer = debugInfo
        ? String(context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? "").toLowerCase()
        : "";
      const actualVendor = debugInfo
        ? String(context.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) ?? "").toLowerCase()
        : "";
      if ([renderer, vendor, actualRenderer, actualVendor].some((value) => /disabled|sandboxed/i.test(value))) {
        context.getExtension("WEBGL_lose_context")?.loseContext();
        setWebglAvailable(false);
        return;
      }
      // Release the probe context before React Three Fiber creates the real renderer.
      context.getExtension("WEBGL_lose_context")?.loseContext();
      setWebglAvailable(true);
    } catch {
      setWebglAvailable(false);
    }
  }, [placements.length]);
  useEffect(() => {
    if (hoveredPlacementKey && !visible.some((p) => `${p.lineId}-${p.instanceIndex}` === hoveredPlacementKey)) {
      setHoveredPlacementKey(undefined);
      onHoverPlacement?.(null);
    }
  }, [hoveredPlacementKey, visible, onHoverPlacement]);
  const handleHover = (placement: Placement | null) => {
    setHoveredPlacementKey(placement ? `${placement.lineId}-${placement.instanceIndex}` : undefined);
    onHoverPlacement?.(placement);
  };
  const incoming = maxSequence == null || sequenceProgress == null
    ? undefined
    : placements.find((placement) => placement.placementOrder > maxSequence);
  const camZ = space.innerMm.l * MM_SCALE * 1.6;
  const L = space.innerMm.l * MM_SCALE, W = space.innerMm.w * MM_SCALE, H = space.innerMm.h * MM_SCALE;
  const distance = Math.max(L, W, H) * 1.6;
  const center: [number, number, number] = focusTargetMm
    ? [focusTargetMm.x * MM_SCALE, focusTargetMm.y * MM_SCALE, focusTargetMm.z * MM_SCALE]
    : [L * 0.5, cameraPreset === "top" ? 0 : H * 0.3, W * 0.5];
  const cameraPosition: [number, number, number] = cameraPreset === "top"
    ? [center[0], center[1] + distance, center[2]]
    : cameraPreset === "side"
      ? [center[0], center[1], center[2] + distance]
      : [center[0] + camZ * 0.5, center[1] + camZ * 0.35, center[2] + camZ * 0.5];
  const cameraTarget: [number, number, number] = center;
  const realistic = viewMode === "realistic";
  if (placements.length === 0) {
    return <div role="status" className="flex h-full min-h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
      <span aria-hidden="true" className="text-3xl">📦</span>
      <span>{emptyMessage}</span>
    </div>;
  }
  if (!webglAvailable) {
    return <div role="status" className="flex h-full min-h-64 items-center justify-center rounded-lg bg-slate-100 p-6 text-center text-sm text-slate-700">{fallbackMessage}</div>;
  }
  return (
    <SceneErrorBoundary fallbackMessage={fallbackMessage}>
    <Canvas shadows={realistic} gl={{ preserveDrawingBuffer: true }} onCreated={({ gl }) => onCanvasReady?.(gl.domElement)} style={{ width: "100%", height: "100%" }} fallback={fallbackMessage}>
      <PerspectiveCamera makeDefault position={cameraPosition} up={cameraPreset === "top" ? [0, 0, -1] : [0, 1, 0]} fov={45} />
      <ambientLight intensity={realistic ? 0.45 : 0.8} />
      <directionalLight castShadow={realistic} position={[5, 12, 8]} intensity={realistic ? 1.1 : 0.75} shadow-mapSize={[1024, 1024]} />
      {realistic ? <Environment preset="warehouse" /> : null}
      <ContainerShell space={space} />
      <EquipmentObstacles volumes={blockedVolumes} />
      {doorClearance ? <DoorOpening space={space} clearance={doorClearance} /> : null}
      <CargoBoxes placements={visible} cargoLines={cargoLines} viewMode={viewMode} selectedPlacementKey={selectedPlacementKey} hoveredPlacementKey={hoveredPlacementKey} onPlacementMove={onPlacementMove} onHoverPlacement={handleHover} />
      {incoming && sequenceProgress != null ? <IncomingCargoUnit key={`${incoming.lineId}-${incoming.instanceIndex}`} placement={incoming} viewMode={viewMode} progress={sequenceProgress} space={space} /> : null}
      <CoGMarker cog={cogMm} />
      {realistic ? <ContactShadows opacity={0.35} scale={20} blur={2.5} far={12} /> : null}
      <OrbitControls makeDefault target={cameraTarget} />
    </Canvas>
    </SceneErrorBoundary>
  );
}
