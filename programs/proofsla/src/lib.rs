use anchor_lang::prelude::*;
use anchor_lang::solana_program::ed25519_program;
use anchor_lang::solana_program::sysvar::instructions::{
    self as ix_sysvar, load_current_index_checked, load_instruction_at_checked,
};
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("36way4DRDrjGcmJG39zYP1D3MKPgagAwjmrhKvnFjhix");

/// Minimum and maximum independent regional watchers in the protocol registry.
pub const MIN_WATCHERS: usize = 3;
pub const MAX_WATCHERS: usize = 5;
/// Maximum subscribers settled per single batch transaction (fits safely within 1,232-byte Solana tx limit).
pub const MAX_BATCH_SUBSCRIBERS: usize = 8;
/// Mandatory withdrawal notice period (7 days) so providers cannot rug-pull during an outage.
pub const WITHDRAWAL_TIMELOCK_SECS: i64 = 7 * 24 * 60 * 60;
/// Withdrawal execution window after unlock (48 hours) — prevents pre-armed indefinite withdrawal bypass.
pub const WITHDRAWAL_EXPIRY_SECS: i64 = 48 * 60 * 60;
/// Rolling billing period for the 100% monthly rebate cap (30 days).
pub const BILLING_PERIOD_SECS: i64 = 30 * 24 * 60 * 60;
/// Basis points denominator (10,000 bps = 100%).
pub const BPS_DENOMINATOR: u64 = 10_000;
/// Domain separation prefix for Ed25519 watcher outage attestations.
pub const ATTESTATION_PREFIX: &[u8] = b"PROOFSLA_V1";

#[program]
pub mod proofsla {
    use super::*;

    /// Initializes the global ProofSLA protocol configuration (run once by deployer):
    /// - Enforces ONE official approved USDC SPL Mint (blocks fake/worthless tokens).
    /// - Stores 3–5 unique authorized watcher Ed25519 pubkeys with quorum >= 2.
    pub fn initialize_protocol(
        ctx: Context<InitializeProtocol>,
        watchers: Vec<Pubkey>,
        quorum_threshold: u8,
        protocol_fee_bps: u16,
    ) -> Result<()> {
        validate_watcher_set(&watchers, quorum_threshold)?;
        require!(protocol_fee_bps <= 500, ProofSlaError::FeeTooHigh); // max 5%

        let config = &mut ctx.accounts.protocol_config;
        config.admin = ctx.accounts.admin.key();
        config.treasury = ctx.accounts.treasury.key();
        config.approved_usdc_mint = ctx.accounts.approved_usdc_mint.key();
        config.watchers = watchers;
        config.quorum_threshold = quorum_threshold;
        config.protocol_fee_bps = protocol_fee_bps;
        config.total_providers = 0;
        config.total_incidents_settled = 0;
        config.bump = ctx.bumps.protocol_config;

        Ok(())
    }

    /// Admin governance instruction to rotate regional watcher keys or adjust quorum.
    pub fn update_watchers(
        ctx: Context<UpdateWatchers>,
        new_watchers: Vec<Pubkey>,
        new_quorum_threshold: u8,
    ) -> Result<()> {
        validate_watcher_set(&new_watchers, new_quorum_threshold)?;
        let config = &mut ctx.accounts.protocol_config;
        config.watchers = new_watchers;
        config.quorum_threshold = new_quorum_threshold;
        Ok(())
    }

