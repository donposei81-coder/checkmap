// Parcours complet de CheckMap dans un vrai navigateur, avec les vrais services en ligne
// (fonds de carte, adresses, itinéraires, zones de marche, lieux, fiche de l'adresse).
// Résultat : verification/rapport.json et des captures PNG.
// Usage : servir l'appli (ex. python3 -m http.server 8080), puis node outils/verification/verifier.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const SITE = process.env.SITE || 'http://127.0.0.1:8080/';
const DONNEES = process.env.DONNEES || 'https://donposei81-coder.github.io/checkmap/';   // lieux/ et freq/ publiés
const SORTIE = process.env.SORTIE || 'verification';
const LIEUX_DIR = process.env.LIEUX_DIR || '';   // lieux recalculés pour l'essai (sinon ceux publiés en ligne)
const AIR_DIR = process.env.AIR_DIR || '';       // qualité de l'air calculée pour l'essai (sinon celle publiée en ligne)
fs.mkdirSync(SORTIE, { recursive: true });

const rapport = { site: SITE, debut: new Date().toISOString(), scenarios: [] };
const pause = ms => new Promise(r => setTimeout(r, ms));
// Attente d'une condition dans la page. page.waitForFunction de Playwright passe par eval(),
// que la politique de sécurité de l'appli (CSP) interdit : on interroge la page à intervalles réguliers.
async function attendre(page, fn, arg, { timeout = 30000 } = {}){
  const fin = Date.now() + timeout;
  for (;;) {
    try { if (await page.evaluate(fn, arg)) return true; } catch {}
    if (Date.now() > fin) throw new Error('délai dépassé');
    await pause(250);
  }
}
// Captures en JPEG ; avec AFFICHER_CAPTURES=1 elles sont aussi écrites dans le journal (base64), lisibles sans télécharger l'artefact
const captures = [];
async function capture(page, nom){
  const f = `${SORTIE}/${nom}.jpg`;
  await page.screenshot({ path: f, type: 'jpeg', quality: 70 });
  captures.push(f);
}
// Exemples de réponses brutes de la Géoplateforme, pour contrôler leur format
rapport.exemples = {};
for (const [nom, url] of [
  ['adresse-lyon', 'https://data.geopf.fr/geocodage/reverse?lat=45.757800&lon=4.832000&index=address&limit=1'],
  ['adresse-paris', 'https://data.geopf.fr/geocodage/reverse?lat=48.867450&lon=2.363620&index=address&limit=1'],
  ['recherche-montmartre', 'https://data.geopf.fr/geocodage/search?q=montmartre&limit=3&index=address,poi&autocomplete=1&lat=48.86745&lon=2.36362']
]) {
  try { rapport.exemples[nom] = JSON.stringify(await (await fetch(url)).json()).slice(0, 2500); } catch (e) { rapport.exemples[nom] = String(e); }
}
// Réponses brutes de la recherche (sans position et autour de République), pour régler l'ordre des suggestions hors ligne
const RECHERCHES = ['15 rue nationale lille', 'montmartre', 'gare de lyon', 'place bellecour', 'tour eiffel', 'hopital rennes', 'hopital ren',
  '5 avenue anatole france', 'fort-de-france', 'mairie de bordeaux', 'rue de la gare', 'bastille', 'lyon', 'marseille vieux port', 'chu rennes', 'aeroport nice'];
