import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

// The token belongs to the device, not the account, so it outlives logout
// just long enough for us to unregister it.
const PUSH_TOKEN_KEY = "ctu-confession:push-token";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

function projectId(): string | undefined {
  return (
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId ??
    undefined
  );
}

// Asks permission, gets an Expo push token, and saves it on the server.
// Silently does nothing on simulators or when push isn't configured yet.
export async function registerForPush(authToken: string): Promise<void> {
  if (!Device.isDevice) return;
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;

  if (Platform.OS === "android") {
    // Android 13+ only shows the permission prompt after a channel exists.
    // AndroidImportance.DEFAULT. The enum is type-only in this SDK, so the
    // numeric value is used directly.
    await Notifications.setNotificationChannelAsync("comments", {
      name: "Comments",
      importance: 5,
    });
  }

  const current = await Notifications.getPermissionsAsync();
  let granted = current.granted;
  if (!granted && current.canAskAgain) {
    granted = (await Notifications.requestPermissionsAsync()).granted;
  }
  if (!granted) return;

  const id = projectId();
  if (!id) {
    console.warn("Push notifications need an EAS project id (run `eas init`).");
    return;
  }

  let expoToken: string;
  try {
    expoToken = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
  } catch (err) {
    console.warn("Couldn't get a push token:", err);
    return;
  }

  // Always re-register: the server row may have been removed by an account
  // deletion between launches.
  const saved = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  await api("/notifications/register", {
    method: "POST",
    token: authToken,
    body: { token: expoToken, platform: Platform.OS },
  });
  if (saved !== expoToken) await AsyncStorage.setItem(PUSH_TOKEN_KEY, expoToken);
}

// Called on logout and account deletion.
export async function unregisterPush(authToken: string): Promise<void> {
  const saved = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  if (!saved) return;
  try {
    await api("/notifications", {
      method: "DELETE",
      token: authToken,
      body: { token: saved },
    });
  } catch {
    // Logging out shouldn't fail because the network is down.
  }
  await AsyncStorage.removeItem(PUSH_TOKEN_KEY);
}

// The server already dropped the token (account deletion), so just forget it here.
export async function clearPushToken(): Promise<void> {
  await AsyncStorage.removeItem(PUSH_TOKEN_KEY);
}
