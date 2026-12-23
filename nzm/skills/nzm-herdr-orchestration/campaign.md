# Campaign mode

For work that takes many waves of agents, such as "fix everything in these audits" or "keep going until done". All rules
in SKILL.md still apply.

## Set up

1. Start from a clean base branch and create one `campaign-<topic>` integration branch. Agents always branch from its
   current tip, so each wave includes the earlier ones. The base branch is not touched until the end.
2. Record the baseline: the number of type errors, failing tests and lint errors.
3. Write `.planning/campaign/BACKLOG.md` and commit it, with `git add -f` if `.planning/` is ignored. A list kept only
   in the conversation is lost when it is compacted.

   ```markdown
   Baseline: <type errors> / <failing tests>
   ## Open
   - [ ] <area> (P1): <one mergeable change>. Source: <file:line or audit>
   ## In flight (wave N)
   - [~] <area>: branch <branch>, pane <id>, started <time>
   ## Shipped
   - [x] <area>: <commit>, wave N
   ## Skipped
   - <area>: <reason>
   ```

   Sources, best first: existing audits, open plan items, TODO/FIXME comments outside tests. Drop anything already fixed
   in the log or on another branch.
4. Tell the user the expected number of agent runs. Ask before going past 20, or past the limit they gave.
5. Agree on what wakes you: `/loop`, a schedule, or the user asking for a status.

## Each wave

1. Take 3 to 5 open items that share no files. Give a schema change, auth or realtime work an agent of its own. If items
   depend on each other, order the waves: schema, then backend, then UI.
2. Move them to "In flight" and start the agents in new worktrees. Ask for 3 to 5 fixes each and then a stop.
3. Aim for 10 to 15 minutes. With `/loop`, wake every 10 to 12 minutes; more often only adds cost.
4. Merge finished branches into the integration branch with `--no-ff`, smallest first, comparing with the
   baseline after every merge. Revert any merge that makes it worse.
5. Update the backlog with commits and new findings. Merge the whole wave before starting the next one.

If the conversation was compacted, read the backlog, list the panes, and look for unmerged branches before starting
anything new.

## Finish

When the backlog is empty and every pane is idle, show the user the commits and diff stat against the base branch, then
ask how to land it: a pull request, a local merge, a squash, or leave it for review. Do not choose for them.

After a branch is confirmed merged with `git merge-base --is-ancestor <branch> HEAD`, remove its worktree. Keep the
branch until the user agrees to delete it.
