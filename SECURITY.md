# Security

Topeng runs on BSC testnet. The contracts have fork tests with real proofs, and the circuit has its own tests. No outside firm has audited the circuit, the contracts or the generated verifier, so do not use them with real funds.

## Reporting a problem

Open an issue at https://github.com/irham3/topeng/issues. If the details would put someone at risk, leave them out of the issue, say that you have a private report, and the maintainer will arrange a channel.

## Scope

In scope: `contracts/`, `circuits/`, `web/`, `functions/` and `script/`. The files under `contracts/openfour/` come from OpenFour; report problems in them to that project.

Known limits and accepted weaknesses are listed in [THREAT-MODEL.md](THREAT-MODEL.md).
