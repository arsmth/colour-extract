import { LocalStorage } from "@raycast/api";

// ---------------------------------------------------------------------------
// Colour extraction
// ---------------------------------------------------------------------------

const COLOUR_PATTERNS = [
  /#[0-9a-fA-F]{8}\b/g,
  /#[0-9a-fA-F]{6}\b/g,
  /#[0-9a-fA-F]{4}\b/g,
  /#[0-9a-fA-F]{3}\b/g,
  /(?<![#0-9a-fA-F])[0-9a-fA-F]{6}(?![0-9a-fA-F])/g,
  /rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+))?\s*\)/gi,
  /hsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%\s*(?:,\s*(?:0|1|0?\.\d+))?\s*\)/gi,
  /oklch\(\s*[\d.]+%?\s+[\d.]+\s+[\d.]+\s*(?:\/\s*[\d.]+%?)?\s*\)/gi,
];

export function extractColours(text: string): string[] {
  const seen = new Set<string>();
  const colours: string[] = [];

  for (const pattern of COLOUR_PATTERNS) {
    const matches = text.match(pattern) || [];
    for (const match of matches) {
      const normalised = match.toLowerCase();
      if (!seen.has(normalised)) {
        seen.add(normalised);
        colours.push(match);
      }
    }
  }

  return colours;
}

// ---------------------------------------------------------------------------
// Colour → hex conversion (for the visual swatch)
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function componentToHex(c: number): string {
  return clamp(Math.round(c), 0, 255).toString(16).padStart(2, "0");
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 100) / 100;
  l = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

// ---------------------------------------------------------------------------
// OKLCH → linear RGB conversion
// ---------------------------------------------------------------------------

function oklchToLinearRgb(L: number, C: number, H: number): [number, number, number] {
  // L is perceptual lightness 0–1, C is chroma ≥ 0, H is hue in degrees
  const hRad = (H * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  // Oklab → LMS (approximate)
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  // LMS → linear sRGB
  const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bVal = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [r, g, bVal];
}

function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function oklchToRgb(L: number, C: number, H: number): [number, number, number] {
  const [lr, lg, lb] = oklchToLinearRgb(L, C, H);
  return [
    clamp(Math.round(linearToSrgb(lr) * 255), 0, 255),
    clamp(Math.round(linearToSrgb(lg) * 255), 0, 255),
    clamp(Math.round(linearToSrgb(lb) * 255), 0, 255),
  ];
}

function parseOklch(raw: string): { L: number; C: number; H: number; alpha: number } | null {
  const m = raw
    .trim()
    .toLowerCase()
    .match(/oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)/);
  if (!m) return null;
  let L = Number(m[1]);
  if (m[2] === "%") L /= 100;
  const C = Number(m[3]);
  const H = Number(m[4]);
  let alpha = 1;
  if (m[5] != null) {
    alpha = Number(m[5]);
    if (m[6] === "%") alpha /= 100;
  }
  return { L, C, H, alpha };
}

/** Convert any matched colour string to a 6‑ or 8‑digit hex for the swatch. */
export function toHex(colour: string): string {
  const c = colour.trim().toLowerCase();

  // #RRGGBBAA or #RRGGBB
  if (/^#[0-9a-f]{6,8}$/.test(c)) return c;

  // #RGBA → #RRGGBBAA
  if (/^#[0-9a-f]{4}$/.test(c)) {
    const [, r, g, b, a] = c.split("");
    return `#${r}${r}${g}${g}${b}${b}${a}${a}`;
  }

  // #RGB → #RRGGBB
  if (/^#[0-9a-f]{3}$/.test(c)) {
    const [, r, g, b] = c.split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }

  // Bare 6‑digit hex
  if (/^[0-9a-f]{6}$/.test(c)) return `#${c}`;

  // rgb / rgba
  const rgbMatch = c.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const [, r, g, b] = rgbMatch;
    return `#${componentToHex(Number(r))}${componentToHex(Number(g))}${componentToHex(Number(b))}`;
  }

  // hsl / hsla
  const hslMatch = c.match(/hsla?\(\s*(\d+)\s*,\s*(\d+)%\s*,\s*(\d+)%/);
  if (hslMatch) {
    const [h, s, l] = [Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3])];
    const [r, g, b] = hslToRgb(h, s, l);
    return `#${componentToHex(r)}${componentToHex(g)}${componentToHex(b)}`;
  }

  // oklch
  const oklchParsed = parseOklch(colour);
  if (oklchParsed) {
    const [r, g, b] = oklchToRgb(oklchParsed.L, oklchParsed.C, oklchParsed.H);
    return `#${componentToHex(r)}${componentToHex(g)}${componentToHex(b)}`;
  }

  return "#000000";
}

// ---------------------------------------------------------------------------
// Colour format conversions
// ---------------------------------------------------------------------------

