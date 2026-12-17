// The money outlook: what is safe to spend, and what will be left each day.
#pragma once

#ifdef _WIN32
#define DST_API extern "C" __declspec(dllexport)
#else
#define DST_API extern "C" __attribute__((visibility("default")))
#endif

constexpr int DST_HORIZON = 46;  // today and the next 45 days

struct DstEvent {
    int day;        // days from today
    double amount;  // always positive
};

struct DstOutlook {
    double free_money;              // cash less bills, debts and planned saving before payday
    double per_day;                 // free_money / days until payday, never below zero
    int dry_day;                    // first day the balance falls below zero before payday, or -1
    int level;                      // 0 on track, 1 getting tight, 2 runs short
    double balance[DST_HORIZON];    // expected balance at the end of each day
};

// Returns 0, or -1 when an argument is missing or not a usable number.
DST_API int dst_outlook(double cash, double keep, double usual_per_day, int days_to_payday,
                        const DstEvent* bills, int bill_count,
                        const DstEvent* income, int income_count, DstOutlook* out);
