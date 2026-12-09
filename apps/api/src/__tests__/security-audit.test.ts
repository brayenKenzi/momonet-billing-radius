import { describe, expect, it } from "vitest";
import { isIpAllowedByWhitelist } from "../lib/auth";
import { decryptSecret, encryptSecret } from "../lib/crypto";
import { escapeMikrotikString, formatMikrotikSecretLine } from "../routes/core.routes";
import { maskCustomerName, validateLogoUrl } from "../routes/system.routes";
import { verifyTripayCallbackSignature } from "../services/tripay.service";
import { validateOltTarget } from "../services/olt.service";
import { escapeHtml, renderVoucherRowHtml, sanitizeHtmlTemplate } from "../services/voucher.service";

describe("security & sanitization audit", () => {
  it("strips dangerous script tags and event handlers from voucher templates", () => {
    const dirty = `<div onclick="alert(1)"><script>fetch('/steal')</script>#username#</div>`;
    const rendered = renderVoucherRowHtml(dirty, { username: "<img src=x onerror=alert(1)>" });
    expect(rendered).not.toContain("<script>");
    expect(rendered).not.toContain("onclick=");
    expect(rendered).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(sanitizeHtmlTemplate(`<a href="javascript:alert(1)">x</a>`)).not.toContain("javascript:");
    expect(escapeHtml(`A & "B"`)).toBe("A &amp; &quot;B&quot;");
  });

  it("rejects malicious OLT SNMP flags or hostnames", () => {
    expect(() => validateOltTarget("10.10.10.20", "public")).not.toThrow();
    expect(() => validateOltTarget("10.10.10.20; rm -rf /", "public")).toThrow();
    expect(() => validateOltTarget("10.10.10.20", "-v3")).toThrow();
  });

  it("enforces IP and CIDR whitelist correctly", () => {
    expect(isIpAllowedByWhitelist("127.0.0.1", "10.10.10.0/24")).toBe(true);
    expect(isIpAllowedByWhitelist("10.10.10.50", "10.10.10.0/24")).toBe(true);
    expect(isIpAllowedByWhitelist("192.168.1.50", "10.10.10.0/24")).toBe(false);
    expect(isIpAllowedByWhitelist("192.168.1.50", "")).toBe(true);
  });

  it("encrypts and decrypts PPPoE secret credentials accurately", () => {
    const plain = "P@ssw0rd!#MomoNet2026";
    const encrypted = encryptSecret(plain);
    expect(encrypted).not.toBe(plain);
    expect(decryptSecret(encrypted)).toBe(plain);
  });

  it("escapes quotes and newlines in MikroTik secret export lines", () => {
    expect(escapeMikrotikString(`user"name\nnext`)).toBe(`user\\"name next`);
    const line = formatMikrotikSecretLine({
      username: 'br"ayen',
      password: 'pw\\1"2',
      serviceCategory: "PPP",
      profileName: "20Mbps",
      customerName: 'BRAYEN "VIP"',
      staticIp: "10.20.30.40"
    });
    expect(line).toContain('/ppp secret add name="br\\"ayen"');
    expect(line).toContain('password="pw\\\\1\\"2"');
    expect(line).toContain('remote-address="10.20.30.40"');
    expect(line).toContain('comment="BRAYEN \\"VIP\\""');
  });

  it("validates ISP logo URLs and rejects SVG/script payloads", () => {
    expect(validateLogoUrl("")).toBeNull();
    expect(validateLogoUrl("https://cdn.example.com/logo.png")).toBe("https://cdn.example.com/logo.png");
    expect(validateLogoUrl("data:image/png;base64,iVBORw0KGgo=")).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(() => validateLogoUrl("data:image/svg+xml;base64,PHN2Zz4=")).toThrow();
    expect(() => validateLogoUrl("javascript:alert(1)")).toThrow();
  });

  it("isolates Tripay callback HMAC signatures between billing and PPOB merchants", () => {
    const crypto = require("crypto") as typeof import("crypto");
    const raw = JSON.stringify({ reference: "T999", status: "PAID", total_amount: 50000 });
    const ppobKey = "ppob_private_secret_key";
    const billingKey = "billing_private_secret_key";
    const sig = crypto.createHmac("sha256", ppobKey).update(raw).digest("hex");
    expect(verifyTripayCallbackSignature(raw, sig, ppobKey)).toBe(true);
    expect(verifyTripayCallbackSignature(raw, sig, billingKey)).toBe(false);
  });

  it("masks customer names on public isolir lookup endpoint", () => {
    expect(maskCustomerName("BRAYEN KENZI")).toBe("BR***N KE**I");
    expect(maskCustomerName("ALI")).toBe("A*I");
    expect(maskCustomerName("AB")).toBe("A*");
  });
});
