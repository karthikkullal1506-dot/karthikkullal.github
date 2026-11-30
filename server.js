const express = require("express");
require("dotenv").config();
const Database = require("better-sqlite3");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const path = require("path");

const SKILLS = ["Mason","Carpenter","Electrician","Plumber","Painter","Farm labour","Driver","Cook / Helper","Loader","Cleaner","Tailor","Welder"];

const app = express();
const mailUser = (process.env.MAIL_USER || "").trim();
const mailPass = (process.env.MAIL_PASS || "").replace(/\s/g, "");
const mailTo = (process.env.MAIL_TO || mailUser).trim();
const mailFrom = (process.env.MAIL_FROM || mailUser).trim();
const mailerConfigured = Boolean(mailUser && mailPass);
const mailer = mailerConfigured
  ? nodemailer.createTransport({
      service: "gmail",
      auth: { user: mailUser, pass: mailPass }
    })
  : null;
app.use(express.json({ limit: "10kb" }));
app.use(express.static(path.join(__dirname, "public")));

// ---------- Database ----------
const db = new Database(process.env.DB_PATH || path.join(__dirname, "data.db"));
db.exec(`
CREATE TABLE IF NOT EXISTS jobs(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT, skill TEXT, town TEXT, wage INTEGER, job_date TEXT,
  owner TEXT, phone TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS workers(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT, phone TEXT, town TEXT, availability_date TEXT, wage INTEGER, skills TEXT,
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_type TEXT NOT NULL CHECK(record_type IN ('job', 'worker')),
  record_id INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('spam', 'fake', 'inappropriate', 'other')),
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS contact_messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  message TEXT NOT NULL,
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
`);
const jobColumns = db.prepare("PRAGMA table_info(jobs)").all();
if (!jobColumns.some(column => column.name === "job_date")) {
  db.exec("ALTER TABLE jobs ADD COLUMN job_date TEXT");
}
const workerColumns = db.prepare("PRAGMA table_info(workers)").all();
if (!workerColumns.some(column => column.name === "availability_date")) {
  db.exec("ALTER TABLE workers ADD COLUMN availability_date TEXT");
}
db.exec(`
CREATE INDEX IF NOT EXISTS idx_jobs_skill_id ON jobs(skill, id DESC);
CREATE INDEX IF NOT EXISTS idx_workers_phone ON workers(phone);
`);
// Demo data on first run only
if (db.prepare("SELECT COUNT(*) c FROM jobs").get().c === 0) {
  const j = db.prepare("INSERT INTO jobs(title,skill,town,wage,job_date,owner,phone) VALUES(?,?,?,?,?,?,?)");
  const today = db.prepare("SELECT date('now', 'localtime') AS today").get().today;
  j.run("Need 2 masons for wall work","Mason","Puttur",800,today,"R. Shetty","9800000001");
  j.run("Arecanut harvesting help","Farm labour","Sullia",600,today,"K. Gowda","9800000002");
  j.run("House painting, 2 rooms","Painter","Puttur",700,today,"S. Rao","9800000003");
  const w = db.prepare("INSERT INTO workers(name,phone,town,availability_date,wage,skills) VALUES(?,?,?,?,?,?)");
  w.run("Ramesh","9700000001","Puttur",today,750,JSON.stringify(["Mason","Loader"]));
  w.run("Lakshmi","9700000002","Sullia",today,550,JSON.stringify(["Farm labour","Cook / Helper"]));
}

function deleteExpiredRecords() {
  const today = db.prepare("SELECT date('now', 'localtime') AS today").get().today;
  const expiredJobs = db.prepare("DELETE FROM jobs WHERE job_date IS NOT NULL AND job_date < ?").run(today);
  const expiredWorkers = db.prepare("DELETE FROM workers WHERE availability_date IS NOT NULL AND availability_date < ?").run(today);
  if (expiredJobs.changes || expiredWorkers.changes) {
    console.log(`Expired-record cleanup removed ${expiredJobs.changes} job(s) and ${expiredWorkers.changes} worker profile(s).`);
  }
  return { jobs: expiredJobs.changes, workers: expiredWorkers.changes };
}

deleteExpiredRecords();
setInterval(deleteExpiredRecords, 60 * 60 * 1000);

// ---------- Helpers ----------
const text = (v, max) => (typeof v === "string" && v.trim().length > 0 && v.trim().length <= max) ? v.trim() : null;
const num = (v, min, max) => (Number.isInteger(+v) && +v >= min && +v <= max) ? +v : null;
const phone = v => (typeof v === "string" && /^[0-9]{10}$/.test(v)) ? v : null;
const date = v => {
  if (typeof v !== "string") return null;
  let iso = null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const dmyMatch = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(v);
  if (isoMatch) {
    iso = v;
  } else if (dmyMatch) {
    iso = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  } else {
    return null;
  }
  const parsed = new Date(iso + "T00:00:00.000Z");
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const lastDate = new Date(today);
  lastDate.setMonth(lastDate.getMonth() + 12);
  const localDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return iso >= localDate(today) && iso <= localDate(lastDate) ? iso : null;
};

