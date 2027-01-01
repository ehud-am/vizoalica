import { DistributionBars } from '../components/DistributionBars.js';
import { RankedList } from '../components/RankedList.js';
import { AnalyticsView } from './AnalyticsView.js';
import { eventListHref } from './RawEventsPages.js';
import { usePageLabels } from './usePageLabels.js';

/** Links a row to the page views with that value; the grouped "Other" row has no events to list. */
const drill = (key: 'browser' | 'os' | 'device' | 'traffic' | 'userAgent') => (label: string) =>
  label === 'Other' ? undefined : eventListHref({ type: 'page_view', [key]: label });

export function PagesPage() {
  const describePage = usePageLabels();
  return (
    <AnalyticsView page="pages" title="Pages" description="Which pages people view most.">
      {(overview) => (
        <div className="dashboard-grid single">
          <RankedList
            title="Top pages"
            result={overview.rankings.pagePaths}
            countLabel="Page views"
            describe={describePage}
            goalKind="page"
            drillTo={(label) => eventListHref({ type: 'page_view', page: label })}
          />
        </div>
      )}
    </AnalyticsView>
  );
}

export function SourcesPage() {
  return (
    <AnalyticsView page="sources" title="Sources" description="Where your visitors arrive from.">
      {(overview) => (
        <div className="dashboard-grid single">
          <RankedList
            title="Top sources"
            result={overview.rankings.referrers}
            countLabel="Page views"
            drillTo={(label) =>
              label === 'Other' ? undefined : eventListHref({ type: 'page_view', referrer: label })
            }
          />
        </div>
      )}
    </AnalyticsView>
  );
}

export function TechnologyPage() {
  return (
    <AnalyticsView
      page="technology"
      title="Technology"
      description="The browsers, operating systems, and devices your visitors use."
    >
      {(overview) => (
        <div className="dashboard-grid">
          <DistributionBars
            title="Browsers"
            result={overview.distributions.browsers}
            drillTo={drill('browser')}
          />
          <DistributionBars
            title="Operating systems"
            result={overview.distributions.operatingSystems}
            drillTo={drill('os')}
          />
          <DistributionBars
            title="Devices"
            result={overview.distributions.devices}
            drillTo={drill('device')}
          />
          <RankedList
            title="Browser versions"
            result={overview.rankings.userAgents}
            countLabel="Page views"
            drillTo={drill('userAgent')}
          />
        </div>
      )}
    </AnalyticsView>
  );
}

export function TrafficQualityPage() {
  return (
    <AnalyticsView
      page="traffic-quality"
      title="Traffic quality"
      description="How much of your traffic looks human, automated, or unknown."
    >
      {(overview) => (
        <div className="dashboard-grid single">
          <DistributionBars
            title="Human, bot, or unknown"
            result={overview.distributions.traffic}
            drillTo={drill('traffic')}
          />
        </div>
      )}
    </AnalyticsView>
  );
}