rapport.brut = {};
if (process.env.AFFICHER_BRUT) for (const q of RECHERCHES) {
  const url = `https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q)}&limit=10&index=address,poi&autocomplete=1`;
  try {
    rapport.brut[q] = { sans: await (await fetch(url)).json(), avec: await (await fetch(url + '&lat=48.86745&lon=2.36362')).json() };
  } catch (e) { rapport.brut[q] = String(e); }
}
if (process.env.AFFICHER_BRUT) console.log('BRUT ' + JSON.stringify(rapport.brut));
delete rapport.brut;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function contexte(mobile){
  const ctx = await browser.newContext(mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', acceptDownloads: true }
    : { viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', acceptDownloads: true });
  // Blocs d'infos repliés par défaut depuis la version 1.1 : dépliés ici pour en lire le contenu
  // Écran d'accueil déjà vu : il ne masque pas la carte pendant le parcours
  await ctx.addInitScript(() => { localStorage.setItem('cm:accueil', '1'); });
  await ctx.addInitScript(() => { if (!localStorage.getItem('cm:deplie')) localStorage.setItem('cm:deplie', JSON.stringify(['secRisks', 'secPrice', 'secEcoles', 'secEnv', 'secAcc', 'secSoir'])); });
  // Les fichiers de lieux, de fréquences et de qualité de l'air ne sont pas dans le dépôt : on prend ceux publiés en ligne
  await ctx.route(/\/(lieux|freq|air)\//, async route => {
    const u = new URL(route.request().url());
    const local = LIEUX_DIR && u.pathname.replace(/^.*?\/lieux\//, LIEUX_DIR + '/');
    if (local && /\/lieux\//.test(u.pathname) && fs.existsSync(local)) return route.fulfill({ status: 200, body: fs.readFileSync(local), contentType: local.endsWith('.json') ? 'application/json' : 'text/plain' });
    if (AIR_DIR && /\/air\//.test(u.pathname)) {
      const f = u.pathname.replace(/^.*?\/air\//, AIR_DIR + '/');
      return fs.existsSync(f) ? route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: 'application/json' }) : route.fulfill({ status: 404, body: 'absent' });
    }
    const cible = new URL(u.pathname.replace(/^.*?\/(lieux|freq|air)\//, '$1/'), DONNEES).href;
    try { await route.fulfill({ response: await route.fetch({ url: cible }) }); } catch { await route.abort(); }
  });
  return ctx;
}
function suivre(page, s){
  s.hotes = {}; s.erreurs = [];
  page.on('request', r => { const h = new URL(r.url()).host; s.hotes[h] = (s.hotes[h] || 0) + 1; });
  page.on('requestfailed', r => s.erreurs.push(`échec ${r.url().slice(0, 150)} ${(r.failure() || {}).errorText || ''}`));
  page.on('response', r => { if (r.status() >= 400) s.erreurs.push(`${r.status()} ${r.url().slice(0, 150)}`); });
  page.on('pageerror', e => s.erreurs.push(`js ${e.message}`));
  // Toute ressource refusée par la politique de sécurité (CSP) est signalée
  page.on('console', m => { if (/Content Security Policy/.test(m.text())) s.erreurs.push(`js CSP ${m.text().slice(0, 200)}`); });
  page.on('console', m => { if (m.type() === 'error') s.erreurs.push(`console ${m.text().slice(0, 200)}`); });
}
const etat = page => page.evaluate(() => {
  const t = id => { const e = document.getElementById(id); return e && !e.hidden ? e.innerText.replace(/\s*\n+\s*/g, ' | ').trim() : null; };
  return {
    score: t('scoreV'), adresse: t('placeLabel'), erreur: t('err'), statut: t('status'),
    q15: t('q15'), trajets: t('trips'), fiche: t('fiche'),
    marqueurs: document.querySelectorAll('.pm, .cl').length,
    epingles: document.querySelectorAll('.pm').length,
    resume: t('brief'),
    zonesMarche: document.querySelectorAll('.leaflet-overlay-pane path').length,
    carteGL: !!document.querySelector('canvas.maplibregl-canvas'),
    planSecours: !!document.querySelector('img.leaflet-tile[src*="wmts"]'),
    choixFonds: document.querySelectorAll('.leaflet-control-layers').length,
    mentions: (document.querySelector('.leaflet-control-attribution') || {}).innerText,
    theme: document.body.className
  };
});
async function attendreScore(page){
  await attendre(page, () => /\d/.test(document.getElementById('scoreV').textContent) || !document.getElementById('err').hidden, null, { timeout: 70000 }).catch(() => {});
}

// 1. Parcours sur téléphone, à plusieurs adresses
const ADRESSES = [
  { nom: 'paris-republique', hash: '#lat=48.86745&lon=2.36362&r=800' },
  { nom: 'lyon-bellecour', hash: '#lat=45.75780&lon=4.83200&r=800' },
  { nom: 'fort-de-france', hash: '#lat=14.60370&lon=-61.07310&r=800' },
  { nom: 'loches', hash: '#lat=47.12830&lon=0.99520&r=1500' }
];
const LIEUX = [
  { id: 'p1', kind: 'travail', name: 'Bureau', c: [48.8738, 2.2950], label: 'Place Charles de Gaulle, Paris' },
  { id: 'p2', kind: 'ecole', name: 'École', c: [48.8650, 2.3700], label: 'Paris 11e' },
  { id: 'p3', kind: 'famille', name: 'Famille à Lyon', c: [45.7640, 4.8357], label: 'Lyon' }
];
for (const a of ADRESSES) {
  const s = { nom: a.nom, appareil: 'téléphone' }; rapport.scenarios.push(s);
  const ctx = await contexte(true), page = await ctx.newPage(); suivre(page, s);
  await page.addInitScript(l => { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('cm:accueil', '1'); localStorage.setItem('cm:places', JSON.stringify(l)); sessionStorage.setItem('init', '1'); } }, LIEUX);
  const t0 = Date.now();
  await page.goto(SITE + 'index.html' + a.hash);
  await attendreScore(page);
  s.secondesScore = (Date.now() - t0) / 1000;
  await attendre(page, () => { const q = document.getElementById('q15'); return q && !q.hidden; }, null, { timeout: 30000 }).catch(() => {});
  await attendre(page, () => !/…/.test(document.getElementById('trips').innerText), null, { timeout: 30000 }).catch(() => {});
  await pause(6000);
  Object.assign(s, await etat(page));
  await capture(page, `${a.nom}-telephone`);
  await ctx.close();
}

// 2. Le plan (relief des bâtiments, de près) et l'affichage d'une seule catégorie, sur ordinateur
{
  const s = { nom: 'plan-et-categorie', appareil: 'ordinateur' }; rapport.scenarios.push(s);
  const ctx = await contexte(false), page = await ctx.newPage(); suivre(page, s);
  await page.goto(SITE + 'index.html#lat=45.75780&lon=4.83200&r=500');
  await attendreScore(page); await pause(6000);
  Object.assign(s, await etat(page));
  await capture(page, 'plan-quartier');
  // une seule catégorie : le bandeau apparaît et seules ses épingles restent
  const cat = await page.evaluate(() => { const b = [...document.querySelectorAll('#cats [data-go]')].find(x => !x.disabled); if (!b) return null; b.click(); return b.dataset.go; });
  await pause(2500);
  s.categorie = cat;
  s.bandeau = await page.evaluate(() => { const f = document.getElementById('focus'); return f && !f.hidden ? f.innerText.replace(/\s*\n+\s*/g, ' | ') : null; });
  s.pictosAffiches = await page.evaluate(() => [...new Set([...document.querySelectorAll('.pm path, .cl.one path')].map(p => p.getAttribute('d')).filter(d => !d.startsWith('M15 36.5')))].length);
  await capture(page, 'une-categorie');
  // itinéraire à pied vers un lieu, tracé sur le plan (et non sur un site extérieur)
  await page.evaluate(() => { const m = [...document.querySelectorAll('.leaflet-marker-icon.pm')].pop(); if (m) m.click(); });
  await pause(1000);
  s.lienExterne = await page.evaluate(() => !!document.querySelector('.leaflet-popup a[href*="openstreetmap.org/directions"]'));
  await page.evaluate(() => { const b = document.querySelector('.pop [data-route]'); if (b) b.click(); });
  await attendre(page, () => document.querySelector('path.route') || !/Calcul/.test(document.getElementById('focus').innerText), null, { timeout: 20000 }).catch(() => {});
  await pause(3000);
  s.itineraire = await page.evaluate(() => ({ trace: document.querySelectorAll('path.route').length, bandeau: document.getElementById('focus').innerText.replace(/\s*\n+\s*/g, ' | ') }));
  await capture(page, 'itineraire');
  await page.click('[data-route-off]').catch(() => {});
  await pause(800);
  await page.click('[data-focus-off]').catch(() => {});
  // de près : bâtiments en relief
  for (let i = 0; i < 2; i++) { await page.click('.leaflet-control-zoom-in'); await pause(1200); }
  await pause(5000);
  await capture(page, 'plan-de-pres');
  // toutes les catégories, à Paris : nombre de lieux trouvés pour chacune
  await page.goto(SITE + 'index.html#lat=48.86745&lon=2.36362&r=800');
  await attendreScore(page); await pause(2000);
  await page.evaluate(() => document.querySelector('[data-pack=all]').click());
  await pause(3000);
  s.toutesCategories = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cats .cat')].map(c => [c.querySelector('.nm').innerText.trim(), c.querySelector('.meta').innerText.trim()])));
  await capture(page, 'toutes-categories');
  await ctx.close();
}

// 3. Recherche d'adresse : suggestions puis recherche validée
{
  const s = { nom: 'recherche', appareil: 'ordinateur', suggestions: {}, recherches: {} }; rapport.scenarios.push(s);
  const ctx = await contexte(false), page = await ctx.newPage(); suivre(page, s);
  await page.goto(SITE + 'index.html#lat=48.86745&lon=2.36362&r=800');
  await attendreScore(page);
  for (const q of ['15 rue nationale lille', 'montmartre', 'gare de lyon', 'place bellecour', 'tour eiffel', 'hopital rennes', '5 avenue anatole france', 'fort-de-france']) {
    await page.fill('#q', ''); await page.type('#q', q, { delay: 30 });
    await attendre(page, () => !document.getElementById('sugg').hidden && document.querySelector('#sugg li'), null, { timeout: 12000 }).catch(() => {});
    await pause(900);
    s.suggestions[q] = await page.$$eval('#sugg li', l => l.map(x => x.innerText.replace(/\s*\n\s*/g, ' / ')));
  }
  await capture(page, 'recherche');
  for (const q of ['15 rue nationale lille', '10 rue de la paix paris', 'mairie de bordeaux']) {
    const avant = await page.evaluate(() => location.hash);
    await page.fill('#q', q); await page.press('#q', 'Enter');
    await attendre(page, h => location.hash !== h, avant, { timeout: 15000 }).catch(() => {});
    await attendreScore(page); await pause(1500);
    s.recherches[q] = await page.evaluate(() => ({ adresse: document.getElementById('placeLabel').textContent, position: location.hash.slice(0, 40), score: document.getElementById('scoreV').textContent }));
  }
  await ctx.close();
}

// 4. Bilan PNG et PDF
{
  const s = { nom: 'bilan', appareil: 'ordinateur' }; rapport.scenarios.push(s);
  const ctx = await contexte(false), page = await ctx.newPage(); suivre(page, s);
  await page.goto(SITE + 'index.html#lat=48.86745&lon=2.36362&r=800');
  await attendreScore(page); await pause(3000);
  await page.click('#bilanBtn');
  await page.waitForSelector('#bilanPrev img', { timeout: 20000 }).catch(() => {});
  const dl = page.waitForEvent('download', { timeout: 25000 }).catch(() => null);
  await page.evaluate(() => setPremium(true));
  await page.click('#bilanPdf');
  const d = await dl;
  s.pdf = d ? d.suggestedFilename() : null;
  if (d) { await d.saveAs(`${SORTIE}/bilan.pdf`); s.pdfOctets = fs.statSync(`${SORTIE}/bilan.pdf`).size; }
  await capture(page, 'bilan');
  await ctx.close();
}

// 5. En bas du panneau : bruit et air, partage, comparaison de deux adresses, annonce immobilière
{
  const s = { nom: 'bas-du-panneau', appareil: 'ordinateur' }; rapport.scenarios.push(s);
  const ctx = await contexte(false), page = await ctx.newPage(); suivre(page, s);
  const envPret = () => attendre(page, () => document.getElementById('ficheEnv').innerText.length > 40 && !document.querySelector('#ficheEnv .spin'), null, { timeout: 45000 }).catch(() => {});
  const montrer = async id => { await page.evaluate(i => document.getElementById(i).scrollIntoView({ block: 'start' }), id); await pause(600); };
  await page.goto(SITE + 'index.html#lat=48.86745&lon=2.36362&r=800');
  await attendreScore(page); await envPret();
  s.bruitAir = await page.evaluate(() => document.getElementById('ficheEnv').innerText.replace(/\s*\n+\s*/g, ' | '));
  await montrer('secEnv'); await capture(page, 'bruit-air');
  // accessibilité et soirée
  await attendre(page, () => !document.querySelector('#ficheSoir .spin'), null, { timeout: 20000 }).catch(() => {});
  s.accessibilite = await page.evaluate(() => document.getElementById('ficheAcc').innerText.replace(/\s*\n+\s*/g, ' | '));
  s.soir = await page.evaluate(() => document.getElementById('ficheSoir').innerText.replace(/\s*\n+\s*/g, ' | '));
  await montrer('secAcc'); await capture(page, 'accessibilite');
  await montrer('secSoir'); await capture(page, 'le-soir');
  // partage : liens WhatsApp et SMS préparés au moment du clic (la page reste ouverte)
  s.partage = await page.evaluate(() => {
    document.addEventListener('click', e => { if (e.target.closest('#shWa, #shSms')) e.preventDefault(); });
    const wa = document.getElementById('shWa'); wa.click();
    return { whatsapp: decodeURIComponent(wa.href).slice(0, 300), sms: !document.getElementById('shSms').hidden, bouton: document.getElementById('shareBtn').textContent };
  });
  // contenu payant : la comparaison est verrouillée tant que l'achat n'est pas fait
  await page.click('#pinBtn').catch(() => {});
  await pause(500);
  s.verrou = await page.evaluate(() => { const d = document.getElementById('paywDlg'); return d && !d.hidden ? d.innerText.replace(/\s*\n+\s*/g, ' | ').slice(0, 200) : ''; });
  await capture(page, 'achat');
  await page.evaluate(() => { const d = document.getElementById('paywDlg'); if (d) d.hidden = true; setPremium(true); });
  // comparaison : République gardée, puis place Bellecour à Lyon par la recherche
  await page.click('#pinBtn').catch(() => {});
  const avant = await page.evaluate(() => location.hash);
  await page.fill('#q', 'place bellecour lyon'); await page.press('#q', 'Enter');
  await attendre(page, h => location.hash !== h, avant, { timeout: 15000 }).catch(() => {});
  await attendreScore(page); await envPret(); await pause(1500);
  s.comparaison = await page.evaluate(() => ({ colonnes: Math.max(0, document.querySelectorAll('#compare thead th').length - 1), lignes: [...document.querySelectorAll('#compare tbody tr')].slice(0, 7).map(r => r.innerText.replace(/\s+/g, ' ').trim()) }));
  await montrer('secCompare'); await capture(page, 'comparaison');
  // annonce immobilière : un texte, un lien avec la ville et le quartier, un lien sans lieu
  s.annonces = {};
  for (const [nom, txt] of [
    ['texte', 'Appartement 3 pièces 65 m² Lyon 3ème (69003). Quartier Montchat, proche commodités.'],
    ['lien-ville-quartier', 'https://www.seloger.com/annonces/achat/appartement/bordeaux-33/chartrons/245678912.htm'],
    ['lien-sans-lieu', 'https://www.leboncoin.fr/ad/ventes_immobilieres/2412345678']
  ]) {
    const h0 = await page.evaluate(() => location.hash);
    await page.fill('#adText', txt); await page.click('#adForm [type=submit]');
    await attendre(page, () => document.querySelector('#adOut .ad-ok, #adOut .note'), null, { timeout: 25000 }).catch(() => {});
    if (await page.$('#adOut .ad-ok')) { await attendre(page, h => location.hash !== h, h0, { timeout: 15000 }).catch(() => {}); await attendreScore(page); }
    s.annonces[nom] = await page.evaluate(() => ({ resultat: document.getElementById('adOut').innerText.replace(/\s*\n+\s*/g, ' | '), adresse: document.getElementById('placeLabel').textContent }));
    if (nom === 'texte') { await montrer('secAd'); await capture(page, 'annonce'); }
  }
  await ctx.close();
}

// 6. CheckMap complet sur téléphone : écoles et collèges (Éducation nationale), rentabilité locative (DVF et Carte des loyers)
{
  const s = { nom: 'ecoles-rentabilite', appareil: 'téléphone' }; rapport.scenarios.push(s);
  const ctx = await contexte(true), page = await ctx.newPage(); suivre(page, s);
  const montrer = async id => { await page.evaluate(i => document.getElementById(i).scrollIntoView({ block: 'start' }), id); await pause(800); };
  await page.goto(SITE + 'index.html#lat=48.86745&lon=2.36362&r=800');
  await attendreScore(page);
  await page.evaluate(() => document.getElementById('panel').classList.add('open'));
  // blocs d'infos repliés par défaut (version 1.1) : on les déplie comme le ferait la personne
  await page.evaluate(() => document.querySelectorAll('.uni.info.shut .fold-t').forEach(b => b.click()));
  // sans achat : nombre d'établissements, détail verrouillé
  await montrer('secEcoles');
  await attendre(page, () => /à moins de 2 km|ne répond pas/.test(document.getElementById('ficheEcoles').innerText), null, { timeout: 30000 }).catch(() => {});
  s.ecolesGratuit = await page.evaluate(() => document.getElementById('ficheEcoles').innerText.replace(/\s*\n+\s*/g, ' | ').slice(0, 400));
  await page.click('#edBtn').catch(() => {}); await pause(400);
  s.verrouEcoles = await page.evaluate(() => { const d = document.getElementById('paywDlg'); return d && !d.hidden ? [...d.querySelectorAll('.pw-c.on')].map(x => x.dataset.pack).join(',') : ''; });
  await capture(page, 'achat-ecoles');
  await page.evaluate(() => { document.getElementById('paywDlg').hidden = true; setPremium(true); });
  await attendre(page, () => /Indice social/.test(document.getElementById('ficheEcoles').innerText) && !document.querySelector('#ficheEcoles .spin'), null, { timeout: 45000 }).catch(() => {});
  s.ecoles = await page.evaluate(() => document.getElementById('ficheEcoles').innerText.replace(/\s*\n+\s*/g, ' | ').slice(0, 6000));
  await montrer('secEcoles'); await capture(page, 'ecoles');
  // rentabilité : attend le prix du secteur (DVF), puis ouvre le calcul
  // ouvert tout de suite : le prix du secteur (DVF, service lent) doit se remplir tout seul en arrivant
  await page.click('#rtBtn').catch(() => {});
  await attendre(page, () => /Rendement brut/.test((document.getElementById('rtOut') || {}).innerText || '') || /ne répond pas|Pas assez/.test(document.getElementById('fichePrice').innerText), null, { timeout: 120000 }).catch(() => {});
  s.prix = await page.evaluate(() => document.getElementById('fichePrice').innerText.replace(/\s*\n+\s*/g, ' | ').slice(0, 200));
  s.prixAuto = await page.evaluate(() => /Rendement brut/.test((document.getElementById('rtOut') || {}).innerText || ''));
  // sans prix du secteur (service DVF en panne) : le calcul marche avec un prix saisi
  if (!s.prixAuto) { await page.fill('#rtprix', '300000'); await pause(300); }
  s.rentabilite = await page.evaluate(() => document.getElementById('ficheRenta').innerText.replace(/\s*\n+\s*/g, ' | ').slice(0, 1200));
  await montrer('ficheRenta'); await capture(page, 'rentabilite');
  await ctx.close();
}

// Contrôles : le parcours échoue si l'un d'eux ne passe pas
const problemes = [];
for (const s of rapport.scenarios) {
  for (const e of s.erreurs) if (e.startsWith('js ')) problemes.push(`${s.nom} : erreur JavaScript ${e.slice(3, 160)}`);
  if ('score' in s) {
    if (!/\d/.test(s.score || '')) problemes.push(`${s.nom} : pas de score (${s.erreur || 'sans message'})`);
    if (!s.adresse || /^-?\d+\.\d+, -?\d+\.\d+$/.test(s.adresse)) problemes.push(`${s.nom} : adresse du point introuvable`);
    if (!s.carteGL || s.planSecours) problemes.push(`${s.nom} : plan CheckMap non affiché${s.planSecours ? ' (plan IGN de secours)' : ''}`);
    if (s.choixFonds) problemes.push(`${s.nom} : le choix des fonds de carte est encore là`);
    if (!s.marqueurs && !/^0/.test(s.score || '')) problemes.push(`${s.nom} : aucun repère sur la carte`);
    if (!s.zonesMarche) problemes.push(`${s.nom} : zones de marche absentes`);
    if (s.carteGL && (!/OpenStreetMap/.test(s.mentions || '') || !/OpenMapTiles/.test(s.mentions || ''))) problemes.push(`${s.nom} : mentions OpenStreetMap / OpenMapTiles absentes (${s.mentions})`);
    if (/Leaflet/.test(s.mentions || '')) problemes.push(`${s.nom} : la mention Leaflet est encore affichée`);
  }
  if (s.nom === 'bas-du-panneau') {
    if (!/Bruit autour de l'adresse/.test(s.bruitAir || '')) problemes.push(`bruit : non affiché (${(s.bruitAir || '').slice(0, 120)})`);
    if (!/µg\/m³/.test(s.bruitAir || '')) problemes.push(`qualité de l'air : non affichée (${(s.bruitAir || '').slice(0, 200)})`);
    if (!/Score accessibilité/.test(s.accessibilite || '') || /^0\/100/.test(s.accessibilite || '')) problemes.push(`accessibilité : ${(s.accessibilite || '').slice(0, 200)}`);
    if (!/Ambiance le soir/.test(s.soir || '') || !/Rues éclairées/.test(s.soir || '')) problemes.push(`le soir : ${(s.soir || '').slice(0, 300)}`);
    if (!/wa\.me\/\?text=[\s\S]*#lat=/.test((s.partage || {}).whatsapp || '')) problemes.push(`partage WhatsApp : lien incorrect (${(s.partage || {}).whatsapp})`);
    if (!/fait partie de CheckMap complet/.test(s.verrou || '')) problemes.push(`contenu payant : la comparaison n'est pas verrouillée (${s.verrou})`);
    if (!s.comparaison || s.comparaison.colonnes < 2) problemes.push('comparaison : tableau absent après une deuxième adresse');
    const an = s.annonces || {};
    if (!/^Trouvé/.test((an.texte || {}).resultat || '') || !/Lyon/.test((an.texte || {}).adresse || '')) problemes.push(`annonce (texte) : ${JSON.stringify(an.texte)}`);
    if (!/^Trouvé/.test((an['lien-ville-quartier'] || {}).resultat || '') || !/Bordeaux/.test((an['lien-ville-quartier'] || {}).adresse || '')) problemes.push(`annonce (lien) : ${JSON.stringify(an['lien-ville-quartier'])}`);
    if (!/Copiez/.test((an['lien-sans-lieu'] || {}).resultat || '')) problemes.push(`annonce (lien sans lieu) : ${JSON.stringify(an['lien-sans-lieu'])}`);
  }
  if (s.nom === 'ecoles-rentabilite') {
    if (!/à moins de 2 km/.test(s.ecolesGratuit || '') || /Indice social \(IPS\) \d/.test(s.ecolesGratuit || '')) problemes.push(`écoles sans achat : ${(s.ecolesGratuit || '').slice(0, 200)}`);
    if (s.verrouEcoles !== 'vivre') problemes.push(`écoles : détail non verrouillé ou mauvaise vitrine (${s.verrouEcoles})`);
    if (!/Indice social \(IPS\) \d/.test(s.ecoles || '') || !/Brevet 20\d\d : \d+ %/.test(s.ecoles || '') || !/Carte scolaire/.test(s.ecoles || '')) problemes.push(`écoles avec l'achat : ${(s.ecoles || '').slice(0, 300)}`);
    if (!s.prixAuto && !/ne répond pas|Pas assez/.test(s.prix || '')) problemes.push(`rentabilité : prix du secteur non repris (${s.prix})`);
    if (!/Rendement brut \| [\d,]+ %/.test(s.rentabilite || '') || !/Carte des loyers/.test(s.rentabilite || '') || !/pas un conseil en investissement/.test(s.rentabilite || '')) problemes.push(`rentabilité : ${(s.rentabilite || '').slice(0, 300)}`);
  }
  if (s.nom === 'plan-et-categorie') {
    if (!s.bandeau) problemes.push('catégorie seule : pas de bandeau sur la carte');
    if (s.pictosAffiches > 1 && s.categorie !== 'transport') problemes.push(`catégorie seule : ${s.pictosAffiches} pictogrammes différents affichés`);
    if (s.lienExterne) problemes.push('itinéraire à pied : ouvre encore un site extérieur');
    if (!s.itineraire || !s.itineraire.trace || !/Itinéraire à pied · .+ · \d+ min/.test(s.itineraire.bandeau)) problemes.push(`itinéraire à pied : non tracé sur le plan (${s.itineraire ? s.itineraire.bandeau : 'pas de fiche'})`);
    const vides = Object.entries(s.toutesCategories || {}).filter(([, m]) => /aucun/.test(m)).map(([n]) => n);
    s.categoriesVides = vides;
    if (vides.length > 6) problemes.push(`Paris : ${vides.length} catégories sans aucun lieu (${vides.join(', ')})`);
  }
  if (s.suggestions) for (const [q, l] of Object.entries(s.suggestions)) if (!l.length || /indisponibles|Aucune suggestion/.test(l[0])) problemes.push(`recherche « ${q} » : ${l[0] || 'rien'}`);
  if (s.nom === 'bilan' && !s.pdf) problemes.push('bilan : PDF non créé');
}
rapport.problemes = problemes;
if (problemes.length) process.exitCode = 1;
rapport.fin = new Date().toISOString();
fs.writeFileSync(`${SORTIE}/rapport.json`, JSON.stringify(rapport, null, 2));
await browser.close();
console.log(JSON.stringify(rapport, null, 2));
console.log(problemes.length ? `PROBLÈMES (${problemes.length}) :\n- ${problemes.join('\n- ')}` : 'Tout est bon.');
if (process.env.AFFICHER_CAPTURES) for (const f of captures) console.log(`CAPTURE ${f.split('/').pop()} ${fs.readFileSync(f).toString('base64')}`);
