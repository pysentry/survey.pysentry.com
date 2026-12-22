export const OTHER_MAX_LENGTH = 200;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class InvalidSubmission extends Error {
  constructor(message, question) {
    super(message);
    this.question = question;
  }
}

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

function cleanText(value, maxLength, question) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new InvalidSubmission("Invalid answer.", question);
  const text = value.trim();
  if (text.length > maxLength) {
    throw new InvalidSubmission(`Please keep this under ${maxLength} characters.`, question);
  }
  return text;
}

function checkKnown(ids, items, question) {
  if (!ids.every((id) => items.some((item) => item.id === id))) {
    throw new InvalidSubmission("Invalid answer.", question);
  }
}

function cleanAnswer(question, value) {
  const { id, type } = question;
  if (value === undefined || value === null) return null;

  if (type === "single") {
    checkKnown([value], question.options, id);
    return value;
  }

  if (type === "multi") {
    if (!Array.isArray(value)) throw new InvalidSubmission("Invalid answer.", id);
    const chosen = [...new Set(value)];
    checkKnown(chosen, question.options, id);
    if (question.max && chosen.length > question.max) {
      throw new InvalidSubmission(`Please pick at most ${question.max}.`, id);
    }
    const exclusive = question.options.some((option) => option.exclusive && chosen.includes(option.id));
    if (exclusive && chosen.length > 1) throw new InvalidSubmission("These answers contradict each other.", id);
    return chosen.length ? chosen : null;
  }

  if (type === "matrix") {
    if (!isObject(value)) throw new InvalidSubmission("Invalid answer.", id);
    checkKnown(Object.keys(value), question.rows, id);
    checkKnown(Object.values(value), question.columns, id);
    return Object.keys(value).length ? value : null;
  }

  return cleanText(value, question.maxLength, id) || null;
}

function cleanContact(question, value) {
  if (value === undefined || value === null) return null;
  if (!isObject(value)) throw new InvalidSubmission("Invalid answer.", question.id);

  const contact = {};
  for (const field of question.fields) {
    contact[field.id] =
      field.type === "checkbox"
        ? value[field.id] === true
        : cleanText(value[field.id], field.maxLength, question.id) || null;
  }
  if (contact.email && !EMAIL.test(contact.email)) {
    throw new InvalidSubmission("This email address looks incomplete.", question.id);
  }
  for (const field of question.fields) {
    if (contact[field.id] && field.needs && !contact[field.needs]) {
      const needed = question.fields.find((item) => item.id === field.needs);
      throw new InvalidSubmission(`Please fill in "${needed.text}", or clear the box that needs it.`, question.id);
    }
  }
  return contact.email || contact.company ? contact : null;
}

function isShown(question, answers) {
  return Object.entries(question.showIf ?? {}).every(([id, values]) => values.includes(answers[id]));
}

/** Returns only known, checked fields. Throws InvalidSubmission otherwise. */
export function validate(survey, body) {
  if (!isObject(body) || !isObject(body.answers)) throw new InvalidSubmission("Invalid submission.");
  if (body.version !== survey.version) {
    throw new InvalidSubmission("The survey has changed. Please reload the page.");
  }

  const answers = {};
  const other = {};
  let contact = null;

  for (const question of survey.questions) {
    // Someone may answer a question and then switch to a branch that hides it.
    if (!isShown(question, answers)) continue;

    if (question.type === "contact") {
      contact = cleanContact(question, body.contact);
      continue;
    }

    if (question.consent && body.answers[question.consent.id] === true) answers[question.consent.id] = true;

    const answer = cleanAnswer(question, body.answers[question.id]);
    if (answer !== null) answers[question.id] = answer;
    else if (question.required) throw new InvalidSubmission("Please answer this question.", question.id);

    // A follow-up field is always visible, so its text counts even without a chosen option.
    const inputOption = question.options?.find((option) => option.input);
    if (question.followUp || (inputOption && [answer].flat().includes(inputOption.id))) {
      const text = cleanText(body.other?.[question.id], OTHER_MAX_LENGTH, question.id);
      if (text) other[question.id] = text;
    }
  }

  if (!Object.keys(answers).length) throw new InvalidSubmission("Invalid submission.");
  return { answers, other, contact };
}
