# run_script
run_script(str, map | null=, map | null=) -> any
group: Files and processes

### What it does

Runs Quillo code written by the program's users (a rule on a form's field, who may see a
record) on the server, in a sandbox, and gives its last expression's value, or an error
value saying what went wrong. The script sees the values in the map and Quillo's own
builtins that only compute (`len`, `upper`, `map`, `filter`, `date.parse`, ...), with the
modules `math`, `stats`, `re`, `bit` and `date` (without its clock), `dec` and
`format_number`, and spreads (`[...xs, 4]`, `{ ...m }`) *(since 0.8.10)*, never the
program's functions of those names *(since 0.7: a program's `fn upper` was the
script's `upper`, run with the program's effects)*. It cannot read files, the
environment or the database, define functions, routes or state, `use` files, or reply,
and it gives back no function it made *(since 0.7)*. It stops after 20,000 steps, or
after 100 ms unless a third argument, `run_script(source, vars, { timeout })`, gives
another time *(since 0.8.9: it had no time limit)*, and a value it makes may be up to 1 MB.

### Examples

```quillo
print(run_script("value > 3 ? null : `at least 4, got ${value}`", { value: 5 }))
print(run_script("value > 3 ? null : `at least 4, got ${value}`", { value: 1 }))
print(run_script("let total = items | map((i) => i.qty * i.price) | sum\ntotal > 100", { items: [{ qty: 2, price: 60 }] }))
print(run_script("name.upper", { name: "ann" }))
```

```output
null
at least 4, got 1
true
ANN
```

### Edge cases

- The map is optional; `null` means no values. An empty script gives `null`.
- Effects are out of reach: `env`, `read_file`, `db`, `now` and `random` are not there,
  nor `range` and `vec`, which can make a huge value from a small one, and the error says
  so *(since 0.8.10: it was an `unknown name`)*. `date` has no clock (`date.parse` works,
  `date.today` does not). A builtin passed in the map still cannot run (`env` needs the
  env effect).
- A function of the program passed in the map runs as the program's, with what the
  program may do: that is how a script asks for more.
