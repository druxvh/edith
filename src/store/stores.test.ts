import { afterEach, describe, expect, it } from "vitest";
import { talkProject } from "../test/talk-project";
import { TimelineProjectSchema } from "../types/timeline";
import { markOf } from "./export-store";
import { requestFor, useSettings } from "./settings-store";

describe("the mark of an exported video", () => {
  const project = talkProject("editorial-dark");
  it("is the same after it was saved and read again", () => {
    const again = TimelineProjectSchema.parse(JSON.parse(JSON.stringify(project)));
    const turned = Object.fromEntries(Object.entries(again).reverse()) as typeof again;
    expect(markOf(again)).toBe(markOf(project));
    expect(markOf(turned)).toBe(markOf(project));
  });
  it("changes with the video, and not with how the timeline is looked at", () => {
    expect(markOf({ ...project, layers: project.layers.map((l) => ({ ...l, folded: true, height: 80 })) })).toBe(markOf(project));
    expect(markOf({ ...project, title: "Another" })).not.toBe(markOf(project));
    expect(markOf({ ...project, overlays: project.overlays.slice(1) })).not.toBe(markOf(project));
    expect(markOf({ ...project, layers: project.layers.map((l, i) => (i === 0 ? { ...l, hidden: true } : l)) })).not.toBe(markOf(project));
  });
});

describe("who does a job", () => {
  const before = useSettings.getState();
  afterEach(() => useSettings.setState(before, true));
  it("is nobody when that was chosen, and left to the server while it is not known what the server can do", () => {
    useSettings.setState({ jobs: { chat: { provider: "none", model: "" } }, keys: {}, server: null });
    expect(requestFor("chat")).toBeNull();
    useSettings.setState({ jobs: {}, keys: {}, server: null });
    expect(requestFor("chat")).toBeUndefined();
  });
  it("takes the key along only for the job it is for", () => {
    useSettings.setState({ jobs: { chat: { provider: "anthropic", model: "claude-opus-5-6" } }, keys: { anthropic: "not-a-real-key", groq: "another" }, server: null });
    const request = requestFor("chat")!;
    expect(request).toMatchObject({ provider: "anthropic", model: "claude-opus-5-6", apiKey: "not-a-real-key" });
    expect(JSON.stringify(request)).not.toContain("another");
  });
});
