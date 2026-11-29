# http.put
http.put(str, any=, map | null=, map | null=) -> map | error(str)
group: HTTP client

### What it does

Sends a PUT with a body, as [http.post](/docs/reference/http.post/) sends a POST, and
gives the answer as a map `{ status, ok, headers, trailers, cookies, body, json }`. Text goes as
`text/plain`, HTML as `text/html`, any other value as JSON; `null` sends no body.
Headers come third, options (`http`, `redirects`, `public_only`, `timeout`, `ca`, `cert`, `key`)
fourth. A `307` or `308` is followed with the same method and body; to another origin,
only the `accept`, `accept-language`, `content-type` and `user-agent` headers go on, as
for [http.get](/docs/reference/http.get/).

### Examples

```quillo noexec
let r = http.put(`https://api.example.com/users/${id}`, { name: "Ada", role: "admin" })
print(r.ok)

http.put(`${bucket}/${key}`, contents, { "content-type": "text/csv" })
```

```quillo
print(http.put("http://127.0.0.1:9/users/1", { name: "Ada" }))
print(http.put("not a url", "text"))
```

```output
err("http: http://127.0.0.1:9/users/1: Connection Failed: Connect error: Connection refused (os error 111)")
err("http: not an http(s) URL: not a url")
```

### Edge cases

- A map or a list goes as JSON, a string as text; a number or a decimal goes as JSON
  too.
- `cache` is for GET: on a PUT it is a runtime error.
- `content-length`, `transfer-encoding`, `connection`, `keep-alive`, `te`, `trailer` and
  `upgrade` in the headers are left out: the client writes them from the body it sends, as
  `fetch` does *(since 0.8.9: `content-length` was sent as given, against a body of
  another length)*. Answers read whole share 256 MiB, as
  [http.get](/docs/reference/http.get/)'s do *(since 0.8.9)*.
- Every HTTP status is an answer: a 409 for a version conflict has `ok` false and the
  server's `body`, and is not an error value.

```quillo
print(http.put("http://127.0.0.1:9/users/1"))
print(http.put("http://127.0.0.1:9/users/1", "v2", { "if-match": "\"abc\"" }, { timeout: 2 }))
```

```output
err("http: http://127.0.0.1:9/users/1: Connection Failed: Connect error: Connection refused (os error 111)")
err("http: http://127.0.0.1:9/users/1: Connection Failed: Connect error: Connection refused (os error 111)")
```

### Errors

Not reaching the server is an error value; a bad argument or option is a runtime
error.

```quillo
let r = http.put("http://127.0.0.1:9/users/1", { name: "Ada" })
print(is_err(r), r.error)
```

```output
true http: http://127.0.0.1:9/users/1: Connection Failed: Connect error: Connection refused (os error 111)
```

```quillo error
print(http.put("http://127.0.0.1:9/users/1", {}, "not headers"))
```

```output
line 1: `http.put` expects headers as a map, got str
```

### Chaining

The URL is the first argument. In a route, `?` passes an error value on as the
request's answer.

```quillo noexec
route PUT /users/:id { json: { name: str } } {
    http.put(`${upstream}/users/${id}`, { name })?
    { ok: true }
}
```

```quillo
print("not a url" | http.put({ a: 1 }) | is_err)
```

```output
true
```

### See also

[http.post](/docs/reference/http.post/), [http.patch](/docs/reference/http.patch/), [http.request](/docs/reference/http.request/), [http.get](/docs/reference/http.get/), [is_err](/docs/reference/is_err/)
