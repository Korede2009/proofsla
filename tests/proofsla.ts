import * as anchor from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram, SYSVAR_INSTRUCTIONS_PUBKEY } from "@solana/web3.js";
import * as nacl from "tweetnacl";
import {
  deriveProtocolConfigPda,
  deriveProviderBondPda,
  deriveBondVaultPda,
  deriveSubscriberPolicyPda,
  deriveIncidentRecordPda,
  buildBreachAttestationMessage,
  createWatcherVerifyInstruction,
} from "../sdk/proofsla-client";

describe("ProofSLA Anchor Program Security & Settlement Suite", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  it("derives deterministic PDAs and builds valid Ed25519 precompile attestation instructions", () => {
    const authority = Keypair.generate().publicKey;
    const customer = Keypair.generate().publicKey;
    const watcher = Keypair.generate();

    const [configPda] = deriveProtocolConfigPda();
    const [bondPda] = deriveProviderBondPda(authority, "helios-ai-api");
    const [vaultPda] = deriveBondVaultPda(bondPda);
    const [subPda] = deriveSubscriberPolicyPda(bondPda, customer);
    const [incidentPda] = deriveIncidentRecordPda(bondPda, 1n);

    const attestationRoot = new Uint8Array(32).fill(7);
    const msg = buildBreachAttestationMessage({
      providerBondPda: bondPda,
      incidentId: 1n,
      httpStatus: 503,
      avgLatencyMs: 1450,
      attestationRoot,
    });

    const sig = nacl.sign.detached(msg, watcher.secretKey);
    const ix = createWatcherVerifyInstruction({
      watcherPubkey: watcher.publicKey,
      message: msg,
      signature: sig,
    });

    if (!configPda || !vaultPda || !subPda || !incidentPda) {
      throw new Error("PDA derivation failed");
    }
    if (msg.length !== 89) {
      throw new Error(`Expected 89-byte canonical attestation, got ${msg.length}`);
    }
    if (ix.data[0] !== 1) {
      throw new Error("Expected single-signature Ed25519 precompile instruction");
    }
    console.log("Verified PDAs + 89-byte Ed25519 attestation instruction:", {
      configPda: configPda.toBase58(),
      bondPda: bondPda.toBase58(),
      incidentPda: incidentPda.toBase58(),
      instructionsSysvar: SYSVAR_INSTRUCTIONS_PUBKEY.toBase58(),
      systemProgram: SystemProgram.programId.toBase58(),
    });
  });
});
