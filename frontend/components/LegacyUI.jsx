/**
 * SovereignGuard — Legacy UI Components
 * Components that are used by existing views but don't need the full DesignSystem
 */
import { useState, useEffect } from "react";
import { get } from "../lib/api";
import { Button } from "./DesignSystem";

/* ==========================================================================
   RUN BANNER
   ========================================================================== */

export function RunBanner({ run, onSimulate, busy }) {
  if (run?.run_id) {
    const s = run.summary || {};
    return (
      <div className="runbar">
        <div>
          <span className="runbar-k">Active run</span>
          <code>{run.run_id}</code>
        </div>
        <div className="runbar-stats">
          <span>{(s.n_transactions || 0).toLocaleString("en-US")} transactions</span>
          <span>{s.fraud_prevalence !== undefined ? `${(s.fraud_prevalence * 100).toFixed(2)}% fraud` : ""}</span>
          <span>{s.n_attack_scenarios || 0} attack scenarios</span>
        </div>
        <Button variant="ghost" onClick={onSimulate} disabled={busy}>
          {busy ? "Building…" : "New simulation"}
        </Button>
      </div>
    );
  }
  return (
    <div className="runbar runbar-empty">
      <div>
        <strong>No simulation loaded.</strong> Build a synthetic payment world to begin.
      </div>
      <Button variant="primary" onClick={onSimulate} disabled={busy}>
        {busy ? "Building…" : "Run simulation"}
      </Button>
    </div>
  );
}

/* ==========================================================================
   PROGRESS LOG
   ========================================================================== */

export function ProgressLog({ lines, running, title = "Progress", className = "" }) {
  if (!lines?.length) return null;

  return (
    <div className={`log ${className}`}>
      <div className="log-head">
        {running && <span className="spinner" aria-hidden="true" />}
        {title}
      </div>
      <ol>
        {lines.map((l, i) => (
          <li key={i} style={{ animation: "fade-in var(--transition-standard) var(--ease-out)" }}>
            {l}
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ==========================================================================
   BACKEND HEALTH HOOK
   ========================================================================== */

export function useHealth() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    get("/api/health")
      .then((h) => alive && setHealth(h))
      .catch((e) => alive && setError(e));
    return () => { alive = false; };
  }, []);
  return { health, error };
}