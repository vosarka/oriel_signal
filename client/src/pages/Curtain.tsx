import { Link } from "wouter";
import { ArgPage } from "@/components/arg/ArgParts";

// The frame page. Every ARG path links here. Plain language, out of character.
// TODO(before launch): add the signature check ("how to verify a real ORIEL drop")
// and support resources for players, per the risk table in the ARG research report.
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
      </section>
    </ArgPage>
  );
}
