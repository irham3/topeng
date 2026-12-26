/** POST /api/sign on Vercel. */
import { answerSign } from "../script/signer.ts";

export const POST = (request: Request): Promise<Response> => answerSign(request, process.env);
