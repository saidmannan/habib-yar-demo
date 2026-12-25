import test from "node:test";
import assert from "node:assert/strict";
import { encryptPatientPayload, decryptPatientPayload } from "../mahya-crypto.js";

const key = "0123456789abcdef".repeat(4);
const env = { PATIENT_DATA_ENCRYPTION_KEY: key, PATIENT_DATA_KEY_VERSION: "1" };
const context = { organizationId: "clinic-a", recordId: "patient-1", purpose: "patient_identity" };

test("encrypts data without storing plaintext and decrypts it with the same context", async () => {
  const input = { fullName: "Test Patient", phone: "0000000000" };
  const encrypted = await encryptPatientPayload(input, env, context);
  assert.equal(encrypted.includes("Test Patient"), false);
  assert.deepEqual(await decryptPatientPayload(encrypted, env, context), input);
});

test("uses a fresh IV for every encryption", async () => {
  const a = await encryptPatientPayload({ name: "Same" }, env, context);
  const b = await encryptPatientPayload({ name: "Same" }, env, context);
  assert.notEqual(JSON.parse(a).iv, JSON.parse(b).iv);
  assert.notEqual(a, b);
});

test("rejects decryption under a different organization, record, or purpose", async () => {
  const encrypted = await encryptPatientPayload({ note: "private" }, env, context);
  await assert.rejects(() => decryptPatientPayload(encrypted, env, { ...context, organizationId: "clinic-b" }));
  await assert.rejects(() => decryptPatientPayload(encrypted, env, { ...context, recordId: "patient-2" }));
  await assert.rejects(() => decryptPatientPayload(encrypted, env, { ...context, purpose: "clinical_record" }));
});

test("fails closed when the key is absent or not 32 bytes", async () => {
  await assert.rejects(() => encryptPatientPayload({ name: "x" }, {}, context), /not configured/);
  await assert.rejects(() => encryptPatientPayload({ name: "x" }, { PATIENT_DATA_ENCRYPTION_KEY: "short" }, context), /32-byte/);
});

test("rejects a mismatched key version", async () => {
  const encrypted = await encryptPatientPayload({ note: "private" }, env, context);
  await assert.rejects(
    () => decryptPatientPayload(encrypted, { ...env, PATIENT_DATA_KEY_VERSION: "2" }, context),
    /version mismatch/
  );
});

test("rejects oversized plaintext", async () => {
  await assert.rejects(() => encryptPatientPayload({ text: "x".repeat(70000) }, env, context), /64 KB/);
});
