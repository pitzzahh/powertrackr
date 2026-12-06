import * as v from "valibot";
import { DATE_STRING_FIELD, ID_FIELD, TENANT_PAYMENT_AMOUNT_FIELD } from "./shared.js";

export const GET_PAYMENT_SCHEMA = ID_FIELD;

export const RECORD_TENANT_PAYMENT_SCHEMA = v.object({
  tenantReadingId: ID_FIELD,
  amount: TENANT_PAYMENT_AMOUNT_FIELD,
  date: DATE_STRING_FIELD,
});

export const DELETE_TENANT_PAYMENT_SCHEMA = v.object({ id: ID_FIELD });
