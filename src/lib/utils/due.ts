const DAY_IN_MS = 1000 * 60 * 60 * 24;

/** Table column filter value meaning "overdue only"; text search on the column still works. */
export const OVERDUE_FILTER = true;

/**
 * Whole calendar days from today until a due date: 0 is due today, negative is
 * past due. Due dates are stored as UTC midnight of the chosen day; "today" is
 * the viewer's local day.
 */
export function daysUntilDue(dueDate: Date | string, now: Date = new Date()): number {
  const due = new Date(dueDate);
  const dueDay = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((dueDay - today) / DAY_IN_MS);
}

/** Overdue = the due day has passed and the bill is not paid. Derived, never stored. */
export function isOverdue(
  bill: { dueDate: Date | string | null; status: string },
  now: Date = new Date()
): boolean {
  return !!bill.dueDate && bill.status !== "paid" && daysUntilDue(bill.dueDate, now) < 0;
}

/** "Overdue by 3 days", "Due today", "Due in 5 days"; null when no due date or paid. */
export function describeDue(
  bill: { dueDate: Date | string | null; status: string },
  now: Date = new Date()
): string | null {
  if (!bill.dueDate || bill.status === "paid") return null;
  const days = daysUntilDue(bill.dueDate, now);
  const plural = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  if (days < 0) return `Overdue by ${plural(-days)}`;
  if (days === 0) return "Due today";
  return `Due in ${plural(days)}`;
}

/** The unpaid bill with the earliest due date, or undefined. */
export function nextDueBill<T extends { dueDate: Date | string | null; status: string }>(
  bills: T[]
): T | undefined {
  return bills
    .filter((b) => b.dueDate && b.status !== "paid")
    .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime())[0];
}
