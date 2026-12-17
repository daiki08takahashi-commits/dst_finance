"""Runs the whole backend: Python with the real C++, Ruby, Java and C# parts."""
import json
import base64
import os
import socket
import sqlite3
import subprocess
import tempfile
import time
from datetime import date, timedelta
from pathlib import Path

import pytest

os.environ["DST_DATA"] = tempfile.mkdtemp(prefix="dst-test-")
BACKEND = Path(__file__).resolve().parents[2]

from fastapi.testclient import TestClient  # noqa: E402

from dst import config, db, security as sec  # noqa: E402
from dst.app import app  # noqa: E402

TODAY = "2026-12-17"
PASSWORD = "maple syrup 42"
HEAD = {"x-dst": "1"}


@pytest.fixture(scope="session", autouse=True)
def services():
    env = {**os.environ, "DST_INTERNAL_TOKEN": config.internal_token()}
    running = [
        subprocess.Popen(["java", "-cp", str(BACKEND / "java/build"), "Reports"], env=env),
        subprocess.Popen(["dotnet", str(BACKEND / "csharp/bin/Release/net8.0/Business.dll")], env=env),
    ]
    for port in (8082, 8083):
        for _ in range(100):
            with socket.socket() as s:
                if s.connect_ex(("127.0.0.1", port)) == 0:
                    break
            time.sleep(0.1)
    yield
    for p in running:
        p.terminate()


@pytest.fixture
def web():
    with TestClient(app, headers=HEAD) as c:
        yield c


count = 0


@pytest.fixture
def me(web):
    global count
    count += 1
    web.email = f"user{count}@example.ca"
    r = web.post("/api/register", json={"email": web.email, "password": PASSWORD})
    assert r.status_code == 200
    web.recovery = r.json()["recovery"]
    return web


def book(**change):
    base = {"acc": [{"id": "main", "name": "Everyday money", "type": "Bank account", "open": 500}], "tx": [], "rec": [], "bud": {}, "goals": [], "debts": [], "splits": [], "chat": [], "cats": []}
    return {**base, **change}


def put(web, personal, rev=0, **extra):
    return web.put("/api/book", json={"rev": rev, "today": TODAY, "personal": personal, "profile": {}, "settings": {}, **extra})


def day(n):
    return (date.fromisoformat(TODAY) + timedelta(days=n)).isoformat()


def payday(n, **change):
    return {"id": "pay", "type": "in", "payday": True, "name": "Pay", "amt": 1000, "cat": "Salary", "freq": "Monthly", "next": day(n), "day": int(day(n)[8:]), "acc": "main", **change}


def test_login_and_logout(me):
    assert me.post("/api/login", json={"email": me.email, "password": "wrong password"}).status_code == 401
    me.post("/api/logout")
    assert me.get("/api/me").status_code == 401
    assert me.post("/api/login", json={"email": me.email.upper(), "password": PASSWORD}).json() == {"next": "open"}
    assert me.get("/api/me").json()["email"] == me.email


def test_short_password_and_double_email_are_refused(me):
    assert me.post("/api/register", json={"email": "x@example.ca", "password": "short"}).status_code == 422
    assert me.post("/api/register", json={"email": me.email, "password": PASSWORD}).status_code == 409


def test_another_site_cannot_use_the_cookie(me):
    assert me.post("/api/logout", headers={"x-dst": ""}).status_code == 403


def test_five_wrong_tries_start_a_wait(me):
    for _ in range(5):
        me.post("/api/login", json={"email": me.email, "password": "nope nope no"})
    assert me.post("/api/login", json={"email": me.email, "password": PASSWORD}).status_code == 429


def test_two_step_login(me):
    secret = me.post("/api/me/2fa/start").json()["secret"]
    now = int(time.time()) // 30
    assert me.post("/api/me/2fa/on", json={"code": "000000"}).status_code == 403
    assert me.post("/api/me/2fa/on", json={"code": sec.totp(secret, now - 1)}).status_code == 200
    me.post("/api/logout")
    assert me.post("/api/login", json={"email": me.email, "password": PASSWORD}).json() == {"next": "code"}
    assert me.get("/api/me").status_code == 401, "the password alone is not enough"
    assert me.post("/api/login/code", json={"code": sec.totp(secret, now)}).status_code == 200
    assert me.get("/api/me").json()["tfa"] is True
    me.post("/api/login", json={"email": me.email, "password": PASSWORD})
    assert me.post("/api/login/code", json={"code": sec.totp(secret, now)}).status_code == 401, "a code works once"


