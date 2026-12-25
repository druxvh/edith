import { AbsoluteFill, Audio, Composition, interpolate, random, registerRoot, staticFile, useCurrentFrame } from "remotion";
import envelope from "../../.data/sample/envelope.json";

/**
 * Draws the stand-in speaker for the sample clip: an illustrated presenter whose mouth
 * follows the loudness of the voice track. Only used to build public/sample.
 */
const loud = (frame: number) => envelope[Math.max(0, Math.min(envelope.length - 1, frame))] ?? 0;
const smooth = (frame: number, reach: number) => {
  let sum = 0;
  for (let i = -reach; i <= reach; i++) sum += loud(frame + i);
  return sum / (reach * 2 + 1);
};
const sway = (frame: number, period: number, phase = 0) => Math.sin((frame / period) * Math.PI * 2 + phase);

function blinkAt(frame: number) {
  // One blink per ~3 seconds at a slightly irregular moment.
  const slot = Math.floor(frame / 92);
  const at = slot * 92 + 18 + Math.floor(random(`blink-${slot}`) * 56);
  return interpolate(frame, [at, at + 2, at + 4, at + 7], [1, 0.06, 0.06, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

const SKIN = "#D9A07C";
const SKIN_SHADE = "#B97B59";
const HAIR = "#2B1D1A";
const HAIR_LIGHT = "#4A302A";
const KNIT = "#C8553D";
const KNIT_SHADE = "#9E3D2B";

function Room() {
  return (
    <>
      <AbsoluteFill style={{ background: "linear-gradient(100deg, #46505A 0%, #333B45 38%, #20262F 74%, #171B22 100%)" }} />
      <AbsoluteFill style={{ background: "radial-gradient(620px 560px at 16% 30%, rgba(255,205,140,0.55), rgba(255,190,120,0.16) 48%, transparent 72%)" }} />
      <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, filter: "blur(9px)" }}>
        {/* Lamp */}
        <path d="M232 232 L372 232 L412 372 L192 372 Z" fill="#FFE2B0" />
        <rect x="296" y="372" width="13" height="330" fill="#5B4636" />
        {/* Sideboard */}
        <rect x="0" y="700" width="640" height="380" fill="#4A3529" />
        <rect x="0" y="700" width="640" height="16" fill="#6E503D" />
        <rect x="62" y="600" width="44" height="100" fill="#D8C7A6" />
        <rect x="110" y="578" width="34" height="122" fill="#7F9A8C" />
        <rect x="148" y="612" width="40" height="88" fill="#B96A4B" />
        {/* Shelves */}
        <rect x="1370" y="250" width="550" height="14" fill="#5A4334" />
        <rect x="1370" y="520" width="550" height="14" fill="#5A4334" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect key={i} x={1410 + i * 44} y={118 + (i % 3) * 16} width={34} height={132 - (i % 3) * 16} fill={["#C98B5E", "#6E8C86", "#D9C7A2", "#8B4F3C", "#4F6672", "#BFA27A", "#92A28D"][i]} />
        ))}
        <circle cx="1470" cy="462" r="58" fill="#7A8F84" />
        <rect x="1590" y="386" width="120" height="134" rx="6" fill="#D5C3A0" />
        <rect x="1760" y="420" width="74" height="100" rx="30" fill="#A65E45" />
        {/* Plant */}
        {[-62, -36, -12, 14, 40, 66].map((angle, i) => (
          <ellipse key={angle} cx="1742" cy="800" rx="32" ry={170 + (i % 2) * 26} fill={i % 2 ? "#40614F" : "#52785F"} transform={`rotate(${angle} 1742 950)`} />
        ))}
        <path d="M1662 930 L1822 930 L1800 1080 L1684 1080 Z" fill="#C9B493" />
      </svg>
    </>
  );
}

