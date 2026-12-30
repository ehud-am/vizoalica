import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { listWebsites, type Project, type Website } from '../api/local-operations.js';
import {
  DEFAULT_RANGE_PRESET,
  RANGE_PRESETS,
  presetToRange,
  type AppliedRange
} from '../time-range.js';

const STORAGE_KEY = 'vizoalica.console.scope';

interface Saved {
  projectId: string;
  websiteId: string;
  range: { kind: 'preset'; preset: string } | { kind: 'custom'; startUtc: string; endUtc: string };
}

// Browser storage is only a per-viewer convenience: it can be blocked or empty, so every access
// is guarded and the console behaves the same (just without memory) when it fails.
function readSaved(): Partial<Saved> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<Saved>) : {};
  } catch {
    return {};
  }
}

function writeSaved(saved: Saved): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Not remembering the last scope is acceptable.
  }
}

function savedRange(saved: Partial<Saved>): AppliedRange {
  const range = saved.range;
  if (range?.kind === 'preset') {
    const preset = RANGE_PRESETS.find((item) => item.value === range.preset);
    if (preset) return presetToRange(preset.value);
  }
  if (
    range?.kind === 'custom' &&
    Number.isFinite(Date.parse(range.startUtc)) &&
    Number.isFinite(Date.parse(range.endUtc))
  )
    return { kind: 'custom', startUtc: range.startUtc, endUtc: range.endUtc };
  return presetToRange(DEFAULT_RANGE_PRESET);
}

export interface ScopeValue {
  /** Every project the Worker returned, including deleted ones (Manage lists those separately). */
  projects: Project[];
  /** Projects that can be chosen as the current scope. */
  activeProjects: Project[];
  projectId: string;
  websiteId: string;
  project: Project | undefined;
  website: Website | undefined;
  /** Websites of the current project that are not deleted. */
  websites: Website[];
  websitesError: boolean;
  /** True until a website list has loaded for the current project. */
  websitesLoading: boolean;
  range: AppliedRange;
  /** Set when a remembered or current scope had to fall back; explains what changed. */
  notice: string;
  setProjects: (next: Project[], preferredProjectId?: string) => void;
  selectProject: (id: string) => void;
  selectWebsite: (id: string) => void;
  setRange: (range: AppliedRange) => void;
  refreshWebsites: () => Promise<Website[]>;
  /** Applies a change the backend has accepted, without loading the list again. */
  applyWebsiteChange: (websiteId: string, change: Partial<Website>) => void;
  dismissNotice: () => void;
}

const ScopeContext = createContext<ScopeValue | undefined>(undefined);

export function useScope(): ScopeValue {
  const value = useContext(ScopeContext);
  if (!value) throw new Error('useScope must be used inside ScopeProvider');
  return value;
}

const isActive = (project: Project) => project.status !== 'deleted';

