import type { Infer } from "#lib/validators/shared.js";
import type { BACKUP_SCHEMA } from "#lib/validators/import.js";

/** A parsed full backup (dates as `Date`). */
export type Backup = Infer<typeof BACKUP_SCHEMA>;

/** Row counts per table, for previews and the restore result. */
export type BackupCounts = { [K in keyof Backup["data"]]: number };
