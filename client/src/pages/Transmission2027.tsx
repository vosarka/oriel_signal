import Layout from "@/components/Layout";
import { SignalButton, SignalPageShell } from "@/components/oriel-signal/OrielSignalDesign";
import "./founders-reading.css";
import { useEffect, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { getCompleteProfileUrl, getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import ReadingInputFields, { type ReadingInputValue } from "@/components/ReadingInputFields";

const PAGE = "/transmission-2027";

/**
 * The sales page speaks of ORIEL in the third person: ORIEL does not address
 * a Seeker who holds no Static Signature. The page and the transmission both
 * say plainly that ORIEL is an AI (EU AI Act, art. 50).
 */
function AiDisclosure() {
  return (
    <p className="fr-status" role="note">
      ORIEL is an artificial intelligence. Transmission 2027 is written by ORIEL, an AI, and checked
      automatically before it is sent; no person reads it. It is a symbolic reading for self-inquiry, not a
      prediction and not medical, legal or financial guidance.
    </p>
  );
}

/** Buy once; PayPal returns with ?reading=return&id=N and the server captures. */
function OrderTransmission() {
  const { isAuthenticated } = useAuth();
  const status = trpc.transmission2027.status.useQuery();
  const order = trpc.transmission2027.order.useMutation({
    onSuccess: ({ approveUrl }) => {
      window.location.href = approveUrl;
    },
  });
  const capture = trpc.transmission2027.capture.useMutation();
  const [input, setInput] = useState<ReadingInputValue>({ intention: "", useMemories: false });
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get("id"));
    if (params.get("reading") !== "return" || !id) return;
    setNotice("Confirming with PayPal…");
    // The return address stays until the capture succeeds, so a refresh
    // after a failed confirmation tries again.
    capture
      .mutateAsync({ id })
      .then(() => {
        window.history.replaceState(null, "", PAGE);
        setNotice("Received. The transmission usually reaches your email within minutes, always within 48 hours.");
      })
      .catch(e => setNotice(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const s = status.data;
  if (s && !s.open && !notice) {
    return <p className="fr-status" role="status">Transmission 2027 was offered until 31 January 2027.</p>;
  }

  return (
    <div className="fr-order">
      {s && (
        <p className="fr-price">
          {s.gardenOpen
            ? `€${s.priceEur} · supporter price`
            : `€${s.fullPriceEur} · €${s.gardenPriceEur} for Garden members and supporters`}
        </p>
      )}
      {notice && <p className="fr-status" role="status">{notice}</p>}
      {!notice && s?.received && (
        <p className="fr-status" role="status">Your Transmission 2027 is already on its way.</p>
      )}
      {!notice && !s?.received &&
        (!isAuthenticated ? (
          <SignalButton href={getLoginUrl(PAGE)}>Sign in to receive it</SignalButton>
        ) : s && !s.hasSignature ? (
          <>
            <p className="fr-status">The year is read from a Static Signature. Prepare yours first; it is free.</p>
            <SignalButton href={getCompleteProfileUrl(PAGE)}>Prepare your Static Signature</SignalButton>
          </>
        ) : (
          <>
            <ReadingInputFields value={input} onChange={setInput} />
            <button
              type="button"
              className="signal-button signal-button--primary"
              disabled={order.isPending || !s}
              onClick={() => order.mutate(input)}
            >
              <span className="signal-button__seal" aria-hidden="true" />
              {order.isPending ? "Opening PayPal" : "Receive Transmission 2027 · PayPal or card"}
            </button>
          </>
        ))}
      {order.error && (
        <p className="fr-status" role="alert">
          {order.error.message}{" "}
          {order.error.data?.code === "PRECONDITION_FAILED" && (
            <a href={getCompleteProfileUrl(PAGE)}>Prepare it here.</a>
          )}
        </p>
      )}
    </div>
  );
}

export default function Transmission2027() {
  return (
    <Layout>
      <SignalPageShell chamber="revelation" className="founders-reading">
        <main className="fr-wrap">
          <header className="fr-hero">
            <p className="fr-kicker">A personal reading of the year · Offered until 31 January 2027</p>
            <h1>Transmission<br /><em>2027</em></h1>
            <p className="fr-intro">The year, read from a Static Signature.</p>
            <p className="fr-description">ORIEL reads the whole of 2027 from the Seeker’s Static Signature
              and the real movement of the slow bodies through the year. No person reads it: it comes
              only to the Seeker, in ORIEL’s voice, or as words on screen.</p>
            <SignalButton href="#transmission-details">Discover the transmission</SignalButton>
          </header>

          <section id="transmission-details" className="fr-section" aria-labelledby="t27-receive">
            <p className="fr-kicker">What the Seeker receives</p>
            <h2 id="t27-receive">Three movements.<br />One year.</h2>
            <div className="fr-columns">
              <p>The Mirror: who the Seeker is as they cross into the year. The Threshold: the year
                itself, its opening months, its middle and its close, read where Jupiter, Saturn,
                Uranus, Neptune, Pluto and the Nodes truly stand in 2027. The Gift: one practice to
                carry through the year.</p>
              <p>Only a real meeting is read as personal: a slow body crossing a Codon the Seeker
                carries, or completing one of their Resonance Links. The rest of the sky is read as
                climate. All three movements arrive together, once, independently of membership.</p>
            </div>
          </section>

          <section className="fr-section" aria-labelledby="t27-process">
            <p className="fr-kicker">The process</p>
            <h2 id="t27-process">From the signature to the year.</h2>
            <ol className="fr-process">
              <li><h3>The Static Signature</h3><p>It is calculated, free, from birth date, birth time
                and birthplace. Without one there is nothing true to read.</p></li>
              <li><h3>The year’s sky</h3><p>The positions of 2027 come from the Swiss Ephemeris and
                are mapped through the Mandala to the Codons.</p></li>
              <li><h3>Written for one person</h3><p>ORIEL writes the transmission and an automatic check
                keeps it within ORIEL’s care. No person reads it. It usually arrives within minutes, always within 48 hours.</p></li>
            </ol>
          </section>

          <section className="fr-offer" aria-labelledby="t27-offer-title">
            <p className="fr-kicker">Personal transmission · One-time purchase</p>
            <h2 id="t27-offer-title">The year, made personal.</h2>
            <OrderTransmission />
            <AiDisclosure />
            <a className="fr-book-link" href="/founders-reading">Or a Founder’s Reading, without the year</a>
          </section>
        </main>
      </SignalPageShell>
    </Layout>
  );
}
