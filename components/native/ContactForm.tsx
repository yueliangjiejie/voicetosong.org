"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { uiStringsFor } from "@/lib/ui-strings";
import { siteConfig } from "@/lib/site-config";

/**
 * The contact form contract: a form marked data-shipsite-contact with a
 * message textarea, a reply-email input, a submit button and a live status
 * line. The site's Worker stores the message in D1 and the status line says
 * whether it was stored.
 */
export default function ContactForm() {
  const strings = uiStringsFor("en");
  const [status, setStatus] = useState(strings.contactStatusIdle);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    if (message.length < 2) {
      setOk(false);
      setStatus(strings.contactStatusEmpty);
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setOk(false);
      setStatus(strings.contactStatusBadEmail);
      return;
    }
    setBusy(true);
    setOk(false);
    setStatus(strings.contactSending);
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, message, path: window.location.pathname }),
        signal: AbortSignal.timeout(15000),
      });
      const out = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; id?: string } | null;
      if (res.ok && out && out.ok === true && typeof out.id === "string") {
        setOk(true);
        setStatus(`${strings.contactStatusOk} Reference: ${out.id}`);
        form.reset();
      } else {
        setOk(false);
        setStatus(
          out?.error === "invalid_email"
            ? strings.contactStatusBadEmail
            : `${strings.contactStatusFail} You can also write to ${siteConfig.contactEmail}.`,
        );
      }
    } catch {
      setOk(false);
      setStatus(`${strings.contactStatusFail} You can also write to ${siteConfig.contactEmail}.`);
    }
    setBusy(false);
  }

  return (
    <form className="contact-form" data-shipsite-contact aria-label={strings.contactSend} onSubmit={submit} noValidate>
      <label className="field">
        <span className="field-label">
          {strings.contactName} <span className="field-hint">({strings.contactOptional})</span>
        </span>
        <input type="text" name="name" autoComplete="name" />
      </label>
      <label className="field">
        <span className="field-label">{strings.contactEmail}</span>
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <label className="field">
        <span className="field-label">{strings.contactMessage}</span>
        <textarea name="message" rows={6} minLength={2} maxLength={4000} required />
      </label>
      <button type="submit" className="btn btn--primary" disabled={busy}>
        {busy ? strings.contactSending : strings.contactSend}
      </button>
      <p className="form-status" data-shipsite-status role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}
