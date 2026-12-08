import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { MONTHS, dayTitle, todayLocalISO } from '@/lib/dates';
import { colors, radius, space } from '@/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export { Ionicons };

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <SafeAreaView style={[styles.screen, style]} edges={['top', 'left', 'right']}>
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
  // Red fills under white text use primaryDark: white on primary is only 3.4:1 (owner, 2026-11-21).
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
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, opacity: isDisabled ? 0.6 : pressed ? 0.85 : 1 },
        variant === 'secondary' ? { borderWidth: 1, borderColor: colors.border } : null,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[styles.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.pill,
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
 * On/off switch: white knob, red track with "ON" when on, gray when off. Replaces RN's Switch, which can't show
 * a label and draws its own thumb colors on web.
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
  const [pos] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.timing(pos, { toValue: value ? 1 : 0, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [value, pos]);
  const translateX = pos.interpolate({ inputRange: [0, 1], outputRange: [0, TOGGLE.width - THUMB - TOGGLE.pad * 2] });
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value} // RN-web reads this one, not accessibilityState.checked
      style={[
        styles.toggle,
        { backgroundColor: value ? colors.primaryDark : colors.border, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {value ? <Text style={styles.toggleText}>ON</Text> : null}
      <Animated.View style={[styles.toggleThumb, { transform: [{ translateX }] }]} />
    </Pressable>
  );
}

/**
 * Round icon button. `card` sits on the page background, `light` on a card, `filled` is red (primaryDark, so
 * its white icon has contrast), `plain` is a bare icon.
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
        styles.iconBtn,
        { width: size, height: size, backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.55)} color={fg} />
    </Pressable>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.section}>{children}</Text>;
}

export function ProgressBar({ progress, color = colors.primary }: { progress: number; color?: string }) {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${p * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

/** Circular progress (0..1) with content centered inside. */
export function Ring({
  size,
  stroke = 8,
  progress,
  color = colors.primary,
  children,
}: {
  size: number;
  stroke?: number;
  progress: number;
  color?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const mid = size / 2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={mid} cy={mid} r={r} stroke={colors.border} strokeWidth={stroke} fill="none" />
        {p > 0 ? (
          <Circle
            cx={mid}
            cy={mid}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - p)}
            transform={`rotate(-90 ${mid} ${mid})`}
          />
        ) : null}
      </Svg>
      {children}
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
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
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
                  style={[styles.option, active && { backgroundColor: colors.border }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={styles.optionText}>{o.label}</Text>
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
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <IconButton icon="close" variant="plain" label="Close" onPress={onClose} />
          </View>
          <View style={{ paddingHorizontal: space.sm }}>{children}</View>
        </View>
      </View>
    </Modal>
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
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Go to date</Text>
            <IconButton icon="close" variant="plain" label="Close" onPress={onClose} />
          </View>
          <View style={styles.calNav}>
            <IconButton
              icon="chevron-back"
              variant="plain"
              label="Previous month"
              onPress={() => shift(-1)}
              disabled={month <= min.slice(0, 7)}
            />
            <Text style={styles.calMonth}>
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
          <View style={styles.calGrid}>
            {WEEKDAY_INITIALS.map((d, i) => (
              <Text key={`w${i}`} style={[styles.calCell, styles.calWeekday]}>
                {d}
              </Text>
            ))}
            {cells.map((iso, i) => {
              if (!iso) return <View key={`e${i}`} style={styles.calCell} />;
              const disabled = iso < min || iso > max;
              const selected = iso === value;
              return (
                <View key={iso} style={styles.calCell}>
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
                      styles.calDay,
                      selected && { backgroundColor: colors.primaryDark },
                      iso === today && !selected && { borderWidth: 1, borderColor: colors.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.calDayText,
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

/** Yes/no confirmation that also works on web (RN-web's Alert is a no-op). */
export function confirmAsync(title: string, message: string, confirmText = 'Delete'): Promise<boolean> {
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
        { text: confirmText, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

const styles = StyleSheet.create({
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
  section: { fontSize: 13, fontWeight: '700', letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase', marginTop: space.lg, marginBottom: space.sm },
  barTrack: { height: 6, borderRadius: radius.pill, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: radius.pill },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  // Sheets sit one step above the page (like iOS's elevated dark surfaces) so their edge shows on the overlay.
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: space.md, paddingTop: space.sm },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.sm, marginBottom: space.xs },
  sheetTitle: { fontSize: 15, fontWeight: '800', letterSpacing: 1, color: colors.text, textTransform: 'uppercase' },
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
  btnText: { fontSize: 16, fontWeight: '700' },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, borderWidth: 1, borderColor: colors.border },
  pill: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.pill, borderWidth: 1, marginRight: 8, marginBottom: 8 },
});
