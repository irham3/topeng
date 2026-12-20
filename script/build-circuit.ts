/**
 * Copies the compiled circuit into the web app, keeping only what proving needs.
 * nargo's debug fields embed local file paths.
 */
import { readFileSync, writeFileSync } from "node:fs";

const { noir_version, hash, abi, bytecode } = JSON.parse(readFileSync("circuits/target/topeng_record.json", "utf8"));
writeFileSync("web/src/lib/circuit.json", JSON.stringify({ noir_version, hash, abi, bytecode, debug_symbols: "", file_map: {} }) + "\n");
