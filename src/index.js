import survey from "../questions.json";
import { renderPage } from "./page.js";
import { InvalidSubmission, validate } from "./validate.js";

const MAX_BODY_BYTES = 64 * 1024;
const TURNSTILE = "https://challenges.cloudflare.com";

const SECURITY_HEADERS = {
  "Content-Security-Policy": [
    "default-src 'none'",
    `script-src 'self' ${TURNSTILE}`,
    `frame-src ${TURNSTILE}`,
    "style-src 'self' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
};

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function passedTurnstile(token, secret) {
  if (typeof token !== "string" || !token) return false;
  const response = await fetch(`${TURNSTILE}/turnstile/v0/siteverify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret, response: token }),
  });
  const result = await response.json();
  return result.success === true;
}

async function submit(request, env) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    return json({ error: "Invalid submission." }, 415);
  }
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) {
    return json({ error: "This submission is too large." }, 413);
  }
  const raw = await request.arrayBuffer();
  if (raw.byteLength > MAX_BODY_BYTES) return json({ error: "This submission is too large." }, 413);

  let body;
  let submission;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
    submission = validate(survey, body);
  } catch (error) {
    if (error instanceof InvalidSubmission) {
      return json({ error: error.message, question: error.question }, 400);
    }
    if (error instanceof SyntaxError) return json({ error: "Invalid submission." }, 400);
    throw error;
  }

  if (!(await passedTurnstile(body.token, env.TURNSTILE_SECRET))) {
    return json({ error: "The spam check did not pass. Please try again." }, 403);
  }

  const { answers, other, contact } = submission;
  const statements = [
    env.DB.prepare("INSERT INTO responses (day, version, answers, other) VALUES (?, ?, ?, ?)").bind(
      new Date().toISOString().slice(0, 10),
      survey.version,
      JSON.stringify(answers),
      JSON.stringify(other),
    ),
  ];
  if (contact) {
    statements.push(
      env.DB.prepare(
        "INSERT INTO contacts (email, company, may_name, may_call, may_letter) VALUES (?, ?, ?, ?, ?)",
      ).bind(
        contact.email,
        contact.company,
        Number(contact.may_name),
        Number(contact.may_call),
        Number(contact.may_letter),
      ),
    );
  }
  await env.DB.batch(statements);
  return json({ ok: true }, 201);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/submit") {
      if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
      try {
        return await submit(request, env);
      } catch (error) {
        console.error("submit failed:", error.message);
        return json({ error: "Your answers were not saved. Please try again in a minute." }, 500);
      }
    }

    if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
      return new Response(renderPage(survey, env.TURNSTILE_SITE_KEY), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=60",
          ...SECURITY_HEADERS,
        },
      });
    }

    return new Response("Not found", { status: 404 });
  },
};
