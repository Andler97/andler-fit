import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  type FrameInfo,
  type SharedValue,
} from 'react-native-reanimated';
import type { Fx } from '@/lib/theme';

/**
 * Particles that fly off the moving tip of a progress bar, ring or gauge (owner, 2026-12-18): yellow
 * metal-scraping sparks in the male theme, rising bubbles in the female one.
 *
 * Everything runs on the UI thread (Reanimated): a fixed pool of particle views, a frame clock that only runs
 * while something moves, and a spawner that emits in proportion to how far the tip travelled this frame. No
 * React renders per particle, no native module beyond Reanimated, so it works in Expo Go and on web.
 */

/** Where the tip is: a point along a bar, or on an arc (angles in degrees, clockwise from 3 o'clock). */
export type TipPath =
  | { type: 'bar'; width: number; y: number }
  | { type: 'arc'; cx: number; cy: number; r: number; start: number; sweep: number };

/** How long a tracker takes to move to a new value; shared so particles stay awake exactly as long. */
export const MOVE_MS = 900;

// Particle record, flattened into one number array: [born, life, x, y, vx, vy, size, seed] per slot.
const STRIDE = 8;
const SPARK = { pool: 26, perPx: 0.3, maxPerFrame: 3, lifeMs: [260, 620] as const, gravity: 950, w: 12, h: 2.4 };
const BUBBLE = { pool: 14, perPx: 0.075, maxPerFrame: 1, lifeMs: [900, 1500] as const, buoyancy: -60, base: 12 };
/** Frame clock keeps running this long after the last move, so the last particles can finish. */
const TAIL_MS = Math.max(SPARK.lifeMs[1], BUBBLE.lifeMs[1]) + 100;

