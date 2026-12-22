const form = document.getElementById("form");
const button = document.getElementById("submit");
const formError = document.getElementById("form-error");
const progress = document.getElementById("progress");
const questions = [...form.querySelectorAll(".question")];
const shown = () => questions.filter((question) => !question.hidden);

const checked = (question) => [...question.querySelectorAll(".option label input:checked")];

function readAnswer(question) {
  const { id, type } = question.dataset;
  if (type === "single") return checked(question)[0]?.value;
  if (type === "multi") {
    const values = checked(question).map((input) => input.value);
    return values.length ? values : undefined;
  }
  if (type === "matrix") {
    const entries = [...question.querySelectorAll("input:checked")].map((input) => [
      input.name.slice(id.length + 1),
      input.value,
    ]);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return form.elements[id].value.trim() || undefined;
}

function readContact() {
  const fields = [...form.querySelectorAll('[name^="contact:"]')];
  return Object.fromEntries(
    fields.map((field) => [field.name.slice("contact:".length), field.type === "checkbox" ? field.checked : field.value]),
  );
}

function isAnswered(question) {
  if (question.dataset.type === "contact") {
    const { email, company } = readContact();
    return Boolean(email.trim() || company.trim());
  }
  return readAnswer(question) !== undefined;
}

function updateProgress() {
  progress.textContent = `${shown().filter(isAnswered).length} of ${shown().length} answered`;
}

function updateBranch() {
  for (const question of questions.filter((item) => item.dataset.showIf)) {
    const conditions = Object.entries(JSON.parse(question.dataset.showIf));
    question.hidden = !conditions.every(([id, values]) => values.includes(form.elements[id].value));
  }
}

function shuffleOptions(question) {
  const options = [...question.querySelectorAll(".option")];
  const last = options.find((option) => option.querySelector(".other"));
  const rest = options.filter((option) => option !== last);
  for (let index = rest.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [rest[index], rest[other]] = [rest[other], rest[index]];
  }
  options[0].before(...rest);
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function showQuestionError(question, message) {
  showError(question.querySelector(".error"), message);
  question.scrollIntoView();
  question.querySelector("input, textarea").focus({ preventScroll: true });
}

function applyLimits(question, input) {
  if (input.checked) {
    for (const other of checked(question)) {
      if (other !== input && ("exclusive" in input.dataset || "exclusive" in other.dataset)) other.checked = false;
    }
  }
  const max = Number(question.dataset.max);
  if (!max) return;
  const full = checked(question).length >= max;
  for (const box of question.querySelectorAll('input[type="checkbox"]')) box.disabled = full && !box.checked;
}

function refresh(event) {
  const question = event.target.closest(".question");
  if (!question) return;
  if (question.dataset.type === "multi" && event.target.type === "checkbox") applyLimits(question, event.target);
  showError(question.querySelector(".error"), "");
  if (question.dataset.type === "single") updateBranch();
  updateProgress();
}

form.addEventListener("input", refresh);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showError(formError, "");

  const missing = shown().filter((question) => "required" in question.dataset && !isAnswered(question));
  for (const question of missing) showError(question.querySelector(".error"), "Please answer this question.");
  if (missing.length) {
    showQuestionError(missing[0], "Please answer this question.");
    return;
  }

  const token = form.elements["cf-turnstile-response"]?.value;
  if (!token) {
    showError(formError, "The spam check is still running. Please try again in a few seconds.");
    return;
  }

  const answers = {};
  const other = {};
  for (const question of shown()) {
    const { id, type } = question.dataset;
    if (type === "contact") continue;
    answers[id] = readAnswer(question);
    const otherField = form.elements[`${id}:other`];
    if (otherField) other[id] = otherField.value;
  }
  answers.may_quote = form.elements.may_quote.checked;

  button.disabled = true;
  button.textContent = "Sending…";
  try {
    const response = await fetch("/api/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: form.dataset.version, answers, other, contact: readContact(), token }),
    });
    if (response.ok) {
      document.getElementById("survey").hidden = true;
      progress.textContent = "";
      const thanks = document.getElementById("thanks");
      thanks.hidden = false;
      window.scrollTo({ top: 0, behavior: "instant" });
      thanks.focus({ preventScroll: true });
      return;
    }
    const { error, question } = await response.json();
    const target = question && document.getElementById(`q-${question}`);
    if (target) showQuestionError(target, error);
    else showError(formError, error);
  } catch {
    showError(formError, "Your answers were not sent. Check your connection and try again.");
  }
  // A Turnstile token works once, so every retry needs a new one.
  window.turnstile?.reset();
  button.disabled = false;
  button.textContent = "Send answers";
});

for (const question of questions.filter((item) => "shuffle" in item.dataset)) shuffleOptions(question);

// Browsers may restore a half-filled form after a reload.
updateBranch();
for (const question of questions.filter((item) => item.dataset.max)) {
  applyLimits(question, question.querySelector("input"));
}
updateProgress();