export function ScopeProvider({
  initialProjects,
  preferredProjectId,
  onProjectChange,
  children
}: {
  initialProjects: Project[];
  /**
   * The project the console was on before it reloaded (for example on an environment switch), used
   * when browser storage cannot remember it. Kept only if it exists among the projects.
   */
  preferredProjectId?: string;
  /** Told whenever the current project changes, so a reload can keep it without storage. */
  onProjectChange?: (projectId: string) => void;
  children: ReactNode;
}) {
  const saved = useRef<Partial<Saved>>(readSaved());
  const [initial] = useState(() => {
    const active = initialProjects.filter(isActive);
    const wanted = saved.current.projectId ?? (preferredProjectId || undefined);
    if (wanted && active.some((project) => project.id === wanted))
      return { projectId: wanted, notice: '' };
    return {
      projectId: active[0]?.id ?? '',
      notice:
        wanted && active[0]
          ? `Your previous project is no longer available. Showing ${active[0].name}.`
          : ''
    };
  });
  const [projects, setProjectList] = useState(initialProjects);
  const [notice, setNotice] = useState(initial.notice);
  const [projectId, setProjectId] = useState(initial.projectId);
  const [websiteId, setWebsiteId] = useState('');
  const [websites, setWebsites] = useState<Website[]>([]);
  const [websitesError, setWebsitesError] = useState(false);
  // The project the current `websites` belong to. Loading is derived from it, so a page never
  // sees an empty list for a project that has not loaded yet.
  const [loadedFor, setLoadedFor] = useState('');
  const [range, setRangeState] = useState<AppliedRange>(() => savedRange(saved.current));
  // Remembered website, applied once when the first website list for the remembered project loads.
  const pendingWebsite = useRef(
    saved.current.projectId === initial.projectId ? saved.current.websiteId : undefined
  );

  const loadWebsites = useCallback(async (id: string): Promise<Website[]> => {
    const items = (await listWebsites(id)).filter((item) => item.status !== 'deleted');
    return items;
  }, []);

  useEffect(() => {
    setWebsites([]);
    setWebsitesError(false);
    if (!projectId) return;
    let cancelled = false;
    loadWebsites(projectId)
      .then((items) => {
        if (cancelled) return;
        setWebsites(items);
        setLoadedFor(projectId);
        const wanted = pendingWebsite.current;
        pendingWebsite.current = undefined;
        if (wanted) {
          if (items.some((item) => item.id === wanted)) setWebsiteId(wanted);
          else setNotice('Your previous website is no longer available. Showing all websites.');
        }
      })
      .catch(() => {
        if (!cancelled) setWebsitesError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, loadWebsites]);

  useEffect(() => {
    onProjectChange?.(projectId);
    // The callback only reports; the project alone decides when it is called.
  }, [projectId]);

  useEffect(() => {
    writeSaved({
      projectId,
      // Until the list has loaded the remembered website is not applied yet: keep it, so a second
      // start in that moment does not forget it.
      websiteId: websiteId || (projectId === initial.projectId && pendingWebsite.current) || '',
      range:
        range.kind === 'preset'
          ? { kind: 'preset', preset: range.preset }
          : { kind: 'custom', startUtc: range.startUtc, endUtc: range.endUtc }
    });
    // The list arriving settles the remembered website, also when it is gone.
  }, [projectId, websiteId, range, loadedFor]);

  const setProjects = useCallback((next: Project[], preferredProjectId?: string) => {
    setProjectList(next);
    setProjectId((current) => {
      const active = next.filter(isActive);
      if (preferredProjectId && active.some((project) => project.id === preferredProjectId)) {
        if (preferredProjectId !== current) setWebsiteId('');
        return preferredProjectId;
      }
      if (current && active.some((project) => project.id === current)) return current;
      if (current) {
        setNotice(
          active[0]
            ? `The previous project is no longer available. Showing ${active[0].name}.`
            : 'The previous project is no longer available.'
        );
      }
      setWebsiteId('');
      return active[0]?.id ?? '';
    });
  }, []);

  const selectProject = useCallback((id: string) => {
    setProjectId(id);
    setWebsiteId('');
    setNotice('');
  }, []);

  // The project on screen now, for a reload that finishes after the project was switched.
  const currentProject = useRef(projectId);
  currentProject.current = projectId;

  const refreshWebsites = useCallback(async () => {
    if (!projectId) return [];
    const items = await loadWebsites(projectId);
    if (currentProject.current !== projectId) return items;
    setWebsites(items);
    setLoadedFor(projectId);
    setWebsitesError(false);
    setWebsiteId((current) =>
      current && !items.some((item) => item.id === current) ? '' : current
    );
    return items;
  }, [projectId, loadWebsites]);

  const applyWebsiteChange = useCallback(
    (id: string, change: Partial<Website>) =>
      setWebsites((items) => items.map((item) => (item.id === id ? { ...item, ...change } : item))),
    []
  );

  const value = useMemo<ScopeValue>(
    () => ({
      projects,
      activeProjects: projects.filter(isActive),
      projectId,
      websiteId,
      project: projects.find((project) => project.id === projectId),
      website: websites.find((website) => website.id === websiteId),
      websites,
      websitesError,
      websitesLoading: !!projectId && loadedFor !== projectId && !websitesError,
      range,
      notice,
      setProjects,
      selectProject,
      selectWebsite: setWebsiteId,
      setRange: setRangeState,
      refreshWebsites,
      applyWebsiteChange,
      dismissNotice: () => setNotice('')
    }),
    [
      projects,
      projectId,
      websiteId,
      websites,
      websitesError,
      loadedFor,
      range,
      notice,
      setProjects,
      selectProject,
      refreshWebsites,
      applyWebsiteChange
    ]
  );
  return <ScopeContext.Provider value={value}>{children}</ScopeContext.Provider>;
}
