import { Action, ActionPanel, getSelectedText, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";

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
];

function extractColours(text: string): string[] {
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

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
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

/** Convert any matched colour string to a 6‑ or 8‑digit hex for the swatch. */
function toHex(colour: string): string {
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

function toRgbString(colour: string): string {
  const [r, g, b, a] = parseToRgba(colour);
  return a < 1 ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`;
}

function toHslString(colour: string): string {
  const [r, g, b, a] = parseToRgba(colour);
  const [h, s, l] = rgbToHsl(r, g, b);
  return a < 1 ? `hsla(${h}, ${s}%, ${l}%, ${a})` : `hsl(${h}, ${s}%, ${l}%)`;
}

/** Human‑readable label for the colour format. */
function formatLabel(colour: string): string {
  const c = colour.trim().toLowerCase();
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

function colourSwatch(hex: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <rect x="2" y="2" width="60" height="60" rx="12" fill="${hex}" stroke="rgba(128,128,128,0.3)" stroke-width="2"/>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

function ColourList({ colours, isLoading }: { colours: string[]; isLoading?: boolean }) {
  const subtitle = `${colours.length} colour${colours.length === 1 ? "" : "s"} found`;

  return (
    <List filtering={false} isLoading={isLoading}>
      {colours.length === 0 && (
        <List.EmptyView
          icon={Icon.EyeDropper}
          title="No Colours Found"
          description="The provided text did not contain any recognised colour values."
        />
      )}

      {colours.length > 0 && (
        <List.Section title="Extracted Colours" subtitle={subtitle}>
          {colours.map((colour, i) => {
            const hex = toHex(colour);
            return (
              <List.Item
                key={`${colour}-${i}`}
                icon={{ source: colourSwatch(hex) }}
                title={colour}
                subtitle={hex !== colour.toLowerCase() ? hex : undefined}
                accessories={[{ tag: formatLabel(colour) }]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Copy">
                      <Action.CopyToClipboard title="Copy Original Value" content={colour} />
                      <Action.CopyToClipboard
                        title="Copy as Hex"
                        content={hex}
                        shortcut={{ modifiers: ["cmd"], key: "h" }}
                      />
                      <Action.CopyToClipboard
                        title="Copy as RGB"
                        content={toRgbString(colour)}
                        shortcut={{ modifiers: ["cmd"], key: "r" }}
                      />
                      <Action.CopyToClipboard
                        title="Copy as HSL"
                        content={toHslString(colour)}
                        shortcut={{ modifiers: ["cmd"], key: "l" }}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Paste">
                      <Action.Paste title="Paste Original Value" content={colour} />
                      <Action.Paste
                        title="Paste as Hex"
                        content={hex}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
                      />
                      <Action.Paste
                        title="Paste as RGB"
                        content={toRgbString(colour)}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                      />
                      <Action.Paste
                        title="Paste as HSL"
                        content={toHslString(colour)}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

export default function ExtractColours(props: { arguments: { text?: string } }) {
  const { data: colours = [], isLoading } = usePromise(async () => {
    const argText = props.arguments.text?.trim();
    let text = argText || "";
    if (!text) {
      try {
        text = await getSelectedText();
      } catch {
        // no selection available
      }
    }
    return extractColours(text);
  });

  return <ColourList colours={colours} isLoading={isLoading} />;
}
