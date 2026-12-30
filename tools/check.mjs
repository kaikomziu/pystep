// 全レッスンの解答例が正解になり、最初のコードが正解にならないことを確かめる
// 使い方: node tools/check.mjs
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import "../js/parse.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const chapters = globalThis.parseLessons(readFileSync(root + "lessons.txt", "utf8"));

const script = `
import json, sys
sys.path.insert(0, sys.argv[1])
from runner import judge
bad = 0
ids = set()
chapters = json.load(sys.stdin)
for c in chapters:
    for l in c["lessons"]:
        for key in ("id", "title", "explain", "task", "starter", "solution"):
            if not l.get(key):
                print(l["id"], "項目がない:", key); bad += 1
        if l["id"] in ids or not l["tests"]:
            print(l["id"], "id の重複かテストなし"); bad += 1
        ids.add(l["id"])
        r = judge(l["solution"], l["tests"], l["needs"])
        if not r["ok"]:
            print(l["id"], "解答例が不正解:", r); bad += 1
        if judge(l["starter"], l["tests"], l["needs"])["ok"]:
            print(l["id"], "最初のコードのままで正解になる"); bad += 1
print(f"{len(chapters)} 章 / {len(ids)} レッスン / 問題 {bad} 件")
sys.exit(1 if bad else 0)
`;

try {
  process.stdout.write(
    execFileSync("py", ["-X", "utf8", "-B", "-c", script, root + "js"], { input: JSON.stringify(chapters), encoding: "utf8" })
  );
} catch (e) {
  process.stdout.write((e.stdout || "") + (e.stderr || ""));
  process.exit(1);
}
