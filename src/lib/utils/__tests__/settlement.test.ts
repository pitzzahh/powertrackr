import { describe, it, expect } from "vitest";
import { outstandingFor, settle, totalOutstanding } from "#lib/utils/settlement.js";

describe("settle", () => {
  it("is pending with no payments, partial with some, paid when covered", () => {
    expect(settle(100, [])).toEqual({ charged: 100, paid: 0, remaining: 100, status: "pending" });
    expect(settle(100, [{ amount: 40 }])).toEqual({
      charged: 100,
      paid: 40,
      remaining: 60,
      status: "partial",
    });
    expect(settle(100, [{ amount: 40 }, { amount: 60 }]).status).toBe("paid");
  });

  it("rounds cents so float sums settle", () => {
    expect(settle(0.3, [{ amount: 0.1 }, { amount: 0.2 }])).toMatchObject({
      remaining: 0,
      status: "paid",
    });
  });

  it("treats a zero charge as settled and never reports a negative remainder", () => {
    expect(settle(0, []).status).toBe("paid");
    expect(settle(50, [{ amount: 60 }])).toMatchObject({ remaining: 0, status: "paid" });
  });
});

describe("outstandingFor / totalOutstanding", () => {
  it("owes charge minus paid, nothing once marked paid or when not yet charged", () => {
    expect(outstandingFor({ charged: 100, paid: 30, status: "partial" })).toBe(70);
    expect(outstandingFor({ charged: 100, paid: 0, status: "paid" })).toBe(0);
    expect(outstandingFor({ charged: null, paid: 0, status: "pending" })).toBe(0);
  });

  it("sums the periods into a running balance", () => {
    expect(
      totalOutstanding([
        { charged: 100, paid: 30, status: "partial" },
        { charged: 50.25, paid: 0, status: "pending" },
        { charged: 80, paid: 80, status: "paid" },
      ])
    ).toBe(120.25);
  });
});
