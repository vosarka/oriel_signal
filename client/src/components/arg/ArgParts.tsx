import { Link } from "wouter";
import type { ReactNode } from "react";
import Layout from "@/components/Layout";
import { SignalPageShell } from "@/components/oriel-signal/OrielSignalDesign";
import { CLARITY_FLOOR, clarityFromNodes } from "@shared/arg/clarity";
import { ARG_NODES } from "@shared/arg/nodes";
import "./arg.css";

// TODO(arg analytics): no tracking is added for the ARG yet. If decode rates are
// wanted later, a cookieless option (Plausible, or the Umami hook already in
// client/src/analytics.ts) can count solves per register without personal data.

export function ArgPage({ children }: { children: ReactNode }) {
  return (
    <Layout>
      <SignalPageShell chamber="gate" className="arg-page">
        <main className="arg-wrap">{children}</main>
      </SignalPageShell>
    </Layout>
  );
}

/** Small-print link to the frame page. Required on every ARG page. */
export function CurtainNote() {
  return (
    <p className="arg-frame-note">
      An art game by Vos Arkana. Fiction, nothing here refers to real people or events.{" "}
      <Link href="/curtain">Read the frame / Citește cadrul</Link>
    </p>
  );
}

export function CollectiveClarityMeter() {
  const { solved, total, clarity } = clarityFromNodes(ARG_NODES);
  const width = `${clarity}%`;
  return (
    <section className="arg-meter" aria-label="Collective Clarity">
      <div className="arg-meter__row">
        <span className="arg-mono">Collective Clarity</span>
        <span className="arg-meter__value">{clarity}%</span>
      </div>
      <div
        className="arg-meter__track"
        role="meter"
        aria-valuemin={CLARITY_FLOOR}
        aria-valuemax={100}
        aria-valuenow={clarity}
      >
        <div className="arg-meter__fill" style={{ width }} />
      </div>
      <p className="arg-meter__rule">
        {solved} of {total} transmissions resolved by the community. The meter starts at{" "}
        {CLARITY_FLOOR}% and each resolved transmission adds an equal share until 100%.
      </p>
    </section>
  );
}
