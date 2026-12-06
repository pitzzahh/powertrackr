import type { Status } from "#lib/types/billing-info.js";

const round2 = (n: number) => Math.round(n * 100) / 100;

export type Settlement = { charged: number; paid: number; remaining: number; status: Status };

/**
 * Where a tenant's charge for one period stands, from the payments recorded
 * against it. Settled (nothing left, including a zero charge) is "paid"; some
 * money in is "partial"; none is "pending". Cents are rounded so 0.1 + 0.2
 * payments settle a 0.3 charge.
 */
export function settle(charged: number, payments: readonly { amount: number }[]): Settlement {
  const paid = round2(payments.reduce((sum, p) => sum + p.amount, 0));
  const remaining = Math.max(0, round2(charged - paid));
  const status: Status = remaining === 0 ? "paid" : paid > 0 ? "partial" : "pending";
  return { charged: round2(charged), paid, remaining, status };
}

/**
 * What a tenant still owes for one period. A row the owner marked "paid" by
 * hand (older records, imports) owes nothing even without payment records.
 */
export function outstandingFor(row: {
  charged: number | null | undefined;
  paid: number;
  status: string;
}): number {
  if (row.charged == null || row.status === "paid") return 0;
  return Math.max(0, round2(row.charged - row.paid));
}

/** Running balance: the sum of what is still owed across periods. */
export function totalOutstanding(rows: Parameters<typeof outstandingFor>[0][]): number {
  return round2(rows.reduce((sum, row) => sum + outstandingFor(row), 0));
}
