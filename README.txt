SOLI STUDIO — versione aggiornata: varianti colore, pesi e spedizione automatica

CONTENUTO
- index.html: sito e pannello amministratore aggiornati
- netlify/functions/checkout.js: calcolo della spedizione lato server
- supabase/migrations/20261202_product_weight_and_color_variants.sql: migrazione Supabase
- products.json: catalogo fallback vuoto

COSA CAMBIA
1. Il pannello non mostra più la scheda amministrativa "Spedizione".
2. Le categorie pubbliche sono caricate da Supabase: le categorie dimostrative statiche sono state rimosse.
3. Nel form prodotto si inserisce il peso in grammi.
4. Si inseriscono i colori una sola volta nel campo varianti e si carica una foto per ciascun colore; il campo duplicato “Chiedi il colore” è stato rimosso.
5. Nuova scheda Pattern nell’admin: crea/modifica/nascondi/elimina pattern, carica copertina e PDF. I pattern vengono mostrati nella pagina Pattern del negozio.
5. Il cliente sceglie il colore tramite pallino; la foto della variante viene mostrata e il colore selezionato viene incluso nei dati inviati al checkout.
6. Il carrello somma peso prodotto x quantità, aggiunge 500 g una sola volta per ordine e applica la tabella tariffaria fornita (Italia e UE).
7. Il checkout Netlify ricalcola il peso e la tariffa sul server usando il catalogo Supabase, senza fidarsi del prezzo o del peso inviato dal browser.

INSTALLAZIONE
A. BACKUP
Prima di procedere, conserva una copia del sito attualmente pubblicato e del database.

B. SUPABASE
1. Apri il progetto Supabase corretto.
2. SQL Editor > New query.
3. Apri e incolla TUTTO il file:
   supabase/migrations/20261202_product_weight_and_color_variants.sql
4. Esegui. La query aggiunge weight_g e variants alla tabella products, abilita policy RLS per lettura pubblica dei record attivi e CRUD admin su products/categories/faqs, e crea/verifica il bucket product-images con lettura pubblica e scrittura riservata agli admin.
5. Se la query fallisce su public.is_admin(), non rimuovere la protezione: significa che la funzione admin nel progetto ha un nome/schema diverso e va adattata alla funzione reale prima di consentire CRUD o upload.

C. NETLIFY
1. Pubblica il contenuto di questa cartella (non lo ZIP compresso) nel sito Netlify, oppure aggiorna il repository Git collegato.
2. Mantieni le variabili d'ambiente già configurate: STRIPE_SECRET_KEY, SUPABASE_URL, SUPABASE_ANON_KEY.
3. Verifica che SUPABASE_URL e SUPABASE_ANON_KEY siano del medesimo progetto Supabase usato dal sito.

D. PANNELLO
1. Accedi con l'account admin e apri /#admin.
2. Crea prima le categorie desiderate: le vecchie categorie demo non sono più hardcoded nel sito.
3. Crea/modifica ogni prodotto e inserisci il peso in grammi.
4. Per i colori, scrivi i nomi separati da virgola (es. Azzurro, Blu notte, Panna) e seleziona una foto per ciascuno, nello stesso ordine. Per un prodotto già esistente, se non ricarichi una foto variante, la foto precedente viene mantenuta se il nome del colore coincide.
5. I prodotti esistenti avranno weight_g=0 dopo la migrazione: aprili e assegna il peso reale prima di accettare ordini.

TARIFFE APPLICATE (Italia e UE)
0–1 kg €5,65; 1–2 kg €5,90; 2–3 kg €6,70; 3–5 kg €7,30;
5–10 kg €10,40; 10–15 kg €11,70; 15–20 kg €12,30;
20–30 kg €14,80; 30–40 kg €28,30; 40–50 kg €32,30; 50–70 kg €39,70.
Il pacco aggiunge 500 g una sola volta. Per pesi oltre 70 kg il checkout blocca l'ordine. Gli articoli digitali di tipo pattern non aggiungono peso né spedizione.

