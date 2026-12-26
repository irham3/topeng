![A carved head labelled meme creator behind a painted mask. Tags show the new wallet, one proven launch, and the old wallet hidden from buyers](docs/banner.jpg)

# Topeng

Topeng lets a meme creator launch from a fresh wallet on OpenFour and still prove a graduation record, without revealing which earlier launches were theirs.

<p>
  <a href="https://www.bnbchain.org"><picture><source media="(prefers-color-scheme: dark)" srcset="web/public/brand/partners/bnb-chain-symbol.svg"><img src="web/public/brand/partners/bnb-chain-symbol-black.svg" alt="" width="28" height="28" align="center"></picture></a>&nbsp; Built on <a href="https://www.bnbchain.org">BNB Chain</a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://four.meme"><img src="web/public/brand/partners/fourmeme-square.svg" alt="" width="28" height="29" align="center"></a>&nbsp; Uses OpenFour by <a href="https://four.meme">Four.meme</a>
</p>

[![License: MIT](https://img.shields.io/badge/license-MIT-d9a62e)](LICENSE)

Four.meme / OpenFour track, BNB Chain Privacy Hackathon. [Live page](https://topeng-one.vercel.app) · [Judging map](docs/submission.md) · [Threat model](THREAT-MODEL.md) · Demo video: recorded, not uploaded yet

## Judge it in three steps

1. Open [topeng-one.vercel.app](https://topeng-one.vercel.app) and press "New wallet, 1 launch proven". The tags show what a buyer sees before and after.
2. Pick a mask on the rack and press "Prove it and turn the rack". Your browser makes a real zero-knowledge proof. No wallet needed.
3. Run `npm run e2e` against the local fork to see a launch, a proof checked on chain, a sold-out curve, and three refusals. [Commands](#run-it).

## The problem

Four.meme counts [1.89 million tokens from 248 thousand creators](https://four-meme.gitbook.io/four.meme/) (September 2026), so a creator launches between seven and eight tokens on average. To be trusted, a creator has to launch from a wallet with history. That wallet shows every earlier token, what they sold, and where the money went. A new wallet hides all of it and throws the history away with it.

![Eight identical masks after the proof: a buyer gets the tier, a tree root and a one-time marker, and not which record](docs/proof.jpg)

## What is on the page

- **The bench.** Compare a launch from the old wallet, from a new one with a proof, and one the contract refuses because too few people hold that record.
- **The rack.** Eight example records made in your browser and a real proof that you hold one. It runs off chain.
- **The stage.** Attach, buy and settle in any order. Gas and hashes come from a run recorded on a local fork, and the refusals are the contracts' own.
- **The order sheet.** With a deployment it launches, proves, buys and settles for real. The hosted copy has no deployment yet, so there it replays the recorded run and says so.

![The order sheet after a launch on the local fork: token created, record proven, proof attached](docs/launch.jpg)

## How it works

```mermaid
flowchart LR
  A["Old wallet launches on OpenFour"] -->|"attaches hash of a secret key"| B["Curve sells out"]
  B -->|"settle"| C[("Record tree: tier + 1")]
  C -->|"proof made in the browser"| D["New wallet shows the tier"]
```

```mermaid
sequenceDiagram
  participant W as New wallet (browser)
  participant O as OpenFour
  participant R as TopengRegistry
  W->>O: createToken with the Topeng preset
  W->>R: read RecordAdded leaves
  W->>W: prove one unused record of tier N
  W->>R: attachProven(token, tier, nullifier, next hash, proof)
  R->>R: verify proof, store nullifier
  Note over R: buyers see tier N, not which record
```

1. A creator launches with the Topeng preset and attaches the hash of a new secret key. Nobody can buy before that.
2. When the bonding curve sells out and migrates, `settle` adds a record one tier higher to a Merkle tree. If it does not sell out in 7 days, the creator gets the record back one tier lower.
3. On the next launch, from any wallet, the browser proves it holds one unused record of a given tier. The chain sees the tier and a one-time nullifier, not which record.

The creator wallet's own tokens are locked for 3 days after launch.

| Part | File |
|---|---|
| Record tree, nullifiers, rules | `contracts/TopengRegistry.sol` |
| OpenFour trade module (no buys before attach) | `contracts/TopengTradeModule.sol` |
| Token with creator lock | `contracts/TopengToken.sol` |
| Circuit (Noir, about 32k gates) | `circuits/src/main.nr` |
| Generated UltraHonk verifier | `contracts/HonkVerifier.sol` |
| In-browser prover | `web/src/lib/prove.ts` |

On the fork, `attachProven` used about 0.97M gas and `settle` about 0.74M. In a desktop browser a proof took between 5 and 11 seconds on a busy laptop, with threads on.

## What a buyer sees

| About a launch | From a known wallet | From a new wallet with Topeng |
|---|---|---|
| Creator wallet | The same one as before | A new one |
| Earlier tokens and sales | Visible | Hidden |
| Track record | Every launch, one by one | A tier: that many earlier launches sold out their curve |
| Which record was used | Not applicable | Hidden among unused records of that tier |
| How the wallet was funded | Visible | Still visible |

## Privacy limits

- **Funding.** A new wallet funded from a known one is linked on chain.
- **Crowd size.** You can only be as hidden as the number of unused records at your tier.
- **Metadata.** The same IP address, RPC account or launch hour links two launches.
- **Demand.** A creator can buy their own curve from other wallets, so a tier costs fees and slippage and proves no real buyers.
- **Other wallets.** The lock covers the declared creator wallet only.
- **Misuse.** A creator with a bad past can leave it behind, as they can today with any new wallet. A launch without a record says "None shown", and a record that is shown is at stake: it loses a tier if the curve does not sell out. [What that stops and what it does not](THREAT-MODEL.md#misuse-hiding-a-bad-history).
- **Unaudited.**

The full list is in [THREAT-MODEL.md](THREAT-MODEL.md).

## Why it belongs on OpenFour

- **It needs OpenFour's hooks.** The trade module refuses buys until a record is attached, the token locks its creator, and the registry reads OpenFour's own phase to decide whether a curve sold out. Without them a tier would be a claim.
- **A tier can mean something there.** In the week of 8 to 14 December 2026, 13 of 19,719 Four.meme launches graduated, by [Bitquery's count](https://bitquery.io/blog/fourmeme-pancakeswap-new-token-listener). The same rarity keeps the crowd small, which is the main limit on privacy.
- **No new form for creators.** The module takes empty trade parameters, so OpenFour's create form works as it is. It needs one extra step after create, and a tier on the token page.

What OpenFour would have to review is in [docs/openfour-submission.md](docs/openfour-submission.md).

## Real and simulated

| Piece | State |
|---|---|
| Contracts, circuit, verifier, browser proof | Real |
| The eight records on the rack | Example data, proved and verified in your browser, never on chain |
| OpenFour Core and Registry in the simulation | Real BSC testnet bytecode and state, on a local fork |
| Registering the preset | The fork impersonates the OpenFour owner |
| OpenFour create signature | Signed by our own endpoint, standing in for OpenFour's API |
| The order sheet on the hosted page | Replay of a run recorded on the local fork |
| Wallets and token names on the bench | Made up for the drawing |
| Demo wallets and demo record key | Public anvil test accounts, local only |

## Run it

Needs Node 24, [Foundry](https://getfoundry.sh) and an internet connection (the fork reads BSC testnet).

```bash
npm run setup
npm run chain
```

In a second terminal:

```bash
npm run demo
npm run dev
```

Open http://localhost:5173. The demo seeds three graduated launches and gives the browser the key of one of them. Go to "Launch a token", keep the new wallet and the tier 1 record, and launch. Then buy out the curve and settle under "Check a launch". The next key is tier 2.

If calls start failing with "Archive requests require a personal token", the fork is too old for the public RPC. Restart `npm run chain` and run `npm run demo` again.

Tests (fork tests with real proofs, about 80 seconds, plus circuit tests):

```bash
npm test
npm run test:circuit
```

With the fork running and `npm run demo` done, this plays launch, proof, buy and settle through the page's own chain code, and checks that three wrong moves are refused:

```bash
npm run e2e
```

`npm run circuit` rebuilds the circuit and verifier with nargo 1.0.0-beta.22 and bb 5.0.0-nightly.20260522.

### One run on BSC testnet

This has not been run on the public chain yet. Rehearse it first on a private fork:

```bash
npm run testnet:rehearse
```

The rehearsal impersonates nobody. Its one shortcut is a new wallet that starts with the budget the real run asks for, 0.00555 tBNB. Then put a funded `DEPLOYER_PRIVATE_KEY` in `.env` and run the same code on BSC testnet:

```bash
npm run testnet
```

It deploys our own OpenFour set and Topeng, sells out three launches to fill a tier, checks a proof on chain from a fourth wallet, sells that launch out too, and sends three wrong moves that end as failed transactions. Addresses, hashes and gas go to `testnet/run.json`. If it stops, run it again and it continues.

The OpenFour set is ours. It has new proxies that point at the implementations OpenFour published on testnet, and our key owns it and signs its creates. OpenFour did not deploy, review or register it.

| Measured on the fork | |
|---|---|
| Gas | 44.6 million, of which 12.6 million is one-time set-up of the OpenFour set and Topeng |
| Leaves the deployer | 0.0046 tBNB at 0.1 gwei, 0.0023 at 0.05 (`GAS_PRICE_GWEI=0.05`) |
| Raise per launch | 0.00001 tBNB |

Three things this run does not show:

- Privacy. One key funds every launch wallet and buys every curve, so anyone can link them. The run shows that the contracts accept a real proof and refuse bad ones.
- A tier worth trusting. `MIN_RAISE` is 0.00001 tBNB here, so filling a tier is almost free. The deploy script's default is 1.
- OpenFour's approval, or trading by anyone else.

### On your own OpenFour set

Fork one with [openfour-docs `developer/fork-deploy`](https://github.com/four-meme-community/openfour-docs/tree/main/developer/fork-deploy), setting `SIGNER_ADDRESS` to the address that will sign creates. Then run `script/Deploy.s.sol` (its variables are listed at the top of the file), give the host `SIGNER_KEY`, `CHAIN_ID`, `PRESET_ID`, `WBNB` and `MIN_RAISE`, and publish `web/dist` with `api/sign.ts`. The hosted signer has not been run on a host.

## Addresses

Topeng is not deployed to BSC testnet or mainnet, so it has no addresses or transaction hashes of its own yet. `npm run testnet` will record them in `testnet/run.json`. The simulation reads these OpenFour contracts from BSC testnet (chain 97):

| Contract | Address |
|---|---|
| OpenFour core | `0xd6DAC7815A3B007822E0829bcDB3f193041285Db` |
| OpenFour registry | `0xE5014c0616e528B0ABF7CC120A58032c1FbE7060` |

Using it on the real OpenFour also needs OpenFour to review and register the modules.

## Next milestone

Do the [BSC testnet run](#one-run-on-bsc-testnet) and ask OpenFour to review and register the trade module and token, then replace our stand-in signer with OpenFour's create API.

## Prior work

- OpenFour interfaces and `OpenFourToken` come from [openfour-docs](https://github.com/four-meme-community/openfour-docs) (MIT SPDX headers), copied into `contracts/openfour/`.
- The note, Merkle tree and nullifier pattern is the one used by Semaphore and Tornado Cash. Carrying anonymous reputation forward follows [UniRep](https://developer.unirep.io).
- The other Four.meme privacy entries we found (sealed-bid launches, buyer allowlists, membership proofs) protect the buyer. [Proof of Reputation](https://github.com/kox3ik/proof-of-reputation-openfour) scores creators on a public wallet, so a fresh wallet starts over. We found none that lets a creator carry a record to an unlinked wallet. That search was limited.

- Page: [three.js](https://threejs.org), GSAP, Motion, Lenis, Shoelace and Phosphor icons, with Young Serif, Atkinson Hyperlegible Next and Commit Mono (SIL Open Font License). The masks and the workshop are drawn in code, after Indonesian mask carving. No scan or photo of a real mask is used.

New here: the circuit, the registry, the OpenFour trade module and token, and the browser flow.

## License

MIT. Files under `contracts/openfour/` keep their own headers.

The BNB Chain and Four.meme logos belong to their owners, who do not endorse this project ([sources](web/public/brand/partners/SOURCES.md)). The MIT license does not cover them.
