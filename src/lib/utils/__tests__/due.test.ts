import { describe, it, expect } from "vitest";
import { daysUntilDue, describeDue, isOverdue, nextDueBill } from "#lib/utils/due.js";

// Local noon, so the local calendar day is unambiguous in any timezone.
const now = new Date(2026, 5, 15, 12, 0, 0);
const due = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("daysUntilDue", () => {
  it("counts calendar days from the local today", () => {
    expect(daysUntilDue(due("2026-06-15"), now)).toBe(0);
    expect(daysUntilDue(due("2026-06-20"), now)).toBe(5);
    expect(daysUntilDue(due("2026-06-14"), now)).toBe(-1);
    expect(daysUntilDue("2026-07-01T00:00:00.000Z", now)).toBe(16);
  });
});

describe("isOverdue", () => {
  it("is overdue only after the due day, and never when paid", () => {
    expect(isOverdue({ dueDate: due("2026-06-15"), status: "pending" }, now)).toBe(false);
    expect(isOverdue({ dueDate: due("2026-06-14"), status: "pending" }, now)).toBe(true);
    expect(isOverdue({ dueDate: due("2026-06-14"), status: "due" }, now)).toBe(true);
    expect(isOverdue({ dueDate: due("2026-06-14"), status: "paid" }, now)).toBe(false);
    expect(isOverdue({ dueDate: null, status: "pending" }, now)).toBe(false);
  });
});

describe("describeDue", () => {
  it.each([
    ["2026-06-12", "pending", "Overdue by 3 days"],
    ["2026-06-14", "pending", "Overdue by 1 day"],
    ["2026-06-15", "pending", "Due today"],
    ["2026-06-16", "due", "Due in 1 day"],
    ["2026-06-20", "pending", "Due in 5 days"],
    ["2026-06-12", "paid", null],
  ])("%s %s → %s", (date, status, label) => {
    expect(describeDue({ dueDate: due(date), status }, now)).toBe(label);
  });

  it("is null without a due date", () => {
    expect(describeDue({ dueDate: null, status: "pending" }, now)).toBeNull();
  });
});

describe("nextDueBill", () => {
  it("picks the earliest unpaid bill with a due date", () => {
    const bills = [
      { id: "a", dueDate: due("2026-06-30"), status: "pending" },
      { id: "b", dueDate: due("2026-06-10"), status: "paid" },
      { id: "c", dueDate: null, status: "pending" },
      { id: "d", dueDate: due("2026-06-20"), status: "due" },
    ];
    expect(nextDueBill(bills)?.id).toBe("d");
    expect(nextDueBill([])).toBeUndefined();
  });
});