    /// Registers a SaaS / API / RPC provider and locks their initial approved-USDC SLA bond
    /// into a program-controlled PDA vault.
    pub fn register_provider(
        ctx: Context<RegisterProvider>,
        service_id: String,
        endpoint_hash: [u8; 32],
        sla_target_bps: u16,
        max_latency_ms: u32,
        rebate_bps: u16,
        cooldown_secs: i64,
        initial_bond_usdc: u64,
    ) -> Result<()> {
        require!(
            !service_id.is_empty() && service_id.len() <= 32,
            ProofSlaError::InvalidServiceId
        );
        require!(
            sla_target_bps >= 9000 && sla_target_bps <= 10000,
            ProofSlaError::InvalidSlaTarget
        );
        require!(max_latency_ms >= 50, ProofSlaError::InvalidLatencyLimit);
        require!(
            rebate_bps >= 50 && rebate_bps <= 5000,
            ProofSlaError::InvalidRebateBps
        );
        require!(initial_bond_usdc > 0, ProofSlaError::ZeroBondDeposit);
        require!(cooldown_secs >= 60, ProofSlaError::CooldownTooShort);

        // Lock approved USDC bond into the PDA-owned vault
        let transfer_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.provider_usdc_account.to_account_info(),
                to: ctx.accounts.bond_vault.to_account_info(),
                authority: ctx.accounts.provider_authority.to_account_info(),
            },
        );
        token::transfer(transfer_ctx, initial_bond_usdc)?;

        let clock = Clock::get()?;
        let bond = &mut ctx.accounts.provider_bond;
        bond.authority = ctx.accounts.provider_authority.key();
        bond.service_id = service_id.clone();
        bond.endpoint_hash = endpoint_hash;
        bond.usdc_mint = ctx.accounts.usdc_mint.key();
        bond.bond_vault = ctx.accounts.bond_vault.key();
        bond.sla_target_bps = sla_target_bps;
        bond.max_latency_ms = max_latency_ms;
        bond.rebate_bps = rebate_bps;
        bond.cooldown_secs = cooldown_secs;
        bond.locked_bond_usdc = initial_bond_usdc;
        bond.total_refunded_usdc = 0;
        bond.total_breaches = 0;
        bond.next_incident_id = 1;
        bond.last_breach_ts = 0;
        bond.created_at = clock.unix_timestamp;
        bond.withdrawal_requested_at = 0;
        bond.pending_withdrawal_usdc = 0;
        bond.is_active = true;
        bond.bump = ctx.bumps.provider_bond;

        let config = &mut ctx.accounts.protocol_config;
        config.total_providers = config
            .total_providers
            .checked_add(1)
            .ok_or(ProofSlaError::MathOverflow)?;

        emit!(ProviderRegistered {
            provider_bond: bond.key(),
            authority: bond.authority,
            service_id,
            initial_bond_usdc,
            sla_target_bps,
            rebate_bps,
        });

        Ok(())
    }

    /// Tops up a provider's locked USDC bond vault.
    pub fn top_up_bond(ctx: Context<TopUpBond>, amount_usdc: u64) -> Result<()> {
        require!(amount_usdc > 0, ProofSlaError::ZeroBondDeposit);

        let transfer_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.provider_usdc_account.to_account_info(),
                to: ctx.accounts.bond_vault.to_account_info(),
                authority: ctx.accounts.provider_authority.to_account_info(),
            },
        );
        token::transfer(transfer_ctx, amount_usdc)?;

        let bond = &mut ctx.accounts.provider_bond;
        bond.locked_bond_usdc = bond
            .locked_bond_usdc
            .checked_add(amount_usdc)
            .ok_or(ProofSlaError::MathOverflow)?;

        Ok(())
    }

    /// Deactivates a provider bond from accepting new subscriber enrollments.
    pub fn deactivate_provider(ctx: Context<DeactivateProvider>) -> Result<()> {
        ctx.accounts.provider_bond.is_active = false;
        Ok(())
    }

    /// Enrolls a paying customer under a provider's active SLA bond.
    /// SECURITY: Must be signed by `provider_authority` so arbitrary attackers cannot
    /// self-enroll with fake $1,000,000 plans to drain the bond vault.
    pub fn register_subscriber(
        ctx: Context<RegisterSubscriber>,
        monthly_plan_usdc: u64,
    ) -> Result<()> {
        require!(monthly_plan_usdc > 0, ProofSlaError::InvalidPlanAmount);
        require!(
            monthly_plan_usdc <= ctx.accounts.provider_bond.locked_bond_usdc,
            ProofSlaError::PlanExceedsBond
        );

        let clock = Clock::get()?;
        let sub = &mut ctx.accounts.subscriber_policy;
        sub.provider_bond = ctx.accounts.provider_bond.key();
        sub.customer_wallet = ctx.accounts.customer_wallet.key();
        sub.customer_usdc_account = ctx.accounts.customer_usdc_account.key();
        sub.monthly_plan_usdc = monthly_plan_usdc;
        sub.period_start_ts = clock.unix_timestamp;
        sub.period_rebates_received = 0;
        sub.total_rebates_received = 0;
        sub.last_settled_incident_id = 0;
        sub.is_active = true;
        sub.bump = ctx.bumps.subscriber_policy;

        Ok(())
    }

    /// Unsubscribes a customer when their SaaS subscription ends.
    pub fn unsubscribe_customer(ctx: Context<UnsubscribeCustomer>) -> Result<()> {
        ctx.accounts.subscriber_policy.is_active = false;
        Ok(())
    }

    /// PHASE 1 OF SETTLEMENT — Record Verified SLA Breach On-Chain.
    ///
    /// Security Guarantees:
    /// 1. Enforces actual on-chain breach rules (`http_status == 0 || http_status >= 500 || avg_latency_ms > max_latency_ms`).
    /// 2. Cryptographically verifies >= `quorum_threshold` distinct authorized watcher signatures
    ///    via Solana's native `Ed25519Program` precompile (`sysvar::instructions` introspection).
    /// 3. Assigns sequential `incident_id` on-chain (`provider_bond.next_incident_id`) — callers cannot choose IDs.
    /// 4. Enforces `cooldown_secs` and immediately cancels any pending withdrawal request.
    pub fn record_sla_breach(
        ctx: Context<RecordSlaBreach>,
        http_status: u16,
        avg_latency_ms: u32,
        attestation_root: [u8; 32],
    ) -> Result<()> {
        let clock = Clock::get()?;
        let config = &mut ctx.accounts.protocol_config;
        let bond = &mut ctx.accounts.provider_bond;

        require!(bond.is_active, ProofSlaError::ProviderInactive);

        // Enforce the provider's actual SLA rule on-chain (prevents recording healthy checks as breaches)
        let is_http_breach = http_status == 0 || http_status >= 500;
        let is_latency_breach = avg_latency_ms > bond.max_latency_ms;
        require!(
            is_http_breach || is_latency_breach,
            ProofSlaError::SlaNotBreached
        );

        // Enforce anti-replay cooldown window between breaches
        if bond.last_breach_ts > 0 {
            let elapsed = clock
                .unix_timestamp
                .checked_sub(bond.last_breach_ts)
                .ok_or(ProofSlaError::MathOverflow)?;
            require!(
                elapsed >= bond.cooldown_secs,
                ProofSlaError::CooldownActive
            );
        }

        let incident_id = bond.next_incident_id;

        // Build canonical 89-byte attestation message that watchers must have signed with Ed25519
        let mut expected_msg = Vec::with_capacity(89);
        expected_msg.extend_from_slice(ATTESTATION_PREFIX);
        expected_msg.extend_from_slice(bond.key().as_ref());
        expected_msg.extend_from_slice(&incident_id.to_le_bytes());
        expected_msg.extend_from_slice(&http_status.to_le_bytes());
        expected_msg.extend_from_slice(&avg_latency_ms.to_le_bytes());
        expected_msg.extend_from_slice(&attestation_root);

        // Introspect preceding Solana native Ed25519SigVerify precompile instructions
        let ix_sysvar_info = &ctx.accounts.instructions_sysvar.to_account_info();
        let current_ix_idx = load_current_index_checked(ix_sysvar_info)
            .map_err(|_| ProofSlaError::InvalidEd25519Instruction)?;

        let mut verified_watchers: Vec<Pubkey> = Vec::with_capacity(MAX_WATCHERS);

        for ix_index in 0..current_ix_idx {
            let ix = load_instruction_at_checked(ix_index as usize, ix_sysvar_info)
                .map_err(|_| ProofSlaError::InvalidEd25519Instruction)?;

            if ix.program_id != ed25519_program::ID {
                continue;
            }

            // Parse Solana Ed25519 instruction header (2-byte count/padding + 14-byte offsets)
            let data = ix.data.as_slice();
            require!(data.len() >= 16, ProofSlaError::InvalidEd25519Instruction);
            require!(data[0] == 1, ProofSlaError::InvalidEd25519Instruction);

            let sig_ix_idx = u16::from_le_bytes([data[4], data[5]]);
            let pk_off = u16::from_le_bytes([data[6], data[7]]) as usize;
            let pk_ix_idx = u16::from_le_bytes([data[8], data[9]]);
            let msg_off = u16::from_le_bytes([data[10], data[11]]) as usize;
            let msg_len = u16::from_le_bytes([data[12], data[13]]) as usize;
            let msg_ix_idx = u16::from_le_bytes([data[14], data[15]]);

            // Must be self-contained inside this Ed25519 instruction (prevents cross-ix spoofing)
            require!(
                sig_ix_idx == u16::MAX && pk_ix_idx == u16::MAX && msg_ix_idx == u16::MAX,
                ProofSlaError::InvalidEd25519Instruction
            );

            let pk_end = pk_off
                .checked_add(32)
                .ok_or(ProofSlaError::InvalidEd25519Instruction)?;
            let msg_end = msg_off
                .checked_add(msg_len)
                .ok_or(ProofSlaError::InvalidEd25519Instruction)?;
            require!(
                pk_end <= data.len() && msg_end <= data.len(),
                ProofSlaError::InvalidEd25519Instruction
            );

            // Verify signed payload matches this exact incident & provider bond
            if &data[msg_off..msg_end] != expected_msg.as_slice() {
                continue;
            }

            let pk_bytes: [u8; 32] = data[pk_off..pk_end]
                .try_into()
                .map_err(|_| ProofSlaError::InvalidEd25519Instruction)?;
            let watcher_pk = Pubkey::new_from_array(pk_bytes);

            require!(
                config.watchers.contains(&watcher_pk),
                ProofSlaError::UnauthorizedWatcher
            );
            require!(
                !verified_watchers.contains(&watcher_pk),
                ProofSlaError::DuplicateWatcher
            );

            verified_watchers.push(watcher_pk);
        }

        let quorum_count = verified_watchers.len() as u8;
        require!(
            quorum_count >= config.quorum_threshold,
            ProofSlaError::QuorumNotMet
        );

        // Update provider counters & invalidate any in-flight withdrawal request
        bond.total_breaches = bond
            .total_breaches
            .checked_add(1)
            .ok_or(ProofSlaError::MathOverflow)?;
        bond.next_incident_id = bond
            .next_incident_id
            .checked_add(1)
            .ok_or(ProofSlaError::MathOverflow)?;
        bond.last_breach_ts = clock.unix_timestamp;
        bond.pending_withdrawal_usdc = 0;
        bond.withdrawal_requested_at = 0;

        config.total_incidents_settled = config
            .total_incidents_settled
            .checked_add(1)
            .ok_or(ProofSlaError::MathOverflow)?;

        // Write permanent immutable IncidentRecord PDA
        let incident = &mut ctx.accounts.incident_record;
        incident.provider_bond = bond.key();
        incident.incident_id = incident_id;
        incident.timestamp = clock.unix_timestamp;
        incident.http_status = http_status;
        incident.avg_latency_ms = avg_latency_ms;
        incident.quorum_count = quorum_count;
        incident.attestation_root = attestation_root;
        incident.subscribers_paid = 0;
        incident.total_rebate_usdc = 0;
        incident.protocol_fee_usdc = 0;
        incident.bump = ctx.bumps.incident_record;

        emit!(SlaBreachRecorded {
            provider_bond: bond.key(),
            incident_id,
            quorum_count,
            http_status,
            avg_latency_ms,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    /// PHASE 2 OF SETTLEMENT — Permissionless Multi-Transaction Batch Payout Crank.
    ///
    /// Scales cleanly across unlimited transactions (up to 8 subscribers per tx) for the same
    /// verified `IncidentRecord`. Never silently skips underfunded subscribers.
    /// Enforces:
    /// - Zero double-payouts per incident (`last_settled_incident_id < incident.incident_id`).
    /// - Strict 100% monthly payout cap per 30-day rolling billing cycle per subscriber.
    pub fn distribute_rebate_batch<'info>(
        ctx: Context<'_, '_, 'info, 'info, DistributeRebateBatch<'info>>,
    ) -> Result<()> {
        let clock = Clock::get()?;
        let config = &ctx.accounts.protocol_config;
        let bond = &mut ctx.accounts.provider_bond;
        let incident = &mut ctx.accounts.incident_record;

        require!(
            ctx.remaining_accounts.len() % 2 == 0
                && !ctx.remaining_accounts.is_empty()
                && ctx.remaining_accounts.len() / 2 <= MAX_BATCH_SUBSCRIBERS,
            ProofSlaError::InvalidSubscriberBatch
        );

        let authority_key = bond.authority;
        let service_id_bytes = bond.service_id.as_bytes().to_vec();
        let bond_bump = bond.bump;
        let signer_seeds: &[&[&[u8]]] = &[&[
            b"provider_bond",
            authority_key.as_ref(),
            service_id_bytes.as_slice(),
            &[bond_bump],
        ]];

        let mut batch_rebates: u64 = 0;
        let mut batch_paid_count: u32 = 0;

        for pair in ctx.remaining_accounts.chunks(2) {
            let mut sub_policy: Account<'info, SubscriberPolicy> = Account::try_from(&pair[0])?;
            let customer_ata = &pair[1];

            require!(
                sub_policy.provider_bond == bond.key(),
                ProofSlaError::SubscriberMismatch
            );
            require!(sub_policy.is_active, ProofSlaError::SubscriberInactive);
            require!(
                sub_policy.customer_usdc_account == customer_ata.key(),
                ProofSlaError::SubscriberMismatch
            );
            require!(
                sub_policy.last_settled_incident_id < incident.incident_id,
                ProofSlaError::AlreadySettledForIncident
            );

            // Reset 30-day billing period cap if a new monthly window has started
            if clock.unix_timestamp >= sub_policy.period_start_ts + BILLING_PERIOD_SECS {
                sub_policy.period_start_ts = clock.unix_timestamp;
                sub_policy.period_rebates_received = 0;
            }

            // Calculate base rebate and strictly enforce the 100% monthly plan cap
            let base_rebate = sub_policy
                .monthly_plan_usdc
                .checked_mul(bond.rebate_bps as u64)
                .ok_or(ProofSlaError::MathOverflow)?
                .checked_div(BPS_DENOMINATOR)
                .ok_or(ProofSlaError::MathOverflow)?;

            let remaining_monthly_cap = sub_policy
                .monthly_plan_usdc
                .saturating_sub(sub_policy.period_rebates_received);
            let rebate = base_rebate.min(remaining_monthly_cap);

            if rebate > 0 {
                // Fail explicitly rather than silently skipping & losing a customer's valid claim
                require!(
                    bond.locked_bond_usdc >= rebate,
                    ProofSlaError::InsufficientBond
                );

                let cpi_ctx = CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.bond_vault.to_account_info(),
                        to: customer_ata.to_account_info(),
                        authority: bond.to_account_info(),
                    },
                    signer_seeds,
                );
                token::transfer(cpi_ctx, rebate)?;

                bond.locked_bond_usdc = bond
                    .locked_bond_usdc
                    .checked_sub(rebate)
                    .ok_or(ProofSlaError::MathOverflow)?;
                sub_policy.period_rebates_received = sub_policy
                    .period_rebates_received
                    .checked_add(rebate)
                    .ok_or(ProofSlaError::MathOverflow)?;
                sub_policy.total_rebates_received = sub_policy
                    .total_rebates_received
                    .checked_add(rebate)
                    .ok_or(ProofSlaError::MathOverflow)?;

                batch_rebates = batch_rebates
                    .checked_add(rebate)
                    .ok_or(ProofSlaError::MathOverflow)?;
                batch_paid_count = batch_paid_count
                    .checked_add(1)
                    .ok_or(ProofSlaError::MathOverflow)?;
            }

            sub_policy.last_settled_incident_id = incident.incident_id;
            sub_policy.exit(&crate::ID)?;
        }

        // Collect protocol fee (0.5%) into treasury if bond covers it
        let protocol_fee = batch_rebates
            .checked_mul(config.protocol_fee_bps as u64)
            .ok_or(ProofSlaError::MathOverflow)?
            .checked_div(BPS_DENOMINATOR)
            .ok_or(ProofSlaError::MathOverflow)?;

        if protocol_fee > 0 && bond.locked_bond_usdc >= protocol_fee {
            let fee_ctx = CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.bond_vault.to_account_info(),
                    to: ctx.accounts.treasury_usdc_account.to_account_info(),
                    authority: bond.to_account_info(),
                },
                signer_seeds,
            );
            token::transfer(fee_ctx, protocol_fee)?;
            bond.locked_bond_usdc = bond
                .locked_bond_usdc
                .checked_sub(protocol_fee)
                .ok_or(ProofSlaError::MathOverflow)?;
        }

        bond.total_refunded_usdc = bond
            .total_refunded_usdc
            .checked_add(batch_rebates)
            .ok_or(ProofSlaError::MathOverflow)?;
        incident.subscribers_paid = incident
            .subscribers_paid
            .checked_add(batch_paid_count)
            .ok_or(ProofSlaError::MathOverflow)?;
        incident.total_rebate_usdc = incident
            .total_rebate_usdc
            .checked_add(batch_rebates)
            .ok_or(ProofSlaError::MathOverflow)?;
        incident.protocol_fee_usdc = incident
            .protocol_fee_usdc
            .checked_add(protocol_fee)
            .ok_or(ProofSlaError::MathOverflow)?;

        emit!(RebateBatchDistributed {
            provider_bond: bond.key(),
            incident_id: incident.incident_id,
            batch_paid_count,
            batch_rebates_usdc: batch_rebates,
            remaining_bond_usdc: bond.locked_bond_usdc,
        });

        Ok(())
    }

    /// Initiates a 7-day public withdrawal notice (must be executed within 48h of unlock).
    pub fn request_withdrawal(ctx: Context<RequestWithdrawal>, amount_usdc: u64) -> Result<()> {
        let clock = Clock::get()?;
        let bond = &mut ctx.accounts.provider_bond;
        require!(
            bond.pending_withdrawal_usdc == 0,
            ProofSlaError::WithdrawalAlreadyPending
        );
        require!(
            amount_usdc > 0 && amount_usdc <= bond.locked_bond_usdc,
            ProofSlaError::InsufficientBond
        );
        if bond.last_breach_ts > 0 {
            require!(
                clock.unix_timestamp >= bond.last_breach_ts + WITHDRAWAL_TIMELOCK_SECS,
                ProofSlaError::RecentBreachSettlementWindow
            );
        }

        bond.pending_withdrawal_usdc = amount_usdc;
        bond.withdrawal_requested_at = clock.unix_timestamp;
        Ok(())
    }

    /// Cancels a pending withdrawal request.
    pub fn cancel_withdrawal(ctx: Context<RequestWithdrawal>) -> Result<()> {
        let bond = &mut ctx.accounts.provider_bond;
        bond.pending_withdrawal_usdc = 0;
        bond.withdrawal_requested_at = 0;
        Ok(())
    }

    /// Executes withdrawal ONLY during the 48-hour window after 7 full clean days pass with ZERO breaches.
    /// Prevents pre-armed indefinite withdrawal bypasses and blocks exits during active outages.
    pub fn execute_withdrawal(ctx: Context<ExecuteWithdrawal>) -> Result<()> {
        let clock = Clock::get()?;
        let bond = &mut ctx.accounts.provider_bond;
        require!(
            bond.pending_withdrawal_usdc > 0 && bond.withdrawal_requested_at > 0,
            ProofSlaError::NoWithdrawalPending
        );

        let unlock_ts = bond
            .withdrawal_requested_at
            .checked_add(WITHDRAWAL_TIMELOCK_SECS)
            .ok_or(ProofSlaError::MathOverflow)?;
        let expiry_ts = unlock_ts
            .checked_add(WITHDRAWAL_EXPIRY_SECS)
            .ok_or(ProofSlaError::MathOverflow)?;

        require!(
            clock.unix_timestamp >= unlock_ts,
            ProofSlaError::WithdrawalTimelockActive
        );
        require!(
            clock.unix_timestamp <= expiry_ts,
            ProofSlaError::WithdrawalExpired
        );
        require!(
            bond.last_breach_ts < bond.withdrawal_requested_at,
            ProofSlaError::RecentBreachSettlementWindow
        );

        let withdraw_amount = bond.pending_withdrawal_usdc.min(bond.locked_bond_usdc);
        let authority_key = bond.authority;
        let service_id_bytes = bond.service_id.as_bytes().to_vec();
        let bond_bump = bond.bump;
        let signer_seeds: &[&[&[u8]]] = &[&[
            b"provider_bond",
            authority_key.as_ref(),
            service_id_bytes.as_slice(),
            &[bond_bump],
        ]];

        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.bond_vault.to_account_info(),
                to: ctx.accounts.provider_usdc_account.to_account_info(),
                authority: bond.to_account_info(),
            },
            signer_seeds,
        );
        token::transfer(cpi_ctx, withdraw_amount)?;

        bond.locked_bond_usdc = bond
            .locked_bond_usdc
            .checked_sub(withdraw_amount)
            .ok_or(ProofSlaError::MathOverflow)?;
        bond.pending_withdrawal_usdc = 0;
        bond.withdrawal_requested_at = 0;

        Ok(())
    }
}

