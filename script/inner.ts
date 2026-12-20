/** Prints abi.encode(Poseidon(secret)) for the Foundry tests. */
import { numberToHex } from "viem";

import { innerOf } from "../web/src/lib/record.ts";

process.stdout.write(numberToHex(innerOf(BigInt(process.argv[2])), { size: 32 }));
process.exit(0);
