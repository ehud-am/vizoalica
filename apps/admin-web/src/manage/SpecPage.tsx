import { useEffect, useState } from 'react';
import { getSiteSpec, type SiteSpecView } from '../api/local-operations.js';
import { CodeBlock } from '../components/CodeBlock.js';
import { NoProject } from '../components/NoProject.js';
import { PageHeader } from '../components/PageHeader.js';
import { useScope } from '../scope/ScopeProvider.js';

/**
 * The latest spec stored on the backend for one website, in plain words: what the site does, its
 * calls to action, and the funnels deployed with it. View-only: an assistant crawls the site and
 * deploys the spec (`/vizoalica crawl`).
 */
export function SpecPage() {
  const { projectId, website } = useScope();
  const [spec, setSpec] = useState<SiteSpecView | undefined>();
  const [failed, setFailed] = useState(false);
  const websiteId = website?.id;

  useEffect(() => {
    setSpec(undefined);
    setFailed(false);
    if (!projectId || !websiteId) return;
    const controller = new AbortController();
    getSiteSpec(projectId, websiteId, controller.signal)
      .then(setSpec)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [projectId, websiteId]);

  return (
    <div className="page">
      <PageHeader
        crumbs={[{ label: 'Manage' }, { label: 'Spec' }]}
        title="Spec"
        description="What an assistant crawl found out about this website: what it does, its calls to action, and the funnels to model. View-only."
      />
      {!projectId ? (
        <NoProject />
      ) : !website ? (
        <p className="hint" role="status">
          Choose a website above to see its spec.
        </p>
      ) : failed ? (
        <p className="notice error" role="alert">
          The spec could not be loaded. Check the backend with <code>vizoalica env check</code>.
        </p>
      ) : !spec ? (
        <p className="hint" role="status">
          Loading the spec.
        </p>
      ) : spec.version === 0 ? (
        <section className="dashboard-card" aria-label="No spec yet">
          <p className="chart-empty" role="status">
            No spec yet for {website.name}. Ask your assistant <code>/vizoalica crawl</code> with
            the address of the website; it asks before deploying a spec to this environment.
          </p>
        </section>
      ) : (
        <>
          <p className="hint" role="status">
            Version {spec.version}
            {spec.appliedAt ? `, deployed ${spec.appliedAt.slice(0, 10)}` : ''}. To change it, ask
            your assistant to edit the spec and deploy it again; it asks before replacing this one.
          </p>
          <CodeBlock label="Spec in words" code={spec.renderedMd ?? ''} what="the spec" />
        </>
      )}
    </div>
  );
}
