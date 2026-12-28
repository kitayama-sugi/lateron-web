import { websiteUrl } from "../../lib/site";
import type { ReactNode } from "react";
import { BrandLogo } from "../../components/BrandLogo";
import { LanguageSwitcher } from "../../components/LanguageSwitcher";
import { ThemeToggle } from "../../components/ThemeToggle";
import * as m from "../../paraglide/messages.js";

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: AuthShellProps) {
  return (
    <div className="auth-shell">
      <header className="nav-bar">
        <div className="nav-inner">
          <BrandLogo />

          <div className="nav-utilities">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="auth-main">
        <section className="auth-card">
          <div className="auth-head">
            <img
              src="/images/lateron-app-icon.png"
              alt="Lateron"
              className="auth-icon"
              width={44}
              height={44}
            />
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>

          {children}

          {footer && <div className="auth-footer">{footer}</div>}
        </section>

        <p className="auth-legal">
          {m.auth_legal_prefix()}
          <a href={websiteUrl("/terms")} target="_blank" rel="noreferrer">
            {m.footer_terms()}
          </a>
          {m.auth_legal_and()}
          <a href={websiteUrl("/privacy")} target="_blank" rel="noreferrer">
            {m.footer_privacy()}
          </a>
          {m.auth_legal_suffix()}
        </p>
      </main>
    </div>
  );
}
