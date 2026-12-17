"""DST Finance API."""
import csv
import io
import json
import logging
import secrets
import sqlite3
import subprocess
import time
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import config, db, engines, models as m, sample, security as sec

log = logging.getLogger("dst")
COOKIE = "dst_session"
CODE_MINUTES = 5  # time to type the two-step code after the password
MAX_BODY = 25_000_000


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.setup()
    sec.seal("ready", 0)
    config.internal_token()
    yield


app = FastAPI(title="DST Finance", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def guard(request: Request, call_next):
    api = request.url.path.startswith("/api/")
    # a page on another site cannot add this header, so it cannot act with someone's cookie
    if api and request.method != "GET" and request.headers.get("x-dst") != "1":
        return JSONResponse({"error": "header"}, 403)
    if int(request.headers.get("content-length") or 0) > MAX_BODY:
        return JSONResponse({"error": "large"}, 413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    if api:
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(HTTPException)
async def http_error(_: Request, e: HTTPException):
    return JSONResponse({"error": e.detail}, e.status_code)


@app.exception_handler(RequestValidationError)
async def invalid(_: Request, e: RequestValidationError):
    # name the field, never the value: values can be private
    return JSONResponse({"error": "invalid", "fields": [".".join(map(str, x["loc"])) for x in e.errors()[:5]]}, 422)


@app.exception_handler(httpx.HTTPError)
@app.exception_handler(subprocess.SubprocessError)
async def part_down(_: Request, e: Exception):
    log.error("a service did not answer: %s", type(e).__name__)
    return JSONResponse({"error": "service"}, 503)


# ---- sessions ----


def open_session(d: sqlite3.Connection, response: Response, uid: int, stage: str, request: Request) -> None:
    token, now = sec.new_token(), time.time()
    device = (request.headers.get("user-agent") or "unknown")[:200]
    d.execute("INSERT INTO sessions (user_id, token, stage, device, created, seen) VALUES (?,?,?,?,?,?)", (uid, sec.digest(token), stage, device, now, now))
    if stage == "open":
        d.execute("UPDATE users SET misses = 0, wait_until = 0 WHERE id = ?", (uid,))
        d.execute("INSERT INTO logins (user_id, at, device) VALUES (?,?,?)", (uid, now, device))
    response.set_cookie(COOKIE, token, httponly=True, samesite="strict", secure=config.SECURE_COOKIE, path="/api")


def find_session(d: sqlite3.Connection, token: str | None, stage: str) -> sqlite3.Row:
    row = token and d.execute("SELECT u.*, s.id AS session_id, s.seen, s.stage FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.stage = ?", (sec.digest(token), stage)).fetchone()
    if not row:
        raise HTTPException(401, "login")
    minutes = CODE_MINUTES if stage == "code" else json.loads(row["settings"]).get("lock", 15)
    if time.time() - row["seen"] > minutes * 60:
        d.execute("DELETE FROM sessions WHERE id = ?", (row["session_id"],))
        d.execute("COMMIT")
        raise HTTPException(401, "idle")
    if stage == "open":
        d.execute("UPDATE sessions SET seen = ? WHERE id = ?", (time.time(), row["session_id"]))
    return row


Token = Annotated[str | None, Cookie(alias=COOKIE)]


def signed_in(token: Token = None):
    with db.connect() as d:
        return d_row(find_session(d, token, "open"))


def d_row(row: sqlite3.Row) -> dict:
    return dict(row)


User = Annotated[dict, Depends(signed_in)]


def miss(d: sqlite3.Connection, user) -> None:
    """Every fifth wrong try in a row adds a longer wait."""
    n = user["misses"] + 1
    d.execute("UPDATE users SET misses = ?, wait_until = ? WHERE id = ?", (n, time.time() + 30 * n / 5 if n % 5 == 0 else user["wait_until"], user["id"]))
    d.execute("COMMIT")


def not_waiting(user) -> None:
    if user and user["wait_until"] > time.time():
        raise HTTPException(429, "wait")


def need_password(d: sqlite3.Connection, uid: int, password: str) -> sqlite3.Row:
    user = d.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    not_waiting(user)
    if not sec.check_secret(password, user["password"]):
        miss(d, user)
        raise HTTPException(403, "password")
    return user


# ---- login ----


@app.get("/api/health")
def health():
    return {"app": "dst-finance"}


@app.post("/api/register")
def register(body: m.Credentials, request: Request, response: Response):
    code = sec.new_recovery_code()
    password, recovery = sec.hash_secret(body.password), sec.hash_secret(sec.clean_code(code))
    with db.connect() as d:
        try:
            uid = d.execute("INSERT INTO users (email, password, recovery, created) VALUES (?,?,?,?)", (body.email, password, recovery, time.time())).lastrowid
        except sqlite3.IntegrityError:
            raise HTTPException(409, "exists") from None
        open_session(d, response, uid, "open", request)
    return {"recovery": code}


@app.post("/api/login")
def login(body: m.Login, request: Request, response: Response):
    with db.connect() as d:
        user = d.execute("SELECT * FROM users WHERE email = ?", (body.email.strip(),)).fetchone()
        not_waiting(user)
        if not sec.check_secret(body.password, user["password"] if user else None):
            if user:
                miss(d, user)
            raise HTTPException(401, "bad")
        stage = "code" if user["totp_enc"] else "open"
        open_session(d, response, user["id"], stage, request)
    return {"next": stage}


@app.post("/api/login/code")
def login_code(body: m.Code, request: Request, response: Response, token: Token = None):
    with db.connect() as d:
        user = find_session(d, token, "code")
        not_waiting(user)
        step = sec.totp_step(sec.unseal(user["totp_enc"], user["id"]), body.code, user["totp_used"])
        if step is None:
            miss(d, user)
            raise HTTPException(401, "bad")
        d.execute("UPDATE users SET totp_used = ? WHERE id = ?", (step, user["id"]))
        d.execute("DELETE FROM sessions WHERE id = ?", (user["session_id"],))
        open_session(d, response, user["id"], "open", request)
    return {"next": "open"}


@app.post("/api/recover")
def recover(body: m.Recover, request: Request, response: Response):
    code = sec.new_recovery_code()
    with db.connect() as d:
        user = d.execute("SELECT * FROM users WHERE email = ?", (body.email.strip(),)).fetchone()
        not_waiting(user)
        if not sec.check_secret(sec.clean_code(body.code), user["recovery"] if user else None):
            if user:
                miss(d, user)
            raise HTTPException(401, "bad")
        d.execute("UPDATE users SET password = ?, recovery = ?, totp_enc = NULL WHERE id = ?", (sec.hash_secret(body.password), sec.hash_secret(sec.clean_code(code)), user["id"]))
        d.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
        open_session(d, response, user["id"], "open", request)
    return {"recovery": code}


@app.post("/api/logout")
def logout(response: Response, token: Token = None):
    with db.connect() as d:
        if token:
            d.execute("DELETE FROM sessions WHERE token = ?", (sec.digest(token),))
    response.delete_cookie(COOKIE, path="/api")
    return {}


# ---- account ----


@app.get("/api/me")
def me(user: User):
    with db.connect() as d:
        seen = [r["at"] for r in d.execute("SELECT at FROM logins WHERE user_id = ? ORDER BY id DESC LIMIT 5", (user["id"],))]
        devices = [{"id": r["id"], "device": r["device"], "seen": r["seen"], "here": r["id"] == user["session_id"]} for r in d.execute("SELECT * FROM sessions WHERE user_id = ? AND stage = 'open' ORDER BY seen DESC", (user["id"],))]
    return {"email": user["email"], "tfa": user["totp_enc"] is not None, "seen": [int(x * 1000) for x in seen], "devices": devices}


@app.post("/api/me/password")
def change_password(body: m.NewPassword, user: User):
    with db.connect() as d:
        need_password(d, user["id"], body.password)
        d.execute("UPDATE users SET password = ?, misses = 0 WHERE id = ?", (sec.hash_secret(body.new), user["id"]))
        d.execute("DELETE FROM sessions WHERE user_id = ? AND id != ?", (user["id"], user["session_id"]))
    return {}


@app.post("/api/me/email")
def change_email(body: m.NewEmail, user: User):
    with db.connect() as d:
        need_password(d, user["id"], body.password)
        try:
            d.execute("UPDATE users SET email = ? WHERE id = ?", (body.email, user["id"]))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "exists") from None
    return {}


@app.post("/api/me/recovery")
def new_recovery(body: m.Check, user: User):
    code = sec.new_recovery_code()
    with db.connect() as d:
        need_password(d, user["id"], body.password)
        d.execute("UPDATE users SET recovery = ? WHERE id = ?", (sec.hash_secret(sec.clean_code(code)), user["id"]))
    return {"recovery": code}


@app.post("/api/me/2fa/start")
def tfa_start(user: User):
    if user["totp_enc"]:
        raise HTTPException(409, "on")
    secret = sec.new_totp_secret()
    with db.connect() as d:
        d.execute("UPDATE users SET totp_pending_enc = ? WHERE id = ?", (sec.seal(secret, user["id"]), user["id"]))
    return {"secret": secret}


@app.post("/api/me/2fa/on")
def tfa_on(body: m.Code, user: User):
    step = user["totp_pending_enc"] and sec.totp_step(sec.unseal(user["totp_pending_enc"], user["id"]), body.code)
    if not step:
        raise HTTPException(403, "code")
    with db.connect() as d:
        d.execute("UPDATE users SET totp_enc = totp_pending_enc, totp_pending_enc = NULL, totp_used = ? WHERE id = ?", (step, user["id"]))
    return {}


@app.post("/api/me/2fa/off")
def tfa_off(body: m.Check, user: User):
    with db.connect() as d:
        need_password(d, user["id"], body.password)
        d.execute("UPDATE users SET totp_enc = NULL WHERE id = ?", (user["id"],))
    return {}


@app.post("/api/me/devices/{session_id}/logout")
def logout_device(session_id: int, user: User):
    with db.connect() as d:
        d.execute("DELETE FROM sessions WHERE id = ? AND user_id = ?", (session_id, user["id"]))
    return {}


@app.post("/api/me/delete")
def delete_account(body: m.Check, response: Response, user: User):
    with db.connect() as d:
        need_password(d, user["id"], body.password)
        d.execute("DELETE FROM users WHERE id = ?", (user["id"],))  # every other table follows
    response.delete_cookie(COOKIE, path="/api")
    return {}


# ---- the book ----


def attempt(work):
    """The book must open and save even when the C++, Ruby or C# part is not there. The screens then do that sum themselves."""
    try:
        return work()
    except (httpx.HTTPError, subprocess.SubprocessError, OSError, RuntimeError, ValueError) as e:
        log.error("a part did not answer: %s", type(e).__name__)
        return None


def settle(d: sqlite3.Connection, uid: int, book: dict, today: str) -> bool:
    """Writes down repeating bills and pay that have arrived. The dates come from the Ruby code."""
    due = engines.run_recurring(book["rec"], today)
    if not due["entries"]:
        return False
    by_id, wallets = {r["id"]: r for r in book["rec"]}, {w["id"] for w in book["acc"]}
    for x in due["entries"]:
        r = by_id[x["id"]]
        wallet = r["acc"] if r.get("acc") in wallets else book["acc"][0]["id"]
        book["tx"].append({"id": secrets.token_hex(5), "date": x["date"], "time": "06:00", "type": r["type"], "amt": r["amt"], "cat": r["cat"], "name": r["name"], "note": "", "acc": wallet, "rec": r["id"]})
    for r in book["rec"]:
        r["next"] = due["next"][r["id"]]
    book["tx"].sort(key=lambda t: (t["date"], t["time"]), reverse=True)
    db.write_personal(d, uid, m.Personal.model_validate(book).model_dump(exclude_none=True))
    d.execute("UPDATE users SET rev = rev + 1 WHERE id = ?", (uid,))
    return True


@app.get("/api/book")
def get_book(today: m.Day, user: User):
    uid = user["id"]
    with db.connect() as d:
        book = db.read_personal(d, uid)
        if book:
            attempt(lambda: settle(d, uid, book, today))
        rev = d.execute("SELECT rev FROM users WHERE id = ?", (uid,)).fetchone()["rev"]
        company = db.read_company(d, uid)
    profile = sec.unseal(user["profile_enc"], uid)
    return {
        "rev": rev,
        "personal": book,
        "profile": json.loads(profile) if profile else {},
        "settings": json.loads(user["settings"]),
        "outlook": attempt(lambda: engines.outlook(book, today)) if book else None,
        "business": company and {"company": company, "tax": attempt(lambda: engines.company_tax(company))},
    }


@app.put("/api/book")
def put_book(body: m.Book, user: User):
    uid, book = user["id"], body.personal.model_dump(exclude_none=True)
    with db.connect() as d:
        rev = d.execute("SELECT rev FROM users WHERE id = ?", (uid,)).fetchone()["rev"]
        if rev != body.rev:
            raise HTTPException(409, "changed")  # another device saved first
        try:
            db.write_personal(d, uid, book)
        except sqlite3.IntegrityError:
            raise HTTPException(422, "invalid") from None
        profile = body.profile.model_dump_json(exclude_none=True)
        d.execute("UPDATE users SET rev = rev + 1, profile_enc = ?, settings = ? WHERE id = ?", (sec.seal(profile, uid), body.settings.model_dump_json(), uid))
    return {"rev": rev + 1, "outlook": attempt(lambda: engines.outlook(book, body.today))}


@app.post("/api/restore")
def restore(body: m.Restore, user: User):
    """Replaces everything with a backup, in one step: either all of it is accepted, or nothing changes."""
    uid, company = user["id"], body.company and body.company.model_dump(exclude_none=True)
    if company:
        if not engines.check_company(company):
            raise HTTPException(422, "invalid")
        company["log"].insert(0, {"who": body.profile.first or "Owner", "what": "Restored from a backup", "at": body.now})
    with db.connect() as d:
        try:
            db.write_personal(d, uid, body.personal.model_dump(exclude_none=True))
            d.execute("DELETE FROM companies WHERE user_id = ?", (uid,))
            if company:
                db.write_company(d, uid, company)
        except sqlite3.IntegrityError:
            raise HTTPException(422, "invalid") from None
        profile = body.profile.model_dump_json(exclude_none=True)
        # a new revision, so that another open device reloads instead of writing its old copy back
        d.execute("UPDATE users SET rev = rev + 1, profile_enc = ?, settings = ? WHERE id = ?", (sec.seal(profile, uid), body.settings.model_dump_json(), uid))
    return {}


# ---- business: the C# service decides, this only stores what it returns ----


@app.post("/api/business/start")
def start_company(body: m.StartCompany, user: User):
    settings = json.loads(user["settings"])
    company = sample.company(body.today, settings.get("vat", 5), settings.get("pst", 0)) if body.sample else sample.empty(body.name, body.owner)
    with db.connect() as d:
        old = d.execute("SELECT sample FROM companies WHERE user_id = ?", (user["id"],)).fetchone()
        if old and not old["sample"]:
            raise HTTPException(409, "exists")
        d.execute("DELETE FROM companies WHERE user_id = ?", (user["id"],))
        db.write_company(d, user["id"], company)
    return {"company": company, "tax": engines.company_tax(company)}


@app.post("/api/business/change")
def change_company(body: m.Change, user: User):
    with db.connect() as d:
        company = db.read_company(d, user["id"])
        if company is None:
            raise HTTPException(404, "company")
        status, answer = engines.business({**body.model_dump(exclude_none=True), "newId": secrets.token_hex(5), "company": company})
        if status != 200:
            raise HTTPException(status, answer.get("error", "invalid"))
        db.write_company(d, user["id"], answer["company"])
    return answer


# ---- reports: rows are gathered here, Java makes the file ----

KIND = {"in": "Income", "out": "Expense", "save": "Savings", "move": "Transfer"}


def personal_rows(p: dict) -> list[list]:
    wallets = {w["id"]: w["name"] for w in p["acc"]}
    rows = [["Date", "Time", "Type", "Name", "Category", "Wallet", "Amount", "Note"]]
    for t in p["tx"]:
        rows.append([t["date"], t["time"], KIND[t["type"]], t["name"], t["cat"], wallets.get(t.get("acc"), ""), f"{t['amt'] if t['type'] == 'in' else -t['amt']:.2f}", t["note"]])
    return rows


def company_rows(c: dict) -> list[list]:
    rows = [["Type", "Reference", "Person or customer", "Department", "Category", "Date", "Net", "Tax", "Provincial tax", "Gross", "Status"]]
    for x in c["claims"]:
        both = 100 + x["vat"] + x["pst"]
        tax, pst = round(x["gross"] * x["vat"] / both, 2), round(x["gross"] * x["pst"] / both, 2)
        rows.append(["Claim", x["name"], x["who"], x["dept"], x["cat"], x["date"], f"{x['gross'] - tax - pst:.2f}", f"{tax:.2f}", f"{pst:.2f}", f"{x['gross']:.2f}", x["st"]])
    for x in c["inv"]:
        tax, pst = round(x["net"] * x["vat"] / 100, 2), round(x["net"] * x["pst"] / 100, 2)
        rows.append(["Invoice", x["id"], x["to"], "", "", x["due"], f"{x['net']:.2f}", f"{tax:.2f}", f"{pst:.2f}", f"{x['net'] + tax + pst:.2f}", "Paid" if x["paid"] else "Open"])
    return rows


@app.post("/api/report")
def make_report(body: m.Report, user: User):
    with db.connect() as d:
        data = db.read_personal(d, user["id"]) if body.kind == "personal" else db.read_company(d, user["id"])
    if not data:
        raise HTTPException(404, "empty")
    out = io.StringIO()
    csv.writer(out, lineterminator="\n").writerows(personal_rows(data) if body.kind == "personal" else company_rows(data))
    title = "Household account book" if body.kind == "personal" else f"{data['name']}, business report"
    currency = json.loads(user["settings"]).get("cur", "CAD")
    file = engines.report(out.getvalue(), body.format, "DST FINANCE", f"{title}, {body.today}, {currency}")
    kind = "application/pdf" if body.format == "pdf" else "text/csv"
    return Response(file, media_type=kind, headers={"Content-Disposition": f'attachment; filename="dst-finance-{body.kind}-{body.today}.{body.format}"'})


if config.FRONTEND.is_dir():
    app.mount("/", StaticFiles(directory=config.FRONTEND, html=True))
