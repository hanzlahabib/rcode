<purpose>
Unified capture command. Routes a single user gesture to the right Memory Bank surface based on flags: todo (default — actionable item), note (passive observation), seed (forward-looking idea with trigger conditions), or list (show pending todos). Replaces the muscle-memory pattern of remembering which of /orva-add-todo, /orva-note, /orva-plant-seed, /orva-check-todos to invoke.
</purpose>

## Step 0 — Usage check

If `$ARGUMENTS` is empty AND no flag is set:

```
/orva-capture <text>                        # save as todo (default)
/orva-capture --note <text>                 # passive observation
/orva-capture --seed <text>                 # forward-looking with trigger
/orva-capture --list [--area <area>]        # show pending todos
```

STOP — do not proceed.

## Step 1 — Parse mode flags

Inspect `$ARGUMENTS` for mode flags. Exactly one mode applies:

- `--note` → note mode (delegates to add-note workflow)
- `--seed` → seed mode (delegates to plant-seed workflow)
- `--list` → list mode (delegates to check-todos workflow)
- (none) → todo mode (default, delegates to add-todo workflow)

After determining mode, strip the mode flag from `$ARGUMENTS` and pass the remaining text to the underlying workflow.

## Step 2 — Dispatch to underlying workflow

Each mode is implemented by an existing workflow. Load and execute end-to-end:

- **todo (default):** read and execute `@.orva/workflows/add-todo.md` with the cleaned `$ARGUMENTS`. Output identical to `/orva-add-todo`.
- **note (`--note`):** read and execute `@.orva/workflows/note.md`. Output identical to `/orva-note`.
- **seed (`--seed`):** read and execute `@.orva/workflows/plant-seed.md`. Output identical to `/orva-plant-seed`.
- **list (`--list`):** read and execute `@.orva/workflows/check-todos.md`. Output identical to `/orva-check-todos`.

The underlying workflows are unchanged — `/orva-capture` is a thin router. Behaviour, output format, and side effects are byte-identical to invoking the underlying command directly. This means `/orva-add-todo "X"` and `/orva-capture "X"` produce the same disk writes and the same console output.

## Step 3 — Footer

After the underlying workflow's normal output, append a single line indicating the mode that was selected:

```
(orva-capture: routed to {todo|note|seed|list} mode)
```

This is invisible polish — confirms to the user that the dispatch was correct.

## Migration note

The four absorbed commands continue to work and are not deprecated yet — they remain canonical aliases. `/orva-capture` exists as the unified entry for users who want one command to remember instead of four. Future minor versions may consolidate further; until then, both invocation paths are first-class.

## Acceptance

- [ ] `/orva-capture "fix nav"` produces the same artefacts as `/orva-add-todo "fix nav"`
- [ ] `/orva-capture --note "hex codes everywhere"` produces the same artefacts as `/orva-note "hex codes everywhere"`
- [ ] `/orva-capture --seed "scale to 1k users"` produces the same artefacts as `/orva-plant-seed "scale to 1k users"`
- [ ] `/orva-capture --list` produces the same output as `/orva-check-todos`
- [ ] No flag combinations are silently ignored — unknown flags surface as a clear error

## Next Up

- `/orva-check-todos` — review all captured items
- `/orva-do` — continue with your current work
