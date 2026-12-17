using System.Security.Cryptography;
using System.Text;
using Dst.Business;

if (args.Contains("test")) return Tests.Run();

var token = Environment.GetEnvironmentVariable("DST_INTERNAL_TOKEN");
if (string.IsNullOrWhiteSpace(token)) { Console.Error.WriteLine("DST_INTERNAL_TOKEN is not set"); return 1; }

var builder = WebApplication.CreateBuilder(args);
builder.Logging.SetMinimumLevel(LogLevel.Warning);
var host = Environment.GetEnvironmentVariable("DST_HOST") ?? "127.0.0.1";
builder.WebHost.UseUrls($"http://{host}:8083");
var app = builder.Build();

app.MapGet("/health", () => "ok");

// Only the Python API knows the token, so a browser can never call this service directly.
app.Use(async (http, next) =>
{
    var given = Encoding.UTF8.GetBytes(http.Request.Headers["X-Internal-Token"].ToString());
    if (http.Request.Path != "/health" && !CryptographicOperations.FixedTimeEquals(given, Encoding.UTF8.GetBytes(token)))
    {
        http.Response.StatusCode = 403;
        return;
    }
    await next();
});

app.MapPost("/apply", (Change change) =>
{
    try
    {
        var company = Rules.Apply(change);
        return Results.Ok(new { company, tax = Rules.Tax(company) });
    }
    catch (NotAllowed e) { return Results.Json(new { error = e.Message }, statusCode: 403); }
    catch (NotValid e) { return Results.Json(new { error = e.Message }, statusCode: 422); }
});
app.MapPost("/check", (Company company) =>
{
    try { return Results.Ok(Rules.Check(company)); }
    catch (NotValid e) { return Results.Json(new { error = e.Message }, statusCode: 422); }
});
app.MapPost("/tax", (Company company) => Rules.Tax(company));

Console.WriteLine($"business (C#) on {host}:8083");
app.Run();
return 0;
