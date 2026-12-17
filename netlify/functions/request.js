// SOLI STUDIO – invio di una RICHIESTA (nessun pagamento sul sito).
// 1. Controlla i dati del cliente e la richiesta.
// 2. Ricalcola i prezzi dal catalogo su Supabase; spedizione fissa Italia 6,90 €.
// 3. Salva la richiesta con un codice (es. SOLI-4827-KQ7M), collegandola all'account se il cliente ha fatto l'accesso.
// 4. Manda in automatico: email di ricevuta al cliente + email di avviso a SOLI STUDIO (tramite Gmail).
//
// Variabili d'ambiente su Netlify:
//   SUPABASE_URL, SUPABASE_ANON_KEY   – catalogo e verifica accesso cliente
//   SUPABASE_SERVICE_ROLE_KEY         – SEGRETA: salva le richieste (mai nel sito)
//   GMAIL_USER                        – es. solii.studioo@gmail.com
//   GMAIL_APP_PASSWORD                – SEGRETA: "password per le app" di Google (16 lettere)

const crypto = require("crypto");

const SHIPPING_FLAT_IT = 6.90;
const PAYMENT_DAYS = 7; // giorni lavorativi per pagare dopo la conferma
const INSTAGRAM = "https://instagram.com/solii.studio";

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body)
});

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomChars = n => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");
const newCode = () => "SOLI-" + randomChars(4) + "-" + randomChars(4);
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const eur = n => Number(n).toFixed(2).replace(".", ",") + " €";
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function validateCustomer(c) {
  c = c && typeof c === "object" ? c : {};
  const out = {
    name: clean(c.name, 120),
    email: clean(c.email, 200).toLowerCase(),
    phone: clean(c.phone, 30),
    line1: clean(c.line1, 160),
    postal_code: clean(c.postal_code, 5),
    city: clean(c.city, 80),
    province: clean(c.province, 2).toUpperCase(),
    message: clean(c.message, 1000)
  };
  if (out.name.length < 2) return { error: "invalid_name" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) return { error: "invalid_email" };
  if (!/^[+0-9 ().-]{6,30}$/.test(out.phone)) return { error: "invalid_phone" };
  if (out.line1.length < 4) return { error: "invalid_address" };
  if (!/^\d{5}$/.test(out.postal_code)) return { error: "invalid_postal_code" };
  if (out.city.length < 2) return { error: "invalid_city" };
  if (!/^[A-Z]{2}$/.test(out.province)) return { error: "invalid_province" };
  return { customer: out };
}

function itemLine(i, lang) {
  const name = (i.name && (i.name[lang] || i.name.it)) || "";
  const opts = [i.color, i.yarn, i.size].filter(Boolean).join(" / ");
  const extra = [i.extra, i.note].filter(Boolean).join(" · ");
  return "• " + name + (opts ? " (" + opts + ")" : "") + " × " + i.qty + " – " + eur(i.unit_price * i.qty) + (extra ? "\n   " + extra : "");
}

function customerEmail(r, base) {
  const en = r.lang === "en";
  const L = en ? {
    subject: "I received your idea – " + r.code,
    hi: "Hi " + r.customer_name + ",",
    thanks: "thank you for sharing your idea with me! Here is the summary (code " + r.code + "):",
    ship: "Shipping within Italy",
    total: "Estimated total",
    next: "I will get back to you soon to define the details together. You don't need to pay anything now.",
    addr: "Delivery address",
    note: "Your message",
    questions: "Questions? Reply to this email or message me on Instagram: " + INSTAGRAM,
    track: "To follow your piece, create an account on the site and link it with this code and your email: " + base + "/#account",
    trackAcc: "You can follow your piece in My account: " + base + "/#account",
    bye: "See you soon,"
  } : {
    subject: "Ho ricevuto la tua idea – " + r.code,
    hi: "Ciao " + r.customer_name + ",",
    thanks: "grazie per avermi raccontato la tua idea! Ecco il riepilogo (codice " + r.code + "):",
    ship: "Spedizione in Italia",
    total: "Totale indicativo",
    next: "Ti ricontatto presto per definire insieme i dettagli. Non devi pagare nulla adesso.",
    addr: "Indirizzo di consegna",
    note: "Il tuo messaggio",
    questions: "Domande? Rispondi a questa email o scrivimi su Instagram: " + INSTAGRAM,
    track: "Per seguire la tua opera, crea un account sul sito e collegala con questo codice e la tua email: " + base + "/#account",
    trackAcc: "Puoi seguire la tua opera in Il mio account: " + base + "/#account",
    bye: "A presto,"
  };
  const a = r.shipping_address;
  const lines = [
    L.hi, "", L.thanks, "",
    ...r.items.map(i => itemLine(i, r.lang)),
    L.ship + ": " + eur(r.amount_shipping),
    L.total + ": " + eur(r.amount_total), "",
    L.next, "",
    L.addr + ": " + [a.line1, a.postal_code + " " + a.city + " (" + a.province + ")", "Italia"].join(", "),
    ...(r.message ? ["", L.note + ": " + r.message] : []),
    "", L.questions, (r.user_id ? L.trackAcc : L.track), "", L.bye, "SOLI STUDIO"
  ];
  const text = lines.join("\n");
  const html = '<div style="font-family:Georgia,serif;color:#243a55;font-size:15px;line-height:1.6;max-width:560px">' +
    lines.map(l => l === "" ? "<br>" : "<div>" + esc(l).replace(/\n/g, "<br>") + "</div>").join("") + "</div>";
  return { subject: L.subject, text, html };
}

