import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';

import { supabase } from './supabase';

/**
 * Profile photos (migration 202611290001): a private bucket with one folder per account.
 * Photos are cropped square, resized to 512 px and re-encoded as JPEG before upload, which
 * keeps them small and drops the original file's metadata, such as where it was taken.
 */
const BUCKET = 'profile-photos';
const SIZE = 512;
const LINK_SECONDS = 3600;

export class ProfilePhotoError extends Error {}

/** Opens the photo library with a square crop. Resolves null when the person cancels. */
export async function chooseProfilePhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  return result.canceled ? null : result.assets[0]?.uri ?? null;
}

function bytesFromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function prepare(uri: string): Promise<Uint8Array> {
  const rendered = await ImageManipulator.manipulate(uri).resize({ width: SIZE, height: SIZE }).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.82, base64: true });
  if (!saved.base64) throw new ProfilePhotoError('The photo could not be prepared. Try another photo.');
  return bytesFromBase64(saved.base64);
}

/** Uploads a new photo, points the profile at it, then removes the previous file. */
export async function saveProfilePhoto(userId: string, uri: string, previousPath: string | null): Promise<string> {
  const bytes = await prepare(uri);
  const path = `${userId}/${Date.now()}.jpg`;
  const upload = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (upload.error) throw new ProfilePhotoError('The photo could not be uploaded. Check your connection and try again.');

  const update = await supabase.from('users_account_registry').update({ avatar_path: path }).eq('id', userId);
  if (update.error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new ProfilePhotoError('Your profile could not be updated. Try again.');
  }
  // The profile already shows the new photo; an old file that fails to delete is unreachable from it.
  if (previousPath) await supabase.storage.from(BUCKET).remove([previousPath]);
  return path;
}

export async function removeProfilePhoto(userId: string, path: string): Promise<void> {
  const update = await supabase.from('users_account_registry').update({ avatar_path: null }).eq('id', userId);
  if (update.error) throw new ProfilePhotoError('Your photo could not be removed. Try again.');
  const removal = await supabase.storage.from(BUCKET).remove([path]);
  if (removal.error) throw new ProfilePhotoError('Your photo was taken off your profile, but the file could not be deleted. Try removing it again later.');
}

const links = new Map<string, { url: string; expires: number }>();

function cachedLink(path: string | null | undefined): string | null {
  const hit = path ? links.get(path) : undefined;
  return hit && hit.expires > Date.now() ? hit.url : null;
}

/** A short-lived link to view a photo in the private bucket, or null while loading or without one. */
export function useProfilePhotoUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState(() => cachedLink(path));
  useEffect(() => {
    const hit = cachedLink(path);
    if (!path || hit) { setUrl(hit); return; }
    let cancelled = false;
    void supabase.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !data) { setUrl(null); return; }
      // Renew a little before the link expires.
      links.set(path, { url: data.signedUrl, expires: Date.now() + (LINK_SECONDS - 300) * 1000 });
      setUrl(data.signedUrl);
    });
    return () => { cancelled = true; };
  }, [path]);
  return url;
}
