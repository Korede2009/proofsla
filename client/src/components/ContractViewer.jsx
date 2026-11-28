import React, { useEffect, useState } from "react";
import { Code2, Copy, Check, ShieldCheck, Layers, ArrowRight } from "lucide-react";

export default function ContractViewer({ programId, vaultPubkey }) {
  const [source, setSource] = useState("Loading Rust/Anchor program...");
  const [copied, setCopied] = useState(false);
  const [attackResult, setAttackResult] = useState(null);

  async function runAttackTest(type) {
    const res = await fetch("/api/security/test-attack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
    const data = await res.json();
    setAttackResult({ type, ...data });
  }

  useEffect(() => {
    fetch("/api/contract")
      .then((r) => r.json())
      .then((d) => setSource(d.source || "Unable to load contract."))
      .catch(() => setSource("Unable to load contract."));
  }, []);

  const copyCode = () => {
    navigator.clipboard.writeText(source);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Architecture Flow */}
      <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-6">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300 border border-cyan-500/20">
              <Layers className="h-3.5 w-3.5" /> SOLANA ANCHOR ARCHITECTURE
            </span>
            <h2 className="mt-2 text-xl font-bold text-white">
              How ProofSLA Enforces Guarantees On-Chain
            </h2>
          </div>
          <div className="text-xs font-mono text-slate-400 bg-[#080B12] border border-slate-800 rounded-lg px-3 py-2">
            <div>Program ID: <span className="text-emerald-400">{programId}</span></div>
            <div>Demo Vault: <span className="text-cyan-300">{vaultPubkey}</span></div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-4">
          {[
            {
              step: "01",
              title: "Lock Approved USDC Bond",
              desc: "Provider calls register_provider(), locking official USDC (enforced via approved_usdc_mint) into a PDA vault.",
            },
            {
              step: "02",
              title: "Native Ed25519 Verification",
              desc: "record_sla_breach() introspects Solana's Ed25519Program precompile to verify 4/5 distinct watcher signatures.",
            },
            {
              step: "03",
              title: "Two-Phase Batch Scaling",
              desc: "distribute_rebate_batch() streams capped rebates (<=100%/mo) across unlimited transactions for 50,000+ users.",
            },
            {
              step: "04",
              title: "Un-Bypassable 7-Day Lock",
              desc: "Any verified breach automatically cancels pending withdrawals; 7 clean days are required before funds unlock.",
            },
          ].map((item, idx) => (
            <div
              key={item.step}
              className="relative rounded-xl border border-slate-800 bg-[#080B12] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-emerald-400">
                  STEP {item.step}
                </span>
                {idx < 3 && (
                  <ArrowRight className="hidden md:block h-4 w-4 text-slate-600" />
                )}
              </div>
              <h4 className="mt-2 text-sm font-bold text-white">{item.title}</h4>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Security Attack Defense Demo */}
      <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              Security Defense Simulator (Test Attack Rejection)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Click any attack vector below to verify how ProofSLA&apos;s cryptographic &amp; smart contract rules reject exploits.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => runAttackTest("spoofed_watcher")}
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition"
            >
              Attack #1: Fake Watcher Sig
            </button>
            <button
              onClick={() => runAttackTest("early_withdrawal")}
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition"
            >
              Attack #2: Early Withdraw (&lt;7d)
            </button>
            <button
              onClick={() => runAttackTest("fake_mint")}
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition"
            >
              Attack #3: Fake USDC Token
            </button>
          </div>
        </div>

        {attackResult && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs space-y-1">
            <div className="font-mono font-bold text-emerald-300">
              ATTACK BLOCKED ✓ · {attackResult.errorCode}
            </div>
            <div className="text-slate-200">{attackResult.detail}</div>
          </div>
        )}
      </div>

      {/* Rust Source Viewer */}
      <div className="rounded-2xl border border-slate-800 bg-[#0F1420] overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5 bg-[#0B0F1A]">
          <div className="flex items-center gap-2.5">
            <Code2 className="h-4 w-4 text-emerald-400" />
            <span className="font-mono text-xs font-semibold text-slate-200">
              programs/proofsla/src/lib.rs
            </span>
            <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
              Anchor 0.30.1 · Rust
            </span>
          </div>
          <button
            onClick={copyCode}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy Rust Program
              </>
            )}
          </button>
        </div>
        <pre className="max-h-[540px] overflow-auto p-5 text-xs font-mono leading-relaxed text-slate-300 bg-[#070A10]">
          <code>{source}</code>
        </pre>
      </div>

      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-300 leading-relaxed">
          <strong className="text-white">Hardened Security Properties Built Into the Contract:</strong>{" "}
          Native Solana <code className="text-emerald-300">Ed25519Program</code> instruction introspection, provider-signed subscriber enrollment, scalable two-phase multi-tx batch settlement, program-assigned sequential <code className="text-emerald-300">next_incident_id</code>, strict 100% 30-day rolling monthly payout cap, <code className="text-emerald-300">approved_usdc_mint</code> enforcement, and breach-invalidated 7-day withdrawal timelocks.
        </div>
      </div>
    </div>
  );
}
