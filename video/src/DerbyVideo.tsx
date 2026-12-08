import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  Audio,
} from 'remotion';
import rectsJson from '../public/shots/rects.json';

// ---- Look: the game's own colours and fonts ----
const C = {
  paper: '#FAF6EC',
  soft: '#EDE5D4',
  ink: '#1E1B16',
  crimson: '#B03224',
  turf: '#2F6637',
  gold: '#F2C94C',
  purple: '#9B5DE5',
};
const DISPLAY = "'Fraunces', Georgia, serif";
const BODY = "'Plus Jakarta Sans', 'Segoe UI', sans-serif";
const MONO = "'JetBrains Mono', Consolas, monospace";

const FONTS: [string, string, string][] = [
  ['Fraunces', 'fraunces-700.woff2', '700'],
  ['Plus Jakarta Sans', 'plus-jakarta-sans-400.woff2', '400'],
  ['Plus Jakarta Sans', 'plus-jakarta-sans-600.woff2', '600'],
  ['Plus Jakarta Sans', 'plus-jakarta-sans-700.woff2', '700'],
  ['JetBrains Mono', 'jetbrains-mono-700.woff2', '700'],
];
const fontsHandle = delayRender('fonts');
Promise.all(
  FONTS.map(([family, file, weight]) => {
    const face = new FontFace(family, `url(${staticFile(`fonts/${file}`)})`, { weight });
    return face.load().then((f) => document.fonts.add(f));
  })
).then(() => continueRender(fontsHandle), () => continueRender(fontsHandle));

// Where the key elements sit on each still (written by scripts/capture.mjs).
type RectEntry = { sel: string; x: number; y: number; w: number; h: number };
const pickRect = (name: string, sel: string) => {
  const r = (rectsJson as Record<string, RectEntry[]>)[name].find((e) => e.sel === sel)!;
  return { x: r.x, y: r.y, w: r.w, h: r.h };
};
const R = {
  'paddock-horse-3': { mud: pickRect('paddock-horse-3', '#hero-mud-box') },
  'paddock-horse-6': { mud: pickRect('paddock-horse-6', '#hero-mud-box'), nerves: pickRect('paddock-horse-6', '#hero-nerves-box') },
  'pick-carrot': { carrot: pickRect('pick-carrot', '#btn-carrot'), bell: pickRect('pick-carrot', '#btn-bell') },
  standings: { me: pickRect('standings', '.standings-row.is-me') },
};

// ---- Timeline (30 fps) ----
const FPS = 30;
const S = {
  title: { from: 0, dur: 105 },
  card: { from: 105, dur: 180 },
  pick: { from: 285, dur: 120 },
  race: { from: 405, dur: 978 }, // clip 1.7s -> 34.3s
  points: { from: 1383, dur: 165 },
  standings: { from: 1548, dur: 105 },
  end: { from: 1653, dur: 150 },
};
export const TOTAL_FRAMES = S.end.from + S.end.dur;
const RACE_CLIP_START = 1.7; // seconds into the recording (the press of Practice race)

// ---- Pieces ----
const fadeInOut = (frame: number, dur: number, edge = 10) =>
  interpolate(frame, [0, edge, dur - edge, dur], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

const SilkStrip: React.FC<{ top?: boolean }> = ({ top = true }) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      right: 0,
      [top ? 'top' : 'bottom']: 0,
      height: 18,
      background: `repeating-linear-gradient(90deg, ${C.crimson} 0 60px, ${C.gold} 60px 120px, ${C.turf} 120px 180px, ${C.purple} 180px 240px, ${C.ink} 240px 300px)`,
    }}
  />
);

