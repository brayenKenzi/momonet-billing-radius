import { describe, expect, it } from "vitest";
import {
  calculatePpnAmount,
  calculateProrataAmount,
  computeExtendedIsolateDate,
  computeNextIsolateDate,
  computePlanChangeProrata
} from "../services/billing.service";

describe("billing calculations", () => {
  it("calculates prorata proportionally for partial month", () => {
    const start = new Date(2026, 11, 16); // 16 Dec 2026 (31 days -> 16 days remaining)
    const end = new Date(2026, 11, 31);
    const amount = calculateProrataAmount(155000, start, end);
    expect(amount).toBe(80000);
  });

  it("calculates PPN correctly only when enabled", () => {
    expect(calculatePpnAmount(100000, true, 11)).toBe(11000);
    expect(calculatePpnAmount(100000, false, 11)).toBe(0);
  });

  it("computes next isolate date for SIKLUS_BULAN, SIKLUS_TETAP, SIKLUS_PROFILE", () => {
    const base = new Date(2026, 11, 9);
    const bulan = computeNextIsolateDate({
      baseDate: base,
      cycle: "SIKLUS_BULAN",
      activeDays: 30,
      monthlyIsolateDay: 20
    });
    expect(bulan.getFullYear()).toBe(2027);
    expect(bulan.getMonth()).toBe(0);
    expect(bulan.getDate()).toBe(20);

    const profile = computeNextIsolateDate({
      baseDate: base,
      cycle: "SIKLUS_PROFILE",
      activeDays: 30,
      monthlyIsolateDay: 20
    });
    expect(profile.getDate()).toBe(8);
  });

  it("extends suspended invoice from payment date vs isolate date per setting", () => {
    const prevIsolate = new Date(2026, 11, 1);
    const paidAt = new Date(2026, 11, 10);

    const fromPay = computeExtendedIsolateDate({
      wasSuspendedOrIsolated: true,
      previousIsolateDate: prevIsolate,
      paidAt,
      cycle: "SIKLUS_TETAP",
      activeDays: 30,
      setting: { suspendedExtensionMode: "FROM_PAYMENT_DATE", monthlyIsolateDay: 20 }
    });
    expect(fromPay.getDate()).toBe(10);

    const fromIsolate = computeExtendedIsolateDate({
      wasSuspendedOrIsolated: true,
      previousIsolateDate: prevIsolate,
      paidAt,
      cycle: "SIKLUS_TETAP",
      activeDays: 30,
      setting: { suspendedExtensionMode: "FROM_ISOLATE_DATE", monthlyIsolateDay: 20 }
    });
    expect(fromIsolate.getDate()).toBe(1);
  });

  it("computes mid-month upgrade, downgrade, same-price, and expired prorata", () => {
    const cycleStart = new Date(2026, 11, 1);
    const cycleEnd = new Date(2026, 11, 31); // 30 days
    const midMonth = new Date(2026, 11, 16); // 15 remaining days

    const upgrade = computePlanChangeProrata({
      oldPrice: 150000,
      newPrice: 250000,
      oldActiveDays: 30,
      cycle: "SIKLUS_TETAP",
      activeDate: cycleStart,
      isolateDate: cycleEnd,
      applyPpn: true,
      ppnRate: 11,
      now: midMonth
    });
    expect(upgrade.changeType).toBe("UPGRADE");
    expect(upgrade.totalDays).toBe(30);
    expect(upgrade.remainingDays).toBe(15);
    expect(upgrade.prorataSubtotal).toBe(50000);
    expect(upgrade.ppnAmount).toBe(5500);
    expect(upgrade.prorataTotal).toBe(55500);

    const downgrade = computePlanChangeProrata({
      oldPrice: 250000,
      newPrice: 150000,
      oldActiveDays: 30,
      cycle: "SIKLUS_TETAP",
      activeDate: cycleStart,
      isolateDate: cycleEnd,
      applyPpn: true,
      ppnRate: 11,
      now: midMonth
    });
    expect(downgrade.changeType).toBe("DOWNGRADE");
    expect(downgrade.prorataSubtotal).toBe(-50000);
    expect(downgrade.ppnAmount).toBe(0);
    expect(downgrade.prorataTotal).toBe(-50000);

    const samePrice = computePlanChangeProrata({
      oldPrice: 150000,
      newPrice: 150000,
      oldActiveDays: 30,
      cycle: "SIKLUS_TETAP",
      activeDate: cycleStart,
      isolateDate: cycleEnd,
      applyPpn: false,
      ppnRate: 11,
      now: midMonth
    });
    expect(samePrice.changeType).toBe("SAME_PRICE");
    expect(samePrice.prorataTotal).toBe(0);

    const expired = computePlanChangeProrata({
      oldPrice: 150000,
      newPrice: 250000,
      oldActiveDays: 30,
      cycle: "SIKLUS_TETAP",
      activeDate: cycleStart,
      isolateDate: cycleEnd,
      applyPpn: true,
      ppnRate: 11,
      now: new Date(2027, 0, 2)
    });
    expect(expired.remainingDays).toBe(0);
    expect(expired.prorataTotal).toBe(0);
  });
});
