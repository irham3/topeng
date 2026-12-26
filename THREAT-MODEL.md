# Threat model

## What is protected

The link between a creator's earlier launches and their new one. An observer of the new launch learns that its creator holds an unused record of tier N, and nothing about which record.

## Who sees what

| Observer | Sees | Does not see |
|---|---|---|
| Anyone reading the chain | Creator wallet, token, tier shown, nullifier, next commitment, every leaf and its tier | Which leaf was spent, or that two launches share a creator |
| The web host and signer | The creator wallet and launch parameters it signs, plus IP address. It could link two launches from one address | The record key |
| The RPC provider | IP address, wallets and calls it serves | The record key |

The key is created and stored in the browser (`localStorage`). Proving happens there. Anyone with the key can use the record.

## Misuse: hiding a bad history

A hidden launch history can help a bad creator. This is the main objection to Topeng, so here is what changes and what does not.

**What a bad creator can already do.** Four.meme lets anyone launch from a new wallet today. A creator with a bad past drops the wallet and starts again, and a buyer sees an address with nothing on it. Topeng does not add that ability.

**What Topeng adds against it.**

| Misuse | What the design does | What is left |
|---|---|---|
| Launch from a new wallet and say nothing about the past | A Topeng launch with no record says "None shown" in the buyer's view, and the page explains that this can mean a first launch or a creator who chose not to show one | A buyer can ignore it |
| Show a good record and hide a failed launch | Showing a record puts it at stake. The record is spent at attach and comes back only when the launch settles, one tier higher if it sold out and one tier lower if it did not. Tier 1 falls back to nothing | A launch made without the record is not connected to it, so a creator can hide failures by never staking on them |
| Reuse one record on many launches at the same time | One record, one open launch. The nullifier blocks the second | A creator with several records can open several launches |
| Launch, then sell into the first buyers | The creator wallet's tokens are locked for 3 days | Tokens bought by other wallets of the same person are not locked |
| Buy a tier by filling your own curve | Costs the curve's fees and slippage every time, and the full raise has to be funded | A rich actor can still do it. A tier is not evidence of real buyers |
| Buy or rent a key from an honest creator | The seller loses the record for good, and the buyer puts it at stake on the next launch | Nothing binds a key to a person |
| Flood a tier with your own records to shrink the honest crowd | Every record costs one sold-out curve | The real crowd can be smaller than the count shown |

**What a buyer should take from a tier.** The curves sold out along this chain of records, minus one for each staked failure. It is not an identity, an audit or a promise.

**What we chose not to build.** A blacklist, or a way for us to open a record. Both need a party who can unmask creators, and that party would hold the history Topeng exists to hide.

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
- **No public negative record.** A failed launch costs a tier in private. Buyers never see that a tier used to be higher, and a failed launch made without a record costs nothing.
- **Copied commitment.** Someone can attach another creator's next commitment to their own launch. They gain nothing, since only the secret holder can spend it. The extra leaf shares the holder's nullifier, so only one of them can ever be spent and the other pads the crowd count.
- **Root history.** A proof built on a root older than the last 64 insertions fails and must be rebuilt.
- **Signer.** Whoever holds OpenFour's signer key controls which tokens can be created. The demo signer signs only the launch shape the web app builds (name and symbol free), for anyone who asks. There is no login. It signs up to 6 launches an hour for a wallet and 20 for a network, so someone with many wallets and addresses can still use more. Nobody has to prove that a wallet is theirs, so a stranger can use up another wallet's six for an hour. The counters hold the wallet, and a keyed hash of the address that changes every hour. They are never stored together.
- **List of records.** The page gets old records from our host. A wrong or short list cannot produce a false tier: the page compares it with the registry's root before it proves, and the registry checks the proof. It can stop a creator from proving until the list is right.
- **Registry owner.** The owner of the OpenFour set can replace modules and the token implementation behind the preset.
- **Failed launches.** After 7 days the creator can give up on a launch that did not sell out. The record comes back one tier lower, and tier 1 does not come back. The old token keeps showing the tier it was launched with.
- **Unsettled launches.** Anyone can settle a sold-out launch, so a creator cannot be stopped from earning. Only the creator can give up on a failed one, and until then the record stays locked away.
- **Unaudited.** The circuit, contracts and generated verifier have tests but no external review. The proof system relies on the BN254 universal setup used by Barretenberg.
