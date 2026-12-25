#!/usr/bin/env node
/**
 * scripts/shadow-fixture.cjs — builds a DISPOSABLE project with one real phase (three plans: 1.1 and 1.2 independent, 1.3
 * depends on both) for shadow-mode validation. Never touches an existing project. Usage: node scripts/shadow-fixture.cjs [dir]
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const task = (id, title, files, action, verify, done) => `<task id="${id}" type="auto">\n<title>${title}</title>\n<files>${files}</files>\n<action>${action}</action>\n<verify>\n  <automated>${verify}</automated>\n</verify>\n<done>${done}</done>\n</task>`;
function plan(id, deps, files, tasks, goal) {
  return ['---', `sprint: ${id}`, `plan: ${id}`, ...(deps.length ? ['depends_on:', ...deps.map((d) => `  - ${d}`)] : []), 'files_modified:', ...files.map((f) => `  - ${f}`), 'autonomous: true', 'must_haves:', `  truths: ["${goal}"]`, `  artifacts: ["${files[0]}"]`, '---', '', `## Sprint ${id}: ${goal}`, '', '<tasks>', tasks.join('\n'), '</tasks>', '', `<verification>node -e "require('./${files[0]}')"</verification>`, `<success_criteria>- ${goal}</success_criteria>`, ''].join('\n');
}

function build(dir) {
  const root = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-shadow-'));
  fs.mkdirSync(root, { recursive: true });
  const git = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 's@e.t'); git('config', 'user.name', 'S'); git('config', 'commit.gpgsign', 'false');
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"shadow-demo","version":"1.0.0","private":true}\n');
  fs.writeFileSync(path.join(root, 'README.md'), '# Shadow demo\n');
  git('add', '.'); git('commit', '-qm', 'chore: seed');
  const phase = path.join(root, '.planning', 'phases', '1-math-utils'); fs.mkdirSync(phase, { recursive: true });
  fs.writeFileSync(path.join(phase, '1.1-SPRINT.md'), plan('1.1', [], ['src/add.js'], [task('1.1.01', 'Create add()', 'src/add.js', 'Create src/add.js exporting function add(a, b) that returns a + b via module.exports.', `node -e "if(require('./src/add.js')(2,3)!==5)process.exit(1)"`, 'add(2,3) === 5')], 'add() exists and works'));
  fs.writeFileSync(path.join(phase, '1.2-SPRINT.md'), plan('1.2', [], ['src/mul.js'], [task('1.2.01', 'Create mul()', 'src/mul.js', 'Create src/mul.js exporting function mul(a, b) that returns a * b via module.exports.', `node -e "if(require('./src/mul.js')(2,3)!==6)process.exit(1)"`, 'mul(2,3) === 6')], 'mul() exists and works'));
  fs.writeFileSync(path.join(phase, '1.3-SPRINT.md'), plan('1.3', ['1.1', '1.2'], ['src/index.js'], [task('1.3.01', 'Create index', 'src/index.js', 'Create src/index.js that requires ./add and ./mul and exports { add, mul }.', `node -e "const m=require('./src/index.js');if(m.add(1,2)!==3||m.mul(2,2)!==4)process.exit(1)"`, 'index exports add and mul')], 'index exports both helpers'));
  fs.mkdirSync(path.join(root, '.planning'), { recursive: true });
  fs.writeFileSync(path.join(root, '.planning', 'ROADMAP.md'), '# Roadmap\n\n## Phase 1: Math utils\n\n**Goal:** add(), mul() and an index that exports both.\n\n**Status:** planned\n');
  fs.writeFileSync(path.join(root, '.planning', 'REQUIREMENTS.md'), '# Requirements\n\n- REQ-1: add(a, b) returns the sum.\n- REQ-2: mul(a, b) returns the product.\n- REQ-3: src/index.js exports both helpers.\n');
  git('add', '.'); git('commit', '-qm', 'chore: plan phase 1');
  return root;
}

/** After the framework install: register phase 1 in state.json the way /rcode-plan would (so project-status is `real`). */
function registerPhase(root) {
  const sp = path.join(root, '.rcode', 'state.json');
  const st = JSON.parse(fs.readFileSync(sp, 'utf8'));
  st.phases = [{ number: '1', id: '1', name: 'Math utils', status: 'planned', sprints: [] }];
  st.current_phase = '1';
  fs.writeFileSync(sp, JSON.stringify(st, null, 2) + '\n');
}
module.exports = { build, registerPhase };
if (require.main === module) console.log(build(process.argv[2]));
