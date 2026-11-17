import { useFocusEffect, useRouter, type Href } from "expo-router";
import { Clock } from "lucide-react-native";
import React, { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { toast } from "sonner-native";
import {
  AdminCard,
  AdminStamp,
  EmptyState,
  ErrorState,
  FilterChips,
  LoadingBlock,
  OutlineButton,
  Segmented,
  Tag,
} from "../../components/admin/ui";
import { useAdminToast } from "../../contexts/AdminToast";
import { api } from "../../lib/api";
import type {
  AccountTab,
  AdminAccountList,
  AdminAccountRow,
  AdminReportList,
  AdminReportRow,
  ReportTab,
} from "../../types/admin";
import { plural, reasonLabel, timeAgo } from "../../utils/adminFormat";

const INK = "#700D0A";
type Section = "reports" | "accounts";

const errText = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong.";

export default function AdminHome() {
  const router = useRouter();
  const bar = useAdminToast();
  const [section, setSection] = useState<Section>("reports");
  const [reportTab, setReportTab] = useState<ReportTab>("pending");
  const [accountTab, setAccountTab] = useState<AccountTab>("flagged");
  const [reportData, setReportData] = useState<AdminReportList | null>(null);
  const [accountData, setAccountData] = useState<AdminAccountList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      if (section === "reports")
        setReportData(await api<AdminReportList>(`/admin/reports?tab=${reportTab}`));
      else
        setAccountData(await api<AdminAccountList>(`/admin/accounts?tab=${accountTab}`));
      setError(null);
    } catch (e) {
      setError(errText(e));
    } finally {
      setRefreshing(false);
    }
  }, [section, reportTab, accountTab]);

  // Reload whenever this screen comes back into view (e.g. after a review).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const reports = reportData?.tab === reportTab ? reportData : null;
  const accounts = accountData?.tab === accountTab ? accountData : null;

  const open = (path: string) => router.push(path as Href);

  const restore = async (row: AdminReportRow) => {
    setBusyId(row.id);
    try {
      await api(`/admin/confessions/${row.id}/restore`, { method: "POST" });
      bar.show(`Confession #${row.number} restored`);
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView
      className="flex-1"
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={INK}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
        />
      }
      contentContainerStyle={{
        width: "100%",
        maxWidth: 768,
        alignSelf: "center",
        paddingHorizontal: 20,
        paddingTop: 8,
        paddingBottom: 48,
      }}
    >
      <View className="flex-row items-center justify-between">
        <Text
          accessibilityRole="header"
          className="font-display text-[34px] font-extrabold tracking-tight text-burgundy"
        >
          {section === "reports" ? "Reports" : "Accounts"}
        </Text>
        <View className="flex-row items-center gap-3">
          <AdminStamp />
          {section === "reports" && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Moderation log"
              onPress={() => open("/admin/log")}
              className="h-12 w-12 items-center justify-center rounded-[10px] border-[1.5px] border-burgundy bg-card active:bg-ink/5"
            >
              <Clock color={INK} size={22} />
            </Pressable>
          )}
        </View>
      </View>

      <View className="mt-4">
        <Segmented
          value={section}
          onChange={setSection}
          options={[
            { key: "reports", label: "Reports" },
            { key: "accounts", label: "Accounts" },
          ]}
        />
      </View>

      <Text className="mb-4 mt-4 font-display text-base text-muted">
        {section === "reports"
          ? "Review flagged confessions. Authors stay anonymous."
          : "Accounts with repeated violations. Names and emails stay hidden."}
      </Text>

      {section === "reports" ? (
        <FilterChips
          value={reportTab}
          onChange={setReportTab}
          options={[
            { key: "pending", label: "Pending", count: reportData?.counts.pending },
            { key: "resolved", label: "Resolved" },
            { key: "dismissed", label: "Dismissed" },
          ]}
        />
      ) : (
        <FilterChips
          value={accountTab}
          onChange={setAccountTab}
          options={[
            { key: "flagged", label: "Flagged", count: accountData?.counts.flagged },
            { key: "deleted", label: "Deleted" },
          ]}
        />
      )}

      <View className="mt-5">
        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : section === "reports" ? (
          !reports ? (
            <LoadingBlock />
          ) : reports.reports.length === 0 ? (
            <EmptyState
              title={
                reportTab === "pending"
                  ? "Nothing to review. All clear."
                  : reportTab === "resolved"
                    ? "No deleted confessions yet."
                    : "No dismissed reports."
              }
            />
          ) : (
            reports.reports.map((r) => (
              <ReportCard
                key={r.id}
                row={r}
                tab={reportTab}
                busy={busyId === r.id}
                onReview={() => open(`/admin/report/${r.id}`)}
                onRestore={() => restore(r)}
              />
            ))
          )
        ) : !accounts ? (
          <LoadingBlock />
        ) : accounts.accounts.length === 0 ? (
          <EmptyState
            title={
              accountTab === "flagged"
                ? "No flagged accounts."
                : "No deleted accounts."
            }
          />
        ) : (
          accounts.accounts.map((a) => (
            <AccountCard
              key={a.id}
              row={a}
              deleted={accountTab === "deleted"}
              onReview={() => open(`/admin/account/${a.id}`)}
            />
          ))
        )}
      </View>
    </ScrollView>
  );
}