fn validate_watcher_set(watchers: &[Pubkey], quorum_threshold: u8) -> Result<()> {
    require!(
        watchers.len() >= MIN_WATCHERS && watchers.len() <= MAX_WATCHERS,
        ProofSlaError::InvalidWatcherSet
    );
    require!(
        quorum_threshold >= 2 && (quorum_threshold as usize) <= watchers.len(),
        ProofSlaError::InvalidQuorum
    );
    for (i, w) in watchers.iter().enumerate() {
        for prev in &watchers[..i] {
            require!(prev != w, ProofSlaError::DuplicateWatcher);
        }
    }
    Ok(())
}

// ============================================================================
// Account Contexts
// ============================================================================

#[derive(Accounts)]
pub struct InitializeProtocol<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    /// CHECK: Protocol fee treasury pubkey stored in config
    pub treasury: UncheckedAccount<'info>,
    /// Official USDC SPL Token Mint allowed for all bonds
    pub approved_usdc_mint: Box<Account<'info, Mint>>,
    #[account(
        init,
        payer = admin,
        space = 8 + ProtocolConfig::INIT_SPACE,
        seeds = [b"protocol_config"],
        bump
    )]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateWatchers<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut,
        seeds = [b"protocol_config"],
        bump = protocol_config.bump,
        constraint = protocol_config.admin == admin.key() @ ProofSlaError::UnauthorizedAdmin
    )]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,
}

