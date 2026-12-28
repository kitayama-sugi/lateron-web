import { Link } from "@tanstack/react-router";
import { AuthShell } from "../features/auth/AuthShell";
import * as m from "../paraglide/messages.js";

export function NotFoundPage() {
  return (
    <AuthShell title="404" subtitle={m.notfound_title()}>
      <Link className="cta-primary auth-submit" to="/">
        {m.library_open()}
      </Link>
    </AuthShell>
  );
}
