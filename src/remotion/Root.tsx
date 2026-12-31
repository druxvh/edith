import { Composition } from "remotion";
import { z } from "zod";
import { sampleProject } from "../data/sample-project";
import { TimelineProjectSchema } from "../types/timeline";
import { MainComposition, type MainCompositionProps } from "./MainComposition";
import { MapKeysSchema, setMapKeys, type MapKeys } from "./maps/keys";
import { useState } from "react";

const schema = z.object({ project: TimelineProjectSchema, /** Never part of a project: the person who starts an export sends them along. */ maps: MapKeysSchema.optional() });

function Rendered({ maps, project }: MainCompositionProps & { maps?: MapKeys }) {
  useState(() => setMapKeys(maps ?? {}));
  return <MainComposition project={project} />;
}

/** Entry used by the MP4 renderer. Size, length and frame rate all come from the project. */
export function RemotionRoot() {
  const project = sampleProject("editorial-dark");
  return (
    <Composition
      id="Main"
      component={Rendered}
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
