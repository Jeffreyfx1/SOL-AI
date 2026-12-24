import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/events")({
  server: {
    handlers: {
      GET: async () => {
        const { liveSnapshot, subscribe } = await import("@/lib/solai/bus.ts");
        let cleanup = () => {};
        const stream = new ReadableStream({
          start(controller) {
            const enc = new TextEncoder();
            const send = (event: string, data: unknown) => {
              controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
            };
            send("hello", liveSnapshot());
            const unsub = subscribe((event) => send(event.type, event));
            const ping = setInterval(() => {
              try {
                controller.enqueue(enc.encode(`: ping\n\n`));
              } catch {
                clearInterval(ping);
              }
            }, 15000);
            cleanup = () => {
              clearInterval(ping);
              unsub();
            };
          },
          cancel() {
            cleanup();
          },
        });
        return new Response(stream, {
          headers: {
            "content-type": "text/event-stream",
            "cache-control": "no-cache, no-transform",
            connection: "keep-alive",
          },
        });
      },
    },
  },
});
