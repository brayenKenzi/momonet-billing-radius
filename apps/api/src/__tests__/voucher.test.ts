import { describe, expect, it } from "vitest";
import {
  calculateBhpUso,
  canMitraAfford,
  generateSafeCode,
  renderVoucherRowHtml
} from "../services/voucher.service";

describe("voucher & mitra helpers", () => {
  it("generates unambiguous safe codes without 0/O/1/I", () => {
    for (let i = 0; i < 20; i++) {
      const code = generateSafeCode(8, "MN-");
      expect(code.startsWith("MN-")).toBe(true);
      expect(code).toHaveLength(11);
      expect(code.slice(3)).not.toMatch(/[0O1I]/);
    }
  });

  it("checks mitra balance plus debt limit correctly", () => {
    expect(canMitraAfford(50000, 20000, 70000)).toBe(true);
    expect(canMitraAfford(50000, 20000, 71000)).toBe(false);
  });

  it("renders voucher HTML template placeholders cleanly", () => {
    const html = renderVoucherRowHtml("<b>#username#</b> - #harga# (#dns#)", {
      username: "MN7788",
      harga: "Rp 5.000",
      dns: "hotspot.momonet.id"
    });
    expect(html).toBe("<b>MN7788</b> - Rp 5.000 (hotspot.momonet.id)");
  });

  it("calculates BHP 0.5% and USO 1.25%", () => {
    const res = calculateBhpUso(10000000);
    expect(res.bhpAmount).toBe(50000);
    expect(res.usoAmount).toBe(125000);
    expect(res.totalObligation).toBe(175000);
  });
});
