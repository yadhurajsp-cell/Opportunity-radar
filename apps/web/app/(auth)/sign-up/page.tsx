import { Suspense } from "react";
import { env } from "@/lib/env";
import { googleCredentials } from "@/lib/deployment-checks";
import { SignUpForm } from "@/components/auth/sign-up-form";

// A server component, so the Google button appears only when the server really has credentials.
// A button that leads nowhere is worse than no button.
//
// Rendered per request, not prerendered at build time: otherwise whether Google is configured
// would be frozen into the page when it was built, and adding the credentials later would
// change nothing until the next build — which looks exactly like the feature being broken.
export const dynamic = "force-dynamic";
export default function Page() {
  const google = Boolean(googleCredentials(env));
  return (
    <Suspense>
      <SignUpForm google={google} />
    </Suspense>
  );
}
