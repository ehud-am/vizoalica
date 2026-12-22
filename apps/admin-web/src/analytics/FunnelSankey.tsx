import { formatNumber } from '../format.js';
import { layoutSankey, type SankeyFunnel } from './sankey.js';

const WIDTH = 880;
const LABEL_ROOM = 150;

/** A funnel as an SVG Sankey with a text alternative: entry channels, steps, and where visitors left. */
export function FunnelSankey({ name, funnel }: { name: string; funnel: SankeyFunnel }) {
  const height = Math.max(160, 40 * Math.max(funnel.channels.length, 3));
  const layout = layoutSankey(funnel, { width: WIDTH - LABEL_ROOM, height });
  const entered = funnel.steps[0]?.reached ?? 0;
  return (
    <figure
      className="funnel-sankey"
      tabIndex={0}
      aria-label={`${name} funnel diagram, scrollable`}
    >
      <svg
        viewBox={`0 0 ${WIDTH} ${height + 8}`}
        role="img"
        aria-label={`Sankey diagram of the ${name} funnel: ${formatNumber(entered)} visitors entered`}
      >
        <g transform="translate(0,4)">
          {layout.links.map((link) => (
            <path
              key={link.id}
              d={link.path}
              fill="none"
              strokeWidth={Math.max(link.width, 1)}
              className={link.kind === 'exit' ? 'sankey-link sankey-exit' : 'sankey-link'}
            >
              <title>{`${formatNumber(link.value)} visitors`}</title>
            </path>
          ))}
          {layout.nodes.map((node) => (
            <g key={node.id}>
              <rect
                x={node.x}
                y={node.y}
                width={14}
                height={Math.max(node.height, 1)}
                className={`sankey-node sankey-node-${node.kind}`}
              >
                <title>{`${node.label}: ${formatNumber(node.value)} visitors`}</title>
              </rect>
              <text
                x={node.x + 20}
                y={node.y + Math.max(node.height, 1) / 2}
                dominantBaseline="middle"
                className="sankey-label"
              >
                {node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label}{' '}
                {formatNumber(node.value)}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </figure>
  );
}
