# http.get
http.get(str, map | null=, map | null=) -> map | error(str)
group: HTTP client

### What it does

Fetches a URL with GET and gives the answer as a map `{ status, ok, headers, trailers,
cookies, body, json, tls }`: `ok` is true for a 2xx status, `headers` and `trailers` have
their names in lower case (`trailers` holds HTTP/2 or HTTP/3 trailing headers sent after
the body), `body`
is the text (bytes that are not UTF-8 replaced; a body longer than 64 MiB is an error
value that says to read it with `http.stream`, *since 0.7*) and `json` is the body
parsed as JSON, or null. A header the server sent more than once is one value, joined
with `, `; `set-cookie`, which cannot be joined so, has its lines joined by a line break,
and each one is also in `cookies`, a list. The second argument is a map of request
headers, the third a map of options: `http` (`"auto"`, `"1"`, `"2"`, `"h2c"`, or `"3"`
for HTTP/3 over QUIC), `redirects` (0 to 20; 5 unless given),
`public_only`, `cache` (seconds, up to a day), `timeout` (seconds, up to 300), `ca` (a
PEM file of the certificate authorities to trust instead of the usual public ones, or
`"system"` for the machine's own), and `cert` with `key` (PEM files: a client
certificate to present, as some banks' and governments' APIs ask), and *(since 0.9.4)*
`tls_min` (`"1.3"` offers TLS 1.3 alone) with `post_quantum` (`"require"` offers
post-quantum key exchange alone). The answer's `tls` *(since 0.9.4)* is what its
connection settled on, `{ version, group, cipher }`, or `null` over plain `http://`.
Every HTTP status
is an answer; an answer that cannot be had at all is an error value.

### Examples

```quillo noexec
let r = http.get("https://api.example.com/users/1")
if r.ok { print(r.json.name) } else { print(r.status, r.body) }

http.get(url, { authorization: `Bearer ${env("API_KEY")}` }, { timeout: 5 })
http.get("https://api.example.com/rates", {}, { cache: 60 })    // asked once a minute

// Force HTTP/1.1, HTTP/2 (ALPN), HTTP/2 cleartext (h2c), or HTTP/3 (QUIC) and inspect trailers
let h2  = http.get("https://localhost:8443/digest", {}, { http: "2", ca: "cert.pem" })
let h2c = http.get("http://127.0.0.1:8081/digest", {}, { http: "h2c" })
let h3  = http.get("https://localhost:8443/digest", {}, { http: "3", ca: "cert.pem" })
print(h2.trailers["x-checksum"], h3.trailers["x-checksum"])
```

A server that refuses the connection, and a URL that is not one:

```quillo
print(http.get("http://127.0.0.1:9/"))
print(http.get("not a url"))
```

```output
err("http: http://127.0.0.1:9/: connection refused: nothing listens at 127.0.0.1:9")
err("http: not an http(s) URL: not a url")
```

### Edge cases

- A URL that does not start with `http://` or `https://` is an error value, and nothing
  is connected to.
- A 404 or a 500 is an answer with `ok` false, not an error value; only failing to reach
  the server is one.
- Quillo follows each redirect itself, and judges each address it is sent to *(since
  0.7)*. `redirects: 0` makes a redirect the answer (its status and `location` header),
  not an error; `redirects: N` follows N *(since 0.7: N - 1)*, and one more is an error
  value, `` http: <url>: more than N redirects ``. A redirect to anything but `http:` or
  `https:` (`file:///etc/passwd`) is not followed: it is the answer.
- `public_only: true` refuses this machine, private networks and a cloud's metadata
  address before connecting, so a URL someone else chose cannot reach inside. Each
  redirect is checked the same way, through a proxy too *(since 0.7: a proxy's was
  checked for the first address only)*. RFC 8215's local-use NAT64 range,
  `64:ff9b:1::/48`, is not the public internet *(since 0.8.7: it counted as public)*. An
  IPv4-translated address (`::ffff:0:127.0.0.1`) is judged as the IPv4 address in it, as
  `::ffff:127.0.0.1` is, and so is an ISATAP one (`::5efe:10.0.0.1`); the rest of `0::/8`
  is not public, and a policy's `private = false` refuses the same *(since 0.8.9: these
  were taken for public)*.
