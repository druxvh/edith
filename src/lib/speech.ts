import { z } from "zod";

/** Speech models that run on this computer. Shared by the settings screen and the server. */
export const SPEECH_MODELS = {
  accurate: {
    name: "Parakeet v3",
    summary: "The most accurate. 25 European languages. Hears every um, so they can be cut.",
    languages: "English, Spanish, French, German, Italian, Portuguese, Dutch, Polish, Ukrainian and 16 more",
    megabytes: 488,
    memory: "1.2 GB of memory while it works",
    archive: "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2",
    sha256: "45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d",
    credit: "Parakeet TDT 0.6B v3 by NVIDIA, CC BY 4.0",
  },
  quick: {
    name: "Parakeet 110M",
    summary: "Small and very fast, for older computers. English only, and it leaves out most ums.",
    languages: "English",
    megabytes: 108,
    memory: "0.4 GB of memory while it works",
    archive: "sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2",
    sha256: "f628312e9fdf8686374cb01a69425c41732529d540860311f16f37cbc32cfe9b",
    credit: "Parakeet TDT-CTC 110M by NVIDIA, CC BY 4.0",
  },
} as const;
export const SPEECH_MODEL_IDS = ["accurate", "quick"] as const satisfies (keyof typeof SPEECH_MODELS)[];
export const SpeechModelIdSchema = z.enum(SPEECH_MODEL_IDS);
export type SpeechModelId = z.infer<typeof SpeechModelIdSchema>;

/** Services that listen over the internet, best first. */
export const CLOUD_ENGINES = ["elevenlabs", "xai", "deepgram"] as const;
export type CloudEngine = (typeof CLOUD_ENGINES)[number];
export const isCloud = (engine: string): engine is CloudEngine => (CLOUD_ENGINES as readonly string[]).includes(engine);
/** Who listens to a new clip: a model on this computer, or a service over the internet. */
export const SpeechEngineSchema = z.enum([...SPEECH_MODEL_IDS, ...CLOUD_ENGINES]);
export type SpeechEngine = z.infer<typeof SpeechEngineSchema>;

export const SpeechStatusSchema = z.object({
  /** Off on a shared server, where strangers should not start large downloads. */
  allowed: z.boolean(),
  models: z.record(
    SpeechModelIdSchema,
    z.object({ installed: z.boolean(), /** 0 to 1 while downloading, then `null`. */ progress: z.number().nullable(), step: z.enum(["download", "unpack"]).nullable(), error: z.string().nullable() }),
  ),
});
export type SpeechStatus = z.infer<typeof SpeechStatusSchema>;

export const SpeechActionSchema = z.object({ model: SpeechModelIdSchema, action: z.enum(["download", "cancel", "remove"]) });
