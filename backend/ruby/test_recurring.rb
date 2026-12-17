# frozen_string_literal: true

require_relative 'recurring'

$failed = 0
def check(what, got, want)
  ok = got == want
  puts "#{ok ? 'ok  ' : 'FAIL'} #{what}#{ok ? '' : " (got #{got.inspect})"}"
  $failed += 1 unless ok
end

def due(today, **item)
  Recurring.run('today' => today, 'recurring' => [{ 'id' => 'a' }.merge(item.transform_keys(&:to_s))])
end

r = due('2026-12-17', freq: 'Biweekly', next: '2026-12-04', day: 4)
check('pay every two weeks', [r['entries'].map { |x| x['date'] }, r['next']['a']], [['2026-12-04'], '2026-12-18'])
check('a reminder the day before', r['soon'].map { |x| x['days'] }, [1])
check('nothing due yet', due('2026-12-17', freq: 'Monthly', next: '2027-01-01', day: 1)['entries'], [])
r = due('2026-04-01', freq: 'Monthly', next: '2026-01-31', day: 31)
check('the 31st falls on the last day of short months', r['entries'].map { |x| x['date'] }, %w[2026-01-31 2026-02-28 2026-03-31])
check('a leap day bill', due('2025-03-01', freq: 'Yearly', next: '2024-02-29', day: 29)['next']['a'], '2026-02-28')
check('every 10 days', due('2026-12-17', freq: 'Custom', every: 10, next: '2026-12-01')['next']['a'], '2026-12-21')
exit($failed.zero? ? 0 : 1)
