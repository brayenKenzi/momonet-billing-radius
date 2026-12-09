import { prisma } from "../lib/db";
import { decryptSecret } from "../lib/crypto";

export async function sendTelegramAlert(message: string): Promise<{ ok: boolean; error?: string }> {
  const sys = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const chatId = sys?.telegramGroupId;
  const botToken = sys?.telegramBotTokenEnc ? decryptSecret(sys.telegramBotTokenEnc) : "";

  if (!chatId || !botToken) {
    return { ok: false, error: "Bot Token atau Group ID Telegram belum dikonfigurasi" };
  }

  const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: "Markdown"
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    return { ok: false, error: `Telegram HTTP ${resp.status}: ${errText}` };
  }
  return { ok: true };
}

export function computeTicketSlaMinutes(
  createdAt: Date,
  respondedAt: Date | null,
  resolvedAt: Date | null
): { responseMinutes: number | null; resolutionMinutes: number | null } {
  const responseMinutes = respondedAt
    ? Math.max(0, Math.round((respondedAt.getTime() - createdAt.getTime()) / 60000))
    : null;
  const resolutionMinutes = resolvedAt
    ? Math.max(0, Math.round((resolvedAt.getTime() - createdAt.getTime()) / 60000))
    : null;
  return { responseMinutes, resolutionMinutes };
}
