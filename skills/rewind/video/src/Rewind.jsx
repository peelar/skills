import { AbsoluteFill, Img, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig, Easing } from "remotion";

// 30 s at 30 fps. Scene starts, in frames.
const S = { intro: 0, reveal: 90, stats: 300, numbers: 480, heat: 690, outro: 810 };
export const DURATION = 900;

const INK = "#f4f4f6", DIM = "#8a8a96", BG = "#07070a", FAINT = "#2a2a33";
const DISPLAY = '"SF Pro Display", "Inter Display", Inter, system-ui, sans-serif';
const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace';
const fmt = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + "B" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? (n / 1e3).toFixed(1) + "k" : Math.round(n).toLocaleString("en"));
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
// Heavy display caps run about 0.66em per letter; long class names shrink to fit the frame.
const fitName = (name, width, max) => Math.min(max, Math.floor(width / (name.length * 0.66)));

export const Rewind = (R) => {
  if (!R?.hero) return <AbsoluteFill style={{ background: BG, color: INK, fontFamily: MONO, fontSize: 40, padding: 80 }}>Render with --props=rewind.json</AbsoluteFill>;
  const P = R.hero.primary, Sx = R.hero.secondary;
  return (
    <AbsoluteFill style={{ background: BG, color: INK, fontFamily: DISPLAY, "--a": P.accent, "--b": Sx.accent }}>
      <Aura a={P.accent} b={Sx.accent} />
      <Sequence from={S.intro} durationInFrames={S.reveal - S.intro}><Intro R={R} /></Sequence>
      <Sequence from={S.reveal} durationInFrames={S.stats - S.reveal}><Reveal R={R} /></Sequence>
      <Sequence from={S.stats} durationInFrames={S.numbers - S.stats}><Stats R={R} /></Sequence>
      <Sequence from={S.numbers} durationInFrames={S.heat - S.numbers}><Numbers R={R} /></Sequence>
      <Sequence from={S.heat} durationInFrames={S.outro - S.heat}><Heat R={R} /></Sequence>
      <Sequence from={S.outro}><Outro R={R} /></Sequence>
      <Grain />
    </AbsoluteFill>
  );
};

// Slow drifting color fields, the video's stand-in for the page's shader aura.
const Aura = ({ a, b }) => {
  const f = useCurrentFrame();
  const blob = (color, x, y, r, phase) => (
    <div style={{ position: "absolute", left: `${x + Math.sin(f / 90 + phase) * 12}%`, top: `${y + Math.cos(f / 110 + phase) * 10}%`, width: r, height: r, borderRadius: "50%", background: color, filter: "blur(140px)", opacity: 0.32, transform: "translate(-50%,-50%)" }} />
  );
  return <AbsoluteFill style={{ overflow: "hidden" }}>{blob(a, 30, 25, 900, 0)}{blob(b, 75, 70, 760, 2)}{blob(a, 60, 105, 700, 4)}</AbsoluteFill>;
};

const Grain = () => (
  <AbsoluteFill style={{ opacity: 0.08, mixBlendMode: "overlay", backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")" }} />
);

const useIn = (delay = 0, damping = 14) => { const f = useCurrentFrame(), { fps } = useVideoConfig(); return spring({ frame: f - delay, fps, config: { damping } }); };
const Out = ({ children, len }) => { const f = useCurrentFrame(); return <AbsoluteFill style={{ opacity: interpolate(f, [len - 12, len], [1, 0], clamp) }}>{children}</AbsoluteFill>; };
const Kicker = ({ children, style }) => <div style={{ font: `600 30px/1 ${MONO}`, letterSpacing: "0.28em", textTransform: "uppercase", color: DIM, ...style }}>{children}</div>;

const Portrait = ({ R, size }) => <Img src={R.hero.primary.art} style={{ width: size, height: size, objectFit: "cover", display: "block", borderRadius: 18 }} />;

const Intro = ({ R }) => {
  const f = useCurrentFrame();
  const s = useIn(4, 12);
  return (
    <Out len={S.reveal - S.intro}>
      <AbsoluteFill style={{ justifyContent: "center", padding: 90 }}>
        <Kicker style={{ color: "var(--a)", opacity: interpolate(f, [0, 15], [0, 1], clamp) }}>Rewind {R.meta.year} · @{R.meta.login}</Kicker>
        {/* The person leads, as on the page: their name is the only large text. Mixed-case display type runs about 0.55em per letter. */}
        <div style={{ fontWeight: 900, fontSize: Math.min(200, Math.floor(900 / ((R.meta.name || "@" + R.meta.login).length * 0.55))), lineHeight: 0.95, letterSpacing: "-0.05em", marginTop: 40, transform: `translateY(${(1 - s) * 200}px)`, opacity: s }}>{R.meta.name || "@" + R.meta.login}</div>
        <div style={{ fontSize: 64, fontWeight: 700, marginTop: 40, color: DIM, opacity: interpolate(f, [30, 50], [0, 1], clamp) }}>Your year, as a character.</div>
      </AbsoluteFill>
    </Out>
  );
};

