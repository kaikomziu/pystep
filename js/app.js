const VERSION = "1.0.0"; // index.html の表記もそろえる
const TIMEOUT = 8000; // これより長い実行は止める（ミリ秒）
const app = document.getElementById("app");
const engine = document.getElementById("engine");

let chapters = [];
let lessons = [];

/* ---------- Python の実行 ---------- */
let worker, readyPromise, seq = 0;

function startWorker() {
  worker = new Worker("js/worker.js?v=" + VERSION);
  engine.textContent = "Python を準備中…";
  engine.className = "engine";
  readyPromise = new Promise((resolve, reject) => {
    worker.addEventListener("message", (ev) => {
      if (ev.data.type === "ready") {
        engine.textContent = "Python 準備OK";
        engine.className = "engine ok";
        resolve();
      } else if (ev.data.type === "failed") reject(new Error(ev.data.message));
    });
    worker.addEventListener("error", () => reject(new Error("読み込みに失敗しました")));
  });
  readyPromise.catch(() => {
    engine.textContent = "Python を読み込めません。通信を確認して再読み込みしてください";
    engine.className = "engine ng";
  });
}

async function callPython(payload) {
  await readyPromise;
  const id = ++seq;
  return new Promise((resolve) => {
    const current = worker;
    const timer = setTimeout(() => {
      current.terminate();
      startWorker();
      resolve(null); // 時間切れ
    }, TIMEOUT);
    const onMessage = (ev) => {
      if (ev.data.type !== "result" || ev.data.id !== id) return;
      clearTimeout(timer);
      current.removeEventListener("message", onMessage);
      resolve(ev.data.result);
    };
    current.addEventListener("message", onMessage);
    current.postMessage({ id, payload });
  });
}

/* ---------- 表示の部品 ---------- */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const inline = (s) =>
  esc(s)
    .replace(/``\s?(.+?)\s?``|`([^`]+)`/g, (_, a, b) => `<code>${a ?? b}</code>`)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

function markdown(text = "") {
  return text.split(/^```.*$/m).map((part, i) => {
    if (i % 2) return `<pre>${esc(part.replace(/^\n|\n$/g, ""))}</pre>`;
    return part.trim().split(/\n{2,}/).filter(Boolean).map((block) => {
      let html = "", list = [], para = [];
      const flush = () => {
        if (para.length) html += `<p>${para.map(inline).join("<br>")}</p>`;
        if (list.length) html += `<ul>${list.map((l) => `<li>${inline(l)}</li>`).join("")}</ul>`;
        para = []; list = [];
      };
      for (const line of block.split("\n")) {
        if (line.startsWith("- ")) { if (para.length) flush(); list.push(line.slice(2)); }
        else { if (list.length) flush(); para.push(line); }
      }
      flush();
      return html;
    }).join("");
  }).join("");
}

/* ---------- エラーの説明 ---------- */
const HINTS = {
  SyntaxError: "書き方の間違いです。`:` や `\"`、カッコの忘れ、`=` と `==` の取り違えを確認しましょう。",
  IndentationError: "字下げの間違いです。中身は半角スペース4つでそろえます。",
  TabError: "字下げにタブとスペースが混ざっています。",
  NameError: "作っていない名前を使っています。つづりの間違いか、`\"` の付け忘れかもしれません。",
  TypeError: "型が合いません。`input()` の結果は文字なので、計算には `int()` が必要です。",
  ValueError: "値を変換できません。`int()` に数でない文字を渡していないか確認しましょう。",
  ZeroDivisionError: "0 で割ることはできません。",
  IndexError: "リストの番号が範囲の外です。番号は 0 から始まります。",
  KeyError: "辞書にその名前がありません。",
  AttributeError: "その値には、その名前の機能がありません。つづりを確認しましょう。",
  TooMuchOutput: "表示が多すぎるので止めました。くり返しが終わるか確認しましょう。",
};

