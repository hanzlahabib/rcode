# Step 3b: Brownfield Initialization

## Goal
Add a real rcode install to an existing project without cloning the template.
Existing project files (source, README, package.json, etc.) are never overwritten;
the installer only writes `.rcode/`, planning stubs, and IDE surfaces it owns.

## What Gets Created

The in-place installer seeds (skip any path that already exists):

```
{target_path}/
├── .rcode/
│   ├── config.yaml
│   ├── state.json          ← _seeded_stub: true until /rcode-new-project
│   ├── skills/ …
│   └── bin/ …
└── .planning/
    ├── PROJECT.md          ← INSTALL STUB banner
    ├── ROADMAP.md          ← INSTALL STUB banner
    └── STATE.md            ← INSTALL STUB banner
```

Do **not** invent a solo `.rcode/config.json` — that is not a working install.

## Execution

### 1. Resolve the installer

Prefer the package that ships this skill:

```bash
# From a local rcode checkout / worktree:
INSTALL_JS="$(git -C "$(pwd)" rev-parse --show-toplevel 2>/dev/null)/cli/install.js"
if [ ! -f "$INSTALL_JS" ]; then
  # Installed package fallback
  INSTALL_JS="$(node -e "console.log(require.resolve('@hanzlaa/rcode/cli/install.js'))" 2>/dev/null || true)"
fi
if [ -z "$INSTALL_JS" ] || [ ! -f "$INSTALL_JS" ]; then
  echo "Error: could not locate cli/install.js — run: npx @hanzlaa/rcode install --yes"
  exit 1
fi
```

### 2. Run in-place install into `{target_path}`

```bash
node "$INSTALL_JS" --target "{target_path}" --yes --no-update-check
```

- `--target` is the existing project root (same as `{target_path}` / cwd in `--here` mode).
- `--yes` is non-interactive (SPEED / CI / agent).
- Existing user files outside the installer's owned paths are left untouched.

### 3. Verify the install landed

```bash
test -f "{target_path}/.rcode/config.yaml"
test -f "{target_path}/.rcode/state.json"
```

If either is missing, report the installer stdout/stderr and stop — do not fabricate config.

### 4. Detect existing project metadata (offer, don't force)

- If `package.json` exists: acknowledge `name` — installer already used basename as project name.
- If `README.md` exists: leave it alone.

## Progress Updates

Narrate each step:
- "Running in-place rcode install into `{target_path}`..."
- "Verifying `.rcode/config.yaml`..."
- "Done! Proceeding to post-setup..."

## Error Handling

### Installer exits non-zero
- Surface stdout/stderr.
- Do NOT invent a partial `.rcode/` tree by hand.
- Suggest: `npx @hanzlaa/rcode install --yes` from `{target_path}`.

### Permissions
- Report: "Couldn't write `.rcode/` — check directory permissions."
- Do NOT retry automatically.

## Output

Confirm to the user:
> "rcode installed in `{target_path}` (brownfield / `--here`). Planning files are INSTALL STUBs — run `/rcode-new-project` before plan/execute."

Then proceed to `step-04-post-setup.md`.
