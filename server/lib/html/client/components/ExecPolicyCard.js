/**
 * ExecPolicyCard — READ-ONLY view of the execution policy (/api/exec-policy): view-only vs run-enabled, the permission
 * mode agents are launched with (a bypass mode is called out), and the active dispatch level with its agent budget.
 * It has no buttons and calls no write endpoint: opting in is a config edit, shown as text.
 */
import { html, useState, useEffect } from '../preact.js';

export function ExecPolicyCard() {
  const [p, setP] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => fetch('/api/exec-policy').then((r) => r.json()).then((j) => { if (alive) setP(j); }).catch(() => {});
    load();
    const t = setInterval(load, 8000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  if (!p) return null;
  const d = p.dispatch || {};
  const pct = d.active && d.max_spawns > 0 ? Math.min(100, Math.round((d.spawn_count / d.max_spawns) * 100)) : 0;
  return html`
    <div class="exec-policy" id="exec-policy" aria-label="Execution policy">
      <div class="exec-policy-row">
        <strong>${p.view_only ? 'View-only (default)' : 'Run enabled'}</strong>
        <span class="exec-policy-mode">permission mode: ${p.permission_mode}</span>
      </div>
      ${p.bypass_permissions ? html`<div class="exec-policy-warn" role="alert">⚠ Agents launch with permissions BYPASSED (explicit opt-in).</div>` : null}
      ${p.how_to_enable ? html`<div class="exec-policy-hint">${p.how_to_enable}</div>` : null}
      <div class="exec-policy-row">
        ${d.active
          ? html`<span>dispatch <strong>${d.level}</strong> · agents ${d.spawn_count}/${d.max_spawns}</span>`
          : html`<span>no active dispatch</span>`}
      </div>
      ${d.active && d.max_spawns > 0 ? html`<div class="exec-policy-bar"><div class="exec-policy-bar-fill" style=${'width:' + pct + '%'}></div></div>` : null}
    </div>
  `;
}
