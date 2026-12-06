import type { Backup, BackupCounts } from "#lib/types/import.js";

/** Row counts per table of a backup. */
export const countBackup = (data: Backup["data"]) =>
  Object.fromEntries(Object.entries(data).map(([k, rows]) => [k, rows.length])) as BackupCounts;
