import { OTHER_MAX_LENGTH } from "./validate.js";

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escape = (text) => String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);

function renderOptions(question) {
  const inputType = question.type === "single" ? "radio" : "checkbox";
  return question.options
    .map((option) => {
      const exclusive = option.exclusive ? " data-exclusive" : "";
      const other = option.input
        ? `<input class="field other" type="text" name="${question.id}:other" maxlength="${OTHER_MAX_LENGTH}" aria-label="${escape(option.text)}: details" placeholder="Tell me more (optional)">`
        : "";
      return `<div class="option">
            <label><input type="${inputType}" name="${question.id}" value="${option.id}"${exclusive}><span>${escape(option.text)}</span></label>
            ${other}
          </div>`;
    })
    .join("\n          ");
}

function renderMatrix(question) {
  return question.rows
    .map((row) => {
      const rowId = `r-${question.id}-${row.id}`;
      const cells = question.columns
        .map(
          (column) =>
            `<label><input type="radio" name="${question.id}:${row.id}" value="${column.id}"><span>${escape(column.text)}</span></label>`,
        )
        .join("");
      return `<div class="matrix-row" role="radiogroup" aria-labelledby="${rowId}">
            <span id="${rowId}">${escape(row.text)}</span>
            <div class="segments">${cells}</div>
          </div>`;
    })
    .join("\n          ");
}

const renderCheckbox = (name, text) =>
  `<div class="option"><label><input type="checkbox" name="${name}"><span>${escape(text)}</span></label></div>`;

function renderFollowUp(question) {
  if (!question.followUp) return "";
  return `
          <label class="text-field follow-up"><span>${escape(question.followUp)}</span><input class="field" type="text" name="${question.id}:other" maxlength="${OTHER_MAX_LENGTH}"></label>`;
}

function renderContact(question) {
  return question.fields
    .map((field) =>
      field.type === "checkbox"
        ? renderCheckbox(`contact:${field.id}`, field.text)
        : `<label class="text-field"><span>${escape(field.text)}</span><input class="field" type="${field.type}" name="contact:${field.id}" maxlength="${field.maxLength}" autocomplete="${field.type === "email" ? "email" : "organization"}"></label>`,
    )
    .join("\n          ");
}

function renderBody(question) {
  switch (question.type) {
    case "single":
    case "multi":
      return renderOptions(question) + renderFollowUp(question);
    case "matrix":
      return renderMatrix(question);
    case "contact":
      return renderContact(question);
    case "text":
      return `<textarea class="field" name="${question.id}" rows="5" maxlength="${question.maxLength}" aria-labelledby="t-${question.id}"></textarea>
          ${question.consent ? renderCheckbox(question.consent.id, question.consent.text) : ""}`;
    default:
      throw new Error(`Unknown question type: ${question.type}`);
  }
}

function renderQuestion(question) {
  const hint = [question.note, question.type === "multi" && !question.max && "Pick all that apply."]
    .filter(Boolean)
    .join(" ");
  const attributes = [
    question.max && `data-max="${question.max}"`,
    question.required && "data-required",
    question.shuffle && "data-shuffle",
    // The script shows these once the answer they depend on is chosen.
    question.showIf && `data-show-if="${escape(JSON.stringify(question.showIf))}" hidden`,
  ]
    .filter(Boolean)
    .map((attribute) => ` ${attribute}`)
    .join("");
  return `
        <fieldset class="question" id="q-${question.id}" data-id="${question.id}" data-type="${question.type}"${attributes}>
          <legend>
            <span class="number"></span>
            <span id="t-${question.id}">${escape(question.text)}${question.required ? ' <span class="required">Required</span>' : ""}</span>
          </legend>
          ${hint ? `<p class="hint">${escape(hint)}</p>` : ""}
          ${renderBody(question)}
          <p class="error" role="alert" hidden></p>
        </fieldset>`;
}

export function renderPage(survey, siteKey) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(survey.title)}</title>
  <meta name="description" content="${escape(survey.intro)}">
  <meta property="og:title" content="${escape(survey.title)}">
  <meta property="og:description" content="${escape(survey.intro)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="https://survey.pysentry.com/">
  <meta property="og:image" content="https://pysentry.com/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="canonical" href="https://survey.pysentry.com/">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap">
  <link rel="stylesheet" href="/style.css">
  <script src="/app.js" type="module"></script>
  <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
</head>
<body>
  <header>
    <div class="container bar">
      <a href="https://pysentry.com" class="wordmark"><img src="/logo.svg" width="24" height="24" alt=""><span>PySentry</span></a>
      <span class="progress" id="progress"></span>
    </div>
  </header>

  <main class="container">
    <div id="survey">
      <div class="intro">
        <h1>${escape(survey.title)}</h1>
        <p>${escape(survey.intro)}</p>
        <noscript><p class="error">This form needs JavaScript to send your answers.</p></noscript>
      </div>

      <form id="form" data-version="${escape(survey.version)}" novalidate>${survey.questions.map(renderQuestion).join("")}

        <div class="submit">
          <div class="cf-turnstile" data-sitekey="${escape(siteKey)}" data-theme="light"></div>
          <button type="submit" id="submit">Send answers</button>
          <p class="error" id="form-error" role="alert" hidden></p>
        </div>
      </form>
    </div>

    <div class="intro" id="thanks" tabindex="-1" hidden>
      <h1>Thank you</h1>
      <p>Your answers are saved. If something comes to mind later, open an issue on GitHub.</p>
      <p class="links"><a href="https://github.com/nyudenkov/pysentry/issues">Issues</a><a href="https://docs.pysentry.com">Documentation</a></p>
    </div>
  </main>

  <footer>
    <div class="container footer-row">
      <span class="footer-copy">© 2026 PySentry</span>
      <a href="https://github.com/nyudenkov/pysentry">GitHub</a>
    </div>
  </footer>
</body>
</html>
`;
}
