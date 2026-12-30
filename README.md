# PyStep — 一から学ぶ Python

ブラウザでコードを書いて、実行して、採点できる Python の学習サイトです。インストールは不要です。

**https://kaikomziu.github.io/pystep/**

- 全10章・32レッスン(表示、変数、入力、条件分岐、くり返し、リスト、辞書、関数、エラー、作品づくり)
- Luau / Scratch でのたとえ付き
- 進み具合はブラウザに保存。かるわかGAMESアカウントでログインするとクラウドにも保存

制作: かるわか / AI(Claude Code)で作成

## 仕組み

| 場所 | 内容 |
|---|---|
| `lessons.txt` | レッスン本文・解答例・採点の条件 |
| `js/app.js` | 画面とエディタ |
| `js/runner.py` | コードの実行と採点(Pyodide と検査ツールで共用) |
| `js/worker.js` | Python を別スレッドで動かす |
| `js/cloud.js` | 進み具合の保存 |
| `supabase/` | クラウド保存の表と Edge Function `sync` |

ログインは かるわかGAMES の共通部品(karuwaka-account.js)、保存先は PyStep 専用の Supabase プロジェクトです。
`sync` はトークンを `ka_whoami` で確かめてから読み書きします。合体の規則は `js/cloud.js` と `supabase/functions/sync/index.ts` の両方にあります。

## レッスンを直す

`lessons.txt` を直したら、検査します。章を増やすときは `js/parse.js` の章名の一覧にも足します。

```
node tools/check.mjs
```

版を上げるときは `index.html`(表示と `?v=`)、`js/app.js` の `VERSION`、`CHANGELOG.md` をそろえます。
