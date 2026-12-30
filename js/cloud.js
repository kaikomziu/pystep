// 進み具合の保存。ブラウザに保存し、かるわかGAMESアカウントでログイン中はクラウドにも保存する
const SYNC_URL = "https://jvtapqmyrsvsbvmhjgic.supabase.co/functions/v1/sync";

const local = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem("pystep:" + key)) ?? fallback; }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem("pystep:" + key, JSON.stringify(value)); } catch { /* 保存できなくても続ける */ }
  },
};

const emptyData = () => ({ reset: 0, done: {}, code: {} });

// クリアは両方を残し、コードは新しい方を残す（supabase/functions/sync と同じ規則）
function mergeData(a, b) {
  const reset = Math.max(a.reset || 0, b.reset || 0);
  const out = { reset, done: {}, code: {} };
  for (const src of [a, b]) {
    for (const [k, t] of Object.entries(src.done || {})) if (t > reset) out.done[k] = Math.max(t, out.done[k] || 0);
    for (const [k, c] of Object.entries(src.code || {})) if (c.t > reset && c.t >= (out.code[k]?.t || 0)) out.code[k] = c;
  }
  return out;
}

const Progress = {
  data: mergeData(local.get("data", emptyData()), emptyData()),
  onRemote: () => {}, // クラウドの内容が届いて中身が変わったとき

  save() { local.set("data", this.data); },
  isDone(id) { return id in this.data.done; },
  setDone(id) { this.data.done[id] = Date.now(); this.save(); Cloud.schedule(300); },
  code(id) { return this.data.code[id]?.v; },
  setCode(id, v) { this.data.code[id] = { v, t: Date.now() }; this.save(); Cloud.schedule(2000); },
  clear() {
    this.data = { ...emptyData(), reset: Date.now() };
    this.save();
    Cloud.schedule(0);
  },
};

const Cloud = {
  timer: null,
  running: false,
  again: false,

  user() { return window.KaAccount?.user() || null; },

  status(text, kind = "") {
    const el = document.getElementById("cloud");
    el.textContent = text;
    el.className = "engine " + kind;
  },

  schedule(delay) {
    if (!this.user()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), delay);
  },

  async sync(leaving = false) {
    const user = this.user();
    if (!user) return;
    if (this.running && !leaving) { this.again = true; return; }
    clearTimeout(this.timer);

    // 別の人がログインしたら、前の人の内容は混ぜない（クラウドに残っている）
    const owner = `${user.username}|${user.created_at}`;
    const before = local.get("owner", null);
    if (before && before !== owner) {
      Progress.data = emptyData();
      Progress.save();
      Progress.onRemote();
    }
    local.set("owner", owner);

    this.running = true;
    this.status("☁ 保存中…");
    try {
      const body = JSON.stringify({ token: KaAccount.token(), data: Progress.data });
      const res = await fetch(SYNC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: leaving && body.length < 60000,
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.reason);
      if (local.get("owner", null) === owner) {
        const old = JSON.stringify(Progress.data);
        Progress.data = mergeData(json.data, Progress.data);
        Progress.save();
        if (JSON.stringify(Progress.data) !== old) Progress.onRemote();
      }
      this.status("☁ 保存済み", "ok");
    } catch (e) {
      this.status(e.message === "auth" ? "☁ ログインし直してください" : "☁ 保存できません（このブラウザには保存済み）", "ng");
    }
    this.running = false;
    if (this.again) { this.again = false; this.schedule(500); }
  },

  init() {
    const button = document.getElementById("account");
    if (!window.KaAccount) return; // 共通部品を読み込めないときは、ログインなしで使える
    button.hidden = false;
    button.addEventListener("click", () => KaAccount.openPanel());
    const show = () => {
      const user = this.user();
      button.textContent = user ? `${user.avatar} ${user.display_name}` : "👤 ログイン";
      if (!user) this.status("");
    };
    KaAccount.onChange(() => { show(); this.sync(); });
    KaAccount.ready.then(() => { show(); this.sync(); });
    document.addEventListener("visibilitychange", () => this.sync(document.hidden));
  },
};
