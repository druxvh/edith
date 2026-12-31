import { PROVIDERS } from "@/lib/ai/providers";
import { chatSystemPrompt } from "@/lib/chat/guide";
import { AnswerReader } from "@/lib/chat/read";
import { converse, directorFromEnv, ProviderError } from "@/lib/server/llm";
import { apiError } from "@/lib/server/media";
import { jsonOf, own } from "@/lib/server/own";
import { CHANGES, ChatRequestSchema, type ChatLine } from "@/types/chat";

/** Holds a model at home to the form of an answer. Bigger ones keep to it by themselves, and can then be read line by line. */
const FORM = {
  type: "object",
  properties: {
    say: { type: "string" },
    changes: { type: "array", items: { type: "object", properties: { do: { enum: Object.keys(CHANGES) } }, required: ["do"], additionalProperties: true } },
    remember: { type: "array", items: { type: "string" } },
    ideas: { type: "array", items: { type: "string" } },
  },
  required: ["say", "changes"],
};

/** One turn of the conversation about the open video. The answer comes in lines, so changes can be made while the rest is still being written. */
export const POST = own(async (request: Request) => {
  const body = ChatRequestSchema.safeParse(await jsonOf(request));
  if (!body.success) return apiError(`That request was not complete: ${body.error.issues[0]?.path.join(".") || "no JSON"}.`, 400);
  const { context, history, message, can, templates, directions, careful } = body.data;
  const director = body.data.director === null ? null : (body.data.director ?? directorFromEnv());
  if (!director) return apiError("Connect a model in Settings first.", 409);

  const home = PROVIDERS[director.provider].api === "ollama";
  const system = chatSystemPrompt({ few: Boolean(PROVIDERS[director.provider].local), can, templates, directions });
  const turns = [...history, { by: "person" as const, text: `${context}\n\nTHE REQUEST\n${message}` }];
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: ChatLine) => !request.signal.aborted && controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      const reader = new AnswerReader();
      let said = "";
      let told = false;
      let some = false;
      try {
        for await (const piece of converse(director, { system, turns, careful, format: home ? FORM : undefined }, request.signal)) {
          if (piece === "") { if (!told) { told = true; send({ type: "thinking" }); } continue; }
          const lines = reader.add(piece);
          for (const line of lines) { some = true; if (line.type === "text") said = ""; send(line); }
          const saying = reader.saying;
          if (saying.length > said.length) { said = saying; send({ type: "saying", text: saying }); }
        }
        // Someone who answers in plain words has still answered.
        if (!some) {
          const plain = reader.all.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/```[a-z]*|```/g, "").trim();
          if (!plain || /^[[{]/.test(plain)) throw new ProviderError(`"${director.model}" did not answer in a way Edith could read. ${home ? "A larger model usually helps." : "Try again, or pick another model."}`);
          send({ type: "text", text: plain.slice(0, 4000) });
        }
        send({ type: "done", model: director.model });
      } catch (error) {
        if (!request.signal.aborted) {
          if (!(error instanceof ProviderError)) console.error("Chat failed", error instanceof Error ? error.message : error);
          send({ type: "error", message: error instanceof ProviderError ? error.message : "The answer broke off. Try again." });
        }
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});