VERIFICHE OBBLIGATORIE PRIMA DI ATTIVARE LE VENDITE
- Testa creazione/modifica/eliminazione categoria e prodotto dall'admin.
- Testa upload immagini varianti e selezione pallino sul sito.
- Testa un prodotto da 250 g: peso pacco 750 g e spedizione €5,65.
- Testa due unità da 250 g: peso pacco 1.000 g e spedizione €5,65.
- Testa 1.150 g di prodotti: peso pacco 1.650 g e spedizione €5,90.
- Completa un pagamento Stripe in modalità test e controlla che l'importo di spedizione sia corretto.

LIMITI/NOTE
- La tariffa è identica per Italia e Unione Europea come confermato dall'utente; controllare comunque che il servizio postale scelto accetti effettivamente tutte le destinazioni.
- La creazione prodotti/categorie dipende dalle policy RLS già presenti sulle tabelle categories/products e dalla funzione public.is_admin(). La migrazione non indebolisce tali policy. Se le operazioni admin continuano a fallire, leggere il messaggio Supabase restituito nel pannello e correggere le policy esistenti in modo mirato.
- Le foto delle varianti sono memorizzate nel bucket pubblico product-images; non caricare dati personali o immagini private.
- Le pagine legali restano una bozza da far verificare prima della vendita.

NOTA PATTERN: i PDF sono caricati nel bucket privato pattern-files. La sezione catalogo e la gestione admin sono presenti; il rilascio automatico del download al cliente dopo il pagamento richiede ancora una funzione server/webhook dedicata e non è attivato in questa versione. Fino ad allora non attivare la vendita automatica dei PDF.


AGGIORNAMENTO PERSONALIZZAZIONE PRODOTTI
- Ogni prodotto ora ha production_days (giorni) e gallery (JSON array di URL).
- L'amministratore può caricare fino a 6 foto aggiuntive nella galleria; ogni variante colore mantiene la propria foto dedicata.
- Cliccando una scheda nello Shop si apre la pagina/modal dettaglio: il cliente sceglie colore, filato e taglia PRIMA di aggiungere al carrello.
- Filati e taglie accettano supplementi nel formato Nome:prezzo, separati da virgole. Esempio: Cotone:0, Merino:5, Alpaca:8; S:0, M:2, L:4.
- Il prezzo si aggiorna nella pagina prodotto. Il checkout Netlify ricalcola i supplementi usando i dati del catalogo Supabase, senza fidarsi del prezzo del browser.
- Il tempo di realizzazione è impostato per ogni prodotto in giorni; non viene più mostrata la promessa fissa di due settimane.
- Migrazione aggiuntiva da eseguire: supabase/migrations/20261202_product_customization_gallery.sql.
- Non pubblicare fino a quando la migrazione è eseguita e i test di selezione, prezzo, foto, carrello e checkout sono superati.


PERMESSI SQL (errore permission denied)
La migrazione 20261202_product_customization_gallery.sql include GRANT SELECT per anon e GRANT CRUD per authenticated sulle tabelle products/categories/faqs. Questi privilegi SQL NON disattivano RLS: le policy RLS continuano a decidere quali righe/azioni sono consentite. Se l'account non viene riconosciuto da public.is_admin(), le scritture resteranno bloccate e va corretta la funzione/associazione admin, non disattivata RLS.


AGGIORNAMENTO GALLERIA E COLORE PREDEFINITO
- Nel modulo prodotto, inserisci i nomi dei colori e carica una foto per ciascuno, nello stesso ordine.
- Nel campo "Colore predefinito della foto principale" scrivi il nome esatto del colore che deve apparire all’apertura della scheda. Se lasci vuoto, viene usato il primo colore.
- Le foto della galleria (fino a 6) sono indipendenti dalle varianti: restano fisse quando si cambia colore.
- Nella scheda prodotto, la foto grande cambia quando si seleziona un pallino colore; le miniature sottostanti restano quelle della galleria.
- Non è necessaria una nuova migrazione Supabase per questa modifica: il colore predefinito viene salvato nel JSONB options già esistente.


