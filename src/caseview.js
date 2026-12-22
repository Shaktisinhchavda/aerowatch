import { h } from "./dom.js";
import { thumb } from "./frames.js";
import { incident } from "./incidents.js";
import { headline } from "./logbook.js";
import { clock } from "./agent.js";
import { engine } from "./provider.js";
import { answerNodes, ask } from "./chat.js";
export function review(a, r, run) {
  const data = incident(a, r);
  return {
    ...data,
    assessment: run.assessments?.[data.key],
    decision: run.decisions?.[data.key] || "Open",
  };
}
const states = ["Open", "Reviewed", "Escalated", "False alarm"];
export function alertCard(a, run, r, open, update) {
  const c = review(a, r, run);
  const head = h(
    "button",
    {
      class: "alertHead",
      type: "button",
      data: { frame: r.id, alert: a.alerts.indexOf(r) },
    },
    h("span", { class: "severity " + r.severity }, r.severity),
    h("b", {}, headline(a, r)),
    c.decision !== "Open" && h("span", { class: "decision" }, c.decision),
    h("time", {}, clock(r.t).slice(0, 7)),
  );
  const card = h("article", { class: "alert" + (open ? " open" : "") }, head);
  if (!open) return card;
  const names = c.frames.map((f, i) =>
    f.id === r.id ? "Alert" : i === 0 ? "Began" : "During",
  );
  card.append(
    h(
      "div",
      { class: "alertBody" },
      r.type !== "flight" &&
        h(
          "div",
          { class: "sequence" },
          c.frames.map((f, i) => {
            const canvas = h("canvas", { width: 320, height: 180 });
            const subject = f.boxes.find((b) => b.track === r.track);
            thumb(canvas, f.t, subject?.rect);
            return h(
              "button",
              {
                type: "button",
                data: { frame: f.id },
                title: f.note || f.description,
              },
              canvas,
              h("span", {}, names[i], h("time", {}, clock(f.t).slice(0, 7))),
            );
          }),
        ),
      h("p", {}, r.detail[0].toUpperCase() + r.detail.slice(1)),
      c.assessment &&
        h(
          "div",
          { class: "assessment" },
          h("b", {}, "Analyst's assessment"),
          h("p", {}, answerNodes(c.assessment.text, a, c.assessment.refs)),
        ),
      h("p", { class: "advice" }, h("b", {}, "Recommended: "), c.action),
      h(
        "div",
        { class: "alertActions" },
        h(
          "button",
          {
            type: "button",
            class: "investigate",
            disabled: !engine.ready,
            onclick: () =>
              ask(
                `Investigate the alert "${r.title}" at frame ${r.id}. What led up to it, and does it need action?`,
                (result) => {
                  (run.assessments ??= {})[c.key] = {
                    text: result.answer,
                    refs: result.refs,
                    model: result.model,
                  };
                  update();
                },
              ),
          },
          h("i", { "data-lucide": "sparkles" }),
          c.assessment ? "Investigate again" : "Investigate",
        ),
        h(
          "select",
          {
            "aria-label": "Alert status",
            onchange: (e) => {
              (run.decisions ??= {})[c.key] = e.target.value;
              update();
            },
          },
          states.map((s) => h("option", { selected: s === c.decision }, s)),
        ),
      ),
    ),
  );
  return card;
}
