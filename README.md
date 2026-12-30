![A carved mask, half bare bone and half red lacquer, beside the page a buyer sees: one sold-out launch, proven](docs/banner.jpg)

# Topeng

Topeng lets a meme creator launch from a fresh wallet on OpenFour and still prove a graduation record, without revealing which earlier launches were theirs.

<p>
  <a href="https://www.bnbchain.org"><picture><source media="(prefers-color-scheme: dark)" srcset="web/public/brand/partners/bnb-chain-symbol.svg"><img src="web/public/brand/partners/bnb-chain-symbol-black.svg" alt="" width="28" height="28" align="center"></picture></a>&nbsp; Built on <a href="https://www.bnbchain.org">BNB Chain</a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://four.meme"><img src="web/public/brand/partners/fourmeme-square.svg" alt="" width="28" height="29" align="center"></a>&nbsp; Uses OpenFour by <a href="https://four.meme">Four.meme</a>
</p>

[![License: MIT](https://img.shields.io/badge/license-MIT-1c1a18)](LICENSE)

Four.meme / OpenFour track, BNB Chain Privacy Hackathon. [Live page](https://topeng-app.pages.dev), [app](https://topeng-app.pages.dev/app), [docs](https://topeng-app.pages.dev/docs), [judging map](docs/submission.md), [threat model](THREAT-MODEL.md), [demo film, 2:07](https://youtu.be/Dp3fDfs0eoI)

## Use it

Open [topeng-app.pages.dev/app](https://topeng-app.pages.dev/app). There is nothing to clone or install. Checking a token and making a sample proof need no wallet. The [front page](https://topeng-app.pages.dev) explains the idea.

1. **Check a token.** Paste a token address under "Check a token" and the app reads from BSC testnet what its creator has proven. The answer has its own link, so you can send it to someone. [Arjuna](https://topeng-app.pages.dev/app?token=0x62c3557CF403FAbB331283463eD558e1373c7044#check) shows a proven tier 1.
2. **Launch from your own wallet.** Under "Launch", press "Connect wallet". The app switches your wallet to BSC testnet, says how much test BNB is missing and links to a faucet. Then you launch, send buyers the link, buy your curve, settle it into a record, and show that record from a second wallet.
3. **Make a sample proof.** Under "Sample proof", pick a mask and press "Prove it". The records are examples, and the zero-knowledge proof is a real one, made and checked in your browser.

Step 2 is open since 30 December 2026. We ran it end to end on a fork of BSC testnet, and no visitor has launched on the public chain yet. Our create signer signs up to 6 launches an hour for a wallet. If it does not answer, the app says that launches are not open and you can still prepare one. A launch that is interrupted goes on from the same step, and nothing is sent twice. The [docs page](https://topeng-app.pages.dev/docs) has every step.

To read a creator's tier in your own app, one contract call is enough: [copy it from the docs](https://topeng-app.pages.dev/docs#read).

![The launch form beside the mask, after a launch from a wallet on a fork of BSC testnet](docs/launch.jpg)

## The problem

Four.meme counts [1.89 million tokens from 248 thousand creators](https://four-meme.gitbook.io/four.meme/) (September 2026), so a creator launches between seven and eight tokens on average. To be trusted, a creator has to launch from a wallet with history. That wallet shows every earlier token, what they sold, and where the money went. A new wallet hides all of it and throws the history away with it.

![Eight identical masks after the proof: a buyer gets tier 1, a tree root and a one-time marker, and not which record](docs/proof.jpg)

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
  W->>R: read RecordAdded leaves
  W->>W: prove one unused record of tier N, bound to the next token's address
  W->>O: createToken with the Topeng preset
  W->>R: attachProven(token, tier, nullifier, next hash, proof)
  R->>R: verify proof, store nullifier
  Note over R: buyers see tier N, not which record
```

1. A creator launches with the Topeng preset and attaches the hash of a new secret key. Nobody can buy before that.
2. When the bonding curve sells out and migrates, `settle` adds a record one tier higher to a Merkle tree. If it does not sell out in 7 days, the creator gets the record back one tier lower.
3. On the next launch, from any wallet, the browser proves it holds one unused record of a given tier. It does so before the token is created, so a proof that fails costs nothing. The chain sees the tier and a one-time nullifier, not which record.

The creator wallet's own tokens are locked for 3 days after launch.

| Part | File |
|---|---|
| Record tree, nullifiers, rules | `contracts/TopengRegistry.sol` |
| OpenFour trade module (no buys before attach) | `contracts/TopengTradeModule.sol` |
| Token with creator lock | `contracts/TopengToken.sol` |
| Circuit (Noir, about 32k gates) | `circuits/src/main.nr` |
| Generated UltraHonk verifier | `contracts/HonkVerifier.sol` |
| In-browser prover | `web/src/lib/prove.ts` |

On BSC testnet, `attachProven` used 966,525 gas and `settle` 544,136. In a desktop browser a proof took between 5 and 17 seconds on a busy laptop, with threads on.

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
| The eight records under "Sample proof" | Example data, proved and verified in your browser, never on chain |
| The run on public BSC testnet | Real transactions, on an OpenFour set we deployed ourselves. One key funds every wallet in it |
| OpenFour Core and Registry on the local fork | Real BSC testnet bytecode and state. The fork impersonates the OpenFour owner to register the preset |
| OpenFour create signature | Signed by our own endpoint, standing in for OpenFour's API. It signs up to 6 launches an hour for a wallet and 20 for a network |
| The list of records | Kept in [`testnet/records.json`](testnet/records.json) and by our host, because public RPCs drop old events. Before a proof the page checks the list against the registry's root |
| The example beside "Launch" | One launch from our testnet run, with links to its transactions |
| "Launch" from your own wallet | Real transactions on BSC testnet, open to anyone. Tested on a fork of it. No visitor launch on the public chain yet |
| "Check a token" on the hosted page | Read from BSC testnet |
| "Your old wallet" on the first screen | An example: three testnet tokens shown as if one wallet had made them |
| Demo wallets and demo record key | Public anvil test accounts, local only |

## Addresses

BSC testnet, chain 97. The OpenFour contracts in this table are our own deployment: new proxies over the implementations OpenFour published. OpenFour did not deploy, review or register them. Nothing is on mainnet, and the source is not verified on BscScan yet.

| Contract | Address |
|---|---|
| Topeng registry | [`0x460990aEDFA1d86C9caCecF152729573446e64Ce`](https://testnet.bscscan.com/address/0x460990aEDFA1d86C9caCecF152729573446e64Ce) |
| Topeng trade module | [`0x8c2A131295b0b8c2429fBBB8997bE02b42a04F63`](https://testnet.bscscan.com/address/0x8c2A131295b0b8c2429fBBB8997bE02b42a04F63) |
| Topeng token implementation | [`0xf258bfFeAA3D5C099ae5180800Cc172896Ee2cF5`](https://testnet.bscscan.com/address/0xf258bfFeAA3D5C099ae5180800Cc172896Ee2cF5) |
| Proof verifier | [`0x08992ABEE439A9a850D0e32e20fE8b93578cc33f`](https://testnet.bscscan.com/address/0x08992ABEE439A9a850D0e32e20fE8b93578cc33f) |
| OpenFour core, our deployment | [`0xC081E14f4c88d616DAFC705d764461e94739c905`](https://testnet.bscscan.com/address/0xC081E14f4c88d616DAFC705d764461e94739c905) |
| OpenFour registry, our deployment | [`0x9c57652aE1C913511F9205DD3b39382F55272408`](https://testnet.bscscan.com/address/0x9c57652aE1C913511F9205DD3b39382F55272408) |
| OpenFour fee router, our deployment | [`0x28b660d8f0Af14b25612903f592D5D07266C65c6`](https://testnet.bscscan.com/address/0x28b660d8f0Af14b25612903f592D5D07266C65c6) |
| OpenFour create deployer, our deployment | [`0xbD8f65450b93beCC18c171fb20b8555AA7DaE3DA`](https://testnet.bscscan.com/address/0xbD8f65450b93beCC18c171fb20b8555AA7DaE3DA) |

The launch that carried a proof, and the three moves the contracts refused. The refusals are on chain as failed transactions:

| Step | Transaction | Result |
|---|---|---|
| Create the token from a new wallet | [`0x3606275c…bda96a`](https://testnet.bscscan.com/tx/0x3606275c8c801db7cc1c19b3f53ef25e423e1a9294266066dba325f70cbda96a) | Success |
| Check the proof and attach tier 1 | [`0x33554eca…72af15`](https://testnet.bscscan.com/tx/0x33554eca2f44175f2c86dcb87e46c3258e46e1528b3c40a8f8c12ff73872af15) | Success |
| Buy the whole curve | [`0xef65c6c9…080695`](https://testnet.bscscan.com/tx/0xef65c6c987e4aa789ecad2e417da7ebae29c3a88f61ec96e9cf3309a45080695) | Success |
| Settle, tier 2 earned | [`0x84b295ae…f68e97`](https://testnet.bscscan.com/tx/0x84b295ae6518be074eabb1d8f06a495fa9cfab04eaa36fd8563cf5cde7f68e97) | Success |
| Buy before a record is attached | [`0x93b8cb68…880bbc`](https://testnet.bscscan.com/tx/0x93b8cb6876a6198ac4026f4db28a17526e5dc21a3200b07d30e3268f42880bbc) | Refused, `CoreErrBudgetNotExecutable` |
| Show the same record twice | [`0x64cad572…461961`](https://testnet.bscscan.com/tx/0x64cad572a0c73e573473902f95c91e99bc5f8077a897c27c0b7524ddb5461961) | Refused, `NullifierSpent` |
| Show a tier only one record has | [`0x35cc8201…058111`](https://testnet.bscscan.com/tx/0x35cc82018214d05c2c1de75b6455756dd296a1463ad5980bb1669de7f4058111) | Refused, `SetTooSmall` |

All 46 transactions are in [`testnet/run.json`](testnet/run.json). The failed transactions do not carry the error name on every explorer. The script read each name from a simulated call just before it sent the transaction.

The local fork and the tests use OpenFour's own testnet contracts: core `0xd6DAC7815A3B007822E0829bcDB3f193041285Db` and registry `0xE5014c0616e528B0ABF7CC120A58032c1FbE7060`. Using Topeng there needs OpenFour to review and register the modules.

## Next milestone

Ask OpenFour to review and register the trade module and token, then replace our stand-in signer with OpenFour's create API.

## Prior work

- OpenFour interfaces and `OpenFourToken` come from [openfour-docs](https://github.com/four-meme-community/openfour-docs) (MIT SPDX headers), copied into `contracts/openfour/`.
- The note, Merkle tree and nullifier pattern is the one used by Semaphore and Tornado Cash. Carrying anonymous reputation forward follows [UniRep](https://developer.unirep.io).
- The other Four.meme privacy entries we found (sealed-bid launches, buyer allowlists, membership proofs) protect the buyer. [Proof of Reputation](https://github.com/kox3ik/proof-of-reputation-openfour) scores creators on a public wallet, so a fresh wallet starts over. We found none that lets a creator carry a record to an unlinked wallet. That search was limited.

- Page: GSAP, Motion, Lenis and Phosphor icons, with Familjen Grotesk and Commit Mono (SIL Open Font License). The mask is modelled in code, after Indonesian mask carving, and rendered in Blender with [CC0 material scans](web/src/img/SOURCES.md). No scan or photo of a real mask is used.

New here: the circuit, the registry, the OpenFour trade module and token, and the browser flow.

## Contributing

You need this only to change the code. It takes Node 24, [Foundry](https://getfoundry.sh), [nargo](https://noir-lang.org/docs/getting_started/quick_start) 1.0.0-beta.22 for the circuit tests, and an internet connection (the fork reads BSC testnet).

```bash
git clone https://github.com/irham3/topeng.git
cd topeng
npm run setup
npm run chain
```

`npm run setup` installs the npm packages and puts forge-std 1.11.0 and OpenZeppelin Contracts 4.9.6 in `lib/`, which git does not track.

In a second terminal:

```bash
npm run demo
npm run dev
```

Open http://localhost:5173/app. The demo seeds three graduated launches and gives the browser the key of one of them. Go to "Launch", type a name and a symbol, keep the new wallet and the tier 1 record, and launch. Then buy out the curve and settle under "Check a token". The next key is tier 2.

If calls start failing with "Archive requests require a personal token", the fork is too old for the public RPC. Restart `npm run chain` and run `npm run demo` again.

Tests for the host functions, the contracts (on a fork, with real proofs, about 80 seconds) and the circuit:

```bash
npm test
```

It fetches the two libraries first if `lib/` is empty.

With the fork running and `npm run demo` done, this plays launch, proof, buy and settle through the page's own chain code, and checks that three wrong moves are refused:

```bash
npm run e2e
```

`npm run circuit` rebuilds the circuit and verifier with nargo 1.0.0-beta.22 and bb 5.0.0-nightly.20260522.

### One run on BSC testnet

We ran this on the public chain on 26 December 2026. The results are under [Addresses](#addresses) and in [`testnet/run.json`](testnet/run.json). To repeat it with your own key, rehearse on a private fork first. Your run overwrites `testnet/run.json`, which the page reads:

```bash
npm run testnet:rehearse
```

The rehearsal impersonates nobody. Its one shortcut is a new wallet that starts with the budget the real run asks for, 0.00555 tBNB. Then put a funded `DEPLOYER_PRIVATE_KEY` in `.env` and run the same code on BSC testnet:

```bash
npm run testnet
```

It deploys our own OpenFour set and Topeng, sells out three launches to fill a tier, checks a proof on chain from a fourth wallet, sells that launch out too, and sends three wrong moves that end as failed transactions. Addresses, hashes and gas go to `testnet/run.json`. If it stops, run it again and it continues.

The OpenFour set is ours. It has new proxies that point at the implementations OpenFour published on testnet, and our key owns it and signs its creates. OpenFour did not deploy, review or register it.

| Measured on BSC testnet | |
|---|---|
| Gas | 44.6 million, of which 12.6 million is one-time set-up of the OpenFour set and Topeng |
| Left the deployer | 0.0046 tBNB at 0.1 gwei |
| Raise per launch | 0.00001 tBNB |

Three things this run does not show:

- Privacy. One key funds every launch wallet and buys every curve, so anyone can link them. The run shows that the contracts accept a real proof and refuse bad ones.
- A tier worth trusting. `MIN_RAISE` is 0.00001 tBNB here, so filling a tier is almost free. The deploy script's default is 1.
- OpenFour's approval, or trading by anyone else.

### Hosting

The pages and their two functions (`/api/sign` and `/api/records`) run on Cloudflare Pages. `npm run signer:setup` prepares a deployment once: it creates the store for the rate limit, makes a signer key that holds no funds, hands it to Cloudflare as a secret, and has the contracts accept it. `npm run signer:setup -- --check` looks and changes nothing. Run `npm run records` before the build that opens launches, so the page starts from a current list. Without the key the app says that launches are not open.

`npm run records` moves `testnet/records.json` forward and checks it against the registry's root.

For another OpenFour set, fork one with [openfour-docs `developer/fork-deploy`](https://github.com/four-meme-community/openfour-docs/tree/main/developer/fork-deploy), run `script/Deploy.s.sol` (its variables are listed at the top of the file), and change the addresses in `testnet/run.json`.

## License

MIT. Files under `contracts/openfour/` keep their own headers.

The BNB Chain and Four.meme logos belong to their owners, who do not endorse this project ([sources](web/public/brand/partners/SOURCES.md)). The MIT license does not cover them.
