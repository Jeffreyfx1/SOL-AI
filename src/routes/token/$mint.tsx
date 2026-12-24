import { createFileRoute } from "@tanstack/react-router";
import { Terminal } from "@/components/solai/terminal";

export const Route = createFileRoute("/token/$mint")({
  component: TokenRoute,
});

function TokenRoute() {
  const { mint } = Route.useParams();
  return <Terminal focusMint={mint} />;
}
