import {
    BottomSheetTextInput,
    type BottomSheetScrollViewMethods,
} from "@gorhom/bottom-sheet";
// import { MoreHorizontal, SendHorizontal } from "lucide-react-native";
import { MoreHorizontal, SendHorizontal, Star } from "lucide-react-native";
import { cssInterop } from "nativewind";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
    Easing,
    FadeInDown,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from "react-native-reanimated";
import type { ConfessionComment } from "../types/confession";
import { Sheet } from "./Sheet";

// Lets `className` work on the sheet's TextInput, which is a third-party wrapper.
cssInterop(BottomSheetTextInput, { className: "style" });

// Icons and placeholders can't read Tailwind classes. Use your real hex values.
const CARD = "#FFFAF1"; // card
const MUTED = "#7A5650"; // muted
const MAHOGANY = "#CA4333"; // mahogany

interface CommentsSheetProps {
  comments: ConfessionComment[];
  open: boolean;
  onClose: () => void;
  onAdd: (text: string) => void;
  onReport: (comment: ConfessionComment) => void;
  onBlock: (comment: ConfessionComment) => void;
  onDelete: (comment: ConfessionComment) => void;
}

const ease = Easing.bezier(0.23, 1, 0.32, 1);
const MAX_LENGTH = 280;

export function CommentsSheet({
  comments,
  open,
  onClose,
  onAdd,
  onReport,
  onBlock,
  onDelete,
}: CommentsSheetProps) {
  const scrollRef = useRef<BottomSheetScrollViewMethods>(null);
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const [confirmDeleteFor, setConfirmDeleteFor] = useState<string | null>(null);
  const prevCount = useRef(comments.length);

  // Send button press scale (replaces whileTap).
  const scale = useSharedValue(1);
  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  // Scroll to the newest comment when one is added.
  useEffect(() => {
    if (comments.length > prevCount.current) {
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    }
    prevCount.current = comments.length;
  }, [comments.length]);

  // Every dismissal path goes through Sheet's onDismiss, so resetting here is enough.
  const close = () => {
    setDraft("");
    setActionsFor(null);
    setConfirmDeleteFor(null);
    onClose();
  };

  const trimmed = draft.trim();

  const handleSubmit = () => {
    if (!trimmed) return;
    onAdd(trimmed);
    setDraft("");
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      titleId="comments-title"
      title={`Comments · ${comments.length}`}
      scrollRef={scrollRef}
      footer={
        <View className="flex-row items-center gap-2 border-t border-dashed border-line bg-card px-4 py-3 sm:px-6">
          <BottomSheetTextInput
            accessibilityLabel="Write a comment"
            value={draft}
            onChangeText={setDraft}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={handleSubmit}
            returnKeyType="send"
            blurOnSubmit={false} // keep the keyboard open after sending
            maxLength={MAX_LENGTH}
            autoComplete="off"
            placeholder="Comment anonymously…"
            placeholderTextColor={MUTED}
            className={`min-w-0 flex-1 rounded-[6px] border border-b-[3px] border-orchid bg-card px-4 py-2.5 font-display text-sm text-ink ${
              focused ? "border-ink" : "border-line"
            }`}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Post comment"
            accessibilityState={{ disabled: !trimmed }}
            disabled={!trimmed}
            onPress={handleSubmit}
            onPressIn={() => {
              scale.value = withTiming(0.92, { duration: 120, easing: ease });
            }}
            onPressOut={() => {
              scale.value = withTiming(1, { duration: 120, easing: ease });
            }}
          >
            <Animated.View
              style={scaleStyle}
              className={`h-10 w-10 items-center justify-center rounded-[6px] bg-ink ${trimmed ? "" : "opacity-30"}`}
            >
              <SendHorizontal color={CARD} size={16} />
            </Animated.View>
          </Pressable>
        </View>
      }
    >
      {comments.length === 0 ? (
        <Text className="py-10 text-center font-display text-sm text-muted">
          No comments yet. Be the first to reply.
        </Text>
      ) : (
        comments.map((c, i) => {
          const isNew = c.time === "now";
          const showActions = actionsFor === c.id;
          return (
            <Animated.View
              key={c.id}
              entering={
                isNew
                  ? FadeInDown.duration(200)
                      .easing(ease)
                      .withInitialValues({
                        opacity: 0,
                        transform: [{ translateY: 6 }],
                      })
                  : undefined
              }
              className={`py-4 ${i > 0 ? "border-t border-line" : ""}`}
            >
              <View className="mb-1 flex-row items-center justify-between gap-4">
                <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
                  <Text
                    numberOfLines={1}
                    className={`shrink font-display text-xs font-medium ${isNew ? "text-ink" : "text-muted"}`}
                  >
                    {c.author}
                  </Text>
                  {c.op && (
                    <View
                      accessibilityLabel="Original poster"
                      className="rounded-[4px] bg-wheat px-1 py-0.5"
                    >
                      <Star size={11} color={MAHOGANY} fill={MAHOGANY} />
                    </View>
                  )}
                </View>
                <View className="flex-row items-center gap-3">
                  <Text className="font-display text-xs text-muted">{c.time}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      c.mine ? "Options for your comment" : `Options for ${c.author}`
                    }
                    accessibilityState={{ expanded: showActions }}
                    hitSlop={8}
                    onPress={() => {
                      setConfirmDeleteFor(null);
                      setActionsFor(showActions ? null : c.id);
                    }}
                  >
                    <MoreHorizontal color={MUTED} size={16} />
                  </Pressable>
                </View>
              </View>

              {showActions && c.mine && (
                <View className="mb-2 flex-row gap-2">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Delete comment"
                    onPress={() => {
                      setActionsFor(null);
                      setConfirmDeleteFor(c.id);
                    }}
                    className="rounded-[6px] border border-burgundy px-3 py-1.5 active:bg-ink/5"
                  >
                    <Text className="font-display text-xs font-medium text-burgundy">
                      Delete comment
                    </Text>
                  </Pressable>
                </View>
              )}

              {confirmDeleteFor === c.id && (
                <View className="mb-2 rounded-[6px] border border-dashed border-burgundy px-3 py-2.5">
                  <Text className="font-display text-xs leading-relaxed text-ink">
                    Delete this comment? It’s removed from this thread for
                    everyone and can’t be undone.
                  </Text>
                  <View className="mt-2 flex-row justify-end gap-2">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Keep comment"
                      onPress={() => setConfirmDeleteFor(null)}
                      className="rounded-[6px] px-3 py-1.5 active:bg-ink/5"
                    >
                      <Text className="font-display text-xs font-medium text-ink">
                        Cancel
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Confirm delete comment"
                      onPress={() => {
                        setConfirmDeleteFor(null);
                        onDelete(c);
                      }}
                      className="rounded-[6px] bg-burgundy px-3 py-1.5 active:opacity-90"
                    >
                      <Text className="font-display text-xs font-semibold text-card">
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {showActions && !c.mine && (
                <View className="mb-2 flex-row gap-2">
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setActionsFor(null);
                      onReport(c);
                    }}
                    className="rounded-[6px] border border-line px-3 py-1.5 active:bg-ink/5"
                  >
                    <Text className="font-display text-xs font-medium text-ink">
                      Report comment
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setActionsFor(null);
                      onBlock(c);
                    }}
                    className="rounded-[6px] border border-burgundy px-3 py-1.5 active:bg-ink/5"
                  >
                    <Text className="font-display text-xs font-medium text-burgundy">
                      Block {c.author.startsWith("You") ? "this user" : c.author}
                    </Text>
                  </Pressable>
                </View>
              )}

              <Text className="font-serif text-base leading-relaxed text-ink">
                {c.text}
              </Text>
            </Animated.View>
          );
        })
      )}
    </Sheet>
  );
}
