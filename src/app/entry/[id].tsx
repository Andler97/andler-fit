import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FoodForm, FoodFormMessage } from '@/components/food-form';
import { deleteEntry, loadEntry, updateEntry } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import { entryAmount, entryPatch, getFood, itemFromEntry, type FoodItem } from '@/lib/food';
import type { FoodLogEntry } from '@/types/db';

/** A logged diary entry: change its amount, portion or meal, or delete it. */
export default function EditEntry() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = String(params.id ?? '');
  const router = useRouter();
  const [loaded, setLoaded] = useState<{ entry: FoodLogEntry; item: FoodItem } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const entry = await loadEntry(id);
      if (!entry) throw new Error('This entry is not in your diary any more.');
      // The food row gives the real per-100 g values and portions; without it the entry's snapshot is enough.
      const food = entry.food_id ? await getFood(entry.food_id).catch(() => null) : null;
      if (active) setLoaded({ entry, item: itemFromEntry(entry, food) });
    })().catch((e: unknown) => active && setLoadError(errorMessage(e, 'Could not load this entry.')));
    return () => {
      active = false;
    };
  }, [id]);

  if (!loaded) return <FoodFormMessage error={loadError} />;
  const { entry, item } = loaded;
  return (
    <FoodForm
      key={entry.id}
      item={item}
      initial={{ ...entryAmount(entry, item), meal: entry.meal_type }}
      day={entry.logged_on}
      mode="edit"
      onSubmit={async (meal, option, quantity) => {
        const patch = entryPatch(entry, item, meal, option, quantity);
        if (patch) await updateEntry(entry.id, patch);
        router.back();
      }}
      onDelete={async () => {
        await deleteEntry(entry.id);
        router.back();
      }}
    />
  );
}
