import { FastifyInstance } from "fastify";
import {
  couponSchema,
  generateVoucherBatchSchema,
  mitraSchema,
  operatingTransactionSchema,
  topupCreateSchema,
  voucherProfileSchema,
  voucherTemplateSchema
} from "@momonet/shared";
import { prisma } from "../lib/db";
import { hashPassword } from "../lib/crypto";
import { getEffectiveTenantId, requirePermission } from "../lib/auth";
import {
  calculateBhpUso,
  canMitraAfford,
  generateSafeCode,
  getVoucherRadiusGroupKey,
  removeVoucherFromRadius,
  removeVouchersBatchFromRadius,
  renderVoucherRowHtml,
  setVoucherMacLockInRadius,
  syncVoucherProfileToRadius,
  syncVouchersBatchToRadius,
  VOUCHER_CHARSETS
} from "../services/voucher.service";
import { listOfflineSessions, listOnlineSessions } from "../services/radius-sync.service";
import { enqueueCoaDisconnect } from "../lib/queues";

function resolveVoucherCompute(d: {
  quotaUnit: string;
  quotaValue: number;
  durationUnit: string;
  durationValue: number;
  activeUnit: string;
  activeValue: number;
  price: number;
  commission: number;
}) {
  const quotaMb =
    d.quotaUnit === "UNLIMITED" || d.quotaValue <= 0
      ? null
      : d.quotaUnit === "GB"
        ? d.quotaValue * 1024
        : d.quotaValue;
  const durationMin =
    d.durationUnit === "UNLIMITED" || d.durationValue <= 0
      ? null
      : d.durationUnit === "HARI"
        ? d.durationValue * 1440
        : d.durationUnit === "JAM"
          ? d.durationValue * 60
          : d.durationValue;
  const activeTotalMin =
    d.activeUnit === "HARI"
      ? d.activeValue * 1440
      : d.activeUnit === "JAM"
        ? d.activeValue * 60
        : d.activeValue;
  if (durationMin !== null && durationMin > activeTotalMin) {
    throw new Error("Nilai durasi harus lebih kecil atau sama dengan Masa Aktif");
  }
  const activeDays = Math.max(1, Math.ceil(activeTotalMin / 1440));
  const hpp = Math.max(0, d.price - d.commission);
  return { quotaMb, durationMin, activeDays, hpp };
}

