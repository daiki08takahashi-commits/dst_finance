"""The SQLite database. Every statement uses placeholders, never text pasted into SQL."""
import json
import sqlite3
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from pathlib import Path

from . import config, upgrade
from .security import mark, seal, unseal

SCHEMA = (Path(__file__).parent / "schema.sql").read_text()


def setup() -> None:
    config.DATA.mkdir(parents=True, exist_ok=True)
    with connect(strict=False) as db:
        moved = upgrade.needed(db)
        if moved:
            upgrade.run(db, SCHEMA, write_personal, write_company)
    plain = sqlite3.connect(config.DATA / "dst.sqlite3", isolation_level=None)
    plain.executescript("PRAGMA journal_mode = WAL;" + SCHEMA)
    if moved:  # wipe the readable rows out of the file as well
        plain.executescript("VACUUM; PRAGMA wal_checkpoint(TRUNCATE);")
    plain.close()


@contextmanager
def connect(strict: bool = True) -> Iterator[sqlite3.Connection]:
    """One transaction: everything inside is saved together, or not at all."""
    db = sqlite3.connect(config.DATA / "dst.sqlite3", timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute(f"PRAGMA foreign_keys = {'ON' if strict else 'OFF'}")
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


def _pack(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def _store(db: sqlite3.Connection, table: str, uid: int, rows: Iterable[tuple[str, dict | list]], ordered: bool = True) -> int:
    """Makes a table match these rows and writes only what is different. Answers how many rows were encrypted again."""
    have = {r["id"]: (r["pos"], r["mark"]) for r in db.execute(f"SELECT id, pos, mark FROM {table} WHERE user_id = ?", (uid,))}
    seen, put, move = set(), [], []
    for i, (name, value) in enumerate(rows):
        key, pos, text = mark(f"{table}:{name}", uid), i if ordered else 0, _pack(value)
        if key in seen:
            raise sqlite3.IntegrityError(f"the same id twice in {table}")
        seen.add(key)
        print_ = mark(text, uid)
        old = have.get(key)
        if old is None or old[1] != print_:
            put.append((uid, key, pos, print_, seal(text, uid)))
        elif old[0] != pos:
            move.append((pos, uid, key))
    db.executemany(f"INSERT INTO {table} VALUES (?,?,?,?,?) ON CONFLICT (user_id, id) DO UPDATE SET pos = excluded.pos, mark = excluded.mark, data_enc = excluded.data_enc", put)
    db.executemany(f"UPDATE {table} SET pos = ? WHERE user_id = ? AND id = ?", move)
    db.executemany(f"DELETE FROM {table} WHERE user_id = ? AND id = ?", [(uid, k) for k in have.keys() - seen])
    return len(put)


def _load(db: sqlite3.Connection, table: str, uid: int) -> list:
    return [json.loads(unseal(r["data_enc"], uid)) for r in db.execute(f"SELECT data_enc FROM {table} WHERE user_id = ? ORDER BY pos, rowid", (uid,))]


LISTS = {"wallets": "acc", "recurring": "rec", "goals": "goals", "debts": "debts", "transactions": "tx"}
REST = ("splits", "chat", "cats", "plan", "st")


def write_personal(db: sqlite3.Connection, uid: int, p: dict) -> int:
    n = sum(_store(db, table, uid, ((x["id"], x) for x in p[key]), ordered=table != "transactions") for table, key in LISTS.items())
    n += _store(db, "budgets", uid, ((k, [k, v]) for k, v in p["bud"].items()))
    db.execute("UPDATE users SET state_enc = ? WHERE id = ?", (seal(_pack({k: p[k] for k in REST if k in p}), uid), uid))
    return n


def read_personal(db: sqlite3.Connection, uid: int) -> dict | None:
    state = db.execute("SELECT state_enc FROM users WHERE id = ?", (uid,)).fetchone()["state_enc"]
    if state is None:
        return None
    book = {key: _load(db, table, uid) for table, key in LISTS.items()}
    book["tx"].sort(key=lambda t: (t["date"], t["time"]), reverse=True)
    return {"demo": False, **book, "bud": dict(_load(db, "budgets", uid)), **json.loads(unseal(state, uid))}


def write_company(db: sqlite3.Connection, uid: int, c: dict) -> None:
    """Saves a company after the C# service has checked the change. Old audit entries are never touched."""
    data = seal(_pack({"name": c["name"], "cats": c["cats"]}), uid)
    db.execute("INSERT INTO companies VALUES (?,?,?) ON CONFLICT (user_id) DO UPDATE SET sample = excluded.sample, data_enc = excluded.data_enc", (uid, bool(c.get("demo")), data))
    _store(db, "departments", uid, ((k, [k, v, c["other"].get(k, 0)]) for k, v in c["bud"].items()))
    for table, key in (("employees", "emp"), ("claims", "claims"), ("invoices", "inv")):
        _store(db, table, uid, ((x["id"], x) for x in c[key]))
    have = db.execute("SELECT count(*) FROM audit_log WHERE user_id = ?", (uid,)).fetchone()[0]
    new = c["log"][: max(0, len(c["log"]) - have)]
    db.executemany("INSERT INTO audit_log (user_id, data_enc) VALUES (?,?)", [(uid, seal(_pack(x), uid)) for x in reversed(new)])


def read_company(db: sqlite3.Connection, uid: int) -> dict | None:
    c = db.execute("SELECT * FROM companies WHERE user_id = ?", (uid,)).fetchone()
    if c is None:
        return None
    departments = _load(db, "departments", uid)
    log = [json.loads(unseal(r["data_enc"], uid)) for r in db.execute("SELECT data_enc FROM audit_log WHERE user_id = ? ORDER BY id DESC", (uid,))]
    return {
        "demo": bool(c["sample"]),
        **json.loads(unseal(c["data_enc"], uid)),
        **{key: _load(db, table, uid) for table, key in (("employees", "emp"), ("claims", "claims"), ("invoices", "inv"))},
        "bud": {k: limit for k, limit, _ in departments},
        "other": {k: other for k, _, other in departments},
        "log": log,
    }
