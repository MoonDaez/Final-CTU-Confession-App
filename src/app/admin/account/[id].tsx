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
import type { AdminAccountDetail } from "../../../types/admin";
import { ACCOUNT_REASONS, reasonLabel, timeAgo } from "../../../utils/adminFormat";


const errText = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong.";

export default function AccountDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const bar = useAdminToast();
  const [account, setAccount] = useState<AdminAccountDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState<"delete" | "keep" | null>(null);

  const load = useCallback(async () => {
    try {
      const { account } = await api<{ account: AdminAccountDetail }>(`/admin/accounts/${id}`);
      setAccount(account);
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

  const keep = async () => {
    setBusy("keep");
    try {
      await api(`/admin/accounts/${id}/keep`, { method: "POST" });
      bar.show(`Account #${account?.alias} kept`);
      goBack();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const confirmDelete = async (reason: string) => {
    setBusy("delete");
    try {
      await api(`/admin/accounts/${id}/delete`, { method: "POST", body: { reason } });
      setDeleteOpen(false);
      bar.show(`Account #${account?.alias} deleted`);
      goBack();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const deleted = account?.status === "DELETED";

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
      ) : !account ? (
        <LoadingBlock />
      ) : (
        <>
          <View className="flex-row items-center justify-between">
            <Text
              accessibilityRole="header"
              className="font-display text-[30px] font-extrabold tracking-tight text-burgundy"
            >
              Account #{account.alias}
            </Text>
            <Pill label={deleted ? "Deleted" : "Active"} dark={deleted} />
          </View>

          {deleted && (
            <View className="mt-4 rounded-[10px] border border-dashed border-burgundy bg-wheat px-4 py-3">
              <Text className="font-display text-sm font-bold text-burgundy">
                Deleted {timeAgo(account.disabledAt)} · {reasonLabel(account.disabledReason)}
              </Text>
            </View>
          )}

          <View className="mt-4 flex-row border-y-2 border-burgundy">
            <Stat value={account.deletedConfessions} label="Deleted" />
            <Stat value={account.reportsReceived} label="Reports" bordered />
            <Stat value={account.openReports} label="Open" bordered />
          </View>

          <Text className="mb-2 mt-6 font-display text-sm font-extrabold uppercase tracking-widest text-burgundy">
            Deleted confessions
          </Text>
          <AdminCard>
            {account.deletedList.length === 0 ? (
              <Text className="py-2 font-display text-base text-muted">
                No deleted confessions.
              </Text>
            ) : (
              account.deletedList.map((c, i) => (
                <View
                  key={c.number}
                  className={`flex-row items-center justify-between py-3 ${
                    i > 0 ? "border-t border-line" : ""
                  }`}
                >
                  <Text className="font-display text-base">
                    <Text className="font-extrabold text-mahogany">#{c.number} </Text>
                    <Text className="font-bold text-burgundy">{reasonLabel(c.reason)}</Text>
                  </Text>
                  <Text className="font-display text-sm font-bold text-muted">
                    {timeAgo(c.deletedAt)}
                  </Text>
                </View>
              ))
            )}
          </AdminCard>

          {!deleted && (
            <View className="mt-2 gap-3">
              <DangerButton
                label="Delete account"
                loading={busy === "delete"}
                onPress={() => setDeleteOpen(true)}
              />
              <OutlineButton
                full
                label="Keep account"
                loading={busy === "keep"}
                onPress={keep}
              />
            </View>
          )}

          <Note>You cannot see this person&apos;s name or email. Only their activity.</Note>

          <DeleteSheet
            open={deleteOpen}
            onClose={() => setDeleteOpen(false)}
            title={`Delete account #${account.alias}?`}
            description="They will not be able to log in or post, and their confessions are hidden. This is saved in the moderation log."
            options={ACCOUNT_REASONS}
            requireTyping
            busy={busy === "delete"}
            onConfirm={confirmDelete}
          />
        </>
      )}
    </ScrollView>
  );
}

function Stat({ value, label, bordered }: { value: number; label: string; bordered?: boolean }) {
  return (
    <View className={`flex-1 py-3 ${bordered ? "border-l border-line pl-4" : ""}`}>
      <Text className="font-display text-3xl font-extrabold text-burgundy">{value}</Text>
      <Text className="font-display text-sm text-muted">{label}</Text>
    </View>
  );
}
