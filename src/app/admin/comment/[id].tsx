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
  Tag,
} from "../../../components/admin/ui";
import { useAdminToast } from "../../../contexts/AdminToast";
import { api } from "../../../lib/api";
import type { AdminCommentDetail } from "../../../types/admin";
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

export default function CommentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const bar = useAdminToast();
  const [comment, setComment] = useState<AdminCommentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState<"delete" | "dismiss" | "restore" | null>(null);

  const load = useCallback(async () => {
    try {
      const { comment: found } = await api<{ comment: AdminCommentDetail }>(
        `/admin/comments/${id}`,
      );
      setComment(found);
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
    run("dismiss", `/admin/comments/${id}/dismiss`, undefined, () => {
      bar.show(`Comment on #${comment?.confessionNumber} report dismissed`);
      goBack();
    });

  const restore = () =>
    run("restore", `/admin/comments/${id}/restore`, undefined, () => {
      bar.show(`Comment on #${comment?.confessionNumber} restored`);
      goBack();
    });

  const confirmDelete = (reason: string) =>
    run("delete", `/admin/comments/${id}/delete`, { reason }, () => {
      setDeleteOpen(false);
      bar.show(`Comment on #${comment?.confessionNumber} removed`);
      goBack();
    });

  const removed = comment?.status === "removed";
  const dismissed = comment?.status === "dismissed";
  const pillLabel = removed ? "Removed" : dismissed ? "Dismissed" : "Open";
  const reasonTotal = comment
    ? comment.openReports > 0
      ? comment.openReports
      : comment.totalReports
    : 0;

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
      ) : !comment ? (
        <LoadingBlock />
      ) : (
        <>
          <View className="flex-row items-center justify-between">
            <Text
              accessibilityRole="header"
              className="font-display text-[34px] font-extrabold tracking-tight text-burgundy"
            >
              Comment on #{comment.confessionNumber}
            </Text>
            <Pill label={pillLabel} dark={removed || dismissed} />
          </View>

          <View className="mt-4 flex-row flex-wrap items-center gap-2">
            <Tag label={`ACCOUNT #${comment.alias}`} />
            {!comment.authorActive && <Tag solid label="DISABLED" />}
            {dismissed && comment.dismissedAt && (
              <Tag label={`DISMISSED ${timeAgo(comment.dismissedAt).toUpperCase()}`} />
            )}
          </View>

          <View className="mt-4">
            <AdminCard>
              <View className="flex-row items-center justify-between">
                <Text className="font-display text-base font-extrabold text-burgundy">
                  Anonymous
                </Text>
                <Text className="font-display text-sm font-bold text-muted">
                  {fmtDate(comment.createdAt)}
                </Text>
              </View>
              <Text className="mt-4 font-display text-lg font-bold leading-relaxed text-ink">
                “{comment.text}”
              </Text>
            </AdminCard>
          </View>

          <Text className="mb-2 mt-2 font-display text-sm font-extrabold uppercase tracking-widest text-burgundy">
            Context
          </Text>
          <AdminCard>
            <Text className="font-display text-sm font-bold text-mahogany">
              Confession #{comment.confessionNumber}
            </Text>
            <Text
              numberOfLines={4}
              className="mt-2 font-display text-base leading-relaxed text-muted"
            >
              {comment.confessionText}
            </Text>
          </AdminCard>

          {!removed && comment.reasons.length > 0 && (
            <>
              <Text className="mb-2 mt-2 font-display text-sm font-extrabold uppercase tracking-widest text-burgundy">
                Reasons · {plural(reasonTotal, "report").toUpperCase()}
              </Text>
              <AdminCard>
                {comment.reasons.map((r, i) => (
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
            {removed ? (
              <DangerButton
                label="Restore comment"
                loading={busy === "restore"}
                onPress={restore}
              />
            ) : (
              <>
                <DangerButton
                  label="Delete comment"
                  loading={busy === "delete"}
                  onPress={() => setDeleteOpen(true)}
                />
                {!dismissed && (
                  <OutlineButton
                    full
                    label="Dismiss report"
                    loading={busy === "dismiss"}
                    onPress={dismiss}
                  />
                )}
              </>
            )}
          </View>

          <Note>
            Deleted comments are hidden, not erased, and saved in the moderation log.
            The commenter stays anonymous.
          </Note>

          <DeleteSheet
            open={deleteOpen}
            onClose={() => setDeleteOpen(false)}
            title={`Delete this comment on #${comment.confessionNumber}?`}
            description="Pick a reason. It is saved in the moderation log."
            options={DELETE_REASONS}
            initialReason={suggestedDeleteReason(comment.reasons[0]?.reason)}
            busy={busy === "delete"}
            onConfirm={confirmDelete}
          />
        </>
      )}
    </ScrollView>
  );
}
