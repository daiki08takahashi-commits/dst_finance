// The shape of a company's records, shared with the Python API as JSON.
namespace Dst.Business;

public sealed class Employee { public string Id { get; set; } = ""; public string Name { get; set; } = ""; public string Role { get; set; } = "Employee"; public string Dept { get; set; } = ""; }

public sealed class Claim
{
    public string Id { get; set; } = "";
    public string Who { get; set; } = "";
    public string Dept { get; set; } = "";
    public string Name { get; set; } = "";
    public decimal Gross { get; set; }
    public decimal Vat { get; set; }
    /// <summary>Provincial tax a business cannot claim back: RST in Manitoba, PST in B.C. and Saskatchewan.</summary>
    public decimal Pst { get; set; }
    public string Date { get; set; } = "";
    public string St { get; set; } = "Waiting";
    public string Cat { get; set; } = "Other";
}

public sealed class Invoice
{
    public string Id { get; set; } = "";
    public string To { get; set; } = "";
    public decimal Net { get; set; }
    public decimal Vat { get; set; }
    public decimal Pst { get; set; }
    public string Due { get; set; } = "";
    public bool Paid { get; set; }
}

public sealed class Audit { public string Who { get; set; } = ""; public string What { get; set; } = ""; public string At { get; set; } = ""; }

public sealed class Company
{
    public bool Demo { get; set; }
    public string Name { get; set; } = "";
    public List<Employee> Emp { get; set; } = [];
    public List<Claim> Claims { get; set; } = [];
    public List<Invoice> Inv { get; set; } = [];
    public Dictionary<string, decimal> Bud { get; set; } = [];
    public Dictionary<string, decimal> Other { get; set; } = [];
    /// <summary>What a claim can be for.</summary>
    public List<string> Cats { get; set; } = [];
    public List<Audit> Log { get; set; } = [];
}

/// <summary>One thing a person asked for. Only the fields an action needs are filled in.</summary>
public sealed class Change
{
    public string Role { get; set; } = "Employee";
    public string Action { get; set; } = "";
    public string Id { get; set; } = "";
    public string Now { get; set; } = "";
    public string NewId { get; set; } = "";
    public string Text { get; set; } = "";
    public decimal Amount { get; set; }
    public decimal Other { get; set; }
    public Employee? Employee { get; set; }
    public Claim? Claim { get; set; }
    public Invoice? Invoice { get; set; }
    public Company Company { get; set; } = new();
}
