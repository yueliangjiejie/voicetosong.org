"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { SiteConfig } from "@/lib/site-config";

type NavItem = { label?: string; title?: string; href?: string; path?: string };
type FooterGroup = { heading?: string; title?: string; links?: NavItem[] };

function labelOf(item: NavItem): string {
  return String(item.label ?? item.title ?? "");
}
function hrefOf(item: NavItem): string {
  return String(item.href ?? item.path ?? "/");
}
function logoSrc(logo: SiteConfig["brandLogo"]): string | null {
  if (!logo) return null;
  if (typeof logo === "string") return logo;
  const src = (logo as { src?: string }).src;
  return src ? String(src) : null;
}

export function SiteHeader({
  config,
  currentPath,
}: {
  config: SiteConfig;
  currentPath?: string;
}) {
  const pathname = usePathname();
  const current = currentPath ?? pathname ?? "/";
  const [open, setOpen] = useState(false);
  const nav = (config.nav ?? []) as unknown as NavItem[];
  const logo = logoSrc(config.brandLogo);

  const isCurrent = (href: string) =>
    href === "/" ? current === "/" : current === href || current.startsWith(href);

  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link href="/" className="brand" aria-label={config.brandName ?? "Home"}>
          {logo ? (
            <img className="brand-logo" src={logo} alt="" width={30} height={30} />
          ) : (
            <svg className="brand-mark" viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
              <rect x="1" y="1" width="30" height="30" rx="9" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M8 18v-3M12 21v-9M16 23V9M20 19v-5M24 16v-1" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          )}
          <span className="brand-name">{config.brandName ?? "Voicetosong"}</span>
        </Link>

        <button
          type="button"
          className="menu-toggle"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="menu-bars" aria-hidden="true">
            <i />
            <i />
          </span>
          {open ? "Close" : "Menu"}
        </button>

        <nav id="site-nav" className="site-nav" data-open={open ? "true" : "false"} aria-label="Primary">
          {nav.map((item) => {
            const href = hrefOf(item);
            return (
              <Link
                key={href + labelOf(item)}
                href={href}
                className="nav-link"
                aria-current={isCurrent(href) ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                {labelOf(item)}
              </Link>
            );
          })}
          <a className="nav-signin" href="/api/auth/google/start" data-shipsite-google-login>
            Sign in
          </a>
          <Link className="btn btn--primary nav-cta" href="/#take">
            Make a song
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config?: SiteConfig }) {
  const groups = ((config?.footerGroups ?? []) as unknown as FooterGroup[]).filter(
    (g) => (g.links ?? []).length > 0,
  );
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div className="footer-brand">
          <Link href="/" className="brand">
            <span className="brand-name">{config?.brandName ?? "Voicetosong"}</span>
          </Link>
          <p className="footer-note">
            {config?.footerNote ??
              "Turn a voice recording into a song, and keep the words you sang."}
          </p>
        </div>
        <nav className="footer-groups" aria-label="Footer">
          {groups.map((group) => (
            <div className="footer-group" key={group.heading ?? group.title ?? "group"}>
              <h2 className="footer-heading">{group.heading ?? group.title}</h2>
              <ul>
                {(group.links ?? []).map((item) => (
                  <li key={hrefOf(item)}>
                    <Link href={hrefOf(item)}>{labelOf(item)}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="footer-small">
          <p>
            © {new Date().getFullYear()} {config?.brandName ?? "Voicetosong"}. Songs are made
            from your own voice; keep the rights you record with.
          </p>
          <p>
            Built on <a href="https://shipsite.ai">ShipSite</a>
          </p>
        </div>
      </div>
    </footer>
  );
}
