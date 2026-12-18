import { useEffect, useId, useState, type ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { ART, ART_H, ART_W, VISOR, type Pivot } from '@/components/mascot-art';
import type { Pose } from '@/lib/coach';
import { mascotPalettes, type Mascot as MascotKind } from '@/lib/theme';
import { useTheme } from '@/providers/theme';

/**
 * The mascots (owner, 2026-12-18): a buffed chibi biker in all black for men, an elegant chibi bikeress in all
 * white with blonde hair for women, both always in a helmet with a black visor. They breathe, the visor catches
 * the light now and then, they strike a pose for what they're saying, and they hop when tapped.
 */

export type { Pose };

/** Joint angles in degrees (clockwise): shoulders and elbows of the figure's right (l) and left (r) arms. */
type Joints = { l: number; le: number; r: number; re: number; head: number };

const POSES: Record<MascotKind, Record<Pose, Joints>> = {
  biker: {
    idle: { l: 6, le: 0, r: -6, re: 0, head: 0 },
    wave: { l: 6, le: 0, r: -140, re: -28, head: -5 },
    // A double-biceps flex.
    cheer: { l: 98, le: 82, r: -98, re: -82, head: 0 },
    point: { l: 6, le: 0, r: -84, re: -6, head: -7 },
  },
  bikeress: {
    idle: { l: 4, le: 0, r: -4, re: 0, head: 0 },
    // Her arms are shorter than the biker's: kept wider so the hands clear the helmet.
    wave: { l: 4, le: 0, r: -118, re: -16, head: -6 },
    // Both arms up in a V.
    cheer: { l: 120, le: 16, r: -120, re: -16, head: 0 },
    point: { l: 4, le: 0, r: -84, re: -6, head: -7 },
  },
};

const SPRING = { damping: 13, stiffness: 150, mass: 0.8 };

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Rotation about a pivot (art units) for a view of the mascot's size: RN turns views about their center. */
function useTurn(angle: SharedValue<number>, pivot: Pivot, k: number, w: number, h: number, extra?: SharedValue<number>, gain = 0) {
  const dx = pivot.x * k - w / 2;
  const dy = pivot.y * k - h / 2;
  return useAnimatedStyle(() => ({
    transform: [
      { translateX: dx },
      { translateY: dy },
      { rotate: `${angle.value + (extra ? extra.value * gain : 0)}deg` },
      { translateX: -dx },
      { translateY: -dy },
    ],
  }));
}

const MIRROR = `matrix(-1 0 0 1 ${ART_W} 0)`;

export function Mascot({
  kind,
  size = 120,
  pose = 'idle',
  onPress,
  accessibilityLabel,
  style,
}: {
  /** Defaults to the active theme's mascot. */
  kind?: MascotKind;
  /** Width in points; the height is 1.2 × the width. */
  size?: number;
  pose?: Pose;
  /** Tapping makes the mascot hop (and calls this). */
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const who = kind ?? theme.mascot;
  const art = ART[who];
  const c = mascotPalettes[who];
  const reduce = useReducedMotion();
  const clipId = `visor${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const w = size;
  const h = (size * ART_H) / ART_W;
  const k = size / ART_W;
  const start = POSES[who][pose];

  const l = useSharedValue(start.l);
  const le = useSharedValue(start.le);
  const r = useSharedValue(start.r);
  const re = useSharedValue(start.re);
  const head = useSharedValue(start.head);
  const breath = useSharedValue(0);
  const wave = useSharedValue(0);
  const hop = useSharedValue(0);
  const glint = useSharedValue(0);
  const [cheering, setCheering] = useState(false);
  const shown: Pose = cheering ? 'cheer' : pose;

  // Pose changes spring into place; waving swings the forearm.
  useEffect(() => {
    const p = POSES[who][shown];
    const to = (v: SharedValue<number>, n: number) => v.set(reduce ? n : withSpring(n, SPRING));
    to(l, p.l);
    to(le, p.le);
    to(r, p.r);
    to(re, p.re);
    to(head, p.head);
    if (shown === 'wave' && !reduce) {
      wave.set(withRepeat(withSequence(withTiming(1, { duration: 260 }), withTiming(-1, { duration: 260 })), -1, true));
    } else {
      cancelAnimation(wave);
      wave.set(withTiming(0, { duration: 150 }));
    }
  }, [who, shown, reduce, l, le, r, re, head, wave]);

  // Idle life: breathing, and a glint across the visor every few seconds.
  useEffect(() => {
    if (reduce) return;
    breath.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }), -1, true));
    glint.set(
      withRepeat(
        withSequence(
          withDelay(2800 + Math.random() * 1800, withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) })),
          withTiming(0, { duration: 0 }),
        ),
        -1,
      ),
    );
    return () => {
      cancelAnimation(breath);
      cancelAnimation(glint);
    };
  }, [reduce, breath, glint]);

  useEffect(() => {
    if (!cheering) return;
    const t = setTimeout(() => setCheering(false), 1100);
    return () => clearTimeout(t);
  }, [cheering]);

  const body = useAnimatedStyle(() => ({ transform: [{ translateY: (-2.2 * breath.value + hop.value) * k }] }));
  const { neck, shoulder, elbow, hair } = art.pivots;
  const mirror = (p: Pivot): Pivot => ({ x: ART_W - p.x, y: p.y });
  const breathTilt = useSharedValue(0);
  const headStyle = useTurn(head, neck, k, w, h, breath, 2.5);
  const lStyle = useTurn(l, shoulder, k, w, h, breath, 2);
  const leStyle = useTurn(le, elbow, k, w, h);
  const rStyle = useTurn(r, mirror(shoulder), k, w, h, breath, -2);
  const reStyle = useTurn(re, mirror(elbow), k, w, h, wave, -20);
  const hairStyle = useTurn(breathTilt, hair, k, w, h, breath, 3);
  const glintProps = useAnimatedProps(() => ({ x: -70 + glint.value * 300 }));

  const layer = (children: ReactNode, mirrored = false) => (
    <Svg width={w} height={h} viewBox={`0 0 ${ART_W} ${ART_H}`} style={{ position: 'absolute', left: 0, top: 0 }}>
      {mirrored ? <G transform={MIRROR}>{children}</G> : children}
    </Svg>
  );
  const abs = { position: 'absolute' as const, left: 0, top: 0, width: w, height: h };

  const figure = (
    <View style={[{ width: w, height: h }, style]} pointerEvents={onPress ? 'box-none' : 'none'}>
      {layer(art.floor(c))}
      <Animated.View style={[abs, body]}>
        {art.hairBack ? <Animated.View style={[abs, hairStyle]}>{layer(art.hairBack(c))}</Animated.View> : null}
        {layer(art.legs(c))}
        {layer(art.torso(c))}
        <Animated.View style={[abs, lStyle]}>
          {layer(art.upperArm(c))}
          <Animated.View style={[abs, leStyle]}>{layer(art.foreArm(c))}</Animated.View>
        </Animated.View>
        <Animated.View style={[abs, rStyle]}>
          {layer(art.upperArm(c), true)}
          <Animated.View style={[abs, reStyle]}>{layer(art.foreArm(c), true)}</Animated.View>
        </Animated.View>
        <Animated.View style={[abs, headStyle]}>
          {art.hairFront ? layer(art.hairFront(c)) : null}
          <Svg width={w} height={h} viewBox={`0 0 ${ART_W} ${ART_H}`} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Defs>
              <ClipPath id={clipId}>
                <Path d={VISOR} />
              </ClipPath>
            </Defs>
            {art.helmet(c)}
            <G clipPath={`url(#${clipId})`}>
              <G transform="rotate(24 100 72)">
                <AnimatedRect y={-40} width={18} height={220} fill={c.shine} fillOpacity={0.28} animatedProps={glintProps} />
              </G>
            </G>
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );

  if (!onPress) return figure;
  return (
    <Pressable
      onPress={() => {
        if (!reduce) {
          hop.set(
            withSequence(
              withTiming(-16, { duration: 150, easing: Easing.out(Easing.quad) }),
              withSpring(0, { damping: 8, stiffness: 200 }),
            ),
          );
          setCheering(true);
        }
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? 'Mascot'}
      hitSlop={6}
    >
      {figure}
    </Pressable>
  );
}
