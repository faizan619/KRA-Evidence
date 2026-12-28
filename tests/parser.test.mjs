// node --test tests/parser.test.mjs
// The KRA paste parser against the real KRAs of the team.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseKraText, PRESETS, expandPreset } from "../src/lib/kpiLibrary.js";

const read = (name) => readFileSync(new URL(`./fixtures/${name}.tsv`, import.meta.url), "utf8");
const shape = (sections) => sections.map((s) => [s.weight, s.points.map((p) => p.lib_key ?? "?")]);
const summary = (sections) => shape(sections).map(([w, keys]) => `${w}: ${keys.join(" ")}`).join("\n");

const expected = Object.fromEntries(PRESETS.map((p) => [p.name, shape(expandPreset(p).sections)]));

test("Faizan's KRA (Excel copy, with rating columns)", () => {
  const parsed = parseKraText(read("faizan"));
  assert.deepEqual(shape(parsed), expected["Software Developer (Faizan)"], summary(parsed));
  assert.equal(parsed[3].points[2].target, 2);
});

test("Ashwin's KRA (Excel copy, rating column ignored)", () => {
  const parsed = parseKraText(read("ashwin"));
  assert.deepEqual(shape(parsed), expected["Developer (Ashwin, Karunakar, Sachin)"], summary(parsed));
  assert.equal(parsed[3].points[2].target, 1);
});

test("Karunakar's / Sachin's KRA (pasted text) equals Ashwin's", () => {
  const parsed = parseKraText(read("karunakar"));
  assert.deepEqual(shape(parsed), expected["Developer (Ashwin, Karunakar, Sachin)"], summary(parsed));
});

test("Affan's KRA (pasted, lettered points A./B.)", () => {
  const parsed = parseKraText(read("affan"));
  assert.deepEqual(shape(parsed), expected["Developer (Affan)"], summary(parsed));
  assert.equal(parsed[0].points[1].text, "Write clean and efficient code following coding standards.");
  assert.equal(parsed[2].points[1].text, "Contribute knowledge-sharing sessions and technical discussions.");
});

test("unknown point becomes a custom point", () => {
  const parsed = parseKraText("KRA\tKPI\tWeightage\nDelivery\t1. Present demos to the client every sprint\t20");
  assert.equal(parsed[0].points[0].lib_key, null);
  assert.equal(parsed[0].weight, 20);
});
