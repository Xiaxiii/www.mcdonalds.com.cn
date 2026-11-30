import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadThemeTransition() {
  const src = fs.readFileSync(path.join(process.cwd(), "src/ui/theme.js"), "utf8");
  const start = src.indexOf("var THEME_TRANSITION =");
  const end = src.indexOf("function switchThemeWithFx(");
  assert.ok(start >= 0 && end > start, "Expected THEME_TRANSITION in src/ui/theme.js");
  const snippet = `(() => {\n${src.slice(start, end)}\nreturn { THEME_TRANSITION };\n})()`;
  return { src, ...vm.runInThisContext(snippet) };
}

test("theme transition is locked exclusively to 静谧呼吸 (dawn, 600ms)", () => {
  const { src, THEME_TRANSITION } = loadThemeTransition();
  assert.deepEqual(THEME_TRANSITION, { id: "dawn", name: "静谧呼吸", ms: 600 });
  assert.equal(src.includes("openThemeFxCompare"), false, "Should not expose comparison studio");
  assert.equal(src.includes("data-fx-id"), false, "Should not render multi-effect selector buttons");
  assert.equal(src.includes("data-fx-compare"), false, "Should not render compare button");
});
