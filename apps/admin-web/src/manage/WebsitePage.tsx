import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ApiError,
  deleteWebsite,
  getAnalyticsOverview,
  getExcludedHits,
  getReachability,
  getStatus,
  updateWebsite,
  type ExcludedHits,
  type Reachability,
  type Status,
  type Website
} from '../api/local-operations.js';
import { ActionButton, ActionLink } from '../components/ActionButton.js';
import { CodeBlock } from '../components/CodeBlock.js';
import { ConfirmDialog } from '../components/ConfirmDialog.js';
import { GoalsPanel } from './GoalsPanel.js';
import { IdentifierList, identifiersFor } from '../components/IdentifierList.js';
import { OperationalStatus } from '../components/OperationalStatus.js';
import { PageHeader } from '../components/PageHeader.js';
import { WebsiteReachability } from '../components/WebsiteReachability.js';
import { hrefFor, navigate, type RouteParams } from '../router.js';
import { useScope } from '../scope/ScopeProvider.js';
import { FlashMessage, useFlash } from '../shell/FlashProvider.js';
import { useSetup } from '../setup/SetupProvider.js';
import { presetToRange } from '../time-range.js';
import { DangerZone } from './DangerZone.js';
import { nextStep } from './HealthPage.js';
import { WebsiteGate } from './WebsiteGate.js';

type Pending = 'disable' | 'delete';

/** Where on the page a result belongs: beside the control that caused it. */
type Place = 'status' | 'regionsEnabled' | 'pixelEnabled' | 'delete';
interface Feedback {
  place: Place;
  tone: 'success' | 'error';
  text: string;
}

function failureText(caught: unknown): string {
  if (caught instanceof ApiError && caught.code === 'database_update_needed')
    return 'Not changed. The backend database needs its latest update: run vizoalica deploy <name> --update, then try again.';
  if (caught instanceof ApiError && caught.status === 403)
    return 'Not changed. Your access does not allow this.';
  return 'The change could not be confirmed. Check the state shown here, then try again.';
}

/** The live region exists before any message does, so assistive technology announces it. */
function Result({ feedback, place }: { feedback: Feedback | undefined; place: Place }) {
  const shown = feedback?.place === place ? feedback : undefined;
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shown) region.current?.scrollIntoView?.({ block: 'nearest' });
  }, [shown]);
  return (
    <div ref={region} className="setting-result" role="status" aria-live="polite">
      {shown && <p className={`notice ${shown.tone}`}>{shown.text}</p>}
    </div>
  );
}

/** One collection setting: what it does on the left, its control on the right. */
function Setting({
  id,
  title,
  on,
  action,
  children
}: {
  id: string;
  title: string;
  /** Omitted for a setting that is not simply on or off. */
  on?: boolean | undefined;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="setting" aria-labelledby={id}>
      <div className="setting-head">
        <h3 id={id}>{title}</h3>
        {on !== undefined && (
          <span className={`status ${on ? 'active' : 'off'}`}>{on ? 'On' : 'Off'}</span>
        )}
      </div>
      {action && <div className="setting-action">{action}</div>}
      <div className="setting-body">{children}</div>
    </section>
  );
}

function UpdateBackend({ since, cannot, docs }: { since: string; cannot: string; docs: string }) {
  return (
    <p>
      This backend is older than {since}, so it cannot {cannot} yet. Update it with{' '}
      <code>vizoalica deploy &lt;name&gt; --update</code>. <a href={docs}>How it works</a>
    </p>
  );
}

