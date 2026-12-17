// Who may do what, what each action changes, and the tax sums.
namespace Dst.Business;

public sealed class NotAllowed(string message) : Exception(message);
public sealed class NotValid(string message) : Exception(message);

public static class Rules
{
    public static readonly IReadOnlyDictionary<string, string[]> Allowed = new Dictionary<string, string[]>
    {
        ["Owner"] = ["approve", "invoices", "team", "budgets", "reports", "log"],
        ["Administrator"] = ["approve", "invoices", "team", "budgets", "reports", "log"],
        ["Accountant"] = ["invoices", "budgets", "reports", "log"],
        ["Manager"] = ["approve"],
        ["Employee"] = []
    };

    static void Need(string role, string right)
    {
        if (!Allowed.TryGetValue(role, out var rights) || !rights.Contains(right))
            throw new NotAllowed("Your role does not allow this.");
    }

    static T Find<T>(IEnumerable<T> list, Func<T, bool> match) where T : class =>
        list.FirstOrDefault(match) ?? throw new NotValid("That record was not found.");

    static string Text(string? v, int max = 120)
    {
        v = (v ?? "").Trim();
        return v.Length is > 0 and var n && n <= max ? v : throw new NotValid("A name is missing or too long.");
    }

    static decimal Money(decimal v) => v is >= 0 and <= 100_000_000 ? decimal.Round(v, 2) : throw new NotValid("The amount is not valid.");
    static decimal Rate(decimal v) => v is >= 0 and <= 100 ? v : throw new NotValid("The tax rate is not valid.");
    static void NotTaken(IEnumerable<string> names, string name, string old)
    {
        if (names.Any(n => n != old && string.Equals(n, name, StringComparison.OrdinalIgnoreCase))) throw new NotValid("That name is already used.");
    }
    static string Day(string v) => DateOnly.TryParseExact(v, "yyyy-MM-dd", out _) ? v : throw new NotValid("The date is not valid.");