const Reveal = ({ R }) => {
  const f = useCurrentFrame();
  const P = R.hero.primary;
  const card = useIn(0, 16), name = useIn(55, 9), sub = useIn(85), ep = useIn(115);
  return (
    <Out len={S.stats - S.reveal}>
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 170 }}>
        <div style={{ width: 760, padding: 18, borderRadius: 40, background: `linear-gradient(150deg, ${P.accent}, #17171f 30%, #0d0d13 65%, ${R.hero.secondary.accent} 120%)`, boxShadow: `0 60px 160px -40px ${P.accent}99`,
          transform: `translateY(${(1 - card) * 900}px) rotate(${(1 - card) * -8 + Math.sin(f / 30) * 1.2}deg)` }}>
          <div style={{ borderRadius: 26, background: "#0b0b11", padding: 30, display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
            <div style={{ alignSelf: "stretch", display: "flex", alignItems: "center", gap: 18, font: `800 30px/1 ${MONO}`, letterSpacing: "0.14em" }}>
              <span style={{ width: 56, height: 56, borderRadius: 14, background: P.accent, color: BG, display: "grid", placeItems: "center", fontSize: 32 }}>{P.glyph}</span>
              {P.name.toUpperCase()}<span style={{ marginLeft: "auto", color: P.accent }}>LVL {R.hero.level}</span>
            </div>
            <div style={{ borderRadius: 18, background: `radial-gradient(70% 60% at 50% 38%, ${P.accent}55, #0b0b11 80%)` }}><Portrait R={R} size={640} /></div>
          </div>
        </div>
        <div style={{ position: "absolute", top: 1180, left: 90, right: 90 }}>
          <div style={{ fontWeight: 900, fontSize: fitName(P.name, 900, 190), lineHeight: 0.85, letterSpacing: "-0.055em", textTransform: "uppercase", transform: `scale(${0.6 + name * 0.4})`, transformOrigin: "left bottom", opacity: name }}>{P.name}</div>
          <div style={{ font: `600 44px ${MONO}`, marginTop: 30, display: "flex", gap: 26, opacity: sub }}>
            <span style={{ background: P.accent, color: BG, padding: "6px 16px", borderRadius: 8, fontWeight: 800 }}>LVL {R.hero.level}</span>
            <span style={{ color: DIM }}>multiclass</span><span style={{ color: R.hero.secondary.accent }}>{R.hero.secondary.glyph} {R.hero.secondary.name}</span>
          </div>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1, marginTop: 50, letterSpacing: "-0.02em", opacity: ep, transform: `translateY(${(1 - ep) * 30}px)` }}>{P.tagline}</div>
        </div>
      </AbsoluteFill>
    </Out>
  );
};

const Stats = ({ R }) => {
  const f = useCurrentFrame();
  const entries = Object.entries(R.hero.stats);
  return (
    <Out len={S.numbers - S.stats}>
      <AbsoluteFill style={{ justifyContent: "center", padding: 90, gap: 64 }}>
        <Kicker style={{ color: "var(--a)" }}>Character sheet</Kicker>
        {entries.map(([k, s], i) => {
          const start = 10 + i * 14, filled = Math.round(interpolate(f, [start, start + 30], [0, s.value], { ...clamp, easing: Easing.out(Easing.cubic) }));
          return (
            <div key={k} style={{ opacity: interpolate(f, [start - 8, start], [0, 1], clamp) }}>
              <div style={{ display: "flex", justifyContent: "space-between", font: `800 44px/1 ${MONO}`, letterSpacing: "0.1em" }}><span>{k}</span><span style={{ color: "var(--a)" }}>{filled}</span></div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(20, 1fr)", gap: 6, margin: "18px 0 12px" }}>
                {Array.from({ length: 20 }, (_, j) => <i key={j} style={{ height: 26, borderRadius: 3, background: j < filled ? "var(--a)" : FAINT, boxShadow: j < filled ? "0 0 18px var(--a)" : "none" }} />)}
              </div>
              <div style={{ font: `28px ${MONO}`, color: DIM }}>{s.raw ?? "–"} {s.label}</div>
            </div>
          );
        })}
      </AbsoluteFill>
    </Out>
  );
};