#[derive(Accounts)]
#[instruction(service_id: String)]
pub struct RegisterProvider<'info> {
    #[account(mut)]
    pub provider_authority: Signer<'info>,
    #[account(mut, seeds = [b"protocol_config"], bump = protocol_config.bump)]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,
    #[account(
        constraint = usdc_mint.key() == protocol_config.approved_usdc_mint @ ProofSlaError::InvalidUsdcMint
    )]
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        constraint = provider_usdc_account.mint == usdc_mint.key(),
        constraint = provider_usdc_account.owner == provider_authority.key()
    )]
    pub provider_usdc_account: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = provider_authority,
        space = 8 + ProviderBond::INIT_SPACE,
        seeds = [b"provider_bond", provider_authority.key().as_ref(), service_id.as_bytes()],
        bump
    )]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
    #[account(
        init,
        payer = provider_authority,
        token::mint = usdc_mint,
        token::authority = provider_bond,
        seeds = [b"bond_vault", provider_bond.key().as_ref()],
        bump
    )]
    pub bond_vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct TopUpBond<'info> {
    #[account(mut)]
    pub provider_authority: Signer<'info>,
    #[account(
        mut,
        has_one = bond_vault,
        constraint = provider_bond.authority == provider_authority.key()
    )]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
    #[account(
        mut,
        constraint = provider_usdc_account.mint == provider_bond.usdc_mint,
        constraint = provider_usdc_account.owner == provider_authority.key()
    )]
    pub provider_usdc_account: Box<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub bond_vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct DeactivateProvider<'info> {
    pub provider_authority: Signer<'info>,
    #[account(
        mut,
        constraint = provider_bond.authority == provider_authority.key()
    )]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
}

