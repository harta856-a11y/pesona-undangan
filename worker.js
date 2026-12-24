const COOKIE = "pu_admin";
const SESSION_SECONDS = 8 * 60 * 60;

const ALLOWED_ORIGINS = [
  "https://pesonaundangan.my.id",
  "https://www.pesonaundangan.my.id"
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function clean(value, max = 3000) {
  return String(value ?? "").trim().slice(0, max);
}

function slugOK(value) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 70;
}

function cookieValue(request, name) {
  const all = request.headers.get("Cookie") || "";
  const part = all.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return part ? part.slice(name.length + 1) : "";
}

function b64url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromB64url(value) {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(s + "=".repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  return new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message))
  );
}

async function makeSession(secret) {
  const payload = b64url(
    new TextEncoder().encode(
      JSON.stringify({
        exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
        nonce: crypto.randomUUID()
      })
    )
  );

  return payload + "." + b64url(await hmac(secret, payload));
}

async function validSession(request, secret) {
  if (!secret) return false;

  const token = cookieValue(request, COOKIE);
  const parts = token.split(".");

  if (parts.length !== 2) return false;

  try {
    const expected = await hmac(secret, parts[0]);
    const actual = fromB64url(parts[1]);

    if (expected.length !== actual.length) return false;

    let diff = 0;

    for (let i = 0; i < expected.length; i++) {
      diff |= expected[i] ^ actual[i];
    }

    if (diff !== 0) return false;

    const payload = JSON.parse(
      new TextDecoder().decode(fromB64url(parts[0]))
    );

    return Number(payload.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function secureCookie(value, maxAge) {
  return COOKIE + "=" + value +
    "; Path=/" +
    "; Domain=.pesonaundangan.my.id" +
    "; HttpOnly" +
    "; Secure" +
    "; SameSite=Lax" +
    "; Max-Age=" + maxAge;
}

async function sha256(value) {
  return b64url(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(value)
      )
    )
  );
}

function sameOrigin(request) {
  const origin = request.headers.get("Origin");

  if (!origin) return true;

  return ALLOWED_ORIGINS.includes(origin);
}

async function bodyJSON(request) {
  if (!(request.headers.get("content-type") || "").includes("application/json")) {
    return null;
  }

  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function requireAdmin(request, env) {
  if (!await validSession(request, env.SESSION_SECRET)) return false;
  return true;
}

async function getInvitation(env, slug, activeOnly = true) {
  let sql = "SELECT * FROM invitations WHERE slug = ?";

  if (activeOnly) sql += " AND status = 'active'";

  return env.DB.prepare(sql).bind(slug).first();
}

async function handle(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  if (!env.DB) {
    return json({
      error: "Database belum terhubung. Pasang binding D1 bernama DB."
    }, 503);
  }

  if (!sameOrigin(request) && method !== "GET") {
    return json({ error: "Permintaan lintas situs ditolak." }, 403);
  }

  // LOGIN ADMIN
  if (path === "/api/admin/login" && method === "POST") {
    if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
      return json({
        error: "Rahasia admin belum dikonfigurasi di Cloudflare."
      }, 503);
    }

    const data = await bodyJSON(request);

    if (!data) {
      return json({ error: "Format permintaan tidak valid." }, 400);
    }

    const ipHash = await sha256(
      request.headers.get("CF-Connecting-IP") || "unknown"
    );

    const now = Math.floor(Date.now() / 1000);

    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM login_attempts WHERE ip_hash = ? AND attempted_at > ?"
    ).bind(ipHash, now - 900).first();

    if ((recent?.total || 0) >= 5) {
      return json({
        error: "Terlalu banyak percobaan. Coba lagi 15 menit kemudian."
      }, 429);
    }

    await env.DB.prepare(
      "INSERT INTO login_attempts (ip_hash, attempted_at) VALUES (?, ?)"
    ).bind(ipHash, now).run();

    const input = new TextEncoder().encode(String(data.password || ""));
    const expected = new TextEncoder().encode(env.ADMIN_PASSWORD);

    let diff = input.length ^ expected.length;

    for (let i = 0; i < Math.max(input.length, expected.length); i++) {
      diff |= (input[i] || 0) ^ (expected[i] || 0);
    }

    if (diff !== 0) {
      return json({ error: "Kata sandi tidak sesuai." }, 401);
    }

    await env.DB.prepare(
      "DELETE FROM login_attempts WHERE ip_hash = ?"
    ).bind(ipHash).run();

    const token = await makeSession(env.SESSION_SECRET);

    return new Response(JSON.stringify({ ok: true }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": secureCookie(token, SESSION_SECONDS)
      }
    });
  }

  // LOGOUT ADMIN
  if (path === "/api/admin/logout" && method === "POST") {
    return new Response(JSON.stringify({ ok: true }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": secureCookie("", 0)
      }
    });
  }

  // SEMUA ENDPOINT ADMIN
  if (path.startsWith("/api/admin/")) {
    if (!await requireAdmin(request, env)) {
      return json({ error: "Silakan login sebagai admin." }, 401);
    }

    if (path === "/api/admin/me" && method === "GET") {
      return json({ ok: true });
    }

    // DAFTAR UNDANGAN
    if (path === "/api/admin/invitations" && method === "GET") {
      const rows = await env.DB.prepare(`
        SELECT i.*,
          (SELECT COUNT(*) FROM rsvps r
           WHERE r.invitation_id=i.id AND r.attendance='hadir')
           AS attending_responses,

          (SELECT COALESCE(SUM(r.guest_count),0) FROM rsvps r
           WHERE r.invitation_id=i.id AND r.attendance='hadir')
           AS attending_guests,

          (SELECT COUNT(*) FROM wishes w
           WHERE w.invitation_id=i.id)
           AS wishes_count

        FROM invitations i
        ORDER BY i.created_at DESC
      `).all();

      return json({ invitations: rows.results || [] });
    }

    // TAMBAH UNDANGAN
    if (path === "/api/admin/invitations" && method === "POST") {
      const data = await bodyJSON(request);

      if (!data) {
        return json({ error: "Data tidak valid." }, 400);
      }

      const slug = clean(data.slug, 70).toLowerCase();

      if (!slugOK(slug)) {
        return json({
          error: "Slug hanya boleh huruf kecil, angka, dan tanda hubung."
        }, 400);
      }

      const title = clean(data.title || "Undangan Pernikahan", 160);
      const groom = clean(data.groom_name, 120);
      const bride = clean(data.bride_name, 120);

      const payload = data.data && typeof data.data === "object"
        ? JSON.stringify(data.data)
        : "{}";

      if (payload.length > 1400000) {
        return json({ error: "Data undangan dan foto terlalu besar. Kurangi ukuran atau jumlah foto." }, 413);
      }

      const id = crypto.randomUUID();

      try {
        await env.DB.prepare(
          "INSERT INTO invitations (id,slug,title,groom_name,bride_name,event_date,status,data_json) VALUES (?,?,?,?,?,?,?,?)"
        ).bind(
          id,
          slug,
          title,
          groom,
          bride,
          clean(data.event_date, 20),
          data.status === "inactive" ? "inactive" : "active",
          payload
        ).run();
      } catch {
        return json({
          error: "Slug sudah digunakan atau data tidak dapat disimpan."
        }, 409);
      }

      return json({
        ok: true,
        id,
        slug,
        url: new URL(
          "/undangan.html?slug=" + encodeURIComponent(slug),
          url.origin
        ).toString()
      }, 201);
    }

    // EDIT DAN HAPUS UNDANGAN
    const match = path.match(
      /^\/api\/admin\/invitations\/([a-f0-9-]+)$/i
    );

    if (match && method === "PUT") {
      const data = await bodyJSON(request);

      if (!data) {
        return json({ error: "Data tidak valid." }, 400);
      }

      const slug = clean(data.slug, 70).toLowerCase();

      if (!slugOK(slug)) {
        return json({ error: "Slug tidak valid." }, 400);
      }

      const payload = data.data && typeof data.data === "object"
        ? JSON.stringify(data.data)
        : "{}";

      if (payload.length > 1400000) {
        return json({ error: "Data undangan dan foto terlalu besar. Kurangi ukuran atau jumlah foto." }, 413);
      }

      try {
        const result = await env.DB.prepare(
          "UPDATE invitations SET slug=?,title=?,groom_name=?,bride_name=?,event_date=?,status=?,data_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
        ).bind(
          slug,
          clean(data.title, 160),
          clean(data.groom_name, 120),
          clean(data.bride_name, 120),
          clean(data.event_date, 20),
          data.status === "inactive" ? "inactive" : "active",
          payload,
          match[1]
        ).run();

        if (!result.meta?.changes) {
          return json({ error: "Undangan tidak ditemukan." }, 404);
        }
      } catch {
        return json({
          error: "Slug sudah digunakan atau data tidak dapat disimpan."
        }, 409);
      }

      return json({ ok: true, slug });
    }

    if (match && method === "DELETE") {
      await env.DB.prepare(
        "DELETE FROM invitations WHERE id=?"
      ).bind(match[1]).run();

      return json({ ok: true });
    }

    // DAFTAR RSVP ADMIN
    const rsvpMatch = path.match(
      /^\/api\/admin\/invitations\/([a-f0-9-]+)\/rsvps$/i
    );

    if (rsvpMatch && method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT * FROM rsvps WHERE invitation_id=? ORDER BY created_at DESC"
      ).bind(rsvpMatch[1]).all();

      return json({ rsvps: rows.results || [] });
    }

    // DAFTAR UCAPAN ADMIN
    const wishMatch = path.match(
      /^\/api\/admin\/invitations\/([a-f0-9-]+)\/wishes$/i
    );

    if (wishMatch && method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT * FROM wishes WHERE invitation_id=? ORDER BY created_at DESC"
      ).bind(wishMatch[1]).all();

      return json({ wishes: rows.results || [] });
    }

    // MODERASI UCAPAN
    const moderate = path.match(/^\/api\/admin\/wishes\/(\d+)$/);

    if (moderate && method === "PATCH") {
      const data = await bodyJSON(request);

      if (!data || !["pending", "approved", "rejected"].includes(data.status)) {
        return json({ error: "Status ucapan tidak valid." }, 400);
      }

      await env.DB.prepare(
        "UPDATE wishes SET status=? WHERE id=?"
      ).bind(data.status, Number(moderate[1])).run();

      return json({ ok: true });
    }
  }

  // ENDPOINT PUBLIK UNDANGAN
  const publicMatch = path.match(
    /^\/api\/public\/([a-z0-9-]+)(?:\/(rsvp|wishes))?$/
  );

  if (publicMatch) {
    const slug = publicMatch[1];
    const action = publicMatch[2] || "";

    const invitation = await getInvitation(env, slug, true);

    if (!invitation) {
      return json({
        error: "Undangan tidak ditemukan atau sudah dinonaktifkan."
      }, 404);
    }

    if (!action && method === "GET") {
      let data = {};

      try {
        data = JSON.parse(invitation.data_json || "{}");
      } catch {}

      return json({
        invitation: {
          id: invitation.id,
          slug: invitation.slug,
          title: invitation.title,
          groom_name: invitation.groom_name,
          bride_name: invitation.bride_name,
          event_date: invitation.event_date,
          data
        }
      });
    }

    // KIRIM RSVP
    if (action === "rsvp" && method === "POST") {
      const data = await bodyJSON(request);

      if (!data) {
        return json({ error: "Data RSVP tidak valid." }, 400);
      }

      const name = clean(data.guest_name, 120);
      const attendance = clean(data.attendance, 20);
      const count = Math.max(
        1,
        Math.min(20, Number(data.guest_count) || 1)
      );

      if (!name || !["hadir", "tidak_hadir", "ragu"].includes(attendance)) {
        return json({
          error: "Nama dan pilihan kehadiran wajib diisi."
        }, 400);
      }

      await env.DB.prepare(
        "INSERT INTO rsvps (invitation_id,guest_name,attendance,guest_count,message) VALUES (?,?,?,?,?)"
      ).bind(
        invitation.id,
        name,
        attendance,
        count,
        clean(data.message, 1000)
      ).run();

      return json({
        ok: true,
        message: "Konfirmasi kehadiran berhasil dikirim."
      }, 201);
    }

    // TAMPILKAN UCAPAN
    if (action === "wishes" && method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT guest_name,message,created_at FROM wishes WHERE invitation_id=? AND status='approved' ORDER BY created_at DESC LIMIT 100"
      ).bind(invitation.id).all();

      return json({ wishes: rows.results || [] });
    }

    // KIRIM UCAPAN
    if (action === "wishes" && method === "POST") {
      const data = await bodyJSON(request);

      if (!data) {
        return json({ error: "Data ucapan tidak valid." }, 400);
      }

      const name = clean(data.guest_name, 120);
      const message = clean(data.message, 1000);

      if (!name || !message) {
        return json({
          error: "Nama dan ucapan wajib diisi."
        }, 400);
      }

      await env.DB.prepare(
        "INSERT INTO wishes (invitation_id,guest_name,message,status) VALUES (?,?,?,'pending')"
      ).bind(invitation.id, name, message).run();

      return json({
        ok: true,
        message: "Terima kasih. Ucapan akan tampil setelah diperiksa admin."
      }, 201);
    }
  }

  return json({ error: "Endpoint tidak ditemukan." }, 404);
}

// PENGATURAN CORS DAN SERVER
export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);

    const corsHeaders = {
      "Access-Control-Allow-Origin": allowed
        ? origin
        : "https://pesonaundangan.my.id",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };

    // Menangani pemeriksaan CORS dari browser
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    try {
      const response = await handle({
        request,
        env,
        waitUntil: ctx.waitUntil.bind(ctx),
        next: () => env.ASSETS.fetch(request)
      });

      const headers = new Headers(response.headers);

      for (const [key, value] of Object.entries(corsHeaders)) {
        headers.set(key, value);
      }

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });

    } catch (error) {
      const response = json({
        error: "Terjadi kesalahan pada server.",
        detail: env?.ENVIRONMENT === "development"
          ? String(error)
          : undefined
      }, 500);

      const headers = new Headers(response.headers);

      for (const [key, value] of Object.entries(corsHeaders)) {
        headers.set(key, value);
      }

      return new Response(response.body, {
        status: response.status,
        headers
      });
    }
  }
};