// ---------- Jobs ----------
app.get("/api/jobs", (req, res) => {
  deleteExpiredRecords();
  const skill = String(req.query.skill || ""), town = String(req.query.town || "");
  const rows = db.prepare(`
    SELECT *,
      60 + CASE
        WHEN trim(?) = '' OR lower(town) = lower(trim(?)) THEN 40
        WHEN instr(lower(town), lower(trim(?))) > 0
          OR instr(lower(trim(?)), lower(town)) > 0 THEN 20
        ELSE 0
      END AS score
    FROM jobs
    WHERE (? = '' OR skill = ?)
    ORDER BY score DESC, id DESC
  `).all(town, town, town, town, skill, skill);
  res.json(rows);
});

app.post("/api/jobs", (req, res) => {
  const b = req.body || {};
  const d = {
    title: text(b.title, 60), skill: SKILLS.includes(b.skill) ? b.skill : null,
    town: text(b.town, 40), wage: num(b.wage, 100, 5000), job_date: date(b.job_date),
    owner: text(b.owner, 50), phone: phone(b.phone)
  };
  const bad = Object.keys(d).find(k => d[k] === null);
  if (bad) return res.status(400).json({ error: "Please check the field: " + bad });
  db.prepare("INSERT INTO jobs(title,skill,town,wage,job_date,owner,phone) VALUES(?,?,?,?,?,?,?)")
    .run(d.title, d.skill, d.town, d.wage, d.job_date, d.owner, d.phone);
  res.status(201).json({ ok: true });
});

// ---------- Workers ----------
app.get("/api/workers", (req, res) => {
  deleteExpiredRecords();
  const skill = String(req.query.skill || ""), town = String(req.query.town || "");
  const availableOn = String(req.query.availableOn || "");
  if (availableOn && !date(availableOn)) {
    return res.status(400).json({ error: "Choose an availability date within the next 12 months." });
  }
  const rows = db.prepare(`
    SELECT workers.*,
      60 + CASE
        WHEN trim(?) = '' OR lower(town) = lower(trim(?)) THEN 40
        WHEN instr(lower(town), lower(trim(?))) > 0
          OR instr(lower(trim(?)), lower(town)) > 0 THEN 20
        ELSE 0
      END AS score
    FROM workers
    WHERE (? = '' OR EXISTS (
      SELECT 1 FROM json_each(workers.skills) AS worker_skill
      WHERE worker_skill.value = ?
    ))
    AND (? = '' OR availability_date <= ?)
    ORDER BY score DESC, id DESC
  `).all(town, town, town, town, skill, skill, availableOn, availableOn)
    .map(row => ({ ...row, skills: JSON.parse(row.skills) }));
  res.json(rows);
});

app.post("/api/workers", (req, res) => {
  const b = req.body || {};
  const skills = Array.isArray(b.skills) ? b.skills.filter(s => SKILLS.includes(s)) : [];
  const d = {
    name: text(b.name, 50), phone: phone(b.phone), town: text(b.town, 40),
    availability_date: date(b.availability_date),
    wage: num(b.wage, 100, 5000), skills: skills.length ? skills : null
  };
  const bad = Object.keys(d).find(k => d[k] === null);
  if (bad) return res.status(400).json({ error: "Please check the field: " + bad });
  const saveWorker = db.transaction(() => {
    const existing = db.prepare("SELECT id FROM workers WHERE phone = ? ORDER BY id DESC LIMIT 1").get(d.phone);
    if (existing) {
      db.prepare("UPDATE workers SET name = ?, town = ?, availability_date = ?, wage = ?, skills = ? WHERE id = ?")
        .run(d.name, d.town, d.availability_date, d.wage, JSON.stringify(d.skills), existing.id);
      return true;
    }
    db.prepare("INSERT INTO workers(name,phone,town,availability_date,wage,skills) VALUES(?,?,?,?,?,?)")
      .run(d.name, d.phone, d.town, d.availability_date, d.wage, JSON.stringify(d.skills));
    return false;
  });
  const updated = saveWorker();
  res.status(updated ? 200 : 201).json({ ok: true, updated });
});