const Paper: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(circle at 50% 40%, ${C.paper} 0%, ${C.soft} 100%)`,
    }}
  >
    <SilkStrip />
    <SilkStrip top={false} />
    {children}
  </AbsoluteFill>
);

/** A caption pill. `accent` words are wrapped in [brackets] and drawn in gold. */
const Caption: React.FC<{ text: string; dur: number; position?: 'bottom' | 'top'; size?: number }> = ({
  text,
  dur,
  position = 'bottom',
  size = 54,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 14 });
  const exit = interpolate(frame, [dur - 8, dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const parts = text.split(/(\[[^\]]+\])/g).filter(Boolean);
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        [position]: position === 'bottom' ? 70 : 40,
        display: 'flex',
        justifyContent: 'center',
        opacity: enter * exit,
        transform: `translateY(${(1 - enter) * (position === 'bottom' ? 30 : -30)}px)`,
      }}
    >
      <div
        style={{
          background: 'rgba(30, 27, 22, 0.92)',
          color: C.paper,
          fontFamily: DISPLAY,
          fontWeight: 700,
          fontSize: size,
          lineHeight: 1.2,
          padding: '20px 40px',
          borderRadius: 18,
          maxWidth: 1600,
          textAlign: 'center',
          boxShadow: '0 12px 40px rgba(0,0,0,0.35)',
          borderBottom: `6px solid ${C.crimson}`,
        }}
      >
        {parts.map((p, i) =>
          p.startsWith('[') ? (
            <span key={i} style={{ color: C.gold }}>
              {p.slice(1, -1)}
            </span>
          ) : (
            <span key={i}>{p}</span>
          )
        )}
      </div>
    </div>
  );
};

type Box = { x: number; y: number; w: number; h: number }; // 0..1 of the still (1328x882 layout)
const IMG_W = 1920;
const IMG_H = Math.round((1920 * 882) / 1328); // the still fills the width; the bottom is cropped
const union = (bs: Box[]): Box => {
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
};

/**
 * A still of the game: the camera eases from the full screen onto `focus`, then a gold ring
 * pulses around each box in `rings` while the rest of the screen dims.
 */
const Shot: React.FC<{ src: string; dur: number; focus: Box; rings?: Box[]; maxScale?: number }> = ({
  src,
  dur,
  focus,
  rings = [focus],
  maxScale = 2.4,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Camera: hold the full screen briefly, then glide in.
  const move = interpolate(frame, [10, 40], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const fw = focus.w * IMG_W;
  const fh = focus.h * IMG_H;
  const target = Math.max(1.2, Math.min(maxScale, 1750 / fw, 380 / fh));
  const scale = interpolate(move, [0, 1], [1, target]);
  const cx = (focus.x + focus.w / 2) * IMG_W;
  const cy = (focus.y + focus.h / 2) * IMG_H;
  // Bring the focus to the frame centre (a bit above the caption).
  const tx = interpolate(move, [0, 1], [0, 960 - target * cx]);
  const ty = interpolate(move, [0, 1], [0, 430 - target * cy]);
  const ring = spring({ frame: frame - 34, fps, config: { damping: 14, stiffness: 160 } });
  const pulse = 0.5 + 0.5 * Math.sin((frame - 34) / 5);
  const pad = 10 / scale;
  return (
    <AbsoluteFill style={{ background: C.soft, opacity: fadeInOut(frame, dur, 8), overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: IMG_W, height: IMG_H, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${scale})` }}>
        <Img src={staticFile(`shots/${src}`)} style={{ width: IMG_W, height: IMG_H }} />
        {rings.map((b, i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: b.x * IMG_W - pad,
              top: b.y * IMG_H - pad,
              width: b.w * IMG_W + pad * 2,
              height: b.h * IMG_H + pad * 2,
              borderRadius: 14 / scale,
              border: `${5 / scale}px solid ${C.gold}`,
              boxShadow: `0 0 ${(18 + 14 * pulse) / scale}px ${(4 + 4 * pulse) / scale}px rgba(242, 201, 76, 0.85)${i === 0 ? `, 0 0 0 4000px rgba(30, 27, 22, ${0.45 * ring})` : ''}`,
              opacity: ring,
              transform: `scale(${1.15 - 0.15 * ring})`,
            }}
          />
        ))}
      </div>
    </AbsoluteFill>
  );
};

