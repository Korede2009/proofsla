import { PublicKey, Ed25519Program, TransactionInstruction } from "@solana/web3.js";

/**
 * ProofSLA Program ID (Anchor Devnet target)
 */
export const PROOFSLA_PROGRAM_ID = new PublicKey(
  "36way4DRDrjGcmJG39zYP1D3MKPgagAwjmrhKvnFjhix"
);

/**
 * Official Solana Devnet USDC Mint (Circle)
 */
export const DEVNET_USDC_MINT = new PublicKey(
  "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"
);

/**
 * Derives the global ProtocolConfig PDA.
 */
export function deriveProtocolConfigPda(
  programId: PublicKey = PROOFSLA_PROGRAM_ID
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("protocol_config")],
    programId
  );
}

/**
 * Derives a ProviderBond PDA for a given provider wallet + service ID.
 */
export function deriveProviderBondPda(
  providerAuthority: PublicKey,
  serviceId: string,
  programId: PublicKey = PROOFSLA_PROGRAM_ID
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("provider_bond"),
      providerAuthority.toBuffer(),
      Buffer.from(serviceId, "utf8"),
    ],
    programId
  );
}

/**
 * Derives the USDC Token Vault PDA locked by the ProviderBond PDA.
 */
export function deriveBondVaultPda(
  providerBondPda: PublicKey,
  programId: PublicKey = PROOFSLA_PROGRAM_ID
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("bond_vault"), providerBondPda.toBuffer()],
    programId
  );
}

/**
 * Derives a SubscriberPolicy PDA for an enrolled customer.
 */
export function deriveSubscriberPolicyPda(
  providerBondPda: PublicKey,
  customerWallet: PublicKey,
  programId: PublicKey = PROOFSLA_PROGRAM_ID
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("subscriber"),
      providerBondPda.toBuffer(),
      customerWallet.toBuffer(),
    ],
    programId
  );
}

/**
 * Derives an immutable IncidentRecord PDA using the program-assigned sequential incident ID.
 */
export function deriveIncidentRecordPda(
  providerBondPda: PublicKey,
  incidentId: bigint,
  programId: PublicKey = PROOFSLA_PROGRAM_ID
): [PublicKey, number] {
  const idBuf = Buffer.alloc(8);
  idBuf.writeBigUInt64LE(incidentId);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("incident"), providerBondPda.toBuffer(), idBuf],
    programId
  );
}

/**
 * Builds the canonical 89-byte Ed25519 attestation payload verified on-chain by `record_sla_breach`.
 */
export function buildBreachAttestationMessage(params: {
  providerBondPda: PublicKey;
  incidentId: bigint;
  httpStatus: number;
  avgLatencyMs: number;
  attestationRoot: Uint8Array;
}): Buffer {
  const idBuf = Buffer.alloc(8);
  idBuf.writeBigUInt64LE(params.incidentId);
  const statusBuf = Buffer.alloc(2);
  statusBuf.writeUInt16LE(params.httpStatus);
  const latBuf = Buffer.alloc(4);
  latBuf.writeUInt32LE(params.avgLatencyMs);

  return Buffer.concat([
    Buffer.from("PROOFSLA_V1", "utf8"),
    params.providerBondPda.toBuffer(),
    idBuf,
    statusBuf,
    latBuf,
    Buffer.from(params.attestationRoot),
  ]);
}

/**
 * Builds a Solana native Ed25519SigVerify precompile instruction for a watcher's breach signature.
 */
export function createWatcherVerifyInstruction(params: {
  watcherPubkey: PublicKey;
  message: Buffer;
  signature: Uint8Array;
}): TransactionInstruction {
  return Ed25519Program.createInstructionWithPublicKey({
    publicKey: params.watcherPubkey.toBytes(),
    message: params.message,
    signature: params.signature,
  });
}
