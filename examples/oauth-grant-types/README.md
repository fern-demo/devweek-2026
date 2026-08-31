# OAuth grant types in generated SDKs

Answers the question: *my authorization service supports `client_credentials`, `authorization_code`, and
`refresh_token` — which one does the generated SDK use, and can I control it?*

`fern/openapi.yml` is a minimal spec whose `oauth2` security scheme declares **both** the
`clientCredentials` and `authorizationCode` flows, and whose `POST /oauth/token` endpoint accepts all
three `grant_type` values.

`fern/generators.yml` generates the same spec three times:

| Group | Config | Generated auth |
|---|---|---|
| `ts-sdk-default` | nothing beyond the spec | `auth/BearerAuthProvider.ts` — caller supplies `token` |
| `ts-sdk-oauth` | `auth-schemes` with `scheme: oauth`, `type: client-credentials` | `auth/OAuthAuthProvider.ts` — SDK calls the token endpoint itself |
| `ts-sdk-multi` | `api.auth.any` listing three schemes | `AnyAuthProvider` over OAuth, bearer, and a custom header |
| `ts-sdk-endpoint-security` | `api.auth.endpoint-security: {}` | `RoutingAuthProvider` — each endpoint's own `security` selects the scheme |

Regenerate with:

```bash
fern generate --group ts-sdk-default --local
fern generate --group ts-sdk-oauth --local
fern generate --group ts-sdk-multi --local
fern generate --group ts-sdk-endpoint-security --local
```

## Default: the oauth2 scheme becomes bearer auth

Fern lowers an OpenAPI `oauth2` security scheme to bearer auth regardless of which flows the spec
declares, so no token-fetching code is generated. Whichever grant your app used to obtain the token is
irrelevant to the SDK:

```ts
const client = new FernDemoApiClient({ token: accessToken });
```

## Configured: OAuth client credentials

With the `auth-schemes` block, the SDK owns the token lifecycle. `OAuthAuthProvider` reads
`DEMO_CLIENT_ID` / `DEMO_CLIENT_SECRET` (or constructor arguments), calls `POST /oauth/token`, caches
the access token, and refreshes it two minutes before `expires_in` elapses:

```ts
// sdks/typescript-oauth/auth/OAuthAuthProvider.ts
const tokenResponse = await this.authClient.getToken({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "client_credentials",
});
```

`grant_type` is hard-coded to `client_credentials`: `client-credentials` is the only value `type:`
accepts for SDK generators. Declaring `authorizationCode` in the spec changes nothing here.

The same generated file also emits `OAuthTokenOverrideAuthProvider`, so a token obtained out of band —
including through an `authorization_code` browser flow — can still be handed to the client directly:

```ts
const client = new FernDemoApiClient({ token: tokenFromAuthorizationCodeFlow });
```

`refresh_token` is not a selectable grant type either. It is an optional `refresh-token` block on the
same OAuth scheme that renews a client-credentials token without re-sending credentials.

## Several auth options in one SDK

`ts-sdk-multi` declares three schemes and selects all of them with `any`:

```yaml
api:
  auth:
    any:
      - OAuth2
      - BearerToken
      - CustomHeader
```

Every scheme listed must also exist in the spec's `securitySchemes` and `security` array. The generated
client accepts all three, each namespaced by scheme:

```ts
new FernDemoApiClient({ oAuth2: { clientId, clientSecret } });
new FernDemoApiClient({ bearerToken: { token } });
new FernDemoApiClient({ customHeader: { apiSession } });
```

`sdks/typescript-multi/authOptionsCheck.ts` type-checks all three constructions.
`AnyAuthProvider.getAuthRequest` tries each configured provider in declaration order and uses the first
one that produces headers, so credentials can also come from the environment variables named in
`generators.yml` (`DEMO_CLIENT_ID`/`DEMO_CLIENT_SECRET`, `DEMO_TOKEN`, `DEMO_API_SESSION`).

Scheme names in `generators.yml` must match the spec's `securitySchemes` keys — the generated option
key and the endpoint-level routing key both come from that name.

## Per-endpoint auth

When only some endpoints accept a given scheme, keep the requirements in the spec on each operation's
`security` field and switch `generators.yml` to:

```yaml
api:
  auth:
    endpoint-security: {}
```

`auth-schemes` still declares *how* each scheme works (token endpoint, header name, env vars); the spec
decides *where* each one applies. From `fern/openapi.yml`:

```yaml
/jobs:      { post: { security: [ { OAuth2: [read:users] } ] } }   # client credentials only
/session:   { get:  { security: [ { CustomHeader: [] } ] } }        # custom header only
/health:    { get:  { security: [] } }                              # no auth
```

The generator emits `auth/RoutingAuthProvider.ts` plus the per-endpoint requirement:

```ts
// api/resources/jobs/client/Client.ts
const _metadata: core.EndpointMetadata = { security: [{ OAuth2: ["read:users"] }] };
// api/resources/users/client/Client.ts (getSession)
const _metadata: core.EndpointMetadata = { security: [{ CustomHeader: [] }] };
```

`RoutingAuthProvider` treats the list as OR and each entry's keys as AND, uses the first requirement it
has credentials for, sends no auth when the list is empty, and throws naming the missing scheme when
nothing satisfies the endpoint. Configure one client with everything it may need:

```ts
const client = new FernDemoApiClient({
    oAuth2: { clientId, clientSecret },
    customHeader: { apiSession },
});
```

`sdks/typescript-endpoint-security/authRoutingCheck.ts` type-checks this.

One caveat observed with CLI 5.109.1 and `fern-typescript-sdk` 3.88.3: under `endpoint-security`, an
operation with no `security` of its own generated `security: undefined` (no auth) instead of inheriting
the spec's top-level `security` — see `getCurrentUser` in the generated output. Declare `security`
explicitly on every operation.

Interactive `authorization_code` (with PKCE) and `device_code` flows are supported by Fern's
[CLI generator](https://buildwithfern.com/learn/cli-generator/authentication) for `<bin> auth login`,
not by the SDK generators.
