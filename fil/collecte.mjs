// Fil d'Actualité de On s'y met (5 décembre 2026) : lit les flux de sources.json et écrit actualite.json.
// Tourne dans GitHub Actions toutes les 3 heures (fil.yml), et à la main pour un essai :
//   node fil/collecte.mjs --precedent <adresse ou fichier de l'actualite.json en ligne> --sortie <fichier>
// Règles reprises de la collecte de feedlibre : délai de 15 s, une nouvelle tentative en cas d'erreur réseau ou serveur,
// robots.txt respecté (absent : permis, injoignable : interdit), articles d'un flux en panne gardés depuis la génération précédente,
// première date valide gardée, articles des 30 derniers jours.
import fs from 'node:fs';
import { XMLParser } from 'fast-xml-parser';

const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const SORTIE = arg('--sortie') || 'actualite.json';
const PRECEDENT = arg('--precedent');
const CONF = JSON.parse(fs.readFileSync(new URL('./sources.json', import.meta.url), 'utf8'));
const UA = 'OnSyMet-fil/1.0 (+https://feedlibre.github.io/on-s-y-met/)';
const JETON = 'onsymet-fil';
const MAINTENANT = new Date();

async function lire(url, essai = 1) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (r.status >= 500 && essai < 2) return lire(url, essai + 1);
    return { statut: r.status, texte: r.ok ? await r.text() : '' };
  } catch (e) {
    if (essai < 2) return lire(url, essai + 1);
    return { statut: 0, texte: '', erreur: e.message };
  }
}

