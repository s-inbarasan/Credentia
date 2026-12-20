import { ARSENAL_PART_A } from './arsenalPartA';
import { ARSENAL_PART_B } from './arsenalPartB';
import {
  ARSENAL_CATEGORIES,
  EXECUTION_MODE_LABELS,
  type ArsenalCategoryId,
  type ArsenalCategoryMeta,
  type ArsenalExecutionMode,
  type ArsenalPlatform,
  type ArsenalTool,
} from './arsenalTypes';

export {
  ARSENAL_CATEGORIES,
  EXECUTION_MODE_LABELS,
  type ArsenalCategoryId,
  type ArsenalCategoryMeta,
  type ArsenalExecutionMode,
  type ArsenalPlatform,
  type ArsenalTool,
};

export const ARSENAL_TOOLS: ArsenalTool[] = [...ARSENAL_PART_A, ...ARSENAL_PART_B];

export function getArsenalToolBySlug(slug: string): ArsenalTool | undefined {
  return ARSENAL_TOOLS.find((t) => t.slug === slug);
}

export function getArsenalCategoryById(id: string): ArsenalCategoryMeta | undefined {
  return ARSENAL_CATEGORIES.find((c) => c.id === id);
}

export function getArsenalToolsByCategory(id: ArsenalCategoryId): ArsenalTool[] {
  return ARSENAL_TOOLS.filter((t) => t.category === id);
}
