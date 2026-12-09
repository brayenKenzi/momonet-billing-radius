import { describe, expect, it } from "vitest";
import { parseMikrotikRateLimitToMbps } from "../services/libreqos.service";
import { normalizeGenieDevice } from "../services/genieacs.service";
import { computeTicketSlaMinutes } from "../services/telegram.service";

describe("phase 3 & 4 network automation helpers", () => {
  it("parses MikroTik rate limit strings to Mbps for LibreQoS", () => {
    expect(parseMikrotikRateLimitToMbps("10M/20M")).toEqual({ uploadMbps: 10, downloadMbps: 20 });
    expect(parseMikrotikRateLimitToMbps("512k/5M 1M/10M 512k/5M 10/10 8")).toEqual({
      uploadMbps: 0.51,
      downloadMbps: 5
    });
    expect(parseMikrotikRateLimitToMbps("1G/1G")).toEqual({ uploadMbps: 1000, downloadMbps: 1000 });
  });

  it("normalizes GenieACS raw device JSON into ONT fields", () => {
    const now = new Date("2026-12-09T12:00:00Z").getTime();
    const dev = normalizeGenieDevice(
      {
        _id: "00259E-EG8145V5-HWTC12345678",
        _lastInform: "2026-12-09T11:55:00Z",
        _tags: ["PPPoE"],
        _deviceId: {
          _Manufacturer: "Huawei",
          _ProductClass: "EG8145V5",
          _SerialNumber: "HWTC12345678"
        },
        VirtualParameters: {
          pppoeUsername: { _value: "budi@momonet" },
          pppoeIP: { _value: "10.20.1.5" },
          RXPower: { _value: -19.4 },
          ssid24: { _value: "MomoNet_Budi" }
        }
      },
      now
    );

    expect(dev.online).toBe(true);
    expect(dev.serialNumber).toBe("HWTC12345678");
    expect(dev.pppoeUsername).toBe("budi@momonet");
    expect(dev.rxPower).toBe(-19.4);
    expect(dev.ssid24).toBe("MomoNet_Budi");
  });

  it("computes ticket response and resolution SLA minutes", () => {
    const created = new Date("2026-12-09T10:00:00Z");
    const responded = new Date("2026-12-09T10:15:00Z");
    const resolved = new Date("2026-12-09T11:30:00Z");
    expect(computeTicketSlaMinutes(created, responded, resolved)).toEqual({
      responseMinutes: 15,
      resolutionMinutes: 90
    });
  });
});
