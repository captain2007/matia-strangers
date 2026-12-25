export const MAX_INTERESTS = 5;
export const MAX_INTEREST_LENGTH = 20;

export function normalizeInterest(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s\-+.#]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, MAX_INTEREST_LENGTH)
    .trim();
}

export function normalizeInterests(input: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of input) {
    const cleaned = normalizeInterest(item);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
    if (result.length >= MAX_INTERESTS) break;
  }

  return result;
}
