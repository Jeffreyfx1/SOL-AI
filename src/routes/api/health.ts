import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const { health } = await import("@/lib/solai/engine.server.ts");
        const body = await health();
        return Response.json(body);
      },
    },
  },
});
