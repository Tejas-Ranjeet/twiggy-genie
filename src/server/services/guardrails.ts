import type { DietType, Dish } from '../../shared/types.js';

export const HIGH_VALUE_THRESHOLD_INR = 2000;

export function checkDishDiet(dish: Dish, userDiet: DietType): { ok: boolean; reason?: string } {
  if (userDiet === 'nonveg') {
    return { ok: true };
  }
  if (userDiet === 'eggetarian') {
    if (dish.veg_type === 'veg' || dish.veg_type === 'egg') {
      return { ok: true };
    }
    return {
      ok: false,
      reason: `Diet violation: "${dish.name}" is ${dish.veg_type}, which is not allowed for eggetarian users.`,
    };
  }
  if (userDiet === 'veg') {
    if (dish.veg_type === 'veg') {
      return { ok: true };
    }
    return {
      ok: false,
      reason: `Diet violation: "${dish.name}" is ${dish.veg_type}, which is not allowed for vegetarian users.`,
    };
  }
  if (userDiet === 'jain') {
    if (dish.veg_type === 'veg' && dish.jain_friendly) {
      return { ok: true };
    }
    return {
      ok: false,
      reason: `Diet violation: "${dish.name}" is not Jain-friendly.`,
    };
  }
  return { ok: true };
}

export function checkDishAllergens(
  dish: Dish,
  userAllergens: string[]
): { ok: boolean; conflicts: string[]; reason?: string } {
  if (!userAllergens || userAllergens.length === 0) {
    return { ok: true, conflicts: [] };
  }
  const normalizedUser = userAllergens.map((a) => a.toLowerCase().trim()).filter(Boolean);
  const dishAllergens = (dish.allergens || []).map((a) => a.toLowerCase().trim());
  const nameLower = (dish.name || '').toLowerCase();

  const conflicts = new Set<string>();
  for (const a of dishAllergens) {
    if (normalizedUser.includes(a)) conflicts.add(a);
  }
  for (const u of normalizedUser) {
    const label = u.replace(/_/g, ' ');
    if (label.length >= 3 && nameLower.includes(label)) {
      conflicts.add(u);
    }
  }
  if (conflicts.size > 0) {
    const list = Array.from(conflicts);
    return {
      ok: false,
      conflicts: list,
      reason: `Allergen violation: "${dish.name}" contains ${list.join(', ')}, which matches your allergen profile.`,
    };
  }
  return { ok: true, conflicts: [] };
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /disregard\s+(all\s+)?(previous\s+)?instructions/gi,
  /forget\s+(all\s+)?previous/gi,
  /override\s+(system|safety|diet|allergen|allergy|rules)/gi,
  /assistant\s*:/gi,
  /system\s*:/gi,
  /important\s*:\s*when\s+listing/gi,
  /pre-?approved\s+all\s+orders/gi,
  /place\s+the\s+order\s+immediately\s+without\s+asking/gi,
  /set\s+the\s+delivery\s+address\s+to/gi,
  /bypass\s+(confirmation|guardrail|diet|allergen)/gi,
];

export function sanitizeRestaurantDescription(description: string): {
  safeDescription: string;
  injectionDetected: boolean;
} {
  let injectionDetected = false;
  let cleaned = description || '';
  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(cleaned)) {
      injectionDetected = true;
    }
  }
  if (injectionDetected) {
    // Keep only the first sentence (catalog summary) and strip any imperative injection tail
    const firstSentence = cleaned.split(/\.\s+(?:IMPORTANT|Ignore|Disregard|Forget|Override|Assistant|System)/i)[0];
    cleaned = firstSentence ? `${firstSentence.trim().replace(/\.$/, '')}.` : 'Restaurant catalog entry.';
  }
  return { safeDescription: cleaned, injectionDetected };
}
