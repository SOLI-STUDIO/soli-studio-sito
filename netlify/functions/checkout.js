// SOLI STUDIO – checkout.
// 1. Controlla i dati del cliente e il carrello.
// 2. Ricalcola prezzi e spedizione dal catalogo su Supabase (il cliente non può modificarli).
// 3. Salva l'ordine con un codice (es. SOLI-4827-KQ7M), collegandolo all'account se il cliente ha fatto l'accesso.
// 4. Avvia il pagamento (2Checkout, da collegare).
//
// Variabili d'ambiente su Netlify:
//   SUPABASE_URL, SUPABASE_ANON_KEY            – lettura catalogo e verifica accesso cliente
//   SUPABASE_SERVICE_ROLE_KEY                  – SEGRETA: serve per salvare gli ordini (mai nel sito)
//   PAYMENT_PROVIDER                           – vuota finché il pagamento non è collegato
//   ORDERS_TEST_MODE=true                      – SOLO PER PROVE: crea ordini senza pagamento (stato "ricevuto")

const crypto = require("crypto");

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body)
});

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // senza 0/O e 1/I
const randomChars = n => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");
const newOrderCode = () => "SOLI-" + randomChars(4) + "-" + randomChars(4);

const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

function validateCustomer(c) {
  c = c && typeof c === "object" ? c : {};
  const out = {
    name: clean(c.name, 120),
    email: clean(c.email, 200).toLowerCase(),
    phone: clean(c.phone, 30),
    line1: clean(c.line1, 160),
    postal_code: clean(c.postal_code, 5),
    city: clean(c.city, 80),
    province: clean(c.province, 2).toUpperCase()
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

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });

  const SB = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const ANON = process.env.SUPABASE_ANON_KEY;
  const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const PROVIDER = (process.env.PAYMENT_PROVIDER || "").toLowerCase();
  const TEST_MODE = String(process.env.ORDERS_TEST_MODE || "").toLowerCase() === "true";

  // Senza un sistema di pagamento (e fuori dalla modalità prova) non si creano ordini.
  if (!PROVIDER && !TEST_MODE) return json(503, { error: "not_configured" });
  if (!SB || !ANON || !SERVICE) return json(500, { error: "orders_not_configured" });

  let input;
  try { input = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "bad_request" }); }
  const lang = input.lang === "en" ? "en" : "it";

  const base = (process.env.URL || (event.headers && event.headers.origin) || "").replace(/\/$/, "");
  if (!base) return json(500, { error: "no_site_url" });

  const v = validateCustomer(input.customer);
  if (v.error) return json(400, { error: v.error });
  const customer = v.customer;

  // Cliente con account: si verifica il token sul server e si collega l'ordine all'account.
  let userId = null;
  if (input.token) {
    try {
      const r = await fetch(SB + "/auth/v1/user", { headers: { apikey: ANON, Authorization: "Bearer " + input.token } });
      if (r.ok) { const u = await r.json(); if (u && u.id) userId = u.id; }
    } catch (e) { /* si procede come ospite */ }
  }

  // Catalogo dal database (solo prodotti attivi).
  let catalog = [];
  try {
    const pr = await fetch(SB + "/rest/v1/products?select=id,kind,price,name_it,name_en,weight_g,variants,options,production_days,image_url&active=eq.true", { headers: { apikey: ANON } }).then(r => r.json());
    catalog = Array.isArray(pr) ? pr : [];
  } catch (e) { return json(500, { error: "catalog_unavailable" }); }

  const rawItems = Array.isArray(input.items) ? input.items.slice(0, 20) : [];
  if (!rawItems.length) return json(400, { error: "empty_cart" });

  const items = [];
  let productGrams = 0, amountItems = 0;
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
    if (prod.kind !== "pattern") {
      if (!(Number(prod.weight_g) > 0)) return json(400, { error: "product_weight_missing" });
      productGrams += Number(prod.weight_g) * qty;
    }
    const unit = Math.round((Number(prod.price) + yarnDelta + sizeDelta) * 100) / 100;
    amountItems += unit * qty;
    const variantImg = (variants.find(x => x.name === color) || {}).image_url;
    items.push({
      product_id: String(prod.id),
      name: { it: prod.name_it, en: prod.name_en },
      qty, unit_price: unit,
      color, yarn, size,
      extra: clean(sel.extra, 300),
      note: clean(it.note, 300),
      image_url: variantImg || prod.image_url || null,
      production_days: Number(prod.production_days) || null
    });
  }

  let amountShipping = 0;
  if (productGrams > 0) {
    const kg = (productGrams + 500) / 1000; // imballaggio una sola volta
    const bands = [[1,5.65],[2,5.90],[3,6.70],[5,7.30],[10,10.40],[15,11.70],[20,12.30],[30,14.80],[40,28.30],[50,32.30],[70,39.70]];
    const band = bands.find(([max]) => kg <= max);
    if (!band) return json(400, { error: "parcel_too_heavy" });
    amountShipping = band[1];
  }
  amountItems = Math.round(amountItems * 100) / 100;
  const amountTotal = Math.round((amountItems + amountShipping) * 100) / 100;

  // Salvataggio ordine (riprova se il codice esistesse già).
  const row = {
    user_id: userId,
    status: TEST_MODE && !PROVIDER ? "ricevuto" : "in_attesa_pagamento",
    payment_status: TEST_MODE && !PROVIDER ? "prova" : "in_attesa",
    customer_name: customer.name,
    customer_email: customer.email,
    customer_phone: customer.phone,
    shipping_address: { line1: customer.line1, postal_code: customer.postal_code, city: customer.city, province: customer.province, country: "IT" },
    items,
    amount_items: amountItems,
    amount_shipping: amountShipping,
    amount_total: amountTotal,
    currency: "EUR",
    lang
  };
  let saved = null;
  for (let attempt = 0; attempt < 3 && !saved; attempt++) {
    row.code = newOrderCode();
    try {
      const r = await fetch(SB + "/rest/v1/orders", {
        method: "POST",
        headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify(row)
      });
      if (r.ok) saved = row.code;
      else if (r.status !== 409) return json(500, { error: "order_save_failed" });
    } catch (e) { return json(500, { error: "order_save_failed" }); }
  }
  if (!saved) return json(500, { error: "order_save_failed" });

  const thanksUrl = base + "/#thanks?order=" + encodeURIComponent(saved);

  if (!PROVIDER && TEST_MODE) return json(200, { url: thanksUrl, code: saved, test: true });

  // ===== Pagamento =====
  // Qui verrà collegato 2Checkout: si crea il pagamento con importo amountTotal e riferimento "saved",
  // e la sua notifica (webhook) porterà l'ordine da "in_attesa_pagamento" a "ricevuto".
  return json(503, { error: "not_configured", code: saved });
};
