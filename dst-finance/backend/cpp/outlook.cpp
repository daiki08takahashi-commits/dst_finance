#include "outlook.hpp"

#include <algorithm>
#include <array>
#include <cmath>

namespace {
double cents(double v) { return std::round(v * 100.0) / 100.0; }

// Adds up events per day, so each later step is a single pass over the days.
bool per_day(const DstEvent* e, int n, std::array<double, DST_HORIZON>& sums) {
    sums.fill(0.0);
    if (n < 0 || (n > 0 && e == nullptr)) return false;
    for (int i = 0; i < n; ++i) {
        if (!std::isfinite(e[i].amount) || e[i].amount < 0) return false;
        const int day = std::max(0, e[i].day);  // anything overdue counts today
        if (day < DST_HORIZON) sums[day] += e[i].amount;
    }
    return true;
}
}  // namespace

DST_API int dst_outlook(double cash, double keep, double usual_per_day, int days_to_payday,
                        const DstEvent* bills, int bill_count,
                        const DstEvent* income, int income_count, DstOutlook* out) {
    std::array<double, DST_HORIZON> due{}, pay{};
    if (out == nullptr || !std::isfinite(cash) || !std::isfinite(keep) || !std::isfinite(usual_per_day)) return -1;
    if (!per_day(bills, bill_count, due) || !per_day(income, income_count, pay)) return -1;

    const int days = std::clamp(days_to_payday, 1, DST_HORIZON);
    double before_payday = 0;
    for (int d = 0; d < days; ++d) before_payday += due[d];
    out->free_money = cents(cash - before_payday - std::max(0.0, keep));
    out->per_day = std::max(0.0, out->free_money / days);

    out->dry_day = -1;
    double left = cash;
    for (int d = 0; d < DST_HORIZON; ++d) {
        left -= due[d];
        if (d > 0) left += pay[d] - usual_per_day;
        out->balance[d] = cents(left);
        if (d > 0 && d < days && out->dry_day < 0 && out->balance[d] < 0) out->dry_day = d;
    }

    const double last = out->balance[days - 1];
    out->level = out->dry_day >= 0 || out->free_money < 0 ? 2 : last < usual_per_day * 4 ? 1 : 0;
    return 0;
}
