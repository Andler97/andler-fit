import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated as RNAnimated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { MOVE_MS, Particles } from '@/components/fx/particles';
import { MONTHS, dayTitle, todayLocalISO } from '@/lib/dates';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export { Ionicons };

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const s = useStyles();
  return (
    <SafeAreaView style={[s.screen, style]} edges={['top', 'left', 'right']}>
      {children}
    </SafeAreaView>
  );
}

/** `light` is white with dark text (e.g. Sign in with Apple on a dark background, per Apple's guidelines). */
type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'dark' | 'light';
export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  // Red/pink fills under white text use primaryDark: white on primary is under 4.5:1 (owner, 2026-11-21).
  const bg =
    variant === 'primary' || variant === 'danger'
      ? colors.primaryDark
      : variant === 'dark'
        ? colors.black
        : variant === 'light'
          ? colors.white
          : colors.card;
  const fg = variant === 'secondary' ? colors.text : variant === 'light' ? colors.black : colors.white;
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      // Announced as a button with its title (the spinner replaces the text while loading, so the label stays).
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, opacity: isDisabled ? 0.6 : pressed ? 0.85 : 1 },
        variant === 'secondary' ? { borderWidth: 1, borderColor: colors.border } : null,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const s = useStyles();
  return <View style={[s.card, style]}>{children}</View>;
}

