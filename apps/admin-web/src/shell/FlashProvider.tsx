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

type Tone = 'success' | 'error';

interface Flash {
  message: string;
  tone: Tone;
  /** True while the message is waiting for the navigation that should carry it. */
  carrying: boolean;
}

interface FlashValue {
  message: string;
  tone: Tone;
  /** Show a confirmation on this page; it is cleared at the next navigation. */
  show: (message: string, tone?: Tone) => void;
  /** Show a confirmation on the page the operator is about to be sent to. */
  carry: (message: string) => void;
  dismiss: () => void;
}

const NONE: Flash = { message: '', tone: 'success', carrying: false };
const FlashContext = createContext<FlashValue | undefined>(undefined);

export function useFlash(): FlashValue {
  const value = useContext(FlashContext);
  if (!value) throw new Error('useFlash must be used inside FlashProvider');
  return value;
}

/**
 * Confirmations that follow an action ("Website updated"). `routeKey` changes on every
 * navigation: a message from `show` is dropped, while one from `carry` survives exactly one.
 */
export function FlashProvider({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const [flash, setFlash] = useState<Flash>(NONE);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setFlash((current) => (current.carrying ? { ...current, carrying: false } : NONE));
  }, [routeKey]);

  const show = useCallback(
    (message: string, tone: Tone = 'success') => setFlash({ message, tone, carrying: false }),
    []
  );
  const carry = useCallback(
    (message: string) => setFlash({ message, tone: 'success', carrying: true }),
    []
  );
  const dismiss = useCallback(() => setFlash(NONE), []);
  const value = useMemo(
    () => ({ message: flash.message, tone: flash.tone, show, carry, dismiss }),
    [flash.message, flash.tone, show, carry, dismiss]
  );
  return <FlashContext.Provider value={value}>{children}</FlashContext.Provider>;
}

/** The live region exists before any message does, so assistive technology announces it. */
export function FlashMessage() {
  const { message, tone, dismiss } = useFlash();
  return (
    <div className="flash" role="status" aria-live="polite">
      {message && (
        <p className={`notice ${tone}`}>
          {message}{' '}
          <button className="link-button" type="button" onClick={dismiss}>
            Dismiss
          </button>
        </p>
      )}
    </div>
  );
}
