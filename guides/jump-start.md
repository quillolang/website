# Jump start

A complete Quillo app in five files: SQLite storage, HTML pages, forms, reactive components with browser JS libraries, and password-protected admin routes. Copy the files, run two commands, and inspect what each Quillo feature does.

### The files

```text
bookshelf/
├── main.qwe        routes, route group, database init
├── lib/
│   └── books.qwe   SQLite schema, queries, server fn
└── ui/
    ├── page.qwe    shared layout view
    ├── page.css    global stylesheet
    └── shelf.qwe   reactive components + browser JS libraries
```

### Run it

```sh
quillo check main.qwe
ADMIN_PASSWORD=choose-one quillo run main.qwe --watch
```

Open [http://localhost:8080](http://localhost:8080) (admin at `/admin`). Put `ADMIN_PASSWORD=...` in `.env` beside `main.qwe` to avoid passing it every time ([Settings and the environment](/docs/#settings-and-the-environment)).

### main.qwe

Entry file: imports, database setup, public routes, login, and `/admin` route group.

{{source jump-start/main.qwe}}

Key parts:

- `use lib/books` loads every public symbol from `lib/books.qwe`; `import ui/page use Page` takes only named symbols ([What a file sees](/docs/structure/#what-a-file-sees)).
- `db.open("books.db")` opens local SQLite (swap in `postgres://` or `mysql://` with the same API). Top-level statements run once at startup.
- `route POST /books { form: { title: str, author: str } }` validates form fields automatically (missing fields get `400`) and binds them as variables. Cross-site form posts are rejected with `403` by default ([`allow_cross_site`](/docs/reference/allow_cross_site/)).
- `env("ADMIN_PASSWORD") ?? reply 503 "..."` uses `??` to short-circuit if the env var is missing; `crypto.equal` compares secrets in constant time.
- `set_session({ admin: true })` writes a signed cookie (set `QUILLO_SECRET` in production); `routes /admin | admin_only { ... }` prefixes every route inside with `/admin` and runs `admin_only` before each one ([Route groups](/docs/route-groups/)).
- `:id(int)` matches digits only and binds `id` as an `int`.

### lib/books.qwe

Database queries and `server fn` kept in one file.

{{source jump-start/lib/books.qwe}}

Key parts:

- `with db` declares that a function may touch only the database — `quillo check` rejects stray HTTP/file calls ([Effects](/docs/language-tour/#effects)).
- `` sql`...` `` marks strings for editor SQL highlighting; `?` binds parameters safely (string interpolation in SQL triggers a `quillo check` warning).
- `server fn rate(id: int, stars: int) -> int ! str with db` is callable directly from browser components with runtime type checks; `err(...)` returns a typed error value and `?` propagates DB errors.

### ui/page.qwe

Shared HTML layout view (server-only, sends zero JavaScript).

{{source jump-start/ui/page.qwe}}

Key parts:

- `view Page(title: str, children)` defines a stateless HTML template; capitalized tags render views/components, `{children}` slots inner markup.
- `style global page_css` bundles `ui/page.css` into `/_quillo/s/<hash>.css` and links it in `<head>` automatically. Without `global`, styles scope to the view only.
- Links prefetch automatically on hover ([Prefetching](/docs/prefetching/)).

### ui/page.css

Plain CSS loaded once by `ui/page.qwe` via `read_file("ui/page.css")`.

{{source jump-start/ui/page.css}}

### ui/shelf.qwe

Browser-interactive components and external JS libraries — no npm or bundler.

{{source jump-start/ui/shelf.qwe}}

Key parts:

- `preload`, `client`, and `preconnect` load pinned browser JS libraries on pages that use them ([JavaScript libraries](/docs/components/#javascript-libraries)): `preload` fetches immediately (Chart.js), `client` loads lazily on idle/interaction (confetti), `preconnect` opens the origin early (Day.js).
- `` style css`...` `` scopes CSS to `Stars` via a generated `data-q-*` attribute so it won't leak to other buttons.
- `state n = stars` makes `n` reactive — assigning `n = rate(id, s) ?? n` calls the server function directly (no `fetch`, no `await`) and updates only the affected DOM nodes.
- `onmount={(el) => { ...; () => chart.destroy() }}` runs in the browser once the `<canvas>` mounts and returns a cleanup callback. `Chart.new(...)` maps to JS `new Chart(...)`.
- To keep the chart live across tabs without reload, wrap the data loader in [`live`](/docs/components/#live-data).

### What the browser gets

Quillo injects preload/preconnect tags and the hashed stylesheet into `<head>`:

```html
<link rel="preload" as="script" href="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js">
<link rel="preconnect" href="https://unpkg.com">
<link rel="stylesheet" href="/_quillo/s/25983b01326f3815.css">
```

Each component arrives server-rendered inside a resumable `<quillo-island>`:

```html
<quillo-island style="display:contents" data-c="Stars" data-p="{&quot;id&quot;:2,&quot;stars&quot;:0}" data-s="{&quot;n&quot;:0,&quot;saved&quot;:null}">
  <span data-q-2ef68b9f="true"><button title="1 of 5" data-q-2ef68b9f="true">★</button>...</span>
</quillo-island>
```

Scoped component styles and global page styles ship together in one cached CSS file:

```css
button[data-q-2ef68b9f] { border: 0; background: none; font-size: 20px; color: #bbb; cursor: pointer; }
.on[data-q-2ef68b9f] { color: #e8a317; }

body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #222; }
nav { display: flex; gap: 16px; padding: 12px 24px; background: #f4f1ea; }
```

### Where each word is explained

| Word | In this app | Explained in |
|---|---|---|
| `route` | `route GET / { ... }` | [Routes](/docs/routes/) |
| `GET`, `POST` | the methods: open a page, send a form | [Routes](/docs/routes/) |
| `/` | the home page's path; `/admin`, `/books/:id(int)/delete` | [Routes](/docs/routes/) |
| `routes` | the `/admin` group and its middleware | [Route groups](/docs/routes/#route-groups), [the guide](/docs/route-groups/) |
| `use` | `use lib/books` | [Files of a program](/docs/standard-library/#files-of-a-program) |
| `import` | `import ui/page use Page` | [What a file sees](/docs/structure/#what-a-file-sees) |
| `client` | the confetti library | [JavaScript libraries](/docs/components/#javascript-libraries) |
| `preload` | Chart.js | [JavaScript libraries](/docs/components/#javascript-libraries) |
| `preconnect` | Day.js | [JavaScript libraries](/docs/components/#javascript-libraries) |
| HTML | `<html>`, `<form>`, `<li>`: markup in the code | [HTML literals](/docs/language-tour/#html-literals) |
| `view` | `Page` | [Variables, functions, views](/docs/language-tour/#variables-functions-views) |
| `component` | `Stars`, `Ratings` | [Components](/docs/components/) |
| `state` | the rating shown, the time it was saved | [Components](/docs/components/), [Reactivity](/docs/reactivity/) |
| `style`, `style global` | `Stars`' CSS, the page's CSS | [Styling a component](/docs/components/#styling-a-component) |
| CSS | `ui/page.css`, `` css`...` `` | [`css`](/docs/reference/css/), [Styling a component](/docs/components/#styling-a-component) |
| SQL | `` sql`select ...` `` | [`sql`](/docs/reference/sql/), [Database](/docs/standard-library/#database) |
| `db.open`, `db.exec`, `db.query` | the database | [`db.open`](/docs/reference/db.open/), [`db.exec`](/docs/reference/db.exec/), [`db.query`](/docs/reference/db.query/) |
| `server fn` | `rate` | [Server functions](/docs/components/#server-functions) |
| `with db` | the functions of `lib/books.qwe` | [Effects](/docs/language-tour/#effects) |
| `reply` | `reply 400 "..."` | [What a route returns](/docs/routes/#what-a-route-returns) |
| `err`, `?`, `??` | `rate`'s check, `env(...) ?? reply 503` | [`err`](/docs/reference/err/), [Errors](/docs/language-tour/#errors) |
| `redirect` | after each form | [`redirect`](/docs/reference/redirect/) |
| `session`, `set_session` | signing in | [`session`](/docs/reference/session/), [`set_session`](/docs/reference/set_session/), [Cookies and sessions](/docs/routes/#cookies-and-sessions) |
| `env`, `crypto.equal` | the admin password | [`env`](/docs/reference/env/), [`crypto.equal`](/docs/reference/crypto.equal/) |
| `read_file` | reading `ui/page.css` | [`read_file`](/docs/reference/read_file/) |
| `trim`, `range`, `count` | small helpers | [`trim`](/docs/reference/trim/), [`range`](/docs/reference/range/), [`count`](/docs/reference/count/) |
| `quillo check`, `quillo run` | checking and running it | [Checking](/docs/checking/), [Options of `quillo run`](/docs/#options-of-quillo-run) |

Next: [Snippets cookbook](/snippets/), [Language tour](/docs/language-tour/), or [Structuring a program](/docs/structure/).
