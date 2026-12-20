import { useState, useCallback, useEffect } from 'react';

const STORAGE_KEY = 'credentia_pinned_tools_v1';

function readPinnedIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}

function writePinnedIds(ids: string[]): boolean {
  try {
    if (ids.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Optional local-only pinned tool IDs stored strictly in browser localStorage.
 * Only stores tool identifier strings — never user inputs or scan payloads.
 */
export function usePinnedTools() {
  const [pinnedIds, setPinnedIds] = useState<string[]>(() =>
    typeof window !== 'undefined' ? readPinnedIds() : []
  );

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setPinnedIds(readPinnedIds());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const isPinned = useCallback((toolId: string) => pinnedIds.includes(toolId), [pinnedIds]);

  const togglePin = useCallback((toolId: string): boolean => {
    let added = false;
    setPinnedIds((prev) => {
      const exists = prev.includes(toolId);
      const next = exists ? prev.filter((id) => id !== toolId) : [...prev, toolId];
      added = !exists;
      writePinnedIds(next);
      return next;
    });
    return added;
  }, []);

  const clearPins = useCallback(() => {
    writePinnedIds([]);
    setPinnedIds([]);
  }, []);

  return {
    pinnedIds,
    isPinned,
    togglePin,
    clearPins,
  };
}
