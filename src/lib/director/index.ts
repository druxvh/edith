import "server-only";
import { SAMPLE_TRANSCRIPT } from "../../data/sample";
import { SAMPLE_PLAN } from "../../data/sample-plan";
import type { AiEditPlan, AiEditResponse, TranscriptWord } from "../../types/timeline";
import type { Brief, DirectorRequest } from "../ai/providers";
import { askForPlan, directorFromEnv, ProviderError } from "../server/llm";
import { directorPrompt, directorSystemPrompt } from "./prompt";
import { directWithRules } from "./rules";

export interface Direction {
  plan: AiEditPlan;
  director: AiEditResponse["director"];
  /** The model that answered, when one did. */
  model?: string;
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

function withoutModel(transcript: TranscriptWord[], title: string | undefined, density: Brief["density"], notes: string[]): Direction {
  if (matchesSample(transcript)) {
    const beats = SAMPLE_PLAN.beats.filter((beat) => beat.anchorWord < transcript.length);
    return { plan: { ...SAMPLE_PLAN, beats }, director: "sample", notes };
  }
  return { plan: directWithRules(transcript, title, density), director: "rules", notes };
}

/**
 * Asks the chosen model for semantic beats. The schema is the whole contract: there is no
 * field for code, CSS, colours or fonts, so none can come back.
 */
export async function directEdit(
  transcript: TranscriptWord[],
  options: { title?: string; request?: DirectorRequest | null; brief: Brief; /** Fail loudly instead of falling back to rules. */ strict?: boolean; signal?: AbortSignal },
): Promise<Direction> {
  const request = options.request === null ? null : (options.request ?? directorFromEnv());
  if (!request || transcript.length === 0) {
    if (options.strict) throw new ProviderError("Choose a model in Settings first.");
    return withoutModel(transcript, options.title, options.brief.density, []);
  }
  try {
    const { plan, dropped } = await askForPlan(request, directorSystemPrompt(options.brief), directorPrompt(transcript, options.brief.notes), options.signal);
    return { plan, director: "model", model: request.model, notes: dropped > 0 ? [`Skipped ${dropped} ${dropped === 1 ? "idea" : "ideas"} the model wrote incorrectly.`] : [] };
  } catch (error) {
    if (options.signal?.aborted || options.strict || !(error instanceof ProviderError)) throw error;
    return withoutModel(transcript, options.title, options.brief.density, [`${error.message} Built-in rules placed the graphics instead.`]);
  }
}