#[derive(Accounts)]
pub struct RegisterSubscriber<'info> {
    /// Provider MUST sign enrollment so attackers cannot self-enroll with fake plan amounts
    #[account(mut)]
    pub provider_authority: Signer<'info>,
    #[account(
        constraint = provider_bond.authority == provider_authority.key(),
        constraint = provider_bond.is_active @ ProofSlaError::ProviderInactive
    )]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
    /// CHECK: Customer Solana wallet receiving automatic rebates
    pub customer_wallet: UncheckedAccount<'info>,
    #[account(
        constraint = customer_usdc_account.mint == provider_bond.usdc_mint,
        constraint = customer_usdc_account.owner == customer_wallet.key()
    )]
    pub customer_usdc_account: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = provider_authority,
        space = 8 + SubscriberPolicy::INIT_SPACE,
        seeds = [b"subscriber", provider_bond.key().as_ref(), customer_wallet.key().as_ref()],
        bump
    )]
    pub subscriber_policy: Box<Account<'info, SubscriberPolicy>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UnsubscribeCustomer<'info> {
    pub provider_authority: Signer<'info>,
    #[account(
        constraint = provider_bond.authority == provider_authority.key()
    )]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
    #[account(
        mut,
        constraint = subscriber_policy.provider_bond == provider_bond.key()
    )]
    pub subscriber_policy: Box<Account<'info, SubscriberPolicy>>,
}

