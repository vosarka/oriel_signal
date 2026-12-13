import { useState, type FormEvent } from "react";
import { useParams } from "wouter";
import { ArgPage, CurtainNote } from "@/components/arg/ArgParts";
import { unsealNode, type UnsealedNode } from "@shared/arg/answer";
import { findArgNode, streamLabel } from "@shared/arg/nodes";

/** /tx/:slug */
export default function ArgTransmission() {
  const { slug = "" } = useParams<{ slug: string }>();
  return <TransmissionView key={slug} slug={slug} />;
}

/** /sx/001 → node "sx-001": the public address of the ΣX game stream. */
export function SxTransmission() {
  const { id = "" } = useParams<{ id: string }>();
  return <TransmissionView key={id} slug={`sx-${id}`} />;
}

function TransmissionView({ slug }: { slug: string }) {
  const node = findArgNode(slug);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [open, setOpen] = useState<UnsealedNode | null>(null);

  if (!node) {
    return (
      <ArgPage>
        <p className="arg-kicker">// no carrier</p>
        <h1>NO SIGNAL</h1>
        <div className="arg-voice">
          <p>Nothing transmits on this frequency.</p>
        </div>
        <CurtainNote />
      </ArgPage>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setDenied(false);
    // Checked entirely in the browser: the answer is never sent anywhere.
    const result = await unsealNode(node!, answer);
    setBusy(false);
    if (result) setOpen(result);
    else setDenied(true);
  }

  return (
    <ArgPage>
      <p className="arg-kicker">
        // {streamLabel(node.slug) ? `${streamLabel(node.slug)} · ` : ""}register {node.register}
        {node.solved ? " · resolved by the field" : ""}
      </p>
      <h1>{node.title}</h1>

      {open ? (
        <>
          <div className="arg-voice">
            {open.body.split(/\n{2,}/).map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>
          {open.nextClue && (
            <div className="arg-clue">
              <span className="arg-mono">next carrier</span>
              <p>{open.nextClue}</p>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="arg-voice">
            <p>This transmission is sealed. Speak the word that resolves it.</p>
          </div>
          <form className="arg-form" onSubmit={onSubmit}>
            <input
              className="arg-input"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="answer"
              aria-label="Answer"
              autoComplete="off"
              spellCheck={false}
            />
            <button className="arg-submit" type="submit" disabled={busy || !answer.trim()}>
              Resolve
            </button>
          </form>
          <p className={`arg-status arg-mono ${denied ? "arg-status--denied" : ""}`} aria-live="polite">
            {denied ? "The signal does not resolve." : ""}
          </p>
        </>
      )}

      <CurtainNote />
    </ArgPage>
  );
}
