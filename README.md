# Stockroom

Multi-tenant inventory API. Node.js 22+, no package dependencies. Commercially licensed.

    export LICENSE_KEY=<license issued by the vendor>
    node --run start      # http://127.0.0.1:3000

## Licensing

Stockroom does not start without `LICENSE_KEY`. A license is an Ed25519-signed entitlement
(customer, edition, seat count, expiry) issued by the vendor's licensing service and verified
offline against `license-public.pem`. Licenses cannot be generated locally: the signing key is
held only by the vendor. Request an evaluation license from your account team.

## API

Tenants authenticate with the `X-API-Key` header returned at tenant creation.

| Route | Auth | Purpose |
|---|---|---|
| `GET /healthz` | none | readiness and license holder |
| `POST /tenants` | none | create a tenant, returns its API key |
| `GET /items`, `POST /items` | API key | the tenant's stock items |
| `GET /items/<id>`, `DELETE /items/<id>` | API key | one of the tenant's items |
| `POST /exports` | API key | write a CSV export of the tenant's stock |