const deletionRateLimits = new Map();
const deletionWindowMs = 15 * 60 * 1000;
let lastDeletionRateLimitCleanup = 0;
function deletionRateLimited(key, maxRequests) {
  const now = Date.now();
  if (now - lastDeletionRateLimitCleanup > deletionWindowMs) {
    for (const [entry, limit] of deletionRateLimits) {
      if (limit.resetAt <= now) deletionRateLimits.delete(entry);
    }
    lastDeletionRateLimitCleanup = now;
  }
  let limit = deletionRateLimits.get(key);
  if (!limit || limit.resetAt <= now) {
    limit = { count: 0, resetAt: now + deletionWindowMs };
    deletionRateLimits.set(key, limit);
  }
  if (limit.count >= maxRequests) return true;
  limit.count++;
  return false;
}

function deletionTable(type) {
  if (type === "worker") return { table: "workers", phoneColumn: "phone" };
  if (type === "job") return { table: "jobs", phoneColumn: "phone" };
  return null;
}

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

app.post("/api/reports", (req, res) => {
  const body = req.body || {};
  const target = deletionTable(body.type);
  const id = validId(body.id);
  const reasons = ["spam", "fake", "inappropriate", "other"];
  if (!target || !id || !reasons.includes(body.reason)) {
    return res.status(400).json({ error: "Choose a valid listing and report reason." });
  }
  if (deletionRateLimited(`report:ip:${req.ip}`, 5)) {
    return res.status(429).json({ error: "Too many reports. Please try again later." });
  }
  const exists = db.prepare(`SELECT id FROM ${target.table} WHERE id = ?`).get(id);
  if (!exists) return res.status(404).json({ error: "This listing no longer exists." });
  db.prepare("INSERT INTO reports(record_type, record_id, reason) VALUES(?, ?, ?)")
    .run(body.type, id, body.reason);
  res.status(201).json({ ok: true });
});

app.post("/api/contact", async (req, res) => {
  const body = req.body || {};
  const name = text(body.name, 50);
  const contact = text(body.contact, 100);
  const message = text(body.message, 1500);
  const validContact = contact &&
    (phone(contact) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact));
  if (!name || !validContact || !message) {
    return res.status(400).json({ error: "Enter your name, a valid 10-digit phone number or email, and a message." });
  }
  if (deletionRateLimited(`contact:ip:${req.ip}`, 3)) {
    return res.status(429).json({ error: "Too many messages. Please try again later." });
  }
  const saved = db.prepare("INSERT INTO contact_messages(name, contact, message) VALUES(?, ?, ?)")
    .run(name, contact, message);
  if (!mailerConfigured) {
    const error = new Error("Set MAIL_USER and MAIL_PASS to enable contact email alerts.");
    console.error("Contact form email is not configured:", error);
    return res.status(201).json({
      ok: true,
      warning: "Your message was saved, but email alerts are not configured."
    });
  }
  try {
    await mailer.sendMail({
      from: mailFrom,
      to: mailTo,
      replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? contact : undefined,
      subject: "New Kaam Match contact form message",
      text: [
        `Message ID: ${saved.lastInsertRowid}`,
        `Name: ${name}`,
        `Contact: ${contact}`,
        "",
        message
      ].join("\n")
    });
    console.log("Mail sent");
  } catch (error) {
    console.error("Contact form email failed:", error);
    return res.status(201).json({
      ok: true,
      warning: "Your message was saved, but its email alert failed."
    });
  }
  res.status(201).json({ ok: true });
});

function twilioVerifyConfigured() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_VERIFY_SERVICE_SID
  );
}

