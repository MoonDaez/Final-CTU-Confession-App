import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { useConfessions } from "../contexts/ConfessionContext";

// TEMP web guard for local UI testing: expo-notifications' response hook
// throws on web and takes the whole app down.
const useResponse = Platform.OS === "web" ? () => null : Notifications.useLastNotificationResponse;

// Opens the confession a notification is about. Renders nothing.
export function NotificationRouter() {
  const router = useRouter();
  const { focusPost } = useConfessions();
  const response = useResponse();

  useEffect(() => {
    if (!response) return;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;

    const data = response.notification.request.content.data as
      | { confessionId?: unknown }
      | null
      | undefined;
    const id = typeof data?.confessionId === "string" ? data.confessionId : null;
    if (!id) return;

    void Notifications.clearLastNotificationResponseAsync();
    void focusPost(id).then(() => router.navigate("/"));
  }, [response, focusPost, router]);

  return null;
}
