import { formatNumber } from '../format.js';
import { useScope } from '../scope/ScopeProvider.js';
import { AnalyticsFrame } from './AnalyticsFrame.js';
import { FunnelSankey } from './FunnelSankey.js';
import { useFunnelsReport } from './useFunnelsReport.js';

const KIND_LABEL = { page: 'Page view', click: 'Click', event: 'Event' } as const;
const formatRate = (rate: number | null) =>
  rate === null ? '—' : `${(Math.round(rate * 1000) / 10).toLocaleString()}%`;

/**
 * The funnels of a website's deployed spec: how many visitors got through each step in order on the
 * same day, and where the rest left. Counts only; no visitor is listed or identifiable.
 */
export function FunnelsPage() {
  const { website } = useScope();
  const state = useFunnelsReport();
  const { report } = state;

  return (
    <AnalyticsFrame
      page="funnels"
      title="Funnels"
      description="Where visitors go step by step toward a key action, and where they leave."
      status={state.status}
      error={state.error}
      onRetry={state.retry}
    >
      {!website ? (
        <section className="dashboard-card" aria-label="Choose a website">
          <p className="chart-empty" role="status">
            Funnels belong to one website. Choose a website above to see its funnels.
          </p>
        </section>
      ) : (
        report &&
        (!report.hasFunnels ? (
          <section className="dashboard-card" aria-label="No funnels">
            <p className="chart-empty" role="status">
              {report.switchedOff > 0 ? (
                <>
                  All {report.switchedOff} funnel{report.switchedOff === 1 ? ' is' : 's are'}{' '}
                  switched off for {website.name} (<code>track: false</code>), so nothing is
                  counted. Ask your assistant to track one and deploy the spec again.
                </>
              ) : (
                <>
                  No funnels for {website.name} yet. Ask your assistant to crawl the website (
                  <code>/vizoalica crawl &lt;address&gt;</code>) and deploy the spec; its funnels
                  appear here.
                </>
              )}
            </p>
          </section>
        ) : (
          <>
            {report.funnels.map((funnel) => (
              <section
                key={funnel.id}
                className="dashboard-card funnel-card"
                aria-labelledby={`funnel-${funnel.id}`}
              >
                <h2 id={`funnel-${funnel.id}`}>
                  {funnel.name} <span className="muted">· Priority {funnel.priority}</span>
                </h2>
                {funnel.entered === 0 ? (
                  <p className="chart-empty" role="status">
                    No visitors entered this funnel in the range. Counting starts when the spec is
                    deployed.
                  </p>
                ) : (
                  <>
                    <dl className="summary-strip" aria-label={`${funnel.name} totals`}>
                      <div>
                        <dt>Entered</dt>
                        <dd>{formatNumber(funnel.entered)}</dd>
                      </div>
                      <div>
                        <dt>Completed</dt>
                        <dd>{formatNumber(funnel.completed)}</dd>
                      </div>
                      <div>
                        <dt>Completion</dt>
                        <dd>{formatRate(funnel.rate)}</dd>
                      </div>
                    </dl>
                    <FunnelSankey name={funnel.name} funnel={funnel} />
                    <div
                      className="data-scroll"
                      tabIndex={0}
                      role="region"
                      aria-label={`${funnel.name} steps`}
                    >
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Step</th>
                            <th scope="col">Counts</th>
                            <th scope="col" className="numeric">
                              Visitors
                            </th>
                            <th scope="col" className="numeric">
                              Of previous
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {funnel.steps.map((step, index) => {
                            const previous = index === 0 ? undefined : funnel.steps[index - 1];
                            return (
                              <tr key={`${step.kind}:${step.target}:${index}`}>
                                <th scope="row">{step.label}</th>
                                <td>
                                  {KIND_LABEL[step.kind]} <span className="muted">·</span>{' '}
                                  <code>{step.target}</code>
                                </td>
                                <td className="numeric">{formatNumber(step.reached)}</td>
                                <td className="numeric">
                                  {previous && previous.reached > 0
                                    ? formatRate(step.reached / previous.reached)
                                    : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div
                      className="data-scroll"
                      tabIndex={0}
                      role="region"
                      aria-label={`${funnel.name} entry channels`}
                    >
                      <table>
                        <caption className="sr-only">
                          Visitors who reached each step, by entry channel
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">Entry channel</th>
                            {funnel.steps.map((step, index) => (
                              <th key={`${step.target}:${index}`} scope="col" className="numeric">
                                {step.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {funnel.channels.map((channel) => (
                            <tr key={channel.channel}>
                              <th scope="row">{channel.channel}</th>
                              {channel.reached.map((count, index) => (
                                <td key={index} className="numeric">
                                  {formatNumber(count)}
                                </td>
                              ))}
                            </tr>
                          ))}
                          <tr>
                            <th scope="row">Left after the step</th>
                            {funnel.steps.map((step, index) => {
                              const next = funnel.steps[index + 1];
                              return (
                                <td key={`${step.target}:${index}`} className="numeric">
                                  {next ? formatNumber(step.reached - next.reached) : '—'}
                                </td>
                              );
                            })}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            ))}
            <p className="hint">
              Steps are counted in order for a visitor on one UTC day; a visit that spans two days
              counts as two visitors. Counts cover whole UTC days, so a short range shows every day
              it touches. Counting starts when the spec is deployed, and changing a funnel’s steps
              starts a new count. Entry channels with fewer than 3 visitors are merged into “Other”.
              No visitor is identified.
            </p>
          </>
        ))
      )}
    </AnalyticsFrame>
  );
}