/** How many addresses are excluded and how many events that dropped, with the way to change it. */
function ExcludedVisits({
  website,
  hits
}: {
  website: Website;
  hits: ExcludedHits | 'unavailable' | undefined;
}) {
  const id = 'website-excluded-heading';
  const title = 'Your own visits';
  const count = website.excludedAddressCount ?? website.excludedAddresses?.length ?? 0;
  const docs = 'https://vizoalica.dev/operations/internal-traffic';
  // A backend older than 0.11 sends neither the list nor its count, and cannot apply a list.
  if (website.excludedAddressCount === undefined && website.excludedAddresses === undefined)
    return (
      <Setting id={id} title={title}>
        <UpdateBackend since="0.11" cannot="leave addresses out" docs={docs} />
        <p>
          A browser can already opt out by opening your site once with{' '}
          <code>?vizoalica_ignore=1</code> (the site must run SDK 0.11 or later).
        </p>
      </Setting>
    );
  return (
    <Setting
      id={id}
      title={title}
      action={
        <ActionLink
          capability="edit-website"
          className="secondary button-link"
          href={hrefFor('manage/websites/:id/edit', website.id)}
        >
          {count === 0 ? 'Exclude addresses' : 'Change excluded addresses'}
        </ActionLink>
      }
    >
      {count === 0 ? (
        <p>
          No addresses are excluded, so visits from you and your team are counted. Add the addresses
          you visit from, or open your site once with <code>?vizoalica_ignore=1</code> in each
          browser to leave that browser out. <a href={docs}>How it works</a>
        </p>
      ) : (
        <>
          <p>
            <strong>{count.toLocaleString()}</strong>{' '}
            {count === 1 ? 'address or range' : 'addresses or ranges'} excluded.{' '}
            {hits === undefined && <span aria-busy="true">Checking…</span>}
            {hits === 'unavailable' &&
              'Dropped events cannot be counted yet. Update the backend to see them.'}
            {hits && hits !== 'unavailable' && (
              <>
                <strong>{hits.total.toLocaleString()}</strong>{' '}
                {hits.total === 1 ? 'event' : 'events'} dropped in the last {hits.windowDays} days.
              </>
            )}
          </p>
          {hits && hits !== 'unavailable' && hits.days.length > 0 && (
            <ul className="day-list" aria-label="Events dropped per day">
              {hits.days.slice(0, 7).map((entry) => (
                <li key={entry.day}>
                  {entry.day}: <strong>{entry.count.toLocaleString()}</strong>
                </li>
              ))}
            </ul>
          )}
          <p>
            Browsers that opted out with <code>?vizoalica_ignore=1</code> send nothing, so they
            cannot be counted. <a href={docs}>How it works</a>
          </p>
        </>
      )}
    </Setting>
  );
}

/** One click to switch a per-website count on or off. */
function CountSwitch({
  on,
  what,
  busy,
  onChange
}: {
  on: boolean;
  what: string;
  busy: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <ActionButton
      capability="edit-website"
      className="secondary"
      // Stays focusable while saving: a disabled button would drop keyboard focus.
      // Only while busy: an explicit undefined would undo the unavailable state ActionButton sets.
      {...(busy ? { 'aria-disabled': true } : {})}
      onClick={() => {
        if (!busy) onChange(!on);
      }}
    >
      {on ? `Turn off ${what}` : `Turn on ${what}`}
    </ActionButton>
  );
}

/** Whether page views are counted by state or province, with the switch. */
function RegionsSetting({
  website,
  busy,
  feedback,
  onChange,
  onView
}: {
  website: Website;
  busy: boolean;
  feedback: Feedback | undefined;
  onChange: (next: boolean) => void;
  onView: () => void;
}) {
  const id = 'website-regions-heading';
  const title = 'States and provinces';
  const docs = 'https://vizoalica.dev/operations/privacy';
  const on = website.regionsEnabled;
  if (on === undefined)
    return (
      <Setting id={id} title={title}>
        <UpdateBackend since="0.22" cannot="count states or provinces" docs={docs} />
      </Setting>
    );
  return (
    <Setting
      id={id}
      title={title}
      on={on}
      action={<CountSwitch on={on} what="state counts" busy={busy} onChange={onChange} />}
    >
      <p>
        {on
          ? 'New page views are counted by state or province.'
          : 'Only country and continent are counted.'}{' '}
        {on && (
          <a href={hrefFor('analytics/geography')} onClick={onView}>
            See states and provinces
          </a>
        )}
      </p>
      <p>
        There is no minimum count: on a low-traffic website a listed place can stand for one person.
        No city or IP address is stored. <a href={docs}>How it works</a>
      </p>
      <Result feedback={feedback} place="regionsEnabled" />
    </Setting>
  );
}

