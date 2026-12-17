namespace Dst.Business;

static class Tests
{
    static int failed;
    static void Check(string what, bool ok) { Console.WriteLine((ok ? "ok   " : "FAIL ") + what); if (!ok) failed++; }
    static bool Throws<T>(Action a) where T : Exception { try { a(); return false; } catch (T) { return true; } }

    static Company Sample() => new()
    {
        Name = "Test",
        Emp = [new() { Id = "1", Name = "Mara", Role = "Owner", Dept = "IT" }, new() { Id = "2", Name = "Ben", Role = "Employee", Dept = "Sales" }],
        Claims = [new() { Id = "c", Who = "Ben", Dept = "Sales", Name = "Lunch", Gross = 105, Vat = 5, Date = "2026-12-01" }],
        Inv = [new() { Id = "INV-1001", To = "Shop", Net = 100, Vat = 5, Due = "2026-12-20" }],
        Cats = ["Meals", "Travel"],
        Bud = new() { ["IT"] = 100, ["Sales"] = 100 }
    };

    public static int Run()
    {
        Change Do(string role, string action, string id = "") => new() { Role = role, Action = action, Id = id, Now = "2026-12-17 10:00", NewId = "n", Company = Sample() };

        Check("an employee cannot approve", Throws<NotAllowed>(() => Rules.Apply(Do("Employee", "claim.approve", "c"))));
        Check("an accountant cannot approve", Throws<NotAllowed>(() => Rules.Apply(Do("Accountant", "claim.approve", "c"))));
        Check("a manager cannot change budgets", Throws<NotAllowed>(() => Rules.Apply(Do("Manager", "department.save", "IT"))));
        Check("an unknown role is refused", Throws<NotAllowed>(() => Rules.Apply(Do("Boss", "claim.approve", "c"))));
        var c = Rules.Apply(Do("Owner", "claim.approve", "c"));
        Check("approval is recorded and logged", c.Claims[0].St == "Approved" && c.Log[0] is { Who: "Mara", What: "Approved claim: Lunch" });
        Check("a claim is reviewed once", Throws<NotValid>(() => Rules.Apply(new Change { Role = "Owner", Action = "claim.reject", Id = "c", Company = c })));
        var send = Do("Employee", "claim.send");
        send.Claim = new() { Who = "Mara", Name = "Taxi", Gross = 20, Vat = 5, Date = "2026-12-16", Cat = "Travel" };
        Check("an employee's claim is always in their own name", Rules.Apply(send).Claims[0].Who == "Ben");
        var demote = Do("Owner", "employee.save", "1");
        demote.Employee = new() { Name = "Mara", Role = "Manager", Dept = "IT" };
        Check("the last owner stays", Throws<NotValid>(() => Rules.Apply(demote)));
        var rise = Do("Administrator", "employee.save", "2");
        rise.Employee = new() { Name = "Ben", Role = "Owner", Dept = "IT" };
        Check("an administrator cannot make an owner", Throws<NotAllowed>(() => Rules.Apply(rise)));
        Check("tax inside a price", Rules.TaxInside(105, 5) == 5m && Rules.TaxInside(113, 13) == 13m);
        var inv = Do("Owner", "invoice.save");
        inv.Invoice = new() { To = "New", Net = 50, Vat = 5, Due = "2027-01-01" };
        Check("invoice numbers count up", Rules.Apply(inv).Inv[0].Id == "INV-1002");
        Check("Manitoba: GST and RST are taken apart", Rules.TaxInside(112, 5, 7) == 5m && Rules.TaxInside(112, 7, 5) == 7m);

        Change Named(string action, string id, string text, decimal amount = 0, decimal other = 0)
        {
            var x = Do("Owner", action, id);
            (x.Text, x.Amount, x.Other) = (text, amount, other);
            return x;
        }
        var renamed = Rules.Apply(Named("department.save", "Sales", "Shop", 300, 20));
        Check("a renamed department keeps its place, people and claims", renamed.Bud.Keys.SequenceEqual(["IT", "Shop"]) && renamed.Bud["Shop"] == 300 && renamed.Other["Shop"] == 20 && renamed.Emp[1].Dept == "Shop" && renamed.Claims[0].Dept == "Shop");
        Check("a department is added", Rules.Apply(Named("department.save", "", "Legal", 50)).Bud["Legal"] == 50);
        Check("two departments cannot share a name", Throws<NotValid>(() => Rules.Apply(Named("department.save", "", "sales", 50))));
        Check("a department with people stays", Throws<NotValid>(() => Rules.Apply(Do("Owner", "department.remove", "Sales"))));
        var empty = Do("Owner", "department.remove", "Sales");
        empty.Company.Emp[1].Dept = "IT";
        Check("an empty department is removed", Rules.Apply(empty).Bud.Keys.SequenceEqual(["IT"]));
        Check("categories are added, renamed and removed", Rules.Apply(Named("category.save", "", "Fuel")).Cats.Count == 3 && Rules.Apply(Named("category.save", "Meals", "Food")).Cats[0] == "Food" && Rules.Apply(Do("Owner", "category.remove", "Meals")).Cats.Count == 1);
        Check("an invoice is deleted and logged", Rules.Apply(Do("Owner", "invoice.remove", "INV-1001")) is { Inv.Count: 0, Log.Count: 1 });
        Check("an employee removes their own waiting claim", Rules.Apply(Do("Employee", "claim.remove", "c")).Claims.Count == 0);
        var done = Do("Employee", "claim.remove", "c");
        done.Company.Claims[0].St = "Approved";
        Check("but not a reviewed one", Throws<NotValid>(() => Rules.Apply(done)));
        Check("an accountant cannot delete claims", Throws<NotAllowed>(() => Rules.Apply(Do("Accountant", "claim.remove", "c"))));
        Check("real records keep their tax rate", Rules.Apply(Named("sample.rates", "", "", 20)).Inv[0].Vat == 5);
        Check("a sound backup is accepted", !Throws<NotValid>(() => Rules.Check(Sample())));
        var broken = Sample();
        broken.Emp[0].Role = "Boss";
        Check("a backup with an unknown role is refused", Throws<NotValid>(() => Rules.Check(broken)));
        var twins = Sample();
        twins.Claims.Add(twins.Claims[0]);
        Check("a backup with a repeated record is refused", Throws<NotValid>(() => Rules.Check(twins)));
        return failed;
    }
}
