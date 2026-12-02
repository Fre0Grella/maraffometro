/**
 * A phone that receives Web Push in tests: real keys, so the Worker's
 * encryption runs for real, and a stand-in for `fetch` that delivers to it.
 */
import { vi } from "vitest";
import { b64urlEncode, ecdh } from "../src/push/webpush";

export const utf8 = (s: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(s));

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, n: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, n * 8));
}

/** What a browser does with an aes128gcm push body (RFC 8291), written from the receiving side. */
export async function decryptPayload(
  body: Uint8Array<ArrayBuffer>,
  uaPublic: Uint8Array<ArrayBuffer>,
  uaPrivate: CryptoKey,
  auth: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits(ecdh(asKey), uaPrivate, 256));
  const ikm = await hkdf(auth, secret, new Uint8Array([...utf8("WebPush: info\0"), ...uaPublic, ...asPublic]), 32);
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, body.slice(21 + idlen)));
  if (plain.at(-1) !== 2) throw new Error("not a last-record delimiter");
  return new TextDecoder().decode(plain.slice(0, -1));
}

export interface Received {
  title: string;
  body: string;
  tag: string;
  url: string;
  headers: Record<string, string>;
}

export class Device {
  readonly received: Received[] = [];
  /** The push service answers this instead of 201: 410 is a dead subscription. */
  status = 201;

  private constructor(
    readonly endpoint: string,
    readonly p256dh: string,
    readonly auth: string,
    private readonly publicRaw: Uint8Array<ArrayBuffer>,
    private readonly privateKey: CryptoKey,
    private readonly authRaw: Uint8Array<ArrayBuffer>,
  ) {}

  static async create(name: string): Promise<Device> {
    const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const publicRaw = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
    const auth = crypto.getRandomValues(new Uint8Array(16));
    return new Device(`https://push.example/${name}-${crypto.randomUUID()}`, b64urlEncode(publicRaw), b64urlEncode(auth), publicRaw, pair.privateKey, auth);
  }

  /** The body `PUT /push/subscription` takes. */
  get subscription() {
    return { endpoint: this.endpoint, keys: { p256dh: this.p256dh, auth: this.auth } };
  }

  get titles(): string[] {
    return this.received.map((r) => r.title);
  }

  async deliver(body: Uint8Array<ArrayBuffer>, headers: Record<string, string>): Promise<void> {
    const message = JSON.parse(await decryptPayload(body, this.publicRaw, this.privateKey, this.authRaw));
    this.received.push({ ...message, headers });
  }
}

/** Routes the Worker's pushes to `devices`; anything else is a test bug. */
export function stubPushService(devices: Device[]): void {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const device = devices.find((d) => d.endpoint === url);
    if (!device) throw new Error(`unexpected fetch ${url}`);
    if (device.status === 201) {
      await device.deliver(new Uint8Array(init.body as Uint8Array), init.headers as Record<string, string>);
    }
    return new Response(null, { status: device.status });
  });
}

/** A VAPID key pair, as the Worker's secrets hold it. */
export async function vapidSecrets(): Promise<{ VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"])) as CryptoKeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const { d } = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  return { VAPID_PUBLIC_KEY: b64urlEncode(raw), VAPID_PRIVATE_KEY: d! };
}