def test_totp_matches_the_standard():
    assert sec.totp(base64.b32encode(b"12345678901234567890").decode(), 59 // 30) == "287082"


def test_recovery_code(me):
    put(me, book())
    r = me.post("/api/recover", json={"email": me.email, "code": me.recovery.lower(), "password": "new password 99"})
    assert r.status_code == 200 and r.json()["recovery"] != me.recovery
    assert me.post("/api/recover", json={"email": me.email, "code": me.recovery, "password": "another one 11"}).status_code == 401
    assert me.post("/api/login", json={"email": me.email, "password": "new password 99"}).status_code == 200
    assert me.get("/api/book", params={"today": TODAY}).json()["personal"]["acc"][0]["open"] == 500


def test_idle_session_closes(me):
    with db.connect() as d:
        d.execute("UPDATE sessions SET seen = seen - 16 * 60")
    assert me.get("/api/me").json() == {"error": "idle"}


def test_a_new_password_logs_out_other_devices(me):
    with TestClient(app, headers=HEAD) as other:
        other.post("/api/login", json={"email": me.email, "password": PASSWORD})
        assert len(me.get("/api/me").json()["devices"]) == 2
        assert me.post("/api/me/password", json={"password": PASSWORD, "new": "third password 1"}).status_code == 200
        assert other.get("/api/me").status_code == 401
    assert me.get("/api/me").status_code == 200


def test_cpp_outlook(me):
    r = put(me, book(rec=[payday(20)]))
    assert r.json()["outlook"]["daily"] == 25
    bill = {"id": "b", "type": "out", "name": "Phone", "amt": 100, "cat": "Utilities", "freq": "Monthly", "next": day(5), "day": int(day(5)[8:]), "acc": "main"}
    r = put(me, book(rec=[payday(20), bill]), rev=1)
    assert r.json()["outlook"]["daily"] == 20


def test_ruby_writes_down_bills_that_arrived(me):
    put(me, book(rec=[payday(-1, freq="Biweekly")]))
    got = me.get("/api/book", params={"today": TODAY}).json()
    assert [(t["date"], t["amt"], t["rec"]) for t in got["personal"]["tx"]] == [(day(-1), 1000, "pay")]
    assert got["personal"]["rec"][0]["next"] == day(13)
    again = me.get("/api/book", params={"today": TODAY}).json()
    assert len(again["personal"]["tx"]) == 1, "never twice"


def test_the_book_comes_back_whole_and_is_encrypted_on_disk(me):
    pic = "data:image/png;base64,iVBORw0KGgo="
    tx = {"id": "t1", "date": TODAY, "time": "09:00", "type": "out", "amt": 12.5, "cat": "Groceries", "name": "Secret bakery", "note": "for Mum", "acc": "main", "tax": 0.6, "items": [{"name": "Rye", "price": 5}], "img": pic}
    split = {"id": "s", "name": "Dinner", "total": 40, "date": TODAY, "ppl": [{"n": "You", "paid": True}, {"n": "Tom", "paid": False}]}
    put(me, book(tx=[tx], bud={"Groceries": 400}, splits=[split]), profile={"first": "Mirabel", "zip": "R3L 0A1"}, settings={"lang": "fr"})
    got = me.get("/api/book", params={"today": TODAY}).json()
    assert got["personal"]["tx"] == [tx] and got["personal"]["splits"] == [split] and got["personal"]["bud"] == {"Groceries": 400}
    assert got["profile"]["first"] == "Mirabel" and got["settings"]["lang"] == "fr"
    raw = b"".join(p.read_bytes() for p in config.DATA.glob("dst.sqlite3*"))
    for private in (b"Secret bakery", b"for Mum", b"Mirabel", b"R3L 0A1", b"iVBORw0KGgo", PASSWORD.encode(), me.recovery.encode()):
        assert private not in raw


def test_a_second_device_cannot_overwrite_newer_changes(me):
    put(me, book())
    assert put(me, book(), rev=0).status_code == 409


def test_bad_input_is_refused_without_repeating_it(me):
    r = put(me, book(acc=[{"id": "main", "name": "x", "type": "Cash", "open": "private-value"}]))
    assert r.status_code == 422 and "private-value" not in r.text


def test_one_person_cannot_see_another(me):
    put(me, book(bud={"Mine": 1}))
    with TestClient(app, headers=HEAD) as other:
        other.post("/api/register", json={"email": "other@example.ca", "password": PASSWORD})
        assert other.get("/api/book", params={"today": TODAY}).json()["personal"] is None


def change(web, role, action, **extra):
    return web.post("/api/business/change", json={"role": role, "action": action, "now": f"{TODAY} 10:00", **extra})


def test_csharp_business_rules(me):
    start = me.post("/api/business/start", json={"name": "x", "sample": True, "today": TODAY}).json()
    assert start["tax"]["taxOnSales"] == 651
    assert change(me, "Employee", "claim.approve", id="c0").status_code == 403
    ok = change(me, "Manager", "claim.approve", id="c0").json()["company"]
    assert ok["claims"][0]["st"] == "Approved" and ok["log"][0]["what"] == "Approved claim: Trade show train"
    assert change(me, "Manager", "claim.approve", id="c0").status_code == 422
    sent = change(me, "Owner", "invoice.save", invoice={"to": "Café Õ", "net": 100, "vat": 5, "due": day(30)}).json()["company"]
    assert sent["inv"][0]["id"] == "INV-1045"
    saved = me.get("/api/book", params={"today": TODAY}).json()["business"]["company"]
    assert saved == sent, "what C# returned is what was stored"
    assert len(saved["log"]) == 6


def test_manitoba_tax_and_editing_everything(me):
    me.post("/api/business/start", json={"name": "Prairie", "owner": "Miko", "today": TODAY})
    sent = change(me, "Owner", "invoice.save", invoice={"to": "A", "net": 100, "vat": 5, "pst": 7, "due": TODAY}).json()
    assert (sent["tax"]["taxToPay"], sent["tax"]["pstToPay"]) == (5, 7)
    me_claim = {"who": "Miko", "name": "Chair", "gross": 112, "vat": 5, "pst": 7, "date": TODAY, "cat": "Equipment"}
    cid = change(me, "Owner", "claim.send", claim=me_claim).json()["company"]["claims"][0]["id"]
    tax = change(me, "Owner", "claim.approve", id=cid).json()["tax"]
    assert (tax["taxOnClaims"], tax["taxToPay"], tax["pstToPay"]) == (5, 0, 7), "RST on costs is not claimed back"
    assert change(me, "Owner", "department.save", id="Sales", text="Shop", amount=300, other=20).status_code == 200
    assert change(me, "Owner", "department.save", text="Legal", amount=50).status_code == 200
    assert change(me, "Owner", "department.remove", id="IT").status_code == 200
    assert change(me, "Owner", "category.save", text="Fuel").status_code == 200
    assert change(me, "Owner", "company.save", text="Prairie Ltd").status_code == 200
    assert change(me, "Owner", "invoice.remove", id="INV-1001").status_code == 200
    c = me.get("/api/book", params={"today": TODAY}).json()["business"]["company"]
    assert c["name"] == "Prairie Ltd" and list(c["bud"]) == ["Marketing", "Human resources", "Shop", "Operations", "Legal"]
    assert c["cats"][-1] == "Fuel" and c["inv"] == [] and c["other"]["Shop"] == 20 and c["claims"][0]["pst"] == 7
    assert "100.00,5.00,7.00,112.00" in me.post("/api/report", json={"kind": "business", "format": "csv", "today": TODAY}).text


def test_restore_replaces_all_or_nothing(me, web):
    me.post("/api/business/start", json={"name": "x", "sample": True, "today": TODAY})
    tx = {"id": "t1", "date": TODAY, "time": "09:00", "type": "out", "amt": 12.5, "cat": "Groceries", "name": "Bread", "note": "", "acc": "main"}
    put(me, book(tx=[tx]), profile={"first": "Miko"})
    look = lambda: me.get("/api/book", params={"today": TODAY}).json()  # noqa: E731
    before = look()
    saved = {"now": f"{TODAY} 11:00", "personal": before["personal"], "profile": before["profile"], "settings": before["settings"], "company": before["business"]["company"]}
    # lose everything, then put it back
    assert me.post("/api/restore", json={**saved, "personal": book(), "company": None}).status_code == 200
    empty = look()
    assert empty["personal"]["tx"] == [] and empty["business"] is None
    assert me.post("/api/restore", json=saved).status_code == 200
    after = look()
    assert after["personal"] == before["personal"] and after["profile"] == before["profile"]
    log = after["business"]["company"].pop("log")
    assert log[0]["what"] == "Restored from a backup" and log[1:] == before["business"]["company"].pop("log")
    assert after["business"]["company"] == before["business"]["company"]
    assert put(me, book(), rev=before["rev"]).status_code == 409, "an older copy cannot overwrite the restored book"
    # a damaged file changes nothing
    bad = json.loads(json.dumps(saved))
    bad["company"]["emp"][0]["role"] = "Boss"
    assert me.post("/api/restore", json=bad).status_code == 422
    twice = {**saved, "personal": book(tx=[tx, tx])}
    assert me.post("/api/restore", json=twice).status_code == 422
    assert look()["personal"] == after["personal"] and look()["rev"] == after["rev"]


OLD_SCHEMA = """
CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL, recovery TEXT NOT NULL, totp_enc BLOB, totp_pending_enc BLOB, totp_used INTEGER NOT NULL DEFAULT 0, misses INTEGER NOT NULL DEFAULT 0, wait_until REAL NOT NULL DEFAULT 0, profile_enc BLOB, settings TEXT NOT NULL DEFAULT '{}', state_enc BLOB, rev INTEGER NOT NULL DEFAULT 0, created REAL NOT NULL);
CREATE TABLE wallets (user_id INTEGER, id TEXT, pos INTEGER, name_enc BLOB, type TEXT, opening NUMERIC, due TEXT);
CREATE TABLE recurring (user_id INTEGER, id TEXT, pos INTEGER, type TEXT, name_enc BLOB, amount NUMERIC, category TEXT, freq TEXT, next TEXT, day INTEGER, every INTEGER, wallet_id TEXT, payday INTEGER, subscription INTEGER, unused INTEGER);
CREATE TABLE goals (user_id INTEGER, id TEXT, pos INTEGER, name_enc BLOB, target NUMERIC, opening NUMERIC, due TEXT);
CREATE TABLE debts (user_id INTEGER, id TEXT, pos INTEGER, name_enc BLOB, kind TEXT, opening NUMERIC, rate NUMERIC, minimum NUMERIC, due TEXT);
CREATE TABLE transactions (user_id INTEGER, id TEXT, date TEXT, time TEXT, type TEXT, amount NUMERIC, category TEXT, name_enc BLOB, note_enc BLOB, wallet_id TEXT, to_wallet_id TEXT, goal_id TEXT, debt_id TEXT, recurring_id TEXT, tax NUMERIC, items_enc BLOB, receipt_enc BLOB);
CREATE TABLE budgets (user_id INTEGER, category TEXT, amount NUMERIC);
CREATE TABLE companies (user_id INTEGER PRIMARY KEY, name TEXT, sample INTEGER);
CREATE TABLE departments (user_id INTEGER, name TEXT, pos INTEGER, budget NUMERIC, other_spend NUMERIC);
CREATE TABLE employees (user_id INTEGER, id TEXT, pos INTEGER, name TEXT, role TEXT, department TEXT);
CREATE TABLE claims (user_id INTEGER, id TEXT, pos INTEGER, employee TEXT, department TEXT, name TEXT, gross NUMERIC, tax_rate NUMERIC, date TEXT, status TEXT, category TEXT);
CREATE TABLE invoices (user_id INTEGER, id TEXT, pos INTEGER, customer TEXT, net NUMERIC, tax_rate NUMERIC, due TEXT, paid INTEGER);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY, user_id INTEGER, who TEXT, what TEXT, at TEXT);
"""


def test_a_database_from_the_first_version_is_moved_and_encrypted(tmp_path, monkeypatch):
    from dst import db
    from dst.security import seal

    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.setattr("dst.security._aes", None)
    d = sqlite3.connect(tmp_path / "dst.sqlite3")
    d.executescript(OLD_SCHEMA)
    rest = json.dumps({"splits": [], "chat": [], "cats": ["Garden"], "plan": {"save": 5}, "st": {"money": True, "hide": False}})
    d.execute("INSERT INTO users (id, email, password, recovery, state_enc, created) VALUES (1, 'a@b.ca', 'x', 'x', ?, 0)", (seal(rest, 1),))
    d.execute("INSERT INTO wallets VALUES (1, 'main', 0, ?, 'Cash', 70.5, NULL)", (seal("Jar", 1),))
    d.execute("INSERT INTO transactions (user_id, id, date, time, type, amount, category, name_enc, wallet_id) VALUES (1, 't', ?, '09:00', 'out', 1234.56, 'Groceries', ?, 'main')", (TODAY, seal("Bread", 1)))
    d.execute("INSERT INTO budgets VALUES (1, 'Groceries', 300)")
    d.execute("INSERT INTO companies VALUES (1, 'Zebra Ltd', 0)")
    d.execute("INSERT INTO departments VALUES (1, 'Sales', 0, 500, 20)")
    d.execute("INSERT INTO employees VALUES (1, 'e0', 0, 'Miko', 'Owner', 'Sales')")
    d.execute("INSERT INTO invoices VALUES (1, 'INV-1001', 0, 'Walrus Inc', 100, 5, ?, 0)", (TODAY,))
    d.execute("INSERT INTO audit_log VALUES (1, 1, 'Miko', 'Created invoice: INV-1001', ?)", (f"{TODAY} 10:00",))
    d.commit()
    d.close()
    db.setup()
    db.setup()  # a second start changes nothing
    with db.connect() as d:
        p, c = db.read_personal(d, 1), db.read_company(d, 1)
    assert (p["acc"][0]["name"], p["tx"][0]["amt"], p["tx"][0]["name"], p["bud"], p["cats"]) == ("Jar", 1234.56, "Bread", {"Groceries": 300}, ["Garden"])
    assert (c["name"], c["inv"][0]["to"], c["bud"], c["other"], c["log"][0]["who"]) == ("Zebra Ltd", "Walrus Inc", {"Sales": 500}, {"Sales": 20}, "Miko")
    raw = b"".join(f.read_bytes() for f in tmp_path.glob("dst.sqlite3*"))
    assert not [w for w in (b"Zebra", b"Walrus", b"Groceries", b"Sales", b"Miko") if w in raw], "nothing readable is left in the file"


def test_only_changed_rows_are_written(me):
    from dst import db

    tx = [{"id": f"t{i}", "date": TODAY, "time": "09:00", "type": "out", "amt": i + 1, "cat": "Groceries", "name": f"Shop {i}", "note": "", "acc": "main"} for i in range(200)]
    put(me, book(tx=tx))
    with db.connect() as d:
        uid = d.execute("SELECT id FROM users WHERE email = ?", (me.email,)).fetchone()[0]
        p = db.read_personal(d, uid)
        assert db.write_personal(d, uid, p) == 0
        p["tx"][3]["amt"] = 99
        del p["tx"][5]
        assert db.write_personal(d, uid, p) == 1
        assert len(db.read_personal(d, uid)["tx"]) == 199


def test_the_household_book_works_when_the_other_parts_are_down(me, monkeypatch):
    me.post("/api/business/start", json={"name": "x", "sample": True, "today": TODAY})
    monkeypatch.setattr(config, "BUSINESS_URL", "http://127.0.0.1:9")
    monkeypatch.setattr(config, "RUBY", "no-such-ruby")
    monkeypatch.setattr("dst.engines._cpp", lambda: (_ for _ in ()).throw(RuntimeError("missing")))
    r = put(me, book(rec=[payday(3)]))
    assert r.status_code == 200 and r.json()["outlook"] is None
    seen = me.get("/api/book", params={"today": TODAY}).json()
    assert len(seen["personal"]["rec"]) == 1 and seen["business"]["tax"] is None and seen["business"]["company"]["name"]
    assert change(me, "Owner", "claim.approve", id="c0").status_code == 503


def test_java_reports(me):
    tx = {"id": "t1", "date": TODAY, "time": "09:00", "type": "out", "amt": 12.5, "cat": "Groceries", "name": "=1+1", "note": "", "acc": "main"}
    put(me, book(tx=[tx]))
    sheet = me.post("/api/report", json={"kind": "personal", "format": "csv", "today": TODAY})
    assert "'=1+1" in sheet.text and "-12.50" in sheet.text
    pdf = me.post("/api/report", json={"kind": "personal", "format": "pdf", "today": TODAY}).content
    assert pdf.startswith(b"%PDF-") and b"-12.50" in pdf


def test_the_inner_services_refuse_strangers():
    import httpx

    with httpx.Client(trust_env=False) as c:
        assert c.post("http://127.0.0.1:8082/report", content="a").status_code == 403
        assert c.post("http://127.0.0.1:8083/apply", json={}).status_code == 403


def test_deleting_an_account_removes_everything(me):
    put(me, book(bud={"Groceries": 1}))
    me.post("/api/business/start", json={"name": "x", "sample": True, "today": TODAY})
    uid = sqlite3.connect(config.DATA / "dst.sqlite3").execute("SELECT id FROM users WHERE email = ?", (me.email,)).fetchone()[0]
    assert me.post("/api/me/delete", json={"password": "wrong"}).status_code == 403
    assert me.post("/api/me/delete", json={"password": PASSWORD}).status_code == 200
    d = sqlite3.connect(config.DATA / "dst.sqlite3")
    for (table,) in d.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall():
        column = "id" if table == "users" else "user_id"
        assert d.execute(f"SELECT count(*) FROM {table} WHERE {column} = ?", (uid,)).fetchone()[0] == 0, table
