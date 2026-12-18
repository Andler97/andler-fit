import { useState } from 'react';
import { Text, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Mascot, type Pose } from '@/components/mascot';
import type { CoachLine } from '@/lib/coach';
import { radius, space } from '@/lib/theme';
import { makeStyles } from '@/providers/theme';

/**
 * The theme's mascot with a speech bubble: the mascots guide and encourage the user (owner, 2026-12-18). What
 * they say comes from `src/lib/coach.ts`; tapping the mascot makes it hop and calls `onPress` (e.g. for the next
 * tip).
 */
export function Coach({
  text,
  id,
  pose = 'idle',
  size = 84,
  onPress,
  style,
}: {
  text: string;
  /** Fades the bubble in again only when this changes (defaults to the text). */
  id?: string;
  pose?: Pose;
  size?: number;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  const s = useStyles();
  return (
    <View style={[s.row, style]}>
      <Mascot size={size} pose={pose} onPress={onPress ?? (() => {})} accessibilityLabel="Mascot, tap for another tip" />
      <View style={s.bubbleWrap}>
        <View style={s.tail} />
        <Animated.View key={id ?? text} entering={FadeIn.duration(220)} style={s.bubble} accessibilityLiveRegion="polite">
          <Text style={s.text}>{text}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

/**
 * A coach that talks through `lines` (src/lib/coach.ts): the first one fits the moment, each tap on the mascot
 * shows the next. Starts over at the first when the situation (its `id`) changes.
 */
export function CoachLines({ lines, size, style }: { lines: CoachLine[]; size?: number; style?: ViewStyle }) {
  const [at, setAt] = useState({ first: lines[0]?.id, index: 0 });
  if (at.first !== lines[0]?.id) setAt({ first: lines[0]?.id, index: 0 });
  if (!lines.length) return null;
  const line = lines[at.index % lines.length];
  return (
    <Coach
      text={line.text}
      id={`${line.id}:${at.index}`}
      pose={line.pose}
      size={size}
      style={style}
      onPress={() => setAt((a) => ({ ...a, index: a.index + 1 }))}
    />
  );
}

const TAIL = 12;

const useStyles = makeStyles(({ colors, cardShadow }) => ({
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  bubbleWrap: { flex: 1, marginLeft: space.xs, marginBottom: space.md, justifyContent: 'center' },
  bubble: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    ...(cardShadow ? { boxShadow: cardShadow } : null),
  },
  // A diamond half-hidden under the bubble's left edge, pointing at the mascot.
  tail: {
    position: 'absolute',
    left: -TAIL / 2 + 1,
    bottom: 18,
    width: TAIL,
    height: TAIL,
    backgroundColor: colors.card,
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    transform: [{ rotate: '45deg' }],
    zIndex: 1,
  },
  text: { fontSize: 15, lineHeight: 21, color: colors.text, fontWeight: '500' },
}));
