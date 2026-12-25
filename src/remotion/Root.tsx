import { Composition } from "remotion";
import { z } from "zod";
import { sampleProject } from "../data/sample-project";
import { TimelineProjectSchema } from "../types/timeline";
import { MainComposition } from "./MainComposition";

const schema = z.object({ project: TimelineProjectSchema });

/** Entry used by the MP4 renderer. Size, length and frame rate all come from the project. */
export function RemotionRoot() {
  const project = sampleProject("editorial-dark");
  return (
    <Composition
      id="Main"
      component={MainComposition}
      schema={schema}
      defaultProps={{ project }}
      fps={project.fps}
      width={project.width}
      height={project.height}
      durationInFrames={project.durationInFrames}
      calculateMetadata={({ props }) => ({
        fps: props.project.fps,
        width: props.project.width,
        height: props.project.height,
        durationInFrames: props.project.durationInFrames,
      })}
    />
  );
}
