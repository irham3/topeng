/** /api/sign on Cloudflare Pages. */
import type { HostEnv } from "../../script/host.ts";
import { answerSign } from "../../script/signer.ts";

interface Context {
  request: Request;
  env: HostEnv;
}

const answer = ({ request, env }: Context): Promise<Response> => answerSign(request, env);

export const onRequestGet = answer;
export const onRequestPost = answer;
