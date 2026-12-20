// 构建后运行 node tools/pack-sync.mjs，得到可离线安装的单文件。
import { readFileSync, writeFileSync } from "node:fs";

function install(files) {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = process.cwd();
  const undo = process.argv[2] === "--undo";
  const read = (p) => fs.readFileSync(p, "utf8");
  const names = Object.keys(files);
  function check(ok, msg) { if (!ok) throw new Error(msg); }
  function dirs(parent) {
    if (!fs.existsSync(parent)) return [];
    return fs.readdirSync(parent, { withFileTypes: true }).flatMap((d) => {
      const p = path.join(parent, d.name);
      if (d.isDirectory()) return [p];
      // 解析链接到的目录，让临时目录和目标文件位于同一数据盘。
      return d.isSymbolicLink() && fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ? [fs.realpathSync(p)] : [];
    });
  }
  function regular(p) {
    try { return fs.statSync(p).isFile(); } catch { return false; }
  }
  function matches(dir) {
    try {
      const manifest = JSON.parse(read(path.join(dir, "manifest.json")));
      return manifest.author === "Xiaxiii" && manifest.js === "index.js" && manifest.homePage === JSON.parse(files["manifest.json"]).homePage;
    } catch { return false; }
  }
  check(regular("server.js") && regular("config.yaml") && regular("public/script.js"), "请先进入运行中的 SillyTavern 安装目录。");
  const yaml = require(require.resolve("yaml", { paths: [root] }));
  const cfg = yaml.parse(read("config.yaml"));
  const data = path.resolve(root, cfg.dataRoot || "data");
  const users = dirs(data).map((d) => path.join(d, "extensions")).filter((d) => fs.existsSync(d));
  const parents = [...users, path.resolve("public/scripts/extensions/third-party")];
  const existing = parents.flatMap(dirs).filter(matches);
  check(existing.length <= 1, "发现多个麦当劳扩展，请先确认正在使用哪一个。");
  check(existing.length === 1 || users.length === 1, "无法确定要安装到哪个酒馆账号，未改动扩展。");
  const dest = existing[0] || path.join(users[0], "mcdonalds");
  check(existing.length || !fs.existsSync(dest), "同名目录已存在，未覆盖。");
  const version = JSON.parse(files["manifest.json"]).version;
  if (existing.length && !undo) {
    const previous = JSON.parse(read(path.join(dest, "manifest.json"))).version;
    check(/^\d+\.\d+\.\d+$/.test(previous) && version.localeCompare(previous, "en", { numeric: true }) >= 0, "旧版版本号无法识别或比安装包更新，未覆盖。");
  }
  const backup = path.join(root, ".mcd-sync-backups", version);
  const original = {};
  for (const name of names) {
    const p = path.join(dest, name);
    check(!existing.length || regular(p), "旧版文件不完整，未覆盖。");
    original[name] = existing.length ? read(p) : null;
  }
  const identical = names.every((n) => files[n] === original[n]);
  if (!undo && identical) return console.log("已安装麦当劳 " + version + "，刷新酒馆即可。");
  if (undo) {
    check(identical && regular(path.join(backup, "state.json")), "扩展已变更或没有匹配的备份，未操作。");
    const state = JSON.parse(read(path.join(backup, "state.json")));
    check(state.dest === dest, "备份目录与当前安装不一致。");
    if (state.fresh) {
      check(fs.readdirSync(dest).length === names.length, "目录中有其他文件，未移动。");
      fs.renameSync(dest, path.join(backup, "removed"));
    } else {
      for (const name of names) fs.copyFileSync(path.join(backup, name), path.join(dest, name));
    }
    fs.renameSync(backup, backup + "-restored-" + Date.now());
    return console.log("已撤销本次安装，请刷新酒馆。");
  }
  check(!fs.existsSync(backup), "已存在本版本备份，未覆盖。");
  fs.mkdirSync(backup, { recursive: true, mode: 0o700 });
  if (existing.length) for (const name of names) fs.writeFileSync(path.join(backup, name), original[name], { flag: "wx" });
  fs.writeFileSync(path.join(backup, "state.json"), JSON.stringify({ dest, fresh: !existing.length }), { flag: "wx" });
  if (!existing.length) fs.mkdirSync(dest);
  const stage = fs.mkdtempSync(path.join(path.dirname(dest), ".mcd-stage-"));
  const changed = [];
  try {
    for (const name of names) fs.writeFileSync(path.join(stage, name), files[name], { flag: "wx" });
    for (const name of names) {
      fs.renameSync(path.join(stage, name), path.join(dest, name));
      changed.push(name);
    }
  } catch (err) {
    for (const name of changed) {
      if (existing.length) fs.copyFileSync(path.join(backup, name), path.join(dest, name));
      else fs.unlinkSync(path.join(dest, name));
    }
    throw err;
  } finally {
    for (const name of names) if (regular(path.join(stage, name))) fs.unlinkSync(path.join(stage, name));
    fs.rmdirSync(stage);
  }
  console.log("已安装麦当劳 " + version + " 到 " + dest);
  console.log("请刷新酒馆，在「连接 → 主 API」站点列表下开启「跨设备同步」。");
  console.log("撤销本次安装可在同一目录运行 node " + JSON.stringify(process.argv[1]) + " --undo");
}

const payload = Object.fromEntries(["index.js", "manifest.json"].map(name => [name, readFileSync(new URL("../" + name, import.meta.url), "utf8")]));
writeFileSync(new URL("../dist/mcd-sync.cjs", import.meta.url),
  '"use strict";\n' + install.toString() + '\ntry { install(payload()); } catch (e) { console.error("安装未完成", e.message); process.exitCode = 1; }\nfunction payload() { return ' + JSON.stringify(payload) + '; }\n');
