import { createFileRoute } from "@tanstack/react-router";
import { PasswordSignIn } from "@/components/solai/password-sign-in";

export const Route = createFileRoute("/login")({
  component: Login,
});

function Login() {
  return <PasswordSignIn />;
}