function tipAt(path: TipPath, p: number): { x: number; y: number; dx: number; dy: number } {
  'worklet';
  if (path.type === 'bar') return { x: Math.max(0, Math.min(1, p)) * path.width, y: path.y, dx: 1, dy: 0 };
  const a = ((path.start + path.sweep * Math.max(0, Math.min(1, p))) * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  // Direction of travel as the value grows: clockwise tangent.
  return { x: path.cx + path.r * cos, y: path.cy + path.r * sin, dx: -sin, dy: cos };
}

function travelOf(path: TipPath): number {
  return path.type === 'bar' ? path.width : (Math.abs(path.sweep) / 360) * 2 * Math.PI * path.r;
}

/**
 * The particle layer for one tracker. Put it inside the tracker's box (it fills it, `pointerEvents="none"`,
 * and particles may fly past the edges). `progress` is the tracker's animated 0..1 value; `moving` changes
 * every time the tracker starts a new move (usually the target value), which wakes the frame clock.
 */
export function Particles({
  fx,
  progress,
  path,
  moving,
}: {
  fx: Fx;
  progress: SharedValue<number>;
  path: TipPath;
  moving: unknown;
}) {
  const reduce = useReducedMotion();
  const sparks = fx.kind === 'sparks';
  const cfg = sparks ? SPARK : BUBBLE;
  const pool = cfg.pool;
  const [initial] = useState(() => new Array<number>(pool * STRIDE).fill(0));
  const parts = useSharedValue<number[]>(initial);
  const clock = useSharedValue(0);
  const last = useSharedValue(-1);
  const budget = useSharedValue(0);
  const cursor = useSharedValue(0);
  const travel = travelOf(path);

  const frame = useFrameCallback((f: FrameInfo) => {
    'worklet';
    clock.value = f.timestamp;
    const p = progress.value;
    if (f.timeSincePreviousFrame === null || last.value < 0) {
      last.value = p;
      return;
    }
    const dp = p - last.value;
    last.value = p;
    if (Math.abs(dp) < 1e-5) return;
    budget.value += Math.abs(dp) * travel * cfg.perPx;
    const n = Math.min(Math.floor(budget.value), cfg.maxPerFrame);
    if (n <= 0) return;
    budget.value -= n;
    const tip = tipAt(path, p);
    const dir = dp > 0 ? 1 : -1;
    const start = cursor.value;
    parts.modify((a) => {
      'worklet';
      for (let k = 0; k < n; k++) {
        const o = ((start + k) % pool) * STRIDE;
        const r1 = Math.random();
        const r2 = Math.random();
        const r3 = Math.random();
        a[o] = f.timestamp;
        a[o + 7] = Math.random();
        if (sparks) {
          // Thrown back against the direction of travel and up off the "road", like a peg scraping asphalt;
          // one in eight kicks forward. Gravity (in the style) bends them down.
          const back = r3 < 0.12 ? 1 : -1;
          const spread = (r1 - 0.5) * 1.3;
          const bx = back * dir * tip.dx;
          const by = back * dir * tip.dy;
          const vx = bx * Math.cos(spread) - by * Math.sin(spread);
          const vy = bx * Math.sin(spread) + by * Math.cos(spread);
          const speed = 140 + r2 * 220;
          a[o + 1] = cfg.lifeMs[0] + r2 * (cfg.lifeMs[1] - cfg.lifeMs[0]);
          a[o + 2] = tip.x;
          a[o + 3] = tip.y;
          a[o + 4] = vx * speed;
          a[o + 5] = vy * speed - (90 + r1 * 140);
          a[o + 6] = 0.8 + r3 * 0.6;
        } else {
          a[o + 1] = cfg.lifeMs[0] + r2 * (cfg.lifeMs[1] - cfg.lifeMs[0]);
          a[o + 2] = tip.x + (r1 - 0.5) * 8;
          a[o + 3] = tip.y + (r3 - 0.5) * 6;
          a[o + 4] = (r1 - 0.5) * 36 - dir * tip.dx * 10;
          a[o + 5] = -(22 + r2 * 40);
          a[o + 6] = 6 + r3 * 8;
        }
      }
      return a;
    });
    cursor.value = (start + n) % pool;
  }, false);

  // Wake the clock for the move plus the particles' tail, then let it sleep.
  useEffect(() => {
    if (reduce) return;
    frame.setActive(true);
    const t = setTimeout(() => {
      frame.setActive(false);
      last.value = -1;
    }, MOVE_MS + TAIL_MS);
    return () => clearTimeout(t);
    // `frame`, `last` are stable; only a new move should restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, reduce]);

  if (reduce) return null;
  return (
    <View pointerEvents="none" style={styles.layer}>
      {Array.from({ length: pool }, (_, i) =>
        fx.kind === 'sparks' ? (
          <Spark key={i} i={i} parts={parts} clock={clock} ramp={fx.ramp} glow={fx.glow} />
        ) : (
          <Bubble key={i} i={i} parts={parts} clock={clock} rim={fx.rims[i % fx.rims.length]} fill={fx.fill} shine={fx.shine} />
        ),
      )}
    </View>
  );
}

const HIDDEN_SPARK = { opacity: 0, transform: [{ translateX: -1000 }, { translateY: -1000 }, { rotate: '0rad' }, { scaleX: 1 }] };
const HIDDEN_BUBBLE = { opacity: 0, transform: [{ translateX: -1000 }, { translateY: -1000 }, { scale: 1 }] };

function Spark({
  i,
  parts,
  clock,
  ramp,
  glow,
}: {
  i: number;
  parts: SharedValue<number[]>;
  clock: SharedValue<number>;
  ramp: [string, string, string, string];
  glow: string;
}) {
  const style = useAnimatedStyle(() => {
    const a = parts.value;
    const o = i * STRIDE;
    const life = a[o + 1];
    const age = clock.value - a[o];
    if (!(life > 0) || age < 0 || age > life) return { ...HIDDEN_SPARK, backgroundColor: ramp[3] };
    const t = age / 1000;
    const vx = a[o + 4];
    const vy = a[o + 5] + SPARK.gravity * t;
    const x = a[o + 2] + vx * t;
    const y = a[o + 3] + a[o + 5] * t + 0.5 * SPARK.gravity * t * t;
    const k = age / life;
    // A streak as long as the spark is fast (motion blur), thinning as it cools.
    const len = Math.max(3, Math.min(18, Math.sqrt(vx * vx + vy * vy) * 0.045)) * a[o + 6];
    return {
      opacity: 1 - k * k,
      backgroundColor: interpolateColor(k, [0, 0.22, 0.6, 1], ramp),
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${Math.atan2(vy, vx)}rad` },
        { scaleX: len / SPARK.w },
      ],
    };
  });
  return <Animated.View style={[styles.spark, { boxShadow: `0 0 5px ${glow}` }, style]} />;
}

function Bubble({
  i,
  parts,
  clock,
  rim,
  fill,
  shine,
}: {
  i: number;
  parts: SharedValue<number[]>;
  clock: SharedValue<number>;
  rim: string;
  fill: string;
  shine: string;
}) {
  const style = useAnimatedStyle(() => {
    const a = parts.value;
    const o = i * STRIDE;
    const life = a[o + 1];
    const age = clock.value - a[o];
    if (!(life > 0) || age < 0 || age > life) return HIDDEN_BUBBLE;
    const t = age / 1000;
    const seed = a[o + 7];
    const k = age / life;
    // Rises faster as it goes (buoyancy) and wobbles side to side.
    const x = a[o + 2] + a[o + 4] * t + Math.sin(t * (5 + seed * 3) + seed * 6.28) * (2.5 + seed * 3);
    const y = a[o + 3] + a[o + 5] * t + 0.5 * BUBBLE.buoyancy * t * t;
    let scale = (a[o + 6] / BUBBLE.base) * (0.35 + 0.65 * Math.min(1, k * 5));
    let opacity = 0.95;
    if (k > 0.85) {
      // Pop: a quick swell and vanish.
      const q = (k - 0.85) / 0.15;
      scale *= 1 + 0.6 * q;
      opacity = 0.95 * (1 - q);
    }
    return {
      opacity,
      transform: [{ translateX: x }, { translateY: y }, { scale }],
    };
  });
  return (
    <Animated.View style={[styles.bubble, { borderColor: rim, backgroundColor: fill }, style]}>
      <View style={[styles.shine, { backgroundColor: shine }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'visible' },
  // Centered on the layer's origin, so translateX/Y put the particle's middle on its position.
  spark: {
    position: 'absolute',
    left: -SPARK.w / 2,
    top: -SPARK.h / 2,
    width: SPARK.w,
    height: SPARK.h,
    borderRadius: SPARK.h / 2,
  },
  bubble: {
    position: 'absolute',
    left: -BUBBLE.base / 2,
    top: -BUBBLE.base / 2,
    width: BUBBLE.base,
    height: BUBBLE.base,
    borderRadius: BUBBLE.base / 2,
    borderWidth: 1.2,
  },
  shine: { position: 'absolute', left: 2.4, top: 2, width: 3.2, height: 3.2, borderRadius: 1.6, opacity: 0.95 },
});
