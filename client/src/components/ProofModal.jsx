import React, { useState } from "react";
import { X, ShieldCheck, CheckCircle2, XCircle, ExternalLink, AlertTriangle } from "lucide-react";

export default function ProofModal({ item, onClose }) {
  const [verifyResults, setVerifyResults] = useState({});

  if (!item) return null;

  async function runVerify(key, pubkey, payload, signature, tamper = false) {
    const testPayload = tamper ? `${payload} [TAMPERED]` : payload;
    const res = await fetch("/api/verify-signature", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pubkey, payload: testPayload, signature }),
    });
    const data = await res.json();
    setVerifyResults((prev) => ({
      ...prev,
      [key]: { valid: Boolean(data.valid), tampered: tamper },
    }));
  }

  const isIncident = item.type === "incident";
  const proofs = isIncident
    ? item.data.verifiedProofs
    : [
        {
          watcherId: item.data.id,
          region: item.data.name,
          city: item.data.city,
          pubkey: item.data.pubkey,
          httpStatus: item.data.httpStatus,
          latencyMs: item.data.latencyMs,
          payload: item.data.lastPayload,
          signature: item.data.lastSignature,
        },
      ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-700 bg-[#0F1420] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" /> CRYPTOGRAPHIC ED25519 ATTESTATION PROOF
            </span>
            <h3 className="mt-1 text-lg font-bold text-white">
              {isIncident
                ? `Incident #${item.data.id} · ${item.data.reason}`
                : `Watcher Node · ${item.data.name} (${item.data.city})`}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-4">
          {isIncident && (
            <div className="rounded-xl border border-slate-800 bg-[#080B12] p-4 grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-slate-400">Quorum Consensus</div>
                <div className="font-mono font-bold text-emerald-400 mt-0.5">
                  {item.data.quorumCount}/{item.data.totalWatchers} Watchers Signed
                </div>
              </div>
              <div>
                <div className="text-slate-400">Total Auto-Rebated</div>
                <div className="font-mono font-bold text-white mt-0.5">
                  ${item.data.totalRebateUsd.toFixed(2)} USDC ({item.data.payouts.length} users)
                </div>
              </div>
              <div>
                <div className="text-slate-400">Settlement Mode</div>
                <div className="font-mono font-bold text-cyan-300 mt-0.5">
                  {item.data.settlementMode === "LIVE_DEVNET"
                    ? `Solana Devnet (${item.data.settlementMs}ms)`
                    : "Sandbox Dry-Run (Local)"}
                </div>
              </div>
              {item.data.devnetError && (
                <div className="col-span-2 md:col-span-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                  <div className="font-mono text-[11px] break-all">
                    Devnet RPC Error (fell back to sandbox): {item.data.devnetError}
                  </div>
                </div>
              )}
              <div className="col-span-2 md:col-span-3 pt-2 border-t border-slate-800">
                <div className="text-slate-400">SHA-256 Attestation Root</div>
                <div className="font-mono text-[11px] text-slate-200 break-all mt-0.5">
                  {item.data.attestationRoot}
                </div>
                {item.data.explorerUrl && (
                  <a
                    href={item.data.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                  >
                    Inspect Live Solana Devnet Transaction <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="space-y-3">
            {proofs.map((p, idx) => {
              const key = `${p.watcherId}-${idx}`;
              const res = verifyResults[key];
              return (
                <div
                  key={key}
                  className="rounded-xl border border-slate-800 bg-[#080B12] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-sm text-white">
                        {p.region}
                      </span>{" "}
                      <span className="text-xs text-slate-400">({p.city})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => runVerify(key, p.pubkey, p.payload, p.signature, false)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 px-2.5 py-1 text-xs font-semibold transition"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        Verify Real Sig
                      </button>
                      <button
                        onClick={() => runVerify(key, p.pubkey, p.payload, p.signature, true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/10 text-rose-300 border border-rose-500/35 hover:bg-rose-500/20 px-2.5 py-1 text-xs font-semibold transition"
                        title="Alters 1 byte of the payload to prove Ed25519 rejects forged data"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Tamper Attack Test
                      </button>
                    </div>
                  </div>

                  {res && (
                    <div
                      className={`rounded-lg px-3 py-1.5 text-xs font-mono font-semibold flex items-center gap-2 ${
                        res.valid
                          ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
                          : "bg-rose-500/15 text-rose-300 border border-rose-500/40"
                      }`}
                    >
                      {res.valid ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          Ed25519 Signature VALID ✓ — Authentic watcher proof verified
                        </>
                      ) : (
                        <>
                          <XCircle className="h-4 w-4 shrink-0" />
                          Ed25519 Signature INVALID ✗ — Tampered payload cryptographically REJECTED
                        </>
                      )}
                    </div>
                  )}

                  <div className="text-[11px] font-mono space-y-1">
                    <div className="text-slate-400">
                      Watcher Pubkey:{" "}
                      <span className="text-cyan-300 break-all">{p.pubkey}</span>
                    </div>
                    <div className="text-slate-400">
                      Signed Payload:{" "}
                      <span className="text-slate-200 break-all">{p.payload}</span>
                    </div>
                    <div className="text-slate-400">
                      Ed25519 Sig (Base58):{" "}
                      <span className="text-emerald-300 break-all">{p.signature}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
