import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { cssInterop } from "nativewind";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Sheet } from "../Sheet";
import { DangerButton, OutlineButton, ReasonChips } from "./ui";

// Lets `className` work on the sheet's TextInput, which is a third-party wrapper.
cssInterop(BottomSheetTextInput, { className: "style" });

interface DeleteSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  options: readonly { key: string; label: string }[];
  initialReason?: string | null;
  /** Account deletion: the admin must type DELETE before the button works. */
  requireTyping?: boolean;
  busy?: boolean;
  onConfirm: (reason: string) => void;
}

export function DeleteSheet({
  open,
  onClose,
  title,
  description,
  options,
  initialReason = null,
  requireTyping,
  busy,
  onConfirm,
}: DeleteSheetProps) {
  const [reason, setReason] = useState<string | null>(initialReason);
  const [typed, setTyped] = useState("");

  // Each time the sheet opens, start fresh (with the suggested reason if any).
  useEffect(() => {
    if (open) {
      setReason(initialReason);
      setTyped("");
    }
  }, [open, initialReason]);

  const canConfirm = !!reason && (!requireTyping || typed.trim() === "DELETE");

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      snapPoints={[requireTyping ? "68%" : "48%"]}
      footer={
        <View className="flex-row gap-3 border-t border-dashed border-line px-6 py-3">
          <View className="flex-1">
            <OutlineButton label="Cancel" full onPress={onClose} disabled={busy} />
          </View>
          <View className="flex-1">
            <DangerButton
              label="Delete"
              loading={busy}
              disabled={!canConfirm}
              onPress={() => reason && onConfirm(reason)}
            />
          </View>
        </View>
      }
    >
      <View className="pb-4 pt-1">
        <ReasonChips options={options} value={reason} onChange={setReason} />

        {requireTyping && (
          <View className="mt-5">
            <Text className="mb-2 font-display text-xs font-extrabold uppercase tracking-widest text-burgundy">
              Type DELETE to confirm
            </Text>
            <BottomSheetTextInput
              accessibilityLabel="Type DELETE to confirm"
              value={typed}
              onChangeText={setTyped}
              placeholder="DELETE"
              placeholderTextColor="#7A5650B3"
              autoCapitalize="characters"
              autoCorrect={false}
              className="w-full rounded-[8px] border border-line bg-card px-4 py-3 text-base font-bold text-ink"
            />
          </View>
        )}
      </View>
    </Sheet>
  );
}
