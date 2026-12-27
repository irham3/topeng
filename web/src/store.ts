/** localStorage, with its contents treated as unknown. It can be full, switched off, or edited by hand. */
import { Plain } from "./plain.ts";

export function read(name: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(name) ?? "null");
  } catch (error) {
    console.warn(`${name} could not be read`, error);
    return null;
  }
}

/** For things that must not be lost. */
export function write(name: string, value: unknown): void {
  try {
    localStorage.setItem(name, JSON.stringify(value));
  } catch (cause) {
    throw new Plain("This browser does not let the page save anything, so a record key would be lost. Allow storage for this site, or leave private browsing", { cause });
  }
}

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
