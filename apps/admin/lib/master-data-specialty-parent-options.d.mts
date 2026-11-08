export function selectEligibleSpecialtyParents<T extends { id: string; parentId?: string | null }>(
  rows: readonly T[], editedId?: string | null
): T[];
