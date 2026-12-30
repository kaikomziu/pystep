// lessons.txt を章とレッスンの配列に変換する（ブラウザと検査ツールで共用）
globalThis.parseLessons = function (text) {
  const chapters = [];
  let lesson = null, key = null, buf = [];

  const flush = () => {
    if (!lesson || !key) return;
    const body = buf.join("\n").replace(/^\n+|\s+$/g, "");
    if (key === "test") lesson.tests.push(JSON.parse(body));
    else if (key === "need") {
      const [re, ...msg] = body.split("\n");
      lesson.needs.push({ re, msg: msg.join(" ") });
    } else if (key === "starter") {
      // 字下げだけの行も残す
      lesson.starter = buf.join("\n").replace(/\n+$/, "");
    } else lesson[key] = body;
  };

  for (const line of text.replace(/\r/g, "").split("\n")) {
    let m;
    const inCode = key === "starter" || key === "solution";
    if ((m = line.match(/^## (\w+) \| (.+)$/))) {
      flush();
      lesson = { id: m[1], title: m[2], tests: [], needs: [] };
      key = null; buf = [];
      chapters[chapters.length - 1].lessons.push(lesson);
    } else if (!inCode && (m = line.match(/^# (.+)$/)) && !insideFence(buf)) {
      flush();
      chapters.push({ title: m[1], lessons: [] });
      lesson = null; key = null; buf = [];
    } else if (inCode && (m = line.match(/^# (.+)$/)) && chapterStart(line)) {
      flush();
      chapters.push({ title: m[1], lessons: [] });
      lesson = null; key = null; buf = [];
    } else if ((m = line.match(/^@(\w+)$/))) {
      flush();
      key = m[1]; buf = [];
    } else buf.push(line);
  }
  flush();
  return chapters;

  function insideFence(lines) {
    return lines.filter((l) => l.startsWith("```")).length % 2 === 1;
  }
  // コード欄のコメント行と章の見出しを区別する
  function chapterStart(line) {
    return /^# (表示と計算|変数|入力と型|条件分岐|くり返し|リスト|辞書|関数|エラーと例外|作品を作る)$/.test(line);
  }
};
