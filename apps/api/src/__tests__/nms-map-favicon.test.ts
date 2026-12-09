import { describe, expect, it } from "vitest";
import { computeLogoVersion, decodeFaviconPayload } from "../routes/system.routes";
import {
  computeNmsOnuDelta,
  computeNmsPayloadHash,
  normalizeNmsOlts
} from "../services/nms.service";

describe("Dynamic ISP Favicon & NMS Delta Sync", () => {
  it("decodes base64 ISP logo into favicon buffer and handles empty fallback", () => {
    const samplePng = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
    const decoded = decodeFaviconPayload(`data:image/png;base64,${samplePng}`);
    expect(decoded).not.toBeNull();
    expect(decoded?.contentType).toBe("image/png");
    expect(decoded?.buffer.byteLength).toBe(8);

    const decodedJpg = decodeFaviconPayload(`data:image/jpg;base64,${samplePng}`);
    expect(decodedJpg?.contentType).toBe("image/jpeg");

    expect(decodeFaviconPayload(null)).toBeNull();
    expect(decodeFaviconPayload("https://example.com/logo.png")).toBeNull();

    const v1 = computeLogoVersion("data:image/png;base64,abc", new Date("2026-12-09T00:00:00Z"));
    const v2 = computeLogoVersion("data:image/png;base64,xyz", new Date("2026-12-09T00:00:00Z"));
    expect(v1).toHaveLength(10);
    expect(v1).not.toBe(v2);
  });

  it("normalizes OLT/ONU rows, correlates Billing PPPoE users, and computes minimal deltas", () => {
    const subMap = new Map<string, string>([["brayen@isp", "sub-1"]]);
    const { olts, onus } = normalizeNmsOlts(
      [
        {
          name: "OLT-PUSAT",
          host: "192.168.0.97",
          rows: [
            {
              index: "1.1.1",
              name: "BRAYEN HOUSE",
              mac: "aa:bb:cc:dd:ee:01",
              status: "Online",
              rx: -18.423,
              rxDrop: 0.2,
              pppoe: { username: "BRAYEN@ISP", address: "10.200.1.2", routerName: "CCR", txBps: 1200, rxBps: 5400 }
            },
            {
              index: "1.1.2",
              name: "TEST OFFLINE",
              mac: "aa:bb:cc:dd:ee:02",
              status: "Offline",
              rx: null
            }
          ]
        }
      ],
      subMap
    );

    expect(olts).toHaveLength(1);
    expect(onus).toHaveLength(2);
    expect(onus[0].subscriptionId).toBe("sub-1");
    expect(onus[0].macAddress).toBe("AA:BB:CC:DD:EE:01");
    expect(onus[0].rxPower).toBe(-18.42);
    expect(onus[1].subscriptionId).toBeNull();

    const hashA = computeNmsPayloadHash(onus);
    const hashB = computeNmsPayloadHash([...onus]);
    expect(hashA).toBe(hashB);

    const existing = onus.map((o, idx) => ({
      id: `row-${idx}`,
      ...o
    }));

    // Identical state -> zero creates, updates, or deletes
    const noChangeDelta = computeNmsOnuDelta(onus, existing);
    expect(noChangeDelta.toCreate).toHaveLength(0);
    expect(noChangeDelta.toUpdate).toHaveLength(0);
    expect(noChangeDelta.toDeleteIds).toHaveLength(0);

    // Mutate only 1 ONU RX & remove 1 ONU
    const nextChanged = [{ ...onus[0], rxPower: -26.5 }];
    const changedDelta = computeNmsOnuDelta(nextChanged, existing);
    expect(changedDelta.toCreate).toHaveLength(0);
    expect(changedDelta.toUpdate).toHaveLength(1);
    expect(changedDelta.toUpdate[0].id).toBe("row-0");
    expect(changedDelta.toDeleteIds).toEqual(["row-1"]);
  });
});
