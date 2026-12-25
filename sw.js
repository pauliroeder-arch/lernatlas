const PLAN = {
 "bau": "0397741bc701e294",
 "seite": "6d82d7e487bfaacb4aa44ce30012704f61a888ca851a8bf8186f13ef1bcd936a",
 "drei": {
  "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.core.js": "sha384-drH6BueSlcvoXCwAqWkNJvXwu2Ax3mnGOmZnIXaomedIw+uXSP9Bf/XIUINgLUW+",
  "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js": "sha384-T/E3B9AvPtLn5PKD7aTSFqizQcA4kHDfU0lub7u0fvM4w9BMGcSb3yI7r5LqMAMn",
  "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/controls/OrbitControls.js": "sha384-ZVBN/wmVxgX0mUGjFJXakzzdZrAF4g4aHfKyusbjoF0WsVXSoGpeM/qRaVnXtaFo",
  "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/environments/RoomEnvironment.js": "sha384-/H49oz0ZtMgJNgMZ+OhhuMuKBOsaiC3kY0/PZSvgJJXAOJJwmSBJjzlV5lJul3MB",
  "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/meshopt_decoder.module.js": "sha384-YKlVxw0Ht6uxCaezkIewhHjoClZrdlnGlSNqpPmMueyfs69BYllzxpCFMLSR7ox8",
  "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/loaders/GLTFLoader.js": "sha384-WH6tljjFikpYMGa2JMqlbJlM1lEMkd/Y6Sqnuog1rX87eShphltUQI5NKByEo4CP",
  "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/utils/BufferGeometryUtils.js": "sha384-NArny884Zj3HwjLRjeY1kbfLZnAHIElzho3N71FW0eMGxxBT+QuLEiSnSgpSaBXh",
  "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/utils/SkeletonUtils.js": "sha384-Pozn8j5+YFr3ak8Pm90ayqDrGYn/DV7vVs/YIIqzJhzeJT0LQksoS1fZQ5lfsYlw"
 },
 "kern": [
  "models/knochen.glb?v=b55a5d81585e7d26"
 ],
 "modelle": [
  "models/baender.glb?v=3fd84ee15220441f",
  "models/knorpel.glb?v=eb0f7b8bb330f410",
  "models/muskeln.glb?v=4f18e6ecd7b661d7",
  "models/nerven.glb?v=6fa42ee5894cce58",
  "models/organe.glb?v=9aafd60df09a13a2",
  "models/haut.glb?v=88e99975af792fd9",
  "models/ansaetze.glb?v=b5cbce673179bd50",
  "models/gefaesse.glb?v=21a42e573b0cd642",
  "models/weiblich.glb?v=405de05f7d4d89ca",
  "models/koerperform.glb?v=b2a6b2ad532498d6",
  "models/faszien.glb?v=919eed1973bd59ad"
 ],
 "klein": [
  "manifest.webmanifest",
  "symbol-192.png",
  "apple-touch-icon.png",
  "LIZENZEN.txt"
 ],
 "schrift": "https://fonts.googleapis.com/css2?family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;1,7..72,600&display=swap"
};
// Service Worker der Web-Ausgabe: Seite netzzuerst, Modelle und three.js nach Inhalt versioniert aus dem Speicher.
// scripts/web.mjs setzt PLAN davor: { bau, seite, drei, kern, modelle, klein, schrift }. Entwurf: docs/superpowers/specs/2026-12-22-offline-design.md
// Regel: Jeder Speicherzugriff darf scheitern (voll, gesperrt); dann antwortet das Netz wie ohne Service Worker.
const BASIS = self.registration.scope;
// github.io teilt sich die Speicher aller Projektseiten: Namen tragen den Pfad, gelöscht wird nur, was so beginnt.
const VORSATZ = `lernatlas:${new URL(BASIS).pathname}:`;
const SEITE = `${VORSATZ}seite:${PLAN.bau}`;
const INHALT = `${VORSATZ}inhalt`; // Schlüssel ist die Adresse samt Prüfsumme bzw. Versionsnummer: nie zweideutig
const SCHRIFT = `${VORSATZ}schrift`;
const SCHRIFT_CSS = new URL(PLAN.schrift).href;
const FRIST = 3000; // ms: so lange darf das Netz für die Seite brauchen, bevor die gespeicherte kommt

const voll = (pfad) => new URL(pfad, BASIS).href;
const DREI = new Map(Object.entries(PLAN.drei)); // Adresse → SRI-Prüfsumme aus der Import-Map
const KERN = [...DREI.keys(), ...PLAN.kern.map(voll), BASIS]; // die Seite zuletzt: liegt sie da, ist der Kern vollständig
const MODELLE = PLAN.modelle.map(voll);
const KLEIN = PLAN.klein.map(voll);
const EIGENE = new Set([...KERN, ...MODELLE]);
const speicherFuer = (url) => (url === BASIS ? SEITE : INHALT);
const laufend = new Map(); // Adresse → Versprechen: Hintergrund und App laden dieselbe Datei nicht doppelt

