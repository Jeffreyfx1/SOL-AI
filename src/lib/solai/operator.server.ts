import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { getSql } from "@/lib/db";
import { OPERATOR_EMAIL } from "./access.ts";

/** Server only. Never import this file from a client component. */
const OPERATOR_PASSWORD = "";

export async function ensureOperatorAccount(): Promise<void> {
  const db = await getSql();
  const email = OPERATOR_EMAIL;
  const hash = await hashPassword(OPERATOR_PASSWORD);
  const existing = await db.query<{ id: string }>(`select id from "user" where lower(email) = $1`, [email]);
  let userId = existing[0]?.id;
  if (!userId) {
    userId = randomUUID();
    await db.query(
      `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       values ($1, $2, $3, true, now(), now())`,
      [userId, "Jeffrey", email],
    );
  } else {
    await db.query(`update "user" set "emailVerified" = true, "updatedAt" = now() where id = $1`, [userId]);
  }
  const creds = await db.query<{ id: string }>(
    `select id from "account" where "userId" = $1 and "providerId" = 'credential'`,
    [userId],
  );
  if (!creds[0]) {
    await db.query(
      `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
       values ($1, $2, 'credential', $2, $3, now(), now())`,
      [randomUUID(), userId, hash],
    );
  } else {
    await db.query(`update "account" set password = $2, "updatedAt" = now() where id = $1`, [creds[0].id, hash]);
  }
  await db.query(
    `insert into user_profiles (user_id, email, display_name, role, status)
     values ($1, $2, $3, 'administrator', 'active')
     on conflict (user_id) do update set
       email = excluded.email,
       role = 'administrator',
       status = 'active',
       updated_at = now()`,
    [userId, email, "Jeffrey"],
  );
}
