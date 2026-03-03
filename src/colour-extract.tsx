import { Action, ActionPanel, getSelectedText, Icon, List } from "@raycast/api";
import { useEffect, useState } from "react";
import {
  addToCollection,
  colourSwatch,
  extractColours,
  formatLabel,
  toHex,
  toHslString,
  toOklchString,
  toRgbString,
} from "./colours";

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

export default function ExtractColours(props: { arguments: { text?: string } }) {
  const [colours, setColours] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const argText = props.arguments.text?.trim();
      let text = argText || "";
      if (!text) {
        try {
          text = await getSelectedText();
        } catch {
          // no selection available
        }
      }
      const found = extractColours(text);
      if (found.length > 0) {
        await addToCollection(found);
      }
      if (!cancelled) {
        setColours(found);
        setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const subtitle = `${colours.length} colour${colours.length === 1 ? "" : "s"} found`;

  return (
    <List filtering={false} isLoading={isLoading}>
      {!isLoading && colours.length === 0 && (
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
                      <Action.CopyToClipboard title={`Copy as ${formatLabel(colour)}`} content={colour} />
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
                      <Action.CopyToClipboard
                        title="Copy as OKLCH"
                        content={toOklchString(colour)}
                        shortcut={{ modifiers: ["cmd"], key: "o" }}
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
                      <Action.Paste
                        title="Paste as OKLCH"
                        content={toOklchString(colour)}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "o" }}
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
