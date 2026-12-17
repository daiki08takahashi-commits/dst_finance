"""The relational database (SQLite) and how a book is written to and read from its tables."""
import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from . import config, sample
from .models import Personal
from .security import seal, unseal

SCHEMA = (Path(__file__).parent / "schema.sql").read_text()


def setup() -> None:
    config.DATA.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.executescript("PRAGMA journal_mode = WAL;" + SCHEMA)
        # columns that a database from an earlier version does not have yet
        for table, column in (("companies", "categories TEXT NOT NULL DEFAULT '[]'"), ("claims", "pst_rate NUMERIC NOT NULL DEFAULT 0"), ("invoices", "pst_rate NUMERIC NOT NULL DEFAULT 0")):
            if column.split()[0] not in [r["name"] for r in db.execute(f"PRAGMA table_info({table})")]:
                db.execute(f"ALTER TABLE {table} ADD COLUMN {column}")


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    """One transaction: everything inside is saved together, or not at all."""
    db = sqlite3.connect(config.DATA / "dst.sqlite3", timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        db.execute("BEGIN IMMEDIATE")
        yield db
        if db.in_transaction:
            db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise
    finally:
        db.close()


PERSONAL = ("wallets", "recurring", "goals", "debts", "transactions", "budgets")


def _insert(db: sqlite3.Connection, table: str, rows: list[tuple]) -> None:
    if rows:
        db.executemany(f"INSERT INTO {table} VALUES ({','.join('?' * len(rows[0]))})", rows)


def write_personal(db: sqlite3.Connection, uid: int, p: Personal) -> None:
    for table in PERSONAL:
        db.execute(f"DELETE FROM {table} WHERE user_id = ?", (uid,))
    s = lambda v: seal(v, uid)  # noqa: E731
    _insert(db, "wallets", [(uid, w.id, i, s(w.name), w.type, w.open, w.due) for i, w in enumerate(p.acc)])
    _insert(db, "recurring", [(uid, r.id, i, r.type, s(r.name), r.amt, r.cat, r.freq, r.next, r.day, r.every, r.acc, r.payday, r.sub, r.unused) for i, r in enumerate(p.rec)])
    _insert(db, "goals", [(uid, g.id, i, s(g.name), g.target, g.open, g.by) for i, g in enumerate(p.goals)])
    _insert(db, "debts", [(uid, d.id, i, s(d.name), d.kind, d.open, d.rate, d.min, d.due) for i, d in enumerate(p.debts)])
    _insert(db, "budgets", [(uid, k, v) for k, v in p.bud.items()])
    _insert(
        db,
        "transactions",
        [
            (uid, t.id, t.date, t.time, t.type, t.amt, t.cat, s(t.name), s(t.note or None), t.acc, t.to, t.goal, t.debt, t.rec, t.tax,
             s(json.dumps([i.model_dump() for i in t.items])) if t.items else None, s(t.img))
            for t in p.tx
        ],
    )
    rest = p.model_dump(include={"splits", "chat", "cats", "plan", "st"})
    db.execute("UPDATE users SET state_enc = ? WHERE id = ?", (s(json.dumps(rest)), uid))


def read_personal(db: sqlite3.Connection, uid: int) -> dict | None:
    state = db.execute("SELECT state_enc FROM users WHERE id = ?", (uid,)).fetchone()["state_enc"]
    if state is None:
        return None
    u = lambda v: unseal(v, uid)  # noqa: E731
    rows = lambda table, order="pos": db.execute(f"SELECT * FROM {table} WHERE user_id = ? ORDER BY {order}", (uid,))  # noqa: E731
    tx = []
    for r in rows("transactions", "date DESC, time DESC, rowid"):
        t = {"id": r["id"], "date": r["date"], "time": r["time"], "type": r["type"], "amt": r["amount"], "cat": r["category"], "name": u(r["name_enc"]), "note": u(r["note_enc"]) or "", "acc": r["wallet_id"]}
        extra = {"to": r["to_wallet_id"], "goal": r["goal_id"], "debt": r["debt_id"], "rec": r["recurring_id"], "tax": r["tax"], "img": u(r["receipt_enc"])}
        t |= {k: v for k, v in extra.items() if v is not None}
        if r["items_enc"]:
            t["items"] = json.loads(u(r["items_enc"]))
        tx.append(t)
    return {
        "demo": False,
        "acc": [{"id": r["id"], "name": u(r["name_enc"]), "type": r["type"], "open": r["opening"], "due": r["due"]} for r in rows("wallets")],
        "rec": [
            {"id": r["id"], "type": r["type"], "name": u(r["name_enc"]), "amt": r["amount"], "cat": r["category"], "freq": r["freq"], "next": r["next"], "day": r["day"], "every": r["every"], "acc": r["wallet_id"], "payday": bool(r["payday"]), "sub": bool(r["subscription"]), "unused": bool(r["unused"])}
            for r in rows("recurring")
        ],
        "goals": [{"id": r["id"], "name": u(r["name_enc"]), "target": r["target"], "open": r["opening"], "by": r["due"]} for r in rows("goals")],
        "debts": [{"id": r["id"], "name": u(r["name_enc"]), "kind": r["kind"], "open": r["opening"], "rate": r["rate"], "min": r["minimum"], "due": r["due"]} for r in rows("debts")],
        "bud": {r["category"]: r["amount"] for r in rows("budgets", "rowid")},
        "tx": tx,
        **json.loads(u(state)),
    }


def write_company(db: sqlite3.Connection, uid: int, c: dict) -> None:
    """Saves a company after the C# service has checked the change. Old audit entries are never touched."""
    db.execute("INSERT INTO companies VALUES (?,?,?,?) ON CONFLICT (user_id) DO UPDATE SET name = excluded.name, sample = excluded.sample, categories = excluded.categories", (uid, c["name"], c["demo"], json.dumps(c["cats"])))
    for table in ("departments", "employees", "claims", "invoices"):
        db.execute(f"DELETE FROM {table} WHERE user_id = ?", (uid,))
    _insert(db, "departments", [(uid, k, i, v, c["other"].get(k, 0)) for i, (k, v) in enumerate(c["bud"].items())])
    _insert(db, "employees", [(uid, e["id"], i, e["name"], e["role"], e["dept"]) for i, e in enumerate(c["emp"])])
    _insert(db, "claims", [(uid, x["id"], i, x["who"], x["dept"], x["name"], x["gross"], x["vat"], x["date"], x["st"], x["cat"], x["pst"]) for i, x in enumerate(c["claims"])])
    _insert(db, "invoices", [(uid, x["id"], i, x["to"], x["net"], x["vat"], x["due"], x["paid"], x["pst"]) for i, x in enumerate(c["inv"])])
    have = db.execute("SELECT count(*) FROM audit_log WHERE user_id = ?", (uid,)).fetchone()[0]
    for x in reversed(c["log"][: max(0, len(c["log"]) - have)]):
        db.execute("INSERT INTO audit_log (user_id, who, what, at) VALUES (?,?,?,?)", (uid, x["who"], x["what"], x["at"]))


def read_company(db: sqlite3.Connection, uid: int) -> dict | None:
    c = db.execute("SELECT * FROM companies WHERE user_id = ?", (uid,)).fetchone()
    if c is None:
        return None
    rows = lambda table, order="pos": db.execute(f"SELECT * FROM {table} WHERE user_id = ? ORDER BY {order}", (uid,)).fetchall()  # noqa: E731
    departments = rows("departments")
    return {
        "demo": bool(c["sample"]),
        "name": c["name"],
        "emp": [{"id": r["id"], "name": r["name"], "role": r["role"], "dept": r["department"]} for r in rows("employees")],
        "claims": [{"id": r["id"], "who": r["employee"], "dept": r["department"], "name": r["name"], "gross": r["gross"], "vat": r["tax_rate"], "pst": r["pst_rate"], "date": r["date"], "st": r["status"], "cat": r["category"]} for r in rows("claims")],
        "inv": [{"id": r["id"], "to": r["customer"], "net": r["net"], "vat": r["tax_rate"], "pst": r["pst_rate"], "due": r["due"], "paid": bool(r["paid"])} for r in rows("invoices")],
        "bud": {r["name"]: r["budget"] for r in departments},
        "other": {r["name"]: r["other_spend"] for r in departments},
        "cats": json.loads(c["categories"]) or list(sample.CATEGORIES),
        "log": [{"who": r["who"], "what": r["what"], "at": r["at"]} for r in rows("audit_log", "id DESC")],
    }
