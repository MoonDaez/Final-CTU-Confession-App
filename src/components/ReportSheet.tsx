import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { cssInterop } from "nativewind";
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { reportReasons } from "../data/reportReasons";
import type { ReportReason } from "../types/confession";
import { Sheet } from "./Sheet";

// Lets `className` work on the sheet's TextInput, which is a third-party wrapper.
cssInterop(BottomSheetTextInput, { className: "style" });

const MUTED = "#7A5650"; // muted

interface ReportSheetProps {
  open: boolean;
  postNumber: number | null;
  onClose: () => void;
  onSubmit: (reason: ReportReason, details: string) => void;
}

export function ReportSheet({
  open,
  postNumber,
  onClose,
  onSubmit,
}: ReportSheetProps) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");

  useEffect(() => {
    if (!open) {
      setReason(null);
      setDetails("");
    }
  }, [open]);

  const needsDetails = reason === "other";
  const canSubmit =
    reason !== null && (!needsDetails || details.trim().length > 0);

  const handleSubmit = () => {
    if (!reason || !canSubmit) return;
    onSubmit(reason, details.trim());
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Report Anonymous #${postNumber ?? ""}`}
      description="Admins review every report and remove posts that break the rules. The poster won’t know who reported it."
      snapPoints={["85%"]}
      footer={
        <View className="flex-row items-center justify-end gap-2 border-t border-dashed border-line px-6 py-3">
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            className="rounded-[6px] px-4 py-2.5 active:bg-ink/5"
          >
            <Text className="font-display text-sm font-medium text-ink">
              Cancel
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSubmit }}
            disabled={!canSubmit}
            onPress={handleSubmit}
            className={`rounded-[6px] bg-heart px-5 py-2.5 active:opacity-90 ${
              canSubmit ? "" : "opacity-30"
            }`}
          >
            <Text className="font-display text-sm font-semibold text-card">
              Send report
            </Text>
          </Pressable>
        </View>
      }
    >
      <View className="pb-4">
        <Text className="mb-2 font-display text-xs font-medium text-muted">
          What’s wrong with this post?
        </Text>

        <View accessibilityRole="radiogroup">
          {reportReasons.map((r, i) => {
            const checked = reason === r.id;
            return (
              <Pressable
                key={r.id}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                accessibilityLabel={r.label}
                onPress={() => setReason(r.id)}
                className={`flex-row items-start gap-3 py-3 ${
                  i > 0 ? "border-t border-line" : ""
                }`}
              >
                <View
                  className={`mt-0.5 h-4 w-4 items-center justify-center rounded-full border-2 ${
                    checked ? "border-ink" : "border-line"
                  }`}
                >
                  {checked && <View className="h-2 w-2 rounded-full bg-ink" />}
                </View>
                <View className="flex-1">
                  <Text className="font-display text-sm font-medium text-ink">
                    {r.label}
                  </Text>
                  <Text className="font-display text-xs leading-relaxed text-muted">
                    {r.description}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        {reason && (
          <View className="mt-3">
            <Text className="mb-1.5 font-display text-xs font-medium text-muted">
              {needsDetails
                ? "Tell us more"
                : "Anything else admins should know? (optional)"}
            </Text>
            <BottomSheetTextInput
              accessibilityLabel="Details for the admins"
              value={details}
              onChangeText={setDetails}
              maxLength={300}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              placeholder="Add context for the admins…"
              placeholderTextColor={MUTED}
              className="min-h-[88px] w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-sm text-ink"
            />
          </View>
        )}
      </View>
    </Sheet>
  );
}
