import type { StoredMedicine } from '../services/db';

export interface DuplicateWarning {
  source: 'shelf' | 'scan';
  matchType: 'exact_medicine' | 'shared_ingredient';
  matchedId: string;
  matchedName: string;
  matchedStrength?: string;
  sharedIngredient?: string;
}

const FORM_PREFIX_RE =
  /^(?:tab\.?|tablet|cap\.?|capsule|syp\.?|syrup|susp\.?|suspension|inj\.?|injection|oint\.?|ointment|crm\.?|cream|gel|lot\.?|lotion|drops?|gtt\.?|inh\.?|rotacap|spray|soln?\.?|powder|sachet|patch)\b[\s:.-]*/i;

const TRAILING_STRENGTH_RE =
  /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|gm|ml|iu|%|units?)\b(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:mg|mcg|ml|g))?/gi;

/**
 * Normalize a medicine brand or ingredient name for duplicate comparison.
 */
export function normalizeMedicineKey(raw?: string | null): string {
  if (!raw) return '';
  let s = raw.toLowerCase().trim();
  s = s.replace(FORM_PREFIX_RE, '');
  s = s.replace(TRAILING_STRENGTH_RE, '');
  s = s.replace(/[()[\],.;:-]+/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/**
 * Extract normalized active-ingredient tokens from genericName (handles combinations like "A + B").
 */
export function extractIngredientTokens(genericName?: string | null): string[] {
  if (!genericName) return [];
  return genericName
    .split(/[+/,;&]|\band\b/i)
    .map((part) => normalizeMedicineKey(part))
    .filter((token) => token.length >= 3);
}

function compareCandidate(
  candNameKey: string,
  candIngredients: string[],
  targetName?: string | null,
  targetGeneric?: string | null
): { matchType: 'exact_medicine' | 'shared_ingredient'; sharedIngredient?: string } | null {
  const targetNameKey = normalizeMedicineKey(targetName);
  if (candNameKey && targetNameKey && candNameKey === targetNameKey) {
    return { matchType: 'exact_medicine' };
  }

  const targetIngredients = extractIngredientTokens(targetGeneric);
  if (targetNameKey && targetIngredients.length === 0 && candIngredients.includes(targetNameKey)) {
    return { matchType: 'shared_ingredient', sharedIngredient: targetNameKey };
  }
  if (candNameKey && candIngredients.length === 0 && targetIngredients.includes(candNameKey)) {
    return { matchType: 'shared_ingredient', sharedIngredient: candNameKey };
  }
  for (const ing of candIngredients) {
    if (targetIngredients.includes(ing)) {
      return { matchType: 'shared_ingredient', sharedIngredient: ing };
    }
  }
  return null;
}

/**
 * Check candidate medicines in ReviewMedicinesScreen against active shelf bottles and each other.
 */
export function findDuplicateWarnings(
  candidates: Array<{ id: string; name?: string | null; genericName?: string | null }>,
  existingMeds: StoredMedicine[]
): Record<string, DuplicateWarning[]> {
  const result: Record<string, DuplicateWarning[]> = {};
  const activeShelf = existingMeds.filter((m) => m.confirmed !== false);

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const candNameKey = normalizeMedicineKey(cand.name);
    const candIngredients = extractIngredientTokens(cand.genericName);
    if (!candNameKey && candIngredients.length === 0) continue;

    const warnings: DuplicateWarning[] = [];

    for (const shelfMed of activeShelf) {
      const match = compareCandidate(
        candNameKey,
        candIngredients,
        shelfMed.name,
        shelfMed.genericName
      );
      if (match) {
        warnings.push({
          source: 'shelf',
          matchType: match.matchType,
          matchedId: shelfMed.id,
          matchedName: shelfMed.name,
          matchedStrength: shelfMed.strength,
          sharedIngredient: match.sharedIngredient,
        });
      }
    }

    for (let j = 0; j < candidates.length; j++) {
      if (i === j) continue;
      const peer = candidates[j];
      const match = compareCandidate(
        candNameKey,
        candIngredients,
        peer.name,
        peer.genericName
      );
      if (match) {
        warnings.push({
          source: 'scan',
          matchType: match.matchType,
          matchedId: peer.id,
          matchedName: peer.name || 'Scanned item',
          sharedIngredient: match.sharedIngredient,
        });
      }
    }

    if (warnings.length > 0) {
      result[cand.id] = warnings;
    }
  }

  return result;
}
