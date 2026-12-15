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
