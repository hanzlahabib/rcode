# Workflow: rcode-scaffold-project

Follow the skill body and staged steps in this folder:

1. Read `SKILL.md` (modes, triggers, post-clone checklist).
2. Execute stages in order:
   - `steps/step-01-target.md` — greenfield path vs `--here` brownfield
   - `steps/step-02-safety.md` — empty-dir / consent gates
   - `steps/step-03-clone.md` — greenfield only
   - `steps/step-03-brownfield.md` — `--here`: real `cli/install.js --target … --yes`
   - `steps/step-04-post-setup.md` — next steps (`/rcode-init`, `/rcode-new-project`)

Brownfield must never write a solo `.rcode/config.json` stub. Use the installer.
