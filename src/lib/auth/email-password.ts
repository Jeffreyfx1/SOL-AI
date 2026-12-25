/**
 * Local email/password sign-in (this app's Better Auth DB — not the broker).
 *
 * On. Forms use `authClient.signUp.email` / `authClient.signIn.email`.
 * Do NOT edit `server.ts` for this — that file is frozen pre-wired config.
 *
 * Verification and reset mail are not sent: no SMTP transport is configured.
 * Accounts can still be created and signed into. `emailVerified` stays false
 * until a mailer is attached.
 */
export const emailAndPasswordEnabled = true;