- A function the script makes may be given to one of the program's and called back while
  the script runs: it runs as the script's, with no effects, its steps and time counted
  against the script's. Once the script has ended, calling it anywhere (kept in a
  variable, called from a tick) gives the error value `a script's function runs only while
  its script does` *(since 0.8.10: it ran past the script's limits)*. Test what it gives
  with `is_err`, as `if !deny(x)` reads that error as false.
- Trusted CSS (`` css`...` ``) does not pass through a script: in the map, from a helper,
  and in what the script gives back, it is plain text.
- A runaway script is an error value, not a hang: too many steps, a value over 1 MB, or
  past its time.
- Each KB a builtin or a comparison reads costs a step, as each KB the script makes does,
  so `unique`, `min` or `==` on a list near 1 MB is many steps, not one; what a builtin
  only looks into (`len` of a list, `get`, `has`, `first`, `last`) or copies into what it
  gives back (`push`, `set`, `merge`, `sort`) is paid for as made, so `out = push(out, x)`
  pays for `out` once *(since 0.8.9: a step was one call however much it read, and a
  143-byte script held its instance for 13 s)*.
- `timeout` is milliseconds (`250`) or text (`"250ms"`, `"2s"`), from 1 ms to 60 s; past
  it the script is the error value `the script took longer than its 100 ms` (or the time
  given). The time starts once the script's builtins are ready, so reading its source
  counts. A helper of the program's that waits (a query) counts in that time, and a script
  run inside another ends by the outer one's time. `--max-compute` still ends the whole
  request, script and all.
- A name in its error is cut at 100 characters (``int has no method `aaaa…` ``), and the
  method names it calls are not kept by the server after it ends *(since 0.8.9: each was
  kept for good)*.
- `return` ends the script with that value. A lambda `(x) => ...` is allowed; `fn` is not.
- A lambda the script gives back, alone or in a list or map, is an error value: it would
  run after the script, without its limits on steps. Builtins and error values in what
  it gives are given back as they are.
- A top-level value made from it is kept out of the browser's bundle, as one made from
  [env](/docs/reference/env/) is: a component that reads it is refused when the program
  loads *(since 0.8.9: it went into the public JavaScript)*.

```quillo
print(run_script("1 + 2"), run_script("1 + 2", null), run_script(""))
print(run_script("env(\"HOME\")"), run_script("db.one(\"select 1\")"))
print(run_script("date.parse(d)", { d: "2026-10-29" }), run_script("now()"))
print(run_script("e(\"HOME\")", { e: env }))
print(run_script("taken(\"a.txt\")", { taken: (p) => !is_err(read_file(p)) }))
print(run_script("let i = 0\nwhile true { i = i + 1 }"))
print(run_script("let s = \"x\"\nwhile true { s = s + s }"))
print(run_script("return 5\n6"), run_script("f(2)", { f: (x) => x * 10 }))
print(run_script("fn f() = 1\nf()"))
print(run_script("route GET / = 1"), run_script("reply 400 \"no\""), run_script("<b>x</b>"))
```

```output
3 3 null
err("line 1: `env` is not available in a script: a script has only the builtins the guide lists for `run_script`, which reach nothing outside it: no database, files, network, clock, randomness, sessions or replies") err("line 1: `db` is not available in a script: a script has only the builtins the guide lists for `run_script`, which reach nothing outside it: no database, files, network, clock, randomness, sessions or replies")
2026-10-29 err("line 1: `now` is not available in a script: a script has only the builtins the guide lists for `run_script`, which reach nothing outside it: no database, files, network, clock, randomness, sessions or replies")
err("line 1: `env` needs the env effect, which is not allowed here")
false
err("line 2: the script took too many steps")
err("line 2: the script made a value larger than 1 MB")
5 20
err("a script cannot define functions (use `(x) => ...`)")
err("a script cannot define routes") err("a script cannot reply") err("a script gives values, not markup")
```

A wait counts in the script's time, and reading a large list costs a step for each KB:

```quillo
let big = range(50000)
print(run_script("wait()", { wait: () => sleep(300) }))
print(run_script("wait()", { wait: () => sleep(300) }, { timeout: "1s" }))
print(run_script("let i = 0\nwhile i < 1000 { let u = unique(big)\ni = i + 1 }\n\"done\"", { big: big }))
print(run_script("let i = 0\nwhile i < 1000 { let u = len(big)\ni = i + 1 }\n\"done\"", { big: big }))
```

```output
err("line 1: the script took longer than its 100 ms")
null
err("line 2: the script took too many steps")
done
```

A program's function of a builtin's name is not the script's, and what a script gives
back is a value, not a function:

```quillo
fn upper(s) = "the program's"
print(run_script("upper(s)", { s: "ann" }), upper("ann"))
print(run_script("(n) => n + 1"))
```

```output
ANN the program's
err("a script gives back no function (it would run without the script's limits): give back what it computes")
```

The modules that only compute are there, and a function the script made works only while
its script runs:

```quillo
print(run_script("format_number(stats.mean(xs), \"de-DE\", 2)", { xs: [1, 2, 4] }))
print(run_script("[...xs, 4]", { xs: [1, 2, 3] }), run_script("range(3)"))
let kept = []
print(run_script("keep((x) => x * 2)", { keep: (f) => { kept = push(kept, f); f(21) } }))
print(kept[0](5), is_err(kept[0](5)))
```

```output
2,33
[1, 2, 3, 4] err("line 1: `range` is not available in a script: it can make a huge value from a small one")
42
err("a script's function runs only while its script does") true
```

### Errors

Whatever goes wrong in the script, a parse error, an unknown name, a bad argument,
division by zero, is an error value with the script's line, so the program can show
it to the user; `?? default` gives a value instead. The program's own mistakes are
runtime errors: a source that is not a string, values that are not a map, and an option
other than `timeout` or a time out of range *(since 0.8.9)*.

```quillo
let r = run_script("1 +")
print(is_err(r), r.error)
print(run_script("nope"), run_script("len(3)"), run_script("1 / 0"))
print(run_script("err(\"bad\")") | is_err)
print(run_script("nope") ?? false)
```

```output
true line 1: line 1 ends with `+`, and nothing follows it
err("line 1: unknown name `nope`") err("line 1: `len` expects a str, list or map, got int") err("line 1: division by zero: `1 / 0`: an int `/` by 0 is an error, so test `d != 0` first")
true
false
```

```quillo error
print(run_script("1", 2))
```

```output
line 1: `run_script`'s `vars` must be map, got int 2
```

```quillo error
print(run_script("1", null, { timeout: 0 }))
```

```output
line 1: `run_script`: `timeout` is milliseconds from 1 to 60000, as 250, "250ms" or "2s", got 0
```

### Chaining

The source comes first in a pipeline, the values in the call:

```quillo
let rule = "age >= 18"
print(rule | run_script({ age: 20 }), rule | run_script({ age: 12 }))
print([{ age: 20 }, { age: 12 }] | filter((p) => run_script(rule, p)))
```

```output
true false
[{ age: 20 }]
```

### See also

[check_program](/docs/reference/check_program/), [is_err](/docs/reference/is_err/), [err](/docs/reference/err/), [read_upload](/docs/reference/read_upload/)
