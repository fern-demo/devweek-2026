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

Regenerate with:

```bash
fern generate --group ts-sdk-default --local
fern generate --group ts-sdk-oauth --local
fern generate --group ts-sdk-multi --local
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
      - OAuthClientCredentials
      - BearerToken
      - CustomHeader
```

Every scheme listed must also exist in the spec's `securitySchemes` and `security` array. The generated
client accepts all three, each namespaced by scheme:

```ts
new FernDemoApiClient({ oAuthClientCredentials: { clientId, clientSecret } });
new FernDemoApiClient({ bearerToken: { token } });
new FernDemoApiClient({ customHeader: { apiSession } });
```

`sdks/typescript-multi/authOptionsCheck.ts` type-checks all three constructions.
`AnyAuthProvider.getAuthRequest` tries each configured provider in declaration order and uses the first
one that produces headers, so credentials can also come from the environment variables named in
`generators.yml` (`DEMO_CLIENT_ID`/`DEMO_CLIENT_SECRET`, `DEMO_TOKEN`, `DEMO_API_SESSION`).

Interactive `authorization_code` (with PKCE) and `device_code` flows are supported by Fern's
[CLI generator](https://buildwithfern.com/learn/cli-generator/authentication) for `<bin> auth login`,
not by the SDK generators.
