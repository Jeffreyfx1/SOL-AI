import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../src/components/solai/terminal.tsx", import.meta.url), "utf8");

test("the dashboard declares charts before the first render reads it", () => {
  const declared = source.indexOf("const [charts, setCharts] = useState(false)");
  const read = source.indexOf("charts={charts}");
  assert.ok(declared > 0, "charts state is missing");
  assert.ok(read > declared, "charts is rendered before it is declared");
  assert.match(source, /setCharts\(true\)/);
  assert.match(source, /function EquityChart/);
  assert.match(source, /Preparing the chart/);
  assert.match(source, /could not be drawn/);
});
