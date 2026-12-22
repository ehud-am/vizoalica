import { describe, expect, it } from 'vitest';
import { layoutSankey } from '../src/analytics/sankey.js';

const funnel = {
  steps: [
    { label: 'Pricing', reached: 100 },
    { label: 'Start', reached: 40 },
    { label: 'Done', reached: 10 }
  ],
  channels: [
    { channel: 'google.com', reached: [70, 30, 8] },
    { channel: 'Direct', reached: [30, 10, 2] }
  ]
};

describe('layoutSankey', () => {
  const layout = layoutSankey(funnel, { width: 600, height: 300 });
  const node = (id: string) => layout.nodes.find((n) => n.id === id)!;

  it('places channels, steps and exits, with sizes proportional to visitors', () => {
    expect(layout.nodes.map((n) => n.id)).toEqual([
      'channel:0',
      'channel:1',
      'step:0',
      'step:1',
      'step:2',
      'exit:0',
      'exit:1'
    ]);
    expect(node('exit:0').value).toBe(60);
    expect(node('exit:1').value).toBe(30);
    expect(node('step:0').height).toBeCloseTo(node('channel:0').height + node('channel:1').height);
    expect(node('step:0').x).toBeLessThan(node('step:1').x);
    expect(node('exit:0').x).toBe(node('step:1').x);
    expect(Math.max(...layout.nodes.map((n) => n.y + n.height))).toBeLessThanOrEqual(300 + 1e-6);
  });

  it('links each flow with a width equal to its share, and conserves visitors', () => {
    const link = (id: string) => layout.links.find((l) => l.id === id)!;
    expect(link('step:0>step:1').value).toBe(40);
    expect(link('step:0>exit:0').kind).toBe('exit');
    expect(link('step:1>step:2').width).toBeCloseTo(node('step:2').height);
    const into = (id: string) =>
      layout.links.filter((l) => l.target === id).reduce((sum, l) => sum + l.value, 0);
    expect(into('step:0')).toBe(100);
    expect(into('step:1')).toBe(40);
  });

  it('omits an exit node when nobody left, and draws nothing for an empty funnel', () => {
    const full = layoutSankey(
      {
        steps: [
          { label: 'A', reached: 5 },
          { label: 'B', reached: 5 }
        ],
        channels: [{ channel: 'Direct', reached: [5, 5] }]
      },
      { width: 300, height: 100 }
    );
    expect(full.nodes.some((n) => n.kind === 'exit')).toBe(false);
    const empty = layoutSankey(
      { steps: [{ label: 'A', reached: 0 }], channels: [] },
      { width: 300, height: 100 }
    );
    expect(empty.links).toEqual([]);
    expect(empty.nodes[0]!.height).toBe(0);
  });
});