/** The README snippet when the pixel is on; otherwise what it is, with the switch. */
function PixelSetting({
  website,
  endpoint,
  paths,
  busy,
  feedback,
  onChange
}: {
  website: Website;
  busy: boolean;
  feedback: Feedback | undefined;
  onChange: (next: boolean) => void;
  endpoint?: string;
  paths?: { count: number; max: number; capReached: boolean } | undefined;
}) {
  const id = 'website-pixel-heading';
  const title = 'No-script pixel';
  const docs = 'https://vizoalica.dev/operations/pixel';
  const on = website.pixelEnabled;
  if (on === undefined)
    return (
      <Setting id={id} title={title}>
        <UpdateBackend since="0.13" cannot="count pixel views" docs={docs} />
      </Setting>
    );
  const url = endpoint
    ? `${new URL('/v1/pixel.gif', endpoint).href}?website=${encodeURIComponent(website.publicSourceKey)}&path=/readme`
    : undefined;
  return (
    <Setting
      id={id}
      title={title}
      on={on}
      action={<CountSwitch on={on} what="the pixel" busy={busy} onChange={onChange} />}
    >
      {!on ? (
        <p>
          Counts views of a README or any page that cannot run scripts. An image request carries no
          origin, so anyone who knows the website key could add fake views.{' '}
          <a href={docs}>How it works</a>
        </p>
      ) : !url ? (
        <p>The image line appears once the backend address is known.</p>
      ) : (
        <>
          <p>
            Add this to a README. Change <code>path</code> for each page, so views are told apart.{' '}
            {paths && !paths.capReached && `${paths.count} of ${paths.max} paths used.`}
          </p>
          <CodeBlock label="README image" code={`![](${url})`} what="README image" />
          {paths?.capReached && (
            <p className="notice" role="status">
              {`Path limit reached: ${paths.count} of ${paths.max} paths are counted. Views of new paths are ignored; known paths keep counting.`}
            </p>
          )}
        </>
      )}
      <Result feedback={feedback} place="pixelEnabled" />
    </Setting>
  );
}