export async function registerVoucherMitraRoutes(app: FastifyInstance) {
  // === MITRA / RESELLER ===
  app.get("/api/mitra", { preHandler: [requirePermission("mitra.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const [rows, unusedGroups] = await Promise.all([
      prisma.mitra.findMany({
        where: { tenantId },
        include: { _count: { select: { vouchers: true, subscriptions: true } } },
        orderBy: { createdAt: "desc" }
      }),
      prisma.voucher.groupBy({
        by: ["mitraId"],
        where: { tenantId, status: "UNUSED", mitraId: { not: null } },
        _count: { id: true }
      })
    ]);
    const unusedMap = new Map(unusedGroups.map((g) => [g.mitraId!, g._count.id]));
    return rows.map((m) => ({
      ...m,
      passwordHash: undefined,
      unusedVouchers: unusedMap.get(m.id) || 0
    }));
  });

  app.post("/api/mitra/bulk", { preHandler: [requirePermission("mitra.update")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const b = (request.body || {}) as { ids?: string[]; action?: string };
    const ids = Array.isArray(b.ids) ? Array.from(new Set(b.ids.filter(Boolean))) : [];
    if (ids.length === 0) return reply.code(400).send({ error: "Pilih minimal 1 mitra" });
    if (b.action === "SET_ACTIVE" || b.action === "SET_INACTIVE") {
      await prisma.mitra.updateMany({
        where: { id: { in: ids }, tenantId },
        data: { isActive: b.action === "SET_ACTIVE" }
      });
      return { ok: true, affected: ids.length };
    }
    if (b.action === "DELETE") {
      await prisma.mitra.deleteMany({ where: { id: { in: ids }, tenantId } });
      return { ok: true, affected: ids.length };
    }
    return reply.code(400).send({ error: "Aksi tidak valid" });
  });

  app.post("/api/mitra", { preHandler: [requirePermission("mitra.create")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = mitraSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Data mitra tidak valid" });
    }
    const { password, joinedAt, username, ...rest } = parsed.data;
    const cleanUsername = username?.trim() || null;
    const created = await prisma.mitra.create({
      data: {
        ...rest,
        tenantId,
        email: rest.email?.trim() || null,
        identityNumber: rest.identityNumber?.trim() || null,
        uniqueCode: rest.uniqueCode?.trim() || null,
        username: cleanUsername,
        ...(password && password.trim() ? { passwordHash: hashPassword(password.trim()) } : {}),
        ...(joinedAt ? { joinedAt: new Date(joinedAt) } : {})
      }
    });
    return reply.code(201).send({ ...created, passwordHash: undefined });
  });

  app.put("/api/mitra/:id", { preHandler: [requirePermission("mitra.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = mitraSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Data mitra tidak valid" });
    }
    const { password, joinedAt, username, ...rest } = parsed.data;
    const updated = await prisma.mitra.update({
      where: { id },
      data: {
        ...rest,
        ...(rest.email !== undefined ? { email: rest.email?.trim() || null } : {}),
        ...(rest.identityNumber !== undefined ? { identityNumber: rest.identityNumber?.trim() || null } : {}),
        ...(rest.uniqueCode !== undefined ? { uniqueCode: rest.uniqueCode?.trim() || null } : {}),
        ...(username !== undefined ? { username: username?.trim() || null } : {}),
        ...(password && password.trim() ? { passwordHash: hashPassword(password.trim()) } : {}),
        ...(joinedAt ? { joinedAt: new Date(joinedAt) } : {})
      }
    });
    return { ...updated, passwordHash: undefined };
  });

  app.delete("/api/mitra/:id", { preHandler: [requirePermission("mitra.delete")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.mitra.delete({ where: { id } });
    return { ok: true };
  });

  // === TOPUP & MUTASI SALDO MITRA ===
  app.get("/api/topups", { preHandler: [requirePermission("mitra.wallet")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.topupInvoice.findMany({
      where: { mitra: { tenantId } },
      include: { mitra: true },
      orderBy: { createdAt: "desc" },
      take: 200
    });
  });

  app.post("/api/topups", { preHandler: [requirePermission("mitra.wallet")] }, async (request, reply) => {
    const parsed = topupCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Input topup tidak valid" });
    }
    const invNum = `TOP-${Date.now().toString().slice(-8)}`;
    const topup = await prisma.topupInvoice.create({
      data: {
        invoiceNumber: invNum,
        mitraId: parsed.data.mitraId,
        amount: parsed.data.amount,
        method: parsed.data.method,
        channel: parsed.data.channel,
        bankAccount: parsed.data.bankAccount || null,
        note: parsed.data.note || null,
        status: "UNPAID"
      },
      include: { mitra: true }
    });
    return reply.code(201).send(topup);
  });

  app.post("/api/topups/:id/approve", { preHandler: [requirePermission("mitra.wallet")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adminName = request.authUser?.fullName || "Admin";
    const result = await prisma.$transaction(async (tx) => {
      const topup = await tx.topupInvoice.findUnique({ where: { id } });
      if (!topup) throw new Error("Invoice topup tidak ditemukan");
      if (topup.status === "PAID") return topup;

      const updatedMitra = await tx.mitra.update({
        where: { id: topup.mitraId },
        data: { balance: { increment: topup.amount } }
      });

      await tx.walletMutation.create({
        data: {
          mitraId: topup.mitraId,
          category: "TOPUP_SALDO",
          description: `TopUp ${topup.invoiceNumber} (${topup.channel || topup.method})`,
          credit: topup.amount,
          debit: 0,
          balance: updatedMitra.balance
        }
      });

      return tx.topupInvoice.update({
        where: { id: topup.id },
        data: { status: "PAID", paidAt: new Date(), adminName }
      });
    }).catch((err) => {
      reply.code(400).send({ error: err instanceof Error ? err.message : "Gagal approve topup" });
      return null;
    });
    return result;
  });

  app.get("/api/mutations", { preHandler: [requirePermission("mitra.wallet")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.walletMutation.findMany({
      where: { mitra: { tenantId } },
      include: { mitra: true },
      orderBy: { createdAt: "desc" },
      take: 300
    });
  });

  // === VOUCHER PROFILES ===
  app.get("/api/voucher-profiles", { preHandler: [requirePermission("voucher.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.voucherProfile.findMany({
      where: { tenantId },
      include: { _count: { select: { vouchers: true } } },
      orderBy: { price: "asc" }
    });
  });

  app.post("/api/voucher-profiles/bulk", { preHandler: [requirePermission("voucher.update")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const b = (request.body || {}) as { ids?: string[]; action?: string };
    const ids = Array.isArray(b.ids) ? Array.from(new Set(b.ids.filter(Boolean))) : [];
    if (ids.length === 0) return reply.code(400).send({ error: "Pilih minimal 1 profile" });

    if (b.action === "SET_ACTIVE" || b.action === "SET_INACTIVE") {
      await prisma.voucherProfile.updateMany({
        where: { id: { in: ids }, tenantId },
        data: { isActive: b.action === "SET_ACTIVE" }
      });
      return { ok: true, affected: ids.length };
    }
    if (b.action === "DELETE") {
      const cnt = await prisma.voucher.count({ where: { profileId: { in: ids } } });
      if (cnt > 0) return reply.code(400).send({ error: "Sebagian profile masih memiliki voucher" });
      await prisma.voucherProfile.deleteMany({ where: { id: { in: ids }, tenantId } });
      return { ok: true, affected: ids.length };
    }
    return reply.code(400).send({ error: "Aksi bulk tidak valid" });
  });

  app.post("/api/voucher-profiles", { preHandler: [requirePermission("voucher.create")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = voucherProfileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Profile voucher tidak valid" });
    }
    const d = parsed.data;
    const cleanName = d.name.trim();
    const rawGroup = d.radiusGroup.trim() || `VC_${cleanName}`;
    const normalizedGroup = rawGroup
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (normalizedGroup.length < 2) {
      return reply.code(400).send({ error: "Nama Grup RADIUS minimal 2 karakter alfanumerik" });
    }

    let computed: ReturnType<typeof resolveVoucherCompute>;
    try {
      computed = resolveVoucherCompute(d);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Durasi tidak valid" });
    }

    const created = await prisma.voucherProfile.create({
      data: {
        ...d,
        tenantId,
        name: cleanName,
        radiusGroup: normalizedGroup,
        addressList: d.addressList?.trim() || null,
        rateLimit: d.rateLimit.trim(),
        quotaMb: computed.quotaMb,
        durationMin: computed.durationMin,
        activeDays: computed.activeDays,
        hpp: computed.hpp
      }
    });
    await syncVoucherProfileToRadius({
      groupKey: getVoucherRadiusGroupKey(created.id),
      mikrotikGroup: created.radiusGroup,
      rateLimit: created.rateLimit,
      addressList: created.addressList,
      sharedUsers: created.sharedUsers,
      quotaMb: created.quotaMb,
      durationMin: created.durationMin
    });
    return reply.code(201).send(created);
  });

  app.put("/api/voucher-profiles/:id", { preHandler: [requirePermission("voucher.update")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = voucherProfileSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Profile voucher tidak valid" });
    }
    const current = await prisma.voucherProfile.findUnique({ where: { id } });
    if (!current) return reply.code(404).send({ error: "Profile voucher tidak ditemukan" });

    const d = parsed.data;
    const merged = {
      quotaUnit: d.quotaUnit ?? current.quotaUnit,
      quotaValue: d.quotaValue ?? current.quotaValue,
      durationUnit: d.durationUnit ?? current.durationUnit,
      durationValue: d.durationValue ?? current.durationValue,
      activeUnit: d.activeUnit ?? current.activeUnit,
      activeValue: d.activeValue ?? current.activeValue,
      price: d.price ?? current.price,
      commission: d.commission ?? current.commission
    };

    let computed: ReturnType<typeof resolveVoucherCompute>;
    try {
      computed = resolveVoucherCompute(merged);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Durasi tidak valid" });
    }

    let nextGroup = current.radiusGroup;
    if (d.radiusGroup !== undefined) {
      nextGroup = d.radiusGroup
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "");
      if (nextGroup.length < 2) {
        return reply.code(400).send({ error: "Nama Grup RADIUS minimal 2 karakter alfanumerik" });
      }
    }

    const updated = await prisma.voucherProfile.update({
      where: { id },
      data: {
        ...d,
        ...(d.name !== undefined ? { name: d.name.trim() } : {}),
        radiusGroup: nextGroup,
        ...(d.addressList !== undefined ? { addressList: d.addressList?.trim() || null } : {}),
        ...(d.rateLimit !== undefined ? { rateLimit: d.rateLimit.trim() } : {}),
        quotaMb: computed.quotaMb,
        durationMin: computed.durationMin,
        activeDays: computed.activeDays,
        hpp: computed.hpp
      }
    });
    await syncVoucherProfileToRadius({
      groupKey: getVoucherRadiusGroupKey(updated.id),
      mikrotikGroup: updated.radiusGroup,
      rateLimit: updated.rateLimit,
      addressList: updated.addressList,
      sharedUsers: updated.sharedUsers,
      quotaMb: updated.quotaMb,
      durationMin: updated.durationMin
    });
    return updated;
  });

  app.delete("/api/voucher-profiles/:id", { preHandler: [requirePermission("voucher.delete")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const cnt = await prisma.voucher.count({ where: { profileId: id } });
    if (cnt > 0) return reply.code(400).send({ error: "Profile masih memiliki voucher" });
    await prisma.voucherProfile.delete({ where: { id } });
    return { ok: true };
  });

  // === VOUCHER STOK, TERJUAL, GENERATOR & AKSI (UNLIMITED + PAGINATED CEPAT) ===
  app.get("/api/vouchers", { preHandler: [requirePermission("voucher.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const q = request.query as {
      status?: string;
      search?: string;
      profileId?: string;
      mitraId?: string;
      nasId?: string;
      batchId?: string;
      page?: string;
      pageSize?: string;
      paginated?: string;
      limit?: string;
    };
    const where: Record<string, unknown> = { tenantId };
    if (q.status === "SOLD") {
      where.status = { in: ["ACTIVE", "EXPIRED"] };
    } else if (q.status && q.status !== "ALL") {
      where.status = q.status;
    }
    if (q.profileId && q.profileId !== "ALL") where.profileId = q.profileId;
    if (q.nasId && q.nasId !== "ALL") where.nasId = q.nasId;
    if (q.batchId && q.batchId !== "ALL") where.batchId = q.batchId;
    if (q.mitraId && q.mitraId !== "ALL") {
      where.mitraId = q.mitraId === "PUSAT" ? null : q.mitraId;
    }
    if (q.search && q.search.trim()) {
      const term = q.search.trim();
      where.OR = [
        { code: { contains: term, mode: "insensitive" } },
        { username: { contains: term, mode: "insensitive" } },
        { outletName: { contains: term, mode: "insensitive" } }
      ];
    }

    if (q.paginated === "1" || q.page !== undefined) {
      const pageSize = Math.min(250, Math.max(10, Number(q.pageSize) || 50));
      const requestedPage = Math.max(1, Number(q.page) || 1);
      const [total, groupedProfiles, profileList] = await Promise.all([
        prisma.voucher.count({ where }),
        prisma.voucher.groupBy({
          by: ["profileId"],
          where,
          _count: { id: true }
        }),
        prisma.voucherProfile.findMany({
          where: { tenantId },
          select: { id: true, price: true, hpp: true }
        })
      ]);
      const profMap = new Map(profileList.map((p) => [p.id, p]));
      let totalPrice = 0;
      let totalHpp = 0;
      for (const g of groupedProfiles) {
        const p = profMap.get(g.profileId);
        if (p) {
          totalPrice += p.price * g._count.id;
          totalHpp += p.hpp * g._count.id;
        }
      }
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const page = Math.min(requestedPage, totalPages);
      const items = await prisma.voucher.findMany({
        where,
        include: {
          profile: { select: { id: true, name: true, price: true, hpp: true, commission: true, color: true } },
          nas: { select: { id: true, name: true } },
          mitra: { select: { id: true, name: true } },
          batch: { select: { id: true, batchCode: true } }
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize
      });
      return {
        items,
        total,
        page,
        pageSize,
        totalPages,
        stats: { totalCount: total, totalPrice, totalHpp }
      };
    }

    const maxRows = Math.min(50000, Math.max(100, Number(q.limit) || 5000));
    return prisma.voucher.findMany({
      where,
      include: { profile: true, nas: true, mitra: true, batch: true },
      orderBy: { createdAt: "desc" },
      take: maxRows
    });
  });

  app.post("/api/vouchers/bulk-delete", { preHandler: [requirePermission("voucher.delete")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const b = (request.body || {}) as { ids?: string[]; batchId?: string };
    const where: Record<string, unknown> = { tenantId };
    if (Array.isArray(b.ids) && b.ids.length > 0) {
      where.id = { in: b.ids };
    } else if (b.batchId) {
      where.batchId = b.batchId;
    } else {
      return reply.code(400).send({ error: "Pilih voucher atau batch yang ingin dihapus" });
    }
    const targetRows = await prisma.voucher.findMany({
      where,
      select: { id: true, username: true }
    });
    if (targetRows.length === 0) return { ok: true, deleted: 0 };
    await prisma.voucher.deleteMany({
      where: { id: { in: targetRows.map((v) => v.id) } }
    });
    await removeVouchersBatchFromRadius(targetRows.map((v) => v.username));
    return { ok: true, deleted: targetRows.length };
  });

  app.post("/api/vouchers/generate", { preHandler: [requirePermission("voucher.create")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = generateVoucherBatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || "Parameter batch tidak valid" });
    }
    const d = parsed.data;
    const [tenant, currentVouchers, profile] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId } }),
      prisma.voucher.count({ where: { tenantId } }),
      prisma.voucherProfile.findUnique({ where: { id: d.profileId } })
    ]);
    if (tenant && tenant.maxVouchers > 0 && currentVouchers + d.quantity > tenant.maxVouchers) {
      return reply.code(403).send({
        error: `Kuota voucher site (${tenant.maxVouchers}) tidak mencukupi. Tersisa ${Math.max(0, tenant.maxVouchers - currentVouchers)}.`
      });
    }
    if (!profile) return reply.code(404).send({ error: "Profile voucher tidak ditemukan" });

    const totalHpp = profile.hpp * d.quantity;
    const totalPrice = profile.price * d.quantity;
    const costToDeduct = totalHpp > 0 ? totalHpp : totalPrice;

    const charsetStr = VOUCHER_CHARSETS[d.codeCharset] || VOUCHER_CHARSETS.ALPHANUM_UPPER;
    const maxCombinations = Math.pow(charsetStr.length, d.codeLength);
    if (Number.isFinite(maxCombinations) && maxCombinations < d.quantity) {
      return reply.code(400).send({
        error: `Kombinasi karakter (${charsetStr.length} char) & panjang kode (${d.codeLength}) hanya cukup untuk ${maxCombinations.toLocaleString("id-ID")} kode unik. Perpanjang kode atau ubah kombinasi karakter.`
      });
    }

    const batchCode = `BATCH-${Date.now().toString().slice(-6)}`;
    const generatedList: Array<{ code: string; username: string; password: string }> = [];
    const seen = new Set<string>();
    while (generatedList.length < d.quantity) {
      const code = generateSafeCode(d.codeLength, d.prefix, d.codeCharset);
      if (seen.has(code)) continue;
      seen.add(code);
      const password =
        d.authMode === "KODE_SAMA"
          ? code
          : generateSafeCode(Math.max(4, d.codeLength), "", d.codeCharset);
      generatedList.push({ code, username: code, password });
    }

    const createdBatch = await prisma.$transaction(async (tx) => {
      if (d.mitraId && d.deductMitraBalance) {
        const mitra = await tx.mitra.findUnique({ where: { id: d.mitraId } });
        if (!mitra) throw new Error("Mitra tidak ditemukan");
        if (!canMitraAfford(mitra.balance, mitra.debtLimit, costToDeduct)) {
          throw new Error("Saldo & limit hutang mitra tidak mencukupi untuk generate batch");
        }
        const updatedMitra = await tx.mitra.update({
          where: { id: mitra.id },
          data: { balance: { decrement: costToDeduct } }
        });
        await tx.walletMutation.create({
          data: {
            mitraId: mitra.id,
            category: "GENERATE_VOUCHER",
            description: `Generate ${d.quantity}x ${profile.name} (${batchCode})`,
            credit: 0,
            debit: costToDeduct,
            balance: updatedMitra.balance
          }
        });
      }

      const batch = await tx.voucherBatch.create({
        data: {
          tenantId,
          batchCode,
          profileId: profile.id,
          mitraId: d.mitraId || null,
          nasId: d.nasId || null,
          outletName: d.outletName || null,
          quantity: d.quantity,
          totalHpp,
          totalPrice,
          createdBy: request.authUser?.fullName || "Admin"
        }
      });

      for (let i = 0; i < generatedList.length; i += 2000) {
        const chunk = generatedList.slice(i, i + 2000);
        await tx.voucher.createMany({
          data: chunk.map((v) => ({
            tenantId,
            code: v.code,
            username: v.username,
            password: v.password,
            batchId: batch.id,
            profileId: profile.id,
            nasId: d.nasId || null,
            mitraId: d.mitraId || null,
            outletName: d.outletName || null,
            status: "UNUSED"
          }))
        });
      }

      return batch;
    }).catch((err) => {
      reply.code(400).send({ error: err instanceof Error ? err.message : "Gagal generate voucher" });
      return null;
    });

    if (!createdBatch) return;

    const groupKey = getVoucherRadiusGroupKey(profile.id);
    await syncVoucherProfileToRadius({
      groupKey,
      mikrotikGroup: profile.radiusGroup,
      rateLimit: profile.rateLimit,
      addressList: profile.addressList,
      sharedUsers: profile.sharedUsers,
      quotaMb: profile.quotaMb,
      durationMin: profile.durationMin
    });
    await syncVouchersBatchToRadius(generatedList, groupKey);

    await prisma.auditLog.create({
      data: {
        userId: request.authUser?.id,
        actorName: request.authUser?.fullName || "Admin",
        ipAddress: request.ip,
        action: "GENERATE_VOUCHER_BATCH",
        detail: `Generate ${d.quantity} voucher paket ${profile.name} (${batchCode})`
      }
    });

    return reply.code(201).send({ batch: createdBatch, count: generatedList.length });
  });

  app.post("/api/vouchers/:id/lock-mac", { preHandler: [requirePermission("voucher.create")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { macAddress?: string | null; lock: boolean };
    const v = await prisma.voucher.findUnique({ where: { id } });
    if (!v) return reply.code(404).send({ error: "Voucher tidak ditemukan" });
    const targetMac = body.lock ? (body.macAddress || v.macAddress || null) : null;
    await prisma.voucher.update({
      where: { id },
      data: { macLocked: body.lock, macAddress: targetMac ?? v.macAddress }
    });
    await setVoucherMacLockInRadius(v.username, body.lock ? targetMac : null);
    return { ok: true };
  });

  app.post("/api/vouchers/change-router", { preHandler: [requirePermission("voucher.create")] }, async (request, reply) => {
    const body = (request.body || {}) as { voucherIds?: string[]; nasId?: string | null };
    if (!Array.isArray(body.voucherIds) || body.voucherIds.length === 0) {
      return reply.code(400).send({ error: "Pilih minimal 1 voucher" });
    }
    await prisma.voucher.updateMany({
      where: { id: { in: body.voucherIds } },
      data: { nasId: body.nasId || null }
    });
    return { ok: true };
  });

  app.delete("/api/vouchers/:id", { preHandler: [requirePermission("voucher.delete")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const v = await prisma.voucher.findUnique({ where: { id } });
    if (!v) return reply.code(404).send({ error: "Voucher tidak ditemukan" });
    await prisma.voucher.delete({ where: { id } });
    await removeVoucherFromRadius(v.username);
    return { ok: true };
  });

  app.get("/api/vouchers/online", { preHandler: [requirePermission("voucher.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const [sessions, vouchers] = await Promise.all([
      listOnlineSessions(1000),
      prisma.voucher.findMany({
        where: { tenantId },
        select: { username: true, profile: { select: { name: true } }, mitra: { select: { name: true } }, outletName: true }
      })
    ]);
    const map = new Map(vouchers.map((v) => [v.username, v]));
    return sessions.filter((s) => map.has(s.username)).map((s) => ({ ...s, voucher: map.get(s.username) }));
  });

  app.get("/api/vouchers/offline", { preHandler: [requirePermission("voucher.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const [sessions, vouchers] = await Promise.all([
      listOfflineSessions(1000),
      prisma.voucher.findMany({ where: { tenantId }, select: { username: true } })
    ]);
    const set = new Set(vouchers.map((v) => v.username));
    return sessions.filter((s) => set.has(s.username));
  });

  app.post("/api/vouchers/kick/:username", { preHandler: [requirePermission("voucher.kick")] }, async (request, reply) => {
    const { username } = request.params as { username: string };
    const v = await prisma.voucher.findUnique({ where: { username }, include: { nas: true } });
    if (!v || !v.nas) return reply.code(404).send({ error: "Voucher atau NAS tidak ditemukan" });
    await enqueueCoaDisconnect({
      username,
      nasIp: v.nas.ipAddress,
      coaPort: v.nas.coaPort,
      secretEnc: v.nas.secretEnc,
      action: "DISCONNECT"
    });
    return { ok: true };
  });

  // === VOUCHER TEMPLATES & CETAK ===
  app.get("/api/voucher-templates", { preHandler: [requirePermission("voucher.view")] }, async () => {
    return prisma.voucherTemplate.findMany({ orderBy: { isDefault: "desc" } });
  });

  app.post("/api/voucher-templates", { preHandler: [requirePermission("voucher.create")] }, async (request, reply) => {
    const parsed = voucherTemplateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Template tidak valid" });
    const created = await prisma.voucherTemplate.create({ data: parsed.data });
    return reply.code(201).send(created);
  });

  app.put("/api/voucher-templates/:id", { preHandler: [requirePermission("voucher.create")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = voucherTemplateSchema.partial().safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Template tidak valid" });
    return prisma.voucherTemplate.update({ where: { id }, data: parsed.data });
  });

  app.delete("/api/voucher-templates/:id", { preHandler: [requirePermission("voucher.delete")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.voucherTemplate.delete({ where: { id } });
    return { ok: true };
  });

  app.post("/api/vouchers/render-print", { preHandler: [requirePermission("voucher.print")] }, async (request, reply) => {
    const body = (request.body || {}) as { voucherIds: string[]; templateId?: string };
    const [vouchers, sys, tpl] = await Promise.all([
      prisma.voucher.findMany({
        where: { id: { in: body.voucherIds || [] } },
        include: { profile: true, mitra: true }
      }),
      prisma.systemSetting.findUnique({ where: { id: "default" } }),
      body.templateId
        ? prisma.voucherTemplate.findUnique({ where: { id: body.templateId } })
        : prisma.voucherTemplate.findFirst({ orderBy: { isDefault: "desc" } })
    ]);
    if (!tpl) return reply.code(404).send({ error: "Template cetak voucher belum tersedia" });

    const todayStr = new Date().toLocaleDateString("id-ID");
    const rowsHtml = vouchers
      .map((v, idx) =>
        renderVoucherRowHtml(tpl.rowHtml, {
          username: v.username,
          password: v.password,
          kode: v.code,
          profile: v.profile.name,
          harga: `Rp ${v.profile.price.toLocaleString("id-ID")}`,
          aktif: `${v.profile.activeDays} Hari`,
          durasi: v.profile.durationMin ? `${v.profile.durationMin} Menit` : `${v.profile.activeDays} Hari`,
          kuota: v.profile.quotaMb ? `${v.profile.quotaMb} MB` : "Unlimited",
          dns: sys?.hotspotDnsName || "hotspot.momonet.id",
          hsname: sys?.hotspotName || sys?.companyName || "MOMO HOTSPOT",
          printdate: todayStr,
          mitra: v.mitra?.name || "Pusat",
          outlet: v.outletName || "-",
          nomor: String(idx + 1),
          csphone: sys?.csWhatsapp || "-"
        })
      )
      .join("\n");

    return { html: `${tpl.headerHtml}\n${rowsHtml}\n${tpl.footerHtml}` };
  });

  // === KUPON DISKON ===
  app.get("/api/coupons", { preHandler: [requirePermission("billing.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    return prisma.coupon.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
  });

  app.post("/api/coupons", { preHandler: [requirePermission("billing.generate")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = couponSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Kupon tidak valid" });
    const created = await prisma.coupon.create({
      data: {
        tenantId,
        name: parsed.data.name,
        code: parsed.data.code.toUpperCase(),
        discount: parsed.data.discount,
        minTrx: parsed.data.minTrx,
        expiredAt: parsed.data.expiredAt ? new Date(parsed.data.expiredAt) : null
      }
    });
    return reply.code(201).send(created);
  });

  app.delete("/api/coupons/:id", { preHandler: [requirePermission("billing.delete")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const { id } = request.params as { id: string };
    await prisma.coupon.deleteMany({ where: { id, tenantId } });
    return { ok: true };
  });

  // === TRANSAKSI KAS & LAPORAN KEUANGAN / BHP-USO ===
  app.get("/api/transactions", { preHandler: [requirePermission("billing.view")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const q = (request.query || {}) as { type?: string; source?: string };
    const [kasRows, paymentRows] = await Promise.all([
      prisma.operatingTransaction.findMany({
        where: { tenantId },
        orderBy: { trxDate: "desc" },
        take: 300
      }),
      prisma.payment.findMany({
        where: { invoice: { subscription: { tenantId } } },
        include: {
          invoice: {
            include: {
              subscription: {
                include: { customer: true, profile: true }
              }
            }
          }
        },
        orderBy: { paidAt: "desc" },
        take: 300
      })
    ]);

    const mappedKas = kasRows.map((r) => ({
      id: r.id,
      trxDate: r.trxDate,
      category: r.category,
      type: r.type,
      source: "KAS" as const,
      deletable: true,
      adminName: r.adminName,
      description: r.description,
      invoiceNumber: null as string | null,
      paymentChannel: null as string | null,
      qty: r.qty,
      total: r.total
    }));

    const mappedPayments = paymentRows.map((p) => ({
      id: `pay_${p.id}`,
      trxDate: p.paidAt,
      category: "TAGIHAN INVOICE",
      type: "INCOME",
      source: "INVOICE" as const,
      deletable: false,
      adminName: p.recordedBy || "System",
      description: `Pelunasan ${p.invoice.invoiceNumber} — ${p.invoice.subscription.customer.name} (${p.invoice.subscription.profile.name})`,
      invoiceNumber: p.invoice.invoiceNumber,
      paymentChannel: p.channel || p.method,
      qty: 1,
      total: p.amount
    }));

    const combined = [...mappedPayments, ...mappedKas]
      .filter((row) => {
        if (q.type && q.type !== "ALL" && row.type !== q.type) return false;
        if (q.source && q.source !== "ALL" && row.source !== q.source) return false;
        return true;
      })
      .sort((a, b) => new Date(b.trxDate).getTime() - new Date(a.trxDate).getTime())
      .slice(0, 400);

    return combined;
  });

  app.post("/api/transactions", { preHandler: [requirePermission("billing.pay")] }, async (request, reply) => {
    const tenantId = getEffectiveTenantId(request);
    const parsed = operatingTransactionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Data transaksi kas tidak valid" });
    const created = await prisma.operatingTransaction.create({
      data: {
        tenantId,
        trxDate: parsed.data.trxDate ? new Date(parsed.data.trxDate) : new Date(),
        category: parsed.data.category,
        type: parsed.data.type,
        adminName: request.authUser?.fullName || "Admin",
        description: parsed.data.description,
        qty: parsed.data.qty,
        total: parsed.data.total
      }
    });
    return reply.code(201).send(created);
  });

  app.delete("/api/transactions/:id", { preHandler: [requirePermission("billing.delete")] }, async (request) => {
    const { id } = request.params as { id: string };
    await prisma.operatingTransaction.delete({ where: { id } });
    return { ok: true };
  });

  app.get("/api/finance/summary", { preHandler: [requirePermission("billing.report")] }, async (request) => {
    const tenantId = getEffectiveTenantId(request);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const [paidInvoices, soldVouchers, kasIncome, kasExpense, unpaidInvoices] = await Promise.all([
      prisma.payment.aggregate({
        _sum: { amount: true, feeAmount: true },
        where: { paidAt: { gte: startOfMonth }, invoice: { subscription: { tenantId } } }
      }),
      prisma.voucher.findMany({
        where: { tenantId, status: { in: ["ACTIVE", "EXPIRED"] } },
        include: { profile: { select: { price: true, hpp: true } } }
      }),
      prisma.operatingTransaction.aggregate({
        _sum: { total: true },
        where: { tenantId, type: "INCOME", trxDate: { gte: startOfMonth } }
      }),
      prisma.operatingTransaction.aggregate({
        _sum: { total: true },
        where: { tenantId, type: "EXPENSE", trxDate: { gte: startOfMonth } }
      }),
      prisma.invoice.findMany({
        where: { subscription: { tenantId }, status: { in: ["UNPAID", "SUSPENDED"] } },
        select: { dueDate: true, totalAmount: true }
      })
    ]);

    const pppoeRevenue = paidInvoices._sum.amount || 0;
    const pgFee = paidInvoices._sum.feeAmount || 0;
    const voucherRevenue = soldVouchers.reduce((s, v) => s + v.profile.price, 0);
    const otherIncome = kasIncome._sum.total || 0;
    const operatingExpense = kasExpense._sum.total || 0;
    const grossRevenue = pppoeRevenue + voucherRevenue + otherIncome;
    const netProfit = grossRevenue - pgFee - operatingExpense;

    const aging = { current: 0, days1_30: 0, days31_60: 0, over60: 0 };
    for (const inv of unpaidInvoices) {
      const daysLate = Math.floor((now.getTime() - inv.dueDate.getTime()) / 86400000);
      if (daysLate <= 0) aging.current += inv.totalAmount;
      else if (daysLate <= 30) aging.days1_30 += inv.totalAmount;
      else if (daysLate <= 60) aging.days31_60 += inv.totalAmount;
      else aging.over60 += inv.totalAmount;
    }

    return {
      month: { pppoeRevenue, voucherRevenue, otherIncome, pgFee, operatingExpense, grossRevenue, netProfit },
      aging,
      bhpUso: calculateBhpUso(pppoeRevenue + voucherRevenue)
    };
  });
}
