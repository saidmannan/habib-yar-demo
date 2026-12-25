const encoder = new TextEncoder();

function decodeKey(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("PATIENT_DATA_ENCRYPTION_KEY is not configured");
  }
  const raw = value.trim();
  let bytes;
  if (/^[a-f0-9]{64}$/i.test(raw)) {
    bytes = Uint8Array.from(raw.match(/.{2}/g), pair => parseInt(pair, 16));
  } else {
    const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
    let binary;
    try {
      binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
    } catch {
      throw new Error("PATIENT_DATA_ENCRYPTION_KEY must be 32-byte hex or base64");
    }
    bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  }
  if (bytes.length !== 32) {
    throw new Error("PATIENT_DATA_ENCRYPTION_KEY must decode to exactly 32 bytes");
  }
  return bytes;
}

function keyVersion(env) {
  const version = Number(env.PATIENT_DATA_KEY_VERSION || 1);
  if (!Number.isSafeInteger(version) || version < 1 || version > 65535) {
    throw new Error("PATIENT_DATA_KEY_VERSION must be an integer from 1 to 65535");
  }
  return version;
}

function associatedData(context, version) {
  for (const field of ["organizationId", "recordId", "purpose"]) {
    if (typeof context?.[field] !== "string" || !context[field] || context[field].length > 200) {
      throw new Error("Encryption context is incomplete");
    }
  }
  return encoder.encode(["MAHYA", "AES-GCM", "1", version, context.organizationId, context.recordId, context.purpose].join("|"));
}

async function importedKey(env, usages) {
  const raw = decodeKey(env.PATIENT_DATA_ENCRYPTION_KEY);
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, usages);
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error("Encrypted payload is malformed");
  }
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export async function encryptPatientPayload(payload, env, context) {
  const version = keyVersion(env);
  const key = await importedKey(env, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(payload));
  if (plaintext.length > 65536) throw new Error("Encrypted patient payload exceeds 64 KB");
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: associatedData(context, version), tagLength: 128 },
    key,
    plaintext
  );
  return JSON.stringify({
    alg: "A256GCM",
    v: version,
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(ciphertext))
  });
}

export async function decryptPatientPayload(envelopeText, env, context) {
  let envelope;
  try { envelope = JSON.parse(envelopeText); } catch { throw new Error("Encrypted payload is malformed"); }
  if (!envelope || envelope.alg !== "A256GCM" || !Number.isSafeInteger(envelope.v) || envelope.v < 1) {
    throw new Error("Encrypted payload format is unsupported");
  }
  const currentVersion = keyVersion(env);
  if (envelope.v !== currentVersion) {
    throw new Error("Encryption key version mismatch; key rotation is required before reading this record");
  }
  const iv = fromBase64(envelope.iv);
  if (iv.length !== 12) throw new Error("Encrypted payload IV is invalid");
  const ciphertext = fromBase64(envelope.data);
  const key = await importedKey(env, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: associatedData(context, envelope.v), tagLength: 128 },
    key,
    ciphertext
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}
