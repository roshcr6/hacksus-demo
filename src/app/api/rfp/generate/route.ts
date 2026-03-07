/* ═══════════════════════════════════════════════════════════ */
/*   SSE Streaming API for RFP Generation Pipeline             */
/* ═══════════════════════════════════════════════════════════ */

import { NextRequest } from "next/server";
import { runGeneratePipeline } from "@/lib/rfp/generate";
import type { RfpInput } from "@/lib/rfp/config";

export const maxDuration = 1200; // 20 minutes

export async function POST(req: NextRequest) {
  const body: RfpInput = await req.json();

  if (!body.project_title || !body.organization_name) {
    return new Response(
      JSON.stringify({ error: "project_title and organization_name are required" }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      try {
        const result = await runGeneratePipeline(body, (progress) => {
          send("progress", progress);
        });

        // Send result without the large pdfBase64 first, then pdf separately
        const { pdfBase64, ...rest } = result;
        send("result", rest);
        send("pdf", { pdfBase64 });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("RFP pipeline error:", message);
        send("error", { message });
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
