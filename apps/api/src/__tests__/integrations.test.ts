import crypto from "crypto";
import { describe, expect, it } from "vitest";
import {
  createTripaySignature,
  verifyTripayCallbackSignature
} from "../services/tripay.service";
import { renderTemplate } from "../services/fonnte.service";

describe("Tripay & Fonnte helpers", () => {
  it("creates and validates Tripay HMAC-SHA256 signatures", () => {
    const privateKey = "priv_test_key_123";
    const sig = createTripaySignature({
      merchantCode: "T1234",
      merchantRef: "INV-20261209-111111",
      amount: 150000,
      privateKey
    });
    expect(sig).toHaveLength(64);

    const rawBody = JSON.stringify({ reference: "DEV-T123", status: "PAID" });
    const cbSig = crypto.createHmac("sha256", privateKey).update(rawBody).digest("hex");
    expect(verifyTripayCallbackSignature(rawBody, cbSig, privateKey)).toBe(true);
    expect(verifyTripayCallbackSignature(rawBody, "deadbeef", privateKey)).toBe(false);
  });

  it("renders WA templates with dynamic variables and preserves unknown tags", () => {
    const body = "Halo *{nama}*, tagihan {no_invoice} sebesar {nominal}. {unknown}";
    const rendered = renderTemplate(body, {
      nama: "Budi",
      no_invoice: "INV-001",
      nominal: "Rp 150.000"
    });
    expect(rendered).toBe("Halo *Budi*, tagihan INV-001 sebesar Rp 150.000. {unknown}");
  });
});
