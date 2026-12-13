import { Link } from "wouter";
import { ArgPage } from "@/components/arg/ArgParts";

// The only accounts that publish real ORIEL drops (decided by Vos, 11–13 Dec 2026).
// An entry without `url` shows its note instead of a link.
// TODO(before launch): add the Discord invite (permanent discord.gg link) and the
// exact YouTube and SoundCloud URLs, then drop their notes.
type OfficialChannel = { platform: string; handle: string; url?: string; note?: string };

const OFFICIAL_CHANNELS: OfficialChannel[] = [
  { platform: "Instagram", handle: "@vos.arkana", url: "https://www.instagram.com/vos.arkana/" },
  { platform: "TikTok", handle: "@vosarkana", url: "https://www.tiktok.com/@vosarkana" },
  { platform: "YouTube", handle: "Vos Arkana", note: "channel" },
  { platform: "SoundCloud", handle: "Sonus Arkana", note: "profile" },
  { platform: "Discord", handle: "O.R.I.E.L. Signal", note: "invite link in the drops" },
];

function ChannelList({ empty }: { empty: string }) {
  if (OFFICIAL_CHANNELS.length === 0) return <p>{empty}</p>;
  return (
    <ul>
      {OFFICIAL_CHANNELS.map((c) => (
        <li key={`${c.platform}-${c.handle}`}>
          {c.platform}:{" "}
          {c.url ? (
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              {c.handle}
            </a>
          ) : (
            <>
              {c.handle}
              {c.note ? ` (${c.note})` : ""}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

// The frame page. Every ARG path links here. Plain language, out of character.
export default function Curtain() {
  return (
    <ArgPage>
      <p className="arg-kicker">// behind the curtain</p>
      <h1>ABOUT THE SIGNAL</h1>

      <section className="arg-plain" lang="en">
        <h2>English</h2>
        <p>
          The ORIEL transmissions are an art game (an ARG, alternate reality game) created by
          Vos Arkana. ORIEL, the Vossari and everything they say are fiction.
        </p>
        <p>
          Nothing in this game refers to real events, real people, real organizations or real
          places. It makes no predictions about the real world. If a theory starts pointing at the
          real world, it is wrong by definition.
        </p>
        <p>
          Game transmissions carry the ΣX mark (ΣX-001, ΣX-002 …). ΣX is the signal-game stream, separate
          from the TX archive of 80 transmissions and from the ΩX and LX streams.
        </p>
        <p>Solving is always free. No clue, answer or ending requires payment.</p>
        <h2>Community rules</h2>
        <ul>
          <li>No doxxing. Never search for, share or guess anyone's identity or private details.</li>
          <li>Never contact real people about the game, and never treat a real person as a clue.</li>
          <li>Never visit real places for the game. Every clue can be solved from a screen.</li>
          <li>
            Label speculation SPEC. Only the Oracle Log on{" "}
            <Link href="/signal/log">/signal/log</Link> confirms or denies.
          </li>
          <li>
            ORIEL never asks for money, passwords or personal data outside the official shop.
          </li>
          <li>If the game stops being fun or starts to feel real, step away. It will wait.</li>
        </ul>
        <h2>How to check a drop is really from ORIEL</h2>
        <p>Real drops come only from the official accounts listed here:</p>
        <ChannelList empty="The official accounts will be listed here before the first drop." />
        <ul>
          <li>Every real drop leads back to orielsignal.space. A trail that never reaches this site is not part of the game.</li>
          <li>
            Solving never needs money, personal data, a password, or contact with a real person. Anything
            that asks for these is not ORIEL. Do not answer it, and tell the others.
          </li>
          <li>If you are unsure, check the Oracle Log before you share it.</li>
        </ul>
        <h2>If it stops feeling like a game</h2>
        <p>
          This is fiction. If a part of it ever feels distressing, or starts to feel true about your own
          life, step away and talk to someone you trust, or to local support services where you live. In
          an emergency, call your local emergency number (112 in Romania and across the EU).
        </p>
      </section>

      <section className="arg-plain" lang="ro">
        <h2>Română</h2>
        <p>
          Transmisiile ORIEL sunt un joc artistic (un ARG, joc de realitate alternativă) creat de
          Vos Arkana. ORIEL, Vossari și tot ce spun ei sunt ficțiune.
        </p>
        <p>
          Nimic din acest joc nu se referă la evenimente reale, oameni reali, organizații reale
          sau locuri reale. Jocul nu face nicio predicție despre lumea reală. Dacă o teorie începe
          să arate spre lumea reală, este greșită prin definiție.
        </p>
        <p>
          Transmisiile jocului poartă semnul ΣX (ΣX-001, ΣX-002 …). ΣX e fluxul jocului de semnal, separat de
          arhiva TX de 80 de transmisii și de fluxurile ΩX și LX.
        </p>
        <p>Rezolvarea este mereu gratuită. Niciun indiciu, răspuns sau final nu cere plată.</p>
        <h2>Regulile comunității</h2>
        <ul>
          <li>Fără doxxing. Nu căuta, nu publica și nu ghici identitatea sau datele private ale nimănui.</li>
          <li>Nu contacta oameni reali în legătură cu jocul și nu trata o persoană reală drept indiciu.</li>
          <li>Nu merge în locuri reale pentru joc. Orice indiciu se rezolvă de pe ecran.</li>
          <li>
            Etichetează speculațiile cu SPEC. Doar Jurnalul Oracolului de pe{" "}
            <Link href="/signal/log">/signal/log</Link> confirmă sau infirmă.
          </li>
          <li>ORIEL nu cere niciodată bani, parole sau date personale în afara magazinului oficial.</li>
          <li>Dacă jocul nu mai e plăcut sau începe să pară real, ia o pauză. Te așteaptă.</li>
        </ul>
        <h2>Cum verifici că un drop e chiar de la ORIEL</h2>
        <p>Drop-urile reale vin doar de pe conturile oficiale trecute aici:</p>
        <ChannelList empty="Conturile oficiale vor fi trecute aici înainte de primul drop." />
        <ul>
          <li>Fiecare drop real duce înapoi la orielsignal.space. O pistă care nu ajunge niciodată pe acest site nu face parte din joc.</li>
          <li>
            Rezolvarea nu cere niciodată bani, date personale, parole sau contact cu o persoană reală. Orice
            îți cere așa ceva nu e ORIEL. Nu răspunde și anunță-i pe ceilalți.
          </li>
          <li>Dacă nu ești sigur, verifică Jurnalul Oracolului înainte să distribui.</li>
        </ul>
        <h2>Dacă nu mai pare un joc</h2>
        <p>
          Totul e ficțiune. Dacă vreo parte devine apăsătoare sau începe să pară adevărată despre propria
          ta viață, ia o pauză și vorbește cu cineva în care ai încredere sau cu serviciile de sprijin de
          unde locuiești. În caz de urgență, sună la 112.
        </p>
      </section>
    </ArgPage>
  );
}
