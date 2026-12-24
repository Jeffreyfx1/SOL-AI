import { createFileRoute } from "@tanstack/react-router";

function safeDbError(error: unknown): string {
  const message = error instanceof Error ? error.message : "database unavailable";
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted");
}

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { health } = await import("@/lib/solai/engine.server.ts");
          const body = await health();
          return Response.json(body);
        } catch (error) {
          return Response.json(
            { ok: false, database: "unavailable", error: safeDbError(error) },
            { status: 503 },
          );
        }
      },
    },
  },
});