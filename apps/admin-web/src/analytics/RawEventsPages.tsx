import { hrefFor, useRoute, type RouteParams } from '../router.js';
import { formatNumber } from '../format.js';
import { AnalyticsFrame } from './AnalyticsFrame.js';
import { useRawEvents } from './useRawEvents.js';
import type { RawEvent } from '../api/local-operations.js';

const TYPE_LABEL: Record<string, string> = {
  'com.vizoalica.page_view.v1': 'Page view',
  'com.vizoalica.custom_event.v1': 'Event',
  'com.vizoalica.action.v1': 'Action'
};

const FILTER_LABEL: Array<[keyof RouteParams, string]> = [
  ['type', 'Type'],
  ['page', 'Page'],
  ['name', 'Name'],
  ['referrer', 'Referrer'],
  ['source', 'Source'],
  ['medium', 'Medium'],
  ['campaign', 'Campaign'],
  ['rage', 'Rage clicks only'],
  ['country', 'Country'],
  ['region', 'State or province'],
  ['browser', 'Browser'],
  ['os', 'Operating system'],
  ['device', 'Device'],
  ['traffic', 'Traffic'],
  ['userAgent', 'Browser version']
];

/** The link a report count uses to open the events behind it. */
export const eventListHref = (params: RouteParams) =>
  hrefFor('analytics/event-list', undefined, params);

const CONTEXT_FILTERS = [
  'country',
  'region',
  'browser',
  'os',
  'device',
  'traffic',
  'userAgent'
] as const;

const NOTE =
  'Raw events are kept for a short time only (7 days [likely]), so counts from earlier cannot be opened.';

/** What an event is about, in one line: its page, name or destination. */
function summarize(record: RawEvent): string {
  const data = record.event.data ?? {};
  const type = TYPE_LABEL[record.event.type];
  if (type === 'Event')
    return `${data['name'] ?? ''}${data['page']?.url_path ? ` on ${data['page'].url_path}` : ''}`;
  if (type === 'Action')
    return `${data['action']?.name ?? ''}${data['page']?.url_path ? ` on ${data['page'].url_path}` : ''}${data['action']?.rage ? ' (rage click)' : ''}`;
  return data['page']?.url_path ?? '';
}

/** A table of the raw events behind a report count; each row opens that event's details. */
export function EventListPage() {
  const { params } = useRoute();
  const selection: RouteParams = params ?? {};
  const state = useRawEvents(params);
  const active = FILTER_LABEL.filter(([key]) => selection[key]);
  const events = state.result?.events ?? [];
  return (
    <AnalyticsFrame
      page="event-list"
      title="Event list"
      description="The individual events behind a count, newest first."
      status={state.status}
      error={state.error}
      onRetry={state.retry}
    >
      {state.result && (
        <>
          <p>
            <a
              href="javascript:history.back()"
              onClick={(e) => {
                e.preventDefault();
                window.history.back();
              }}
            >
              ← Back to the report
            </a>
          </p>
          {active.length > 0 && (
            <ul className="filter-chips" aria-label="Current selection">
              {active.map(([key, label]) => (
                <li className="chip" key={key}>
                  <span>
                    {label}
                    {key === 'rage' ? '' : ': '}
                    {key !== 'rage' && <strong>{selection[key]}</strong>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p role="status">
            {state.result.hasMore
              ? `Showing the newest ${formatNumber(events.length)} events.`
              : `${formatNumber(events.length)} ${events.length === 1 ? 'event' : 'events'} found.`}
          </p>
          {state.result.partial && (
            <p className="notice" role="status">
              Only the newest stored events were searched, so older matches may be missing.
            </p>
          )}
          {events.length === 0 ? (
            <section className="dashboard-card" aria-label="No events">
              <p className="chart-empty">No stored events match. {NOTE}</p>
            </section>
          ) : (
            <section className="dashboard-card ranked-card" aria-label="Events">
              <div className="data-scroll" tabIndex={0} role="region" aria-label="Events table">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Time</th>
                      <th scope="col">Type</th>
                      <th scope="col">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((record) => (
                      <tr key={record.event.id}>
                        <th scope="row">
                          <a
                            href={hrefFor('analytics/event-detail', undefined, {
                              id: record.event.id
                            })}
                          >
                            {new Date(record.receivedAt).toLocaleString()}
                          </a>
                        </th>
                        <td>{TYPE_LABEL[record.event.type] ?? record.event.type}</td>
                        <td className="page-cell">{summarize(record)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {CONTEXT_FILTERS.some((key) => selection[key]) && (
            <p className="secondary-text">
              Country, browser and similar values are stored on events received after the backend
              was updated to this version, so earlier events are not listed here.
            </p>
          )}
          <p className="secondary-text">{NOTE}</p>
        </>
      )}
    </AnalyticsFrame>
  );
}

/** Flattens the stored event into dotted field names and values, for the detail table. */
export function flattenFields(
  value: unknown,
  prefix = '',
  out: Array<[string, string]> = []
): Array<[string, string]> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0 && prefix) out.push([prefix, '{}']);
    for (const [key, inner] of entries)
      flattenFields(inner, prefix ? `${prefix}.${key}` : key, out);
  } else {
    out.push([prefix, Array.isArray(value) ? JSON.stringify(value) : String(value)]);
  }
  return out;
}

/** Every stored field of one event. */
export function EventDetailPage() {
  const { params } = useRoute();
  const state = useRawEvents(params?.id ? { id: params.id } : undefined);
  const record = state.result?.events[0];
  return (
    <AnalyticsFrame
      page="event-detail"
      title="Event"
      description="Everything stored for one event."
      status={state.status}
      error={state.error}
      onRetry={state.retry}
    >
      {state.result && (
        <>
          <p>
            <a
              href="javascript:history.back()"
              onClick={(e) => {
                e.preventDefault();
                window.history.back();
              }}
            >
              ← Back to the list
            </a>
          </p>
          {!record ? (
            <section className="dashboard-card" aria-label="Not found">
              <p className="chart-empty">This event was not found in the selected range. {NOTE}</p>
            </section>
          ) : (
            <section className="dashboard-card ranked-card" aria-label="Event fields">
              <div
                className="data-scroll"
                tabIndex={0}
                role="region"
                aria-label="Event fields table"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Field</th>
                      <th scope="col">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['received_at', record.receivedAt],
                      ['website_id', record.sourceId],
                      ['trust', record.trustLevel],
                      ['consent', record.consentState],
                      ...flattenFields(record.event)
                    ].map(([field, value]) => (
                      <tr key={field}>
                        <th scope="row">
                          <code>{field}</code>
                        </th>
                        <td className="page-cell">{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </AnalyticsFrame>
  );
}