    public static Company Apply(Change x)
    {
        var c = x.Company;
        if (!Allowed.ContainsKey(x.Role)) throw new NotAllowed("Unknown role.");
        var actor = c.Emp.FirstOrDefault(p => p.Role == x.Role) ?? c.Emp.FirstOrDefault() ?? new Employee { Name = "Owner" };
        void Log(string what) => c.Log.Insert(0, new Audit { Who = actor.Name, What = what, At = x.Now });

        switch (x.Action)
        {
            case "claim.send":
            {
                var n = x.Claim ?? throw new NotValid("The claim is missing.");
                // an employee can only send a claim in their own name
                var who = x.Role == "Employee" ? actor : Find(c.Emp, p => p.Name == n.Who);
                c.Claims.Insert(0, new Claim { Id = x.NewId, Who = who.Name, Dept = who.Dept, Name = Text(n.Name), Gross = Money(n.Gross), Vat = Rate(n.Vat), Pst = Rate(n.Pst), Date = Day(n.Date), Cat = Text(n.Cat), St = "Waiting" });
                Log("Sent claim: " + n.Name.Trim());
                break;
            }
            case "claim.approve" or "claim.reject":
            {
                Need(x.Role, "approve");
                var n = Find(c.Claims, p => p.Id == x.Id);
                if (n.St != "Waiting") throw new NotValid("This claim has already been reviewed.");
                n.St = x.Action == "claim.approve" ? "Approved" : "Rejected";
                Log($"{n.St} claim: {n.Name}");
                break;
            }
            case "claim.reopen":
            {
                Need(x.Role, "approve");
                var n = Find(c.Claims, p => p.Id == x.Id);
                n.St = "Waiting";
                Log("Reopened claim: " + n.Name);
                break;
            }
            case "claim.save" or "claim.remove":
            {
                var old = Find(c.Claims, p => p.Id == x.Id);
                // people may correct their own claim until it is reviewed; after that it is for an approver
                if (x.Role == "Employee" && old.Who != actor.Name) throw new NotAllowed("Your role does not allow this.");
                if (x.Role == "Employee" ? old.St != "Waiting" : x.Action == "claim.save" && old.St != "Waiting") throw new NotValid("This claim has already been reviewed.");
                if (x.Role != "Employee") Need(x.Role, "approve");
                if (x.Action == "claim.remove")
                {
                    c.Claims.Remove(old);
                    Log($"Deleted claim: {old.Name}, {old.Gross}");
                    break;
                }
                var n = x.Claim ?? throw new NotValid("The claim is missing.");
                if (x.Role != "Employee" && n.Who != old.Who)
                {
                    var who = Find(c.Emp, p => p.Name == n.Who);
                    (old.Who, old.Dept) = (who.Name, who.Dept);
                }
                (old.Name, old.Gross, old.Vat, old.Pst, old.Date, old.Cat) = (Text(n.Name), Money(n.Gross), Rate(n.Vat), Rate(n.Pst), Day(n.Date), Text(n.Cat));
                Log("Changed claim: " + old.Name);
                break;
            }
            case "invoice.remove":
            {
                Need(x.Role, "invoices");
                var n = Find(c.Inv, p => p.Id == x.Id);
                c.Inv.Remove(n);
                Log($"Deleted invoice: {n.Id}, {n.To}, {n.Net}");
                break;
            }
            case "invoice.save":
            {
                Need(x.Role, "invoices");
                var n = x.Invoice ?? throw new NotValid("The invoice is missing.");
                var old = c.Inv.FirstOrDefault(p => p.Id == x.Id);
                if (old is { Paid: true }) throw new NotValid("A paid invoice cannot be changed.");
                if (old is null)
                {
                    var last = c.Inv.Select(p => int.TryParse(p.Id.Replace("INV-", ""), out var k) ? k : 0).Append(1000).Max();
                    old = new Invoice { Id = $"INV-{last + 1}" };
                    c.Inv.Insert(0, old);
                    Log("Created invoice: " + old.Id);
                }
                else Log("Changed invoice: " + old.Id);
                (old.To, old.Net, old.Vat, old.Pst, old.Due) = (Text(n.To), Money(n.Net), Rate(n.Vat), Rate(n.Pst), Day(n.Due));
                break;
            }
            case "invoice.paid" or "invoice.unpaid":
            {
                Need(x.Role, "invoices");
                var n = Find(c.Inv, p => p.Id == x.Id);
                n.Paid = x.Action == "invoice.paid";
                Log((n.Paid ? "Recorded payment: " : "Undid payment: ") + n.Id);
                break;
            }
            case "employee.save":
            {
                Need(x.Role, "team");
                var n = x.Employee ?? throw new NotValid("The employee is missing.");
                if (!Allowed.ContainsKey(n.Role)) throw new NotValid("Unknown role.");
                if (!c.Bud.ContainsKey(n.Dept)) throw new NotValid("Unknown department.");
                var old = c.Emp.FirstOrDefault(p => p.Id == x.Id);
                if ((n.Role == "Owner" || old?.Role == "Owner") && x.Role != "Owner") throw new NotAllowed("Only an owner can change owners.");
                if (old is { Role: "Owner" } && n.Role != "Owner" && c.Emp.Count(p => p.Role == "Owner") < 2) throw new NotValid("A business needs at least one owner.");
                var name = Text(n.Name, 80);
                NotTaken(c.Emp.Select(p => p.Name), name, old?.Name ?? "");
                if (old is null)
                {
                    c.Emp.Add(new Employee { Id = x.NewId, Name = name, Role = n.Role, Dept = n.Dept });
                    Log("Added employee: " + name);
                }
                else
                {
                    if (old.Role != n.Role) Log($"Changed role: {name} to {n.Role}");
                    if (old.Name != name)
                    {
                        foreach (var p in c.Claims.Where(p => p.Who == old.Name)) p.Who = name;
                        Log($"Renamed employee: {old.Name} to {name}");
                    }
                    (old.Name, old.Role, old.Dept) = (name, n.Role, n.Dept);
                }
                break;
            }
            case "employee.remove":
            {
                Need(x.Role, "team");
                var n = Find(c.Emp, p => p.Id == x.Id);
                if (n.Role == "Owner" && x.Role != "Owner") throw new NotAllowed("Only an owner can change owners.");
                if (n.Role == "Owner" && c.Emp.Count(p => p.Role == "Owner") < 2) throw new NotValid("A business needs at least one owner.");
                c.Emp.Remove(n);
                Log("Removed employee: " + n.Name);
                break;
            }
            case "department.save":
            {
                Need(x.Role, "budgets");
                var name = Text(x.Text, 60);
                NotTaken(c.Bud.Keys, name, x.Id);
                var limit = Math.Max(1, Money(x.Amount));
                var other = Money(x.Other);
                if (x.Id == "")
                {
                    c.Bud[name] = limit;
                    c.Other[name] = other;
                    Log($"Added department: {name}");
                    break;
                }
                if (!c.Bud.ContainsKey(x.Id)) throw new NotValid("Unknown department.");
                // rebuilt, so that a renamed department keeps its place in the list
                c.Other = c.Bud.Keys.ToDictionary(k => k == x.Id ? name : k, k => k == x.Id ? other : c.Other.GetValueOrDefault(k));
                c.Bud = c.Bud.ToDictionary(p => p.Key == x.Id ? name : p.Key, p => p.Key == x.Id ? limit : p.Value);
                foreach (var p in c.Emp.Where(p => p.Dept == x.Id)) p.Dept = name;
                foreach (var p in c.Claims.Where(p => p.Dept == x.Id)) p.Dept = name;
                Log(x.Id == name ? $"Changed budget: {name} to {limit}" : $"Renamed department: {x.Id} to {name}");
                break;
            }
            case "department.remove":
            {
                Need(x.Role, "budgets");
                if (!c.Bud.ContainsKey(x.Id)) throw new NotValid("Unknown department.");
                if (c.Emp.Any(p => p.Dept == x.Id)) throw new NotValid("Move its employees to another department first.");
                c.Bud = c.Bud.Where(p => p.Key != x.Id).ToDictionary(p => p.Key, p => p.Value);
                c.Other = c.Other.Where(p => p.Key != x.Id).ToDictionary(p => p.Key, p => p.Value);
                Log("Removed department: " + x.Id);
                break;
            }
            case "category.save":
            {
                Need(x.Role, "budgets");
                var name = Text(x.Text, 60);
                NotTaken(c.Cats, name, x.Id);
                if (x.Id == "") c.Cats.Add(name);
                else
                {
                    c.Cats[c.Cats.IndexOf(Find(c.Cats, k => k == x.Id))] = name;
                    foreach (var p in c.Claims.Where(p => p.Cat == x.Id)) p.Cat = name;
                }
                Log(x.Id == "" ? "Added category: " + name : $"Renamed category: {x.Id} to {name}");
                break;
            }
            case "category.remove":
            {
                Need(x.Role, "budgets");
                if (c.Cats.Count < 2) throw new NotValid("Keep at least one category.");
                if (!c.Cats.Remove(x.Id)) throw new NotValid("That record was not found.");
                Log("Removed category: " + x.Id);
                break;
            }
            case "company.save":
            {
                Need(x.Role, "team");
                c.Name = Text(x.Text, 100);
                Log("Changed business name: " + c.Name);
                break;
            }
            case "sample.rates":
            {
                // the made-up company follows the country that is chosen; real records are never changed
                if (!c.Demo) break;
                foreach (var p in c.Claims) (p.Vat, p.Pst) = (Rate(x.Amount), Rate(x.Other));
                foreach (var p in c.Inv) (p.Vat, p.Pst) = (Rate(x.Amount), Rate(x.Other));
                break;
            }
            default: throw new NotValid("Unknown action.");
        }
        return c;
    }

