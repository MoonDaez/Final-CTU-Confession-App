import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { cssInterop } from "nativewind";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { reportReasons } from "../data/reportReasons";
import type { ReportReason } from "../types/confession";
import { Sheet } from "./Sheet";

// Lets `className` work on the sheet's TextInput, which is a third-party wrapper.
cssInterop(BottomSheetTextInput, { className: "style" });

const MUTED = "#7A5650"; // muted

interface ReportSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Rejects when the report couldn't be sent, so the sheet can show why. */
  onSubmit: (reason: ReportReason, details: string) => Promise<void>;
}

export function ReportSheet({
  open,
  title,
  onClose,
  onSubmit,
}: ReportSheetProps) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Every dismissal path goes through Sheet's onDismiss, so resetting here is enough.
  const close = () => {
    setReason(null);
    setDetails("");
    setError(null);
    setSending(false);
    onClose();
  };

  const needsDetails = reason === "other";
  const canSubmit =
    reason !== null && (!needsDetails || details.trim().length > 0) && !sending;

  const handleSubmit = async () => {
    if (!reason || !canSubmit) return;
    setSending(true);
    setError(null);
    try {
      await onSubmit(reason, details.trim());
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Couldn’t send the report. Please try again.",
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={title}
      description="Admins review every report and remove content that breaks the rules. Nobody will know who reported it."
      snapPoints={["85%"]}
      footer={
        <View className="border-t border-dashed border-line px-6 py-3">
          {error && (
            <Text className="mb-2 font-display text-xs font-semibold text-burgundy">
              {error}
            </Text>
          )}
          <View className="flex-row items-center justify-end gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={close}
              disabled={sending}
              className="rounded-[6px] px-4 py-2.5 active:bg-ink/5 disabled:opacity-50"
            >
              <Text className="font-display text-sm font-medium text-ink">
                Cancel
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSubmit, busy: sending }}
              disabled={!canSubmit}
              onPress={handleSubmit}
              className={`rounded-[6px] bg-heart px-5 py-2.5 active:opacity-90 ${
                canSubmit ? "" : "opacity-30"
              }`}
            >
              <Text className="font-display text-sm font-semibold text-card">
                {sending ? "Sending…" : "Send report"}
              </Text>
            </Pressable>
          </View>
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
