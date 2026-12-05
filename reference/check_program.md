# check_program
check_program(str, map | null=) -> list | error(str)
group: Files and processes

### What it does

What `quillo check` says of a program, as a list of `{ file, line, severity, message }`
maps, `severity` being `"error"` or `"warning"`; an empty list means the program is
fine. The path is from the program's folder. The map gives some files' text in place of
what is on disk, keyed by path, so a tool that writes Quillo code (a plugin editor, a
form's rule) can check it before saving it. The code checked may come from users, so it
reads nothing outside the program's folder, and inside it only Quillo's files.

### Examples

```quillo
write_file("plugins/greet.qwe", "fn greet(n: str) = upper(n)\nprint(greet(1))\n")
print(check_program("plugins/greet.qwe"))
print(check_program("plugins/greet.qwe", { "plugins/greet.qwe": "fn greet(n: str) = upper(n)\nprint(greet(\"ann\"))\n" }))
```

```output
[{ file: "plugins/greet.qwe", line: 2, severity: "error", message: "argument `n` of `greet` must be str, got int" }]
[]
```

### Edge cases

- Several problems come as several maps, each with its line; `filter` on `severity`
  keeps the errors.
- A file that does not exist is not an error value: it is a list with one error at
  line 0 saying the file cannot be read.
- A `use` in the checked code with `..` or starting at `/` is reported as an error on
  that line, not followed. So is a `use` of a plain path that leads out of the folder
  through a link: nothing is read there.
- It reads only `.qwe` files (and the signatures of `.qwer` and `.rs` files for a
  `use`), none with a dot folder or file in its path, and a link is judged by where it
  leads: `use ".env"` or `use ".git/config"` is an error on that line, and reads
  nothing. Its messages never show a file's text, a `.rs` file's line included *(since
  0.8.9: one was quoted)*.
- Code may be written to be slow to check, so the check has a budget: a type is kept to
  10,000 parts and 16 levels, what grows past them taken as unknown (which says less,
  never wrongly), and past 2 s, or about a million parts kept in all, the check gives one
  error in place of all else, `the code is too complex to check: its types grew past what
  a check keeps, or the check took too long` *(since 0.8.9: a 699-byte program whose
  types doubled on each line took the server's memory)*. `quillo check` itself keeps a
  type to 1,000,000 parts and 64 levels, and never gives that error.
- The path itself, or a key of the map, that leaves the folder, or is not a Quillo
  file, is an error value.
- `null` as the map checks what is on disk; an empty override checks an empty program,
  which is fine.

```quillo
write_file("plugins/p.qwe", "print(len(3))\nprint(nope)\nfn upper(s: str) = s\n")
print(check_program("plugins/p.qwe") | map((d) => `${d.severity} ${d.line}: ${d.message}`))
print(check_program("plugins/p.qwe") | filter((d) => d.severity == "error") | len)
print(check_program("nope.qwe"))
print(check_program("plugins/p.qwe", { "plugins/p.qwe": "use \"../secret.qwe\"\n" }))
print(check_program("../main.qwe"))
print(check_program("plugins/p.qwe", { "../y.qwe": "" }))
print(check_program("plugins/p.qwe", null) | len, check_program("plugins/p.qwe", { "plugins/p.qwe": "" }))
print(check_program("p.qwe", { "p.qwe": "use \".env\"\n" }) | map((d) => d.message))
```

```output
["error 1: `len`'s `x` must be str | list | map | html | null, got int", "error 2: unknown name `nope` (did you mean `now`?)", "warning 3: `upper` hides the builtin `upper`: the program's own is used everywhere, so pick another name"]
2
[{ file: "nope.qwe", line: 0, severity: "error", message: "cannot read file: No such file or directory (os error 2)" }]
[{ file: "plugins/p.qwe", line: 1, severity: "error", message: "path must stay inside the program's folder: ../secret.qwe" }]
err("check_program: path must stay inside the program's folder: ../main.qwe")
err("check_program: path must stay inside the program's folder: ../y.qwe")
3 []
["only Quillo files are read (.qwe, and a plugin's .qwer or .rs for `use`), none whose name or folder starts with a dot: .env"]
```

A function whose result grows by a map on each of 1,600 lines goes past the budget:

```quillo
let lines = ["fn grow(c: bool) {", "    let x0 = { a0: 1 }"]
for i in range(1, 1601) { lines = push(lines, `    let x${i} = c ? x${i - 1} : { a${i}: 1 }`) }
let src = join(push(push(lines, "    return x1600.a0 + \"\""), "}"), "\n") + "\n"
print(check_program("grow.qwe", { "grow.qwe": src }))
```

```output
[{ file: "grow.qwe", line: 0, severity: "error", message: "the code is too complex to check: its types grew past what a check keeps, or the check took too long" }]
```

### Errors

A path outside the folder, or of a file that is not Quillo's, is an error value; what
the checker finds is never one, it is the list. A path that is not a string is a runtime error.

```quillo error
print(check_program(1))
```

```output
line 1: `check_program`'s `path` must be str, got int 1
```

### Chaining

The path comes first in a pipeline:

```quillo
write_file("plugins/ok.qwe", "print(1)\n")
print(("plugins/ok.qwe" | check_program | len) == 0)
let bad = "plugins/ok.qwe" | check_program({ "plugins/ok.qwe": "print(" })
print(bad | map((d) => d.message))
```

```output
true
["the `(` on line 1 is never closed: add `)` where it ends"]
```

### See also

[run_script](/docs/reference/run_script/), [read_file](/docs/reference/read_file/), [write_file](/docs/reference/write_file/)
