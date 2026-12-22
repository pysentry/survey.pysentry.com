import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderPage } from "../src/page.js";
import { InvalidSubmission, validate } from "../src/validate.js";

const survey = JSON.parse(readFileSync(new URL("../questions.json", import.meta.url), "utf8"));

const body = ({ answers, ...rest } = {}) => ({
  version: survey.version,
  answers: { usage: "regular", formats: ["uv_lock"], next: ["licenses"], ...answers },
  ...rest,
});

const rejects = (input, question) =>
  assert.throws(
    () => validate(survey, input),
    (error) => error instanceof InvalidSubmission && error.question === question,
  );

test("questions.json is consistent", () => {
  const ids = survey.questions.flatMap((question) => [question.id, question.consent?.id ?? []].flat());
  assert.equal(new Set(ids).size, ids.length);

  survey.questions.forEach((question, index) => {
    for (const items of [question.options, question.rows, question.columns, question.fields]) {
      if (items) assert.equal(new Set(items.map((item) => item.id)).size, items.length, question.id);
    }
    // Free text is stored under the question id, so a question can have only one such field.
    const inputs = (question.options ?? []).filter((option) => option.input).length;
    assert.ok(inputs + (question.followUp ? 1 : 0) <= 1, question.id);

    for (const [id, values] of Object.entries(question.showIf ?? {})) {
      const source = survey.questions.slice(0, index).find((item) => item.id === id);
      assert.ok(source?.required && source.type === "single", question.id);
      for (const value of values) assert.ok(source.options.some((option) => option.id === value), value);
    }
    for (const field of question.fields ?? []) {
      if (field.needs) assert.ok(question.fields.some((item) => item.id === field.needs), field.id);
    }
  });
});

test("each branch has the agreed number of questions", () => {
  const count = (usage) =>
    survey.questions.filter((question) => !question.showIf || question.showIf.usage.includes(usage)).length;
  assert.deepEqual(
    ["regular", "sometimes", "trying", "stopped", "not_yet"].map(count),
    [15, 15, 15, 12, 10],
  );
});

test("accepts the required answers alone", () => {
  assert.deepEqual(validate(survey, body()), { answers: body().answers, other: {}, contact: null });
});

test("requires each required question", () => {
  for (const question of survey.questions.filter((item) => item.required)) {
    rejects(body({ answers: { [question.id]: undefined } }), question.id);
  }
  rejects(body({ answers: { formats: [] } }), "formats");
});

test("drops answers from branches the person does not see", () => {
  const everything = { fail_on: "high", stopped: ["bugs"], barrier: ["new"], where: ["local"], without: "very" };
  const kept = (usage) => {
    const result = validate(survey, body({ answers: { ...everything, usage }, other: { without: "pip-audit" } }));
    return [Object.keys(result.answers).filter((id) => id in everything), Object.keys(result.other)];
  };
  assert.deepEqual(kept("regular"), [["where", "fail_on", "without"], ["without"]]);
  assert.deepEqual(kept("stopped"), [["where", "stopped"], []]);
  assert.deepEqual(kept("not_yet"), [["barrier"], []]);
});

test("rejects unknown options, rows and columns", () => {
  rejects(body({ answers: { usage: "nope" } }), "usage");
  rejects(body({ answers: { usage: ["regular"] } }), "usage");
  rejects(body({ answers: { formats: ["uv_lock", { a: 1 }] } }), "formats");
  rejects(body({ answers: { features: { nope: "use" } } }), "features");
  rejects(body({ answers: { features: { config: "nope" } } }), "features");
});

test("enforces the maximum and exclusive options", () => {
  rejects(body({ answers: { next: ["malware", "licenses", "sbom", "conda"] } }), "next");
  rejects(body({ answers: { other_tools: ["none", "pip_audit"] } }), "other_tools");
  rejects(body({ answers: { agents: ["keep_out", "no_agent"] } }), "agents");
});

test("drops unknown questions and free text without its option", () => {
  const result = validate(survey, body({ answers: { extra: "x" }, other: { formats: "hatch.lock", next: "y" } }));
  assert.equal("extra" in result.answers, false);
  assert.deepEqual(result.other, {});
});

test("keeps free text for a chosen option and limits its length", () => {
  const answers = { formats: ["other"] };
  assert.deepEqual(validate(survey, body({ answers, other: { formats: " hatch.lock " } })).other, {
    formats: "hatch.lock",
  });
  rejects(body({ answers, other: { formats: "x".repeat(201) } }), "formats");
  rejects(body({ answers: { comment: "x".repeat(4001) } }), "comment");
});

test("keeps a follow-up text without a chosen option", () => {
  const result = validate(survey, body({ other: { without: "pip-audit" } }));
  assert.equal("without" in result.answers, false);
  assert.deepEqual(result.other, { without: "pip-audit" });
});

test("stores permission to quote with the answers, only when given", () => {
  assert.equal(validate(survey, body({ answers: { may_quote: true } })).answers.may_quote, true);
  for (const value of [false, "true", 1]) {
    assert.equal("may_quote" in validate(survey, body({ answers: { may_quote: value } })).answers, false);
  }
});

test("keeps contact details out of the answers", () => {
  const contact = { email: "a@example.com", company: "", may_call: true };
  const result = validate(survey, body({ contact }));
  assert.deepEqual(result.contact, {
    email: "a@example.com",
    company: null,
    may_name: false,
    may_call: true,
    may_letter: false,
  });
  assert.equal(JSON.stringify(result.answers).includes("example.com"), false);
});

test("asks for the detail a contact permission needs", () => {
  rejects(body({ contact: { email: "not-an-email" } }), "contact");
  rejects(body({ contact: { may_call: true } }), "contact");
  rejects(body({ contact: { company: "Example", may_letter: true } }), "contact");
  rejects(body({ contact: { email: "a@example.com", may_name: true } }), "contact");
});

test("rejects malformed bodies and an outdated survey", () => {
  for (const input of [null, [], "x", {}, { version: survey.version, answers: [] }]) rejects(input, undefined);
  rejects({ ...body(), version: "old" }, undefined);
});

test("the page shows every question and escapes text", () => {
  const html = renderPage(survey, '"><script>');
  for (const question of survey.questions) assert.ok(html.includes(`id="q-${question.id}"`));
  assert.equal(html.includes('"><script>"'), false);
});
