/** Turn Better Auth and deploy failures into a sentence the form can show. */
export function explainAuthError(message: string | null | undefined, fallback: string): string {
  const text = message?.trim() || fallback;
  if (/already exists/i.test(text)) return "That email is already registered. Log in instead.";
  if (/invalid origin/i.test(text)) return "This page address is not allowed to create an account. Refresh and try again.";
  if (/server function info not found/i.test(text)) {
    return "The account service did not receive the request. Refresh and try again.";
  }
  if (/too short/i.test(text)) return "Use a password of at least 8 characters.";
  if (/invalid email/i.test(text)) return "Enter a valid email address.";
  return text;
}
