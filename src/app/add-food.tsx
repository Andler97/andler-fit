import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SectionList,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { IconButton, Ionicons, Screen, SectionTitle, Toggle } from '@/components/kit';
import { useAuth } from '@/providers/auth';
import { dayTitle, isISODate, mealForNow, todayLocalISO } from '@/lib/dates';
import { isMealType, mealLabel } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import {
  amountText,
  defaultPortion,
  foodKey,
  gramsFor,
  loadMyFoods,
  macrosFor,
  searchFoods,
  searchLocalFoods,
  trackFood,
  type FoodItem,
  type MyFood,
} from '@/lib/food';
import { radius, space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

// Typing searches our own database (foods found before, generic ones first) after a short pause: no outside
// API, so no rate limit (owner, 2026-11-21). USDA / Open Food Facts run only when Search is pressed: OFF allows
// ~10 searches/min and USDA ~1,000/hour on one key for all users, so quick repeats are coalesced and the same
// query isn't re-submitted.
const LIVE_DEBOUNCE_MS = 250;
const DEBOUNCE_MS = 350;
const REPEAT_WINDOW_MS = 5000;

type Row = { item: FoodItem; favorite: boolean };
type Remote = { key: string; q: string; items: FoodItem[] };

const searchKey = (q: string, packaged: boolean) => `${packaged ? 'off' : 'usda'}:${q.trim().toLowerCase()}`;

/** Generic foods first (from either list), then the Search results in their order, then live-only matches. */
function mergeResults(local: FoodItem[], remote: FoodItem[]): FoodItem[] {
  const seen = new Set<string>();
  const out: FoodItem[] = [];
  const push = (i: FoodItem) => {
    const k = foodKey(i);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(i);
  };
  [...remote, ...local].filter((i) => i.generic).forEach(push);
  remote.forEach(push);
  local.forEach(push);
  return out;
}

export default function AddFood() {
  const { colors } = useTheme();
  const st = useStyles();
  const params = useLocalSearchParams<{ meal?: string; date?: string }>();
  const meal = isMealType(params.meal) ? params.meal : mealForNow();
  // The diary day being viewed; entries are logged to it, not necessarily today.
  const today = todayLocalISO();
  const day = isISODate(params.date) ? params.date : today;
  const dayText = day !== today ? dayTitle(day, today) : null;
  const router = useRouter();
  const { session } = useAuth();
  const uid = session?.user.id;

  const [query, setQuery] = useState('');
  const [packaged, setPackaged] = useState(false);
  const [local, setLocal] = useState<FoodItem[] | null>(null);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<MyFood[]>([]);
  const [added, setAdded] = useState<Record<string, boolean>>({});

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);
  const lastSearch = useRef<{ key: string; at: number } | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Live results while typing (our database only).
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setLocal(null);
      return;
    }
    let active = true;
    const t = setTimeout(() => {
      searchLocalFoods(q, packaged)
        .then((items) => active && setLocal(items))
        .catch(() => active && setLocal(null)); // Search (USDA / OFF) still works without it
    }, LIVE_DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query, packaged]);

  // Favorites + recents. Reloaded on focus so a heart toggled on the detail screen shows up here.
  useFocusEffect(
    useCallback(() => {
      if (!uid) return;
      let active = true;
      loadMyFoods(uid)
        .then((f) => active && setMine(f))
        .catch((e: unknown) => active && setError(errorMessage(e, 'Could not load your foods.')));
      return () => {
        active = false;
      };
    }, [uid]),
  );

  const search = (text: string, pk: boolean) => {
    const q = text.trim();
    if (q.length < 2) return;
    const key = searchKey(q, pk);
    const now = Date.now();
    if (lastSearch.current?.key === key && now - lastSearch.current.at < REPEAT_WINDOW_MS) return;
    lastSearch.current = { key, at: now };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const id = ++requestId.current;
      setSearching(true);
      setError(null);
      try {
        const items = await searchFoods(q, pk);
        if (id !== requestId.current) return;
        setRemote({ key, q, items });
      } catch (e) {
        if (id !== requestId.current) return;
        lastSearch.current = null; // allow a retry of the same query
        setError(errorMessage(e, 'Search failed. Please try again.'));
      } finally {
        if (id === requestId.current) setSearching(false);
      }
    }, DEBOUNCE_MS);
  };

  const clear = () => {
    setQuery('');
    setLocal(null);
    setRemote(null);
    setError(null);
  };

  const open = (item: FoodItem) =>
    router.push({ pathname: '/food/[id]', params: { id: foodKey(item), meal, date: day } });

  const quickAdd = async (item: FoodItem) => {
    if (!uid) return;
    const key = foodKey(item);
    if (added[key]) return; // one quick add per item; open the detail screen to log more
    const { option, quantity } = defaultPortion(item);
    if (quantity <= 0) {
      open(item); // grams-only food: there's no default amount to add, so ask for one
      return;
    }
    try {
      setAdded((a) => ({ ...a, [key]: true }));
      await trackFood(uid, item, meal, option, quantity, day);
    } catch (e) {
      setAdded((a) => ({ ...a, [key]: false }));
      Alert.alert('Could not add', errorMessage(e));
    }
  };

  const filter = query.trim().toLowerCase();
  const myRows: Row[] = mine
    .filter((f) => !filter || f.name.toLowerCase().includes(filter) || f.brand?.toLowerCase().includes(filter))
    .map((f) => ({ item: f, favorite: f.favorite }));
  const favIds = new Set(mine.filter((f) => f.favorite).map((f) => f.foodId));
  // Search results only count while the text and the Packaged toggle still match what was searched.
  const remoteNow = remote && remote.key === searchKey(query, packaged) ? remote : null;
  const results = mergeResults(filter.length >= 2 ? (local ?? []) : [], remoteNow?.items ?? []);
  const resultRows: Row[] = results.map((item) => ({ item, favorite: favIds.has(item.foodId) }));

  const sections = [
    ...(myRows.length ? [{ title: 'Food', data: myRows }] : []),
    ...(resultRows.length ? [{ title: 'Results', data: resultRows }] : []),
  ];

  let footer: string | null = null;
  if (!searching && filter.length >= 2) {
    if (remoteNow && !results.length) {
      footer = `No results for “${remoteNow.q}”.${packaged ? '' : ' Try turning on Packaged foods.'}`;
    } else if (!remoteNow) {
      footer = results.length ? 'Press Search for more results.' : 'Press Search to look it up.';
    }
  }

  return (
    <Screen>
      <View style={st.header}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <View style={{ alignItems: 'center' }}>
          <Text style={st.title}>{mealLabel(meal)}</Text>
          {dayText ? <Text style={st.subtitle}>{dayText}</Text> : null}
        </View>
        <View style={{ width: 40 }} />
      </View>

      <View style={st.searchRow}>
        <View style={st.searchBox}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => search(query, packaged)}
            placeholder={packaged ? 'Search packaged foods' : 'Search food'}
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            autoCorrect={false}
            autoFocus
            style={st.input}
          />
          {query ? (
            <Pressable onPress={clear} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <IconButton
          icon="barcode-outline"
          label="Scan a barcode"
          size={46}
          onPress={() => router.push({ pathname: '/scan', params: { meal, date: day } })}
        />
      </View>

      <View style={st.toggleRow}>
        <Text style={st.toggleLabel}>Packaged foods</Text>
        <Toggle
          value={packaged}
          onValueChange={(v) => {
            setPackaged(v);
            search(query, v);
          }}
          label="Packaged foods"
        />
      </View>

      {error ? <Text style={st.error}>{error}</Text> : null}

      <SectionList
        sections={sections}
        keyExtractor={(r) => foodKey(r.item)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: space.xl }}
        renderSectionHeader={({ section }) => <SectionTitle>{section.title}</SectionTitle>}
        renderItem={({ item: r }) => (
          <FoodRowView
            item={r.item}
            favorite={r.favorite}
            added={!!added[foodKey(r.item)]}
            onOpen={() => open(r.item)}
            onAdd={() => quickAdd(r.item)}
          />
        )}
        ListHeaderComponent={
          searching ? <ActivityIndicator color={colors.primary} style={{ marginTop: space.md }} /> : undefined
        }
        ListFooterComponent={footer ? <Text style={st.empty}>{footer}</Text> : undefined}
        ListEmptyComponent={
          !searching && filter.length < 2 ? (
            <Text style={st.empty}>Type a food to search, or scan a barcode.</Text>
          ) : undefined
        }
      />
    </Screen>
  );
}

