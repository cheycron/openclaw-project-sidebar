import { build } from 'esbuild';
import { parseHTML } from 'linkedom';
import { performance } from 'node:perf_hooks';
const load = async path => { const b = await build({ entryPoints: [path], bundle: true, write: false, format: 'esm', platform: 'browser' }); return import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].text).toString('base64')); };
const { groupSessionsIntoProjects } = await load('src/model/grouping.ts');
const { ProjectSidebarView } = await load('src/ui/sidebar.ts');
const { window, document } = parseHTML('<html><body></body></html>');
Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, Event: window.Event, localStorage: { getItem() { return null; }, setItem() {} } });
const median = a => a.sort((a, b) => a - b)[Math.floor(a.length / 2)];
const measure = (fn, count = 11) => { const times = []; for (let k = 0; k < count; k++) { const start = performance.now(); fn(k); times.push(performance.now() - start); } return +median(times).toFixed(3); };
for (const n of [100, 1000]) {
  const sessions = Array.from({ length: n }, (_, i) => ({ key: `s${i}`, agentId: 'worker', projectId: `p${i % 10}`, label: `Session ${i}`, updatedAt: Date.now() }));
  const view = new ProjectSidebarView({ onSelectSession() {}, onCreateSession() {}, onRefresh: async () => {}, onMountNative() {} }); document.body.append(view.element);
  view.updateSessions(sessions, '');
  console.log(JSON.stringify({ n, groupMs: measure(() => groupSessionsIntoProjects(sessions)), metadataUpdateMs: measure(k => view.updateSessions(sessions.map(s => ({ ...s, totalTokens: k })), '')), selectionMs: measure(k => view.setSelectedKey(`s${k}`, 'worker')) }));
  view.dispose();
}
for (const n of [100, 500, 1000]) {
  const sessions = Array.from({ length: n }, (_, i) => ({ key: `c${i}`, agentId: 'worker', projectId: 'chain', ...(i ? { parentSessionKey: `c${i - 1}`, createdVia: 'spawn' } : {}) }));
  console.log(JSON.stringify({ chainDepth: n, groupMs: measure(() => groupSessionsIntoProjects(sessions), 5) }));
}