const pause = (ms) => new Promise((fertig) => setTimeout(fertig, ms));
const ausSpeicher = (name, url) => caches.match(url, { cacheName: name, ignoreVary: true }).catch(() => undefined);

async function passt(bytes, url) {
  const summe = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return url === BASIS ? summe === PLAN.seite : summe.startsWith(new URL(url).searchParams.get("v"));
}

async function lege(url, bytes, art) {
  const speicher = await caches.open(speicherFuer(url));
  await speicher.put(url, new Response(bytes, { headers: { "content-type": art, "content-length": String(bytes.byteLength) } }));
}

/** Lädt eine Datei dieses Baus geprüft in den Speicher; scheitert, wenn der Server schon einen anderen Stand hat. */
function hole(url) {
  if (!laufend.has(url)) laufend.set(url, holeNeu(url).finally(() => laufend.delete(url)));
  return laufend.get(url);
}
async function holeNeu(url) {
  if (await ausSpeicher(speicherFuer(url), url)) return;
  if (DREI.has(url)) {
    const antwort = await fetch(url, { mode: "cors", credentials: "omit", integrity: DREI.get(url) });
    if (!antwort.ok) throw new Error(`${url}: HTTP ${antwort.status}`);
    return (await caches.open(INHALT)).put(url, antwort);
  }
  for (const cache of [url === BASIS ? "no-cache" : "default", "reload"]) {
    const antwort = await fetch(url, { cache });
    if (!antwort.ok) throw new Error(`${url}: HTTP ${antwort.status}`);
    const bytes = await antwort.arrayBuffer();
    if (await passt(bytes, url)) return lege(url, bytes, antwort.headers.get("content-type") ?? "application/octet-stream");
  }
  throw new Error(`${url}: Prüfsumme passt nicht`);
}

self.addEventListener("install", (ereignis) => ereignis.waitUntil(installiere()));
async function installiere() {
  if (navigator.connection?.saveData) throw new Error("Datensparmodus: kein Vorrat");
  // Bei einem Update lädt gerade die neue Seite: ihr den Vortritt lassen, danach liegt vieles schon im HTTP-Speicher.
  if (self.registration.active) await pause(4000);
  try {
    for (const url of KERN) await hole(url);
  } catch (fehler) {
    await caches.delete(SEITE).catch(() => {});
    throw fehler; // die bisherige Fassung (oder das bloße Netz) bleibt zuständig
  }
  const seite = await caches.open(SEITE);
  await Promise.allSettled(KLEIN.map((url) => seite.add(url)));
}

self.addEventListener("activate", (ereignis) => ereignis.waitUntil(raeumeAuf().catch(() => {}).then(() => self.clients.claim())));
async function raeumeAuf() {
  for (const name of await caches.keys()) {
    if (name.startsWith(VORSATZ) && ![SEITE, INHALT, SCHRIFT].includes(name)) await caches.delete(name);
  }
  const inhalt = await caches.open(INHALT);
  for (const anfrage of await inhalt.keys()) if (!EIGENE.has(anfrage.url)) await inhalt.delete(anfrage);
}

self.addEventListener("message", (ereignis) => {
  const { typ, bau, url } = ereignis.data ?? {};
  const antworte = (daten) => ereignis.ports[0]?.postMessage(daten);
  if (typ === "uebernimm") ereignis.waitUntil(uebernimm(bau));
  if (typ === "stand") ereignis.waitUntil(stand(bau).then(antworte));
  if (typ === "lade" && EIGENE.has(url)) ereignis.waitUntil(hole(url).then(() => antworte({ ok: true }), () => antworte({ ok: false })));
  if (typ === "schrift") ereignis.waitUntil(holeSchrift().catch(() => {}));
});
/** Sofort übernehmen nur auf Wunsch der Seite desselben Baus und wenn kein anderer Tab offen ist: ein Tab mit der alten
 *  Seite verlöre sonst seine Modelle. Sonst übernimmt der Browser von selbst, sobald alle Tabs zu sind. */
async function uebernimm(bau) {
  const offen = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter((c) => c.url.startsWith(BASIS));
  if (bau === PLAN.bau && offen.length <= 1) await self.skipWaiting();
}
/** Gehört dieser Service Worker zum Bau der Seite, und was fehlt noch im Speicher? */
async function stand(bau) {
  if (bau !== PLAN.bau) return { passt: false, fehlend: [] };
  const da = await Promise.all([...EIGENE].map((url) => ausSpeicher(speicherFuer(url), url)));
  return { passt: true, fehlend: [...EIGENE].filter((_, i) => !da[i]) };
}

