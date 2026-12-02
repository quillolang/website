# assert_eq
assert_eq(any, any, any=) -> null | error(str)
group: Records and errors

### What it does

Checks that `got == want`: returns `null` when they are equal, or a marked error value
naming both values when they differ. Equal values do not coerce across types (`1` and
`"1"` differ). `message` is optional and prefixes the failure text when given.

### Examples

```quillo
print(assert_eq(1 + 2, 3))
print(assert_eq([1, 2], [1, 2]))
let fail = assert_eq(1 + 2, 4)
print(is_err(fail), fail.error)
print(assert_eq("a", "b", "wrong letter").error)
```

```output
null
null
true expected 4, got 3
wrong letter: expected "b", got "a"
```

### Edge cases

- Equality is structural across lists and maps, with no type coercion (`1` differs from
  `"1"` and `1.0`).
- Passing a failure through `?` inside a helper or dropping it in a `test fn` fails the
  test with the formatted diff.

```quillo
print(assert_eq({ a: 1 }, { a: 1 }))
print(assert_eq(1, "1"))
print(assert_eq(null, null))
```

```output
null
err("expected \"1\", got 1")
null
```

### Errors

`assert_eq` itself never stops with a runtime error: inequality produces a marked error
value.

```quillo error
unwrap(assert_eq("got", "want", "mismatch"))
```

```output
line 1: unwrap of an error: mismatch: expected "want", got "got"
```

### See also

[assert](/docs/reference/assert/), [assert_ne](/docs/reference/assert_ne/), [err](/docs/reference/err/), [is_err](/docs/reference/is_err/)
