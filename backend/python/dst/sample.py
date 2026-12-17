"""A made-up company to look around in."""
from datetime import date, timedelta


CATEGORIES = ("Travel", "Meals", "Equipment", "Print", "Software", "Other")


def company(today: str, tax: float, pst: float = 0) -> dict:
    t = date.fromisoformat(today)
    ago = lambda n: (t - timedelta(days=n)).isoformat()  # noqa: E731
    people = [("Mara Ellison", "Owner", "Operations"), ("Joonas Tamm", "Administrator", "IT"), ("Claire Dubois", "Accountant", "Operations"), ("Sam Okafor", "Manager", "Marketing"), ("Lotte de Vries", "Employee", "Marketing"), ("Ben Hart", "Employee", "Sales")]
    claims = [("Lotte de Vries", "Marketing", "Trade show train", 84.6, 1, "Waiting", "Travel"), ("Ben Hart", "Sales", "Client lunch", 56.2, 2, "Waiting", "Meals"), ("Joonas Tamm", "IT", "USB-C docks", 238.8, 3, "Waiting", "Equipment"), ("Lotte de Vries", "Marketing", "Poster printing", 312, 6, "Approved", "Print"), ("Ben Hart", "Sales", "Parking", 18, 9, "Approved", "Travel"), ("Sam Okafor", "Marketing", "Hotel upgrade", 140, 11, "Rejected", "Travel"), ("Joonas Tamm", "IT", "Software licences", 540, 13, "Approved", "Software")]
    invoices = [("INV-1042", "Harbour Café", 1860, 9, False), ("INV-1043", "Linden School", 3240, -6, False), ("INV-1044", "Okello Architects", 4150, -18, False), ("INV-1041", "Fenwick Cycles", 2280, 14, True), ("INV-1040", "Harbour Café", 1490, 25, True)]
    log = [("Mara Ellison", "Signed in", 0), ("Sam Okafor", "Rejected claim: Hotel upgrade", 10), ("Claire Dubois", "Recorded payment: INV-1041", 12), ("Mara Ellison", "Changed role: Sam Okafor to Manager", 15)]
    return {
        "demo": True,
        "name": "Northgate Studio",
        "emp": [{"id": f"e{i}", "name": n, "role": r, "dept": d} for i, (n, r, d) in enumerate(people)],
        "claims": [{"id": f"c{i}", "who": w, "dept": d, "name": n, "gross": g, "vat": tax, "pst": pst, "date": ago(a), "st": s, "cat": c} for i, (w, d, n, g, a, s, c) in enumerate(claims)],
        "inv": [{"id": i, "to": c, "net": n, "vat": tax, "pst": pst, "due": ago(a), "paid": p} for i, c, n, a, p in invoices],
        "bud": {"Marketing": 1400, "Human resources": 600, "Sales": 900, "IT": 1100, "Operations": 1500},
        "other": {"Marketing": 742, "Human resources": 210, "Sales": 388, "IT": 465, "Operations": 1080},
        "cats": list(CATEGORIES),
        "log": [{"who": w, "what": x, "at": f"{ago(a)} 09:{12 + a}"} for w, x, a in log],
    }


def empty(name: str, owner: str) -> dict:
    names = ("Marketing", "Human resources", "Sales", "IT", "Operations")
    return {"demo": False, "name": name, "emp": [{"id": "e0", "name": owner or "Owner", "role": "Owner", "dept": "Operations"}], "claims": [], "inv": [], "bud": dict.fromkeys(names, 500), "other": {}, "cats": list(CATEGORIES), "log": []}
