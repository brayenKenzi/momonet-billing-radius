import crypto from "crypto";
import { describe, expect, it } from "vitest";
import {
  createTripaySignature,
  verifyTripayCallbackSignature
} from "../services/tripay.service";
import {
  buildInvoiceVariables,
  buildRegistrationVariables,
  buildTicketVariables,
  buildVoucherVariables,
  renderTemplate
} from "../services/fonnte.service";
import { RLRADIUS_WA_TEMPLATES, WA_TEMPLATE_META_BY_TRIGGER } from "../services/wa-templates";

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

  it("renders all 8 RLRadius WA templates with zero unresolved placeholders", () => {
    expect(RLRADIUS_WA_TEMPLATES).toHaveLength(8);

    const regVars = buildRegistrationVariables({
      customerName: "BRAYEN",
      serviceNumber: "261209001",
      phone: "6285156525848",
      installAddress: "Jl. Merdeka No. 10",
      packageName: "HOME 20M",
      price: 150000,
      billingType: "Pascabayar",
      activeDate: new Date("2026-12-01T00:00:00Z"),
      isolateDate: new Date("2027-01-01T00:00:00Z"),
      clientAreaUrl: "https://billing.brayenkenzi.my.id/portal"
    });
    const invVars = buildInvoiceVariables({
      customerName: "BRAYEN",
      serviceNumber: "261209001",
      invoiceNumber: "INV-202612-001",
      totalAmount: 150000,
      dueDate: new Date("2026-12-20T00:00:00Z"),
      packageName: "HOME 20M",
      payLink: "https://billing.brayenkenzi.my.id/portal",
      channel: "QRIS Tripay",
      paidAt: new Date("2026-12-09T10:00:00Z"),
      isolateDate: new Date("2027-01-09T00:00:00Z")
    });
    const tktVars = buildTicketVariables({
      ticketNumber: "TKT-123456",
      serviceNumber: "261209001",
      title: "Modem LOS Merah",
      description: "Putus kabel depan rumah",
      customerName: "BRAYEN",
      phone: "6285156525848",
      address: "Jl. Merdeka No. 10",
      status: "DIJADWALKAN",
      createdAt: new Date("2026-12-09T09:00:00Z"),
      updatedAt: new Date("2026-12-09T11:00:00Z"),
      scheduledAt: new Date("2026-12-09T14:00:00Z")
    });
    const vcrVars = buildVoucherVariables({
      voucherCode: "VCR-998877",
      packageName: "Voucher 24 Jam",
      price: 5000,
      validityLabel: "1 Hari",
      quotaLimit: "Unlimited",
      durationLimit: "24 Jam",
      activeAt: new Date("2026-12-09T08:00:00Z"),
      expiredAt: new Date("2026-12-10T08:00:00Z"),
      outletName: "Outlet Pusat",
      loginUrl: "http://hotspot.local/login?code=VCR-998877"
    });

    const varsByTrigger = {
      REGISTRASI: regVars,
      PENAGIHAN: invVars,
      ISOLIR: invVars,
      LUNAS: invVars,
      TIKET_MASUK: tktVars,
      UPDATE_TIKET: tktVars,
      JADWAL_TIKET: tktVars,
      KIRIM_VOUCHER: vcrVars
    } as const;

    for (const tpl of RLRADIUS_WA_TEMPLATES) {
      const rendered = renderTemplate(tpl.defaultBody, varsByTrigger[tpl.triggerType]);
      expect(rendered, `Template ${tpl.triggerType} has leftover placeholder`).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
    }

    // Verify RLRadius typo alias `{porfile}` and legacy aliases also work
    expect(renderTemplate("{porfile} - {harga_jual}", vcrVars)).toBe("Voucher 24 Jam - Rp 5.000");
    expect(renderTemplate("{nama} - {no_invoice}", invVars)).toBe("BRAYEN - INV-202612-001");
    expect(WA_TEMPLATE_META_BY_TRIGGER.KIRIM_VOUCHER.variables).toContain("{kode_voucher}");
  });
});
