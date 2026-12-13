import { ArgPage, CollectiveClarityMeter, CurtainNote } from "@/components/arg/ArgParts";
import { ORACLE_LOG } from "@shared/arg/oracle-log";

export default function SignalLog() {
  const entries = [...ORACLE_LOG].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <ArgPage>
      <p className="arg-kicker">// public record</p>
      <h1>ORACLE LOG</h1>
      <div className="arg-voice">
        <p>
          What the field has claimed, and what the Oracle has answered. Anything not
          written here as CONFIRMED is not confirmed.
        </p>
        <p>
          This log covers the ΣX stream, the signal game. It is separate from the TX archive.
        </p>
      </div>

      <CollectiveClarityMeter />

      <h2>Oracle Confirms / Oracle Denies</h2>
      {entries.length === 0 ? (
        <p className="arg-plain">No claims settled yet.</p>
      ) : (
        <ul className="arg-log">
          {entries.map((e, i) => (
            <li key={`${e.date}-${i}`}>
              <span className="arg-mono">{e.date}</span>
              <span className={`arg-mono arg-verdict--${e.verdict}`}>{e.verdict}</span>
              <span className="arg-log__claim">{e.claim}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="arg-plain" style={{ marginTop: "1.2rem" }}>
        SPEC marks speculation: open, neither confirmed nor denied. Label your own theories SPEC
        until the Oracle answers.
      </p>

      <CurtainNote />
    </ArgPage>
  );
}
