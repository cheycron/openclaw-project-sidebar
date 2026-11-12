import test from "node:test";
import assert from "node:assert/strict";
import { createTranslator } from "../src/i18n.ts";
import { dom, row, agents, makeView } from "./helpers/dom.ts";

test("plural keys pick one/other with Intl.PluralRules in English and Spanish", () => {
  const en = createTranslator("en");
  const es = createTranslator("es");
  assert.equal(en("project.sessionsCount", { count: 1 }), "1 session");
  assert.equal(en("project.sessionsCount", { count: 0 }), "0 sessions");
  assert.equal(en("project.sessionsCount", { count: 2 }), "2 sessions");
  assert.equal(es("project.sessionsCount", { count: 1 }), "1 sesión");
  assert.equal(es("project.sessionsCount", { count: 3 }), "3 sesiones");
  assert.equal(es("project.activeCount", { count: 1 }), "1 activa");
  assert.equal(es("project.activeCount", { count: 2 }), "2 activas");
  assert.equal(en("tasks.pruneTitleCount", { count: 1 }), "Clean 1 closed task");
  assert.equal(en("footer.pruneAllConfirm", { count: 2 }), "Clean 2 closed tasks?");
  assert.equal(es("footer.pruneAllConfirm", { count: 1 }), "¿Limpiar 1 tarea cerrada?");
});

test("footer stats agree in number with the project and session counts", () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ["en", { projectCount: 1, visible: [row("a")], hasMore: false }, "1 project · 1 session"],
    ["en", { projectCount: 2, visible: [row("a"), row("b")], hasMore: false }, "2 projects · 2 sessions"],
    ["en", { projectCount: 1, visible: [row("a")], totalCount: 10, hasMore: true }, "1 project · 1 of 10 sessions"],
    ["en", { projectCount: 1, visible: [row("a")], hasMore: true }, "1 project · 1+ sessions"],
    ["es", { projectCount: 1, visible: [row("a")], hasMore: false }, "1 proyecto · 1 sesión"],
    ["es", { projectCount: 3, visible: [row("a"), row("b")], totalCount: 2, hasMore: false }, "3 proyectos · 2 de 2 sesiones"],
  ];
  for (const [locale, input, expected] of cases) {
    dom();
    const view = makeView({ locale });
    view.updateSessions([row("seed")], "", agents);
    // Render the footer directly with the scenario's numbers.
    view.footer.renderStats(input);
    assert.equal(view.element.querySelector(".oc-footer-stats")!.textContent, expected, `${locale}: ${expected}`);
    view.dispose();
  }
});
