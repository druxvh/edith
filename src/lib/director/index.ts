import "server-only";
import { createAnthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { generateObject, NoObjectGeneratedError } from "ai";
import { SAMPLE_TRANSCRIPT } from "../../data/sample";
import { SAMPLE_PLAN } from "../../data/sample-plan";
import { AiEditPlanSchema, type AiEditPlan, type AiEditResponse, type TranscriptWord } from "../../types/timeline";
import { DIRECTOR_SYSTEM_PROMPT, directorPrompt } from "./prompt";
import { directWithRules } from "./rules";

const DEFAULT_MODEL = "claude-opus-5-6";

interface Direction {
  plan: AiEditPlan;
  director: AiEditResponse["director"];
  notes: string[];
}

/** The mock transcript is a prefix of the sample, so the sample's authored beats still fit it. */
function matchesSample(transcript: TranscriptWord[]): boolean {
  return (
    transcript.length > 0 &&
    transcript.length <= SAMPLE_TRANSCRIPT.length &&
    transcript.every((word, i) => word.word === SAMPLE_TRANSCRIPT[i].word && word.start === SAMPLE_TRANSCRIPT[i].start)
  );
}

function withoutModel(transcript: TranscriptWord[], title: string | undefined, notes: string[]): Direction {
  if (matchesSample(transcript)) {
    const beats = SAMPLE_PLAN.beats.filter((beat) => beat.anchorWord < transcript.length);
    return { plan: { ...SAMPLE_PLAN, beats }, director: "sample", notes };
  }
  return { plan: directWithRules(transcript, title), director: "rules", notes };
}

/**
 * Asks the model for semantic beats. The schema is the whole contract: there is no field
 * for code, CSS, colours or fonts, so none can come back.
 */
export async function directEdit(
  transcript: TranscriptWord[],
  options: { title?: string; signal?: AbortSignal } = {},
): Promise<Direction> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || transcript.length === 0) return withoutModel(transcript, options.title, []);

  try {
    const { object } = await generateObject({
      model: createAnthropic({ apiKey })(process.env.AI_DIRECTOR_MODEL || DEFAULT_MODEL),
      schema: AiEditPlanSchema,
      schemaName: "edit_plan",
      system: DIRECTOR_SYSTEM_PROMPT,
      prompt: directorPrompt(transcript),
      maxOutputTokens: 16_000,
      abortSignal: options.signal,
      providerOptions: {
        anthropic: {
          effort: "medium",
          // If a safety classifier declines, the API retries on another model in the same call.
          fallbacks: "default",
        } satisfies AnthropicLanguageModelOptions,
      },
    });
    return { plan: object, director: "model", notes: [] };
  } catch (error) {
    if (options.signal?.aborted) throw error;
    console.error("AI Director failed, using the rule-based director instead.", error);
    const reason = NoObjectGeneratedError.isInstance(error)
      ? "The AI Director returned an unusable plan"
      : "The AI Director could not be reached";
    return withoutModel(transcript, options.title, [`${reason}, so beats were placed by rules instead.`]);
  }
}
