import { ArrowLeft, ShieldCheck } from "lucide-react-native";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { Spinner } from "../Spinner";

// Icons can't read Tailwind classes, so the real hex values live here.
const INK = "#700D0A";
const MUTED = "#7A5650";
const CARD = "#FFFAF1";

export function AdminStamp() {
  return (
    <View className="rotate-[-2deg] rounded-[3px] border-2 border-mahogany px-2.5 py-1">
      <Text className="font-mono text-xs font-semibold tracking-widest text-mahogany">
        ADMIN
      </Text>
    </View>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { key: T; label: string }[];
  onChange: (key: T) => void;
}) {
  return (
    <View className="flex-row gap-1 rounded-[10px] border-[1.5px] border-burgundy bg-card p-1">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.key)}
            className={`flex-1 items-center rounded-[8px] py-3 ${active ? "bg-wheat" : "bg-ink/5"}`}
          >
            <Text className="font-display text-base font-bold text-burgundy">{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FilterChips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { key: T; label: string; count?: number }[];
  onChange: (key: T) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(o.key)}
            className={`rounded-[8px] border px-4 py-2.5 ${
              active ? "border-burgundy bg-mahogany" : "border-line bg-card active:border-ink"
            }`}
          >
            <Text className={`font-display text-sm font-bold ${active ? "text-card" : "text-ink"}`}>
              {o.label}
              {o.count !== undefined ? ` ${o.count}` : ""}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ReasonChips({
  options,
  value,
  onChange,
}: {
  options: readonly { key: string; label: string }[];
  value: string | null;
  onChange: (key: string) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(o.key)}
            className={`rounded-[8px] border px-4 py-3 ${
              active ? "border-burgundy bg-wheat" : "border-line bg-card"
            }`}
          >
            <Text className="font-display text-sm font-bold text-burgundy">{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Pill({ label, dark }: { label: string; dark?: boolean }) {
  return (
    <View className={`rounded-[6px] px-3 py-1.5 ${dark ? "bg-burgundy" : "bg-wheat"}`}>
      <Text
        className={`font-display text-xs font-extrabold uppercase tracking-wide ${
          dark ? "text-card" : "text-mahogany"
        }`}
      >
        {label}
      </Text>
    </View>
  );
}

export function Tag({ label, solid }: { label: string; solid?: boolean }) {
  return (
    <View className={`rounded-[5px] px-2.5 py-1 ${solid ? "bg-mahogany" : "bg-wheat"}`}>
      <Text
        className={`font-display text-xs font-extrabold ${
          solid ? "uppercase tracking-wide text-card" : "text-mahogany"
        }`}
      >
        {label}
      </Text>
    </View>
  );
}

export function AdminCard({ children }: { children: React.ReactNode }) {
  return (
    <View className="mb-4 rounded-[10px] border-[1.5px] border-burgundy bg-card p-4 shadow-stack">
      {children}
    </View>
  );
}

export function OutlineButton({
  label,
  onPress,
  loading,
  disabled,
  full,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className={`items-center justify-center rounded-[10px] border-[1.5px] border-burgundy bg-card px-6 py-3 active:bg-ink/5 ${
        full ? "w-full" : "self-start"
      } ${disabled ? "opacity-40" : ""}`}
    >
      {loading ? (
        <Spinner color={INK} size={18} />
      ) : (
        <Text className="font-display text-base font-bold text-burgundy">{label}</Text>
      )}
    </Pressable>
  );
}

export function DangerButton({
  label,
  onPress,
  loading,
  disabled,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className={`w-full items-center justify-center rounded-[10px] border-2 border-burgundy bg-mahogany px-6 py-3.5 active:opacity-90 ${
        disabled ? "opacity-40" : ""
      }`}
    >
      {loading ? (
        <Spinner color={CARD} size={18} />
      ) : (
        <Text className="font-display text-base font-extrabold text-card">{label}</Text>
      )}
    </Pressable>
  );
}

export function BackBar({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Go back"
      onPress={onPress}
      hitSlop={10}
      className="mb-4 self-start rounded-[6px] p-1 active:bg-ink/5"
    >
      <ArrowLeft color={INK} size={24} />
    </Pressable>
  );
}

export function Note({ children }: { children: React.ReactNode }) {
  return (
    <View className="mt-5 flex-row items-start gap-3">
      <ShieldCheck color={MUTED} size={18} />
      <Text className="flex-1 font-display text-sm leading-relaxed text-muted">{children}</Text>
    </View>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <View className="mt-14 items-center px-6">
      <Text className="text-center font-display font-semibold text-ink">{title}</Text>
      {hint && <Text className="mt-1 text-center font-display text-xs text-muted">{hint}</Text>}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View className="mt-14 items-center px-6">
      <Text className="text-center font-display font-semibold text-ink">{message}</Text>
      <View className="mt-4">
        <OutlineButton label="Try again" onPress={onRetry} />
      </View>
    </View>
  );
}

export function LoadingBlock() {
  return (
    <View className="mt-14 items-center">
      <Spinner color={INK} size={24} />
    </View>
  );
}
