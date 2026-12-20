/** POST /api/sign for a hosted testnet build. Env: SIGNER_KEY, CHAIN_ID, PRESET_ID, WBNB, MIN_RAISE (wei). */
import { parseSignRequest, signCreate } from "../script/signer.ts";

export async function POST(request: Request): Promise<Response> {
  const { SIGNER_KEY, CHAIN_ID, PRESET_ID, WBNB, MIN_RAISE } = process.env;
  if (!SIGNER_KEY || !CHAIN_ID || !PRESET_ID || !WBNB || !MIN_RAISE) return new Response("signer is not configured", { status: 503 });
  try {
    const text = await request.text();
    if (text.length > 8_192) throw new Error("body too large");
    const signature = await signCreate(
      parseSignRequest(JSON.parse(text)),
      SIGNER_KEY as `0x${string}`,
      Number(CHAIN_ID),
      { presetId: BigInt(PRESET_ID), wbnb: WBNB as `0x${string}`, raiseAmount: BigInt(MIN_RAISE) },
    );
    return Response.json({ signature });
  } catch (error) {
    return new Response(error instanceof Error ? error.message : "bad request", { status: 400 });
  }
}
