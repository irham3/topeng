/** Links to the tools from when they were sections of the landing page. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { movedTo } from "../web/src/old-links.ts";

const page = (name: string) => readFileSync(new URL(`../web/${name}`, import.meta.url), "utf8");

test("old links open the same tool in /app, and landing sections stay", () => {
  const [landing, app] = [page("index.html"), page("app.html")];
  for (const old of ["#prove", "#check", "#launch", "#keybox"]) {
    const [path, view] = movedTo(old)!.split("#");
    assert.equal(path, "/app");
    assert.ok(app.includes(`id="view-${view}"`), `${old} has no view`);
  }
  assert.equal(movedTo("#break"), "/docs#refused");
  assert.ok(page("docs.html").includes('id="refused"'));
  for (const [, section] of landing.matchAll(/<a href="(#[a-z]+)"/g)) assert.equal(movedTo(section!), undefined);
});
