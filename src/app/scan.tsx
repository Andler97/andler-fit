import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Screen } from '@/components/kit';
import { isISODate, mealForNow, todayLocalISO } from '@/lib/dates';
import { isMealType } from '@/lib/diary';
import { errorMessage } from '@/lib/errors';
import { foodKey, lookupBarcode } from '@/lib/food';
import { space } from '@/lib/theme';
import { makeStyles, useTheme } from '@/providers/theme';

export default function Scan() {
  const { colors } = useTheme();
  const styles = useStyles();
  const params = useLocalSearchParams<{ meal?: string; date?: string }>();
  const meal = isMealType(params.meal) ? params.meal : mealForNow();
  const day = isISODate(params.date) ? params.date : todayLocalISO();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(true);
  const [looking, setLooking] = useState(false);
  // The native scanner fires many callbacks per second while a code is in view; a ref
  // closes the gate synchronously, before the state update re-renders the camera.
  const locked = useRef(false);
  const resume = useCallback(() => {
    locked.current = false;
    setScanning(true);
  }, []);

  // Coming back from the product screen: scan again.
  useFocusEffect(resume);

  const onScanned = async ({ data }: { data: string }) => {
    if (locked.current) return;
    locked.current = true;
    setScanning(false);
    setLooking(true);
    try {
      const item = await lookupBarcode(data);
      if (!item) {
        Alert.alert('Not found', `No product for barcode ${data}. Try searching for it instead.`, [
          { text: 'Scan again', onPress: resume },
        ]);
        return;
      }
      router.push({ pathname: '/food/[id]', params: { id: foodKey(item), meal, date: day } });
    } catch (e) {
      Alert.alert('Lookup failed', errorMessage(e, 'Could not reach the food database. Try again.'), [
        { text: 'OK', onPress: resume },
      ]);
    } finally {
      setLooking(false);
    }
  };

  if (!permission) {
    return (
      <Screen>
        <Text style={{ color: colors.text, marginTop: space.lg }}>Checking camera…</Text>
      </Screen>
    );
  }

  if (!permission.granted) {
    return (
      <Screen style={{ justifyContent: 'center' }}>
        <Text style={{ fontSize: 18, color: colors.text, marginBottom: space.md }}>
          Camera access is needed to scan barcodes.
        </Text>
        {permission.canAskAgain ? (
          <Button title="Grant camera access" onPress={requestPermission} />
        ) : (
          // Denied with "don't ask again": the OS won't prompt any more, only Settings can fix it.
          <Button title="Open settings" onPress={() => Linking.openSettings()} />
        )}
        <View style={{ height: space.sm }} />
        <Button title="Cancel" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
      <CameraView
        style={{ flex: 1 }}
        barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
        onBarcodeScanned={scanning ? onScanned : undefined}
      />
      <View style={styles.sheet}>
        {looking ? (
          <View style={styles.status}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.statusText}>Looking up…</Text>
          </View>
        ) : (
          <Text style={styles.statusText}>Point the camera at a product barcode.</Text>
        )}
        <Pressable onPress={() => router.back()} style={{ marginTop: space.md }} accessibilityRole="button">
          <Text style={{ color: colors.muted, textAlign: 'center' }}>Close</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  sheet: { padding: space.lg, backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  statusText: { color: colors.text, textAlign: 'center', fontSize: 15 },
}));
