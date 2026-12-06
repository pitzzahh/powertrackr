import { form, query } from "$app/server";
import { IMPORT_BACKUP_FILE_SCHEMA, parseBackup } from "#lib/validators/import.js";
import { requireAuth } from "#lib/server/auth.js";
import { error, invalid } from "@sveltejs/kit";
import { env } from "cloudflare:workers";
import { isRateLimited } from "#lib/server/rate-limit.js";
import { exportBackup, restoreBackup } from "#lib/server/data-backup.js";
import { countBackup } from "#lib/utils/backup.js";
import type { Backup, BackupCounts } from "#lib/types/import.js";
import { refreshBillingData } from "./billing-refresh";

function requireOwner() {
  const { user } = requireAuth();
  if (user.ownerId) error(403, "Tenant accounts cannot access billing data");
  return user.id;
}

/** A full backup of the signed-in owner's data (tenants and all billing data). */
export const getBackup = query(async (): Promise<Backup> => exportBackup(requireOwner()));

/** Row counts of what an import would delete right now. */
export const getBackupCounts = query(async (): Promise<BackupCounts> =>
  countBackup((await exportBackup(requireOwner())).data)
);

/**
 * Restore a backup file: DELETES all of the owner's current tenants and billing
 * data and replaces it with the file's, atomically. The client confirms twice;
 * `confirm` must still carry the typed phrase, so a stray submit cannot wipe data.
 */
export const importBackupFile = form(IMPORT_BACKUP_FILE_SCHEMA, async ({ file }, issues) => {
  const userId = requireOwner();

  // Checked before reading the file: the parse and batch writes are the expensive part
  if (await isRateLimited(env.IMPORT_RATE_LIMITER, userId)) {
    invalid(issues.file("Too many imports. Please wait a minute and try again."));
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    invalid(issues.file("The file is not valid JSON. Choose a backup exported from PowerTrackr."));
  }

  const result = parseBackup(parsed);
  if (!result.success) invalid(...result.errors.map((e) => issues.file(e)));

  try {
    const counts = await restoreBackup(userId, result.backup);
    refreshBillingData();
    return counts;
  } catch (err) {
    console.error("Backup restore failed", err);
    const unique = String((err as { cause?: unknown })?.cause ?? err).includes("UNIQUE");
    invalid(
      issues.file(
        unique
          ? "Nothing was changed: a tenant email or id in this backup is already used by another account."
          : "Nothing was changed: the import failed. Your current data is untouched."
      )
    );
  }
});