function FoodRowView({
  item,
  favorite,
  added,
  onOpen,
  onAdd,
}: {
  item: FoodItem;
  favorite: boolean;
  added: boolean;
  onOpen: () => void;
  onAdd: () => void;
}) {
  const { colors } = useTheme();
  const st = useStyles();
  const { option, quantity } = defaultPortion(item);
  // Grams-only foods have no default amount; show their energy per 100 g instead of "0 kcal".
  const kcal = macrosFor(item, quantity > 0 ? gramsFor(option, quantity) : 100).kcal;
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [st.row, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, marginRight: space.sm }}>
        <Text style={st.rowName} numberOfLines={2}>
          {item.name}
        </Text>
        <View style={st.rowMeta}>
          <Text style={st.rowKcal}>{kcal} kcal</Text>
          {item.verified ? <Ionicons name="checkmark-circle" size={15} color={colors.primary} /> : null}
          {favorite ? <Ionicons name="heart" size={14} color={colors.primary} /> : null}
        </View>
        <Text style={st.rowSub} numberOfLines={1}>
          {item.brand ? `${item.brand} · ` : ''}
          {quantity > 0 ? amountText(option, quantity) : 'per 100 g'}
        </Text>
      </View>
      <IconButton
        icon={added ? 'checkmark' : 'add'}
        variant={added ? 'filled' : 'light'}
        label={added ? `${item.name} added` : `Add ${item.name}`}
        onPress={onAdd}
      />
    </Pressable>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.md },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 0 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
  toggleLabel: { fontSize: 15, color: colors.text, fontWeight: '600' },
  error: { color: colors.danger, marginTop: space.sm },
  empty: { color: colors.muted, textAlign: 'center', marginTop: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space.md,
    marginBottom: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowName: { fontSize: 16, fontWeight: '700', color: colors.text },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  rowKcal: { fontSize: 14, color: colors.text },
  rowSub: { fontSize: 13, color: colors.muted, marginTop: 2 },
}));
