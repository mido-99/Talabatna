import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

/**
 * Subscribes a component to Dexie's built-in liveQuery, so any local or synced
 * write to the tables the query reads re-renders it. The query function must be
 * stable (module level or memoised), or the subscription restarts each render.
 */
export function useLiveData<T>(query: () => Promise<T>, initial: T): T {
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: setValue,
      error: (error: unknown) => {
        console.error('live query failed', error);
      },
    });
    return () => subscription.unsubscribe();
  }, [query]);

  return value;
}
