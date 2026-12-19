import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FoodForm, FoodFormMessage } from '@/components/food-form';
import { useAuth } from '@/providers/auth';
import { isISODate, mealForNow, todayLocalISO } from '@/lib/dates';
import { isMealType } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import { defaultPortion, getFood, trackFood, type FoodItem } from '@/lib/food';

/** A food from search, scan or FOOD: pick the amount and meal, then Track logs it to the diary day. */
export default function FoodDetail() {
  const params = useLocalSearchParams<{ id: string; meal?: string; date?: string }>();
  const id = String(params.id ?? '');
  // The diary day being viewed (from add-food / scan); Track logs to it.
  const day = isISODate(params.date) ? params.date : todayLocalISO();
  const meal = isMealType(params.meal) ? params.meal : mealForNow();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session?.user.id;

  const [item, setItem] = useState<FoodItem | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getFood(id)
      .then((f) => {
        if (!active) return;
        if (f) setItem(f);
        else setLoadError('This food is not available any more. Search for it again.');
      })
      .catch((e: unknown) => active && setLoadError(errorMessage(e, 'Could not load this food.')));
    return () => {
      active = false;
    };
  }, [id]);

  if (!item) return <FoodFormMessage error={loadError} />;
  return (
    <FoodForm
      key={item.foodId ?? id}
      item={item}
      initial={{ ...defaultPortion(item), meal }}
      day={day}
      mode="track"
      onSubmit={async (m, option, quantity) => {
        if (!uid) throw new Error('You are signed out.');
        await trackFood(uid, item, m, option, quantity, day);
        router.dismissTo('/(tabs)');
      }}
    />
  );
}
