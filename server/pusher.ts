import { createHash, createHmac } from "node:crypto";

export const PUSHER_PRIVATE_CHANNEL = "private-crm-edu";

export function getPusherPublicConfig(): {
  enabled: boolean;
  key: string | null;
  cluster: string | null;
  channel: string;
} {
  const appId = process.env.PUSHER_APP_ID?.trim();
  const key = process.env.PUSHER_KEY?.trim();
  const secret = process.env.PUSHER_SECRET?.trim();
  const cluster = process.env.PUSHER_CLUSTER?.trim();

  if (!appId || !key || !secret || !cluster) {
    return {
      enabled: false,
      key: null,
      cluster: null,
      channel: PUSHER_PRIVATE_CHANNEL,
    };
  }

  return { enabled: true, key, cluster, channel: PUSHER_PRIVATE_CHANNEL };
}

export function signPusherChannelAuth(
  socketId: string,
  channelName: string,
): string | null {
  const key = process.env.PUSHER_KEY?.trim();
  const secret = process.env.PUSHER_SECRET?.trim();
  if (!key || !secret) return null;

  const stringToSign = `${socketId}:${channelName}`;
  const signature = createHmac("sha256", secret)
    .update(stringToSign, "utf8")
    .digest("hex");
  return `${key}:${signature}`;
}

export async function triggerPusherEvent(
  channel: string,
  eventName: string,
  data: Record<string, unknown>,
): Promise<void> {
  const appId = process.env.PUSHER_APP_ID?.trim();
  const key = process.env.PUSHER_KEY?.trim();
  const secret = process.env.PUSHER_SECRET?.trim();
  const cluster = process.env.PUSHER_CLUSTER?.trim();

  if (!appId || !key || !secret || !cluster) {
    return;
  }

  try {
    const body = JSON.stringify({
      name: eventName,
      channels: [channel],
      data: JSON.stringify(data),
    });

    const bodyMd5 = createHash("md5").update(body, "utf8").digest("hex");
    const authTimestamp = String(Math.floor(Date.now() / 1000));
    const path = `/apps/${appId}/events`;
    const queryString = `auth_key=${key}&auth_timestamp=${authTimestamp}&auth_version=1.0&body_md5=${bodyMd5}`;
    const stringToSign = `POST\n${path}\n${queryString}`;
    const authSignature = createHmac("sha256", secret)
      .update(stringToSign, "utf8")
      .digest("hex");

    const url = `https://api-${cluster}.pusher.com${path}?${queryString}&auth_signature=${authSignature}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) {
      console.warn("[Pusher Trigger Failed]", res.status, await res.text());
    }
  } catch (err) {
    console.warn("[Pusher Trigger Error]", err);
  }
}