AGGIORNAMENTO PRIVACY E PAGINE LEGALI (3 dicembre 2026)
- Google Fonts rimosso: i caratteri sono ospitati nella cartella /fonts del sito.
  DM Sans e Playfair Display sono già inclusi.
- Riscritte Privacy Policy, Cookie Policy, Termini e condizioni, Spedizioni e resi (con modulo di recesso), in IT e EN.
- Footer: aggiunta riga con i dati del venditore.
- Carrello: aggiunto avviso con link a Termini, Spedizioni e resi, Privacy Policy prima del pulsante di pagamento.
- Nessun banner cookie: il sito usa solo localStorage tecnico (soliCart, soliSession, soliAuthSeen).
  Se aggiungi Analytics, pixel, mappe o video incorporati serve un banner con consenso preventivo.

SEGNAPOSTO DA COMPLETARE IN index.html (cerca le parentesi quadre)
- [RAGIONE SOCIALE] e [NUMERO RUC]  (footer, privacy, termini, modulo di recesso)
- [INDIRIZZO PER I RESI] / [RETURN ADDRESS]
- [DA COMPLETARE ...] / [TO COMPLETE ...]: Paese di partenza delle spedizioni, IVA all'importazione e dazi
- Le FAQ mostrate sul sito arrivano da Supabase se la tabella faqs contiene righe: in tal caso aggiorna
  lì le risposte "Come posso pagare?" e "Posso restituire o cambiare un articolo?".


AGGIORNAMENTO SICUREZZA (3 dicembre 2026)
- Eseguire in Supabase SQL Editor: supabase/migrations/20261203_security_orders_settings.sql
  Attiva le regole RLS su orders e settings (solo admin). In fondo al file ci sono 4 query di controllo:
  la prima deve restituire zero righe; la terza mostra is_admin(), che non deve usare user_metadata.
- netlify.toml: aggiunte intestazioni di sicurezza (anti-iframe, nosniff, referrer, HTTPS).
- Chiavi: nella pagina c'è solo la chiave "publishable" di Supabase, che è pubblica per natura.
  La chiave segreta di Stripe resta solo nelle variabili d'ambiente di Netlify. Mai mettere nel sito
  la chiave service_role / sb_secret_ di Supabase né sk_live_ di Stripe.


FUNZIONE DI RECESSO (art. 54-bis Codice del Consumo) – 4 dicembre 2026
- In fondo a ogni pagina: "Hai cambiato idea? ... Recedi dal contratto qui" -> pagina #withdraw.
- Il cliente compila nome, email, numero/data ordine, articoli; preme "Conferma recesso";
  riceve subito una ricevuta con codice, data e ora (scaricabile in .txt). Non serve account.
