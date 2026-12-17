"""The parts written in other languages: C++ for the outlook, Ruby for repeating bills, Java for reports, C# for business rules."""
import ctypes
import json
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path

import httpx

from . import config

# ---- C++ ----

HORIZON = 46
LEVELS = ("ok", "warn", "bad")


class _Event(ctypes.Structure):
    _fields_ = [("day", ctypes.c_int), ("amount", ctypes.c_double)]


class _Outlook(ctypes.Structure):
    _fields_ = [("free_money", ctypes.c_double), ("per_day", ctypes.c_double), ("dry_day", ctypes.c_int), ("level", ctypes.c_int), ("balance", ctypes.c_double * HORIZON)]


def _library() -> Path:
    name = {"win32": "dst_outlook.dll", "darwin": "libdst_outlook.dylib"}.get(sys.platform, "libdst_outlook.so")
    build = config.BACKEND / "cpp" / "build"
    for path in (build / name, build / "Release" / name):
        if path.exists():
            return path
    raise RuntimeError("The C++ part is not built yet. Run python3 start.py, or see README.md.")


_lib = None


def _cpp():
    global _lib
    if _lib is None:
        _lib = ctypes.CDLL(str(_library()))
        events = ctypes.POINTER(_Event)
        _lib.dst_outlook.argtypes = [ctypes.c_double] * 3 + [ctypes.c_int, events, ctypes.c_int, events, ctypes.c_int, ctypes.POINTER(_Outlook)]
        _lib.dst_outlook.restype = ctypes.c_int
    return _lib


def _months(d: date, n: int, day: int) -> date:
    y, m = divmod(d.year * 12 + d.month - 1 + n, 12)
    last = (date(y + (m == 11), (m + 1) % 12 + 1, 1) - timedelta(days=1)).day
    return date(y, m + 1, min(day, last))


def _after(r: dict, d: date, back: bool = False) -> date:
    sign = -1 if back else 1
    days = {"Daily": 1, "Weekly": 7, "Biweekly": 14, "Custom": r.get("every") or 14}.get(r["freq"])
    return d + timedelta(days=sign * days) if days else _months(d, sign * (12 if r["freq"] == "Yearly" else 1), r["day"])


def _dates(r: dict, today: date) -> list[int]:
    d, out = date.fromisoformat(r["next"]), []
    while (n := (d - today).days) < HORIZON:
        if n >= 0:
            out.append(n)
        d = _after(r, d)
    return out


def outlook(p: dict, on: str) -> dict:
    """Gathers the numbers from a book and lets the C++ code do the sums."""
    today = date.fromisoformat(on)
    cash_wallets = {w["id"] for w in p["acc"] if w["type"] != "Credit card"}
    cash = sum(w["open"] for w in p["acc"] if w["id"] in cash_wallets)
    paid: dict[str, float] = {}
    for t in p["tx"]:
        if t.get("acc") in cash_wallets:
            cash += t["amt"] if t["type"] == "in" else -t["amt"]
        if t.get("to") in cash_wallets:
            cash += t["amt"]
        if t.get("debt"):
            paid[t["debt"]] = paid.get(t["debt"], 0) + t["amt"]

    bills = [(n, r["amt"]) for r in p["rec"] if r["type"] == "out" for n in _dates(r, today)]
    income = [(n, r["amt"]) for r in p["rec"] if r["type"] == "in" for n in _dates(r, today) if n > 0]
    for d in p["debts"]:
        owed = max(0, round(d["open"] - paid.get(d["id"], 0), 2))
        if owed:
            bills.append((max(0, (date.fromisoformat(d["due"]) - today).days), min(d["min"], owed)))

    pay = next((r for r in p["rec"] if r["payday"]), None)
    next_pay = date.fromisoformat(pay["next"]) if pay else today + timedelta(days=14)
    last_pay = _after(pay, next_pay, back=True) if pay else _months(next_pay, -1, next_pay.day)
    days = max(1, (next_pay - today).days)
    saved = sum(t["amt"] for t in p["tx"] if t["type"] == "save" and last_pay.isoformat() <= t["date"] <= on)
    share = {"Weekly": 12 / 52, "Biweekly": 12 / 26}.get(pay["freq"], 1) if pay else 1
    keep = max(0, round(p["plan"]["save"] * share - saved, 2))
    first = min((t["date"] for t in p["tx"]), default=on)
    span = min(28, max(1, (today - date.fromisoformat(first)).days + 1))
    since = (today - timedelta(days=span - 1)).isoformat()
    usual = sum(t["amt"] for t in p["tx"] if t["type"] == "out" and not t.get("rec") and not t.get("debt") and since <= t["date"] <= on) / span

    result = _Outlook()
    a, b = (_Event * max(1, len(bills)))(*bills), (_Event * max(1, len(income)))(*income)
    if _cpp().dst_outlook(round(cash, 2), keep, usual, days, a, len(bills), b, len(income), ctypes.byref(result)) != 0:
        raise ValueError("The outlook could not be worked out.")
    return {
        "on": on,
        "free": result.free_money,
        "daily": result.per_day,
        "dry": None if result.dry_day < 0 else (today + timedelta(days=result.dry_day)).isoformat(),
        "lv": LEVELS[result.level],
        "fore": list(result.balance),
    }


# ---- Ruby ----


def run_recurring(recurring: list[dict], today: str) -> dict:
    """Which repeating bills and pay have arrived since the last visit."""
    if not recurring:
        return {"entries": [], "next": {}, "soon": []}
    sent = json.dumps({"today": today, "recurring": [{k: r.get(k) for k in ("id", "freq", "next", "day", "every")} for r in recurring]})
    done = subprocess.run([config.RUBY, str(config.BACKEND / "ruby" / "recurring.rb")], input=sent, capture_output=True, text=True, timeout=20, check=True)
    return json.loads(done.stdout)


# ---- Java and C# ----

_http = httpx.Client(timeout=20, trust_env=False)


def _headers() -> dict:
    return {"X-Internal-Token": config.internal_token()}


def report(rows_csv: str, fmt: str, title: str, subtitle: str) -> bytes:
    r = _http.post(f"{config.REPORTS_URL}/report", params={"format": fmt, "title": title, "subtitle": subtitle}, content=rows_csv.encode(), headers=_headers())
    r.raise_for_status()
    return r.content


def business(change: dict) -> tuple[int, dict]:
    r = _http.post(f"{config.BUSINESS_URL}/apply", json=change, headers=_headers())
    if r.status_code not in (200, 403, 422) or not r.content:
        r.raise_for_status()
        raise httpx.HTTPError("The business service gave no answer.")
    return r.status_code, r.json()


def check_company(company: dict) -> bool:
    r = _http.post(f"{config.BUSINESS_URL}/check", json=company, headers=_headers())
    if r.status_code == 422:
        return False
    r.raise_for_status()
    return True


def company_tax(company: dict) -> dict:
    r = _http.post(f"{config.BUSINESS_URL}/tax", json=company, headers=_headers())
    r.raise_for_status()
    return r.json()