function errorHtml(error, code) {
  const where = error.line ? `${error.line} 行目: ` : "";
  const bad = error.line ? (code.split("\n")[error.line - 1] || "").replace(/(["']).*?\1|#.*$/g, "") : "";
  const wide = /[（）“”‘’：；，．＝＋　！？]/.test(bad)
    ? "<br>この行に**全角の記号や空白**があるようです。半角で打ち直しましょう。" : "";
  return `<div class="err"><b>${esc(where + error.type)}</b> ${esc(error.message)}
    <p>${inline(HINTS[error.type] || "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}${wide.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</p></div>`;
}

/* ---------- エディタ ---------- */
function setupEditor(root, saveKey, initial) {
  const area = root.querySelector("textarea");
  const nums = root.querySelector(".nums");
  const update = () => {
    nums.textContent = area.value.split("\n").map((_, i) => i + 1).join("\n");
    area.rows = Math.max(10, area.value.split("\n").length + 1);
  };
  area.value = Progress.code(saveKey) ?? initial;
  // 保存するのは本人が書き換えたときだけ（開いただけでは、クラウドの内容を上書きしない）
  const changed = () => { update(); Progress.setCode(saveKey, area.value); };
  area.addEventListener("input", changed);
  area.addEventListener("scroll", () => (nums.scrollTop = area.scrollTop));

  // 文字の挿入は、元に戻す（Ctrl+Z）が効く方法で行う
  const insert = (text) => {
    if (!document.execCommand("insertText", false, text)) {
      area.setRangeText(text, area.selectionStart, area.selectionEnd, "end");
      changed();
    }
  };
  let escaped = false; // Esc の直後の Tab は、次の部品への移動に使う
  area.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") { escaped = true; return; }
    if (e.key === "Tab" && !e.shiftKey && !escaped) {
      e.preventDefault();
      insert("    ");
    } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const line = area.value.slice(0, area.selectionStart).split("\n").pop();
      const indent = line.match(/^ */)[0] + (/:\s*(#.*)?$/.test(line) ? "    " : "");
      insert("\n" + indent);
    }
    escaped = false;
  });
  update();
  return {
    get code() { return area.value; },
    set code(v) { area.value = v; changed(); },
    refresh() {
      const v = Progress.code(saveKey) ?? initial;
      if (v !== area.value) { area.value = v; update(); }
    },
    area,
  };
}

const editorHtml = `
  <div class="editor">
    <div class="file">main.py</div>
    <div class="code"><pre class="nums"></pre>
    <textarea spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-label="Python のコード"></textarea></div>
  </div>`;

/* ---------- 実行（入力欄つき） ---------- */
async function runCode(code, inputs, out, button) {
  button.disabled = true;
  if (!inputs.length) out.innerHTML = '<span class="dim">実行中…</span>';
  let r;
  try { r = await callPython({ mode: "run", code, inputs }); }
  catch { out.innerHTML = '<div class="err">Python を読み込めませんでした。再読み込みしてください。</div>'; return; }
  finally { button.disabled = false; }
  if (!r) {
    out.innerHTML = '<div class="err"><b>時間切れ</b><p>終わらないくり返しになっていないか確認しましょう。</p></div>';
    return;
  }
  let text = "";
  for (const [kind, s] of r.log) {
    if (kind === "out") text += esc(s);
    else if (kind === "prompt") text += `<span class="prompt">${esc(s)}</span>`;
    else text += ` <span class="answer">${esc(s)}</span>\n`;
  }
  out.innerHTML = `<pre>${text}</pre>`;
  if (r.status === "input") {
    const form = document.createElement("form");
    form.className = "ask";
    form.innerHTML = '<input aria-label="入力" placeholder="入力して Enter" autocomplete="off"><button>送信</button>';
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      runCode(code, [...inputs, form.querySelector("input").value], out, button);
    });
    out.append(form);
    form.querySelector("input").focus();
  } else if (r.status === "error") out.insertAdjacentHTML("beforeend", errorHtml(r.error, code));
  else if (!r.log.length) out.innerHTML = '<span class="dim">（表示はありません）</span>';
}

/* ---------- 画面 ---------- */
function home() {
  const count = lessons.filter((l) => Progress.isDone(l.id)).length;
  const next = lessons.find((l) => !Progress.isDone(l.id));
  app.innerHTML = `
    <section class="hero">
      <h1>書いて覚える Python</h1>
      <p>インストール不要。説明を読んで、コードを書いて、その場で実行して採点します。</p>
      <div class="bar"><i style="width:${(count / lessons.length) * 100}%"></i></div>
      <p class="dim">${count} / ${lessons.length} レッスン クリア</p>
      ${next ? `<a class="btn primary" href="#/${next.id}">${count ? "続きから" : "はじめる"}：${esc(next.title)}</a>`
             : '<p class="clear">全レッスンクリア！おめでとうございます。</p>'}
    </section>
    <div class="chapters">${chapters.map((c, i) => `
      <section class="chapter">
        <h2><span>${i + 1}</span>${esc(c.title)}</h2>
        <ul>${c.lessons.map((l) => `<li><a href="#/${l.id}" class="${Progress.isDone(l.id) ? "done" : ""}">
          <i>${Progress.isDone(l.id) ? "✓" : ""}</i>${esc(l.title)}</a></li>`).join("")}</ul>
      </section>`).join("")}
    </div>
    <p class="center"><button class="btn small" id="reset">進み具合を消す</button></p>`;
  app.querySelector("#reset").onclick = () => {
    const cloud = Cloud.user() ? "（クラウドの保存分も消えます）" : "";
    if (!confirm(`クリアの記録と、書いたコードをすべて消します${cloud}。よろしいですか？`)) return;
    Progress.clear();
    home();
  };
}

