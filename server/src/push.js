import { pool } from "./db.js";

// Expo Push Service. Free and needs no extra credentials beyond the EAS
// project (APNs/FCM credentials are EAS-managed).
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const MAX_PER_REQUEST = 100;

export async function sendPushToUser(userId, { title, body, data }) {
  const { rows } = await pool.query(
    `SELECT token FROM push_tokens WHERE user_id = $1`,
    [userId],
  );
  if (!rows.length) return;

  const tokens = rows.map((r) => r.token);
  for (let i = 0; i < tokens.length; i += MAX_PER_REQUEST) {
    const chunk = tokens.slice(i, i + MAX_PER_REQUEST);
    const messages = chunk.map((to) => ({
      to,
      title,
      body,
      data,
      sound: "default",
      channelId: "comments", // Android channel created by the app
    }));

    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(messages),
      });
      if (!res.ok) {
        console.error("Expo push HTTP", res.status, await res.text());
        continue;
      }

      // Drop tokens Expo says are dead (app uninstalled, etc.).
      const json = await res.json();
      const dead = [];
      (json.data ?? []).forEach((ticket, idx) => {
        if (
          ticket.status === "error" &&
          ticket.details?.error === "DeviceNotRegistered"
        )
          dead.push(chunk[idx]);
      });
      if (dead.length)
        await pool.query(`DELETE FROM push_tokens WHERE token = ANY($1)`, [dead]);
    } catch (err) {
      console.error("Expo push failed:", err);
    }
  }
}
