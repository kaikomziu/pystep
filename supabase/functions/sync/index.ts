// かるわかGAMESアカウントを確かめてから、進み具合を合体して保存する
import { createClient } from "npm:@supabase/supabase-js@2";

// アカウントがあるプロジェクト（公開用の anon key）
const KA_URL = "https://kifnzvktwbomxthzvvgy.supabase.co";
const KA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtpZm56dmt0d2JvbXh0aHp2dmd5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc4MzgxMzgsImV4cCI6MjA5MzQxNDEzOH0.M7nXP-u--6J_6rRpgz1cJj21_7KX6MtfTmZy77Xf_IE";
const MAX = 200_000;

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Data = { reset: number; done: Record<string, number>; code: Record<string, { v: string; t: number }> };

const isId = (k: string) => /^\w{1,30}$/.test(k);
const time = (n: unknown) => (typeof n === "number" && n > 0 ? Math.min(n, Date.now()) : 0);

function clean(input: any): Data {
  const out: Data = { reset: time(input?.reset), done: {}, code: {} };
  for (const [k, t] of Object.entries(input?.done ?? {}).slice(0, 500)) {
    if (isId(k) && time(t)) out.done[k] = time(t);
  }
  for (const [k, c] of Object.entries<any>(input?.code ?? {}).slice(0, 500)) {
    if (isId(k) && typeof c?.v === "string" && c.v.length <= 20000) out.code[k] = { v: c.v, t: time(c.t) };
  }
  return out;
}

// クリアは両方を残し、コードは新しい方を残す。「消す」より前のものは捨てる
function merge(a: Data, b: Data): Data {
  const reset = Math.max(a.reset, b.reset);
  const out: Data = { reset, done: {}, code: {} };
  for (const src of [a, b]) {
    for (const [k, t] of Object.entries(src.done)) if (t > reset) out.done[k] = Math.max(t, out.done[k] ?? 0);
    for (const [k, c] of Object.entries(src.code)) if (c.t > reset && c.t >= (out.code[k]?.t ?? 0)) out.code[k] = c;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ ok: false, reason: "method" }, 405);

  const text = await req.text();
  if (text.length > MAX) return reply({ ok: false, reason: "toolarge" }, 413);
  let body: any;
  try { body = JSON.parse(text); } catch { return reply({ ok: false, reason: "json" }, 400); }
  if (typeof body?.token !== "string" || !body.token || body.token.length > 500) return reply({ ok: false, reason: "auth" }, 401);

  const who = await fetch(`${KA_URL}/rest/v1/rpc/ka_whoami`, {
    method: "POST",
    headers: { apikey: KA_KEY, Authorization: `Bearer ${KA_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: body.token }),
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!who) return reply({ ok: false, reason: "network" }, 502);
  if (!who.ok) return reply({ ok: false, reason: "auth" }, 401);

  const { username, created_at } = who.profile;
  const key = `${username}|${created_at}`; // 作り直した同名アカウントには引き継がない

  const { data: row, error } = await db.from("pystep_progress").select("data").eq("user_key", key).maybeSingle();
  if (error) return reply({ ok: false, reason: "db" }, 500);

  const merged = merge(clean(row?.data), clean(body.data));
  if (JSON.stringify(merged).length > MAX) return reply({ ok: false, reason: "toolarge" }, 413);
  const saved = await db.from("pystep_progress").upsert({ user_key: key, username, data: merged, updated_at: new Date().toISOString() });
  if (saved.error) return reply({ ok: false, reason: "db" }, 500);
  return reply({ ok: true, username, data: merged });
});
