import { DEFAULT_THRESHOLDS } from '../domain/rules.js';
import type { TankSettings } from '../domain/types.js';
import type { Store } from '../store/store.js';

/** Settings in force for a tank; defaults until an admin saves a range (WEB-FR-17). */
export async function effectiveSettings(store: Store, tankId: string): Promise<TankSettings & { is_default: boolean }> {
  const s = await store.getSettings(tankId);
  if (!s) {
    return { thresholds: structuredClone(DEFAULT_THRESHOLDS), alert_emails: [], updated_at: null, updated_by: null, is_default: true };
  }
  return { ...s, is_default: false };
}
