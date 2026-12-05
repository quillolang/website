# sum
sum(list | null) -> any
group: Lists

### What it does

The items added together, starting from `0`. Ints give an int, a float anywhere gives
a float, and decimals stay exact and give a decimal. An empty list or `null` gives
`0`.

### Examples

```quillo
print(sum([1, 2, 3]))
print(sum([1, 2.5]))
print(sum([dec("0.10"), dec("0.20")]))
let orders = [{ total: 10 }, { total: 7 }]
print(sum(map(orders, (o) => o.total)))
```

```output
6
3.5
0.30
17
```

### Edge cases

- `sum([])` and `sum(null)` are `0`, an int.
- Floats add as floats do: `0.1 + 0.2` is `0.30000000000000004`. Decimals do not
  drift, and an int with a decimal gives a decimal.
- A total of ints that passes what an int holds is a runtime error, not a float.
- Text is not a number, even when it holds one: amounts read from a form, a CSV or the
  session are text, and `sum` refuses them at the first, rather than join them. Make
  them numbers first, `map(dec)` for money or `map(float)`; use
  [join](/docs/reference/join/) for text.

```quillo
print(sum([]), sum(null), type_of(sum([])))
print(sum([0.1, 0.2]), sum([dec("0.1"), dec("0.2")]), sum([dec("1.5"), 2]))
print(["12.50", "5.00"] | map(dec) | sum)
```

```output
0 0 int
0.30000000000000004 0.3 3.5
17.50
```

### Errors

An argument that is not a list or `null` is a runtime error, not an error value. A
string among the items is a runtime error naming it and its place, and saying what to
write. An item that `+` cannot add to the total so far (`null`, a boolean, a list, a
map) is a runtime error, and so is a decimal met with a float, or an int overflow.

```quillo error
print(sum([1, 2, "3"]))
```

```output
line 1: `sum` adds numbers; got the str "3" at item 2: use `float(...)` or `dec(...)` first
```

```quillo error
print(sum([1, null, 2]))
```

```output
line 1: cannot add int and null: a missing map key, a field of null and `xs[i]` past the end are null; give a default with `x ?? 0`
```

```quillo error
print(sum([dec("0.1"), 0.2]))
```

```output
line 1: cannot add dec and float: a dec is exact and a float is not, so convert one with dec(x) or float(x)
```

```quillo error
print(sum([9223372036854775807, 1]))
```

```output
line 1: integer overflow in `sum` at `[1]`: the total is past the largest int; use `float(...)` or `dec(...)` items
```

### Chaining

In a pipeline `sum` takes the list and needs no arguments: `xs | map(f) | sum`.

```quillo
print([1, 2, 3, 4] | filter((x) => x % 2 == 0) | sum)
print("1,2,3" | split(",") | map(int) | sum)
print(range(1, 101) | sum)
```

```output
6
6
5050
```

### See also

[reduce](/docs/reference/reduce/), [min](/docs/reference/min/), [max](/docs/reference/max/), [count](/docs/reference/count/), [stats.mean](/docs/reference/stats.mean/), [math.fsum](/docs/reference/math.fsum/)
