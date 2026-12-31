import { describe, expect, it } from "vitest";
import { JOB_IDS, JOBS, jobsOf, resolveJob, SETUPS, suggestedModel } from "./jobs";
import { KEY_IDS, keyInfo, PROVIDER_IDS, type KeyId } from "./providers";

const having = (...ids: KeyId[]) => (id: KeyId) => ids.includes(id);

describe("who does what", () => {
  it("opens every job a key can do, without anything being chosen", () => {
    expect(resolveJob("direct", {}, having("anthropic"))).toEqual({ provider: "anthropic", model: "claude-opus-5-6", how: "auto" });
    for (const job of ["direct", "chat", "look", "picture", "speak"] as const) expect(resolveJob(job, {}, having("google")), job).toMatchObject({ provider: "google" });
    expect(resolveJob("picture", {}, having("anthropic"))).toBeNull();
    expect(resolveJob("direct", {}, having())).toBeNull();
  });

  it("keeps to what was chosen, and lets the director do the talking", () => {
    const direct = { provider: "openrouter", model: "some/model" };
    expect(resolveJob("direct", { direct }, having("anthropic"))).toMatchObject({ ...direct, how: "chosen" });
    expect(resolveJob("chat", { direct }, having("anthropic"))).toMatchObject({ ...direct, how: "auto" });
    expect(resolveJob("chat", { direct, chat: { provider: "openai", model: "gpt-6.2-sol" } }, having())).toMatchObject({ provider: "openai", how: "chosen" });
    // "No model" is a choice as well, whatever keys there are.
    expect(resolveJob("direct", { direct: { provider: "none", model: "" } }, having("anthropic", "openai"))).toBeNull();
  });

  it("never suggests someone there is no way to reach", () => {
    for (const job of JOB_IDS) {
      const { picks, about, without } = JOBS[job];
      expect(about.length * without.length).toBeGreaterThan(0);
      expect(new Set(picks.map((p) => `${p.provider}/${p.model}`)).size).toBe(picks.length);
      for (const pick of picks) {
        if (pick.provider !== "here") expect(KEY_IDS).toContain(pick.provider);
        if (["direct", "chat", "look"].includes(job)) expect(PROVIDER_IDS).toContain(pick.provider);
        if (job === "look") expect(pick.sees).toBeDefined();
        expect(pick.price.length).toBeGreaterThan(2);
      }
    }
    for (const id of KEY_IDS) expect(keyInfo(id).name.length).toBeGreaterThan(2);
    expect(jobsOf("google")).toEqual(["direct", "chat", "look", "picture", "speak"]);
    expect(suggestedModel("look", "google")).toBe("gemini-helium");
  });

  it("has setups whose keys cover their jobs", () => {
    for (const { jobs, keys, id } of SETUPS) for (const [job, choice] of Object.entries(jobs)) {
      if (choice.provider === "here" || choice.provider === "ollama") continue;
      expect(keys, `${id}: ${job}`).toContain(choice.provider);
      expect(JOBS[job as keyof typeof JOBS].picks.some((p) => p.provider === choice.provider && p.model === choice.model), `${id}: ${job}`).toBe(true);
    }
  });
});