self.addEventListener("fetch", (ereignis) => {
  const { request: anfrage } = ereignis;
  if (anfrage.method !== "GET") return;
  const url = new URL(anfrage.url);
  const ohneFrage = url.origin + url.pathname;
  if (anfrage.mode === "navigate") {
    if (ohneFrage === BASIS || ohneFrage === `${BASIS}index.html`) return ereignis.respondWith(seite(anfrage));
  } else if (url.href.startsWith(`${BASIS}models/`) && /^[0-9a-f]{16}$/.test(url.searchParams.get("v") ?? "")) {
    return ereignis.respondWith(modell(anfrage, ereignis));
  } else if (DREI.has(url.href)) {
    return ereignis.respondWith(ausSpeicher(INHALT, url.href).then((da) => da ?? fetch(anfrage)));
  } else if (url.href === SCHRIFT_CSS) {
    return ereignis.respondWith(schriftCss(anfrage));
  } else if (url.origin === "https://fonts.gstatic.com") {
    return ereignis.respondWith(ausSpeicher(SCHRIFT, url.href).then((da) => da ?? fetch(anfrage)));
  }
  if (KLEIN.includes(url.href)) ereignis.respondWith(fetch(anfrage).catch(async (fehler) => (await ausSpeicher(SEITE, url.href)) ?? Promise.reject(fehler)));
});

/** Netz zuerst (immer beim Server nachgefragt); gespeichert nur, wenn es fehlt, zu lange braucht oder der Server gestört ist. */
async function seite(anfrage) {
  const netz = fetch(anfrage.url, { cache: "no-cache", credentials: "same-origin", redirect: "manual" });
  const antwort = await Promise.race([netz.catch(() => null), pause(FRIST)]);
  if (antwort && antwort.status < 500) return antwort;
  return (await ausSpeicher(SEITE, BASIS)) ?? netz;
}

/** Aus dem Speicher, sonst aus dem Netz: die Bytes laufen sofort durch (Ladestand der App), das Ende kommt erst nach der
 *  Prüfung. Passt der Inhalt nicht zur Seite, bricht die Antwort ab: nie eine Seite mit fremden Modellen. */
async function modell(anfrage, ereignis) {
  const { url } = anfrage;
  await laufend.get(url)?.catch(() => {});
  const da = await ausSpeicher(INHALT, url);
  if (da) return da;
  const netz = await fetch(anfrage);
  if (!netz.ok || !netz.body) return netz;
  const leser = netz.body.getReader();
  const stuecke = [];
  let fertig;
  ereignis.waitUntil(new Promise((f) => (fertig = f)));
  const strom = new ReadableStream({
    async pull(steuerung) {
      try {
        const { done, value } = await leser.read();
        if (!done) {
          stuecke.push(value.slice());
          return steuerung.enqueue(value);
        }
        const bytes = await new Blob(stuecke).arrayBuffer();
        if (!(await passt(bytes, url))) throw new TypeError(`${url}: gehört zu einer anderen Fassung, bitte neu laden`);
        steuerung.close();
        if (EIGENE.has(url)) await lege(url, bytes, netz.headers.get("content-type") ?? "application/octet-stream").catch(() => {});
        fertig();
      } catch (fehler) {
        steuerung.error(fehler);
        fertig();
      }
    },
    cancel(grund) {
      fertig();
      return leser.cancel(grund);
    },
  });
  return new Response(strom, { headers: netz.headers });
}

/** Die Schrift-CSS hält das erste Bild auf: aus dem Speicher, sonst höchstens FRIST lang warten, dann ohne Schrift. */
async function schriftCss(anfrage) {
  const da = await ausSpeicher(SCHRIFT, anfrage.url);
  if (da) return da;
  const netz = await Promise.race([fetch(anfrage).catch(() => null), pause(FRIST)]);
  return netz ?? new Response("", { headers: { "content-type": "text/css" } });
}
async function holeSchrift() {
  if (await ausSpeicher(SCHRIFT, SCHRIFT_CSS)) return;
  const antwort = await fetch(SCHRIFT_CSS, { mode: "cors", credentials: "omit" });
  if (!antwort.ok) return;
  const css = await antwort.clone().text();
  const speicher = await caches.open(SCHRIFT);
  // Nur die lateinischen Schnitte (unicode-range ab U+0000); alles andere fällt offline auf die Ersatzschrift zurück.
  const bloecke = (css.match(/@font-face\s*{[^}]*}/g) ?? []).filter((b) => /unicode-range:\s*U\+0000/i.test(b));
  const adressen = new Set(bloecke.flatMap((b) => b.match(/https:\/\/fonts\.gstatic\.com\/[^)"']+/g) ?? []));
  for (const url of adressen) await speicher.add(new Request(url, { mode: "cors", credentials: "omit" }));
  await speicher.put(SCHRIFT_CSS, antwort);
}