function WebsiteHub({ website, params }: { website: Website; params?: RouteParams }) {
  const scope = useScope();
  const setup = useSetup();
  const flash = useFlash();
  const [status, setStatus] = useState<Status>();
  const [reachability, setReachability] = useState<Reachability>();
  const [checked, setChecked] = useState<'loading' | 'done' | 'failed'>('loading');
  // Page views in the last day, for "is it installed?". Undefined until known, or if it cannot be.
  const [recent, setRecent] = useState<number>();
  // Events dropped for excluded addresses; 'unavailable' for a backend that does not count them.
  const [excludedHits, setExcludedHits] = useState<ExcludedHits | 'unavailable'>();
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  // A failure that arrives after leaving this website's page is shown on the page in view.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { projectId, project } = scope;
  const workerUrl = setup.state?.connection.workerUrl;

  useEffect(() => {
    setStatus(undefined);
    setReachability(undefined);
    setChecked('loading');
    setRecent(undefined);
    setExcludedHits(undefined);
    let cancelled = false;
    getExcludedHits(projectId, website.id)
      .then((hits) => !cancelled && setExcludedHits(hits))
      .catch(() => !cancelled && setExcludedHits('unavailable'));
    const range = presetToRange('24h');
    getAnalyticsOverview(projectId, website.id, range.startUtc, range.endUtc)
      .then((overview) => !cancelled && setRecent(overview.totals.pageViews))
      .catch(() => undefined);
    Promise.all([
      getStatus(projectId, website.id),
      // A website with no token has no configuration endpoint to check; its Install page checks the tag.
      website.tokenRequired === false
        ? Promise.resolve(undefined)
        : getReachability(projectId, website.id).catch(() => undefined)
    ])
      .then(([nextStatus, nextReachability]) => {
        if (cancelled) return;
        setStatus(nextStatus);
        setReachability(nextReachability);
        setChecked('done');
      })
      .catch(() => {
        if (!cancelled) setChecked('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, website.id, website.status, website.tokenRequired]);

  async function run(place: Place, action: () => Promise<void>) {
    setBusy(true);
    // An earlier result must not sit beside a new one.
    setFeedback(undefined);
    flash.dismiss();
    try {
      await action();
    } catch (caught) {
      const text = failureText(caught);
      if (mounted.current) setFeedback({ place, tone: 'error', text });
      else flash.show(`${website.name}: ${text}`, 'error');
    } finally {
      setBusy(false);
      setPending(undefined);
    }
  }

  const setAvailability = (next: 'active' | 'disabled') =>
    run('status', async () => {
      await updateWebsite(projectId, website.id, { status: next });
      scope.applyWebsiteChange(website.id, { status: next });
      setFeedback({
        place: 'status',
        tone: 'success',
        text: `Website ${website.name} ${next === 'active' ? 'enabled' : 'disabled'}.`
      });
      void setup.refresh();
    });

  const setCount = (field: 'regionsEnabled' | 'pixelEnabled', on: boolean, what: string) =>
    run(field, async () => {
      await updateWebsite(projectId, website.id, { [field]: on });
      scope.applyWebsiteChange(website.id, { [field]: on });
      setFeedback({
        place: field,
        tone: 'success',
        text: `${what} turned ${on ? 'on' : 'off'}.`
      });
    });

  const remove = () =>
    run('delete', async () => {
      await deleteWebsite(projectId, website.id);
      // The website is gone even if the list cannot be loaded again right now.
      await scope.refreshWebsites().catch(() => undefined);
      void setup.refresh();
      flash.carry(
        `Website ${website.name} deleted. Its data will be permanently removed within a day.`
      );
      navigate('manage/websites');
    });

  return (
    <div className="page website-page" data-page="website">
      <PageHeader
        crumbs={[
          ...(project ? [{ label: project.name }] : []),
          { label: 'Websites', href: hrefFor('manage/websites') },
          { label: website.name }
        ]}
        title={website.name}
        status={<span className={`status ${website.status} title-status`}>{website.status}</span>}
        actions={
          <>
            <ActionLink
              capability="edit-website"
              className="secondary button-link"
              href={hrefFor('manage/websites/:id/edit', website.id)}
            >
              Edit
            </ActionLink>
            <a
              className="secondary button-link"
              href={hrefFor('analytics/overview')}
              onClick={() => scope.selectWebsite(website.id)}
            >
              View analytics
            </a>
            <a
              className="primary button-link"
              href={hrefFor('manage/websites/:id/install', website.id)}
            >
              Install
            </a>
          </>
        }
      />
      <FlashMessage />
      {website.status === 'disabled' && (
        <div className="notice" role="status">
          <p>
            This website is disabled. It is not collecting new events, and its history stays
            available.
          </p>
        </div>
      )}

      <div className="website-sections">
        <section className="detail-card" aria-labelledby="website-status-heading">
          <h2 id="website-status-heading">Status</h2>
          {checked === 'loading' && (
            <p className="metric-empty status-loading" aria-busy="true">
              Checking…
            </p>
          )}
          {checked === 'failed' && (
            <p className="notice error" role="alert">
              Status is unavailable. Check the local API, then reload this page.
            </p>
          )}
          {checked === 'done' && status && (
            <>
              <p className="next-step">
                <strong>Next step:</strong>{' '}
                {nextStep(website, {
                  status,
                  ...(reachability ? { reachability } : {}),
                  failed: false
                })}
              </p>
              <OperationalStatus status={status} bare />
              {reachability && <WebsiteReachability reachability={reachability} bare />}
            </>
          )}
          <h3 className="sub-heading">Installation</h3>
          {recent === undefined ? (
            <p>Not checked yet. Open the install steps to add it to your site.</p>
          ) : recent > 0 ? (
            <p role="status">
              <span className="health-dot healthy" aria-hidden="true" />
              <strong>Installed.</strong> {recent.toLocaleString()}{' '}
              {recent === 1 ? 'page view' : 'page views'} in the last 24 hours.
            </p>
          ) : (
            <p>
              No page views in the last 24 hours. If you have not installed it yet, start with the
              install steps.
            </p>
          )}
          <Result feedback={feedback} place="status" />
          <div className="card-actions">
            <a
              className={`${recent && recent > 0 ? 'secondary' : 'primary'} button-link`}
              href={hrefFor('manage/websites/:id/install', website.id)}
            >
              {recent && recent > 0 ? 'Install steps and check' : 'Install this website'}
            </a>
            {/* One button for both, so focus stays on it when the status changes. */}
            <ActionButton
              capability="toggle-website"
              className="secondary"
              {...(busy ? { 'aria-disabled': true } : {})}
              onClick={() => {
                if (busy) return;
                if (website.status === 'active') setPending('disable');
                else void setAvailability('active');
              }}
            >
              {website.status === 'active' ? 'Disable website…' : 'Enable website'}
            </ActionButton>
          </div>
        </section>

        <section className="detail-card" aria-labelledby="website-details-heading">
          <h2 id="website-details-heading">Details</h2>
          <h3 className="sub-heading">Allowed origins</h3>
          <ul className="origin-list">
            {website.allowedOrigins.map((origin) => (
              <li key={origin}>
                <code>{origin}</code>
              </li>
            ))}
          </ul>
          <h3 className="sub-heading">Identifiers</h3>
          <IdentifierList items={identifiersFor(projectId, website, workerUrl)} />
          <p className="hint">These are public identifiers, not secrets.</p>
        </section>

        <section className="detail-card wide" aria-labelledby="website-collection-heading">
          <h2 id="website-collection-heading">What is counted</h2>
          <RegionsSetting
            website={website}
            busy={busy}
            feedback={feedback}
            onChange={(on) => void setCount('regionsEnabled', on, 'State counts')}
            onView={() => scope.selectWebsite(website.id)}
          />
          <PixelSetting
            website={website}
            paths={status?.pixelPaths}
            busy={busy}
            feedback={feedback}
            onChange={(on) => void setCount('pixelEnabled', on, 'Pixel')}
            {...(workerUrl ? { endpoint: workerUrl } : {})}
          />
          <ExcludedVisits website={website} hits={excludedHits} />
        </section>

        <section className="detail-card wide" aria-labelledby="website-goals-heading">
          <h2 id="website-goals-heading">Goals</h2>
          <GoalsPanel
            projectId={projectId}
            websiteId={website.id}
            {...(params?.goalKind && params.goalTarget
              ? { prefill: { kind: params.goalKind, target: params.goalTarget } }
              : {})}
          />
        </section>

        {setup.state?.principal?.role === 'admin' && (
          <section className="detail-card wide" aria-labelledby="website-access-heading">
            <div className="card-heading">
              <div>
                <h2 id="website-access-heading">Access keys</h2>
                <p className="hint">
                  Let a website owner, an analyst, or a pipeline use this website without your admin
                  key.
                </p>
              </div>
              <a
                className="secondary button-link"
                href={hrefFor('manage/websites/:id/access', website.id)}
              >
                Manage access keys
              </a>
            </div>
          </section>
        )}
      </div>

      <DangerZone
        target={website.name}
        description="Deleting removes the website and all of its data. The tag on your live site will stop recording, and keeps asking quietly until you take it out."
      >
        <ActionButton
          capability="delete-website"
          className="danger"
          disabled={busy}
          onClick={() => setPending('delete')}
        >
          Delete website…
        </ActionButton>
        <Result feedback={feedback} place="delete" />
      </DangerZone>

      {pending === 'delete' && (
        <ConfirmDialog
          title={`Delete ${website.name}?`}
          confirmLabel="Delete website"
          busy={busy}
          onConfirm={() => void remove()}
          onCancel={() => setPending(undefined)}
        >
          <p>
            This deletes <strong>{website.name}</strong> and is permanent: its data, analytics and
            audit entries are removed within a day.
          </p>
          <p>
            The Vizoalica tag on your live site will stop recording, and it will not show an error.
            Remove it from your pages if you no longer want it there.
          </p>
        </ConfirmDialog>
      )}
      {pending === 'disable' && (
        <ConfirmDialog
          title={`Disable ${website.name}?`}
          confirmLabel="Disable website"
          busy={busy}
          onConfirm={() => void setAvailability('disabled')}
          onCancel={() => setPending(undefined)}
        >
          <p>
            <strong>{website.name}</strong> will stop collecting new events. Its history stays
            available, and you can enable it again at any time.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

export function WebsitePage({ websiteId, params }: { websiteId: string; params?: RouteParams }) {
  return (
    <WebsiteGate websiteId={websiteId}>
      {/* Keyed, so a result or a check never carries over to another website. */}
      {(website) => (
        <WebsiteHub key={website.id} website={website} {...(params ? { params } : {})} />
      )}
    </WebsiteGate>
  );
}
