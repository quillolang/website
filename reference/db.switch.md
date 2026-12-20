# db.switch
db.switch(str, str | fn, map=) -> null | error(str)
group: Database

### What it does

Moves a database the program declares (`database analytics = ...`) to another target while
the program runs: after a failover, a rotated password, a move to a bigger server
*(since 0.9.7)*. The first argument is the database's name. The target and the options are
what [db.open](/docs/reference/db.open/) takes. The new one is opened, and given the
migrations the old one had, before anything changes. Then every instance asks it, and the
open pages that show the database ask again by themselves. It gives `null` when the
database has moved, and an error value when it has not: the database then stays where it was.

### Examples

```quillo
database main = "app.db"
database analytics = "one.db"
analytics.exec("create table sales (total integer)")
analytics.exec("insert into sales values (30)")
print(db.switch("analytics", "two.db"), analytics.query("select name from sqlite_master"))
print(db.switch("analytics", "one.db"), analytics.one("select total from sales"))
```

```output
null []
null { total: 30 }
```

```quillo noexec
database analytics = env("ANALYTICS_URL")

route POST /admin/failover with db, env {
    if header("authorization") != `Bearer ${env("ADMIN_TOKEN")}` { reply 403 "No" }
    let moved = db.switch("analytics", env("ANALYTICS_STANDBY_URL"))
    if is_err(moved) { reply 502 "The standby cannot be opened" }
    "moved"
}
```

### Edge cases

- The data is not copied: the new database answers with what it holds.
- A restart starts from the declaration again, so change the variable it reads too. Under
  `--reload`, a changed `ANALYTICS_URL` in the program's `.env` moves the database by
  itself, with no call.
- It moves this server's. Other servers of the program move when they are told: call it on
  each, or change each one's variable.
- A transaction already open on the database ends on the old one. `db.switch` itself is
  called outside a transaction: inside one it is a runtime error, as the rest of it would
  run on another database.
- It needs the whole `db` effect: `with db.analytics` lets a function ask that database,
  not move it.
- The same target as before is taken too, and opens it again.

```quillo
database analytics = "one.db"
analytics.exec("create table t (n integer)")
let moved = db.switch("analytics", "nope/dir/x.db")
print(is_err(moved), analytics.query("select * from t"))
```

```output
true []
```

### Errors

A name the program declares no database by is an error in `quillo check`, which says the
nearest one, and a runtime error. So is a target that is neither a string nor a function.

```quillo error
database analytics = "one.db"
print(db.switch("analytic", "two.db"))
```

```output
line 2: `db.switch`: the program declares no database `analytic` (it declares `analytics`): `database analytic = ...`
```

```quillo error
database analytics = "one.db"
print(db.transaction(() => db.switch("analytics", "two.db")))
```

```output
line 2: `db.switch` is called outside a transaction: the rest of this one would run on another database
  in the function made at main.qwe:2, called at main.qwe:2
```

### Chaining

`unwrap` after it turns a failure into a stop with the reason:

```quillo
database analytics = "one.db"
print(db.switch("analytics", "two.db") | unwrap)
```

```output
null
```

### See also

[db.open](/docs/reference/db.open/), [db.connect](/docs/reference/db.connect/), [db.migrate](/docs/reference/db.migrate/), [db.transaction](/docs/reference/db.transaction/), [env](/docs/reference/env/)
