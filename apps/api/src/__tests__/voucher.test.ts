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

  it("supports lowercase, uppercase, mixed, and numeric voucher code charsets", () => {
    const lower = generateSafeCode(8, "vc", "ALPHANUM_LOWER");
    expect(lower).toMatch(/^vc[a-z2-9]{8}$/);

    const numeric = generateSafeCode(6, "11", "NUMERIC");
    expect(numeric).toMatch(/^11[0-9]{6}$/);

    const alphaUpper = generateSafeCode(6, "", "ALPHA_UPPER");
    expect(alphaUpper).toMatch(/^[A-Z]{6}$/);

    const alphaLower = generateSafeCode(6, "", "ALPHA_LOWER");
    expect(alphaLower).toMatch(/^[a-z]{6}$/);

    const mixed = generateSafeCode(10, "", "ALPHANUM_MIXED");
    expect(mixed).toMatch(/^[A-Za-z2-9]{10}$/);
  });
});
