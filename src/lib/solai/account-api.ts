import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { parseRole, parseStatus } from "./access.ts";

export const myDesk = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { ensureProfile, userDesk } = await import("./accounts.server.ts");
    const { getSessionUser } = await import("@/lib/auth/verify.server");
    const session = await getSessionUser();
    await ensureProfile(context.userId, session?.email ?? null, null);
    return userDesk(context.userId);
  });

export const saveMyWallet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { address: string }) => ({ address: input?.address?.trim() ?? "" }))
  .handler(async ({ data, context }) => {
    const { saveWallet } = await import("./accounts.server.ts");
    return saveWallet(context.userId, data.address);
  });

export const clearMyWallet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { clearWallet } = await import("./accounts.server.ts");
    return clearWallet(context.userId);
  });

export const setMyWatch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { mint: string; on: boolean }) => ({ mint: input?.mint?.trim() ?? "", on: Boolean(input?.on) }))
  .handler(async ({ data, context }) => {
    const { setWatch } = await import("./accounts.server.ts");
    return setWatch(context.userId, data.mint, data.on);
  });

export const saveMyPrefs = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    displayName?: string;
    notifyApprovals?: boolean;
    notifyRejections?: boolean;
    notifyRisk?: boolean;
    notifyMarket?: boolean;
  }) => input ?? {})
  .handler(async ({ data, context }) => {
    const { savePrefs } = await import("./accounts.server.ts");
    return savePrefs(context.userId, data);
  });

export const markMyNotes = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { markNotifications } = await import("./accounts.server.ts");
    return markNotifications(context.userId);
  });

export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { deleteOwnAccount } = await import("./accounts.server.ts");
    return deleteOwnAccount(context.userId);
  });

export const adminDesk = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { adminOverview } = await import("./accounts.server.ts");
    return adminOverview(context.userId);
  });

export const adminStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string; status: string }) => ({
    userId: input?.userId?.trim() ?? "",
    status: parseStatus(input?.status),
  }))
  .handler(async ({ data, context }) => {
    const { adminSetStatus } = await import("./accounts.server.ts");
    return adminSetStatus(context.userId, data.userId, data.status);
  });

export const myFills = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listFills } = await import("./accounts.server.ts");
    return listFills(context.userId);
  });

export const publicNotice = createServerFn({ method: "GET" }).handler(async () => {
  const { publicNotice: read } = await import("./accounts.server.ts");
  return read();
});

export const adminConfig = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { announcement?: string; maintenance?: boolean; monitorSeconds?: number }) => ({
    announcement: typeof input?.announcement === "string" ? input.announcement.slice(0, 280) : undefined,
    maintenance: typeof input?.maintenance === "boolean" ? input.maintenance : undefined,
    monitorSeconds: Number.isFinite(input?.monitorSeconds) ? Number(input.monitorSeconds) : undefined,
  }))
  .handler(async ({ data, context }) => {
    const { adminSetConfig } = await import("./accounts.server.ts");
    return adminSetConfig(context.userId, data);
  });

export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string }) => ({ userId: input?.userId?.trim() ?? "" }))
  .handler(async ({ data, context }) => {
    const { adminDelete } = await import("./accounts.server.ts");
    return adminDelete(context.userId, data.userId);
  });

export const adminRole = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string; role: string }) => ({
    userId: input?.userId?.trim() ?? "",
    role: parseRole(input?.role),
  }))
  .handler(async ({ data, context }) => {
    const { adminSetRole } = await import("./accounts.server.ts");
    return adminSetRole(context.userId, data.userId, data.role);
  });
