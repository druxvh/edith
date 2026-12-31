import { z } from "zod";
import { uploadFile } from "@/lib/client/api";
import { mended } from "@/lib/mend";

/** Presets as files, to keep them or to hand them to someone else. Pictures and sounds of the app travel inside. */
const FileSchema = z.object({ edith: z.string(), version: z.literal(1), files: z.record(z.string(), z.string()) }).loose();
const OWN_MEDIA = /\/api\/media\/[\w.-]+/g;

const asData = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("A picture in it could not be read."));
    reader.readAsDataURL(blob);
  });

/** `kind` says what it is, and names the field it is kept under. */
export async function packPreset(kind: string, value: unknown): Promise<Blob> {
  const files: Record<string, string> = {};
  for (const address of new Set(JSON.stringify(value).match(OWN_MEDIA) ?? [])) {
    const response = await fetch(address);
    if (response.ok) files[address] = await asData(await response.blob());
  }
  return new Blob([JSON.stringify({ edith: kind, version: 1, [kind]: value, files })], { type: "application/json" });
}

/** Reads such a file and stores what is in it. Null when it holds something else. */
export async function unpackPreset<S extends z.ZodType>(kind: string, schema: S, file: Blob): Promise<z.output<S> | null> {
  const parsed = FileSchema.safeParse(await file.text().then(JSON.parse).catch(() => null));
  if (!parsed.success || parsed.data.edith !== kind || !mended(schema, parsed.data[kind])) return null;
  let text = JSON.stringify(parsed.data[kind]);
  for (const [address, data] of Object.entries(parsed.data.files)) {
    if (!data.startsWith("data:")) continue;
    const blob = await (await fetch(data)).blob();
    const stored = await uploadFile(new File([blob], address.split("/").pop() ?? "file", { type: blob.type }));
    text = text.split(address).join(stored);
  }
  return mended(schema, JSON.parse(text));
}
