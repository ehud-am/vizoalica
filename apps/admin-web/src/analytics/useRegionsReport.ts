import { useCallback, useEffect, useState } from 'react';
import { ApiError, getRegionsReport, type RegionsReport } from '../api/local-operations.js';
import { useScope } from '../scope/ScopeProvider.js';
import { analyticsErrorMessage } from './AnalyticsProvider.js';
import type { FrameStatus } from './AnalyticsFrame.js';

export interface RegionsReportState {
  status: FrameStatus;
  report: RegionsReport | undefined;
  error: string;
  retry: () => void;
}

/** Loads state and province counts for the selected website and range. They are kept per website. */
export function useRegionsReport(): RegionsReportState {
  const { projectId, websiteId, range } = useScope();
  const [state, setState] = useState<Omit<RegionsReportState, 'retry'>>({
    status: 'idle',
    report: undefined,
    error: ''
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!projectId) {
      setState({ status: 'idle', report: undefined, error: '' });
      return;
    }
    if (!websiteId) {
      setState({ status: 'ready', report: undefined, error: '' });
      return;
    }
    const controller = new AbortController();
    setState({ status: 'loading', report: undefined, error: '' });
    getRegionsReport(projectId, websiteId, range.startUtc, range.endUtc, controller.signal)
      .then((report) => {
        if (!controller.signal.aborted) setState({ status: 'ready', report, error: '' });
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setState({
            status: 'error',
            report: undefined,
            error:
              reason instanceof ApiError && reason.status === 404
                ? 'This backend does not report states or provinces yet. Update it with vizoalica deploy <name> --update.'
                : analyticsErrorMessage(reason)
          });
      });
    return () => controller.abort();
  }, [projectId, websiteId, range, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { ...state, retry };
}
