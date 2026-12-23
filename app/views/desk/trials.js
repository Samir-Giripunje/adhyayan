// The programs the desk is tried with (page.js, tests/smoke/desk.test.js): each is hard on it in its own way.
const DAYS = `# The ticket report for the whole week, for the support team
target = 45
days = ["Mon", "Tue", "Wed", "Thu", "Fri"]
minutes = [450, 510, 390, 465, 0]
tickets = [9, 12, 8, 11, 0]


def as_hours(spent):
    hours = spent // 60
    left = spent % 60
    return hours, left


def line_for(day, spent):
    hours, left = as_hours(spent)
    return f"{day} {hours} h {left} min"


def bar_for(count):
    marks = ""
    for i in range(count):
        marks = marks + "#"
    return marks


def busiest(names, counts):
    best = names[0]
    most = counts[0]
    for name, count in zip(names, counts):
        if count > most:
            best = name
            most = count
    return best


def share(part, whole):
    return round(100 * part / whole)


def show_day(day, spent, count):
    print(line_for(day, spent))
    print("  tickets:", count, bar_for(count))
    # minutes for one ticket, compared with the target the team agreed on
    # (a day without tickets has no answer to this question)
    each = round(spent / count)
    print("  each:", each, "min", "- under the target" if each < target else "- over the target, so look at these tickets again")
    return each


def show_week(names, spent, counts):
    total = 0
    for day, minutes_, count in zip(names, spent, counts):
        show_day(day, minutes_, count)
        total = total + minutes_
    return total


print("Ticket time report")
print("Busiest day:", busiest(days, tickets))
print("Total:", show_week(days, minutes, tickets))
`;
// the same week, through a chain of calls, so that Python's message is 30 lines long
const DEEP = DAYS.replace('    each = round(spent / count)', '    each = rounded(spent, count)')
  .replace(/def share\(part, whole\):\n    return round\(100 \* part \/ whole\)\n/, `def rounded(a, b): return step1(a, b)
def step1(a, b): return step2(a, b)
def step2(a, b): return step3(a, b)
def step3(a, b): return round(a / b)
`);

export const TRIALS = {
  right: { file: 'report.py', code: 'print("Ticket time report")\nprint("Total minutes:")\nprint(450 + 510 + 390)' },
  wrong: { file: 'report.py', code: 'print("Ticket time report")\nPrint("Total minutes:")\nprint(450 + 510 + 390)' },
  quote: { file: 'report.py', code: 'print("Ticket time report")\nprint("Total minutes:)\nprint(450 + 510 + 390)' },
  bracket: { file: 'report.py', code: 'print("Ticket time report")\nprint("Total minutes:"\nprint(450 + 510 + 390)' },
  long: { file: 'week.py', code: DAYS },
  deep: { file: 'week.py', code: DEEP },
  loop: { file: 'tick.py', code: 'while True:\n    print("Tick")' },
  silent: { file: 'count.py', code: 'n = 0\nwhile True:\n    n = n + 1' },
  flood: { file: 'numbers.py', code: 'for i in range(4990):\n    print("line", i)\nfor i in range(10):\n    print("last", i)' },
  wrap: { file: 'long.py', code: 'title = "A long line that does not fit beside the lesson words and has to go on below itself, twice if need be, without hiding a single letter"\nprint(title)\nif title:\n    print("indented, and long enough to wrap as well: the rest of it goes on under its own beginning, not at the margin", titel)\nprint("done")' },
  asks: { file: 'hello.py', code: 'name = input("Your name? ")\nprint("Hello", name)' },
};
