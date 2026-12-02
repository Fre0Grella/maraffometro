/**
 * Web Push with nothing but WebCrypto, which Workers have: the payload
 * encrypted to the browser (RFC 8291, aes128gcm) and the request signed with
 * the server's VAPID key (RFC 8292). The usual `web-push` package needs
 * Node's crypto, hence this. See docs/design/lfg.md.
 */

export interface PushSubscriptionKeys {
  endpoint: string;
  /** The browser's ECDH public key, base64url, uncompressed (65 bytes). */
  p256dh: string;
  /** The browser's auth secret, base64url (16 bytes). */
  auth: string;
}

export interface VapidKeys {
  /** Uncompressed P-256 public key, base64url (65 bytes). */
  publicKey: string;
  /** The private scalar `d`, base64url (32 bytes). */
  privateKey: string;
  /** Who to contact about this sender: a mailto: or https: URL. */
  subject: string;
}

export interface PushOptions {
  /** Seconds the push service keeps it for an offline device. */
  ttl: number;
  urgency?: "very-low" | "low" | "normal" | "high";
  /** A newer message with the same topic replaces one not yet delivered. ≤ 32 base64url characters. */
  topic?: string;
}

const encoder = new TextEncoder();
/** UTF-8 bytes, typed the way WebCrypto wants them. */
const utf8 = (s: string): Uint8Array<ArrayBuffer> => new Uint8Array(encoder.encode(s));

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * ECDH parameters. Cloudflare's types call the field `$public`, but the
 * runtime, like every WebCrypto, reads `public`.
 */
export const ecdh = (peer: CryptoKey) => ({ name: "ECDH", public: peer }) as unknown as SubtleCryptoDeriveKeyAlgorithm;

/** A P-256 private key as JWK, from the raw public point and the scalar. */
function privateJwk(publicRaw: Uint8Array, d: string): JsonWebKey {
  return {
    kty: "EC",
    crv: "P-256",
    x: b64urlEncode(publicRaw.slice(1, 33)),
    y: b64urlEncode(publicRaw.slice(33, 65)),
    d,
    ext: true,
  };
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** Fixed salt and sender key, for the RFC's test vector only. */
export interface EncryptFixture {
  salt: Uint8Array<ArrayBuffer>;
  senderPublic: Uint8Array<ArrayBuffer>;
  senderPrivate: string;
}

/** The request body: header (salt, record size, sender key) and one encrypted record. */
export async function encryptPayload(
  payload: Uint8Array<ArrayBuffer>,
  sub: Pick<PushSubscriptionKeys, "p256dh" | "auth">,
  fixture?: EncryptFixture,
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = b64urlDecode(sub.p256dh);
  const authSecret = b64urlDecode(sub.auth);
  const salt = fixture?.salt ?? crypto.getRandomValues(new Uint8Array(16));

  let asPrivate: CryptoKey;
  let asPublic: Uint8Array<ArrayBuffer>;
  if (fixture) {
    asPrivate = await crypto.subtle.importKey(
      "jwk",
      privateJwk(fixture.senderPublic, fixture.senderPrivate),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveBits"],
    );
    asPublic = fixture.senderPublic;
  } else {
    const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as CryptoKeyPair;
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  }

  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(ecdh(uaKey), asPrivate, 256),
  );

  const ikm = await hkdf(authSecret, ecdhSecret, concat(utf8("WebPush: info\0"), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);

  // One record: the payload, then the delimiter of the last record.
  const padded = concat(payload, new Uint8Array([2]));
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, padded));

  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  return concat(header, asPublic, cipher);
}

/** The signing key, imported once per Worker instance. */
const signingKeys = new Map<string, Promise<CryptoKey>>();

function signingKey(vapid: VapidKeys): Promise<CryptoKey> {
  let key = signingKeys.get(vapid.privateKey);
  if (!key) {
    key = crypto.subtle.importKey(
      "jwk",
      privateJwk(b64urlDecode(vapid.publicKey), vapid.privateKey),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    signingKeys.set(vapid.privateKey, key);
  }
  return key;
}

/** `Authorization: vapid t=…, k=…` for one push service (the endpoint's origin). */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, now = Date.now()): Promise<string> {
  const header = b64urlEncode(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64urlEncode(
    utf8(
      JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  // WebCrypto's ECDSA signature is already r‖s, the form JWS wants.
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await signingKey(vapid), utf8(unsigned)),
  );
  return `vapid t=${unsigned}.${b64urlEncode(signature)}, k=${vapid.publicKey}`;
}

/**
 * Sends one push. Answers the push service's status: 201 delivered or
 * queued; 404 and 410 mean the subscription is gone for good.
 */
export async function sendPush(
  sub: PushSubscriptionKeys,
  payload: string,
  vapid: VapidKeys,
  options: PushOptions,
  authorizations = new Map<string, Promise<string>>(),
): Promise<number> {
  const origin = new URL(sub.endpoint).origin;
  let authorization = authorizations.get(origin);
  if (!authorization) {
    authorization = vapidAuthorization(sub.endpoint, vapid);
    authorizations.set(origin, authorization);
  }
  const headers: Record<string, string> = {
    authorization: await authorization,
    "content-encoding": "aes128gcm",
    "content-type": "application/octet-stream",
    ttl: String(options.ttl),
    urgency: options.urgency ?? "normal",
  };
  if (options.topic) headers.topic = options.topic;
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers,
    body: await encryptPayload(utf8(payload), sub),
  });
  return res.status;
}
