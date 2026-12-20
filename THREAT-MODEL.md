# Threat model

## What is protected

The link between a creator's earlier launches and their new one. An observer of the new launch learns that its creator holds an unused record of tier N, and nothing about which record.

## Who sees what

| Observer | Sees | Does not see |
|---|---|---|
| Anyone reading the chain | Creator wallet, token, tier shown, nullifier, next commitment, every leaf and its tier | Which leaf was spent, or that two launches share a creator |
| The web host and signer | The creator wallet and launch parameters it signs, plus IP address | The record key |
| The RPC provider | IP address, wallets and calls it serves | The record key |

The key is created and stored in the browser (`localStorage`). Proving happens there. Anyone with the key can use the record.

## Linking attacks that still work

- **Funding.** A fresh wallet funded from a known wallet is linked on-chain. Topeng cannot fix this.
- **Small crowd.** The crowd is at most the number of unused records at that tier. The contract refuses below `MIN_SET` (3 in the demo), but one actor can create several of those records, so the real crowd may be smaller than shown. High tiers have few records and can end up unusable.
- **Timing.** Launching right after your own record lands narrows the guess. So does always launching at the same hour.
- **Network metadata.** The same IP address or RPC account for both launches links them off-chain.
- **Behaviour.** Reused names, art, social accounts or liquidity habits.

## Integrity

| Risk | Handling |
|---|---|
| Spending a record twice | Nullifier stored; values at or above the field modulus are rejected so one nullifier cannot be spent under two encodings |
| Claiming a higher tier | Tier is part of the leaf and a public input |
| Replaying someone's proof | Proof binds the token address and next commitment; only the token's creator can attach |
| Fake or cheap launches | Only our OpenFour preset, WBNB quote, raise of at least `MIN_RAISE`; a launch earns a tier only after OpenFour migrates it |
| Buying before the record is set | Trade module blocks all buys until attached |
| Creator dumping at once | Creator wallet transfers locked for 3 days |

## Accepted weaknesses

- **Self-graduation.** A creator can fill their own curve from other wallets and sell after migration. The cost is fees and slippage. A tier is not evidence of real buyers.
- **Side wallets.** Tokens held by other wallets are not locked and not visible as the creator's.
- **Transfer of records.** Sharing or selling a key moves the record. Nothing binds it to a person.
- **No negative record.** A bad launch leaves no mark that must be shown.
- **Copied commitment.** Someone can attach another creator's next commitment to their own launch. They gain nothing, since only the secret holder can spend it. The extra leaf shares the holder's nullifier, so only one of them can ever be spent and the other pads the crowd count.
- **Root history.** A proof built on a root older than the last 64 insertions fails and must be rebuilt.
- **Signer.** Whoever holds OpenFour's signer key controls which tokens can be created. The demo signer signs only the launch shape the web app builds (name and symbol free), for anyone who asks. It has no rate limit or login.
- **Registry owner.** The owner of the OpenFour set can replace modules and the token implementation behind the preset.
- **Failed launches.** After 7 days the creator can take the record back and reuse it while the old token still shows the tier.
- **Unaudited.** The circuit, contracts and generated verifier have tests but no external review. The proof system relies on the BN254 universal setup used by Barretenberg.
