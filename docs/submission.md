# Judging map

Four.meme / OpenFour track, BNB Chain Privacy Hackathon. Rubric lines are quoted from the track page.

## Rubric

| Rubric line | Weight | Where it is met |
|---|---|---|
| "Show meaningful protection and explain the threat model." | 30% | [THREAT-MODEL.md](../THREAT-MODEL.md), the buyer view on the page ([screenshot](observer.png)), `contracts/TopengRegistry.sol`, `circuits/src/main.nr` |
| "Explain the value to Four.meme and BNB Chain." | 25% | [README, the problem](../README.md#the-problem): a creator keeps a track record on OpenFour without exposing wallet history. Built as an OpenFour preset (trade module and token) |
| "Show what is original about the mechanism." | 20% | [README, prior work](../README.md#prior-work): the record moves to an unlinked wallet and grows by one tier per sold-out curve |
| "Demonstrate working code, tests and security reasoning." | 15% | `test/` (5 fork tests with real proofs), `circuits/` (2 tests), [THREAT-MODEL.md](../THREAT-MODEL.md), [SECURITY.md](../SECURITY.md) |
| "Make participation accessible and practical." | 10% | The proof panel needs no wallet. The full flow runs locally with demo wallets |

## Deliverables

| Deliverable | State |
|---|---|
| Codebase | https://github.com/irham3/topeng |
| App or site | https://topeng-one.vercel.app. Contract forms are off: nothing is deployed to a public network |
| X post | Not yet published |
| Video pitch, 2 to 3 minutes | Not yet recorded |
| Licensed repository with attribution | [LICENSE](../LICENSE) (MIT), [prior work](../README.md#prior-work) |
| Reproducible prototype | [Run it](../README.md#run-it): a local fork of BSC testnet |
| Architecture and privacy model | [How it works](../README.md#how-it-works), [THREAT-MODEL.md](../THREAT-MODEL.md) |
| Tests | `npm test`, and `npm run e2e` for the whole flow on the local fork |
| Limitations and misuse risks | [Privacy limits](../README.md#privacy-limits) |
| Next milestone | [Next milestone](../README.md#next-milestone) |
| Prior work and what is new | [Prior work](../README.md#prior-work) |
| Mocks labelled | [Real and simulated](../README.md#real-and-simulated) |

The track allows clearly labelled simulations and does not require a mainnet deployment. This entry is a labelled simulation.
