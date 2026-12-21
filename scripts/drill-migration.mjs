/** Where the schema steps are listed, from the repository's root. */
export const MIGRATIONS_FILE = "src/lib/migrations/index.ts";

/** That file with one more step at the end, making the table `drill_marker`: a newer release's migration. */
export function addDrillStep(source) {
  const start = source.search(/export const MIGRATIONS\b.* = \[\r?\n/);
  const end = start < 0 ? -1 : source.indexOf("\n];", start);
  if (end < 0) throw new Error(`couldn't add a migration to ${MIGRATIONS_FILE}: the MIGRATIONS list wasn't found`);
  return `${source.slice(0, end)}\n  (d) => d.exec("CREATE TABLE drill_marker (x INTEGER)"),${source.slice(end)}`;
}
