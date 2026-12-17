"""What the browser may send. Anything else is refused before it reaches the database."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Day = Annotated[str, StringConstraints(pattern=r"^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")]
Clock = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]
Id = Annotated[str, StringConstraints(min_length=1, max_length=40)]
Name = Annotated[str, StringConstraints(max_length=200)]
Money = Annotated[float, Field(ge=-1e9, le=1e9, allow_inf_nan=False)]
Positive = Annotated[float, Field(ge=0, le=1e9, allow_inf_nan=False)]
Picture = Annotated[str, StringConstraints(max_length=900_000, pattern=r"^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$")]
Password = Annotated[str, StringConstraints(min_length=10, max_length=200)]
Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200, pattern=r"^[^@\s]+@[^@\s]+$")]


class Model(BaseModel):
    model_config = ConfigDict(extra="ignore")


class Wallet(Model):
    id: Id
    name: Name
    type: Name
    open: Money
    due: Day | Literal[""] | None = None


class Recurring(Model):
    id: Id
    type: Literal["in", "out"]
    name: Name
    amt: Positive
    cat: Name
    freq: Literal["Daily", "Weekly", "Biweekly", "Monthly", "Yearly", "Custom"]
    next: Day
    day: int = Field(default=1, ge=1, le=31)
    every: int | None = Field(default=None, ge=1, le=400)
    acc: Id | None = None
    payday: bool = False
    sub: bool = False
    unused: bool = False


class Goal(Model):
    id: Id
    name: Name
    target: Positive
    open: Money
    by: Day


class Debt(Model):
    id: Id
    name: Name
    kind: Name
    open: Money
    rate: Positive
    min: Positive
    due: Day


class Item(Model):
    name: Name
    price: Money


class Transaction(Model):
    id: Id
    date: Day
    time: Clock
    type: Literal["in", "out", "save", "move"]
    amt: Positive
    cat: Name
    name: Name
    note: Annotated[str, StringConstraints(max_length=1000)] | None = ""
    acc: Id | None = None
    to: Id | None = None
    goal: Id | None = None
    debt: Id | None = None
    rec: Id | None = None
    tax: Positive | None = None
    items: list[Item] | None = Field(default=None, max_length=100)
    img: Picture | None = None


class Person(Model):
    n: Name
    paid: bool


class Split(Model):
    id: Id
    name: Name
    total: Positive
    date: Day
    ppl: list[Person] = Field(min_length=1, max_length=50)


class Proposal(Model):
    cat: Name
    to: Positive


class Message(Model):
    t: Annotated[str, StringConstraints(max_length=4000)]
    me: int | None = None
    done: int | None = None
    act: Proposal | None = None


class Plan(Model):
    save: Positive = 0


class Steps(Model):
    money: bool = False
    hide: bool = False


class Personal(Model):
    acc: list[Wallet] = Field(min_length=1, max_length=50)
    tx: list[Transaction] = Field(max_length=50_000)
    rec: list[Recurring] = Field(max_length=500)
    bud: dict[Name, Positive] = Field(max_length=200)
    goals: list[Goal] = Field(max_length=200)
    debts: list[Debt] = Field(max_length=200)
    splits: list[Split] = Field(max_length=500)
    chat: list[Message] = Field(max_length=60)
    cats: list[Name] = Field(max_length=100)
    plan: Plan = Plan()
    st: Steps = Steps()


class Profile(Model):
    first: Name | None = ""
    last: Name | None = ""
    phone: Name | None = ""
    born: Day | Literal[""] | None = ""
    street: Name | None = ""
    city: Name | None = ""
    prov: Name | None = ""
    zip: Name | None = ""
    photo: Picture | None = None


class Settings(Model):
    lang: Literal["en", "fr", "nl", "et"] = "en"
    region: Name = "Canada"
    cur: Literal["CAD", "USD", "EUR", "GBP"] = "CAD"
    num: Literal["en", "fr", "nl", "et"] = "en"
    date: Name = "DD/MM/YYYY"
    theme: Literal["auto", "light", "dark"] = "auto"
    lock: Literal[5, 15, 60] = 15
    score: bool = True
    alerts: bool = True
    ws: Literal["personal", "business"] = "personal"
    role: Literal["Owner", "Administrator", "Accountant", "Manager", "Employee"] = "Owner"
    prov: Name = ""
    vat: float = Field(default=5, ge=0, le=100)
    pst: float = Field(default=0, ge=0, le=100)


class Book(Model):
    rev: int
    today: Day
    personal: Personal
    profile: Profile
    settings: Settings


class Credentials(Model):
    email: Email
    password: Password


class Login(Model):
    email: Annotated[str, StringConstraints(max_length=200)]
    password: Annotated[str, StringConstraints(max_length=200)]


class Code(Model):
    code: Annotated[str, StringConstraints(max_length=12)]


class Recover(Model):
    email: Annotated[str, StringConstraints(max_length=200)]
    code: Annotated[str, StringConstraints(max_length=60)]
    password: Password


class Check(Model):
    password: Annotated[str, StringConstraints(max_length=200)]


class NewPassword(Check):
    new: Password


class NewEmail(Check):
    email: Email


class StartCompany(Model):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    owner: Name = ""
    sample: bool = False
    today: Day


class Employee(Model):
    id: Name = ""
    name: Name
    role: Name
    dept: Name


class Claim(Model):
    who: Name = ""
    name: Name
    gross: Positive
    vat: float = Field(ge=0, le=100)
    pst: float = Field(default=0, ge=0, le=100)
    date: Day
    cat: Name


class Invoice(Model):
    to: Name
    net: Positive
    vat: float = Field(ge=0, le=100)
    pst: float = Field(default=0, ge=0, le=100)
    due: Day


class Change(Model):
    role: Name
    action: Name
    id: Name = ""
    text: Name = ""
    amount: Positive = 0
    other: Positive = 0
    now: Annotated[str, StringConstraints(pattern=r"^\d{4}-\d\d-\d\d \d\d:\d\d$")]
    employee: Employee | None = None
    claim: Claim | None = None
    invoice: Invoice | None = None


class Report(Model):
    kind: Literal["personal", "business"]
    format: Literal["csv", "pdf"]
    today: Day


# ---- a whole company, from a backup file ----


class StaffMember(Employee):
    id: Id


class SavedClaim(Claim):
    id: Id
    dept: Name
    st: Literal["Waiting", "Approved", "Rejected"]


class SavedInvoice(Invoice):
    id: Id
    paid: bool


class LogEntry(Model):
    who: Name
    what: Annotated[str, StringConstraints(max_length=500)]
    at: Annotated[str, StringConstraints(pattern=r"^\d{4}-\d\d-\d\d \d\d:\d\d$")]


class Company(Model):
    demo: bool = False
    name: Name
    emp: list[StaffMember] = Field(min_length=1, max_length=2000)
    claims: list[SavedClaim] = Field(max_length=50_000)
    inv: list[SavedInvoice] = Field(max_length=50_000)
    bud: dict[Name, Positive] = Field(max_length=200)
    other: dict[Name, Positive] = Field(default={}, max_length=200)
    cats: list[Name] = Field(min_length=1, max_length=200)
    log: list[LogEntry] = Field(default=[], max_length=100_000)


class Restore(Model):
    now: Annotated[str, StringConstraints(pattern=r"^\d{4}-\d\d-\d\d \d\d:\d\d$")]
    personal: Personal
    profile: Profile
    settings: Settings
    company: Company | None = None
