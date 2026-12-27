export type DagNodeStatus = 'Active' | 'Converged' | 'Pruned' | 'Violation';
export type DagStatusFilter = 'all' | 'Active' | 'Converged' | 'Pruned';

export interface DagNodeInput {
  timelineId: number;
  tick: number;
  status: DagNodeStatus;
  hash: string;
  values: Record<string, unknown>;
}

export interface DagLayoutNode extends DagNodeInput {
  cx: number;
  cy: number;
}

export interface DagLayoutEdge {
  timelineId: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isFork?: boolean;
}

export interface DagLayoutOptions {
  dx?: number;
  laneSpacing?: number;
  padX?: number;
  padY?: number;
  statusFilter?: DagStatusFilter;
}

export interface DagLayoutResult {
  nodes: DagLayoutNode[];
  edges: DagLayoutEdge[];
  timelines: number[];
  maxTick: number;
  width: number;
  height: number;
  dx: number;
  dy: number;
  padX: number;
  padY: number;
  slopeDegrees: number;
}

export function computeDagLayout(
  inputs: DagNodeInput[],
  options: DagLayoutOptions = {}
): DagLayoutResult {
  const dx = options.dx ?? 44;
  // Strictly enforce 1:2 slope: dy = 2 * dx => atan2(dy, dx) = 63.43 deg
  const dy = dx * 2;
  const laneSpacing = options.laneSpacing ?? 130;
  const padX = options.padX ?? 72;
  const padY = options.padY ?? 44;
  const filter = options.statusFilter ?? 'all';

  const filtered =
    filter === 'all'
      ? inputs
      : inputs.filter((n) =>
          filter === 'Pruned'
            ? n.status === 'Pruned' || n.status === 'Violation'
            : n.status === filter
        );

  const timelines = Array.from(new Set(filtered.map((n) => n.timelineId))).sort((a, b) => a - b);
  const maxTick = filtered.reduce((m, n) => Math.max(m, n.tick), 0);

  const laneIndex = new Map<number, number>();
  timelines.forEach((tl, idx) => laneIndex.set(tl, idx));

  const nodes: DagLayoutNode[] = filtered.map((node) => {
    const idx = laneIndex.get(node.timelineId) ?? 0;
    return {
      ...node,
      cx: padX + idx * laneSpacing + node.tick * dx,
      cy: padY + node.tick * dy,
    };
  });

  const edges: DagLayoutEdge[] = [];
  for (const tl of timelines) {
    const tlNodes = nodes
      .filter((n) => n.timelineId === tl)
      .sort((a, b) => a.tick - b.tick);
    for (let i = 1; i < tlNodes.length; i++) {
      edges.push({
        timelineId: tl,
        x1: tlNodes[i - 1].cx,
        y1: tlNodes[i - 1].cy,
        x2: tlNodes[i].cx,
        y2: tlNodes[i].cy,
      });
    }
  }

  if (timelines.length > 1) {
    const primary = nodes.filter((n) => n.timelineId === timelines[0]).sort((a, b) => a.tick - b.tick);
    for (let i = 1; i < timelines.length; i++) {
      const branchNodes = nodes
        .filter((n) => n.timelineId === timelines[i])
        .sort((a, b) => a.tick - b.tick);
      if (branchNodes.length > 0 && primary.length > 0) {
        const target = branchNodes[0];
        const parent =
          primary.find((n) => n.tick === Math.max(0, target.tick - 1)) ?? primary[0];
        edges.push({
          timelineId: timelines[i],
          x1: parent.cx,
          y1: parent.cy,
          x2: target.cx,
          y2: target.cy,
          isFork: true,
        });
      }
    }
  }

  const width = Math.max(540, padX * 2 + Math.max(1, timelines.length) * laneSpacing + maxTick * dx);
  const height = Math.max(300, padY * 2 + (maxTick + 1) * dy);
  const slopeDegrees = Number(((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(2));

  return {
    nodes,
    edges,
    timelines,
    maxTick,
    width,
    height,
    dx,
    dy,
    padX,
    padY,
    slopeDegrees,
  };
}
