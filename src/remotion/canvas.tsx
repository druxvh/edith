import type { CSSProperties } from "react";
import type { PresetTheme } from "../types/timeline";

/**
 * The editor's page and the page that is filmed for an export come with different basic styles:
 * one has a design system on it, the other has nothing. Everything drawn in the video starts from
 * these instead, so a graphic is the same size and in the same place in both.
 */
export const canvasStyle = (theme: PresetTheme): CSSProperties => ({ fontFamily: theme.fonts.body, fontSize: 16, fontWeight: 400, fontStyle: "normal", lineHeight: "normal", letterSpacing: "normal", wordSpacing: "normal", textAlign: "left", textTransform: "none", textIndent: 0, WebkitFontSmoothing: "antialiased" });

const RESET = `[data-canvas] :where(*,::before,::after){box-sizing:border-box;margin:0;padding:0;border:0 solid}[data-canvas] :where(svg,img,video,canvas){display:block;vertical-align:middle}[data-canvas] :where(img,video){max-width:100%}`;
export const CanvasReset = () => <style>{RESET}</style>;
