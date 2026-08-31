// Type-level proof that one client accepts all three auth styles.
import { FernDemoApiClient } from "./Client.js";

// 1. OAuth client credentials — the SDK fetches + refreshes the token itself.
new FernDemoApiClient({
    oAuthClientCredentials: { clientId: "id", clientSecret: "secret" },
});

// 2. A token obtained elsewhere (e.g. an authorization-code flow).
new FernDemoApiClient({
    bearerToken: { token: "eyJ..." },
});

// 3. The custom header.
new FernDemoApiClient({
    customHeader: { apiSession: "sess_123" },
});