function ownerEmail(r, base) {
  const a = r.shipping_address;
  const lines = [
    "Nuova idea/richiesta " + r.code + (r.user_id ? " (cliente con account)" : " (ospite)"), "",
    "Cliente: " + r.customer_name,
    "Email: " + r.customer_email,
    "Telefono: " + r.customer_phone,
    "Indirizzo: " + [a.line1, a.postal_code + " " + a.city + " (" + a.province + ")"].join(", "), "",
    "Articoli:", ...r.items.map(i => itemLine(i, "it")),
    "Spedizione: " + eur(r.amount_shipping),
    "Totale indicativo: " + eur(r.amount_total),
    ...(r.message ? ["", "Messaggio: " + r.message] : []), "",
    "Gestiscila dal pannello: " + base + "/#admin  (Ordini → Prepara email di conferma)"
  ];
  return { subject: "Nuova richiesta " + r.code + " – " + r.customer_name + " – " + eur(r.amount_total), text: lines.join("\n") };
}

async function sendEmails(r, base) {
  const user = (process.env.GMAIL_USER || "").trim();
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, ""); // Google la mostra con spazi: li togliamo
  if (!user || !pass) { console.error("[email] GMAIL_USER o GMAIL_APP_PASSWORD mancanti"); return false; }
  let nodemailer;
  try { nodemailer = require("nodemailer"); } catch (e) { console.error("[email] nodemailer non installato"); return false; }
  try {
    const tx = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
    const c = customerEmail(r, base), o = ownerEmail(r, base);
    await tx.sendMail({ from: '"SOLI STUDIO" <' + user + ">", to: r.customer_email, replyTo: user, subject: c.subject, text: c.text, html: c.html });
    try { await tx.sendMail({ from: '"SOLI STUDIO – sito" <' + user + ">", to: user, replyTo: r.customer_email, subject: o.subject, text: o.text }); } catch (e) { console.error("[email] avviso al negozio non inviato:", e && (e.code || ""), e && e.message); }
    return true;
  } catch (e) { console.error("[email] invio fallito:", e && (e.code || ""), e && (e.responseCode || ""), e && e.message); return false; }
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });

  const SB = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const ANON = process.env.SUPABASE_ANON_KEY;
  const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SB || !ANON || !SERVICE) { console.error("[richiesta] chiavi mancanti:", !SB ? "SUPABASE_URL" : "", !ANON ? "SUPABASE_ANON_KEY" : "", !SERVICE ? "SUPABASE_SERVICE_ROLE_KEY" : ""); return json(500, { error: "requests_not_configured" }); }

  let input;
  try { input = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "bad_request" }); }
  if (input.website) return json(200, { ok: true }); // campo trappola per i bot
  const lang = input.lang === "en" ? "en" : "it";
  const base = (process.env.URL || (event.headers && event.headers.origin) || "").replace(/\/$/, "");

  const v = validateCustomer(input.customer);
  if (v.error) return json(400, { error: v.error });
  const customer = v.customer;

  let userId = null;
  if (input.token) {
    try {
      const r = await fetch(SB + "/auth/v1/user", { headers: { apikey: ANON, Authorization: "Bearer " + input.token } });
      if (r.ok) { const u = await r.json(); if (u && u.id) userId = u.id; }
    } catch (e) { /* si procede come ospite */ }
  }

  // Limite anti-abuso: massimo 3 richieste all'ora per la stessa email.
  try {
    const since = new Date(Date.now() - 3600 * 1000).toISOString();
    const r = await fetch(SB + "/rest/v1/orders?select=id&customer_email=eq." + encodeURIComponent(customer.email) + "&created_at=gte." + encodeURIComponent(since), {
      headers: { apikey: SERVICE }
    });
    const rows = r.ok ? await r.json() : [];
    if (Array.isArray(rows) && rows.length >= 3) return json(429, { error: "too_many" });
  } catch (e) { /* in caso di errore si procede */ }

  let catalog = [];
  try {
    const pr = await fetch(SB + "/rest/v1/products?select=id,kind,price,name_it,name_en,variants,options,production_days,image_url&active=eq.true", { headers: { apikey: ANON } }).then(r => r.json());
    if (!Array.isArray(pr)) console.error("[richiesta] risposta catalogo inattesa:", JSON.stringify(pr).slice(0, 300));
    catalog = Array.isArray(pr) ? pr : [];
  } catch (e) { console.error("[richiesta] catalogo non leggibile:", e && e.message); return json(500, { error: "catalog_unavailable" }); }

  const rawItems = Array.isArray(input.items) ? input.items.slice(0, 20) : [];
  if (!rawItems.length) return json(400, { error: "empty_cart" });

  const items = [];
  let physical = false, amountItems = 0;
  for (const it of rawItems) {
    const prod = catalog.find(x => String(x.id) === String(it.id));
    const qty = Math.floor(Number(it.qty));
    if (!prod) return json(400, { error: "product_unavailable" });
    if (!(qty >= 1 && qty <= 10)) return json(400, { error: "invalid_quantity" });
    const options = prod.options || {};
    const variants = Array.isArray(prod.variants) ? prod.variants : [];
    const sel = it.selection && typeof it.selection === "object" ? it.selection : {};
    const color = clean(sel.color, 80), yarn = clean(sel.yarn, 80), size = clean(sel.size, 40);
    const optionPrice = (key, selected) => {
      if (!selected) return 0;
      const list = Array.isArray(options[key]) ? options[key] : [];
      const found = list.find(x => String(typeof x === "string" ? x : x.name) === selected);
      return found ? Number(typeof found === "string" ? 0 : found.price_delta || 0) : null;
    };
    if (color && !variants.some(x => String(x.name || "") === color)) return json(400, { error: "invalid_variant" });
    const yarnDelta = optionPrice("yarns", yarn), sizeDelta = optionPrice("sizes", size);
    if (yarnDelta === null || sizeDelta === null) return json(400, { error: "invalid_product_option" });
    const fields = Array.isArray(options.fields) ? options.fields : [];
    if (fields.includes("yarn") && !yarn) return json(400, { error: "missing_product_option" });
    if (fields.includes("size") && !size) return json(400, { error: "missing_product_option" });
    if (prod.kind !== "pattern") physical = true;
    const unit = Math.round((Number(prod.price) + yarnDelta + sizeDelta) * 100) / 100;
    amountItems += unit * qty;
    const variantImg = (variants.find(x => x.name === color) || {}).image_url;
    items.push({
      product_id: String(prod.id), name: { it: prod.name_it, en: prod.name_en },
      qty, unit_price: unit, color, yarn, size,
      extra: clean(sel.extra, 300), note: clean(it.note, 300),
      image_url: variantImg || prod.image_url || null,
      production_days: Number(prod.production_days) || null
    });
  }
  amountItems = Math.round(amountItems * 100) / 100;
  const amountShipping = physical ? SHIPPING_FLAT_IT : 0;
  const amountTotal = Math.round((amountItems + amountShipping) * 100) / 100;

  const row = {
    user_id: userId, status: "richiesta", payment_status: "in_attesa",
    customer_name: customer.name, customer_email: customer.email, customer_phone: customer.phone,
    shipping_address: { line1: customer.line1, postal_code: customer.postal_code, city: customer.city, province: customer.province, country: "IT" },
    items, amount_items: amountItems, amount_shipping: amountShipping, amount_total: amountTotal,
    currency: "EUR", lang, admin_note: customer.message ? "Messaggio cliente: " + customer.message : null
  };
  let saved = null;
  for (let attempt = 0; attempt < 3 && !saved; attempt++) {
    row.code = newCode();
    try {
      const r = await fetch(SB + "/rest/v1/orders", {
        method: "POST",
        headers: { apikey: SERVICE, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify(row)
      });
      if (r.ok) saved = row.code;
      else if (r.status !== 409) { const t = await r.text().catch(() => ""); console.error("[richiesta] salvataggio fallito:", r.status, t.slice(0, 600)); return json(500, { error: "request_save_failed", detail: r.status + " " + t.slice(0, 200) }); }
    } catch (e) { console.error("[richiesta] salvataggio fallito:", e && e.message); return json(500, { error: "request_save_failed" }); }
  }
  if (!saved) return json(500, { error: "request_save_failed" });

  const emailSent = await sendEmails({ ...row, message: customer.message }, base);
  return json(200, { ok: true, code: saved, emailSent, url: "/#thanks?order=" + encodeURIComponent(saved) + (emailSent ? "" : "&mail=0") });
};