#[derive(Accounts)]
pub struct RecordSlaBreach<'info> {
    #[account(mut)]
    pub relayer: Signer<'info>,
    #[account(mut, seeds = [b"protocol_config"], bump = protocol_config.bump)]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,
    #[account(mut)]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
    #[account(
        init,
        payer = relayer,
        space = 8 + IncidentRecord::INIT_SPACE,
        seeds = [b"incident", provider_bond.key().as_ref(), &provider_bond.next_incident_id.to_le_bytes()],
        bump
    )]
    pub incident_record: Box<Account<'info, IncidentRecord>>,
    /// CHECK: Verified via address constraint to Solana's native Instructions sysvar
    #[account(address = ix_sysvar::ID)]
    pub instructions_sysvar: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct DistributeRebateBatch<'info> {
    #[account(seeds = [b"protocol_config"], bump = protocol_config.bump)]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,
    #[account(mut, has_one = bond_vault)]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
    #[account(
        mut,
        constraint = incident_record.provider_bond == provider_bond.key()
    )]
    pub incident_record: Box<Account<'info, IncidentRecord>>,
    #[account(mut)]
    pub bond_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = treasury_usdc_account.mint == provider_bond.usdc_mint,
        constraint = treasury_usdc_account.owner == protocol_config.treasury
    )]
    pub treasury_usdc_account: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct RequestWithdrawal<'info> {
    pub provider_authority: Signer<'info>,
    #[account(
        mut,
        constraint = provider_bond.authority == provider_authority.key()
    )]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
}

