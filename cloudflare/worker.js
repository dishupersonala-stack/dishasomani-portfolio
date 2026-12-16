const ALLOWED_ORIGIN = "https://dishupersonala-stack.github.io";
const MAX_ITERATIONS = 100000;
const DEFAULT_ITERATIONS = 10000;
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const READER_SESSION_SECONDS = 180 * 24 * 60 * 60;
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
        created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS contact_messages (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS readers (
        id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS reader_sessions (
        token_hash TEXT PRIMARY KEY, reader_id TEXT NOT NULL, expires_at TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS feed_posts (
        id TEXT PRIMARY KEY, reader_id TEXT NOT NULL, body TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'published', created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS feed_comments (
        id TEXT PRIMARY KEY, post_id TEXT NOT NULL, reader_id TEXT NOT NULL,
        body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS feed_likes (
        post_id TEXT NOT NULL, reader_id TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(post_id,reader_id))`),
      db.prepare(`CREATE TABLE IF NOT EXISTS feed_reports (
        id TEXT PRIMARY KEY, target_type TEXT NOT NULL, target_id TEXT NOT NULL,
        reader_id TEXT, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS article_requests (
        id TEXT PRIMARY KEY, reader_id TEXT NOT NULL, title TEXT NOT NULL,
        pitch TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
        admin_note TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS community_rate_limits (
        rate_key TEXT NOT NULL, action TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS reader_consents (
        reader_id TEXT NOT NULL, policy_version TEXT NOT NULL, accepted_at TEXT DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(reader_id,policy_version))`)
    ]).catch(err => { schemaReady = null; throw err; });
  }
  return schemaReady;
}
async function currentAdmin(request, db) {
  const auth = request.headers.get("Authorization") || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const token = bearer || getCookie(request, "portfolio_session");
  if (!token) return null;
  const tokenHash = await hash(token);
  const admin = await db.prepare(`SELECT admins.id, admins.name, admins.email, admins.role
    FROM sessions JOIN admins ON admins.id = sessions.admin_id
    WHERE sessions.id = ? AND sessions.expires_at > ? AND admins.is_active = 1`)
    .bind(tokenHash, new Date().toISOString()).first();
  if (admin) await db.prepare("UPDATE sessions SET expires_at=? WHERE id=?")
    .bind(new Date(Date.now() + SESSION_SECONDS * 1000).toISOString(), tokenHash).run();
  return admin;
}
async function verifyGoogleCredential(env, credential) {
  if (!env.GOOGLE_CLIENT_ID || typeof credential !== "string" || credential.length > 10000) return null;
  try {
    const response = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential));
    if (!response.ok) return null;
    const data = await response.json();
    if (data.aud !== env.GOOGLE_CLIENT_ID || data.email_verified !== "true" ||
        !data.sub || !data.email || data.email.includes(" ") || !data.email.includes("@") || !data.email.split("@")[1].includes(".")) return null;
    if (data.iss && !["accounts.google.com","https://accounts.google.com"].includes(data.iss)) return null;
    return { sub: data.sub, email: data.email.toLowerCase(), name: data.name || data.given_name || data.email.split("@")[0], picture: data.picture || "" };
  } catch { return null; }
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
        endpoints: ["/api/setup", "/api/login", "/api/me", "/api/logout", "/api/content", "/api/media", "/api/track", "/api/analytics", "/api/reader/session", "/api/reader/me", "/api/reader/logout", "/api/feed", "/api/feed/posts", "/api/feed/posts/:id/comments", "/api/feed/posts/:id/like", "/api/admin/feed/posts", "/api/feed/report", "/api/articles/request", "/api/admin/community"] }, 200, origin);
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

      if (path === "/api/auth/config" && method === "GET") {
        return json({ googleClientId: env.GOOGLE_CLIENT_ID || "" }, 200, origin);
      }

      if (path === "/api/auth/google" && method === "POST") {
        const body = await readJson(request);
        const identity = await verifyGoogleCredential(env, body?.credential);
        if (!identity) return json({ error: "Google sign-in could not be verified. Please try again." }, 401, origin);
        const admin = await db.prepare("SELECT id,name,email,role FROM admins WHERE email=? AND is_active=1").bind(identity.email).first();
        if (!admin) return json({ error: "This Google account is not authorised as the portfolio owner." }, 403, origin);
        const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
        const expires = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
        await db.prepare("DELETE FROM sessions WHERE expires_at<=?").bind(new Date().toISOString()).run();
        await db.prepare("INSERT INTO sessions(id,admin_id,expires_at) VALUES(?,?,?)").bind(await hash(token),admin.id,expires).run();
        return json({success:true,token,user:admin},200,origin,{"Set-Cookie":sessionCookie(token,SESSION_SECONDS)});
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

      const mediaMatch = path.match(/^\/api\/media\/([a-f0-9-]{36})$/i);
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


      // Reader identity is intentionally password-free and OTP-free. Email is not verified.
      async function currentReader(req) {
        const auth = req.headers.get("Authorization") || "";
        const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
        const token = bearer || getCookie(req, "portfolio_reader");
        if (!token) return null;
        return db.prepare(`SELECT readers.id, readers.email, readers.display_name
          FROM reader_sessions JOIN readers ON readers.id=reader_sessions.reader_id
          WHERE reader_sessions.token_hash=? AND reader_sessions.expires_at>?`)
          .bind(await hash(token),new Date().toISOString()).first();
      }
      async function rateLimit(key, action, max, windowMinutes) {
        await db.prepare("DELETE FROM community_rate_limits WHERE created_at < datetime('now','-1 day')").run();
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rateKey = await hash(String(key) + ":" + ip);
        const row=await db.prepare("SELECT COUNT(*) AS n FROM community_rate_limits WHERE rate_key=? AND action=? AND created_at>datetime('now',?)")
          .bind(rateKey,action,"-"+windowMinutes+" minutes").first();
        if ((row?.n||0)>=max) return false;
        await db.prepare("INSERT INTO community_rate_limits(rate_key,action) VALUES(?,?)").bind(rateKey,action).run();
        return true;
      }
      if (path === "/api/reader/google" && method === "POST") {
        const body = await readJson(request);
        const identity = await verifyGoogleCredential(env, body?.credential);
        if (!identity) return json({error:"Google sign-in could not be verified. Please try again."},401,origin);
        if (body.acceptedTerms !== true) return json({error:"Please agree to the Terms & Conditions and Privacy Policy to continue."},400,origin);
        if (!(await rateLimit("reader-google-global","reader-google-global",15,60))) return json({error:"Too many sign-in attempts. Please try again later."},429,origin);
        await db.prepare("INSERT INTO readers(id,email,display_name) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET display_name=excluded.display_name")
          .bind(crypto.randomUUID(),identity.email,identity.name.slice(0,60)).run();
        const reader=await db.prepare("SELECT id,email,display_name FROM readers WHERE email=?").bind(identity.email).first();
        await db.prepare("INSERT OR IGNORE INTO reader_consents(reader_id,policy_version) VALUES(?,?)").bind(reader.id,"2026-12-17").run();
        await db.prepare("DELETE FROM reader_sessions WHERE expires_at<=?").bind(new Date().toISOString()).run();
        const token=toHex(crypto.getRandomValues(new Uint8Array(32)));
        const expires=new Date(Date.now()+READER_SESSION_SECONDS*1000).toISOString();
        await db.prepare("INSERT INTO reader_sessions(token_hash,reader_id,expires_at) VALUES(?,?,?)").bind(await hash(token),reader.id,expires).run();
        return json({success:true,token,reader,verified:true},200,origin,{"Set-Cookie":"portfolio_reader="+token+"; HttpOnly; Secure; SameSite=None; Path=/; Max-Age="+READER_SESSION_SECONDS});
      }

      if (path === "/api/auth/config" && method === "GET") {
        return json({ googleClientId: env.GOOGLE_CLIENT_ID || "" }, 200, origin);
      }
      if (path === "/api/reader/google" && method === "POST") {
        if (!env.GOOGLE_CLIENT_ID) return json({error:"Google sign-in is not configured yet."},503,origin);
        const body=await readJson(request);
        const credential=typeof body?.credential==="string"?body.credential:"";
        if (!credential || credential.length>10000) return json({error:"Google credential is missing or invalid."},400,origin);
        const verify=await fetch("https://oauth2.googleapis.com/tokeninfo?id_token="+encodeURIComponent(credential));
        if(!verify.ok) return json({error:"Google could not verify this sign-in. Please try again."},401,origin);
        const claims=await verify.json();
        const issuerOk=claims.iss==="https://accounts.google.com"||claims.iss==="accounts.google.com";
        if(!issuerOk||claims.aud!==env.GOOGLE_CLIENT_ID||claims.email_verified!=="true"||Number(claims.exp)<=Math.floor(Date.now()/1000)||!claims.email)
          return json({error:"Your Google sign-in could not be verified for this website."},401,origin);
        const email=String(claims.email).trim().toLowerCase();
        const name=String(claims.name||claims.given_name||email.split("@")[0]).trim().slice(0,60);
        if(!(await rateLimit("google-reader-session","google-reader-session",20,60))) return json({error:"Too many sign-in attempts. Please try again later."},429,origin);
        await db.prepare("INSERT INTO readers(id,email,display_name) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET display_name=excluded.display_name")
          .bind(crypto.randomUUID(),email,name).run();
        const reader=await db.prepare("SELECT id,email,display_name FROM readers WHERE email=?").bind(email).first();
        await db.prepare("INSERT OR IGNORE INTO reader_consents(reader_id,policy_version) VALUES(?,?)").bind(reader.id,"2026-12-17").run();
        await db.prepare("DELETE FROM reader_sessions WHERE expires_at<=?").bind(new Date().toISOString()).run();
        const token=toHex(crypto.getRandomValues(new Uint8Array(32)));
        const expires=new Date(Date.now()+READER_SESSION_SECONDS*1000).toISOString();
        await db.prepare("INSERT INTO reader_sessions(token_hash,reader_id,expires_at) VALUES(?,?,?)").bind(await hash(token),reader.id,expires).run();
        return json({success:true,token,reader,verified:true},200,origin,{"Set-Cookie":"portfolio_reader="+token+"; HttpOnly; Secure; SameSite=None; Path=/; Max-Age="+READER_SESSION_SECONDS});
      }

      if (path === "/api/reader/session" && method === "POST") {
        const body=await readJson(request);
        const email=typeof body?.email==="string"?body.email.trim().toLowerCase():"";
        const name=typeof body?.name==="string"?body.name.trim().slice(0,60):"";
        if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || !name) return json({error:"Enter a name and valid email address."},400,origin);
        if (body.acceptedTerms !== true) return json({error:"Please agree to the Terms & Conditions and Privacy Policy to continue."},400,origin);
        if (!(await rateLimit("reader-session-global","reader-session-global",10,60))) return json({error:"Too many sign-in attempts from this connection. Please try again later."},429,origin);
        const key=await hash(email);
        if (!(await rateLimit(key,"reader-session",5,60))) return json({error:"Too many sign-in attempts. Please try again later."},429,origin);
        await db.prepare("INSERT INTO readers(id,email,display_name) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET display_name=excluded.display_name")
          .bind(crypto.randomUUID(),email,name).run();
        const reader=await db.prepare("SELECT id,email,display_name FROM readers WHERE email=?").bind(email).first();
        await db.prepare("INSERT OR IGNORE INTO reader_consents(reader_id,policy_version) VALUES(?,?)").bind(reader.id,"2026-12-17").run();
        await db.prepare("DELETE FROM reader_sessions WHERE expires_at<=?").bind(new Date().toISOString()).run();
        const token=toHex(crypto.getRandomValues(new Uint8Array(32)));
        const expires=new Date(Date.now()+READER_SESSION_SECONDS*1000).toISOString();
        await db.prepare("INSERT INTO reader_sessions(token_hash,reader_id,expires_at) VALUES(?,?,?)").bind(await hash(token),reader.id,expires).run();
        return json({success:true,token,reader,verified:false,notice:"You are signed in on this device. We will remember you here until you sign out, clear browser data, or delete your profile."},200,origin,{"Set-Cookie":"portfolio_reader="+token+"; HttpOnly; Secure; SameSite=None; Path=/; Max-Age="+READER_SESSION_SECONDS});
      }
      if (path === "/api/reader/me" && method === "GET") {
        const reader=await currentReader(request);
        return reader?json({reader,verified:false},200,origin):json({reader:null},401,origin);
      }
      if (path === "/api/reader/logout" && method === "POST") {
        const auth=request.headers.get("Authorization")||"", token=auth.startsWith("Bearer ")?auth.slice(7).trim():getCookie(request,"portfolio_reader");
        if(token) await db.prepare("DELETE FROM reader_sessions WHERE token_hash=?").bind(await hash(token)).run();
        return json({success:true},200,origin,{"Set-Cookie":"portfolio_reader=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0"});
      }
      if(path==="/api/reader/account"&&method==="DELETE"){
        const reader=await currentReader(request); if(!reader) return json({error:"Please sign in again."},401,origin);
        await db.batch([
          db.prepare("DELETE FROM feed_likes WHERE reader_id=?").bind(reader.id),
          db.prepare("DELETE FROM feed_comments WHERE reader_id=?").bind(reader.id),
          db.prepare("DELETE FROM feed_posts WHERE reader_id=?").bind(reader.id),
          db.prepare("DELETE FROM feed_reports WHERE reader_id=?").bind(reader.id),
          db.prepare("DELETE FROM article_requests WHERE reader_id=?").bind(reader.id),
          db.prepare("DELETE FROM reader_consents WHERE reader_id=?").bind(reader.id),
          db.prepare("DELETE FROM reader_sessions WHERE reader_id=?").bind(reader.id),
          db.prepare("DELETE FROM readers WHERE id=?").bind(reader.id)
        ]);
        return json({success:true},200,origin);
      }
      if (path === "/api/admin/feed/posts" && method === "POST") {
        const admin = await currentAdmin(request, db);
        if (!admin) return json({error:"Owner sign-in required."},401,origin);
        const body = await readJson(request);
        const content = typeof body?.body === "string" ? body.body.trim() : "";
        if (!content || content.length > 1200) return json({error:"Notes must contain 1 to 1,200 characters."},400,origin);
        let ownerReader = await db.prepare("SELECT id FROM readers WHERE email=?").bind(admin.email).first();
        if (!ownerReader) {
          const ownerId = crypto.randomUUID();
          await db.prepare("INSERT INTO readers(id,email,display_name) VALUES(?,?,?)")
            .bind(ownerId,admin.email,admin.name).run();
          ownerReader = {id:ownerId};
        } else {
          await db.prepare("UPDATE readers SET display_name=? WHERE id=?").bind(admin.name,ownerReader.id).run();
        }
        const id = crypto.randomUUID();
        await db.prepare("INSERT INTO feed_posts(id,reader_id,body) VALUES(?,?,?)").bind(id,ownerReader.id,content).run();
        return json({success:true,id,display_name:admin.name},201,origin);
      }

      if (path === "/api/feed" && method === "GET") {
        const rows=await db.prepare(`SELECT p.id,p.body,p.created_at,r.display_name,
          (SELECT COUNT(*) FROM feed_likes l WHERE l.post_id=p.id) AS likes,
          (SELECT COUNT(*) FROM feed_comments c WHERE c.post_id=p.id AND c.status='published') AS comments
          FROM feed_posts p JOIN readers r ON r.id=p.reader_id
          WHERE p.status='published' ORDER BY p.created_at DESC LIMIT 100`).all();
        return json({posts:rows.results||[]},200,origin);
      }
      if (path === "/api/feed/posts" && method === "POST") {
        const reader=await currentReader(request); if(!reader) return json({error:"Enter your email to join the conversation."},401,origin);
        const body=await readJson(request), content=typeof body?.body==="string"?body.body.trim():"";
        if(!content||content.length>1200) return json({error:"Posts must contain 1 to 1,200 characters."},400,origin);
        if(!(await rateLimit(reader.id,"post",5,60)) || !(await rateLimit("global-post","post-global",10,60))) return json({error:"Posting limit reached. Please try again later."},429,origin);
        const id=crypto.randomUUID();
        await db.prepare("INSERT INTO feed_posts(id,reader_id,body) VALUES(?,?,?)").bind(id,reader.id,content).run();
        return json({success:true,id},201,origin);
      }
      const commentsMatch=path.match(/^\/api\/feed\/posts\/([a-f0-9-]{36})\/comments$/i);
      if(commentsMatch&&method==="GET"){
        const rows=await db.prepare(`SELECT c.id,c.body,c.created_at,r.display_name FROM feed_comments c JOIN readers r ON r.id=c.reader_id WHERE c.post_id=? AND c.status='published' ORDER BY c.created_at ASC LIMIT 100`).bind(commentsMatch[1]).all();
        return json({comments:rows.results||[]},200,origin);
      }
      if(commentsMatch&&method==="POST"){
        const reader=await currentReader(request); if(!reader) return json({error:"Sign in to comment."},401,origin);
        const body=await readJson(request), content=typeof body?.body==="string"?body.body.trim():"";
        if(!content||content.length>600) return json({error:"Comments must contain 1 to 600 characters."},400,origin);
        if(!(await rateLimit(reader.id,"comment",20,60)) || !(await rateLimit("global-comment","comment-global",40,60))) return json({error:"Commenting limit reached. Try later."},429,origin);
        const exists=await db.prepare("SELECT id FROM feed_posts WHERE id=? AND status='published'").bind(commentsMatch[1]).first();
        if(!exists) return json({error:"Post not found."},404,origin);
        await db.prepare("INSERT INTO feed_comments(id,post_id,reader_id,body) VALUES(?,?,?,?)").bind(crypto.randomUUID(),commentsMatch[1],reader.id,content).run();
        return json({success:true},201,origin);
      }
      const likeMatch=path.match(/^\/api\/feed\/posts\/([a-f0-9-]{36})\/like$/i);
      if(likeMatch&&method==="POST"){
        const reader=await currentReader(request); if(!reader) return json({error:"Sign in to like posts."},401,origin);
        const exists=await db.prepare("SELECT 1 FROM feed_likes WHERE post_id=? AND reader_id=?").bind(likeMatch[1],reader.id).first();
        if(exists) await db.prepare("DELETE FROM feed_likes WHERE post_id=? AND reader_id=?").bind(likeMatch[1],reader.id).run();
        else await db.prepare("INSERT OR IGNORE INTO feed_likes(post_id,reader_id) VALUES(?,?)").bind(likeMatch[1],reader.id).run();
        return json({success:true,liked:!exists},200,origin);
      }
      if(path==="/api/feed/report"&&method==="POST"){
        const reader=await currentReader(request); if(!reader) return json({error:"Sign in to report content."},401,origin);
        const body=await readJson(request), type=body?.type==="comment"?"comment":"post", id=typeof body?.id==="string"?body.id:"";
        const reason=typeof body?.reason==="string"?body.reason.trim().slice(0,240):"";
        if(!id||!reason) return json({error:"Choose a reason for the report."},400,origin);
        if(!(await rateLimit(reader.id,"report",10,1440))) return json({error:"Report limit reached."},429,origin);
        await db.prepare("INSERT INTO feed_reports(id,target_type,target_id,reader_id,reason) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),type,id,reader.id,reason).run();
        return json({success:true},201,origin);
      }
      if(path==="/api/contact"&&method==="POST"){
        const body=await readJson(request);
        if(typeof body?.website==="string"&&body.website.trim()) return json({success:true},200,origin);
        const name=typeof body?.name==="string"?body.name.trim().slice(0,100):"";
        const email=typeof body?.email==="string"?body.email.trim().toLowerCase().slice(0,254):"";
        const message=typeof body?.message==="string"?body.message.trim().slice(0,5000):"";
        if(!name||!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||message.length<2) return json({error:"Please enter your name, a valid email and a message."},400,origin);
        if(!(await rateLimit("contact-global","contact-global",10,60))) return json({error:"Too many messages from this connection. Please try again later."},429,origin);
        const id=crypto.randomUUID();
        await db.prepare("INSERT INTO contact_messages(id,name,email,message) VALUES(?,?,?,?)").bind(id,name,email,message).run();
        return json({success:true,message:"Your message has reached Disha inbox."},201,origin);
      }
      if(path==="/api/admin/inbox"&&method==="GET"){
        const admin=await currentAdmin(request,db); if(!admin) return json({error:"Please sign in again."},401,origin);
        const rows=await db.prepare("SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200").all();
        return json({items:rows.results||[]},200,origin);
      }
      const inboxMatch=path.match(new RegExp("^/api/admin/inbox/([a-f0-9-]{36})$","i"));
      if(inboxMatch&&method==="POST"){
        const admin=await currentAdmin(request,db); if(!admin) return json({error:"Please sign in again."},401,origin);
        const body=await readJson(request), status=body?.status;
        if(!["new","read","archived"].includes(status)) return json({error:"Invalid inbox status."},400,origin);
        await db.prepare("UPDATE contact_messages SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,inboxMatch[1]).run();
        return json({success:true},200,origin);
      }
      if(path==="/api/articles/request"&&method==="POST"){
        const reader=await currentReader(request); if(!reader) return json({error:"Sign in to request an article."},401,origin);
        const body=await readJson(request), title=typeof body?.title==="string"?body.title.trim().slice(0,140):"", pitch=typeof body?.pitch==="string"?body.pitch.trim().slice(0,3000):"";
        if(!title||pitch.length<30) return json({error:"Add a title and a short pitch of at least 30 characters."},400,origin);
        if(!(await rateLimit(reader.id,"article-request",3,1440))) return json({error:"You have reached today's article-request limit."},429,origin);
        await db.prepare("INSERT INTO article_requests(id,reader_id,title,pitch) VALUES(?,?,?,?)").bind(crypto.randomUUID(),reader.id,title,pitch).run();
        return json({success:true,message:"Your article request has been sent for review."},201,origin);
      }
      if(path==="/api/admin/community"&&method==="GET"){
        const admin=await currentAdmin(request); if(!admin) return json({error:"Please sign in again."},401,origin);
        const kind=url.searchParams.get("kind")||"requests";
        if(kind==="posts"){
          const rows=await db.prepare("SELECT p.id,p.body,p.status,p.created_at,r.display_name,r.email FROM feed_posts p JOIN readers r ON r.id=p.reader_id ORDER BY p.created_at DESC LIMIT 150").all();
          return json({items:rows.results||[]},200,origin);
        }
        if(kind==="reports"){
          const rows=await db.prepare(`SELECT f.*, CASE WHEN f.target_type='post' THEN p.body ELSE c.body END AS target_body,
          COALESCE(r.display_name,'Reader') AS reporter_name
          FROM feed_reports f
          LEFT JOIN feed_posts p ON f.target_type='post' AND p.id=f.target_id
          LEFT JOIN feed_comments c ON f.target_type='comment' AND c.id=f.target_id
          LEFT JOIN readers r ON r.id=f.reader_id
          ORDER BY CASE f.status WHEN 'open' THEN 0 ELSE 1 END,f.created_at DESC LIMIT 150`).all();
          return json({items:rows.results||[]},200,origin);
        }
        if(kind==="readers"){
          const rows=await db.prepare(`SELECT r.id,r.display_name,r.email,r.created_at,
            (SELECT COUNT(*) FROM feed_posts p WHERE p.reader_id=r.id) AS posts,
            (SELECT COUNT(*) FROM feed_comments c WHERE c.reader_id=r.id) AS comments
            FROM readers r ORDER BY r.created_at DESC LIMIT 200`).all();
          return json({items:rows.results||[]},200,origin);
        }
        const rows=await db.prepare("SELECT a.*,r.display_name,r.email FROM article_requests a JOIN readers r ON r.id=a.reader_id ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END,created_at DESC LIMIT 150").all();
        return json({items:rows.results||[]},200,origin);
      }
      if(path==="/api/admin/community/moderate"&&method==="POST"){
        const admin=await currentAdmin(request); if(!admin) return json({error:"Please sign in again."},401,origin);
        const body=await readJson(request), type=body?.type, id=typeof body?.id==="string"?body.id:"", action=body?.action;
        if(!id||!["hide","restore","resolve","approve","reject","changes"].includes(action)) return json({error:"Invalid moderation action."},400,origin);
        if(type==="post"&&["hide","restore"].includes(action)){
          await db.prepare("UPDATE feed_posts SET status=? WHERE id=?").bind(action==="hide"?"hidden":"published",id).run();
        } else if(type==="comment"&&["hide","restore"].includes(action)){
          await db.prepare("UPDATE feed_comments SET status=? WHERE id=?").bind(action==="hide"?"hidden":"published",id).run();
        } else if(type==="request"&&["approve","reject","changes"].includes(action)){
          await db.prepare("UPDATE article_requests SET status=?,admin_note=? WHERE id=?").bind(action==="approve"?"approved":action==="reject"?"rejected":"changes_requested",String(body.note||"").slice(0,1000),id).run();
        } else if(type==="report"&&action==="resolve"){
          await db.prepare("UPDATE feed_reports SET status='resolved' WHERE id=?").bind(id).run();
        } else if(type==="report"&&action==="hide"){
          const report=await db.prepare("SELECT target_type,target_id FROM feed_reports WHERE id=?").bind(id).first();
          if(!report) return json({error:"Report not found."},404,origin);
          if(report.target_type==="post") await db.prepare("UPDATE feed_posts SET status='hidden' WHERE id=?").bind(report.target_id).run();
          else await db.prepare("UPDATE feed_comments SET status='hidden' WHERE id=?").bind(report.target_id).run();
          await db.prepare("UPDATE feed_reports SET status='resolved' WHERE id=?").bind(id).run();
        } else return json({error:"Unsupported moderation action."},400,origin);
        return json({success:true},200,origin);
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