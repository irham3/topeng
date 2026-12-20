# Topeng

Topeng lets a meme creator launch from a fresh wallet on OpenFour and still prove a graduation record, without revealing which earlier launches were theirs.

Entry for the Four.meme / OpenFour track of the BNB Chain Privacy Hackathon. What you can run today is a **local simulation on a fork of BSC testnet**. It is not deployed to a public network. The [hosted page](https://topeng-one.vercel.app) shows the interface with its forms off, because it has no deployment to read yet.

## The problem

A meme creator who wants to be trusted has to launch from a wallet with history. That wallet shows every earlier token, what they bought and sold, and where the money went. A new wallet hides all of it and also throws the history away.

## How it works

1. A creator launches on OpenFour with the Topeng preset and attaches the hash of a new secret key. Nobody can buy before that.
2. When the bonding curve sells out and migrates, `settle` adds a record one tier higher to a Merkle tree.
3. On the next launch, from any wallet, the browser proves in zero knowledge that it holds one unused record of a given tier. The chain sees the tier and a one-time nullifier, not which record.

The creator wallet's own tokens are locked for 3 days after launch.

| Part | File |
|---|---|
| Record tree, nullifiers, rules | `contracts/TopengRegistry.sol` |
| OpenFour trade module (no buys before attach) | `contracts/TopengTradeModule.sol` |
| Token with creator lock | `contracts/TopengToken.sol` |
| Circuit (Noir, about 32k gates) | `circuits/src/main.nr` |
| Generated UltraHonk verifier | `contracts/HonkVerifier.sol` |
| In-browser prover | `web/src/lib/prove.ts` |

A proof took about 10 seconds in a desktop browser. On the fork, `attachProven` used about 0.97M gas and `settle` about 0.75M.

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

`npm run circuit` rebuilds the circuit and verifier. It needs nargo 1.0.0-beta.22 and bb 5.0.0-nightly.20260522.

## Real and simulated

| Piece | State |
|---|---|
| OpenFour Core and Registry | Real BSC testnet bytecode and state, on a local fork |
| Registering the preset | The fork impersonates the OpenFour owner. On testnet you use your own forked OpenFour set |
| Contracts, circuit, verifier, browser proof | Real |
| OpenFour create signature | Signed by our own endpoint, standing in for OpenFour's API |
| Demo wallets and demo record key | Public anvil test accounts, local only |
| BSC testnet or mainnet deployment | Not done |

## Limits

- A tier means "sold out its curve". A creator can buy their own curve from other wallets, so it costs fees and slippage and proves no real demand.
- The lock covers the declared creator wallet only.
- Privacy depends on how many records share a tier and on how the fresh wallet was funded. See [THREAT-MODEL.md](THREAT-MODEL.md).
- Using Topeng on the real OpenFour needs OpenFour to review and register the modules.
- Unaudited. The hosted signer in `api/sign.ts` has not been run on a host.

## Deploying to BSC testnet

1. Fork your own OpenFour set with [openfour-docs `developer/fork-deploy`](https://github.com/four-meme-community/openfour-docs/tree/main/developer/fork-deploy), using your deployer key and `SIGNER_ADDRESS` set to the address that will sign creates.
2. Deploy Topeng with the addresses from `out/fork-deployment.json`:

```bash
OPENFOUR_REGISTRY=0x... OPENFOUR_CORE=0x... OUT=web/public/deployment.json PUBLIC_RPC=https://bsc-testnet.publicnode.com \
  forge script script/Deploy.s.sol --rpc-url https://bsc-testnet.publicnode.com --broadcast --private-key "$DEPLOYER_PRIVATE_KEY"
```

3. Set `SIGNER_KEY`, `CHAIN_ID=97`, `PRESET_ID=1797000000001`, `WBNB` and `MIN_RAISE` (wei, as in the deployment file) on the host, then `npm run build` and publish `web/dist` with `api/sign.ts`.

## Prior work

- OpenFour interfaces and `OpenFourToken` come from [openfour-docs](https://github.com/four-meme-community/openfour-docs) (MIT SPDX headers), copied into `contracts/openfour/`.
- The note, Merkle tree and nullifier pattern is the one used by Semaphore and Tornado Cash. Carrying anonymous reputation forward follows the idea behind [UniRep](https://developer.unirep.io).
- Other privacy entries for Four.meme that we found (sealed-bid launches, buyer allowlists and membership proofs) protect the buyer. We found none that lets a creator carry a record to an unlinked wallet. That search was limited.

New here: the circuit, the registry, the OpenFour trade module and token, the browser flow.

## Misuse

A creator with a bad past can shed it: Topeng shows what was earned, never what went wrong, and a key holder can simply not show it. A record can also be handed or sold to someone else along with its key. Buyers should read a tier as a small signal.

## Next

Testnet deployment, a tier that counts distinct buying volume or time on curve so self-graduation costs more, and OpenFour review of the modules.

## License

MIT. Files under `contracts/openfour/` keep their own headers.
