import { createFileRoute } from "@tanstack/react-router";
import { PasswordSignIn } from "@/components/solai/password-sign-in";

export const Route = createFileRoute("/admin_/login")({
  component: AdminLogin,
});

function AdminLogin() {
  return <PasswordSignIn adminOnly />;
}
