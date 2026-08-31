// Per-endpoint auth: one client is configured with every credential it may need,
// and RoutingAuthProvider picks the scheme each endpoint's `security` requires.
import { FernDemoApiClient } from "./Client.js";

const client = new FernDemoApiClient({
    oAuth2: { clientId: "id", clientSecret: "secret" },
    customHeader: { apiSession: "sess_123" },
});

// security: [{ OAuth2: ["read:users"] }] -> OAuthAuthProvider
void client.jobs.startJob;

// security: [{ CustomHeader: [] }] -> HeaderAuthProvider
void client.users.getSession;

// security: [] -> no auth headers
void client.health.getHealth;
