#include <cmath>
#include <cstdio>

#include "outlook.hpp"

static int failed = 0;
static void check(const char* what, bool ok) {
    std::printf("%s %s\n", ok ? "ok  " : "FAIL", what);
    failed += !ok;
}
static bool near(double a, double b) { return std::fabs(a - b) < 0.005; }

int main() {
    DstOutlook o{};
    check("$500 over 20 days is $25 a day", dst_outlook(500, 0, 0, 20, nullptr, 0, nullptr, 0, &o) == 0 && near(o.per_day, 25));

    const DstEvent bills[] = {{5, 100}, {30, 900}};
    dst_outlook(500, 0, 0, 20, bills, 2, nullptr, 0, &o);
    check("only bills before payday are taken off", near(o.per_day, 20));
    check("the later bill still shows in the forecast", near(o.balance[29], 400) && near(o.balance[30], -500));

    dst_outlook(100, 0, 30, 10, nullptr, 0, nullptr, 0, &o);
    check("spending $30 a day from $100 runs out on day 4", o.dry_day == 4 && o.level == 2);

    const DstEvent pay[] = {{10, 1000}};
    dst_outlook(400, 0, 10, 10, nullptr, 0, pay, 1, &o);
    check("payday is added on its day", near(o.balance[10], 1300) && o.level == 0);

    dst_outlook(50, 80, 0, 5, nullptr, 0, nullptr, 0, &o);
    check("the daily amount never goes below zero", near(o.per_day, 0) && near(o.free_money, -30));
    check("bad numbers are refused", dst_outlook(NAN, 0, 0, 5, nullptr, 0, nullptr, 0, &o) == -1);
    return failed != 0;
}
