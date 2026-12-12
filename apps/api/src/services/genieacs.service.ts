import { isMasterContext, prisma } from "../lib/db";

export interface NormalizedAcsDevice {
  id: string;
  serialNumber: string;
  manufacturer: string;
  productClass: string;
  pppoeUsername: string | null;
  pppoeIp: string | null;
  tr069Ip: string | null;
  ssid24: string | null;
  ssid5: string | null;
  rxPower: number | null;
  temperature: number | null;
  uptimeSec: number | null;
  lastInform: string | null;
  online: boolean;
  tags: string[];
}

function getNestedValue(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  let curr: unknown = obj;
  for (const p of parts) {
    if (!curr || typeof curr !== "object") return undefined;
    curr = (curr as Record<string, unknown>)[p];
  }
  if (curr && typeof curr === "object" && "_value" in curr) {
    return (curr as { _value: unknown })._value;
  }
  return curr;
}

function pickFirst(obj: unknown, paths: string[]): unknown {
  for (const p of paths) {
    const val = getNestedValue(obj, p);
    if (val !== undefined && val !== null && val !== "") return val;
  }
  return undefined;
}

export function normalizeGenieDevice(raw: Record<string, unknown>, nowMs = Date.now()): NormalizedAcsDevice {
  const deviceId = String(raw._id || "");
  const lastInformStr = raw._lastInform ? String(raw._lastInform) : null;
  const lastInformMs = lastInformStr ? new Date(lastInformStr).getTime() : 0;
  const online = lastInformMs > 0 && nowMs - lastInformMs < 15 * 60 * 1000;

  const idObj = (raw._deviceId || {}) as Record<string, unknown>;
  const serialNumber = String(
    idObj._SerialNumber ||
      pickFirst(raw, ["InternetGatewayDevice.DeviceInfo.SerialNumber", "Device.DeviceInfo.SerialNumber"]) ||
      deviceId.split("-").pop() ||
      "-"
  );
  const manufacturer = String(
    idObj._Manufacturer ||
      pickFirst(raw, ["InternetGatewayDevice.DeviceInfo.Manufacturer", "Device.DeviceInfo.Manufacturer"]) ||
      "-"
  );
  const productClass = String(
    idObj._ProductClass ||
      pickFirst(raw, ["InternetGatewayDevice.DeviceInfo.ProductClass", "Device.DeviceInfo.ProductClass"]) ||
      "-"
  );

  const pppoeUsername = pickFirst(raw, [
    "VirtualParameters.pppoeUsername",
    "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username",
    "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username",
    "Device.PPP.Interface.1.Username"
  ]);

  const pppoeIp = pickFirst(raw, [
    "VirtualParameters.pppoeIP",
    "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress",
    "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ExternalIPAddress"
  ]);

  const tr069Url = String(
    pickFirst(raw, [
      "InternetGatewayDevice.ManagementServer.ConnectionRequestURL",
      "Device.ManagementServer.ConnectionRequestURL"
    ]) || ""
  );
  const tr069IpMatch = tr069Url.match(/https?:\/\/([^:/]+)/i);

  const ssid24 = pickFirst(raw, [
    "VirtualParameters.ssid24",
    "InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID",
    "Device.WiFi.SSID.1.SSID"
  ]);
  const ssid5 = pickFirst(raw, [
    "VirtualParameters.ssid5",
    "InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID",
    "Device.WiFi.SSID.2.SSID"
  ]);

  const rxRaw = pickFirst(raw, [
    "VirtualParameters.RXPower",
    "InternetGatewayDevice.WANDevice.1.X_GponInterfaceConfig.RXPower",
    "InternetGatewayDevice.WANDevice.1.X_CT-COM_EponInterfaceConfig.RXPower",
    "InternetGatewayDevice.WANDevice.1.X_ZTE-COM_WANPONInterfaceConfig.RxPower",
    "Device.Optical.Interface.1.RxPower"
  ]);
  let rxNum = rxRaw !== undefined ? Number(rxRaw) : null;
  if (rxNum !== null && Number.isNaN(rxNum)) rxNum = null;
  if (rxNum !== null && rxNum > 100) {
    // Beberapa ONT melapor dalam 0.01 dBm atau uW
    rxNum = Number((rxNum / 100 - 40).toFixed(2));
  }

  const tempRaw = pickFirst(raw, [
    "VirtualParameters.Temp",
    "InternetGatewayDevice.WANDevice.1.X_GponInterfaceConfig.TransceiverTemperature",
    "InternetGatewayDevice.DeviceInfo.TemperatureStatus.TemperatureSensor.1.Value"
  ]);
  const uptimeRaw = pickFirst(raw, [
    "InternetGatewayDevice.DeviceInfo.UpTime",
    "Device.DeviceInfo.UpTime"
  ]);

  return {
    id: deviceId,
    serialNumber,
    manufacturer,
    productClass,
    pppoeUsername: pppoeUsername ? String(pppoeUsername) : null,
    pppoeIp: pppoeIp ? String(pppoeIp) : null,
    tr069Ip: tr069IpMatch ? tr069IpMatch[1] : null,
    ssid24: ssid24 ? String(ssid24) : null,
    ssid5: ssid5 ? String(ssid5) : null,
    rxPower: rxNum,
    temperature: tempRaw !== undefined && !Number.isNaN(Number(tempRaw)) ? Number(tempRaw) : null,
    uptimeSec: uptimeRaw !== undefined && !Number.isNaN(Number(uptimeRaw)) ? Number(uptimeRaw) : null,
    lastInform: lastInformStr,
    online,
    tags: Array.isArray(raw._tags) ? raw._tags.map(String) : []
  };
}

