import type { Infer } from "#lib/validators/shared.js";
import type {
  PAYMENT_INSERT_SCHEMA,
  PAYMENT_SELECT_SCHEMA,
  TENANT_PAYMENT_SELECT_SCHEMA,
} from "#lib/validators/entities.js";
import type {
  DELETE_TENANT_PAYMENT_SCHEMA,
  RECORD_TENANT_PAYMENT_SCHEMA,
} from "#lib/validators/payment.js";

export type Payment = Infer<typeof PAYMENT_SELECT_SCHEMA>;

export type NewPayment = Infer<typeof PAYMENT_INSERT_SCHEMA>;

/** Money a tenant paid against one period's charge. */
export type TenantPayment = Infer<typeof TENANT_PAYMENT_SELECT_SCHEMA>;

/** As listed with a tenant reading. */
export type TenantPaymentEntry = Pick<TenantPayment, "id" | "amount" | "date">;

export type RecordTenantPaymentInput = Infer<typeof RECORD_TENANT_PAYMENT_SCHEMA>;

export type DeleteTenantPaymentInput = Infer<typeof DELETE_TENANT_PAYMENT_SCHEMA>;
