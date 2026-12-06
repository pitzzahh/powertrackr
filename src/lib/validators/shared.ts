import * as v from "valibot";
import type { Status } from "#lib/types/billing-info.js";

/**
 * Output type of a schema. The single bridge that lets `#lib/types` derive
 * types from schemas without importing valibot itself.
 */
export type Infer<T extends v.GenericSchema> = v.InferOutput<T>;

// Reusable fields. Domain schemas compose these instead of re-declaring them.
// Every action carries a full-sentence message: valibot's defaults
// ("Invalid length: Expected >=8 but received 3") are shown to users as-is.
export const REQUIRED_MESSAGE = "This field is required.";
const NUMBER_MESSAGE = "Enter a number.";

// Schema for remote queries/commands that take no arguments.
export const EMPTY_SCHEMA = v.object({});

// Optional short string (e.g. env vars with `??` fallbacks at call sites).
export const OPTIONAL_STRING = v.optional(v.string());

// A row id (uuid). Empty strings are rejected so a blank form select fails here.
export const ID_FIELD = v.pipe(
  v.string(REQUIRED_MESSAGE),
  v.check((val) => !!val, REQUIRED_MESSAGE)
);

export const EMAIL_FIELD = v.pipe(
  v.string("Email is required."),
  v.trim(),
  v.nonEmpty("Email is required."),
  v.email("Enter a valid email address, like name@example.com.")
);

export const PASSWORD_FIELD = v.pipe(
  v.string("Password is required."),
  v.nonEmpty("Password is required."),
  v.minLength(8, "Password must be at least 8 characters.")
);

export const NAME_FIELD = v.pipe(
  v.string("Name is required."),
  v.trim(),
  v.nonEmpty("Name is required."),
  v.minLength(2, "Name must be at least 2 characters.")
);

// A 6-digit TOTP code from an authenticator app.
export const OTP_CODE_FIELD = v.pipe(
  v.string("Code is required."),
  v.nonEmpty("Code is required."),
  v.maxLength(6, "The code is 6 digits.")
);

// A one-time code sent by email (verification, password reset).
export const EMAIL_CODE_FIELD = v.pipe(
  v.string("Code is required."),
  v.nonEmpty("Code is required.")
);

// Turnstile token submitted by the widget's hidden input. Optional at the schema
// level so a missing/blocked widget produces a friendly field error in the
// handler instead of a generic "invalid type" message.
export const TURNSTILE_TOKEN_FIELD = v.optional(v.string());

// A date as sent by forms and imports (`yyyy-mm-dd` or ISO string).
export const DATE_STRING_FIELD = v.pipe(
  v.string("Date is required."),
  v.nonEmpty("Date is required."),
  v.check((val) => !Number.isNaN(Date.parse(val)), "Enter a valid date.")
);

// An optional date. Forms cannot send null, so "" means "no date" (and clears it on update).
export const OPTIONAL_DATE_STRING_FIELD = v.optional(
  v.pipe(
    v.string("Enter a valid date."),
    v.check((val) => val === "" || !Number.isNaN(Date.parse(val)), "Enter a valid date.")
  )
);

// A bill's due date may not fall before the bill date (used with v.partialCheck).
export const isDueOnOrAfterBillDate = (input: { date: string; dueDate?: string }) =>
  !input.dueDate || Date.parse(input.dueDate) >= Date.parse(input.date);
export const DUE_BEFORE_BILL_DATE_MESSAGE = "Due date must be on or after the bill date.";

// Billing amounts and totals: strictly positive.
export const POSITIVE_NUMBER_FIELD = v.pipe(
  v.number(NUMBER_MESSAGE),
  v.minValue(1, "Enter a value of at least 1.")
);

// Money a tenant paid: cents are fine (unlike billing totals, which start at 1).
export const TENANT_PAYMENT_AMOUNT_FIELD = v.pipe(
  v.number(NUMBER_MESSAGE),
  v.gtValue(0, "Enter an amount greater than 0.")
);

// A cumulative meter reading.
export const READING_FIELD = v.pipe(
  v.number(NUMBER_MESSAGE),
  v.minValue(0, "Reading must be 0 or greater.")
);

// "partial": some money recorded against a tenant charge, not all (derived from tenant payments).
export const STATUS_VALUES = ["paid", "partial", "pending", "due"] as const;
export const STATUS_FIELD = v.picklist(
  STATUS_VALUES,
  "Status must be paid, partial, pending or due."
);
// Forms and imports may omit the status: treat that as "pending".
export const STATUS_WITH_DEFAULT_FIELD = v.fallback(STATUS_FIELD, "pending");

/** Narrow a stored (free-text) status to a known one; unknown values become "pending". */
export function toStatus(value: unknown): Status {
  return v.parse(STATUS_WITH_DEFAULT_FIELD, value);
}