/** Parse any colour string into [r, g, b, a?] components (0–255, a 0–1). */
function parseToRgba(colour: string): [number, number, number, number] {
  const c = colour.trim().toLowerCase();

  // Hex variants
  const hexExpanded = toHex(colour);
  if (/^#[0-9a-f]{8}$/.test(hexExpanded)) {
    const r = parseInt(hexExpanded.slice(1, 3), 16);
    const g = parseInt(hexExpanded.slice(3, 5), 16);
    const b = parseInt(hexExpanded.slice(5, 7), 16);
    const a = parseInt(hexExpanded.slice(7, 9), 16) / 255;
    return [r, g, b, a];
  }
  if (/^#[0-9a-f]{6}$/.test(hexExpanded)) {
    const r = parseInt(hexExpanded.slice(1, 3), 16);
    const g = parseInt(hexExpanded.slice(3, 5), 16);
    const b = parseInt(hexExpanded.slice(5, 7), 16);
    return [r, g, b, 1];
  }

  // rgb / rgba
  const rgbMatch = c.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/);
  if (rgbMatch) {
    return [
      Number(rgbMatch[1]),
      Number(rgbMatch[2]),
      Number(rgbMatch[3]),
      rgbMatch[4] != null ? Number(rgbMatch[4]) : 1,
    ];
  }

  // hsl / hsla
  const hslMatch = c.match(/hsla?\(\s*(\d+)\s*,\s*(\d+)%\s*,\s*(\d+)%\s*(?:,\s*([\d.]+))?\s*\)/);
  if (hslMatch) {
    const [r, g, b] = hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
    return [Math.round(r), Math.round(g), Math.round(b), hslMatch[4] != null ? Number(hslMatch[4]) : 1];
  }

  // oklch
  const oklchParsed = parseOklch(colour);
  if (oklchParsed) {
    const [r, g, b] = oklchToRgb(oklchParsed.L, oklchParsed.C, oklchParsed.H);
    return [r, g, b, oklchParsed.alpha];
  }

  return [0, 0, 0, 1];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, Math.round(l * 100)];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

export function toRgbString(colour: string): string {
  const [r, g, b, a] = parseToRgba(colour);
  return a < 1 ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`;
}

export function toHslString(colour: string): string {
  const [r, g, b, a] = parseToRgba(colour);
  const [h, s, l] = rgbToHsl(r, g, b);
  return a < 1 ? `hsla(${h}, ${s}%, ${l}%, ${a})` : `hsl(${h}, ${s}%, ${l}%)`;
}

// ---------------------------------------------------------------------------
// RGB → OKLCH conversion
// ---------------------------------------------------------------------------

function rgbToOklch(r: number, g: number, b: number): [number, number, number] {
  // sRGB 0-255 → linear
  const lr = srgbToLinear(r / 255);
  const lg = srgbToLinear(g / 255);
  const lb = srgbToLinear(b / 255);

  // linear sRGB → LMS
  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  // LMS → Oklab
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bOk = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  // Oklab → OKLCH
  const C = Math.sqrt(a * a + bOk * bOk);
  let H = (Math.atan2(bOk, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return [L, C, H];
}

export function toOklchString(colour: string): string {
  const [r, g, b, a] = parseToRgba(colour);
  const [L, C, H] = rgbToOklch(r, g, b);
  const lStr = (L * 100).toFixed(2);
  const cStr = C.toFixed(4);
  const hStr = H.toFixed(2);
  return a < 1 ? `oklch(${lStr}% ${cStr} ${hStr} / ${a})` : `oklch(${lStr}% ${cStr} ${hStr})`;
}

/** Human‑readable label for the colour format. */
export function formatLabel(colour: string): string {
  const c = colour.trim().toLowerCase();
  if (c.startsWith("oklch(")) return "OKLCH";
  if (c.startsWith("hsla(")) return "HSLA";
  if (c.startsWith("hsl(")) return "HSL";
  if (c.startsWith("rgba(")) return "RGBA";
  if (c.startsWith("rgb(")) return "RGB";
  if (c.startsWith("#") && c.length === 9) return "Hex (8-digit)";
  if (c.startsWith("#") && c.length === 7) return "Hex";
  if (c.startsWith("#") && c.length === 5) return "Hex (4-digit)";
  if (c.startsWith("#") && c.length === 4) return "Hex (3-digit)";
  if (/^[0-9a-f]{6}$/.test(c)) return "Hex (bare)";
  return "Colour";
}

// ---------------------------------------------------------------------------
// SVG swatch — gives a crisp colour circle as the list icon
// ---------------------------------------------------------------------------

export function colourSwatch(hex: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <rect x="2" y="2" width="60" height="60" rx="12" fill="${hex}" stroke="rgba(128,128,128,0.3)" stroke-width="2"/>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

// ---------------------------------------------------------------------------
// Colour collection – persisted via LocalStorage
// ---------------------------------------------------------------------------

const STORAGE_KEY = "colour-collection";

export interface StoredColour {
  value: string;
  hex: string;
  addedAt: string; // ISO date string
}

export async function getCollection(): Promise<StoredColour[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as StoredColour[];
  } catch {
    return [];
  }
}

export async function addToCollection(colours: string[]): Promise<void> {
  const existing = await getCollection();
  const existingHexes = new Set(existing.map((c) => c.hex));
  const now = new Date().toISOString();
  const newEntries: StoredColour[] = [];

  for (const colour of colours) {
    const hex = toHex(colour);
    if (!existingHexes.has(hex)) {
      existingHexes.add(hex);
      newEntries.push({ value: colour, hex, addedAt: now });
    }
  }

  if (newEntries.length > 0) {
    await LocalStorage.setItem(STORAGE_KEY, JSON.stringify([...existing, ...newEntries]));
  }
}

export async function removeFromCollection(hex: string): Promise<StoredColour[]> {
  const existing = await getCollection();
  const updated = existing.filter((c) => c.hex !== hex);
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export async function clearCollection(): Promise<void> {
  await LocalStorage.removeItem(STORAGE_KEY);
}
