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

test("panel and settings font sizes are locked against host --mainFontSize and iOS text scaling", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/style.css"), "utf8");
  assert.equal(css.includes("var(--mainFontSize"), false, "Must not inherit SillyTavern --mainFontSize");
  assert.match(css, /#mcd-root#mcd-root\s*\{[^}]*--pa-base:\s*15px\s*!important;/s);
  assert.match(css, /@media\s*\(max-width:\s*599px\)\s*\{\s*#mcd-root#mcd-root\s*\{\s*--pa-base:\s*14px\s*!important;/s);
  assert.match(css, /#mcd-settings#mcd-settings\s*\{[^}]*font-size:\s*14px\s*!important;/s);
  assert.match(css, /-webkit-text-size-adjust:\s*100%\s*!important;/);
  assert.match(css, /text-size-adjust:\s*100%\s*!important;/);
});

test("reorder grip uses sleek thin-stroke chevron instead of 6-dot grid", () => {
  const apiView = fs.readFileSync(path.join(process.cwd(), "src/ui/apiview.js"), "utf8");
  const m = apiView.match(/(?:const|var)\s+ICON_GRIP = '([^']+)'/);
  assert.ok(m, "Expected ICON_GRIP definition in src/ui/apiview.js");
  assert.equal(m[1].includes("<circle"), false, "Should not use chunky 6-dot circle grip");
  assert.equal(m[1].includes("<path"), true, "Should use thin-stroke chevron path");
});

test("bottom nav is finalized to Style 01 (灵动展开) with no leftover comparison UI and valid drag switch", () => {
  const themeSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/theme.js"), "utf8");
  const moreSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/more.js"), "utf8");
  const appSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/app.js"), "utf8");
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/style.css"), "utf8");
  assert.equal(themeSrc.includes("navStyleCards"), false, "Temporary nav comparison cards should be removed");
  assert.equal(moreSrc.includes("pa-navstyle"), false, "Temporary nav style settings section should be removed");
  assert.equal(css.includes("pa-ns-grid"), false, "Temporary nav comparison gallery CSS should be removed");
  assert.equal(appSrc.includes("showPage("), false, "bindTabsDrag must not call undefined showPage()");
  assert.match(appSrc, /if\s*\(target\)\s*show\(target\);/, "bindTabsDrag must switch tabs via show(target)");
  assert.match(css, /#mcd-root#mcd-root\s+\.pa-tabs\s+button\[aria-current="page"\]\s*\{[^}]*flex:\s*1\.75\s+1\s+0\s*!important;/s);
});

test("model family header font size sits at 13px between 11.5px and 14-15px items", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/style.css"), "utf8");
  assert.match(css, /\.pa-pop-rare\s+\.pa-ksec\s*\{[^}]*font-size:\s*13px;/s);
});

test("edit sheet uses unified document scroll while preserving full-screen expand", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/style.css"), "utf8");
  const org = fs.readFileSync(path.join(process.cwd(), "src/ui/organize.js"), "utf8");
  assert.match(css, /\.pa-sheet\.pa-sheet-edit\s*>\s*\.pa-sheet-body\s*\{[^}]*display:\s*block\s*!important;[^}]*overflow-y:\s*auto\s*!important;/s);
  // 2.15.9 起，正文高度测量偏小时仍可在框内滚到末尾。
  assert.match(css, /\.pa-sheet\.pa-sheet-edit\s+\.pa-edit-text\s*\{[^}]*overflow-y:\s*auto\s*!important;/s);
  assert.ok(org.includes("pa-sheet-expanded"), "Must keep two-stage full-screen expand behavior");
});

test("adding API keys suppresses password-manager autofill and avoids unsolicited auto-focus/popups", () => {
  const apiView = fs.readFileSync(path.join(process.cwd(), "src/ui/apiview.js"), "utf8");
  const auxView = fs.readFileSync(path.join(process.cwd(), "src/ui/auxview.js"), "utf8");
  assert.ok(apiView.includes('autocomplete="new-password" data-1p-ignore'), "apiview key input must suppress password manager popups");
  assert.ok(auxView.includes('autocomplete="new-password" data-1p-ignore'), "auxview key input must suppress password manager popups");
  const keyAddBlock = apiView.slice(apiView.indexOf('f("keyadd")'), apiView.indexOf('f("keyadd")') + 260);
  assert.equal(keyAddBlock.includes(".focus()"), false, "keyadd click should not auto-focus password input");
});

