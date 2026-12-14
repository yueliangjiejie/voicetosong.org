"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { PageViewBeacon } from "@/components/native/PageViewBeacon";
import { AppHook } from "@/components/native/AppHook";
import { AccountArea } from "@/components/AccountArea";
import type { SiteConfig } from "@/lib/site-config";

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
  const nav = config.nav ?? [];
  const navGroups = config.navGroups ?? [];
  const logo = config.brandLogo ?? null;

  const isCurrent = (href: string) =>
    href === "/" ? current === "/" : current === href || current.startsWith(href);

  return (
    <header className="site-header">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <PageViewBeacon />
      <div className="shell header-inner">
        <Link href="/" className="brand" aria-label={config.brandName ?? "Home"}>
          {logo ? (
            <img className="brand-logo" src={logo} alt="" width={30} height={30} />
          ) : (
            <svg
              className="brand-mark"
              viewBox="0 0 32 32"
              width={30}
              height={30}
              aria-hidden="true"
            >
              <rect
                x="1"
                y="1"
                width="30"
                height="30"
                rx="9"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M8 18v-3M12 21v-9M16 23V9M20 19v-5M24 16v-1"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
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

        <nav
          id="site-nav"
          className="site-nav"
          data-open={open ? "true" : "false"}
          aria-label="Primary"
        >
          {nav.map((item) => {
            const group = navGroups.find((entry) => entry.label === item.label);
            return group ? (
              <details className="nav-dropdown" key={item.label} onKeyDown={(event) => {
                if (event.key === "Escape") event.currentTarget.removeAttribute("open");
              }}>
                <summary className="nav-link" aria-current={group.items.some((entry) => isCurrent(entry.href)) ? "page" : undefined}>
                  {group.label}<span className="nav-chevron" aria-hidden="true" />
                </summary>
                <div className="nav-dropdown-panel">
                  {group.items.map((entry) => (
                    <Link key={entry.href} href={entry.href} aria-current={isCurrent(entry.href) ? "page" : undefined}
                      onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); setOpen(false); }}>
                      {entry.label}
                    </Link>
                  ))}
                </div>
              </details>
            ) : (
              <Link
                key={item.href + item.label}
                href={item.href}
                className="nav-link"
                aria-current={isCurrent(item.href) ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                {item.label}
              </Link>
            );
          })}
          <a className="nav-link" href="/music-gift/" aria-current={isCurrent("/music-gift/") ? "page" : undefined}>Music Gift</a>
          <Link className="btn btn--secondary nav-cta" href="/#take">
            Start free
          </Link>
        </nav>

        <AccountArea />
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config?: SiteConfig }) {
  const groups = config && config.footerGroups ? config.footerGroups : [];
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
            <div className="footer-group" key={group.title}>
              <h2 className="footer-heading">{group.title}</h2>
              <ul>
                {group.links.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href}>{item.label}</Link>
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
          {config?.contactEmail ? (
            <p className="footer-contact">
              Contact: <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
            </p>
          ) : null}
          <p className="footer-updated">
            Pricing, terms and pages last updated{" "}
            <time dateTime="2026-11-30">30 November 2026</time>
          </p>
          <p>
            Built by <a href="https://tanlulu.com/">Tanlulu</a> · Made with{" "}
            <a href="https://shipsite.ai" rel="noopener">ShipSite.ai</a>
          </p>
        </div>
        <div className="footer-apphook">
          <AppHook variant="footer" />
        </div>
      </div>
    </footer>
  );
}
