import * as v from "valibot";
import { DATE_STRING_FIELD, ID_FIELD } from "./shared.js";

export const GET_PAYMENT_SCHEMA = ID_FIELD;

// Money in, so cents are fine (unlike billing totals, which start at 1).
const PAYMENT_AMOUNT_FIELD = v.pipe(
  v.number("must be a number"),
  v.gtValue(0, "must be greater than 0")
);

export const RECORD_TENANT_PAYMENT_SCHEMA = v.object({
  tenantReadingId: ID_FIELD,
  amount: PAYMENT_AMOUNT_FIELD,
  date: DATE_STRING_FIELD,
});

export const DELETE_TENANT_PAYMENT_SCHEMA = v.object({ id: ID_FIELD });
