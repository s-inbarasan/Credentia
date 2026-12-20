import type { ToolAdapter } from '../types.ts';
import { FEATURED_ADAPTERS } from './featured.ts';
import { CATALOG_ADAPTERS } from './catalog.ts';

export const ALL_ADAPTERS: ToolAdapter[] = [...FEATURED_ADAPTERS, ...CATALOG_ADAPTERS];

const ADAPTER_MAP = new Map<string, ToolAdapter>(ALL_ADAPTERS.map((a) => [a.id, a]));

export function getAdapterById(id: string): ToolAdapter | undefined {
  return ADAPTER_MAP.get(id);
}

export function listAdapters(): ToolAdapter[] {
  return ALL_ADAPTERS;
}
