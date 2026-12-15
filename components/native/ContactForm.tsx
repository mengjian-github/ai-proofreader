"use client";

import { useState, type FormEvent } from "react";
import { Section } from "@/components/Layout";

export function ContactForm() {
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSending(true);
    setStatus("");
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.get("name"), email: data.get("email"), message: data.get("message"), path: window.location.pathname }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.stored) {
        setStatus(body.reply || "Your message was stored. We reply to the address you left.");
        form.reset();
      } else {
        setStatus(body.error || "The message could not be stored right now. Please try again.");
      }
    } catch {
      setStatus("The message could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form data-shipsite-contact onSubmit={submit} className="ap-contact-form">
      <div className="ap-field">
        <label htmlFor="contact-email">Your email, so we can reply</label>
        <input id="contact-email" type="email" name="email" required autoComplete="email" placeholder="you@university.edu" />
      </div>
      <div className="ap-field">
        <label htmlFor="contact-message">Your message</label>
        <textarea id="contact-message" name="message" required rows={7} placeholder="Tell us what happened, or what you need." />
      </div>
      <button type="submit" className="ss-primary" aria-busy={sending} disabled={sending}>
        {sending ? "Sending…" : "Send message"}
      </button>
      <p data-shipsite-status role="status" aria-live="polite" className="ap-contact-status">{status}</p>
    </form>
  );
}

export function ContactSection() {
  return (
    <Section id="contact-form" title="Write to us">
      <ContactForm />
    </Section>
  );
}
