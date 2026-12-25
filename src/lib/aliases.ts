const ADJECTIVES = [
  "Amber",
  "Azure",
  "Brisk",
  "Cedar",
  "Clear",
  "Cloud",
  "Cobalt",
  "Coral",
  "Crisp",
  "Drift",
  "Dusk",
  "Ember",
  "Faint",
  "Flint",
  "Frost",
  "Glass",
  "Harbor",
  "Hazel",
  "Indigo",
  "Ivory",
  "Jade",
  "Lumen",
  "Maple",
  "Mist",
  "Moss",
  "North",
  "Ochre",
  "Opal",
  "Pebble",
  "Pine",
  "Quiet",
  "Rain",
  "River",
  "Sage",
  "Silver",
  "Slate",
  "Solar",
  "Still",
  "Stone",
  "Swift",
  "Terra",
  "Tidal",
  "Umber",
  "Velvet",
  "Willow",
  "Wind",
] as const;

const NOUNS = [
  "Badger",
  "Birch",
  "Comet",
  "Crane",
  "Crow",
  "Deer",
  "Dove",
  "Finch",
  "Fox",
  "Gull",
  "Hawk",
  "Heron",
  "Jay",
  "Kestrel",
  "Kite",
  "Lark",
  "Lynx",
  "Moth",
  "Newt",
  "Otter",
  "Owl",
  "Panda",
  "Pike",
  "Plover",
  "Quail",
  "Raven",
  "Robin",
  "Seal",
  "Sparrow",
  "Stag",
  "Swift",
  "Tern",
  "Trout",
  "Vole",
  "Wolf",
  "Wren",
] as const;

const AVATAR_PALETTE = [
  "#0F766E",
  "#1D4ED8",
  "#4338CA",
  "#6D28D9",
  "#9D174D",
  "#B45309",
  "#BE123C",
  "#0369A1",
  "#15803D",
  "#475569",
] as const;

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function generateIdentityFromSeed(seedSource: string): {
  display_alias: string;
  avatar_seed: string;
  avatar_color: string;
} {
  const h = hashString(seedSource);
  const adj = ADJECTIVES[h % ADJECTIVES.length] ?? "Amber";
  const noun = NOUNS[Math.floor(h / ADJECTIVES.length) % NOUNS.length] ?? "Fox";
  const color = AVATAR_PALETTE[Math.floor(h / 7) % AVATAR_PALETTE.length] ?? "#0F766E";
  return {
    display_alias: `${adj} ${noun}`,
    avatar_seed: `${adj.toLowerCase()}-${noun.toLowerCase()}-${h % 997}`,
    avatar_color: color,
  };
}

export function getInitials(alias: string): string {
  const parts = alias.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "S";
  const second = parts[1]?.[0] ?? "";
  return (first + second).toUpperCase();
}
