import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";

import { mnemonicToAccount } from "viem/accounts";
import { bytesToHex, type Hex } from "viem";
import { defineConfig, type Plugin } from "vite";

import { MAX_BODY, parseSignRequest, signCreate } from "./script/signer.ts";

const DEPLOYMENT = "web/public/deployment.json";

/** Anvil's public development key number 9. Only ever used against a local fork. */
const localSignerKey = (): Hex =>
  bytesToHex(mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: 9 }).getHdKey().privateKey!);

async function readBody(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error("body too large");
  }
  return body;
}

/** POST /api/sign: stands in for OpenFour's create API on a self-owned Registry. */
function createSigner(): Plugin {
  return {
    name: "topeng-create-signer",
    configureServer(server) {
      server.middlewares.use("/api/sign", async (request, response) => {
        if (request.method === "GET") {
          response.setHeader("content-type", "application/json");
          response.end(JSON.stringify({ ready: false }));
          return;
        }
        try {
          if (request.method !== "POST" || !request.headers["content-type"]?.startsWith("application/json")) {
            throw new Error("POST application/json only");
          }
          if (!existsSync(DEPLOYMENT)) throw new Error("run `npm run demo` first");
          const deployment = JSON.parse(readFileSync(DEPLOYMENT, "utf8"));
          const local = new URL(deployment.rpcUrl).hostname === "127.0.0.1";
          const key = (process.env.SIGNER_KEY as Hex | undefined) ?? (local ? localSignerKey() : undefined);
          if (!key) throw new Error("set SIGNER_KEY for a deployment that is not local");
          const signature = await signCreate(
            parseSignRequest(JSON.parse(await readBody(request))),
            key,
            Number(deployment.chainId),
            { presetId: BigInt(deployment.presetId), wbnb: deployment.wbnb, raiseAmount: BigInt(deployment.minRaise) },
          );
          response.setHeader("content-type", "application/json");
          response.end(JSON.stringify({ signature }));
        } catch (error) {
          response.statusCode = 400;
          response.end(error instanceof Error ? error.message : "bad request");
        }
      });
    },
  };
}

/** The page always asks for the file. A build answers `null` when there is none, or when it points at a local fork. */
const emptyDeployment = (): Plugin => ({
  name: "topeng-empty-deployment",
  apply: "build",
  writeBundle({ dir }) {
    const local = existsSync(DEPLOYMENT) && "demoKey" in JSON.parse(readFileSync(DEPLOYMENT, "utf8"));
    if (local || !existsSync(DEPLOYMENT)) writeFileSync(`${dir}/deployment.json`, "null\n");
  },
});

export default defineConfig({
  root: "web",
  plugins: [createSigner(), emptyDeployment()],
  optimizeDeps: { exclude: ["@noir-lang/noirc_abi", "@noir-lang/acvm_js", "@aztec/bb.js"] },
  build: { target: "esnext", outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 4200, rolldownOptions: { input: ["web/index.html", "web/app.html", "web/docs.html", "web/404.html"] } },
});
