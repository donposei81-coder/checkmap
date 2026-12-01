// Captures pour l'App Store, prises sur le site en ligne avec les vrais services.
// Tailles demandées par App Store Connect : iPhone 6,9 pouces (1320 × 2868) et 6,5 pouces (1284 × 2778),
// iPad 13 pouces (2064 × 2752). TAILLES=ipad pour l'iPad seul, TAILLES=tout pour les trois.
// Résultat : captures-store/<taille>-<n>-<écran>.png
// Usage : node outils/verification/captures-store.mjs (SITE pour une autre adresse que le site en ligne)
import { chromium } from 'playwright';
import fs from 'node:fs';

const SITE = process.env.SITE || 'https://donposei81-coder.github.io/checkmap/';
const SORTIE = process.env.SORTIE || 'captures-store';
fs.mkdirSync(SORTIE, { recursive: true });
const pause = ms => new Promise(r => setTimeout(r, ms));
const IPHONE = [['6.9', 440, 956, 3], ['6.5', 428, 926, 3]];
const IPAD = [['ipad-13', 1032, 1376, 2]];
const TAILLES = { ipad: IPAD, tout: [...IPHONE, ...IPAD] }[process.env.TAILLES] || IPHONE;
const REPUBLIQUE = '#lat=48.86745&lon=2.36362&r=800';

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [nom, w, h, echelle] of TAILLES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: echelle, isMobile: true, hasTouch: true, locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block' });
  // CheckMap complet débloqué, pour montrer la comparaison et l'historique des prix
  await ctx.addInitScript(() => { localStorage.setItem('cm:complet', 'true'); });
  const page = await ctx.newPage();
  const pret = async () => {
    await page.waitForFunction(() => /\d/.test(document.getElementById('scoreV').textContent), null, { timeout: 70000 }).catch(() => {});
    await page.waitForFunction(() => !document.querySelector('#ficheEnv .spin, #fichePrice .spin, #ficheSoir .spin'), null, { timeout: 45000 }).catch(() => {});
    await pause(2500);
  };
  // panneau ouvert sur une carte, titre en haut
  const carte = async id => {
    await page.evaluate(i => { openSheet(true); }, id);
    await pause(700);
    await page.evaluate(i => document.getElementById(i).scrollIntoView({ block: 'start' }), id);
    await pause(900);
  };
  const prendre = async (n, ecran) => { await page.screenshot({ path: `${SORTIE}/${nom}-${n}-${ecran}.png` }); };

  await page.goto(SITE + 'index.html' + REPUBLIQUE);
  await pret();
  // 1. La carte et le score
  await prendre(1, 'score-et-carte');
  // 2. Accessibilité
  await carte('secAcc'); await prendre(2, 'accessibilite');
  // 3. Le soir
  await carte('secSoir'); await prendre(3, 'le-soir');
  // 4. Historique des prix
  await page.evaluate(() => { const b = document.getElementById('histBtn'); if (b) b.click(); });
  await page.waitForFunction(() => document.querySelector('#fichePrice .ph') || /ne répond pas|Pas assez/.test(document.getElementById('fichePrice').innerText), null, { timeout: 90000 }).catch(() => {});
  await carte('fichePrice'); await page.evaluate(() => document.querySelector('#fichePrice .ph')?.scrollIntoView({ block: 'center' })); await pause(600);
  await prendre(4, 'prix');
  // 5. Comparer deux adresses : République puis place Bellecour à Lyon
  await page.evaluate(() => { openSheet(true); document.getElementById('pinBtn').click(); });
  await pause(800);
  await page.evaluate(() => { location.hash = '#lat=45.7578&lon=4.8320&r=800'; });
  await pret();
  await carte('secCompare'); await prendre(5, 'comparaison');
  await ctx.close();
}
await browser.close();
// Captures aussi écrites dans le journal (base64), lisibles sans télécharger l'artefact
for (const f of fs.readdirSync(SORTIE).sort()) console.log(`CAPTURE ${f} ${fs.readFileSync(`${SORTIE}/${f}`).toString('base64')}`);
