import { FlatList, ScrollView, TextInput, View } from "react-native";

import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import { columnName } from "../documents";
import { QUIET } from "./icon";

const COLUMN = 136;
const MARGIN = 40;
const CELL = "border-border border-r border-b px-3 text-[15px]";

/** A sheet to read, or to type in when `onChange` is given. */
export function SheetGrid({
  rows,
  onChange,
}: {
  rows: string[][];
  onChange?: (rows: string[][]) => void;
}) {
  const columns = rows[0]?.length ?? 0;
  function setCell(r: number, c: number, text: string) {
    onChange?.(
      rows.map((row, i) =>
        i === r ? row.map((cell, n) => (n === c ? text : cell)) : row,
      ),
    );
  }
  return (
    <ScrollView horizontal className="flex-1">
      <FlatList
        data={rows}
        extraData={onChange}
        keyExtractor={(_, r) => String(r)}
        keyboardShouldPersistTaps="handled"
        stickyHeaderIndices={[0]}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={
          <View className="bg-secondary flex-row">
            <View style={{ width: MARGIN }} />
            {Array.from({ length: columns }, (_, c) => (
              <Text
                key={c}
                className="text-muted-foreground px-3 py-2 text-[13px]"
                style={{ width: COLUMN }}
              >
                {columnName(c)}
              </Text>
            ))}
          </View>
        }
        renderItem={({ item: row, index: r }) => (
          <View className="flex-row">
            <Text
              className="bg-secondary text-muted-foreground px-2 py-3 text-[13px]"
              style={{ width: MARGIN }}
            >
              {r + 1}
            </Text>
            {row.map((cell, c) =>
              onChange ? (
                <TextInput
                  key={c}
                  className={cn(CELL, "text-foreground h-11")}
                  style={{ width: COLUMN }}
                  value={cell}
                  onChangeText={(text) => setCell(r, c, text)}
                  accessibilityLabel={`${columnName(c)}${r + 1}`}
                  placeholderTextColor={QUIET}
                />
              ) : (
                <Text
                  key={c}
                  selectable
                  className={cn(CELL, "min-h-11 py-3")}
                  style={{ width: COLUMN }}
                >
                  {cell}
                </Text>
              ),
            )}
          </View>
        )}
      />
    </ScrollView>
  );
}
