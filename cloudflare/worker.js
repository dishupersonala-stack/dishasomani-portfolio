const ALLOWED_ORIGIN = "https://dishupersonala-stack.github.io";
const MAX_ITERATIONS = 100000;
const DEFAULT_ITERATIONS = 10000;
const SESSION_SECONDS = 8 * 60 * 60;
const MAX_CONTENT_BYTES = 500000;

function targetIterations(env) {
  const n = Number(env.PBKDF2_ITERATIONS);
  return Number.isInteger(n) && n >= 1000 && n <= MAX_ITERATIONS ? n : DEFAULT_ITERATIONS;
}
function isAllowedOrigin(origin) {
  return !origin || origin.trim().replace(/\/+$/, "").toLowerCase() === ALLOWED_ORIGIN;
}
function corsHeaders(origin) {
  const h = {
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Setup-Key, Authorization",
    "Vary": "Origin"
  };
  if (origin) h["Access-Control-Allow-Origin"] = ALLOWED_ORIGIN;
  return h;
}
function json(data, status = 200, origin = "", extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store", ...extraHeaders }
  });
}
function toHex(buffer) {
  return [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function hash(value) {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
async function passwordHash(password, salt, iterations = DEFAULT_ITERATIONS) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations, hash: "SHA-256"
  }, key, 256);
  return toHex(bits);
}
function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
function parseStored(stored) {
  const p = String(stored || "").split(":");
  if (p.length === 3) {
    const iterations = Number(p[0]);
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) return null;
    return { iterations, salt: p[1], digest: p[2] };
  }
  if (p.length === 2) return { iterations: 10000, salt: p[0], digest: p[1] };
  return null;
}
function getCookie(request, name) {
  const found = (request.headers.get("Cookie") || "").split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return found ? found.slice(name.length + 1) : null;
}
function sessionCookie(value, maxAge) {
  return `portfolio_session=${value}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${maxAge}`;
}
async function readJson(request) {
  try { const b = await request.json(); return b && typeof b === "object" ? b : null; }
  catch { return null; }
}
let schemaReady = null;
function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS admins (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'main_admin',
        is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, admin_id TEXT NOT NULL, expires_at TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS portfolio_content (
        id INTEGER PRIMARY KEY CHECK (id = 1), content_json TEXT NOT NULL,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS analytics_daily (
        day TEXT NOT NULL, section TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(day, section))`),
      db.prepare(`CREATE TABLE IF NOT EXISTS portfolio_media (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, data_url TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP)`)
    ]).catch(err => { schemaReady = null; throw err; });
  }
  return schemaReady;
}
async function currentAdmin(request, db) {
  const auth = request.headers.get("Authorization") || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const token = bearer || getCookie(request, "portfolio_session");
  if (!token) return null;
  return db.prepare(`SELECT admins.id, admins.name, admins.email, admins.role
    FROM sessions JOIN admins ON admins.id = sessions.admin_id
    WHERE sessions.id = ? AND sessions.expires_at > ? AND admins.is_active = 1`)
    .bind(await hash(token), new Date().toISOString()).first();
}
function validContent(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !value.profile || typeof value.profile !== "object") return false;
  try { return new TextEncoder().encode(JSON.stringify(value)).length <= MAX_CONTENT_BYTES; }
  catch { return false; }
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!isAllowedOrigin(origin)) return new Response("Forbidden", { status: 403 });
    const url = new URL(request.url), path = url.pathname, method = request.method;
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (path === "/" && method === "GET") {
      return json({ success: true, service: "Disha Portfolio Admin API", status: "online",
        endpoints: ["/api/setup", "/api/login", "/api/me", "/api/logout", "/api/content", "/api/media", "/api/track", "/api/analytics"] }, 200, origin);
    }
    if (!env.PORTFOLIO_DB) return json({ error: "Database binding missing" }, 500, origin);
    const db = env.PORTFOLIO_DB;
    try {
      await ensureSchema(db);

      if (path === "/api/setup" && method === "POST") {
        const supplied = request.headers.get("X-Setup-Key") || "";
        if (!env.BOOTSTRAP_SECRET || !safeEqual(supplied, env.BOOTSTRAP_SECRET)) return json({ error: "Setup not authorized" }, 403, origin);
        const body = await readJson(request);
        if (!body) return json({ error: "Invalid request body" }, 400, origin);
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";
        if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12)
          return json({ error: "Enter a valid name and email, and a password of at least 12 characters" }, 400, origin);
        const id = crypto.randomUUID(), salt = crypto.randomUUID(), iterations = targetIterations(env);
        const digest = await passwordHash(password, salt, iterations);
        const result = await db.prepare(`INSERT INTO admins (id,name,email,password_hash,role)
          SELECT ?,?,?,?,'main_admin' WHERE NOT EXISTS (SELECT 1 FROM admins)`)
          .bind(id, name, email, `${iterations}:${salt}:${digest}`).run();
        if (!result.meta || result.meta.changes === 0) return json({ error: "Initial admin already exists" }, 409, origin);
        return json({ success: true, message: "Main admin created" }, 201, origin);
      }

      if (path === "/api/login" && method === "POST") {
        const body = await readJson(request);
        if (!body) return json({ error: "Invalid request body" }, 400, origin);
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";
        const invalid = () => json({ error: "Invalid email or password" }, 401, origin);
        if (!email || !password) return invalid();
        const admin = await db.prepare("SELECT * FROM admins WHERE email = ? AND is_active = 1").bind(email).first();
        if (!admin) return invalid();
        const parsed = parseStored(admin.password_hash);
        if (!parsed) return invalid();
        const supplied = await passwordHash(password, parsed.salt, parsed.iterations);
        if (!safeEqual(supplied, parsed.digest)) return invalid();
        const target = targetIterations(env);
        if (parsed.iterations < target) {
          const salt = crypto.randomUUID(), digest = await passwordHash(password, salt, target);
          await db.prepare("UPDATE admins SET password_hash = ? WHERE id = ?").bind(`${target}:${salt}:${digest}`, admin.id).run();
        }
        const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
        const tokenHash = await hash(token), expires = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
        await db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(new Date().toISOString()).run();
        await db.prepare("INSERT INTO sessions (id,admin_id,expires_at) VALUES (?,?,?)").bind(tokenHash, admin.id, expires).run();
        return json({ success: true, token, user: { id: admin.id, name: admin.name, email: admin.email, role: admin.role } },
          200, origin, { "Set-Cookie": sessionCookie(token, SESSION_SECONDS) });
      }

      if (path === "/api/me" && method === "GET") {
        const user = await currentAdmin(request, db);
        return user ? json({ user }, 200, origin) : json({ user: null }, 401, origin);
      }

      if (path === "/api/logout" && method === "POST") {
        const auth = request.headers.get("Authorization") || "";
        const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
        const token = bearer || getCookie(request, "portfolio_session");
        if (token) await db.prepare("DELETE FROM sessions WHERE id = ?").bind(await hash(token)).run();
        return json({ success: true }, 200, origin, { "Set-Cookie": sessionCookie("", 0) });
      }

      if (path === "/api/media" && method === "GET") {
        const user = await currentAdmin(request, db);
        if (!user) return json({ error: "Please sign in to manage images" }, 401, origin);
        const rows = await db.prepare("SELECT id,name,mime,created_at FROM portfolio_media ORDER BY created_at DESC LIMIT 100").all();
        return json({ media: rows.results || [] }, 200, origin);
      }

      if (path === "/api/media" && method === "POST") {
        const user = await currentAdmin(request, db);
        if (!user) return json({ error: "Please sign in to upload images" }, 401, origin);
        const body = await readJson(request);
        const name = typeof body?.name === "string" ? body.name.trim().slice(0,120) : "Portfolio image";
        const mime = typeof body?.mime === "string" ? body.mime.toLowerCase() : "";
        const dataUrl = typeof body?.dataUrl === "string" ? body.dataUrl : "";
        if (!["image/webp","image/jpeg","image/png"].includes(mime) || !dataUrl.startsWith("data:"+mime+";base64,") || dataUrl.length > 650000)
          return json({ error: "Image must be JPG, PNG or WebP and smaller than 480 KB after compression." }, 400, origin);
        const id = crypto.randomUUID();
        await db.prepare("INSERT INTO portfolio_media (id,name,mime,data_url) VALUES (?,?,?,?)").bind(id,name || "Portfolio image",mime,dataUrl).run();
        return json({ success:true, id, name, mime, url: new URL("/api/media/"+id, request.url).toString() }, 201, origin);
      }

      const mediaMatch = path.match(/^\\/api\\/media\\/([a-f0-9-]{36})$/i);
      if (mediaMatch && method === "GET") {
        const row = await db.prepare("SELECT mime,data_url FROM portfolio_media WHERE id = ?").bind(mediaMatch[1]).first();
        if (!row) return new Response("Not found", { status:404, headers:corsHeaders(origin) });
        const base64 = row.data_url.split(",")[1] || "";
        const binary = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        return new Response(binary, { status:200, headers:{...corsHeaders(origin),"Content-Type":row.mime,"Cache-Control":"public, max-age=86400","X-Content-Type-Options":"nosniff"} });
      }

      if (mediaMatch && method === "DELETE") {
        const user = await currentAdmin(request, db);
        if (!user) return json({ error:"Please sign in to delete images" },401,origin);
        await db.prepare("DELETE FROM portfolio_media WHERE id = ?").bind(mediaMatch[1]).run();
        return json({ success:true },200,origin);
      }

      if (path === "/api/content" && method === "GET") {
        const row = await db.prepare("SELECT content_json, updated_at FROM portfolio_content WHERE id = 1").first();
        if (!row) return json({ content: null, initialized: false }, 200, origin);
        let content;
        try { content = JSON.parse(row.content_json); } catch { return json({ error: "Stored content is invalid" }, 500, origin); }
        return json({ content, initialized: true, updatedAt: row.updated_at }, 200, origin);
      }

      if (path === "/api/content" && method === "PUT") {
        const user = await currentAdmin(request, db);
        if (!user) return json({ error: "Please sign in again" }, 401, origin);
        const body = await readJson(request);
        if (!body || !validContent(body.content)) return json({ error: "Content is invalid or exceeds the 500 KB limit" }, 400, origin);
        const serialized = JSON.stringify(body.content);
        await db.prepare(`INSERT INTO portfolio_content (id,content_json,updated_at) VALUES (1,?,CURRENT_TIMESTAMP)
          ON CONFLICT(id) DO UPDATE SET content_json=excluded.content_json, updated_at=CURRENT_TIMESTAMP`).bind(serialized).run();
        return json({ success: true, message: "Portfolio content saved" }, 200, origin);
      }

      if (path === "/api/track" && method === "POST") {
        const body = await readJson(request);
        const section = typeof body?.section === "string" ? body.section.replace(/[^a-z0-9_-]/gi, "").slice(0,40) : "page";
        const day = new Date().toISOString().slice(0,10);
        await db.prepare(`INSERT INTO analytics_daily (day,section,views) VALUES (?,?,1)
          ON CONFLICT(day,section) DO UPDATE SET views=views+1`).bind(day, section || "page").run();
        return json({ success: true }, 200, origin);
      }

      if (path === "/api/analytics" && method === "GET") {
        const user = await currentAdmin(request, db);
        if (!user) return json({ error: "Please sign in again" }, 401, origin);
        const rows = await db.prepare(`SELECT day,section,views FROM analytics_daily
          WHERE day >= date('now','-29 days') ORDER BY day DESC, views DESC`).all();
        const total = (rows.results || []).reduce((sum, r) => sum + r.views, 0);
        return json({ totalViews30Days: total, daily: rows.results || [] }, 200, origin);
      }

      return json({ error: "Not found" }, 404, origin);
    } catch (error) {
      console.error("Worker error:", error?.name, error?.message);
      return json({ error: "Server error" }, 500, origin);
    }
  }
};