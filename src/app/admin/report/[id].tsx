import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { toast } from "sonner-native";
import { DeleteSheet } from "../../../components/admin/DeleteSheet";
import {
  AdminCard,
  BackBar,
  DangerButton,
  ErrorState,
  LoadingBlock,
  Note,
  OutlineButton,
  Pill,
} from "../../../components/admin/ui";
import { useAdminToast } from "../../../contexts/AdminToast";
import { api } from "../../../lib/api";
import type { AdminReportDetail } from "../../../types/admin";
import {
  DELETE_REASONS,
  fmtDate,
  plural,
  reportReasonLong,
  suggestedDeleteReason,
  timeAgo,
} from "../../../utils/adminFormat";

const errText = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong.";

export default function ReportDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const bar = useAdminToast();
  const [report, setReport] = useState<AdminReportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState<"delete" | "dismiss" | "reopen" | "restore" | null>(null);

  const load = useCallback(async () => {
    try {
      const { report } = await api<{ report: AdminReportDetail }>(`/admin/reports/${id}`);
      setReport(report);
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/admin"));

  const run = async (
    kind: NonNullable<typeof busy>,
    path: string,
    body: unknown,
    done: () => void,
  ) => {
    setBusy(kind);
    try {
      await api(path, { method: "POST", body });
      done();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const dismiss = () =>
    run("dismiss", `/admin/reports/${id}/dismiss`, undefined, () => {
      bar.show(`Report #${report?.number} dismissed`, async () => {
        try {
          await api(`/admin/reports/${id}/reopen`, { method: "POST" });
        } catch (e) {
          toast.error(errText(e));
        }
      });
      goBack();
    });

  const reopen = () =>
    run("reopen", `/admin/reports/${id}/reopen`, undefined, () => {
      bar.show(`Report #${report?.number} reopened`);
      goBack();
    });

  const restore = () =>
    run("restore", `/admin/confessions/${id}/restore`, undefined, () => {
      bar.show(`Confession #${report?.number} restored`);
      goBack();
    });

  const confirmDelete = (reason: string) =>
    run("delete", `/admin/confessions/${id}/delete`, { reason }, () => {
      setDeleteOpen(false);
      bar.show(`Confession #${report?.number} deleted`);
      goBack();
    });

  const resolved = report?.tab === "resolved";
  const dismissed = report?.tab === "dismissed";
  const pillLabel = resolved ? "Deleted" : dismissed ? "Dismissed" : "Pending";
  const reasonTotal = report ? (report.openReports > 0 ? report.openReports : report.totalReports) : 0;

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
      <BackBar onPress={goBack} />

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !report ? (
        <LoadingBlock />
      ) : (
        <>
          <View className="flex-row items-center justify-between">
            <Text
              accessibilityRole="header"
              className="font-display text-[34px] font-extrabold tracking-tight text-burgundy"
            >
              Report #{report.number}
            </Text>
            <Pill label={pillLabel} dark={dismissed || resolved} />
          </View>

          {report.reportedAgain && !dismissed && (
            <View className="mt-4 rounded-[10px] border border-dashed border-burgundy bg-wheat px-4 py-3">
              <Text className="font-display text-sm font-bold text-burgundy">
                Previously dismissed by Admin · {timeAgo(report.dismissedAt)}.{" "}
                {plural(report.openReports, "new report")} since then.
              </Text>
            </View>
          )}
          {dismissed && (
            <View className="mt-4 rounded-[10px] border border-dashed border-burgundy bg-wheat px-4 py-3">
              <Text className="font-display text-sm font-bold text-burgundy">
                Dismissed by Admin · {timeAgo(report.dismissedAt)}.
              </Text>
            </View>
          )}

          <View className="mt-4">
            <AdminCard>
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <View className="rounded-[4px] border border-mahogany px-2 py-0.5">
                    <Text className="font-display text-sm font-extrabold text-mahogany">
                      #{report.number}
                    </Text>
                  </View>
                  <Text className="font-display text-base font-extrabold text-burgundy">
                    Anonymous
                  </Text>
                </View>
                <Text className="font-display text-sm font-bold text-muted">
                  {fmtDate(report.postedAt)}
                </Text>
              </View>
              <Text className="mt-4 font-display text-xl font-extrabold leading-snug text-burgundy">
                “{report.text}”
              </Text>
            </AdminCard>
          </View>

          {!resolved && report.reasons.length > 0 && (
            <>
              <Text className="mb-2 mt-2 font-display text-sm font-extrabold uppercase tracking-widest text-burgundy">
                Reasons · {plural(reasonTotal, "report").toUpperCase()}
              </Text>
              <AdminCard>
                {report.reasons.map((r, i) => (
                  <View
                    key={r.reason}
                    className={`flex-row items-center justify-between py-3 ${
                      i > 0 ? "border-t border-line" : ""
                    }`}
                  >
                    <Text className="font-display text-base font-bold text-burgundy">
                      {reportReasonLong(r.reason)}
                    </Text>
                    <Text className="font-display text-base font-extrabold text-mahogany">
                      {r.count}
                    </Text>
                  </View>
                ))}
              </AdminCard>
            </>
          )}

          <View className="mt-2 gap-3">
            {resolved ? (
              <DangerButton label="Restore confession" loading={busy === "restore"} onPress={restore} />
            ) : (
              <>
                <DangerButton
                  label="Delete confession"
                  loading={busy === "delete"}
                  onPress={() => setDeleteOpen(true)}
                />
                {dismissed ? (
                  <OutlineButton full label="Reopen report" loading={busy === "reopen"} onPress={reopen} />
                ) : (
                  <OutlineButton full label="Dismiss report" loading={busy === "dismiss"} onPress={dismiss} />
                )}
              </>
            )}
          </View>

          <Note>
            Deleted confessions are hidden, not erased, and saved in the moderation log. You cannot
            see the author.
          </Note>

          <DeleteSheet
            open={deleteOpen}
            onClose={() => setDeleteOpen(false)}
            title={`Delete confession #${report.number}?`}
            description="Pick a reason. It is saved in the moderation log."
            options={DELETE_REASONS}
            initialReason={suggestedDeleteReason(report.reasons[0]?.reason)}
            busy={busy === "delete"}
            onConfirm={confirmDelete}
          />
        </>
      )}
    </ScrollView>
  );
}
