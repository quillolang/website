# assert
assert(any, any=) -> null | error(str)
group: Records and errors

### What it does

Checks that a condition is truthy: returns `null` when it passes, or a marked error
value when it fails. Inside a `test fn`, returning, dropping, or propagating that error
with `?` fails the test with its message. `message` is optional; when given, it replaces
the default `"assertion failed"` text.

### Examples

```quillo
print(assert(1 + 1 == 2))
let bad = assert(1 > 2, "one is not greater than two")
print(bad, is_err(bad), bad.error)
```

```output
null
err("one is not greater than two") true one is not greater than two
```

### Edge cases

- Only `false`, `null`, and error values fail `assert`; `0`, `""`, and `[]` are
  truthy in Quillo (matching `if`).
- It returns an error value rather than throwing an exception, so `is_err(assert(false))`
  is `true` and `?` can pass the failure out of helpers.
- `message` can be any value and is formatted as text when the assertion fails.

```quillo
print(assert(false), assert(null), is_err(assert(err("boom"))))
print(assert(0), assert(""), assert([]))
print(assert(false, 404))
```

```output
err("assertion failed") err("assertion failed") true
null null null
err("404")
```

### Errors

`assert` itself never stops with a runtime error: a failing assertion returns an error
value. Call `unwrap(assert(cond))` if you want an immediate stop outside `test fn`.

```quillo error
unwrap(assert(2 + 2 == 5, "math broke"))
```

```output
line 1: unwrap of an error: math broke
```

### See also

[assert_eq](/docs/reference/assert_eq/), [assert_ne](/docs/reference/assert_ne/), [err](/docs/reference/err/), [is_err](/docs/reference/is_err/)
