import { Action, ActionPanel, Alert, confirmAlert, Icon, List } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import {
  clearCollection,
  colourSwatch,
  formatLabel,
  getCollection,
  removeFromCollection,
  StoredColour,
  toHslString,
  toOklchString,
  toRgbString,
} from "./colours";

export default function ColourCollection() {
  const [colours, setColours] = useState<StoredColour[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    const data = await getCollection();
    setColours(data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleRemove(colour: StoredColour) {
    await removeFromCollection(colour.hex);
    await load();
  }

  async function handleClearAll() {
    if (
      await confirmAlert({
        title: "Clear Collection",
        message: "Remove all colours from the collection?",
        primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
      })
    ) {
      await clearCollection();
      await load();
    }
  }

  const subtitle = `${colours.length} colour${colours.length === 1 ? "" : "s"}`;

  return (
    <List filtering={false} isLoading={isLoading}>
      {!isLoading && colours.length === 0 && (
        <List.EmptyView
          icon={Icon.Tray}
          title="No Colours Yet"
          description="Extract colours from text to start building your collection."
        />
      )}

      {colours.length > 0 && (
        <List.Section title="Colour Collection" subtitle={subtitle}>
          {colours
            .slice()
            .reverse()
            .map((colour) => (
              <List.Item
                key={colour.hex}
                icon={{ source: colourSwatch(colour.hex) }}
                title={colour.value}
                subtitle={colour.hex !== colour.value.toLowerCase() ? colour.hex : undefined}
                accessories={[{ tag: formatLabel(colour.value) }]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Copy">
                      <Action.CopyToClipboard title={`Copy as ${formatLabel(colour.value)}`} content={colour.value} />
                      <Action.CopyToClipboard
                        title="Copy as Hex"
                        content={colour.hex}
                        shortcut={{ modifiers: ["cmd"], key: "h" }}
                      />
                      <Action.CopyToClipboard
                        title="Copy as RGB"
                        content={toRgbString(colour.value)}
                        shortcut={{ modifiers: ["cmd"], key: "r" }}
                      />
                      <Action.CopyToClipboard
                        title="Copy as HSL"
                        content={toHslString(colour.value)}
                        shortcut={{ modifiers: ["cmd"], key: "l" }}
                      />
                      <Action.CopyToClipboard
                        title="Copy as OKLCH"
                        content={toOklchString(colour.value)}
                        shortcut={{ modifiers: ["cmd"], key: "o" }}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Manage">
                      <Action
                        title="Remove Colour"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={{ modifiers: ["ctrl"], key: "x" }}
                        onAction={() => handleRemove(colour)}
                      />
                      <Action
                        title="Clear All Colours"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                        onAction={handleClearAll}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      )}
    </List>
  );
}
