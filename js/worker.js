// Python の実行は別スレッドで行う（無限ループでも画面が固まらないように）
const BASE = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";
importScripts(BASE + "pyodide.js");

const ready = (async () => {
  const py = await loadPyodide({ indexURL: BASE });
  const src = await (await fetch("runner.py", { cache: "no-cache" })).text();
  py.runPython(src);
  return py.globals.get("run_json");
})();

ready.then(
  () => postMessage({ type: "ready" }),
  (e) => postMessage({ type: "failed", message: String(e) })
);

onmessage = async (ev) => {
  const run = await ready;
  const { id, payload } = ev.data;
  postMessage({ type: "result", id, result: JSON.parse(run(JSON.stringify(payload))) });
};