#[derive(Accounts)]
pub struct ExecuteWithdrawal<'info> {
    #[account(mut)]
    pub provider_authority: Signer<'info>,
    #[account(
        mut,
        has_one = bond_vault,
        constraint = provider_bond.authority == provider_authority.key()
    )]
    pub provider_bond: Box<Account<'info, ProviderBond>>,
    #[account(mut)]
    pub bond_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = provider_usdc_account.mint == provider_bond.usdc_mint,
        constraint = provider_usdc_account.owner == provider_authority.key()
    )]
    pub provider_usdc_account: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

// ============================================================================
// State Accounts (PDAs)
// ============================================================================

#[account]
#[derive(InitSpace)]
pub struct ProtocolConfig {
    pub admin: Pubkey,
    pub treasury: Pubkey,
    pub approved_usdc_mint: Pubkey,
    #[max_len(5)]
    pub watchers: Vec<Pubkey>,
    pub quorum_threshold: u8,
    pub protocol_fee_bps: u16,
    pub total_providers: u64,
    pub total_incidents_settled: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct ProviderBond {
    pub authority: Pubkey,
    #[max_len(32)]
    pub service_id: String,
    pub endpoint_hash: [u8; 32],
    pub usdc_mint: Pubkey,
    pub bond_vault: Pubkey,
    pub sla_target_bps: u16,
    pub max_latency_ms: u32,
    pub rebate_bps: u16,
    pub cooldown_secs: i64,
    pub locked_bond_usdc: u64,
    pub total_refunded_usdc: u64,
    pub total_breaches: u64,
    pub next_incident_id: u64,
    pub last_breach_ts: i64,
    pub created_at: i64,
    pub withdrawal_requested_at: i64,
    pub pending_withdrawal_usdc: u64,
    pub is_active: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct SubscriberPolicy {
    pub provider_bond: Pubkey,
    pub customer_wallet: Pubkey,
    pub customer_usdc_account: Pubkey,
    pub monthly_plan_usdc: u64,
    pub period_start_ts: i64,
    pub period_rebates_received: u64,
    pub total_rebates_received: u64,
    pub last_settled_incident_id: u64,
    pub is_active: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct IncidentRecord {
    pub provider_bond: Pubkey,
    pub incident_id: u64,
    pub timestamp: i64,
    pub http_status: u16,
    pub avg_latency_ms: u32,
    pub quorum_count: u8,
    pub attestation_root: [u8; 32],
    pub subscribers_paid: u32,
    pub total_rebate_usdc: u64,
    pub protocol_fee_usdc: u64,
    pub bump: u8,
}

// ============================================================================
// Events & Errors
// ============================================================================

#[event]
pub struct ProviderRegistered {
    pub provider_bond: Pubkey,
    pub authority: Pubkey,
    pub service_id: String,
    pub initial_bond_usdc: u64,
    pub sla_target_bps: u16,
    pub rebate_bps: u16,
}

#[event]
pub struct SlaBreachRecorded {
    pub provider_bond: Pubkey,
    pub incident_id: u64,
    pub quorum_count: u8,
    pub http_status: u16,
    pub avg_latency_ms: u32,
    pub timestamp: i64,
}

#[event]
pub struct RebateBatchDistributed {
    pub provider_bond: Pubkey,
    pub incident_id: u64,
    pub batch_paid_count: u32,
    pub batch_rebates_usdc: u64,
    pub remaining_bond_usdc: u64,
}

#[error_code]
pub enum ProofSlaError {
    #[msg("Unauthorized protocol admin.")]
    UnauthorizedAdmin,
    #[msg("Watcher set must contain between 3 and 5 unique authorized keys.")]
    InvalidWatcherSet,
    #[msg("Quorum threshold must be between 2 and watcher count.")]
    InvalidQuorum,
    #[msg("Protocol fee cannot exceed 500 bps (5%).")]
    FeeTooHigh,
    #[msg("Token mint does not match the official approved USDC mint.")]
    InvalidUsdcMint,
    #[msg("Service ID must be 1 to 32 ASCII characters.")]
    InvalidServiceId,
    #[msg("SLA target must be between 90.00% (9000 bps) and 100.00% (10000 bps).")]
    InvalidSlaTarget,
    #[msg("Max latency threshold must be at least 50ms.")]
    InvalidLatencyLimit,
    #[msg("Rebate must be between 0.5% (50 bps) and 50% (5000 bps).")]
    InvalidRebateBps,
    #[msg("Initial bond deposit must be greater than zero.")]
    ZeroBondDeposit,
    #[msg("Cooldown period must be at least 60 seconds.")]
    CooldownTooShort,
    #[msg("Monthly plan amount must be greater than zero.")]
    InvalidPlanAmount,
    #[msg("Subscriber monthly plan cannot exceed the provider's locked bond.")]
    PlanExceedsBond,
    #[msg("Provider bond is not active.")]
    ProviderInactive,
    #[msg("Submitted telemetry does not violate the provider's SLA threshold.")]
    SlaNotBreached,
    #[msg("Invalid or malformed Ed25519 signature verification instruction.")]
    InvalidEd25519Instruction,
    #[msg("Watcher cryptographic signature quorum threshold not reached.")]
    QuorumNotMet,
    #[msg("Cooldown period has not elapsed since last breach.")]
    CooldownActive,
    #[msg("Submitted watcher is not in the authorized registry.")]
    UnauthorizedWatcher,
    #[msg("Duplicate watcher signature detected.")]
    DuplicateWatcher,
    #[msg("Invalid subscriber accounts batch (max 8 per transaction).")]
    InvalidSubscriberBatch,
    #[msg("Subscriber policy does not match provider bond or token account.")]
    SubscriberMismatch,
    #[msg("Subscriber policy is inactive.")]
    SubscriberInactive,
    #[msg("Subscriber already settled for this incident.")]
    AlreadySettledForIncident,
    #[msg("Insufficient locked bond balance to cover subscriber rebate.")]
    InsufficientBond,
    #[msg("A withdrawal notice is already pending.")]
    WithdrawalAlreadyPending,
    #[msg("No withdrawal request pending.")]
    NoWithdrawalPending,
    #[msg("7-day withdrawal notice timelock is still active.")]
    WithdrawalTimelockActive,
    #[msg("Withdrawal execution window (48h after unlock) has expired — submit a new request.")]
    WithdrawalExpired,
    #[msg("Withdrawals are blocked during the 7-day post-breach settlement window.")]
    RecentBreachSettlementWindow,
    #[msg("Checked arithmetic overflow.")]
    MathOverflow,
}
