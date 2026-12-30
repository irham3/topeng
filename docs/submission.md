# Judging map

<p>
  <a href="https://www.bnbchain.org"><picture><source media="(prefers-color-scheme: dark)" srcset="../web/public/brand/partners/bnb-chain-symbol.svg"><img src="../web/public/brand/partners/bnb-chain-symbol-black.svg" alt="" width="28" height="28" align="center"></picture></a>&nbsp; Built on <a href="https://www.bnbchain.org">BNB Chain</a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://four.meme"><img src="../web/public/brand/partners/fourmeme-square.svg" alt="" width="28" height="29" align="center"></a>&nbsp; Uses OpenFour by <a href="https://four.meme">Four.meme</a>
</p>

Four.meme / OpenFour track, BNB Chain Privacy Hackathon. Rubric lines are quoted from the track page.

## Rubric

| Rubric line | Weight | Where it is met |
|---|---|---|
| "Show meaningful protection and explain the threat model." | 30% | [THREAT-MODEL.md](../THREAT-MODEL.md) with a [misuse section](../THREAT-MODEL.md#misuse-hiding-a-bad-history), the before and after on the first screen ([screenshot](desktop.jpg)), `contracts/TopengRegistry.sol`, `circuits/src/main.nr` |
| "Explain the value to Four.meme and BNB Chain." | 25% | [README, the problem](../README.md#the-problem) and [why it belongs on OpenFour](../README.md#why-it-belongs-on-openfour). Built as an OpenFour preset (trade module and token). The path to a listing is in [openfour-submission.md](openfour-submission.md) |
| "Show what is original about the mechanism." | 20% | [README, prior work](../README.md#prior-work): the record moves to an unlinked wallet and grows by one tier per sold-out curve |
| "Demonstrate working code, tests and security reasoning." | 15% | [Transactions on BSC testnet](../README.md#addresses), `test/` (6 fork tests with real proofs), `circuits/` (2 tests), [THREAT-MODEL.md](../THREAT-MODEL.md), [SECURITY.md](../SECURITY.md) |
| "Make participation accessible and practical." | 10% | The first screen and the proof need no wallet. The front page explains itself without JavaScript, needs no WebGL and stays still for reduced motion. "Check a token" reads testnet tokens without a wallet. The full flow runs locally with demo wallets |

## Deliverables

| Deliverable | State |
|---|---|
| Codebase | https://github.com/irham3/topeng |
| App or site | https://topeng-app.pages.dev explains, https://topeng-app.pages.dev/app is the tool. "Check a token" reads any Topeng token on BSC testnet and gives a link to the answer. "Sample proof" needs no wallet. "Launch" works from the visitor's own wallet. It was tested on a fork, with no visitor launch on the public chain yet. [Docs](https://topeng-app.pages.dev/docs) |
| Deployment | [BSC testnet addresses and transactions](../README.md#addresses), on an OpenFour set we deployed ourselves |
| X post | https://x.com/irhamtria/status/2137082689991942401 |
| Video pitch, 2 to 3 minutes | [Published, 2:12](https://youtu.be/H0ZKu0NiPHg) |
| Licensed repository with attribution | [LICENSE](../LICENSE) (MIT), [prior work](../README.md#prior-work) |
| Reproducible run | [Run it](../README.md#run-it): a local fork of BSC testnet, or `npm run testnet` with a funded key |
| Architecture and privacy model | [How it works](../README.md#how-it-works), [THREAT-MODEL.md](../THREAT-MODEL.md) |
| Tests | `npm test`, and `npm run e2e` for the whole flow on the local fork |
| Limitations and misuse risks | [Privacy limits](../README.md#privacy-limits), [misuse](../THREAT-MODEL.md#misuse-hiding-a-bad-history) |
| Next milestone | [Next milestone](../README.md#next-milestone) |
| Prior work and what is new | [Prior work](../README.md#prior-work) |
| Mocks labelled | [Real and simulated](../README.md#real-and-simulated) |

The track allows clearly labelled simulations and does not require a mainnet deployment. This entry ran on BSC testnet, and the parts that stay simulated are labelled.
