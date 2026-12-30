# 学習者のコードを実行して採点する（ブラウザの Pyodide と tools/check.mjs で共用）
import builtins
import io
import json
import random
import re
import sys
import tokenize
import traceback

LIMIT = 20000  # 出力の上限（文字数）


class NeedInput(BaseException):
    """入力が足りないときに実行を中断する（except Exception に捕まらないようにする）"""


class TooMuchOutput(BaseException):
    pass


class _Out(io.TextIOBase):
    def __init__(self, log):
        self.log = log
        self.size = 0

    def write(self, s):
        self.size += len(s)
        if self.size > LIMIT:
            raise TooMuchOutput()
        self.log.append(["out", s])
        return len(s)


def execute(code, inputs):
    """コードを実行し、出力の記録と状態を返す"""
    log = []
    queue = list(inputs)

    def fake_input(prompt=""):
        log.append(["prompt", str(prompt)])
        if not queue:
            raise NeedInput()
        value = queue.pop(0)
        log.append(["answer", value])
        return value

    old_out, old_in = sys.stdout, builtins.input
    sys.stdout = _Out(log)
    builtins.input = fake_input
    random.seed(1234)  # 入力のたびに実行し直すので、乱数は毎回同じにする
    result = {"log": log, "status": "ok", "error": None}
    try:
        exec(compile(code, "main.py", "exec"), {"__name__": "__main__"})
    except NeedInput:
        result["status"] = "input"
    except TooMuchOutput:
        result["status"] = "error"
        result["error"] = {"type": "TooMuchOutput", "message": "", "line": None}
    except SystemExit:
        pass
    except BaseException as e:
        line = getattr(e, "lineno", None) if isinstance(e, SyntaxError) else None
        if line is None:
            for frame in traceback.extract_tb(e.__traceback__):
                if frame.filename == "main.py":
                    line = frame.lineno
        message = e.msg if isinstance(e, SyntaxError) else str(e)
        result["status"] = "error"
        result["error"] = {"type": type(e).__name__, "message": message, "line": line}
    finally:
        sys.stdout, builtins.input = old_out, old_in
    return result


def strip_comments(code):
    """必須の書き方を調べるとき、コメントは数えない"""
    try:
        tokens = tokenize.generate_tokens(io.StringIO(code).readline)
        lines = code.split("\n")
        for tok in tokens:
            if tok.type == tokenize.COMMENT:
                row, col = tok.start
                lines[row - 1] = lines[row - 1][:col]
        return "\n".join(lines)
    except Exception:
        return code


def normalize(text):
    return "\n".join(line.rstrip() for line in text.split("\n")).strip("\n")


def judge(code, tests, needs):
    for test in tests:
        inputs = test.get("in", [])
        r = execute(code, inputs)
        printed = normalize("".join(t for k, t in r["log"] if k == "out"))
        case = ("入力が " + "、".join(inputs) + " のとき: ") if inputs else ""
        if r["status"] == "input":
            return {"ok": False, "reason": case + "input() の回数が多いようです"}
        if r["status"] == "error":
            return {"ok": False, "reason": case + "エラーが出ています", "run": r}
        if printed != test["out"]:
            want = test["out"] or "（何も表示しない）"
            got = printed or "（何も表示されていない）"
            return {"ok": False, "reason": case + "表示が違います", "want": want, "got": got}
    source = strip_comments(code)
    for need in needs:
        if not re.search(need["re"], source):
            return {"ok": False, "reason": need["msg"]}
    return {"ok": True}


def run_json(payload):
    p = json.loads(payload)
    if p["mode"] == "judge":
        return json.dumps(judge(p["code"], p["tests"], p["needs"]), ensure_ascii=False)
    return json.dumps(execute(p["code"], p["inputs"]), ensure_ascii=False)