function Presenter() {
  const frame = useCurrentFrame();
  const talking = smooth(frame, 9);
  const open = Math.min(1, smooth(frame, 1) * 1.5);
  const headX = sway(frame, 210) * 9 + sway(frame, 131, 1.3) * 5;
  const headY = sway(frame, 173, 0.6) * 4 + (smooth(frame, 4) - talking) * 16;
  const tilt = sway(frame, 260, 2) * 1.6 + sway(frame, 97, 0.4) * 0.8 * talking;
  const breathe = sway(frame, 120) * 3;
  const blink = blinkAt(frame);
  const brow = -talking * 7 + sway(frame, 77) * 1.5;
  const gaze = sway(frame, 320, 1) * 2.5;

  const mouthWidth = 50 - open * 9;
  const gap = open * 32;

  return (
    <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }}>
      <defs>
        <linearGradient id="face" x1="0" x2="1" y1="0" y2="0.25">
          <stop offset="0" stopColor="#EDBB97" />
          <stop offset="0.55" stopColor={SKIN} />
          <stop offset="1" stopColor={SKIN_SHADE} />
        </linearGradient>
        <linearGradient id="knit" x1="0" x2="1">
          <stop offset="0" stopColor="#DC6B50" />
          <stop offset="0.6" stopColor={KNIT} />
          <stop offset="1" stopColor={KNIT_SHADE} />
        </linearGradient>
        <linearGradient id="hair" x1="0" x2="1">
          <stop offset="0" stopColor={HAIR_LIGHT} />
          <stop offset="0.5" stopColor={HAIR} />
          <stop offset="1" stopColor="#1C1211" />
        </linearGradient>
        <clipPath id="mouth">
          <path d={`M${960 - mouthWidth} 560 Q960 ${552 - gap * 0.18} ${960 + mouthWidth} 560 Q960 ${574 + gap * 1.5} ${960 - mouthWidth} 560 Z`} />
        </clipPath>
        <clipPath id="faceClip">
          <path d="M806 400 C806 262 872 206 960 206 C1048 206 1114 262 1114 400 C1114 520 1070 640 960 652 C850 640 806 520 806 400 Z" />
        </clipPath>
      </defs>

      {/* Hair behind the shoulders */}
      <g transform={`translate(${headX * 0.7} ${headY * 0.6 + breathe * 0.4}) rotate(${tilt * 0.7} 960 640)`}>
        <path d="M960 128 C800 122 738 244 744 400 C748 520 716 620 738 740 C780 800 860 790 900 760 L1020 760 C1060 790 1140 800 1182 740 C1204 620 1172 520 1176 400 C1182 244 1120 122 960 128 Z" fill="url(#hair)" />
      </g>

      {/* Body */}
      <g transform={`translate(${headX * 0.18} ${breathe})`}>
        <path d="M888 610 L888 760 C888 812 1032 812 1032 760 L1032 610 Z" fill={SKIN_SHADE} />
        <path d="M470 1110 C480 900 610 824 760 790 C830 774 868 762 884 742 C912 812 1008 812 1036 742 C1052 762 1090 774 1160 790 C1310 824 1440 900 1450 1110 Z" fill="url(#knit)" />
        <path d="M868 748 C900 842 1020 842 1052 748 L1072 764 C1040 876 880 876 848 764 Z" fill="#E98168" opacity="0.85" />
        <path d="M640 1110 C642 1010 656 950 690 900" stroke={KNIT_SHADE} strokeWidth="6" fill="none" opacity="0.55" />
        <path d="M1280 1110 C1278 1010 1264 950 1230 900" stroke="#7E2F21" strokeWidth="6" fill="none" opacity="0.55" />
      </g>

      {/* Head */}
      <g transform={`translate(${headX} ${headY + breathe * 0.6}) rotate(${tilt} 960 640)`}>
        <ellipse cx="806" cy="432" rx="21" ry="38" fill="#E3AC88" />
        <ellipse cx="1114" cy="432" rx="21" ry="38" fill="#A96C4C" />
        <circle cx="803" cy="482" r="9" fill="#F2CF7B" />
        <circle cx="1117" cy="482" r="9" fill="#D9AE55" />
        <path d="M806 400 C806 262 872 206 960 206 C1048 206 1114 262 1114 400 C1114 520 1070 640 960 652 C850 640 806 520 806 400 Z" fill="url(#face)" />
        <g clipPath="url(#faceClip)">
          <path d="M1060 200 C1090 340 1076 520 990 660 L1140 660 L1140 200 Z" fill="#8E5438" opacity="0.2" />
          <ellipse cx="872" cy="500" rx="42" ry="26" fill="#E58E74" opacity="0.5" style={{ filter: "blur(14px)" }} />
          <ellipse cx="1050" cy="500" rx="40" ry="25" fill="#CF7459" opacity="0.5" style={{ filter: "blur(14px)" }} />
        </g>

        {/* Eyes */}
        {[892, 1028].map((x) => (
          <g key={x}>
            <g transform={`translate(${x} 416) scale(1 ${blink})`}>
              <path d="M-35 3 Q0 -26 35 3 Q0 22 -35 3 Z" fill="#FFF8F0" />
              <circle cx={gaze} cy="-1" r="14.5" fill="#5B3A24" />
              <circle cx={gaze} cy="-1" r="7" fill="#1A100B" />
              <circle cx={gaze - 5} cy="-6" r="3.6" fill="#FFFFFF" />
              <path d="M-37 3 Q0 -28 37 3" stroke="#23150F" strokeWidth="6.5" fill="none" strokeLinecap="round" />
            </g>
            <path d={`M${x - 38} ${372 + brow} Q${x} ${352 + brow} ${x + 38} ${370 + brow}`} stroke="#33211B" strokeWidth="10" fill="none" strokeLinecap="round" />
          </g>
        ))}

        {/* Nose */}
        <path d="M962 430 C968 462 980 484 976 496 C970 506 950 506 942 498" stroke="#A3664A" strokeWidth="6" fill="none" strokeLinecap="round" />

        {/* Mouth */}
        <g clipPath="url(#mouth)">
          <rect x="880" y="530" width="160" height="110" fill="#5A1F1E" />
          <rect x="908" y={548 - gap * 0.1} width="104" height={8 + gap * 0.3} rx="5" fill="#FFF6EC" />
          <ellipse cx="960" cy={584 + gap * 0.9} rx="32" ry="16" fill="#D0605A" />
        </g>
        <path d={`M${960 - mouthWidth} 560 Q960 ${552 - gap * 0.18} ${960 + mouthWidth} 560 Q960 ${574 + gap * 1.5} ${960 - mouthWidth} 560 Z`} fill="none" stroke="#B4514A" strokeWidth="8.5" strokeLinejoin="round" />

        {/* Fringe */}
        <path d="M960 164 C842 164 780 250 790 420 C812 356 836 316 888 290 C962 254 1010 262 1046 292 C1096 326 1116 366 1130 424 C1144 250 1080 162 960 164 Z" fill="url(#hair)" />
        <path d="M846 246 C880 204 930 190 984 194" stroke="#7A5246" strokeWidth="9" fill="none" strokeLinecap="round" opacity="0.6" />
      </g>

      {/* Microphone */}
      <path d="M1920 1010 L1452 846 L1330 884" stroke="#14171C" strokeWidth="19" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <g transform="rotate(-20 1262 902)">
        <rect x="1176" y="858" width="172" height="86" rx="40" fill="#1B1F26" />
        <rect x="1168" y="854" width="82" height="94" rx="38" fill="#2C323C" />
        <rect x="1252" y="854" width="8" height="94" fill="#C9A25F" />
      </g>
    </svg>
  );
}

function Scene() {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: `scale(1.04) translate(${sway(frame, 900) * 6}px, 0)` }}>
        <Room />
      </AbsoluteFill>
      <Presenter />
      <AbsoluteFill style={{ background: "radial-gradient(1300px 900px at 46% 42%, transparent 52%, rgba(6,8,12,0.5) 100%)" }} />
      <Audio src={staticFile("voice.wav")} />
    </AbsoluteFill>
  );
}

registerRoot(() => (
  <Composition id="Presenter" component={Scene} width={1920} height={1080} fps={30} durationInFrames={envelope.length} />
));
