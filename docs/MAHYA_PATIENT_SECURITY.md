# MAHYA patient-data security gate

## Status

The organization schema migrations have been applied to the dedicated test D1 database. The patient API and encryption implementation currently live on `feature/organization-accounts-rbac`; they are not a declaration that the system is ready for real patient information.

**Never enter real patient information until all items in the release gate below are completed and independently tested.** The public demo and production worker must not receive the test bootstrap secret, test encryption key, or test patient data.

## Application-layer encryption

- `mahya-crypto.js` encrypts patient identity, encounter complaints, clinical records, and sensitive timeline payloads with AES-256-GCM.
- Each encryption uses a fresh 96-bit random IV and a 128-bit authentication tag.
- Authenticated additional data binds ciphertext to the organization ID, record ID, payload purpose, and key version. Copying ciphertext to another tenant or record causes decryption to fail.
- Plaintext is not written to D1 by the patient API. The API fails closed when its key is absent.
- Payloads are limited to 64 KiB per encrypted field.
- The key is never stored in D1 or in source control.

## Isolated preview Worker setup

Create a separate Worker named `mahya-preview` in the Cloudflare dashboard before running the deployment workflow. This lets the deployment API token be scoped to that single existing Worker with the Workers Editor role, instead of granting broad Workers Admin permission merely to create it. Do not reuse the public `habib-yar-demo` Worker for this preview.

## Required Cloudflare secrets (isolated test Worker only)

Before the one-time owner bootstrap, set a strong random Worker secret named `ORG_BOOTSTRAP_SECRET` on the isolated `mahya-preview` Worker. The bootstrap page is `/org-bootstrap`; it is hidden unless that secret exists. After the first owner account is created, keep the bootstrap secret private and do not share it.

Set a random 32-byte key as a Worker secret named `PATIENT_DATA_ENCRYPTION_KEY` in the **isolated `mahya-preview` Worker only**. The accepted value is exactly 64 hexadecimal characters (32 bytes). The preview Worker configuration already sets `PATIENT_DATA_KEY_VERSION=1` as a non-secret variable. Do not paste the key into GitHub, chat, source files, or screenshots. Keep a protected offline backup; losing the key makes encrypted records unreadable.

The current implementation supports one active key version. It intentionally refuses to decrypt a record whose key version differs from the configured version. A formal key-rotation and recovery procedure must be implemented and tested before any production deployment.

## Patient API routes

All routes require an authenticated organization session. The owner/general-manager readiness endpoint `GET /api/org/security/health` reports whether the encryption secret is configured without revealing it. Patient-data routes require the secret and fail closed when it is absent:

- `POST /api/org/patients`: register a patient; restricted to the reception department.
- `GET /api/org/patients`: list only patients visible to the signed-in department or explicitly granted to that user.
- `GET /api/org/patients/:patientId`: read patient identity and encounters visible to the department or through a valid grant.
- `POST /api/org/patients/:patientId/encounters`: create a visit; reception routes it to doctors by default, while doctors can create a visit in their own department.
- `GET|POST /api/org/encounters/:encounterId/records`: read or create encrypted clinical records, restricted by assigned department and allowed record types.
- `POST /api/org/encounters/:encounterId/tasks`: doctors can route an encrypted request to laboratory, radiology, pharmacy, or finance.
- `GET /api/org/tasks`: department managers can view requests addressed to their department.
- `POST /api/org/tasks/:taskId/status`: the receiving department can accept, start, complete, or reject a request.
- `POST /api/org/patients/:patientId/grants`: owner-only, reason-required, time-limited exceptional access (maximum 24 hours).
- `DELETE /api/org/patients/:patientId/grants/:grantId`: owner-only grant revocation.

Patient reads, record reads, writes, grants, and revocations write audit entries. Patient lifecycle changes also create timeline events. The database's composite organization foreign keys provide a second tenant-isolation layer.

## Release gate before real data

1. Configure the test-only encryption secret and confirm missing-key requests return 503.
2. Run automated encryption and syntax checks.
3. Add integration tests using synthetic records for tenant isolation, role restrictions, grant expiry/revocation, CSRF/origin checks, and audit completeness.
4. Complete the user interface and workflow handoffs for reception, doctors, laboratory, radiology, pharmacy, and finance.
5. Implement key rotation, backup, restore, retention, deletion, and incident-response procedures.
6. Perform an independent security review and verify production/test bindings are isolated.
7. Obtain the hospital's written approval and data-handling requirements before any real patient data is entered.

## Organization account administration

The owner can create, disable, and reset general-manager accounts. The owner and general managers can create, disable, reset, and reassign department-manager accounts. Reassignment revokes existing sessions so the user must sign in again under the new department scope.

## Known limitations

This is an initial backend foundation, not a complete hospital information system. It now includes a basic encrypted interdepartment task queue and a first patient workspace for reception and clinical departments. It does not yet provide prescription approval and controlled pharmacy dispensing, billing/payment reconciliation, attachment storage, signed/finalized notes, patient merge, advanced search, consent handling, or complete department-specific interfaces. The UI and integration tests must be completed before a live pilot.
