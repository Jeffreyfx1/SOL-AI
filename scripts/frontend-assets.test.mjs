import assert from "node:assert/strict";
import test from "node:test";
import { alignAssetRefs } from "./build-frontend.mjs";

const html = `<link rel="stylesheet" href="/assets/styles-NfZ1b8AF.css" data-precedence="default"/>
<script type="module" src="/assets/index-OLDHASH.js"></script>`;

test("a stale stylesheet href is rewritten to the file Vite published", () => {
  const next = alignAssetRefs(html, ["styles-CEVqsT-k.css", "index-CKgdNZlm.js", "react-DhWBMtWe.js"]);
  assert.match(next, /href="\/assets\/styles-CEVqsT-k\.css"/);
  assert.match(next, /src="\/assets\/index-CKgdNZlm\.js"/);
  assert.doesNotMatch(next, /NfZ1b8AF/);
});

test("an existing asset href is left alone", () => {
  const current = `<link rel="stylesheet" href="/assets/styles-CEVqsT-k.css"/>`;
  assert.equal(alignAssetRefs(current, ["styles-CEVqsT-k.css"]), current);
});

test("a missing file with two candidates is not guessed", () => {
  const next = alignAssetRefs(html, ["styles-AAAAAAA.css", "styles-BBBBBBB.css"]);
  assert.match(next, /styles-NfZ1b8AF\.css/);
});