// ---- Scenes ----
const Title: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 120 } });
  const line = interpolate(frame, [22, 40], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Paper>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: fadeInOut(frame, S.title.dur, 1) }}>
        <Img src={staticFile('dailyderbylogo.png')} style={{ width: 900, transform: `scale(${0.6 + 0.4 * pop})` }} />
        <div
          style={{
            marginTop: 40,
            fontFamily: DISPLAY,
            fontWeight: 700,
            fontSize: 64,
            color: C.ink,
            opacity: line,
            transform: `translateY(${(1 - line) * 20}px)`,
          }}
        >
          One horse race a day. <span style={{ color: C.crimson }}>Inside a Reddit post.</span>
        </div>
        <div style={{ marginTop: 18, fontFamily: MONO, fontWeight: 700, fontSize: 28, color: C.turf, opacity: line, letterSpacing: 2 }}>
          A DEVVIT GAME FOR REDDIT
        </div>
      </AbsoluteFill>
    </Paper>
  );
};

const ReadTheCard: React.FC = () => (
  <AbsoluteFill>
    <Sequence durationInFrames={95}>
      <Shot src="paddock-horse-3.png" dur={95} focus={R['paddock-horse-3'].mud} />
      <Caption dur={95} text="Read the card. Today is muddy: [Mr. Overtime loves it.]" />
    </Sequence>
    <Sequence from={90} durationInFrames={90}>
      <Shot src="paddock-horse-6.png" dur={90} focus={union([R['paddock-horse-6'].mud, R['paddock-horse-6'].nerves])} rings={[union([R['paddock-horse-6'].mud, R['paddock-horse-6'].nerves])]} />
      <Caption dur={90} text="[Starlight Prism] hates mud, and a loud crowd spooks it." />
    </Sequence>
  </AbsoluteFill>
);

const Pick: React.FC = () => (
  <AbsoluteFill>
    <Shot src="pick-carrot.png" dur={S.pick.dur} focus={union([R['pick-carrot'].carrot, R['pick-carrot'].bell])} rings={[R['pick-carrot'].carrot]} maxScale={2.2} />
    <Caption dur={S.pick.dur} text="Pick a horse. Give it a [carrot], or ring a [bell] at a rival." />
  </AbsoluteFill>
);

const RACE_CAPTIONS: { at: number; until: number; text: string }[] = [
  { at: 1.8, until: 4.6, text: 'Post time: [everyone races at once.]' },
  { at: 4.8, until: 7.8, text: 'Every player sees [the exact same race.]' },
  { at: 8.0, until: 11.8, text: '🔔 The crowd rings bells: [rivals hesitate.]' },
  { at: 12.0, until: 14.8, text: 'Mud today: [Mr. Overtime] was born for it.' },
  { at: 15.0, until: 17.8, text: 'Our pick, [Sunday Fanfare], takes the lead.' },
  { at: 21.9, until: 25.2, text: '🥕 Our carrot: [Sunday Fanfare keeps going.]' },
  { at: 25.4, until: 28.6, text: "The rivals fight back on [the crowd's carrots…]" },
  { at: 29.0, until: 33.6, text: 'Photo finish! [Sunday Fanfare] by a short head.' },
];

