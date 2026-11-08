/**
 * Keep candidates whose complete upward ancestry is unambiguous and acyclic.
 * Catalog order, row identity and inactive entries are preserved.
 */
export function selectEligibleSpecialtyParents(rows, editedId) {
  const byId = new Map();
  const duplicateIds = new Set();
  const validId = value => typeof value === "string" && value.trim().length > 0;
  for (const row of rows) {
    if (!validId(row.id)) continue;
    if (byId.has(row.id)) duplicateIds.add(row.id);
    else byId.set(row.id, row);
  }

  // Memoize entire walked paths so long catalogs remain linear, not recursive.
  const eligibility = new Map();
  function isEligible(id) {
    const path = [];
    const seen = new Set();
    let current = id;
    let valid = false;
    while (true) {
      if (current === editedId || duplicateIds.has(current) || !byId.has(current)) break;
      if (eligibility.has(current)) {
        valid = eligibility.get(current);
        break;
      }
      if (seen.has(current)) break;
      seen.add(current);
      path.push(current);
      const parent = byId.get(current).parentId;
      if (parent === undefined || parent === null || parent === "") {
        valid = true;
        break;
      }
      if (!validId(parent)) break;
      current = parent;
    }
    for (const member of path) eligibility.set(member, valid);
    return valid;
  }

  return rows.filter(row => validId(row.id) && isEligible(row.id));
}
