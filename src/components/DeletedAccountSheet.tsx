import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { cssInterop } from "nativewind";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { FormAlert } from "./FormAlert";
import { Sheet } from "./Sheet";
import { Spinner } from "./Spinner";

// Lets `className` work on the sheet's TextInput, which is a third-party wrapper.
cssInterop(BottomSheetTextInput, { className: "style" });

const CARD = "#FFFAF1";
const PLACEHOLDER = "#7A5650B3";

const CONSEQUENCES = [
  "Your name, CTU email, recovery email and password are erased.",
  "Your confessions and comments are removed, and your reactions and reset codes are deleted.",
  "Moderation and safety records are kept, but they no longer hold your name or email.",
  "You will be logged out and this account can never be recovered.",
];

interface DeleteAccountSheetProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (password: string) => void;
  busy: boolean;
  error: string | null;
}

export function DeleteAccountSheet({
  open,
  onClose,
  onConfirm,
  busy,
  error,
}: DeleteAccountSheetProps) {
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");

  // Each time the sheet opens, start from a blank confirmation.
  useEffect(() => {
    if (!open) {
      setPassword("");
      setTyped("");
    }
  }, [open]);

  const canConfirm = password.length > 0 && typed.trim() === "DELETE" && !busy;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Delete account permanently?"
      description="This removes your account and everything that identifies you. It cannot be undone."
      snapPoints={["82%"]}
      footer={
        <View className="flex-row gap-3 border-t border-dashed border-line px-6 py-3">
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            disabled={busy}
            className="h-12 flex-1 items-center justify-center rounded-[10px] border-[1.5px] border-burgundy bg-card active:bg-ink/5 disabled:opacity-40"
          >
            <Text className="font-display text-base font-bold text-burgundy">
              Cancel
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canConfirm, busy }}
            disabled={!canConfirm}
            onPress={() => canConfirm && onConfirm(password)}
            className={`h-12 flex-1 flex-row items-center justify-center gap-2 rounded-[10px] border-2 border-burgundy bg-heart px-4 active:opacity-90 ${
              canConfirm ? "" : "opacity-40"
            }`}
          >
            {busy && <Spinner color={CARD} size={16} />}
            <Text className="font-display text-base font-extrabold text-card">
              {busy ? "Deleting…" : "Delete account"}
            </Text>
          </Pressable>
        </View>
      }
    >
      <View className="gap-4 pb-4 pt-1">
        <FormAlert tone="error">
          This is permanent. Your account cannot be restored.
        </FormAlert>

        <View className="gap-2">
          {CONSEQUENCES.map((line) => (
            <View key={line} className="flex-row items-start gap-2">
              <Text className="mt-0.5 font-display text-xs text-heart">•</Text>
              <Text className="flex-1 font-display text-xs leading-relaxed text-ink">
                {line}
              </Text>
            </View>
          ))}
        </View>

        <View>
          <Text className="mb-1.5 font-display text-[11px] font-bold uppercase tracking-widest text-ink">
            Your password
          </Text>
          <BottomSheetTextInput
            accessibilityLabel="Your password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Confirm with your password"
            placeholderTextColor={PLACEHOLDER}
            editable={!busy}
            className="h-12 w-full rounded-[8px] border border-line bg-card px-3 font-display text-base text-ink"
          />
        </View>

        <View>
          <Text className="mb-1.5 font-display text-[11px] font-bold uppercase tracking-widest text-ink">
            Type DELETE to confirm
          </Text>
          <BottomSheetTextInput
            accessibilityLabel="Type DELETE to confirm"
            value={typed}
            onChangeText={setTyped}
            placeholder="DELETE"
            placeholderTextColor={PLACEHOLDER}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
            className="h-12 w-full rounded-[8px] border border-line bg-card px-3 font-display text-base font-bold text-ink"
          />
        </View>

        {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      </View>
    </Sheet>
  );
}
