import { useEffect, useRef } from 'react';
import { openLayer } from './backStack';

/** While `active`, the back button calls `onBack` instead of leaving the app. */
export function useBackLayer(active: boolean, onBack: () => void): void {
  const latest = useRef(onBack);
  latest.current = onBack;

  useEffect(() => {
    if (!active) {
      return;
    }
    return openLayer(() => latest.current());
  }, [active]);
}
