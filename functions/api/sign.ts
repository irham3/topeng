/** POST /api/sign on Cloudflare Pages. */
import { answerSign } from "../../script/signer.ts";

interface Context {
  request: Request;
  env: Record<string, string | undefined>;
}

export const onRequestPost = ({ request, env }: Context): Promise<Response> => answerSign(request, env);
