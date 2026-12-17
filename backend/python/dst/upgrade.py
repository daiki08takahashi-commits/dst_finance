"""Moves a database from the first version, where amounts and business records were readable, to the encrypted tables."""
import json
import sqlite3

from . import sample
from .security import unseal

TABLES = ("wallets", "recurring", "goals", "debts", "transactions", "budgets", "departments", "employees", "claims", "invoices", "audit_log", "companies")


def needed(db: sqlite3.Connection) -> bool:
    return any(r["name"] == "amount" for r in db.execute("PRAGMA table_info(transactions)"))


def _get(row: sqlite3.Row, name: str, default):
    return row[name] if name in row.keys() else default


def read_personal(db: sqlite3.Connection, uid: int) -> dict | None:
    state = db.execute("SELECT state_enc FROM users WHERE id = ?", (uid,)).fetchone()["state_enc"]
    if state is None:
        return None
    u = lambda v: unseal(v, uid)  # noqa: E731
    rows = lambda table, order="pos": db.execute(f"SELECT * FROM old_{table} WHERE user_id = ? ORDER BY {order}", (uid,))  # noqa: E731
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


def read_company(db: sqlite3.Connection, uid: int) -> dict | None:
    c = db.execute("SELECT * FROM old_companies WHERE user_id = ?", (uid,)).fetchone()
    if c is None:
        return None
    rows = lambda table, order="pos": db.execute(f"SELECT * FROM old_{table} WHERE user_id = ? ORDER BY {order}", (uid,)).fetchall()  # noqa: E731
    departments = rows("departments")
    return {
        "demo": bool(c["sample"]),
        "name": c["name"],
        "emp": [{"id": r["id"], "name": r["name"], "role": r["role"], "dept": r["department"]} for r in rows("employees")],
        "claims": [{"id": r["id"], "who": r["employee"], "dept": r["department"], "name": r["name"], "gross": r["gross"], "vat": r["tax_rate"], "pst": _get(r, "pst_rate", 0), "date": r["date"], "st": r["status"], "cat": r["category"]} for r in rows("claims")],
        "inv": [{"id": r["id"], "to": r["customer"], "net": r["net"], "vat": r["tax_rate"], "pst": _get(r, "pst_rate", 0), "due": r["due"], "paid": bool(r["paid"])} for r in rows("invoices")],
        "bud": {r["name"]: r["budget"] for r in departments},
        "other": {r["name"]: r["other_spend"] for r in departments},
        "cats": json.loads(_get(c, "categories", "[]")) or list(sample.CATEGORIES),
        "log": [{"who": r["who"], "what": r["what"], "at": r["at"]} for r in rows("audit_log", "id DESC")],
    }


def run(db: sqlite3.Connection, schema: str, write_personal, write_company) -> None:
    db.execute("DROP INDEX IF EXISTS transactions_by_date")
    for table in TABLES:
        db.execute(f"ALTER TABLE {table} RENAME TO old_{table}")
    for statement in schema.split(";"):
        if statement.strip():
            db.execute(statement)
    for (uid,) in db.execute("SELECT id FROM users").fetchall():
        if book := read_personal(db, uid):
            write_personal(db, uid, book)
        if company := read_company(db, uid):
            write_company(db, uid, company)
    for table in TABLES:
        db.execute(f"DROP TABLE old_{table}")
