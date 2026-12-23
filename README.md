![Topeng: a mask split in two halves beside the product name](docs/banner.png)

# Topeng

Topeng lets a meme creator launch from a fresh wallet on OpenFour and still prove a graduation record, without revealing which earlier launches were theirs.

[![License: MIT](https://img.shields.io/badge/license-MIT-d9a62e)](LICENSE)

Four.meme / OpenFour track, BNB Chain Privacy Hackathon. [Live page](https://topeng-one.vercel.app) · [Judging map](docs/submission.md) · [Threat model](THREAT-MODEL.md) · Demo video: not recorded yet

## The problem

A meme creator who wants to be trusted has to launch from a wallet with history. That wallet shows every earlier token, what they bought and sold, and where the money went. A new wallet hides all of it and throws the history away with it.

![The Topeng page: a split mask in the middle, with what a buyer cannot see on one side and what they can on the other](docs/desktop.png)

## Try it

https://topeng-one.vercel.app

The panel under the first screen needs no wallet. Pick one of eight example records and prove you own one. Your browser makes a real zero-knowledge proof, verifies it, and shows what a buyer would learn: the tier, a tree root and a one-time marker. Nothing in it says which record you picked. That example runs off chain.

Below it, a switch shows what a buyer can see about the same example launch from a known wallet and from a new wallet with Topeng, and "How it works" follows your scroll with hashes computed from throwaway keys.

![The buyer view with Topeng switched on: earlier tokens and sales read Hidden, wallet funding stays visible](docs/observer.png)

Launching, buying and settling against the contracts is a [local simulation](#run-it).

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
2. When the bonding curve sells out and migrates, `settle` adds a record one tier higher to a Merkle tree.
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

On the fork, `attachProven` used about 0.97M gas and `settle` about 0.75M. In a desktop browser a proof took between 3 and 10 seconds.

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
- **Misuse.** A creator with a bad past can leave it behind, and a record can be handed to someone else with its key.
- **Unaudited.**

The full list is in [THREAT-MODEL.md](THREAT-MODEL.md).

## Real and simulated

| Piece | State |
|---|---|
| Contracts, circuit, verifier, browser proof | Real |
| The eight records in "Try it" | Example data, proved and verified in your browser, never on chain |
| OpenFour Core and Registry in the simulation | Real BSC testnet bytecode and state, on a local fork |
| Registering the preset | The fork impersonates the OpenFour owner |
| OpenFour create signature | Signed by our own endpoint, standing in for OpenFour's API |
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

Open http://localhost:5173. The demo seeds three graduated launches and gives the browser the key of one of them. Pick a fresh demo wallet, choose "Tier 1 record", launch, buy out the curve, settle, and the key is now tier 2.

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

### On your own OpenFour set

Fork one with [openfour-docs `developer/fork-deploy`](https://github.com/four-meme-community/openfour-docs/tree/main/developer/fork-deploy), setting `SIGNER_ADDRESS` to the address that will sign creates. Then run `script/Deploy.s.sol` (its variables are listed at the top of the file), give the host `SIGNER_KEY`, `CHAIN_ID`, `PRESET_ID`, `WBNB` and `MIN_RAISE`, and publish `web/dist` with `api/sign.ts`. The hosted signer has not been run on a host.

## Addresses

Topeng is not deployed to BSC testnet or mainnet, so it has no addresses or transaction hashes of its own yet. The simulation reads these OpenFour contracts from BSC testnet (chain 97):

| Contract | Address |
|---|---|
| OpenFour core | `0xd6DAC7815A3B007822E0829bcDB3f193041285Db` |
| OpenFour registry | `0xE5014c0616e528B0ABF7CC120A58032c1FbE7060` | Using it on the real OpenFour also needs OpenFour to review and register the modules.

## Next milestone

Deploy to BSC testnet and ask OpenFour to review and register the trade module and token, then replace our stand-in signer with OpenFour's create API.

## Prior work

- OpenFour interfaces and `OpenFourToken` come from [openfour-docs](https://github.com/four-meme-community/openfour-docs) (MIT SPDX headers), copied into `contracts/openfour/`.
- The note, Merkle tree and nullifier pattern is the one used by Semaphore and Tornado Cash. Carrying anonymous reputation forward follows [UniRep](https://developer.unirep.io).
- The other Four.meme privacy entries we found (sealed-bid launches, buyer allowlists, membership proofs) protect the buyer. We found none that lets a creator carry a record to an unlinked wallet. That search was limited.

New here: the circuit, the registry, the OpenFour trade module and token, and the browser flow.

## License

MIT. Files under `contracts/openfour/` keep their own headers.