function ReportCard({
  row,
  tab,
  busy,
  onReview,
  onRestore,
}: {
  row: AdminReportRow;
  tab: ReportTab;
  busy: boolean;
  onReview: () => void;
  onRestore: () => void;
}) {
  const left =
    tab === "pending"
      ? ` · ${plural(row.openReports, "report")}`
      : tab === "dismissed"
        ? ` · Dismissed ${timeAgo(row.dismissedAt)}`
        : ` · Deleted ${timeAgo(row.deletedAt)}`;
  const right =
    tab === "pending" ? timeAgo(row.lastReportedAt) : plural(row.totalReports, "report");
  const tag = tab === "resolved" ? reasonLabel(row.deletedReason) : reasonLabel(row.topReason);

  return (
    <AdminCard>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 font-display text-base" numberOfLines={1}>
          <Text className="font-extrabold text-mahogany">#{row.number}</Text>
          <Text className="font-bold text-muted">{left}</Text>
        </Text>
        <Text className="font-display text-sm font-bold text-muted">{right}</Text>
      </View>

      <View className="mt-3 flex-row flex-wrap items-center gap-2">
        {tag ? <Tag label={tag} /> : null}
        {row.reportedAgain && <Tag solid label="REPORTED AGAIN" />}
      </View>

      <Text
        numberOfLines={3}
        className="mt-3 font-display text-lg font-extrabold leading-snug text-burgundy"
      >
        “{tab === "resolved" ? "Confession hidden from the feed." : row.text}”
      </Text>

      <View className="mt-4">
        {tab === "resolved" ? (
          <OutlineButton label="Restore" loading={busy} onPress={onRestore} />
        ) : (
          <OutlineButton label="Review" onPress={onReview} />
        )}
      </View>
    </AdminCard>
  );
}

function AccountCard({
  row,
  deleted,
  onReview,
}: {
  row: AdminAccountRow;
  deleted: boolean;
  onReview: () => void;
}) {
  const summary = deleted
    ? `Deleted ${timeAgo(row.disabledAt)} · ${reasonLabel(row.disabledReason)}`
    : row.deletedConfessions > 0
      ? `${plural(row.deletedConfessions, "deleted confession")} · ${row.reportsReceived} reports received`
      : `0 deleted confessions · ${plural(row.openReports, "open report")}`;

  return (
    <AdminCard>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="font-display text-lg font-extrabold text-burgundy">
          Account <Text className="text-mahogany">#{row.alias}</Text>
        </Text>
        <Tag label={deleted ? "DELETED" : row.badge} />
      </View>
      <Text className="mt-2 font-display text-base font-semibold text-muted">{summary}</Text>
      <View className="mt-4">
        <OutlineButton label="Review" onPress={onReview} />
      </View>
    </AdminCard>
  );
}
