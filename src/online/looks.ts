import { apiGet, apiSend } from './api.ts';
import { OUTFIT_MAX, SKIS_MAX } from './limits.ts';

// A look saved online under a board name: the Locker's outfit and every
// custom ski, board and (milestone 23 part 2) garment slot, as the same JSON
// text this computer keeps them in (outfit.v1, customSkis.v1 with the boards
// and the garments appended as `boards` and `wear`). One per name (in any case); nobody owns a name,
// so anyone can load or replace it, except the developer's (2026-12-11:
// that name saves only with the developer's code). The leaderboard API (api.ts) checks the
// name, the shape and the sizes. ?boards=test uses the test looks.

export interface SavedLook {
  name: string;
  /** outfit.v1's JSON (core/outfit.ts outfitFrom reads it). */
  outfit: string;
  /** customSkis.v1's JSON (core/customSkis.ts setCustomSkisText reads it). */
  skis: string;
}

/** The look saved under `name`, or null if none is. */
export async function fetchLook(name: string): Promise<SavedLook | null> {
  const { look } = await apiGet<{ look: SavedLook | null }>('/v1/look', { name });
  return look;
}

/** Saves a look under `name`, replacing any there. False when it's too big for the API (nothing is sent). */
export async function saveLook(look: SavedLook, code = ''): Promise<boolean> {
  if (look.outfit.length > OUTFIT_MAX || look.skis.length > SKIS_MAX) return false;
  // The developer's name saves only with the developer's code (2026-12-11; a 403 otherwise).
  await apiSend('PUT', '/v1/look', code ? { ...look, code } : look);
  return true;
}
