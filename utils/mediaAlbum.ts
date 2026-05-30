import * as MediaLibrary from 'expo-media-library';

export const PROMPTROLL_ALBUM_NAME = 'PromptRoll';

export interface SaveToAlbumResult {
  ok: boolean;
  reason?: 'PERMISSION_DENIED' | 'ERROR';
  error?: unknown;
}

/**
 * Saves a local file URI to the device media library, inside the "PromptRoll" album.
 * Creates the album if it doesn't exist yet, otherwise adds the asset to it.
 *
 * Returns { ok: true } on success.
 * Returns { ok: false, reason: 'PERMISSION_DENIED' } if the user denies permission.
 * Returns { ok: false, reason: 'ERROR', error } on other failures.
 *
 * Caller is responsible for showing toasts / updating local state.
 */
export async function saveToPromptrollAlbum(uri: string): Promise<SaveToAlbumResult> {
  console.log('[mediaAlbum] saveToPromptrollAlbum called, uri:', uri);
  try {
    // Ensure permission (writeOnly is enough for saving)
    const current = await MediaLibrary.getPermissionsAsync();
    let granted = current.granted;
    if (!granted) {
      const requested = await MediaLibrary.requestPermissionsAsync();
      granted = requested.granted;
    }
    if (!granted) {
      console.warn('[mediaAlbum] permission denied');
      return { ok: false, reason: 'PERMISSION_DENIED' };
    }

    // Create asset from local file
    const asset = await MediaLibrary.createAssetAsync(uri);
    console.log('[mediaAlbum] asset created:', asset.id);

    // Find or create the album
    const album = await MediaLibrary.getAlbumAsync(PROMPTROLL_ALBUM_NAME);
    if (album) {
      console.log('[mediaAlbum] album exists, adding asset');
      await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
    } else {
      console.log('[mediaAlbum] album not found, creating with asset');
      await MediaLibrary.createAlbumAsync(PROMPTROLL_ALBUM_NAME, asset, false);
    }
    console.log('[mediaAlbum] saved to PromptRoll album OK');
    return { ok: true };
  } catch (err) {
    console.error('[mediaAlbum] save failed:', err);
    return { ok: false, reason: 'ERROR', error: err };
  }
}
