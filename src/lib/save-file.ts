import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Hands a text file to the user. On iOS and Android it's written to the app's cache and opened in the share sheet
 * (Save to Files, Mail, Drive…); the web build downloads it instead (save-file.web.ts).
 */
export async function saveTextFile(name: string, content: string, mimeType: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(content);
  await Sharing.shareAsync(file.uri, {
    mimeType,
    UTI: mimeType === 'application/json' ? 'public.json' : undefined,
    dialogTitle: name,
  });
}
