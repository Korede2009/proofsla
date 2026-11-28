import React, { useState } from "react";
import { Zap, AlertTriangle, DollarSign, Clock, Globe } from "lucide-react";

export default function EconomicsComparator() {
  const [customers, setCustomers] = useState(5000);
  const [avgPlanUsd, setAvgPlanUsd] = useState(20);
  const [rebatePct, setRebatePct] = useState(5);

  const rebatePerCustomer = (avgPlanUsd * rebatePct) / 100;
  const totalRebatePool = customers * rebatePerCustomer;

  // Traditional card/Stripe payout rails (~$0.30 + 2.9% per payout)
  const stripeFeePerPayout = 0.3 + rebatePerCustomer * 0.029;
  const totalStripeFees = customers * stripeFeePerPayout;
  const stripeFeeSharePct =
    totalRebatePool > 0 ? (totalStripeFees / totalRebatePool) * 100 : 0;

  // International wire transfer comparison ($18 average wire fee)
  const wireFeeTotal = customers * 18;

  // Solana atomic batch transfers (~0.000005 SOL per ~8-transfer tx @ ~$150/SOL => ~$0.00025/customer)
  const solanaFeePerCustomer = 0.00025;
  const totalSolanaFees = customers * solanaFeePerCustomer;
  const solanaFeeSharePct =
    totalRebatePool > 0 ? (totalSolanaFees / totalRebatePool) * 100 : 0;

  const savingsVsStripe = Math.max(0, totalStripeFees - totalSolanaFees);
  const savingsPct =
    totalStripeFees > 0 ? ((savingsVsStripe / totalStripeFees) * 100).toFixed(2) : "99.9";

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-[#0F1420] p-6">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-400 border border-emerald-500/20">
              <Zap className="h-3.5 w-3.5" /> THE "WHY SOLANA?" ECONOMIC PROOF
            </span>
            <h2 className="mt-2 text-2xl font-bold text-white">
              Zero-Ticket Automatic Cash Rebates vs. Manual Invoice Credits
            </h2>
            <p className="mt-1 text-sm text-slate-400 max-w-2xl">
              Today, vendors only offer manual invoice credits—forcing customers to detect outages, open tickets, and wait 30–60 days (over 90% never claim). Sending real automatic cash micro-rebates globally on traditional payment rails burns massive fees; Solana makes instant cross-border USDC rebates cost pennies.
            </p>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-right shrink-0">
            <div className="text-xs uppercase tracking-wider text-emerald-300 font-semibold">
              Solana Fee Savings
            </div>
            <div className="text-2xl font-bold font-mono text-emerald-400 tabular-nums">
              {savingsPct}%
            </div>
            <div className="text-xs text-slate-300 font-mono tabular-nums">
              Saves ${savingsVsStripe.toLocaleString("en-US", { maximumFractionDigits: 0 })} / outage
            </div>
          </div>
        </div>

        {/* Interactive Sliders */}
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-[#080B12] p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-400">Affected Customers</span>
              <span className="font-mono font-bold text-white tabular-nums">
                {customers.toLocaleString()}
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={50000}
              step={50}
              value={customers}
              onChange={(e) => setCustomers(Number(e.target.value))}
              className="mt-3 w-full accent-emerald-400 cursor-pointer"
            />
            <div className="mt-1 flex justify-between text-[11px] font-mono text-slate-500">
              <span>50</span>
              <span>10,000</span>
              <span>50,000</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#080B12] p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-400">Avg Monthly Plan</span>
              <span className="font-mono font-bold text-white tabular-nums">
                ${avgPlanUsd}/mo
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={200}
              step={5}
              value={avgPlanUsd}
              onChange={(e) => setAvgPlanUsd(Number(e.target.value))}
              className="mt-3 w-full accent-emerald-400 cursor-pointer"
            />
            <div className="mt-1 flex justify-between text-[11px] font-mono text-slate-500">
              <span>$5/mo</span>
              <span>$50/mo</span>
              <span>$200/mo</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#080B12] p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-400">SLA Breach Rebate</span>
              <span className="font-mono font-bold text-emerald-400 tabular-nums">
                {rebatePct}% (${rebatePerCustomer.toFixed(2)}/user)
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={25}
              step={1}
              value={rebatePct}
              onChange={(e) => setRebatePct(Number(e.target.value))}
              className="mt-3 w-full accent-emerald-400 cursor-pointer"
            />
            <div className="mt-1 flex justify-between text-[11px] font-mono text-slate-500">
              <span>1%</span>
              <span>10%</span>
              <span>25%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Head-to-head comparison cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Legacy Card / Bank Rails */}
        <div className="rounded-2xl border border-rose-500/30 bg-[#0F1420] p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-rose-500/15 p-2 text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-white">Legacy Rails (Stripe / Cards / Banks)</h3>
                <p className="text-xs text-slate-400">$0.30 + 2.9% payout fee · Manual ticket claims</p>
              </div>
            </div>
            <span className="rounded-md bg-rose-500/15 px-2.5 py-1 text-xs font-mono font-semibold text-rose-300">
              BROKEN UNIT ECONOMICS
            </span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#080B12] p-4">
              <div className="text-xs text-slate-400">Total Rebates Owed</div>
              <div className="mt-1 text-xl font-bold font-mono text-white tabular-nums">
                ${totalRebatePool.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-4">
              <div className="text-xs text-rose-300">Payment Fees Burned</div>
              <div className="mt-1 text-xl font-bold font-mono text-rose-400 tabular-nums">
                ${totalStripeFees.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <span className="text-slate-400">Fee Overhead vs. Refund Value</span>
              <span className="font-mono font-bold text-rose-400 tabular-nums">
                {stripeFeeSharePct.toFixed(1)}% eaten by fees
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <span className="text-slate-400">Cross-Border Bank Wire Equivalent</span>
              <span className="font-mono text-slate-300 tabular-nums">
                ${wireFeeTotal.toLocaleString("en-US")} (impossible)
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <span className="text-slate-400">Settlement Speed</span>
              <span className="font-mono text-rose-300">15–60 days (ticket + billing cycle)</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Trust Model</span>
              <span className="text-rose-300 font-medium">Vendor grades their own homework</span>
            </div>
          </div>
        </div>

        {/* ProofSLA on Solana */}
        <div className="rounded-2xl border border-emerald-500/40 bg-[#0F1420] p-6 shadow-[0_0_40px_rgba(16,185,129,0.06)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-emerald-500/15 p-2 text-emerald-400">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-white">ProofSLA on Solana (USDC Vault)</h3>
                <p className="text-xs text-slate-400">~$0.00025/transfer · Atomic PDA settlement</p>
              </div>
            </div>
            <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-mono font-semibold text-emerald-300">
              SOLANA-NATIVE
            </span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#080B12] p-4">
              <div className="text-xs text-slate-400">Total Rebates Delivered</div>
              <div className="mt-1 text-xl font-bold font-mono text-white tabular-nums">
                ${totalRebatePool.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="text-xs text-emerald-300">Total Solana Network Cost</div>
              <div className="mt-1 text-xl font-bold font-mono text-emerald-400 tabular-nums">
                ${totalSolanaFees.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <span className="text-slate-400">Fee Overhead vs. Refund Value</span>
              <span className="font-mono font-bold text-emerald-400 tabular-nums">
                {solanaFeeSharePct.toFixed(4)}% (virtually zero)
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <span className="text-slate-400">Global Reach (190+ Countries)</span>
              <span className="font-mono text-emerald-300">100% instant USDC to any wallet</span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
              <span className="text-slate-400">Settlement Speed</span>
              <span className="font-mono text-emerald-300">~0.4 seconds finality · 0 tickets</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Trust Model</span>
              <span className="text-emerald-300 font-medium">Locked PDA escrow + 4/5 Ed25519 quorum</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Pillars summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#0F1420] p-4">
          <DollarSign className="h-5 w-5 text-emerald-400" />
          <h4 className="mt-2 font-semibold text-white">Sub-Cent Micro-Payouts</h4>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            Sending a $0.80 outage rebate to a developer in Lagos, Manila, or Berlin is financially impossible on Stripe. Solana settles it for $0.00025.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F1420] p-4">
          <Clock className="h-5 w-5 text-cyan-400" />
          <h4 className="mt-2 font-semibold text-white">7-Day Anti-Rug Timelock</h4>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            Providers lock USDC in a Solana PDA vault with a mandatory 7-day withdrawal notice so nobody can yank their bond right before an outage.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F1420] p-4">
          <Globe className="h-5 w-5 text-emerald-400" />
          <h4 className="mt-2 font-semibold text-white">Public Reliability Credit Score</h4>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            Every breach writes an immutable IncidentRecord PDA on Solana—replacing marketing status pages with verifiable on-chain uptime history.
          </p>
        </div>
      </div>
    </div>
  );
}