test("mobile bottom nav and sheets disable backdrop-filter readbacks to eliminate WebView jank", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/style.css"), "utf8");
  assert.match(css, /#mcd-root#mcd-root\s+\.pa-tabs,[\s\S]*?#mcd-root#mcd-root\s+\.pa-sheet-mask,[\s\S]*?backdrop-filter:\s*none\s*!important;/);
});

test("suture source pane shows entry count and token stats, and preview group selector is wired", () => {
  const listSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/list.js"), "utf8");
  const sutureSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/suture.js"), "utf8");
  assert.match(listSrc, /const showTk = !!o\.tk && \(showSwitch \|\| o\.mode === "source"\)/);
  assert.ok(listSrc.includes("pa-gcount"), "Source group headers should show entry count");
  assert.ok(sutureSrc.includes('data-st="srcstat"'), "Suture source pane must render stats strip");
  assert.ok(sutureSrc.includes('data-st="srctk"'), "Suture source pane must render token toggle pill");
  assert.match(sutureSrc, /grpSeg\?\.addEventListener\("click"/, "Suture preview group selector must handle click");
  assert.match(sutureSrc, /btn\.dataset\.grpOpt/, "Suture preview group selector must read data-grp-opt");
});

test("mobile keyboard, repair sheet, live header, jank bar, and schemes spacing regressions are guarded", () => {
  const appSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/app.js"), "utf8");
  const cotSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/cotview.js"), "utf8");
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/style.css"), "utf8");
  assert.ok(appSrc.includes("pa-kb-open"), "app.js must toggle pa-kb-open when mobile keyboard opens");
  assert.match(css, /#mcd-root#mcd-root\.pa-kb-open\s+\.pa-tabs\s*\{[^}]*display:\s*none\s*!important;/s);
  assert.match(cotSrc, /title:\s*"修复变量问题"[^}]*cls:\s*"pa-sheet-repair"/);
  assert.doesNotMatch(cotSrc, /title:\s*"修复变量问题"[^}]*wide:\s*true/);
  assert.match(css, /#mcd-root#mcd-root\s+\.pa-live\s+header\s+\.pa-live-resslot\s*\{[^}]*order:\s*10;[^}]*flex:\s*1\s+0\s+100%;/s);
  assert.doesNotMatch(css, /button\.mdl-bar\.is-sel\s*\{[^}]*outline-offset:\s*2px/s);
  assert.match(css, /button\.mdl-bar\.is-sel\s*\{[^}]*box-shadow:\s*0\s+0\s+0\s+1\.5px\s+var\(--mdl-ink\)/s);
  assert.match(css, /#mcd-root#mcd-root\s+\.pa-nowcard\s*\{[^}]*padding:\s*15px\s+16px;/s);
});

test("2.15.8 guards: in-panel toast, worldbook flash prevention, snug scope pill, and two-line scheme connection", () => {
  const domSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/dom.js"), "utf8");
  const booksSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/books.js"), "utf8");
  const schemesSrc = fs.readFileSync(path.join(process.cwd(), "src/ui/schemes.js"), "utf8");
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/style.css"), "utf8");
  assert.ok(domSrc.includes("pa-toast-host") && domSrc.includes("pa-toast-"), "toast() must render in-panel pill toast when #mcd-root is visible");
  assert.ok(booksSrc.includes("suppressWorldSync") && booksSrc.includes("patchRowMeta"), "books.js must coalesce renders and patch meta in place");
  assert.ok(booksSrc.includes("applyMovedAndRender"), "books.js must perform single-pass render on move");
  assert.match(css, /#mcd-root#mcd-root\s+\.pa-bk-sec\[data-sec="other"\]\s+\.pa-bk-row,\s*#mcd-root#mcd-root\s+\.pa-wbe-row\s*\{[^}]*content-visibility:\s*visible;/s);
  assert.match(css, /#mcd-root#mcd-root:is\(\.pa-has-bg,\s*\.pa-glass\)\s+\.pa-bk-detail\s*\{[^}]*background:\s*transparent;/s);
  assert.match(css, /#mcd-root#mcd-root\s+\.pa-bk-scoperow\s+\.pa-seg\s+button\s*\{[^}]*min-height:\s*26px\s*!important;/s);
  assert.ok(schemesSrc.includes("pa-now-conn") && schemesSrc.includes("pa-now-site") && schemesSrc.includes("pa-now-model"), "schemes current state must split site name and small model name onto two lines");
  assert.match(css, /#mcd-root#mcd-root\s+\.pa-scheme-now\s*\{[^}]*margin-bottom:\s*26px;/s);
});