- Le richieste si salvano in Supabase (tabella withdrawals) e compaiono nel Pannello > Recessi.
- DA FARE UNA VOLTA:
  1. Supabase SQL Editor: eseguire supabase/migrations/20261204_withdrawals.sql
  2. Netlify: Forms > Enable form detection, poi fare un nuovo deploy.
     Poi Forms > Form notifications > Add notification > Email: solii.studioo@gmail.com
     (cosi ricevi un'email per ogni recesso).
- Dopo ogni recesso: rispondere al cliente (pulsante "Rispondi" nel pannello) con le istruzioni.


PREFERITI, ACCOUNT, ORDINI (4 dicembre 2026)
- Cuore in alto (contatore) e su ogni prodotto; pagina #favorites. Senza account: salvati nel
  browser (soliFavs). Con account: salvati in Supabase (tabella favorites) e uniti a quelli locali.
- Footer in 3 gruppi: Negozio / Aiuto / Legale.
- Carrello -> "Procedi all'ordine" -> scelta "Continua senza account" / "Accedi o crea un account"
  -> modulo dati di consegna (Italia) -> "Ordine con obbligo di pagare".
- Ogni ordine ha un codice SOLI-XXXX-XXXX mostrato nella pagina di ringraziamento.
- Il mio account (#account): I miei ordini con stato (Ricevuto, In lavorazione, Spedito, Consegnato,
  Annullato, Rimborsato), tracciamento Poste, "Ricompra", "Recedi"; modulo per collegare un ordine
  fatto senza account (codice + email dell'ordine).
- Pannello > Ordini: cambi stato e inserisci il codice di tracciamento, poi "Salva".

DA FARE UNA VOLTA
1. Supabase SQL Editor: eseguire supabase/migrations/20261204_orders_accounts_favorites.sql
   (in fondo deve mostrare favorites e orders con rowsecurity = true).
2. Netlify > Environment variables: aggiungere SUPABASE_SERVICE_ROLE_KEY
   (Supabase > Project Settings > API keys > chiave "service_role"/"secret"). E' SEGRETA:
   va SOLO su Netlify, mai nel sito, in chat o nei file.
3. Per provare senza pagamento: aggiungere ORDERS_TEST_MODE = true, fare un ordine di prova,
   controllare Pannello > Ordini e Il mio account, poi CANCELLARE la variabile (altrimenti
   chiunque potrebbe creare ordini senza pagare). Gli ordini di prova sono segnati "ORDINE DI PROVA".
4. Il pagamento vero (2Checkout) si collega in checkout.js nel punto indicato "Pagamento".


RICHIESTE AL POSTO DEI PAGAMENTI (15 dicembre 2026)
- Sul sito NON si paga. Carrello = "La tua richiesta" -> "Inizia la tua richiesta" -> modulo -> "Invia richiesta".
- Spedizione fissa Italia 6,90 EUR per richiesta (FLAT_SHIP_IT in index.html, SHIPPING_FLAT_IT in netlify/functions/request.js).
- Dopo l'invio, in automatico via Gmail: email di riepilogo al cliente + email di avviso a te.
- Pannello > Ordini:
  * "Dati per il pagamento" (IBAN, BIC, intestatario, PayPal) salvati sul dispositivo.
  * "Prepara email di conferma": data inizio, tempi, totale -> si apre la tua app di posta con l'email
    gia scritta (disclaimer, totale, scadenza 7 giorni lavorativi, bonifico/PayPal, fattura). La richiesta
    diventa "Confermata - in attesa di pagamento".
  * "Segna come pagata" -> "Pagata - in lavorazione".
  * Le richieste non pagate entro la scadenza diventano ROSSE: "Annulla (scaduta) e avvisa".
- Stati: Richiesta ricevuta, Confermata, Pagata - in lavorazione, Spedita, Consegnata, Annullata, Rimborsata.

DA FARE UNA VOLTA
1. Supabase SQL Editor: eseguire supabase/migrations/20261215_requests.sql
2. Google: attivare la Verifica in due passaggi su solii.studioo@gmail.com, poi creare una
   "Password per le app" (myaccount.google.com/apppasswords).
3. Netlify > Environment variables: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
   GMAIL_USER (solii.studioo@gmail.com), GMAIL_APP_PASSWORD (la password per le app). Poi nuovo deploy.
4. La vecchia funzione checkout.js non serve piu (sostituita da request.js).


DATI DEL VENDITORE (15 dicembre 2026)
- Sul sito NON compaiono ragione sociale, RUC e sede legale. Footer: "SOLI STUDIO · email".
- Privacy: titolare "Alessia Soli, che opera con il marchio SOLI STUDIO" + email.
- Ragione sociale, RUC e sede si inseriscono nel Pannello > Ordini > "Dati del venditore e per il pagamento"
  (salvati sul dispositivo) e compaiono SOLO in fondo all'email di conferma che mandi tu.
- Pagina "Note legali" eliminata (testo conservato in supabase/note_legali_rimosse.json).
.
.