    /// <summary>Checks a whole company that comes from a backup file, by the same rules as single changes.</summary>
    public static Company Check(Company c)
    {
        Text(c.Name, 100);
        if (!c.Emp.Any(p => p.Role == "Owner")) throw new NotValid("A business needs at least one owner.");
        if (c.Cats.Count == 0) throw new NotValid("Keep at least one category.");
        void Unique(IEnumerable<string> names)
        {
            if (names.GroupBy(n => n.ToLowerInvariant()).Any(g => g.Count() > 1)) throw new NotValid("That name is already used.");
        }
        Unique(c.Emp.Select(p => p.Name)); Unique(c.Emp.Select(p => p.Id)); Unique(c.Claims.Select(p => p.Id)); Unique(c.Inv.Select(p => p.Id)); Unique(c.Cats); Unique(c.Bud.Keys);
        foreach (var p in c.Emp)
        {
            Text(p.Name, 80);
            if (!Allowed.ContainsKey(p.Role)) throw new NotValid("Unknown role.");
            if (!c.Bud.ContainsKey(p.Dept)) throw new NotValid("Unknown department.");
        }
        foreach (var p in c.Claims)
        {
            Text(p.Name); Money(p.Gross); Rate(p.Vat); Rate(p.Pst); Day(p.Date);
            if (p.St is not ("Waiting" or "Approved" or "Rejected")) throw new NotValid("That record was not found.");
        }
        foreach (var p in c.Inv) { Text(p.To); Money(p.Net); Rate(p.Vat); Rate(p.Pst); Day(p.Due); }
        foreach (var p in c.Bud) { Text(p.Key, 60); Money(p.Value); }
        foreach (var p in c.Other) Money(p.Value);
        foreach (var p in c.Cats) Text(p, 60);
        return c;
    }

    /// <summary>One tax held inside a price that includes it, and perhaps a second tax beside it.</summary>
    public static decimal TaxInside(decimal gross, decimal rate, decimal beside = 0) => decimal.Round(gross * rate / (100 + rate + beside), 2);
    public static decimal TaxOnTop(decimal net, decimal rate) => decimal.Round(net * rate / 100, 2);

    /// <summary>GST, HST, QST or VAT is claimed back on costs. Provincial sales tax (PST, RST) is not: what was charged is owed in full.</summary>
    public static object Tax(Company c)
    {
        var ok = c.Claims.Where(p => p.St == "Approved").ToList();
        decimal Vat(Claim p) => TaxInside(p.Gross, p.Vat, p.Pst);
        decimal Pst(Claim p) => TaxInside(p.Gross, p.Pst, p.Vat);
        var sales = c.Inv.Sum(p => TaxOnTop(p.Net, p.Vat));
        var claims = ok.Sum(Vat);
        return new
        {
            Income = c.Inv.Where(p => p.Paid).Sum(p => p.Net),
            Claims = ok.Sum(p => p.Gross),
            TaxOnSales = sales,
            TaxOnClaims = claims,
            TaxToPay = sales - claims,
            PstToPay = c.Inv.Sum(p => TaxOnTop(p.Net, p.Pst)),
            Rates = ok.GroupBy(p => (p.Vat, p.Pst)).OrderBy(g => g.Key).Select(g => new { Rate = g.Key.Vat, Pst = g.Key.Pst, Net = g.Sum(p => p.Gross - Vat(p) - Pst(p)), Tax = g.Sum(Vat), PstTax = g.Sum(Pst), Gross = g.Sum(p => p.Gross) })
        };
    }
}
