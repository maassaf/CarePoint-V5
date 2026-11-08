// Only identity fields are validated; T describes the caller's existing catalog model.
export function parseMasterDataCatalogList<T extends { id: string; code: string }>(
  value: unknown, kind: "specialties"
): T[];
export function parseMasterDataCatalogList<T extends { id: string; slug: string }>(
  value: unknown, kind: "provider-categories"
): T[];