export function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  // Pills are single-choice groups (protocol, sex, chart range): say which one is picked.
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active, checked: active }}
      aria-checked={active} // RN-web reads this one, not accessibilityState.checked
      style={[
        s.pill,
        {
          backgroundColor: active ? colors.primaryDark : colors.card,
          borderColor: active ? colors.primaryDark : colors.border,
        },
      ]}
    >
      <Text style={{ color: active ? colors.white : colors.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const TOGGLE = { width: 56, height: 30, pad: 2 };
const THUMB = TOGGLE.height - TOGGLE.pad * 2;

/**
 * On/off switch: white knob, red/pink track with "ON" when on, gray when off. Replaces RN's Switch, which can't
 * show a label and draws its own thumb colors on web.
 */
export function Toggle({
  value,
  onValueChange,
  label,
  disabled,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  /** Read by screen readers; the visible label sits next to the toggle. */
  label: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const s = useStyles();
  const [pos] = useState(() => new RNAnimated.Value(value ? 1 : 0));
  useEffect(() => {
    RNAnimated.timing(pos, { toValue: value ? 1 : 0, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [value, pos]);
  const translateX = pos.interpolate({ inputRange: [0, 1], outputRange: [0, TOGGLE.width - THUMB - TOGGLE.pad * 2] });
  // Off: the dark theme's gray, or the light theme's mauve (a white knob on a pale pink track would vanish).
  const off = theme.dark ? theme.colors.border : theme.colors.muted;
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value} // RN-web reads this one, not accessibilityState.checked
      style={[s.toggle, { backgroundColor: value ? theme.colors.primaryDark : off, opacity: disabled ? 0.5 : 1 }]}
    >
      {value ? <Text style={s.toggleText}>ON</Text> : null}
      <RNAnimated.View style={[s.toggleThumb, { transform: [{ translateX }] }]} />
    </Pressable>
  );
}

/**
 * Round icon button. `card` sits on the page background, `light` on a card, `filled` is red/pink (primaryDark,
 * so its white icon has contrast), `plain` is a bare icon.
 */
export function IconButton({
  icon,
  onPress,
  variant = 'card',
  size = 40,
  disabled,
  label,
  color,
}: {
  icon: IconName;
  onPress: () => void;
  variant?: 'card' | 'light' | 'filled' | 'plain';
  size?: number;
  disabled?: boolean;
  label: string;
  /** Icon color override. */
  color?: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const bg =
    variant === 'filled'
      ? colors.primaryDark
      : variant === 'card'
        ? colors.card
        : variant === 'light'
          ? colors.bg
          : 'transparent';
  const fg = color ?? (variant === 'filled' ? colors.white : colors.text);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        s.iconBtn,
        { width: size, height: size, backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.55)} color={fg} />
    </Pressable>
  );
}

/** A load or save error in the theme's danger color, with an optional "Try again". */
export function ErrorNote({ message, onRetry, style }: { message: string; onRetry?: () => void; style?: ViewStyle }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={[s.errorRow, style]} accessibilityRole="alert">
      <Ionicons name="alert-circle" size={18} color={colors.danger} style={{ marginTop: 1 }} />
      <Text style={s.errorText}>{message}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={8}>
          <Text style={s.errorRetry}>Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.section}>{children}</Text>;
}

/**
 * A number that glides to `target` (0..1 for trackers) whenever it changes, starting from 0 on mount, so bars,
 * rings and gauges fill up when they appear. Jumps straight there when the OS asks for reduced motion.
 */
export function useTween(target: number, duration = MOVE_MS): SharedValue<number> {
  const value = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    value.set(reduce ? target : withTiming(target, { duration, easing: Easing.out(Easing.cubic) }));
  }, [target, reduce, duration, value]);
  return value;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
const BAR_H = 6;

/** Progress bar (0..1) that slides to new values, throwing the theme's sparks or bubbles off its tip. */
export function ProgressBar({ progress, color }: { progress: number; color?: string }) {
  const theme = useTheme();
  const s = useStyles();
  const p = clamp01(progress);
  const value = useTween(p);
  const [width, setWidth] = useState(0);
  const fill = useAnimatedStyle(() => ({ width: `${value.value * 100}%` }));
  return (
    <View style={s.barWrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={s.barTrack}>
        <Animated.View style={[s.barFill, { backgroundColor: color ?? theme.colors.accent }, fill]} />
      </View>
      {width > 0 ? (
        <Particles fx={theme.fx} progress={value} path={{ type: 'bar', width, y: BAR_H / 2 }} moving={p} />
      ) : null}
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Circular progress (0..1) with content centered inside; sweeps to new values with the theme's particles. */
export function Ring({
  size,
  stroke = 8,
  progress,
  color,
  children,
}: {
  size: number;
  stroke?: number;
  progress: number;
  color?: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = clamp01(progress);
  const mid = size / 2;
  const value = useTween(p);
  // Hidden at 0: a round cap would otherwise draw a dot.
  const arc = useAnimatedProps(() => ({
    strokeDashoffset: c * (1 - value.value),
    strokeOpacity: value.value > 0.002 ? 1 : 0,
  }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={mid} cy={mid} r={r} stroke={theme.colors.border} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={mid}
          cy={mid}
          r={r}
          stroke={color ?? theme.colors.accent}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          transform={`rotate(-90 ${mid} ${mid})`}
          animatedProps={arc}
        />
      </Svg>
      {children}
      <Particles
        fx={theme.fx}
        progress={value}
        path={{ type: 'arc', cx: mid, cy: mid, r, start: -90, sweep: 360 }}
        moving={p}
      />
    </View>
  );
}

/** Bottom sheet with a single-choice list (e.g. "How much?", meal picker). */
export function SelectSheet({
  visible,
  title,
  options,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: { key: string; label: string }[];
  selected: string;
  onSelect: (key: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={s.sheetHeader}>
            <Text style={s.sheetTitle}>{title}</Text>
            <IconButton icon="close" variant="plain" label="Close" onPress={onClose} />
          </View>
          <ScrollView style={{ maxHeight: 440 }}>
            {options.map((o) => {
              const active = o.key === selected;
              return (
                <Pressable
                  key={o.key}
                  onPress={() => {
                    onSelect(o.key);
                    onClose();
                  }}
                  style={[s.option, active && { backgroundColor: colors.border }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={s.optionText}>{o.label}</Text>
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={active ? colors.primary : colors.muted}
                  />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Bottom sheet with a title and any content (pop-ups, notices). */
export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  // Rises with the keyboard on iOS so a field in the sheet (and its Save button) stays visible.
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={s.sheetHeader}>
            <Text style={s.sheetTitle}>{title}</Text>
            <IconButton icon="close" variant="plain" label="Close" onPress={onClose} />
          </View>
          <View style={{ paddingHorizontal: space.sm }}>{children}</View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Bottom sheet to pick a time of day: a grid of the 24 hours and quarter-hour minutes. Each tap applies at once
 * (whatever depends on the time updates behind the sheet); Done closes it.
 */
export function TimePickerSheet({
  visible,
  title,
  hour,
  minute,
  onChange,
  onClose,
}: {
  visible: boolean;
  title: string;
  hour: number;
  minute: number;
  onChange: (hour: number, minute: number) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const chip = (key: string, label: string, active: boolean, a11y: string, width: DimensionValue, onPress: () => void) => (
    <View key={key} style={{ width, padding: 3 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="radio"
        accessibilityState={{ selected: active, checked: active }}
        accessibilityLabel={a11y}
        style={({ pressed }) => [
          s.timeChip,
          { backgroundColor: active ? colors.primaryDark : colors.bg, borderColor: active ? colors.primaryDark : colors.border },
          pressed && !active && { opacity: 0.7 },
        ]}
      >
        <Text style={[s.timeChipText, { color: active ? colors.white : colors.text }]}>{label}</Text>
      </Pressable>
    </View>
  );
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <Text style={s.timeValue} accessibilityLiveRegion="polite">
        {pad2(hour)}:{pad2(minute)}
      </Text>
      <Text style={s.timeLabel}>Hour</Text>
      <View style={s.timeGrid}>
        {Array.from({ length: 24 }, (_, h) =>
          chip(`h${h}`, pad2(h), h === hour, `${h} o’clock`, '16.666%', () => onChange(h, minute)),
        )}
      </View>
      <Text style={s.timeLabel}>Minutes</Text>
      <View style={s.timeGrid}>
        {[0, 15, 30, 45].map((m) => chip(`m${m}`, `:${pad2(m)}`, m === minute, `${m} minutes past`, '25%', () => onChange(hour, m)))}
      </View>
      <View style={{ height: space.md }} />
      <Button title="Done" onPress={onClose} />
    </Sheet>
  );
}

const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * Bottom sheet with a month calendar (weeks start on Monday). Days outside `min`..`max` ('YYYY-MM-DD') are
 * disabled. Mount it only while open: it starts on `value`'s month.
 */
export function DatePickerSheet({
  value,
  min,
  max,
  onSelect,
  onClose,
}: {
  value: string;
  min: string;
  max: string;
  onSelect: (iso: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [month, setMonth] = useState(value.slice(0, 7)); // 'YYYY-MM'
  const [y, m] = month.split('-').map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);
  const today = todayLocalISO();
  const shift = (n: number) => setMonth(todayLocalISO(new Date(y, m - 1 + n, 1)).slice(0, 7));
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={s.sheetHeader}>
            <Text style={s.sheetTitle}>Go to date</Text>
            <IconButton icon="close" variant="plain" label="Close" onPress={onClose} />
          </View>
          <View style={s.calNav}>
            <IconButton
              icon="chevron-back"
              variant="plain"
              label="Previous month"
              onPress={() => shift(-1)}
              disabled={month <= min.slice(0, 7)}
            />
            <Text style={s.calMonth}>
              {MONTHS[m - 1]} {y}
            </Text>
            <IconButton
              icon="chevron-forward"
              variant="plain"
              label="Next month"
              onPress={() => shift(1)}
              disabled={month >= max.slice(0, 7)}
            />
          </View>
          <View style={s.calGrid}>
            {WEEKDAY_INITIALS.map((d, i) => (
              <Text key={`w${i}`} style={[s.calCell, s.calWeekday]}>
                {d}
              </Text>
            ))}
            {cells.map((iso, i) => {
              if (!iso) return <View key={`e${i}`} style={s.calCell} />;
              const disabled = iso < min || iso > max;
              const selected = iso === value;
              return (
                <View key={iso} style={s.calCell}>
                  <Pressable
                    disabled={disabled}
                    onPress={() => {
                      onSelect(iso);
                      onClose();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={dayTitle(iso, today)}
                    accessibilityState={{ selected, disabled }}
                    style={[
                      s.calDay,
                      selected && { backgroundColor: colors.primaryDark },
                      iso === today && !selected && { borderWidth: 1, borderColor: colors.primary },
                    ]}
                  >
                    <Text
                      style={[
                        s.calDayText,
                        selected && { color: colors.white, fontWeight: '700' },
                        disabled && { color: colors.muted, opacity: 0.45 },
                      ]}
                    >
                      {Number(iso.slice(8))}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Yes/no confirmation that also works on web (RN-web's Alert is a no-op). The confirm button is red on iOS unless
 * `destructive` is false (for an action that can be undone, like hiding a card).
 */
export function confirmAsync(title: string, message: string, confirmText = 'Delete', destructive = true): Promise<boolean> {
  if (Platform.OS === 'web') {
    const confirm = (globalThis as { confirm?: (m: string) => boolean }).confirm;
    return Promise.resolve(confirm ? confirm(`${title}\n\n${message}`) : false);
  }
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

const useStyles = makeStyles(({ colors, cardShadow }) => ({
  iconBtn: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  toggle: {
    width: TOGGLE.width,
    height: TOGGLE.height,
    borderRadius: TOGGLE.height / 2,
    padding: TOGGLE.pad,
    justifyContent: 'center',
  },
  toggleText: {
    position: 'absolute',
    left: 9,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: colors.white,
  },
  toggleThumb: { width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: colors.white },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginBottom: space.sm },
  errorText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.danger },
  errorRetry: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.primary },
  section: { fontSize: 13, fontWeight: '700', letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase', marginTop: space.lg, marginBottom: space.sm },
  barWrap: { height: BAR_H, justifyContent: 'center' },
  barTrack: { height: BAR_H, borderRadius: radius.pill, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: BAR_H, borderRadius: radius.pill },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  // Sheets sit one step above the page (like iOS's elevated dark surfaces) so their edge shows on the overlay.
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: space.md, paddingTop: space.sm },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.sm, marginBottom: space.xs },
  sheetTitle: { fontSize: 15, fontWeight: '800', letterSpacing: 1, color: colors.text, textTransform: 'uppercase' },
  timeValue: { fontSize: 40, fontWeight: '800', color: colors.text, textAlign: 'center', fontVariant: ['tabular-nums'], marginBottom: space.sm },
  timeLabel: { fontSize: 13, fontWeight: '700', color: colors.muted, marginTop: space.sm, marginBottom: 2, marginLeft: 3 },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  timeChip: { height: 42, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  timeChipText: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, paddingHorizontal: space.sm, borderRadius: radius.md },
  optionText: { fontSize: 17, color: colors.text, flex: 1, marginRight: space.sm },
  calNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.xs },
  calMonth: { fontSize: 17, fontWeight: '700', color: colors.text },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingBottom: space.sm },
  calCell: { width: '14.2857%', alignItems: 'center', paddingVertical: 3 },
  calWeekday: { fontSize: 13, fontWeight: '600', color: colors.muted, textAlign: 'center', paddingVertical: space.xs },
  calDay: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  calDayText: { fontSize: 16, color: colors.text, fontVariant: ['tabular-nums'] },
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.lg },
  btn: { height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  // Centered when a long title or a large text size wraps it (left-aligned lines looked broken in half-width buttons).
  btnText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  // Light theme: white cards lift off the blush page with a faint pink shadow; dark cards need none.
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...(cardShadow ? { boxShadow: cardShadow } : null),
  },
  pill: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.pill, borderWidth: 1, marginRight: 8, marginBottom: 8 },
}));