function lessonView(lesson) {
  const i = lessons.indexOf(lesson);
  const prev = lessons[i - 1], next = lessons[i + 1];
  const chapter = chapters.find((c) => c.lessons.includes(lesson));
  app.innerHTML = `
    <div class="lesson">
      <article>
        <p class="dim">${esc(chapter.title)} ・ ${i + 1} / ${lessons.length}</p>
        <h1>${esc(lesson.title)}</h1>
        ${markdown(lesson.explain)}
        ${lesson.luau ? `<details data-k="luau"><summary>Luau でたとえると</summary>${markdown(lesson.luau)}</details>` : ""}
        ${lesson.scratch ? `<details data-k="scratch"><summary>Scratch でたとえると</summary>${markdown(lesson.scratch)}</details>` : ""}
        <div class="task"><h2>やってみよう</h2>${markdown(lesson.task)}</div>
        ${lesson.hint ? `<details><summary>ヒント</summary>${markdown(lesson.hint)}</details>` : ""}
        <details><summary>解答例を見る</summary><pre>${esc(lesson.solution)}</pre></details>
      </article>
      <div class="work">
        ${editorHtml}
        <div class="buttons">
          <button class="btn" id="run">▶ 実行</button>
          <button class="btn primary" id="check">答え合わせ</button>
          <button class="btn small" id="restore">最初に戻す</button>
          <span class="dim key">Ctrl + Enter で実行</span>
        </div>
        <div id="verdict" aria-live="polite"></div>
        <div class="console"><div class="file">実行結果</div><div id="out"><span class="dim">ここに表示されます</span></div></div>
        <div class="move">
          ${prev ? `<a class="btn small" href="#/${prev.id}">← 前へ</a>` : "<span></span>"}
          <a class="btn small" href="${next ? "#/" + next.id : "#/"}">${next ? "次へ →" : "一覧へ"}</a>
        </div>
      </div>
    </div>`;

  // たとえの開閉は、次のレッスンでも引き継ぐ
  app.querySelectorAll("details[data-k]").forEach((d) => {
    d.open = local.get("open:" + d.dataset.k, false);
    d.addEventListener("toggle", () => local.set("open:" + d.dataset.k, d.open));
  });

  const editor = setupEditor(app, lesson.id, lesson.starter || "");
  current = editor;
  const out = app.querySelector("#out");
  const verdict = app.querySelector("#verdict");
  const runButton = app.querySelector("#run");
  const checkButton = app.querySelector("#check");
  const run = () => runCode(editor.code, [], out, runButton);

  runButton.onclick = run;
  editor.area.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
  });
  app.querySelector("#restore").onclick = () => {
    if (confirm("書いたコードを最初の状態に戻します。よろしいですか？")) editor.code = lesson.starter || "";
  };
  checkButton.onclick = async () => {
    const code = editor.code;
    checkButton.disabled = true;
    verdict.innerHTML = '<div class="verdict">採点中…</div>';
    let r;
    try { r = await callPython({ mode: "judge", code, tests: lesson.tests, needs: lesson.needs }); }
    catch { verdict.innerHTML = '<div class="verdict ng">Python を読み込めませんでした。再読み込みしてください。</div>'; return; }
    finally { checkButton.disabled = false; }
    if (!r) {
      verdict.innerHTML = '<div class="verdict ng">時間切れです。終わらないくり返しになっていないか確認しましょう。</div>';
    } else if (r.ok) {
      Progress.setDone(lesson.id);
      verdict.innerHTML = `<div class="verdict ok"><b>正解！</b>
        <a class="btn primary" href="${next ? "#/" + next.id : "#/"}">${next ? "次のレッスンへ" : "一覧へ"}</a></div>`;
    } else {
      verdict.innerHTML = `<div class="verdict ng"><b>もう少し</b> ${inline(r.reason)}
        ${r.want !== undefined ? `<div class="diff"><div>正しい表示<pre>${esc(r.want)}</pre></div><div>今の表示<pre>${esc(r.got)}</pre></div></div>` : ""}
        ${r.run ? errorHtml(r.run.error, code) : ""}</div>`;
    }
  };
}

function freeView() {
  app.innerHTML = `
    <div class="free">
      <h1>自由に書く</h1>
      <p class="dim">好きなコードを試せます。自動で保存されます。</p>
      ${editorHtml}
      <div class="buttons"><button class="btn primary" id="run">▶ 実行</button><span class="dim key">Ctrl + Enter で実行</span></div>
      <div class="console"><div class="file">実行結果</div><div id="out"><span class="dim">ここに表示されます</span></div></div>
    </div>`;
  const editor = setupEditor(app, "free", 'name = input("名前は？")\nprint(f"こんにちは、{name}さん")');
  current = editor;
  const button = app.querySelector("#run");
  const run = () => runCode(editor.code, [], app.querySelector("#out"), button);
  button.onclick = run;
  editor.area.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
  });
}

let current = null; // 表示中のエディタ

function route() {
  current = null;
  const id = location.hash.replace(/^#\//, "");
  const lesson = lessons.find((l) => l.id === id);
  if (lesson) lessonView(lesson);
  else if (id === "free") freeView();
  else home();
  window.scrollTo(0, 0);
}

(async () => {
  startWorker();
  try {
    const res = await fetch("lessons.txt?v=" + VERSION);
    if (!res.ok) throw new Error(res.status);
    chapters = parseLessons(await res.text());
  } catch {
    app.innerHTML = '<p class="center">レッスンを読み込めませんでした。再読み込みしてください。</p>';
    return;
  }
  lessons = chapters.flatMap((c) => c.lessons);
  addEventListener("hashchange", route);
  route();
  Progress.onRemote = () => (current ? current.refresh() : home());
  Cloud.init();
})();
