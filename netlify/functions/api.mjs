import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";
import "../../content-defaults.js";

const SESSION_COOKIE = "wedding_admin_session";
const SESSION_LIFETIME_SECONDS = 12 * 60 * 60;
const store = getStore("wedding-invitation");
const defaultContent = globalThis.WEDDING_DEFAULTS;

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers
    }
  });
}

function getPathname(request) {
  return new URL(request.url).pathname.replace(/^\/(?:\.netlify\/functions\/api|api)\/?/, "/");
}

async function readJson(request) {
  const body = await request.text();
  if (body.length > 64_000) throw new Error("Request is too large.");
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Request body must be a JSON object.");
    }
    return parsed;
  } catch {
    throw new Error("Request body must be a valid JSON object.");
  }
}

function sign(value) {
  const password = process.env.WEDDING_ADMIN_PASSWORD;
  if (!password) throw new Error("WEDDING_ADMIN_PASSWORD is not configured.");
  return createHmac("sha256", password).update(value).digest("base64url");
}

function equalStrings(left, right) {
  const leftHash = createHmac("sha256", "compare").update(left).digest();
  const rightHash = createHmac("sha256", "compare").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

function validSession(request) {
  if (!process.env.WEDDING_ADMIN_PASSWORD) return false;
  const cookie = request.headers.get("cookie") || "";
  const token = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  if (!token) return false;

  const [issuedAtText, signature] = token.split(".");
  const issuedAt = Number(issuedAtText);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(issuedAt) || issuedAt > now || now - issuedAt > SESSION_LIFETIME_SECONDS) {
    return false;
  }

  return equalStrings(sign(issuedAtText), signature || "");
}

function sessionCookie(request, clear = false) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const issuedAt = Math.floor(Date.now() / 1000);
  const value = clear ? "" : `${issuedAt}.${sign(String(issuedAt))}`;
  const maxAge = clear ? 0 : SESSION_LIFETIME_SECONDS;
  return `${SESSION_COOKIE}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function validateContent(value, template) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(template);
  if (Object.keys(value).length !== keys.length || keys.some((key) => !(key in value))) {
    return false;
  }
  return keys.every((key) => {
    if (typeof template[key] === "string") {
      return typeof value[key] === "string" && value[key].length <= 3_000;
    }
    return validateContent(value[key], template[key]);
  });
}

function cleanText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function handle(request) {
  const pathname = getPathname(request);
  if (pathname === "/content" && request.method === "GET") {
    return jsonResponse((await store.get("content", { type: "json" })) || defaultContent);
  }

  if (pathname === "/rsvp" && request.method === "POST") {
    const body = await readJson(request);
    if (cleanText(body.company, 200)) return jsonResponse({ error: "Unable to submit RSVP." }, 400);

    const name = cleanText(body.name, 120);
    const attendance = body.attendance;
    const guestCount = Number(body.guestCount);
    if (
      !name ||
      !["Joyfully accepts", "Regretfully declines"].includes(attendance) ||
      !Number.isInteger(guestCount) ||
      guestCount < 1 ||
      guestCount > 20
    ) {
      return jsonResponse({ error: "Please check your name, attendance, and guest count." }, 400);
    }

    const response = {
      id: randomUUID(),
      name,
      attendance,
      guestCount,
      contact: cleanText(body.contact, 200),
      guestNames: cleanText(body.guestNames, 2_000),
      message: cleanText(body.message, 2_000),
      submittedAt: new Date().toISOString()
    };
    await store.setJSON(`rsvp/${response.id}`, response);
    return jsonResponse({ message: "Thank you! Your RSVP has been received." }, 201);
  }

  if (pathname === "/login" && request.method === "POST") {
    const password = process.env.WEDDING_ADMIN_PASSWORD;
    if (!password) {
      return jsonResponse({ error: "The administrator password is not configured." }, 503);
    }
    const body = await readJson(request);
    if (typeof body.password !== "string" || !equalStrings(body.password, password)) {
      return jsonResponse({ error: "Incorrect password." }, 401);
    }
    return jsonResponse(
      { authenticated: true },
      200,
      { "set-cookie": sessionCookie(request) }
    );
  }

  if (pathname === "/logout" && request.method === "POST") {
    return jsonResponse(
      { authenticated: false },
      200,
      { "set-cookie": sessionCookie(request, true) }
    );
  }

  if (pathname.startsWith("/admin/") && !validSession(request)) {
    return jsonResponse({ error: "Please sign in to continue." }, 401);
  }

  if (pathname === "/admin/content" && request.method === "GET") {
    return jsonResponse((await store.get("content", { type: "json" })) || defaultContent);
  }

  if (pathname === "/admin/content" && request.method === "PUT") {
    const content = await readJson(request);
    if (
      !validateContent(content, defaultContent) ||
      !Number.isFinite(new Date(content.date?.countdown).getTime())
    ) {
      return jsonResponse({ error: "Some content fields are invalid or too long." }, 400);
    }
    await store.setJSON("content", content);
    return jsonResponse({ saved: true });
  }

  if (pathname === "/admin/responses" && request.method === "GET") {
    const blobs = [];
    for await (const page of store.list({ prefix: "rsvp/", paginate: true })) {
      blobs.push(...page.blobs);
    }
    const responses = await Promise.all(
      blobs.map(({ key }) => store.get(key, { type: "json" }))
    );
    responses.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    return jsonResponse(responses);
  }

  return jsonResponse({ error: "Not found." }, 404);
}

export default async (request) => {
  try {
    return await handle(request);
  } catch (error) {
    console.error("Wedding invitation API error:", error);
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const status = message.includes("Request body") || message.includes("Request is too large") ? 400 : 500;
    return jsonResponse({ error: status === 400 ? message : "The request could not be completed." }, status);
  }
};
