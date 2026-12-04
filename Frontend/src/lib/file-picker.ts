import * as DocumentPicker from 'expo-document-picker';

import type { PickedFile } from './file-picker-types';

/** Opens the system document picker. Resolves null when the person cancels. */
export async function pickFile(accept: readonly string[]): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: [...accept], copyToCacheDirectory: true, multiple: false });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  const body = await (await fetch(asset.uri)).arrayBuffer();
  return { name: asset.name, size: asset.size ?? body.byteLength, mimeType: asset.mimeType ?? '', body };
}
