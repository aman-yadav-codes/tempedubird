/**
 * Shared business/professional subcategory selection limits and normalization helpers.
 */
export const MAX_BUSINESS_SUBCATEGORIES = 20;

/**
 * Normalizes subcategory IDs into a deduplicated array of positive integers,
 * falling back to `fallbackId` if `inputIds` yields no valid IDs.
 */
export function normalizeSubcategoryIds(
  inputIds?: unknown,
  fallbackId?: unknown
): number[] {
  const result: number[] = [];
  const seen = new Set<number>();

  const appendId = (raw: unknown) => {
    const num = Number(raw);
    if (Number.isInteger(num) && num > 0 && !seen.has(num)) {
      seen.add(num);
      result.push(num);
    }
  };

  if (Array.isArray(inputIds)) {
    for (const item of inputIds) {
      appendId(item);
    }
  }

  if (result.length === 0 && fallbackId !== undefined && fallbackId !== null && fallbackId !== "") {
    appendId(fallbackId);
  }

  return result;
}

/**
 * Validates that selected subcategory count does not exceed `max` (default 20).
 */
export function validateSubcategoryLimit(
  ids: number[],
  max: number = MAX_BUSINESS_SUBCATEGORIES
): { valid: boolean; ids: number[]; error?: string } {
  const uniqueIds = normalizeSubcategoryIds(ids);
  if (uniqueIds.length > max) {
    return {
      valid: false,
      ids: uniqueIds,
      error: `Maximum ${max} subcategories can be selected (currently ${uniqueIds.length} selected).`,
    };
  }
  return { valid: true, ids: uniqueIds };
}