const Numbers = ({ R }) => {
  const f = useCurrentFrame();
  const nums = R.numbers.slice(0, 4);
  return (
    <Out len={S.heat - S.numbers}>
      <AbsoluteFill style={{ justifyContent: "center", padding: 90, gap: 70 }}>
        <Kicker style={{ color: "var(--a)" }}>The year in numbers</Kicker>
        {nums.map((n, i) => {
          const start = i * 35, v = interpolate(f, [start, start + 40], [0, n.value], { ...clamp, easing: Easing.out(Easing.quad) });
          return (
            <div key={n.label} style={{ opacity: interpolate(f, [start - 6, start + 4], [0, 1], clamp), transform: `translateX(${interpolate(f, [start - 6, start + 10], [-60, 0], clamp)}px)` }}>
              <div style={{ font: `800 180px/0.9 ${MONO}`, letterSpacing: "-0.05em" }}>{fmt(v)}</div>
              <div style={{ font: `600 32px ${MONO}`, letterSpacing: "0.2em", textTransform: "uppercase", color: DIM, marginTop: 14 }}>{n.label}</div>
            </div>
          );
        })}
      </AbsoluteFill>
    </Out>
  );
};

const Heat = ({ R }) => {
  const f = useCurrentFrame();
  const y = R.meta.year, start = Date.UTC(y, 0, 1), pad = new Date(start).getUTCDay();
  const days = Array.from({ length: 365 + (y % 4 === 0 ? 1 : 0) }, (_, i) => new Date(start + i * 864e5).toISOString().slice(0, 10));
  const cols = Math.ceil((days.length + pad) / 7);
  // Rotated so the year runs top to bottom on a vertical frame: 7 columns, one row per week.
  const shown = interpolate(f, [5, 80], [0, cols], clamp);
  const level = (d) => R.heatmap.days[d]?.l ?? 0;
  const color = (l) => (l === 0 ? "#141419" : `color-mix(in srgb, var(--a) ${[0, 25, 50, 78, 100][l]}%, #141419)`);
  const active = days.filter((d) => level(d) > 0).length;
  return (
    <Out len={S.outro - S.heat}>
      <AbsoluteFill style={{ padding: "150px 90px", gap: 40 }}>
        <Kicker style={{ color: "var(--a)" }}>Every day you showed up</Kicker>
        <div style={{ display: "flex", gap: 60, alignItems: "flex-start" }}>
          {/* Month labels sit left of the week row that holds each month's 1st (rows are 26 px + 4 px gap). */}
          <div style={{ position: "relative", width: 70, alignSelf: "stretch" }}>
            {Array.from({ length: 12 }, (_, m) => { const row = Math.floor((Math.round((Date.UTC(y, m, 1) - start) / 864e5) + pad) / 7);
              return <div key={m} style={{ position: "absolute", top: row * 30, right: 0, font: `600 22px/26px ${MONO}`, color: DIM, opacity: row < shown ? 1 : 0 }}>{new Date(Date.UTC(y, m, 1)).toLocaleString("en", { month: "short", timeZone: "UTC" })}</div>; })}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 26px)", gridAutoRows: "26px", gap: 4, marginLeft: -40 }}>
            {Array.from({ length: pad }, (_, i) => <i key={`p${i}`} />)}
            {days.map((d, i) => <i key={d} style={{ borderRadius: 4, background: Math.floor((i + pad) / 7) < shown ? color(level(d)) : "transparent" }} />)}
          </div>
          <div style={{ opacity: interpolate(f, [40, 60], [0, 1], clamp) }}>
            <div style={{ font: `800 160px/0.9 ${MONO}`, letterSpacing: "-0.05em" }}>{active}</div>
            <div style={{ font: `600 30px ${MONO}`, letterSpacing: "0.2em", color: DIM, marginTop: 14 }}>ACTIVE DAYS</div>
            <div style={{ font: `800 120px/0.9 ${MONO}`, letterSpacing: "-0.05em", marginTop: 90, color: "var(--a)" }}>{R.heatmap.streak.length}</div>
            <div style={{ font: `600 30px ${MONO}`, letterSpacing: "0.2em", color: DIM, marginTop: 14 }}>DAY STREAK</div>
          </div>
        </div>
      </AbsoluteFill>
    </Out>
  );
};

const Outro = ({ R }) => {
  const s = useIn(0, 14);
  const P = R.hero.primary;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 50, opacity: s }}>
      <div style={{ borderRadius: 30, padding: 14, background: `linear-gradient(150deg, ${P.accent}, #17171f 40%, ${R.hero.secondary.accent} 120%)`, transform: `scale(${0.8 + s * 0.2})` }}>
        <div style={{ borderRadius: 20, background: "#0b0b11" }}><Portrait R={R} size={420} /></div>
      </div>
      <div style={{ fontWeight: 900, fontSize: fitName(P.name, 880, 130), letterSpacing: "-0.05em", textTransform: "uppercase", lineHeight: 0.9 }}>{P.name}</div>
      <div style={{ font: `600 40px ${MONO}`, color: DIM }}>@{R.meta.login} · LVL {R.hero.level} · + {R.hero.secondary.name}</div>
      <Kicker style={{ color: "var(--a)", marginTop: 40 }}>Rewind {R.meta.year}</Kicker>
    </AbsoluteFill>
  );
};
