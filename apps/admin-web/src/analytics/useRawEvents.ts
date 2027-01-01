import { useCallback, useEffect, useState } from 'react';
import { getAnalyticsRawEvents, type RawEventsResponse } from '../api/local-operations.js';
import type { RouteParams } from '../router.js';
import { useScope } from '../scope/ScopeProvider.js';
import { analyticsErrorMessage } from './AnalyticsProvider.js';
import type { FrameStatus } from './AnalyticsFrame.js';

/** Loads the raw events for the shared scope and range, narrowed by the address. */
export function useRawEvents(params: RouteParams | undefined) {
  const { projectId, websiteId, range } = useScope();
  const [state, setState] = useState<{
    status: FrameStatus;
    result: RawEventsResponse | undefined;
    error: string;
  }>({ status: 'idle', result: undefined, error: '' });
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(params ?? {});

  useEffect(() => {
    if (!projectId) {
      setState({ status: 'idle', result: undefined, error: '' });
      return;
    }
    const controller = new AbortController();
    setState({ status: 'loading', result: undefined, error: '' });
    getAnalyticsRawEvents(
      projectId,
      websiteId || undefined,
      range.startUtc,
      range.endUtc,
      JSON.parse(key) as RouteParams,
      controller.signal
    )
      .then((result) => {
        if (!controller.signal.aborted) setState({ status: 'ready', result, error: '' });
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setState({ status: 'error', result: undefined, error: analyticsErrorMessage(reason) });
      });
    return () => controller.abort();
  }, [projectId, websiteId, range, key, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { ...state, retry };
}
