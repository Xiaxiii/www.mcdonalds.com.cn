# 麦当劳

改 `src/` 里的源码，改完运行 `node build.mjs`，把生成的 `index.js` 一起提交（CI 会比对）。核心测试：`node test/run-core.cjs`；浏览器检查：`bash test/run-browser.sh`。

每次推送都升版本号：改 `package.json` 的 `version`（一般升第三位），`CHANGELOG.txt` 第一行跟着改，并在顶部加这一版的一节。不要把新改动追加进已经推送过的版本里。

## 写作规则

适用于所有文字：界面文案、提示、更新说明（CHANGELOG.txt）、提交说明。

- 如果某句话的作用只是防止被质疑，而不是推进论证，请删除。

## 设计

做界面时先读 `.claude/skills/design-taste-frontend/SKILL.md`（面板属于 app screen，规则见其中的 `references/app-screens.md`）和 `.claude/skills/frontend-design/SKILL.md`。

改完界面，用 `web-design-guidelines` 逐条核对代码，用 `impeccable` 的 audit、polish 收尾（本仓库副本不含引擎，按其 `reference/` 人工检查）；细节打磨看 `make-interfaces-feel-better`，交互、配色、字体规范查 `ui-ux-pro-max/references/`。

审查可用性和交互用 `ui-ux-review`：先定用户和主任务，走主路径、查每个控件的各个状态，按 0–4 分级，每条写证据、对用户的后果和最小改法。分项再看 `interaction-design`（Norman 六原则、组件状态）、`motion-design`（时长、缓动、减少动态效果）、`information-architecture`（导航、分组、命名）、`typography-audit`、`view-transitions`。`interaction-design` 上游没有许可证，不收进仓库，用前运行 `git clone --depth 1 https://github.com/rastian/interaction-design-skills.git .claude/skills/interaction-design`（已在 .gitignore 里）。

全局检查（显示错位、文字被裁、按钮点不动、控制台报错）用 `dogfood`：先 `npm i -g agent-browser`，用本机 Chromium 时设 `AGENT_BROWSER_EXECUTABLE_PATH=/opt/pw-browsers/chromium`，对 `test/site/index.html` 跑；它只出报告，修复另做。
