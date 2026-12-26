/** /api/records on Cloudflare Pages. */
import { answerRecords } from "../../script/history.ts";
import type { HostEnv } from "../../script/host.ts";

export const onRequestGet = ({ env }: { env: HostEnv }): Promise<Response> => answerRecords(env);
