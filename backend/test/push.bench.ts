/**
 * What one push costs, to size PUSH_BATCH_SIZE against the free plan's
 * 10 ms of CPU per call. Run with `npm run bench -w backend`.
 */
import { bench, describe } from "vitest";
import { b64urlEncode, encryptPayload, vapidAuthorization } from "../src/push/webpush";
import { vapidSecrets } from "./pushDevice";

const ua = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
const sub = {
  p256dh: b64urlEncode(new Uint8Array((await crypto.subtle.exportKey("raw", ua.publicKey)) as ArrayBuffer)),
  auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))),
};
const keys = await vapidSecrets();
const vapid = { publicKey: keys.VAPID_PUBLIC_KEY, privateKey: keys.VAPID_PRIVATE_KEY, subject: "https://example.com" };
const payload = new TextEncoder().encode(JSON.stringify({ title: "Marco cerca 2 giocatori", body: "al bar · Poli. Ci sei?", tag: "x", url: "/lfg/x" }));

describe("one push", () => {
  bench("encrypt the payload", async () => {
    await encryptPayload(new Uint8Array(payload), sub);
  });
  bench("sign VAPID", async () => {
    await vapidAuthorization("https://fcm.googleapis.com/fcm/send/x", vapid);
  });
});
