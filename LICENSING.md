# Software licensing and activation plan

## Current status

The public Habib Yar assistant is an evaluation build. This document records the intended commercial licensing model; it does not claim that online license-key enforcement is already active.

## Ownership and scope

The project owner may license only original code and materials for which they hold the necessary rights. Third-party libraries, AI models, hosting services, fonts, APIs, and clinic-owned names, logos, medical content, and contact information remain subject to their respective owners' rights and terms.

The repository's `LICENSE` file sets the evaluation-use restrictions. A production customer must receive a separate written agreement before commercial deployment.

## Customer license model

Each customer license should specify:
- legal customer name and authorized organization;
- product and deployment/environment identifier;
- permitted domains and number of deployments;
- enabled modules and usage limits;
- start date, expiry date, and renewal terms;
- support, maintenance, data-processing, and service-level terms;
- fees and payment terms;
- suspension, termination, and data-export arrangements.

## Activation architecture — not yet enabled

A secure activation service should be implemented before selling production licenses:
1. Keep license records in a private Cloudflare KV or D1 binding, never in public frontend code or the Git repository.
2. Issue high-entropy license keys and store only a cryptographic hash of each key.
3. Validate keys on the server for customer, deployment, status, expiry, and permitted modules.
4. Provide an authenticated owner-only process to issue, renew, suspend, and revoke licenses.
5. Cache validation briefly and define a safe grace period for temporary network outages.
6. Never put a master key, signing secret, or administrative token in browser JavaScript or public source.
7. Log activation events without collecting unnecessary personal or patient information.

## Required before activation is switched on

- Create and bind a private Cloudflare KV/D1 namespace.
- Add server-side secrets through Cloudflare settings.
- Decide how the owner authenticates to the license-management endpoint.
- Agree on customer, domain, deployment, term, and usage rules.
- Test valid, expired, revoked, copied, and offline scenarios.

Until those steps are complete, no customer should be told that license-key protection is active. The current public demonstration remains accessible for evaluation and is not protected by per-customer activation.

## Implemented activation endpoints

The Worker now contains the following server-side routes:
- `POST /api/license/issue`: owner-only issuance. Requires `Authorization: Bearer <LICENSE_ADMIN_SECRET>`. JSON body: `{"customer":"Customer name","allowedHosts":["customer.example.com"],"days":365}`. The raw key is returned once; deliver it privately to the customer.
- `POST /api/license/activate`: customer submits `{"key":"..." }`; the server validates the key and domain, then returns a signed short-lived token.
- `GET /api/license/check`: validates the signed token and current license status.
- When enforcement is enabled, `POST /api/chat` rejects missing, invalid, expired, revoked, or wrong-domain tokens.

The browser stores only the signed activation token in local storage. The raw key is not stored by the server; only its SHA-256 hash is stored in KV. Tokens are HMAC-signed and expire within 24 hours or at the license expiry, whichever comes first. Each chat request re-checks the license record in KV, so suspending a record takes effect immediately.

## Cloudflare setup required before commercial activation

1. In the Cloudflare Worker, create a KV namespace (for example, `CUSTOMER_LICENSES`) and bind it with the exact variable name `LICENSES`.
2. Add Worker secret `LICENSE_ADMIN_SECRET` with a long random value. Keep it private.
3. Add Worker secret `LICENSE_SIGNING_SECRET` with a different long random value. Keep it private.
4. Add Worker variable `ENFORCE_LICENSE` with value `true` only on a customer deployment that must require activation. Leave it unset for the current public evaluation demo.
5. Deploy the Worker after these settings are saved.
6. Issue a customer key by sending an authenticated POST request to that customer's Worker at `/api/license/issue`, with the JSON body shown above. Save and deliver the returned key securely; it is shown only once.

Example request (run from a trusted terminal, never paste the secret into public code or a browser page):

```sh
curl -X POST "https://customer.example.com/api/license/issue" \
  -H "Authorization: Bearer $LICENSE_ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"customer":"Example Clinic","allowedHosts":["customer.example.com"],"days":365}'
```

## Current limitations

- The Worker code and customer activation screen are committed, but activation is not live until the private KV binding and two secrets are configured in Cloudflare.
- No production customer key has been issued yet.
- The current demo remains open because enforcement is intentionally off; do not describe the demo as protected by an active customer license.
- The current owner-only issuance endpoint is protected by a bearer secret. A separate authenticated owner dashboard, audit history, automated billing, and multi-seat management are future enhancements.
