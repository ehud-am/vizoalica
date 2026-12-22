/**
 * Layout of a funnel as a Sankey diagram: entry channels on the left, the funnel's steps in the
 * middle, and an "left here" node after each step for the visitors who went no further. Pure and
 * deterministic, so it is tested without a browser. Values are visitor counts.
 */
export type SankeyFunnel = {
  steps: Array<{ label: string; reached: number }>;
  channels: Array<{ channel: string; reached: number[] }>;
};
export type SankeyNode = {
  id: string;
  label: string;
  value: number;
  kind: 'channel' | 'step' | 'exit';
  x: number;
  y: number;
  height: number;
};
export type SankeyLink = {
  id: string;
  source: string;
  target: string;
  value: number;
  /** Centerline of the ribbon; draw it as a stroke of `width`. */
  path: string;
  width: number;
  kind: 'flow' | 'exit';
};
export type SankeyLayout = {
  width: number;
  height: number;
  nodes: SankeyNode[];
  links: SankeyLink[];
};

export function layoutSankey(
  funnel: SankeyFunnel,
  size: { width: number; height: number; nodeWidth?: number; gap?: number }
): SankeyLayout {
  const { width, height } = size;
  const nodeWidth = size.nodeWidth ?? 14;
  const gap = size.gap ?? 10;
  const count = funnel.steps.length;
  const columns = count + 1; // channels, then one per step (exits sit in the next step's column)
  const columnX = (c: number) => (columns === 1 ? 0 : (c * (width - nodeWidth)) / (columns - 1));

  type Draft = Omit<SankeyNode, 'y' | 'height'> & { column: number };
  const drafts: Draft[] = [];
  funnel.channels.forEach((c, i) =>
    drafts.push({
      id: `channel:${i}`,
      label: c.channel,
      value: c.reached[0] ?? 0,
      kind: 'channel',
      column: 0,
      x: columnX(0)
    })
  );
  funnel.steps.forEach((step, i) => {
    drafts.push({
      id: `step:${i}`,
      label: step.label,
      value: step.reached,
      kind: 'step',
      column: i + 1,
      x: columnX(i + 1)
    });
  });
  funnel.steps.forEach((step, i) => {
    if (i + 1 >= count) return;
    const left = step.reached - (funnel.steps[i + 1]?.reached ?? 0);
    if (left > 0)
      drafts.push({
        id: `exit:${i}`,
        label: 'Left here',
        value: left,
        kind: 'exit',
        column: i + 2,
        x: columnX(i + 2)
      });
  });

  // One scale for every column, so heights compare across the diagram.
  const byColumn = new Map<number, Draft[]>();
  for (const node of drafts)
    byColumn.set(node.column, [...(byColumn.get(node.column) ?? []), node]);
  let scale = Infinity;
  for (const nodes of byColumn.values()) {
    const total = nodes.reduce((sum, n) => sum + n.value, 0);
    if (total > 0) scale = Math.min(scale, (height - gap * (nodes.length - 1)) / total);
  }
  if (!Number.isFinite(scale)) scale = 0;

  const placed = new Map<string, SankeyNode>();
  for (const nodes of byColumn.values()) {
    let y = 0;
    for (const node of nodes) {
      const h = node.value * scale;
      placed.set(node.id, { ...node, y, height: h });
      y += h + gap;
    }
  }
  const nodes = drafts.map((d) => {
    const { column: _column, ...rest } = d;
    void _column;
    return placed.get(rest.id)!;
  });

  const outOffset = new Map<string, number>();
  const inOffset = new Map<string, number>();
  const links: SankeyLink[] = [];
  const link = (source: string, target: string, value: number, kind: SankeyLink['kind']) => {
    if (value <= 0) return;
    const from = placed.get(source)!;
    const to = placed.get(target)!;
    const w = value * scale;
    const y0 = from.y + (outOffset.get(source) ?? 0) + w / 2;
    const y1 = to.y + (inOffset.get(target) ?? 0) + w / 2;
    outOffset.set(source, (outOffset.get(source) ?? 0) + w);
    inOffset.set(target, (inOffset.get(target) ?? 0) + w);
    const x0 = from.x + nodeWidth;
    const x1 = to.x;
    const mid = (x0 + x1) / 2;
    links.push({
      id: `${source}>${target}`,
      source,
      target,
      value,
      width: w,
      kind,
      path: `M${x0},${y0} C${mid},${y0} ${mid},${y1} ${x1},${y1}`
    });
  };
  funnel.channels.forEach((c, i) => link(`channel:${i}`, 'step:0', c.reached[0] ?? 0, 'flow'));
  funnel.steps.forEach((step, i) => {
    const next = funnel.steps[i + 1];
    if (!next) return;
    link(`step:${i}`, `step:${i + 1}`, next.reached, 'flow');
    link(`step:${i}`, `exit:${i}`, step.reached - next.reached, 'exit');
  });
  return { width, height, nodes, links };
}
