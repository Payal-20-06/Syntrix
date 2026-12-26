"use client";

import { GoogleOAuthProvider } from "@react-oauth/google";
import App from "../App";

const googleClientId = (
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || ""
).trim();

export function SyntrixClientRoot() {
  if (googleClientId) {
    return (
      <GoogleOAuthProvider clientId={googleClientId}>
        <App googleClientIdConfigured={true} />
      </GoogleOAuthProvider>
    );
  }
  return <App googleClientIdConfigured={false} />;
}