export async function getGenieAcsUrl(_tenantId = "default"): Promise<string> {
  const sys = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const rawUrl = isMasterContext()
    ? process.env.GENIEACS_NBI_URL || sys?.genieacsNbiUrl || "http://172.25.0.1:7557"
    : sys?.genieacsNbiUrl || "";
  if (!rawUrl.trim()) {
    throw new Error("GenieACS NBI URL belum dikonfigurasi");
  }
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("GenieACS NBI URL harus menggunakan protokol http atau https");
  }
  return parsed.toString().replace(/\/$/, "");
}

export async function listGenieDevices(limit = 300, tenantId = "default"): Promise<NormalizedAcsDevice[]> {
  const baseUrl = await getGenieAcsUrl(tenantId);
  const projection = [
    "_id",
    "_lastInform",
    "_tags",
    "_deviceId",
    "VirtualParameters",
    "InternetGatewayDevice.DeviceInfo",
    "InternetGatewayDevice.ManagementServer.ConnectionRequestURL",
    "InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID",
    "InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID",
    "InternetGatewayDevice.WANDevice.1"
  ].join(",");

  const resp = await fetch(
    `${baseUrl}/devices?projection=${encodeURIComponent(projection)}&limit=${limit}`,
    { signal: AbortSignal.timeout(7000) }
  );
  if (!resp.ok) {
    throw new Error(`GenieACS NBI HTTP ${resp.status}`);
  }
  const items = (await resp.json()) as Array<Record<string, unknown>>;
  return items.map((d) => normalizeGenieDevice(d));
}

export async function enqueueGenieTask(
  deviceId: string,
  taskPayload: Record<string, unknown>,
  tenantId = "default"
): Promise<unknown> {
  const baseUrl = await getGenieAcsUrl(tenantId);
  const resp = await fetch(
    `${baseUrl}/devices/${encodeURIComponent(deviceId)}/tasks?connection_request`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(taskPayload),
      signal: AbortSignal.timeout(10000)
    }
  );
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`GenieACS Task gagal (${resp.status}): ${text}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    return { status: "queued", raw: text };
  }
}

export async function setGenieWifi(params: {
  deviceId: string;
  band: "2.4" | "5";
  ssid?: string;
  password?: string;
  tenantId?: string;
}) {
  const wlanIdx = params.band === "5" ? 5 : 1;
  const parameterValues: Array<[string, string, string]> = [];
  if (params.ssid && params.ssid.trim()) {
    parameterValues.push([
      `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${wlanIdx}.SSID`,
      params.ssid.trim(),
      "xsd:string"
    ]);
  }
  if (params.password && params.password.trim()) {
    parameterValues.push([
      `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${wlanIdx}.PreSharedKey.1.PreSharedKey`,
      params.password.trim(),
      "xsd:string"
    ]);
    parameterValues.push([
      `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${wlanIdx}.KeyPassphrase`,
      params.password.trim(),
      "xsd:string"
    ]);
  }
  if (parameterValues.length === 0) {
    throw new Error("SSID atau Password Wi-Fi wajib diisi");
  }
  return enqueueGenieTask(
    params.deviceId,
    {
      name: "setParameterValues",
      parameterValues
    },
    params.tenantId || "default"
  );
}
