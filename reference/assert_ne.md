# assert_ne
assert_ne(any, any, any=) -> null | error(str)
group: Records and errors

### What it does

Checks that `left != right`: returns `null` when they differ, or a marked error value
when they are equal. `message` is optional and prefixes the failure text when given.

### Examples

```quillo
print(assert_ne(1 + 1, 3))
print(assert_ne(1, "1"))
let fail = assert_ne("same", "same")
print(is_err(fail), fail.error)
print(assert_ne(5, 5, "must change").error)
```

```output
null
null
true expected values to differ, both were "same"
must change: expected values to differ, both were 5
```

### Edge cases

- Inequality matches `!=`: values of different types (such as `1` and `"1"`) are already
  unequal and pass `assert_ne`.
- Like `assert` and `assert_eq`, failure is a marked error value rather than an exception.

```quillo
print(assert_ne([1, 2], [1, 3]))
print(assert_ne(null, 0))
print(assert_ne(null, null))
```

```output
null
null
err("expected values to differ, both were null")
```

### Errors

`assert_ne` itself never stops with a runtime error: equality produces a marked error
value.

```quillo error
unwrap(assert_ne(42, 42, "duplicate id"))
```

```output
line 1: unwrap of an error: duplicate id: expected values to differ, both were 42
```

### See also

[assert](/docs/reference/assert/), [assert_eq](/docs/reference/assert_eq/), [err](/docs/reference/err/), [is_err](/docs/reference/is_err/)
