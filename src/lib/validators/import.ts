import * as v from "valibot";
import type { Backup } from "#lib/types/import.js";
import { REQUIRED_MESSAGE } from "./shared.js";

/**
 * A full backup of one owner's data, as written by `exportBackup`. Rows keep
 * their ids so links between them survive; dates are ISO strings (JSON).
 * Hand-written instead of derived from `entities.ts` because the import panel
 * validates the file in the browser, where the server DB schema cannot load.
 */
export const BACKUP_VERSION = 2;

const ID = v.pipe(v.string(REQUIRED_MESSAGE), v.nonEmpty(REQUIRED_MESSAGE));
const NULLABLE_ID = v.nullable(ID);
const DATE = v.pipe(
  v.string("Must be a date."),
  v.check((s) => !Number.isNaN(Date.parse(s)), "Must be a valid date."),
  v.transform((s) => new Date(s))
);
const NUMBER = v.pipe(v.number("Must be a number."), v.finite("Must be a number."));
const NULLABLE_NUMBER = v.nullable(NUMBER);
const TEXT = v.string("Must be text.");
const TIMESTAMPS = { createdAt: DATE, updatedAt: DATE };

const TENANT = v.object({
  id: ID,
  name: v.pipe(TEXT, v.nonEmpty(REQUIRED_MESSAGE)),
  email: v.pipe(TEXT, v.email("Must be a valid email address.")),
  emailVerified: v.boolean("Must be true or false."),
  image: v.nullable(TEXT),
  // Hashed, never plain: tenants keep their logins after a restore.
  passwordHash: v.nullable(TEXT),
  ...TIMESTAMPS,
});

const PAYMENT = v.object({ id: ID, amount: NUMBER, date: DATE, ...TIMESTAMPS });

const BILLING_INFO = v.object({
  id: ID,
  date: DATE,
  dueDate: v.nullable(DATE),
  totalkWh: NUMBER,
  balance: NUMBER,
  status: TEXT,
  payPerkWh: NUMBER,
  paymentId: NULLABLE_ID,
  ...TIMESTAMPS,
});

const TENANT_READING = v.object({
  id: ID,
  tenantUserId: ID,
  billingInfoId: ID,
  reading: NULLABLE_NUMBER,
  subkWh: NULLABLE_NUMBER,
  status: TEXT,
  paymentId: NULLABLE_ID,
  ...TIMESTAMPS,
});

const TENANT_PAYMENT = v.object({
  id: ID,
  tenantReadingId: ID,
  amount: NUMBER,
  date: DATE,
  ...TIMESTAMPS,
});

const READING_SUBMISSION = v.object({
  id: ID,
  tenantUserId: ID,
  reading: NUMBER,
  billingInfoId: NULLABLE_ID,
  reviewStatus: v.nullable(
    v.picklist(["pending", "approved", "rejected"], "Must be pending, approved or rejected.")
  ),
  rejectionReason: v.nullable(TEXT),
  reviewedAt: v.nullable(DATE),
  ...TIMESTAMPS,
});

const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));

export const BACKUP_SCHEMA = v.pipe(
  v.object(
    {
      app: v.literal("powertrackr", "This is not a PowerTrackr backup file."),
      version: v.literal(
        BACKUP_VERSION,
        "This backup was made by an older version of PowerTrackr. Export a new backup and import that."
      ),
      exportedAt: DATE,
      data: v.object(
        {
          tenants: v.array(TENANT, "Must be a list."),
          payments: v.array(PAYMENT, "Must be a list."),
          billingInfos: v.array(BILLING_INFO, "Must be a list."),
          tenantReadings: v.array(TENANT_READING, "Must be a list."),
          tenantPayments: v.array(TENANT_PAYMENT, "Must be a list."),
          readingSubmissions: v.array(READING_SUBMISSION, "Must be a list."),
        },
        "The backup has no data section."
      ),
    },
    "This is not a PowerTrackr backup file."
  ),
  // Every link must point at a row in the same file, so the restore cannot
  // half-apply or attach rows to someone else's data.
  v.check(({ data: d }) => {
    const tenants = ids(d.tenants);
    const payments = ids(d.payments);
    const bills = ids(d.billingInfos);
    const readings = ids(d.tenantReadings);
    return (
      d.billingInfos.every((b) => !b.paymentId || payments.has(b.paymentId)) &&
      d.tenantReadings.every(
        (r) =>
          tenants.has(r.tenantUserId) &&
          bills.has(r.billingInfoId) &&
          (!r.paymentId || payments.has(r.paymentId))
      ) &&
      d.tenantPayments.every((p) => readings.has(p.tenantReadingId)) &&
      d.readingSubmissions.every(
        (s) => tenants.has(s.tenantUserId) && (!s.billingInfoId || bills.has(s.billingInfoId))
      )
    );
  }, "The backup is damaged: some rows point at tenants, billings or payments that are not in the file.")
);

export const IMPORT_CONFIRM_PHRASE = "REPLACE";
const CONFIRM_MESSAGE = `Type ${IMPORT_CONFIRM_PHRASE} to confirm that all current data will be replaced.`;

export const IMPORT_BACKUP_FILE_SCHEMA = v.object({
  file: v.file("Choose a backup file to import."),
  confirm: v.pipe(
    v.string(CONFIRM_MESSAGE),
    v.check((s) => s === IMPORT_CONFIRM_PHRASE, CONFIRM_MESSAGE)
  ),
});

export function isImportConfirmed(data: unknown): boolean {
  return v.safeParse(IMPORT_BACKUP_FILE_SCHEMA, data).success;
}

/**
 * Validate a parsed backup file. Errors name where in the file the problem is
 * ("data.tenants.2.email: Must be a valid email address.").
 */
export function parseBackup(
  input: unknown
): { success: true; backup: Backup } | { success: false; errors: string[] } {
  const result = v.safeParse(BACKUP_SCHEMA, input);
  if (result.success) return { success: true, backup: result.output };
  return {
    success: false,
    errors: result.issues.slice(0, 20).map((issue) => {
      const path = v.getDotPath(issue);
      return path ? `${path}: ${issue.message}` : issue.message;
    }),
  };
}
