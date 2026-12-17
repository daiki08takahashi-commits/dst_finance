#!/usr/bin/env ruby
# frozen_string_literal: true

# Repeating bills and pay.
# Reads JSON on standard input and writes JSON on standard output:
#   in:  { "today": "2026-12-17", "recurring": [{ "id", "freq", "next", "day", "every" }] }
#   out: { "entries": [{ "id", "date" }], "next": { id: date }, "soon": [{ "id", "date", "days" }] }
# "entries" are the dates that have arrived and must be written into the book.

require 'date'
require 'json'

module Recurring
  MAX_STEPS = 400 # a daily bill left alone for a year, and a little more
  SOON_DAYS = 2

  module_function

  # The same day next month, or the last day when the month is too short.
  def months_on(date, count, day)
    first = Date.new(date.year, date.month, 1) >> count
    Date.new(first.year, first.month, [day, Date.new(first.year, first.month, -1).day].min)
  end

  def step(item, date)
    day = (item['day'] || date.day).to_i.clamp(1, 31)
    case item['freq']
    when 'Daily' then date + 1
    when 'Weekly' then date + 7
    when 'Biweekly' then date + 14
    when 'Monthly' then months_on(date, 1, day)
    when 'Yearly' then months_on(date, 12, day)
    when 'Custom' then date + [(item['every'] || 14).to_i, 1].max
    else raise ArgumentError, "unknown frequency: #{item['freq'].inspect}"
    end
  end

  def run(input)
    today = Date.iso8601(input.fetch('today'))
    result = { 'entries' => [], 'next' => {}, 'soon' => [] }
    input.fetch('recurring').each do |item|
      date = Date.iso8601(item.fetch('next'))
      steps = 0
      while date <= today && steps < MAX_STEPS
        result['entries'] << { 'id' => item['id'], 'date' => date.iso8601 }
        date = step(item, date)
        steps += 1
      end
      result['next'][item['id']] = date.iso8601
      days = (date - today).to_i
      result['soon'] << { 'id' => item['id'], 'date' => date.iso8601, 'days' => days } if days.between?(1, SOON_DAYS)
    end
    result
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    puts JSON.generate(Recurring.run(JSON.parse($stdin.read)))
  rescue JSON::ParserError, KeyError, ArgumentError => e
    warn e.message
    exit 1
  end
end