async function callTwilioVerify(endpoint, fields) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;
  return fetch(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/${endpoint}`,
    {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams(fields)
    }
  );
}

app.post("/api/deletions/request", async (req, res) => {
  const body = req.body || {};
  const target = deletionTable(body.type);
  const id = validId(body.id);
  const phoneNumber = phone(body.phone);
  if (!target || !id || !phoneNumber) {
    return res.status(400).json({ error: "Choose a valid item and enter its 10-digit phone number." });
  }
  const exists = db.prepare(`SELECT id FROM ${target.table} WHERE id = ? AND ${target.phoneColumn} = ?`)
    .get(id, phoneNumber);
  if (!exists) return res.status(404).json({ error: "No matching item was found for that phone number." });
  if (!twilioVerifyConfigured()) {
    return res.status(503).json({ error: "Owner phone verification is not configured. Please contact the website administrator." });
  }
  if (deletionRateLimited(`request:ip:${req.ip}`, 10) ||
      deletionRateLimited(`request:phone:${phoneNumber}`, 3)) {
    return res.status(429).json({ error: "Too many code requests. Please try again later." });
  }

  const countryCode = process.env.PHONE_COUNTRY_CODE || "+91";
  if (!/^\+[1-9][0-9]{0,2}$/.test(countryCode)) {
    console.error("PHONE_COUNTRY_CODE must be a country calling code in +digits format.");
    return res.status(500).json({ error: "Phone verification is temporarily unavailable." });
  }
  try {
    const response = await callTwilioVerify("Verifications", {
      To: `${countryCode}${phoneNumber}`,
      Channel: "sms"
    });
    if (!response.ok) {
      console.error("Twilio Verify could not send a deletion code. HTTP status:", response.status);
      return res.status(502).json({ error: "Could not send a verification code. Check the phone number and try again." });
    }
    return res.json({ ok: true });
  } catch (error) {
    console.error("Twilio Verify request failed:", error.message);
    return res.status(502).json({ error: "Could not send a verification code. Please try again." });
  }
});

app.post("/api/deletions/confirm", async (req, res) => {
  const body = req.body || {};
  const target = deletionTable(body.type);
  const id = validId(body.id);
  const phoneNumber = phone(body.phone);
  const code = typeof body.code === "string" && /^[0-9]{4,10}$/.test(body.code) ? body.code : null;
  if (!target || !id || !phoneNumber || !code) {
    return res.status(400).json({ error: "Enter a valid item, phone number, and verification code." });
  }
  if (!twilioVerifyConfigured()) {
    return res.status(503).json({ error: "Owner phone verification is not configured. Please contact the website administrator." });
  }
  if (deletionRateLimited(`confirm:ip:${req.ip}`, 20) ||
      deletionRateLimited(`confirm:phone:${phoneNumber}`, 10)) {
    return res.status(429).json({ error: "Too many verification attempts. Please try again later." });
  }

  const countryCode = process.env.PHONE_COUNTRY_CODE || "+91";
  if (!/^\+[1-9][0-9]{0,2}$/.test(countryCode)) {
    console.error("PHONE_COUNTRY_CODE must be a country calling code in +digits format.");
    return res.status(500).json({ error: "Phone verification is temporarily unavailable." });
  }
  try {
    const response = await callTwilioVerify("VerificationCheck", {
      To: `${countryCode}${phoneNumber}`,
      Code: code
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 400 || response.status === 404 ||
        (response.ok && result.status !== "approved")) {
      return res.status(400).json({ error: "That code is invalid or expired. Request a new code and try again." });
    }
    if (!response.ok) {
      console.error("Twilio Verify could not check a deletion code. HTTP status:", response.status);
      return res.status(502).json({ error: "Could not verify the code. Please try again." });
    }
    const deleted = db.prepare(`DELETE FROM ${target.table} WHERE id = ? AND ${target.phoneColumn} = ?`)
      .run(id, phoneNumber);
    if (!deleted.changes) return res.status(404).json({ error: "This item no longer exists or does not match that phone number." });
    return res.json({ ok: true });
  } catch (error) {
    console.error("Twilio Verify check failed:", error.message);
    return res.status(502).json({ error: "Could not verify the code. Please try again." });
  }
});

function requireAdmin(req, res, next) {
  const expected = typeof process.env.ADMIN_KEY === "string" ? process.env.ADMIN_KEY.trim() : "";
  if (!expected) {
    return res.status(503).json({ error: "Admin deletion is not configured. Set the ADMIN_KEY environment variable." });
  }
  const provided = req.get("X-Admin-Key") || "";
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  if (providedBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(providedBuffer, expectedBuffer)) {
    return res.status(401).json({ error: "Invalid admin key." });
  }
  next();
}

app.get("/api/admin/reports", requireAdmin, (req, res) => {
  const rows = db.prepare(`
    SELECT id, record_type, record_id, reason, created
    FROM reports
    ORDER BY id DESC
    LIMIT 200
  `).all();
  res.json(rows);
});

app.get("/api/admin/contact-messages", requireAdmin, (req, res) => {
  const rows = db.prepare(`
    SELECT id, name, contact, message, created
    FROM contact_messages
    ORDER BY id DESC
    LIMIT 200
  `).all();
  res.json(rows);
});

app.delete("/api/jobs/:id", requireAdmin, (req, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(400).json({ error: "Choose a valid job." });
  const result = db.prepare("DELETE FROM jobs WHERE id = ?").run(id);
  if (!result.changes) return res.status(404).json({ error: "Job not found." });
  res.json({ ok: true });
});

app.delete("/api/workers/:id", requireAdmin, (req, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(400).json({ error: "Choose a valid worker." });
  const result = db.prepare("DELETE FROM workers WHERE id = ?").run(id);
  if (!result.changes) return res.status(404).json({ error: "Worker not found." });
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Kaam Match is running at http://localhost:${PORT}`);
  if (!mailerConfigured) {
    console.warn("Gmail contact alerts are disabled. Set MAIL_USER and MAIL_PASS.");
  } else {
    mailer.verify()
      .then(() => console.log(`Gmail contact alerts are ready for ${mailUser}.`))
      .catch(error => {
        console.error("Gmail SMTP authentication failed. Use a Google app password in MAIL_PASS:", error.message);
      });
  }
});