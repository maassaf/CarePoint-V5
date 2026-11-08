/**
 * Validate catalog identity fields without normalizing legacy rows or translations.
 * Returns the original array; callers must validate both lists before state updates.
 */
export function parseMasterDataCatalogList(value, kind) {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${kind} catalog: expected an array.`);
  }
  const key = kind === "specialties" ? "code" : "slug";
  for (const [index, row] of value.entries()) {
    if (row === null || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`Invalid ${kind} catalog row ${index}: expected an object.`);
    }
    for (const field of ["id", key]) {
      if (typeof row[field] !== "string" || !row[field].trim()) {
        throw new Error(`Invalid ${kind} catalog row ${index}: ${field} must be a nonblank string.`);
      }
    }
  }
  return value;
}