const Race: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, S.race.dur, 8);
  return (
    <AbsoluteFill style={{ background: C.ink, opacity }}>
      {/* 1920x1080 recording: zoom 1.5x onto the race panel (track down to the commentary bar). */}
      <OffthreadVideo
        src={staticFile('clips/race-hd.mp4')}
        startFrom={Math.round(RACE_CLIP_START * FPS)}
        volume={(f) => interpolate(f, [0, 15, S.race.dur - 20, S.race.dur], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
        style={{ position: 'absolute', width: 2880, height: 1620, top: -420, left: -480 }}
      />
      {RACE_CAPTIONS.map((c) => {
        const from = Math.round((c.at - RACE_CLIP_START) * FPS);
        const dur = Math.round((c.until - c.at) * FPS);
        return (
          <Sequence key={c.text} from={from} durationInFrames={dur}>
            <Caption dur={dur} text={c.text} position="top" size={50} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

const Points: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rows: { place: string; pts: string; note: string; color: string }[] = [
    { place: '1st', pts: '30 + up to 80', note: 'the fewer people picked it, the more it pays', color: C.gold },
    { place: '2nd', pts: '20', note: 'a win always beats 2nd place', color: '#C9C2B4' },
    { place: '3rd', pts: '10', note: '', color: '#C98A55' },
  ];
  return (
    <Paper>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: fadeInOut(frame, S.points.dur, 8) }}>
        <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 80, color: C.ink, marginBottom: 50 }}>
          Smart picks <span style={{ color: C.crimson }}>pay more</span>
        </div>
        {rows.map((r, i) => {
          const s = spring({ frame: frame - 12 - i * 8, fps, config: { damping: 200 } });
          return (
            <div
              key={r.place}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 36,
                width: 1500,
                padding: '26px 40px',
                marginBottom: 20,
                background: C.paper,
                border: `3px solid ${C.ink}`,
                borderRadius: 16,
                boxShadow: `0 8px 0 ${C.ink}`,
                opacity: s,
                transform: `translateX(${(1 - s) * -80}px)`,
              }}
            >
              <div style={{ width: 120, height: 120, borderRadius: 60, background: r.color, border: `3px solid ${C.ink}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontWeight: 700, fontSize: 40, color: C.ink }}>
                {r.place}
              </div>
              <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 58, color: C.ink, minWidth: 560, whiteSpace: 'nowrap' }}>{r.pts} <span style={{ fontSize: 32 }}>pts</span></div>
              <div style={{ fontFamily: BODY, fontWeight: 600, fontSize: 34, color: '#5A5045' }}>{r.note}</div>
            </div>
          );
        })}
        <div style={{ marginTop: 26, fontFamily: BODY, fontWeight: 600, fontSize: 34, color: C.turf, opacity: interpolate(frame, [45, 60], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>
          Back the right horse nobody else saw: up to 110 points.
        </div>
      </AbsoluteFill>
    </Paper>
  );
};

const Standings: React.FC = () => (
  <AbsoluteFill>
    <Shot src="standings.png" dur={S.standings.dur} focus={R.standings.me} maxScale={1.7} />
    <Caption dur={S.standings.dur} text="Streaks and season standings. [A new race every day.]" />
  </AbsoluteFill>
);

const End: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 14 } });
  return (
    <Paper>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' }) }}>
        <Img src={staticFile('dailyderbylogo.png')} style={{ width: 720, transform: `scale(${0.8 + 0.2 * pop})` }} />
        <div style={{ marginTop: 36, fontFamily: DISPLAY, fontWeight: 700, fontSize: 72, color: C.ink }}>
          Play now on <span style={{ color: C.crimson }}>r/DailyDerby</span>
        </div>
        <div
          style={{
            marginTop: 34,
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: 38,
            color: C.paper,
            background: C.crimson,
            padding: '18px 40px',
            borderRadius: 14,
            boxShadow: `0 8px 0 #7D2116`,
            opacity: interpolate(frame, [18, 30], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
          }}
        >
          Judges: open the post, pick a horse, press ▶ Practice race
        </div>
        <div style={{ marginTop: 30, fontFamily: MONO, fontWeight: 700, fontSize: 26, color: C.turf, letterSpacing: 2 }}>
          BUILT WITH DEVVIT WEB
        </div>
      </AbsoluteFill>
    </Paper>
  );
};

export const DerbyVideo: React.FC = () => (
  <AbsoluteFill style={{ background: C.soft }}>
    <Audio
      src={staticFile('music.wav')}
      volume={(f) =>
        interpolate(
          f,
          [0, S.race.from - 15, S.race.from + 10, S.race.from + S.race.dur - 30, S.race.from + S.race.dur, TOTAL_FRAMES - 45, TOTAL_FRAMES],
          [0.55, 0.55, 0.45, 0.45, 0.55, 0.55, 0],
          { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
        )
      }
    />
    <Sequence from={S.title.from} durationInFrames={S.title.dur}><Title /></Sequence>
    <Sequence from={S.card.from} durationInFrames={S.card.dur}><ReadTheCard /></Sequence>
    <Sequence from={S.pick.from} durationInFrames={S.pick.dur}><Pick /></Sequence>
    <Sequence from={S.race.from} durationInFrames={S.race.dur}><Race /></Sequence>
    <Sequence from={S.points.from} durationInFrames={S.points.dur}><Points /></Sequence>
    <Sequence from={S.standings.from} durationInFrames={S.standings.dur}><Standings /></Sequence>
    <Sequence from={S.end.from} durationInFrames={S.end.dur}><End /></Sequence>
  </AbsoluteFill>
);
