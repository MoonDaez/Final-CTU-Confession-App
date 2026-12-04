import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import {
  AdminCard,
  BackBar,
  EmptyState,
  ErrorState,
  FilterChips,
  LoadingBlock,
} from "../../components/admin/ui";
import { api } from "../../lib/api";
import type { AdminLogRow, LogFilter } from "../../types/admin";
import { reasonLabel, shortAgo } from "../../utils/adminFormat";

const ACTION_LABELS: Record<string, string> = {
  deleted: "DELETED",
  dismissed: "DISMISSED",
  reopened: "REOPENED",
  restored: "RESTORED",
  account_disabled: "ACCOUNT DELETED",
  account_restored: "ACCOUNT RESTORED",
  account_kept: "ACCOUNT KEPT",
  comment_deleted: "COMMENT DELETED",
  comment_dismissed: "COMMENT DISMISSED",
  comment_restored: "COMMENT RESTORED",
};

function subject(row: AdminLogRow): string {
  const who = row.alias ? `Account #${row.alias}` : `#${row.number ?? "?"}`;
  const what = row.reason ? reasonLabel(row.reason) : "Admin";
  return `${who} · ${what}`;
}

export default function ModerationLog() {
  const router = useRouter();
  const [filter, setFilter] = useState<LogFilter>("all");
  const [rows, setRows] = useState<{ filter: LogFilter; log: AdminLogRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { log } = await api<{ log: AdminLogRow[] }>(`/admin/log?filter=${filter}`);
      setRows({ filter, log });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const shown = rows?.filter === filter ? rows.log : null;

  return (
    <ScrollView
      className="flex-1"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        width: "100%",
        maxWidth: 768,
        alignSelf: "center",
        paddingHorizontal: 20,
        paddingTop: 8,
        paddingBottom: 48,
      }}
    >
      <BackBar onPress={() => (router.canGoBack() ? router.back() : router.replace("/admin"))} />
      <Text
        accessibilityRole="header"
        className="font-display text-[34px] font-extrabold tracking-tight text-burgundy"
      >
        Moderation log
      </Text>
      <Text className="mb-4 mt-2 font-display text-base text-muted">
        Every admin action is recorded. Authors stay anonymous.
      </Text>

      <FilterChips
        value={filter}
        onChange={setFilter}
        options={[
          { key: "all", label: "All" },
          { key: "deleted", label: "Deleted" },
          { key: "dismissed", label: "Dismissed" },
          { key: "restored", label: "Restored" },
        ]}
      />

      <View className="mt-5">
        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !shown ? (
          <LoadingBlock />
        ) : shown.length === 0 ? (
          <EmptyState title="Nothing here yet." />
        ) : (
          <AdminCard>
            {shown.map((row, i) => (
              <View
                key={row.id}
                className={`flex-row items-center justify-between gap-3 py-3 ${
                  i > 0 ? "border-t border-line" : ""
                }`}
              >
                <View className="flex-1 flex-row flex-wrap items-center gap-x-3 gap-y-1">
                  <View className="rounded-[5px] bg-wheat px-2.5 py-1">
                    <Text className="font-display text-xs font-extrabold text-mahogany">
                      {ACTION_LABELS[row.action] ?? row.action.toUpperCase()}
                    </Text>
                  </View>
                  <Text className="font-display text-base font-extrabold text-burgundy">
                    {subject(row)}
                  </Text>
                </View>
                <Text className="font-display text-sm font-bold text-muted">
                  {shortAgo(row.createdAt)}
                </Text>
              </View>
            ))}
          </AdminCard>
        )}
      </View>
    </ScrollView>
  );
}
