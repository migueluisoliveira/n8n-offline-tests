# 4. Rules are taken out one at a time, and the result is a list

Green cases say nothing about a rule no case touches. So after all cases pass, the tool changes the new code in one place, runs the cases of that node again, and names the change if every case still passes.

It reads the code as syntax (with acorn), not as text, so a `<` inside a string is left alone. What it changes: conditions, both sides of and/or, limits, lines that do something, and cleaning steps such as `.filter()` or `.trim()`.

General tools for this exist, such as Stryker for JavaScript. They need the code in files, with a test suite around it. Code nodes live inside a workflow's JSON.

It gives a list, not a score. Some changes make no difference, such as a check that another check already covers. Those are worth a look too, but a score would push towards tests nobody needs.

**The price:** exit code 1 as long as anything is on the list, so `rules` is for reading, not for CI.
