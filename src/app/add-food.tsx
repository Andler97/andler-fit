import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SectionList,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { IconButton, Ionicons, Screen, SectionTitle } from '@/components/kit';
import { useAuth } from '@/providers/auth';
import { mealForNow } from '@/lib/dates';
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
  trackFood,
  type FoodItem,
  type MyFood,
} from '@/lib/food';
import { colors, radius, space } from '@/lib/theme';

// Open Food Facts text search allows ~10 requests/min: search only on submit, coalesce quick repeats,
// and skip re-submitting the same query.
const DEBOUNCE_MS = 350;
const REPEAT_WINDOW_MS = 5000;

type Row = { item: FoodItem; favorite: boolean };

export default function AddFood() {
  const params = useLocalSearchParams<{ meal?: string }>();
  const meal = isMealType(params.meal) ? params.meal : mealForNow();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session?.user.id;

  const [query, setQuery] = useState('');
  const [packaged, setPackaged] = useState(false);
  const [results, setResults] = useState<FoodItem[] | null>(null);
  const [searchedFor, setSearchedFor] = useState('');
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
    const key = `${pk ? 'off' : 'usda'}:${q.toLowerCase()}`;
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
        setResults(items);
        setSearchedFor(q);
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
    setResults(null);
    setSearchedFor('');
    setError(null);
  };

  const open = (item: FoodItem) =>
    router.push({ pathname: '/food/[id]', params: { id: foodKey(item), meal } });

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
      await trackFood(uid, item, meal, option, quantity);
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
  const resultRows: Row[] = (results ?? []).map((item) => ({ item, favorite: favIds.has(item.foodId) }));

  const sections = [
    ...(myRows.length ? [{ title: 'Food', data: myRows }] : []),
    ...(results ? [{ title: 'Results', data: resultRows }] : []),
  ];

  return (
    <Screen>
      <View style={st.header}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <Text style={st.title}>{mealLabel(meal)}</Text>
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
          onPress={() => router.push({ pathname: '/scan', params: { meal } })}
        />
      </View>

      <View style={st.toggleRow}>
        <Text style={st.toggleLabel}>Packaged foods</Text>
        <Switch
          value={packaged}
          onValueChange={(v) => {
            setPackaged(v);
            search(query, v);
          }}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={colors.white}
          ios_backgroundColor={colors.border}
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
        ListFooterComponent={
          results && results.length === 0 && !searching ? (
            <Text style={st.empty}>
              No results for “{searchedFor}”.{packaged ? '' : ' Try turning on Packaged foods.'}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          !searching && !results ? (
            <Text style={st.empty}>Search for a food and press Search, or scan a barcode.</Text>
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

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.md },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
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
});