- `cache` gives a kept answer only to the same call: the URL, the headers and every
  option (`ca`, `cert`, `key`, `timeout`, `redirects`, `public_only`, `cache`), so a call
  with another client certificate, or none, is asked again *(since 0.8.7: one
  certificate's answer went to calls with another)*.
- `timeout` is how long the whole call may take, its redirects included *(since 0.8.7:
  each hop had its own)*.
- The headers and the options may each be `null`, as leaving them out.
- Requests say `User-Agent: quillo/<version>` unless the headers give another; some
  APIs refuse that one.
- The headers that frame the body or belong to the connection, `content-length`,
  `transfer-encoding`, `connection`, `keep-alive`, `te`, `trailer` and `upgrade`, in any
  case, are left out of the program's: the client writes them from what it sends, as
  `fetch` does in a browser *(since 0.8.9: `content-length: 3` before a longer body made
  the server at the other end read the rest as a second request)*. `host` is sent as
  given, to reach a virtual host by its address.
- Interim answers (`100`, `103 Early Hints`) are passed over to the final one.
- A redirect to the same origin (scheme, host and port) keeps the headers. To another
  origin only `accept`, `accept-language`, `content-type` and `user-agent` go on
  *(since 0.7)*: `authorization`, `cookie`, `x-api-key` and the rest stay behind. A
  port of the same host is another origin.
- A body in `gzip`, `deflate` or `br` is decoded, and `content-encoding` is taken out
  of the headers; another coding (`zstd`) is an error value that names it.
- The answers being read whole, every call's at once, take at most 256 MiB past the first
  MiB of each, counted as they arrive: a call whose answer would pass that is an error
  value (``...: the answers being read at once would take more than the 256 MiB read at
  once; try again shortly, or read it with http.stream``) *(since 0.8.9: each call could
  take 64 MiB, and 64 answers of 200 KB of gzip asked for 13 GB)*.
- `HTTPS_PROXY`, `HTTP_PROXY` and `ALL_PROXY` (in either case) send the call through
  that proxy, unless `NO_PROXY` names its host (a name, `.domain` for it and below, an
  address, or `*`). A call to this machine (`localhost`, `127.0.0.1`, `::1`) never goes
  through one. With `public_only`, the host is looked up and checked before the call
  goes to the proxy, and each redirect's host before it is followed.
- `ca`, `cert` and `key` are read from the program's folder, as `read_file` reads; one
  that cannot be read, or holds no certificate, makes the call an error value that says
  so.
- A policy limits where it may go, whatever the program asks (`/etc/quillo/policy.toml`,
  `quillo run main.qwe --policy FILE`, `quillo.policy` beside the program; see [the
  options](/docs/)). `[http] hosts` lists the hosts
  allowed (`api.stripe.com`, `*.mapbox.com` for its subdomains, `*` for any), and
  `private = false` refuses this machine, private networks and the cloud's metadata
  address, the name looked up first. Each redirect is judged too, hop by hop, so an
  allowed host cannot send the call somewhere else. What is refused is an error value
  that names the file: `http: 127.0.0.1 is an address of this machine or its network,
  which quillo.policy does not let a program reach`, or `http: example.net is not among
  the hosts quillo.policy allows: api.example.com`.

```quillo noexec
// quillo.policy beside the program:
//   [http]
//   private = false
//   hosts = ["api.example.com"]
print(http.get("http://127.0.0.1:9/"))     // err("http: 127.0.0.1 is not among the hosts quillo.policy allows: api.example.com")
```

```quillo
print(http.get("ftp://example.com/x"))
print(http.get("http://localhost:9/", null, null) | is_err)
print(http.get("http://127.0.0.1:9/", {}, { public_only: true }))
print(http.get("http://169.254.169.254/latest/meta-data/", {}, { public_only: true }))
print(http.get("http://[64:ff9b:1::1]/", {}, { public_only: true }))
print(http.get("http://[::ffff:0:127.0.0.1]:9/", {}, { public_only: true }))
```

```output
err("http: not an http(s) URL: ftp://example.com/x")
true
err("http: http://127.0.0.1:9/: refused by public_only: 127.0.0.1 is not on the public internet")
err("http: http://169.254.169.254/latest/meta-data/: refused by public_only: 169.254.169.254 is not on the public internet")
err("http: http://[64:ff9b:1::1]/: refused by public_only: [64:ff9b:1::1] is not on the public internet")
err("http: http://[::ffff:0:127.0.0.1]:9/: refused by public_only: [::ffff:0:7f00:1] is not on the public internet")
```

### Errors

Not reaching the server (refused, no such host, out of time, refused by `public_only`)
is an error value: check it with `is_err`, replace it with `??`, or pass it on with
`?`. The arguments are checked at once as runtime errors: a URL that is not a string,
headers that are not a map, an option that does not exist (`{ timout: 5 }` is not
ignored) or is out of range, `cert` without `key`, `ca` that is not a path or
`"system"`, and `cache` on another method than GET.

```quillo
let r = http.get("http://127.0.0.1:9/")
print(is_err(r), r.error)
print(http.get("http://127.0.0.1:9/") ?? "no rates today")
```

```output
true http: http://127.0.0.1:9/: connection refused: nothing listens at 127.0.0.1:9
no rates today
```

```quillo error
print(http.get("http://127.0.0.1:9/", {}, { timout: 5 }))
```

```output
line 1: `http.get`: unknown option `timout` (the options are redirects, public_only, cache, timeout, ca, cert, key, save, max_bytes, http, tls_min, post_quantum)
```

```quillo error
print(http.get("http://127.0.0.1:9/", {}, { redirects: 21 }))
```

```output
line 1: `http.get`: `redirects` is a whole number from 0 to 20, got 21
```

```quillo error
print(http.get("https://127.0.0.1:9/", {}, { cert: "client.pem" }))
```

```output
line 1: `http.get`: `cert` and `key` go together: a certificate, and its key
```

### Chaining

The URL comes first, so a pipeline passes it: `url | http.get`. The answer is a map,
so `.json` and `.body` follow the call, and `?` in a route turns an error value into
the request's answer.

```quillo noexec
route GET /weather/city:str {
    let r = http.get(`https://api.example.com/weather?q=${url_encode(city)}`, {}, { timeout: 5 })?
    r.json.temperature
}
```

```quillo
print("not a url" | http.get | is_err)
print(["http://127.0.0.1:9/a", "http://127.0.0.1:9/b"] | map(http.get) | filter(is_err) | len)
```

```output
true
2
```

### See also

[http.post](/docs/reference/http.post/), [http.delete](/docs/reference/http.delete/), [http.request](/docs/reference/http.request/), [http.stream](/docs/reference/http.stream/), [is_err](/docs/reference/is_err/), [json.parse](/docs/reference/json.parse/), [url_encode](/docs/reference/url_encode/)
