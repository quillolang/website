# notify
notify(str, map | null=) -> null
group: Browser

### What it does

Shows a note on the page (a toast) that goes away by itself after 4 seconds, or after
`seconds` from the options; `title` adds a heading and `tone` a class (`q-success`,
`q-danger`). It does not wait and gives `null`. It is called from an event handler or
`@mount` of a component; on the server there is no page, so there it is a runtime
error. The notes are in the browser's top layer: above every `z-index` of the page's
*(since 0.9.1)*.

### Examples

```quillo noexec
server fn save_draft(text: str) -> bool ! str {
    if trim(text) == "" { return err("nothing to save") }
    db.exec("insert into drafts (text) values (?)", text)
    true
}

component Editor() {
    state draft = ""
    <form @submit={() => {
        let r = save_draft(draft)
        if is_err(r) {
            notify(r.error, { title: "Not saved", tone: "danger", seconds: 8 })
        } else {
            notify("Draft saved", { tone: "success" })
        }
    }}>
        <textarea value={draft}></textarea>
        <button>Save</button>
    </form>
}
```

### Edge cases

- Several notes stack in one list (`q-toasts`), newest last; each has its own close
  button and its own clock.
- While a modal `<dialog>` is open (the page's own, or [ask](/docs/reference/ask/)'s),
  the notes are shown above it and their close button takes a click; a note stays when
  its dialog closes or is taken out of the page *(since 0.9.1: before, a note was under
  the dialog's backdrop and out of reach)*.
- `seconds` is read as a number: `{ seconds: 0.5 }` is half a second.
- The message and the title are shown as text, not as HTML.
- The note is markup in a host the page lays out (`<body data-notices="dialog-center
  toasts-top-right">`), with the classes `q-toasts`, `q-toast`, `q-title`,
  `q-message` and `q-close`, `q-open` while it shows and `q-` plus the tone. The
  program's own sheet styles them, and any rule of its own wins over Quillo's, which
  weigh nothing.
- A page with no rule for them gets a plain look *(since 0.9.1)*: the list in the corner
  the host's place names (`toasts-bottom-left`; top right otherwise) and each note a plain
  box, with the class `q-plain` on a list the page gave no side and on a note it gave no
  colour and no background.
- The list is a popover *(since 0.9.1)*. One kind of page keeps it a plain `<div>` in the
  host's flow, as before, and so under an open modal: a page that positions the host
  itself (`.q-notices { position: fixed }`) and gives `.q-toasts` no `top`, `right`,
  `bottom` or `left`. Give the list a side to have it in the top layer.
- Where it may be called: an event handler, `@mount`, or a function they call, and a
  tick of `every` (the guide's `if total > 1000 { every(5000, () => { notify("Big
  order!") }) }`). Written in the component's own code or a `let`, it runs while the
  server renders the component, where it fails (a 500).
- `quillo check` counts the arguments: `notify("x", { seconds: 2 }, 3)` is `` `notify`
  takes 2 arguments, got 3 ``.

### Errors

On the server `notify` is a runtime error, not an error value: it stops the request.
A route that wants to tell the visitor something renders it in the page instead; to
reach someone who is not on the page, [notification.send](/docs/reference/notification.send/)
sends to their devices. `quillo check` refuses `notify` where the code surely runs on the
server (a route, a `server fn`, a tick, a job, the top level, a page state's initializer)
*(since 0.8.7: it passed the check, and every call was a 500)*.

```quillo error
print(notify("Saved"))
```

```output
line 1: `ask` and `notify` speak to someone in the browser, on a page that is open: call them from a component (an event handler); to reach someone who is not on the page, `notification.send(user, { title, body, url })` sends to their devices, and `publish` updates the pages that are open
```

### Chaining

`notify` gives `null`, so nothing is piped out of it; it is the last thing a handler
does with a result:

```quillo noexec
@click={() => { let n = len(sync()); notify(`${n} items synced`) }}
```

### See also

[ask](/docs/reference/ask/), [every](/docs/reference/every/), [js](/docs/reference/js/), [notification.send](/docs/reference/notification.send/)