// robots.txt (RFC 9309) : groupe le plus précis pour notre jeton, sinon « * » ; la règle la plus longue l'emporte, Allow à égalité.
const robotsCache = new Map();
async function permis(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    const r = await lire(u.origin + '/robots.txt');
    let regles;
    if (r.statut >= 400 && r.statut < 500 && r.statut !== 429) regles = [];
    else if (r.statut >= 200 && r.statut < 300) regles = reglesRobots(r.texte);
    else regles = null; // injoignable
    robotsCache.set(u.origin, regles);
  }
  const regles = robotsCache.get(u.origin);
  if (regles === null) return false;
  const chemin = u.pathname + u.search;
  let meilleure = null;
  for (const g of regles) {
    if (!g.motif) continue;
    const re = new RegExp('^' + g.motif.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(chemin) && (!meilleure || g.motif.length > meilleure.motif.length || (g.motif.length === meilleure.motif.length && g.permis))) meilleure = g;
  }
  return !meilleure || meilleure.permis;
}
function reglesRobots(t) {
  const groupes = []; let courant = null, agents = true;
  for (const brute of t.split(/\r?\n/)) {
    const l = brute.replace(/#.*/, '').trim(); const m = l.match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) continue;
    const cle = m[1].toLowerCase(), val = m[2].trim();
    if (cle === 'user-agent') { if (!agents || !courant) { courant = { agents: [], regles: [] }; groupes.push(courant); } courant.agents.push(val.toLowerCase()); agents = true; }
    else if ((cle === 'allow' || cle === 'disallow') && courant) { agents = false; courant.regles.push({ permis: cle === 'allow', motif: val }); }
    else agents = false;
  }
  const pour = groupes.filter(g => g.agents.some(a => a !== '*' && JETON.startsWith(a)));
  return (pour.length ? pour : groupes.filter(g => g.agents.includes('*'))).flatMap(g => g.regles);
}

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', htmlEntities: true, trimValues: true });
const texte = v => {
  if (v == null) return '';
  if (Array.isArray(v)) return texte(v[0]);
  if (typeof v === 'object') return texte(v['#text']);
  return String(v);
};
const propre = s => s.replace(/<[^>]*>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();
function lien(x) {
  if (typeof x.link === 'string') return x.link;
  const l = [].concat(x.link || []);
  const a = l.find(k => typeof k === 'object' && (!k['@rel'] || k['@rel'] === 'alternate')) || l[0];
  return typeof a === 'string' ? a : (a && a['@href']) || texte(x.guid);
}
// Chapô (7 décembre) : le résumé du flux entier, sans les mentions de WordPress.
function chapo(s) {
  s = s.replace(/\s*The post .* appeared first on .*$/i, '').replace(/\s*(\[(…|\.\.\.)\]|Lire la suite.*|Continuer la lecture.*)$/i, '').trim();
  s = s.replace(/\s*L[’']article .* est apparu en premier sur .*$/i, '').trim();
  // le flux s'arrête parfois au milieu d'une phrase, ou ajoute des mots-clés après la dernière : finir sur la dernière phrase entière
  if (!/[.!?»…)]$/.test(s)) { const i = Math.max(s.lastIndexOf('. '), s.lastIndexOf('! '), s.lastIndexOf('? '), s.lastIndexOf('» ')); s = i > s.length * 0.4 ? s.slice(0, i + 1) : s + ' …'; }
  return s;
}
function articles(doc) {
  const d = xml.parse(doc);
  const liste = d.rss?.channel?.item ?? d.feed?.entry ?? d['rdf:RDF']?.item ?? [];
  return [].concat(liste).map(x => ({
    titre: propre(texte(x.title)),
    url: lien(x).trim(),
    quand: new Date(texte(x.pubDate || x['dc:date'] || x.published || x.updated)),
    resume: propre(texte(x.description || x.summary || x['content:encoded'])),
    chapo: chapo(propre(texte(x.description || x.summary || x['content:encoded'])))
  }));
}

function normale(url) {
  const u = new URL(url); u.hash = ''; u.hostname = u.hostname.toLowerCase();
  for (const k of [...u.searchParams.keys()]) if (/^utm_|^fbclid$|^xtor$/.test(k)) u.searchParams.delete(k);
  return u.toString().replace(/\/$/, '');
}
function filtre(mots) {
  if (!mots || !mots.length) return () => true;
  const res = mots.map(m => new RegExp('(^|[^\\p{L}\\p{N}])' + m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\p{L}\\p{N}])', m === m.toUpperCase() ? 'u' : 'iu'));
  return a => res.some(re => re.test(a.titre + ' ' + a.resume));
}
const jour = d => {
  const p = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }).formatToParts(d);
  const j = p.find(x => x.type === 'day').value, m = p.find(x => x.type === 'month').value;
  return (j === '1' ? '1er' : j) + ' ' + m;
};

async function precedent() {
  if (!PRECEDENT) return [];
  try {
    const t = /^https?:/.test(PRECEDENT) ? (await lire(PRECEDENT + '?' + Date.now())).texte : fs.readFileSync(PRECEDENT, 'utf8');
    const j = JSON.parse(t);
    return Array.isArray(j?.articles) ? j.articles : [];
  } catch { return []; }
}

const avant = await precedent();
const parUrl = new Map(avant.filter(a => a.url && a.quand).map(a => [normale(a.url), a]));
const etats = [];
for (const s of CONF.sources) {
  const e = { nom: s.nom, url: s.url };
  if (!(await permis(s.url))) { e.etat = 'refusé par robots.txt'; etats.push(e); continue; }
  const r = await lire(s.url);
  if (!r.texte) { e.etat = 'erreur ' + (r.statut || r.erreur); etats.push(e); continue; }
  let liste;
  try { liste = articles(r.texte); } catch (x) { e.etat = 'illisible : ' + x.message; etats.push(e); continue; }
  const garde = filtre(s.filtre);
  let n = 0;
  for (const a of liste) {
    if (!/^https?:\/\//.test(a.url) || !a.titre || !garde(a)) continue;
    const cle = normale(a.url), deja = parUrl.get(cle);
    const valide = !isNaN(a.quand) && a.quand <= MAINTENANT;
    const quand = deja ? deja.quand : (valide ? a.quand : MAINTENANT).toISOString();
    parUrl.set(cle, { source: s.nom, titre: a.titre, url: a.url, quand, chapo: a.chapo });
    n++;
  }
  e.etat = 'lu'; e.articles = n; etats.push(e);
}

const limite = MAINTENANT - CONF.jours * 864e5;
const fil = [...parUrl.values()].filter(a => new Date(a.quand) >= limite)
  .sort((a, b) => new Date(b.quand) - new Date(a.quand)).slice(0, CONF.maximum)
  .map(a => ({ source: a.source, date: jour(new Date(a.quand)), titre: a.titre, url: a.url, quand: a.quand, chapo: a.chapo || '' }));

fs.writeFileSync(SORTIE, JSON.stringify({ genere: MAINTENANT.toISOString(), sources: etats, articles: fil }, null, 1));
for (const e of etats) console.log(`${e.etat === 'lu' ? 'lu   ' : 'PANNE'} ${e.nom} ${e.url} ${e.etat === 'lu' ? e.articles + ' article(s) retenu(s)' : e.etat}`);
console.log(`${fil.length} article(s) dans ${SORTIE}`);
if (etats.every(e => e.etat !== 'lu')) console.log('Aucun flux lu : les articles de la génération précédente sont gardés.');
