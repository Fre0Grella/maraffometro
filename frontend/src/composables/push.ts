/**
 * Push notifications on this device: whether they can work here, and
 * turning them on and off. Which compagnie may call is the player's setting
 * on the server (`lfgPush` per compagnia). See docs/design/lfg.md.
 */
import { ref } from "vue";
import { api, ApiError } from "@/api/client";
import { isIos, standalone } from "./pwa";

export type PushState =
  /** Not worked out yet: show nothing. */
  | "unknown"
  /** This browser has no Web Push. */
  | "unsupported"
  /** iPhone in Safari: only the installed app gets notifications. */
  | "install"
  /** The player refused the browser's permission; only the browser settings can undo it. */
  | "denied"
  /** This server has no push keys. */
  | "unavailable"
  | "off"
  | "on";

export const pushState = ref<PushState>("unknown");

const supported = () =>
  typeof navigator !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/**
 * The service worker's registration, if there is one. Not `ready`, which
 * never settles without a service worker (in development, say).
 */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  return (await (await registration())?.pushManager.getSubscription()) ?? null;
}

/** The subscription as `PUT /push/subscription` takes it. */
function asBody(sub: PushSubscription) {
  const json = sub.toJSON();
  return { endpoint: sub.endpoint, keys: { p256dh: json.keys!.p256dh!, auth: json.keys!.auth! } };
}

function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/**
 * Works out the state and, signed in with a subscription, tells the server
 * about it again: the browser may have renewed it, or someone else may have
 * signed in on this phone.
 */
export async function refreshPush(signedIn: boolean): Promise<void> {
  if (!supported() || !(await registration())) {
    pushState.value = isIos && !standalone.value ? "install" : "unsupported";
    return;
  }
  if (Notification.permission === "denied") {
    pushState.value = "denied";
    return;
  }
  const sub = await currentSubscription();
  pushState.value = sub && Notification.permission === "granted" ? "on" : "off";
  if (sub && signedIn) await api("/push/subscription", { method: "PUT", body: asBody(sub) }).catch(() => {});
}

/** Asks the browser's permission (call it from a tap) and subscribes this device. */
export async function enablePush(): Promise<void> {
  if (!supported()) return;
  if ((await Notification.requestPermission()) !== "granted") {
    pushState.value = Notification.permission === "denied" ? "denied" : "off";
    return;
  }
  let publicKey: string;
  try {
    ({ publicKey } = await api<{ publicKey: string }>("/push/key"));
  } catch (e) {
    if (e instanceof ApiError && e.code === "push_unavailable") {
      pushState.value = "unavailable";
      return;
    }
    throw e;
  }
  const reg = await registration();
  if (!reg) {
    pushState.value = "unsupported";
    return;
  }
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) }));
  await api("/push/subscription", { method: "PUT", body: asBody(sub) });
  pushState.value = "on";
}

/** Stops notifications on this device, on the server first while still signed in. */
export async function disablePush(): Promise<void> {
  if (!supported()) return;
  const sub = await currentSubscription();
  if (sub) {
    await api("/push/subscription", { method: "DELETE", body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe();
  }
  pushState.value = "off";
}
