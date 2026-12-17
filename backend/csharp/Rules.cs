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
                c.Claims.Insert(0, new Claim { Id = x.NewId, Who = who.Name, Dept = who.Dept, Name = Text(n.Name), Gross = Money(n.Gross), Vat = Rate(n.Vat), Date = Day(n.Date), Cat = Text(n.Cat), St = "Waiting" });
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
                (old.To, old.Net, old.Vat, old.Due) = (Text(n.To), Money(n.Net), Rate(n.Vat), Day(n.Due));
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
                if (old is null)
                {
                    c.Emp.Add(new Employee { Id = x.NewId, Name = name, Role = n.Role, Dept = n.Dept });
                    Log("Added employee: " + name);
                }
                else
                {
                    if (old.Role != n.Role) Log($"Changed role: {name} to {n.Role}");
                    (old.Name, old.Role, old.Dept) = (name, n.Role, n.Dept);
                }
                break;
            }
            case "employee.remove":
            {
                Need(x.Role, "team");
                var n = Find(c.Emp, p => p.Id == x.Id);
                if (n.Role == "Owner") throw new NotValid("An owner cannot be removed.");
                c.Emp.Remove(n);
                Log("Removed employee: " + n.Name);
                break;
            }
            case "budget.save":
            {
                Need(x.Role, "budgets");
                if (!c.Bud.ContainsKey(x.Id)) throw new NotValid("Unknown department.");
                c.Bud[x.Id] = Math.Max(1, Money(x.Amount));
                Log($"Changed budget: {x.Id} to {c.Bud[x.Id]}");
                break;
            }
            default: throw new NotValid("Unknown action.");
        }
        return c;
    }

    /// <summary>Tax held inside a price that already includes it.</summary>
    public static decimal TaxInside(decimal gross, decimal rate) => decimal.Round(gross - gross / (1 + rate / 100), 2);
    public static decimal TaxOnTop(decimal net, decimal rate) => decimal.Round(net * rate / 100, 2);

    public static object Tax(Company c)
    {
        var ok = c.Claims.Where(p => p.St == "Approved").ToList();
        var sales = c.Inv.Sum(p => TaxOnTop(p.Net, p.Vat));
        var claims = ok.Sum(p => TaxInside(p.Gross, p.Vat));
        return new
        {
            Income = c.Inv.Where(p => p.Paid).Sum(p => p.Net),
            Claims = ok.Sum(p => p.Gross),
            TaxOnSales = sales,
            TaxOnClaims = claims,
            TaxToPay = sales - claims,
            Rates = ok.GroupBy(p => p.Vat).OrderBy(g => g.Key).Select(g => new { Rate = g.Key, Net = g.Sum(p => p.Gross - TaxInside(p.Gross, p.Vat)), Tax = g.Sum(p => TaxInside(p.Gross, p.Vat)), Gross = g.Sum(p => p.Gross) })
        };
    }
}
