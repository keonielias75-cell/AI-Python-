/* =========================================================
   Lumen sketch list — what the offline artist can draw.

   Before drawing, the AI checks the request against SKETCH_LIST:
     on the list   → draws it (a board of 6 versions)
     not on it     → kindly declines and says what it CAN draw

   To add something: add an entry with a name, an example, a
   match() test and a draw() function (or draw: null for the
   landscapes that solver.js already draws).

   Works in the browser (window.SketchList) and in Node (require/import).
   ========================================================= */
(function (root) {
  /* ---------- Words ---------- */
  const ANIME = /\b(anime|manga|chibi)\b/;
  const BOY = /\b(boys?|guys?|m[ae]n|males?|dudes?|teen boys?)\b/;
  const GIRL = /\b(girls?|wom[ae]n|lad(y|ies)|females?)\b/;
  const PERSON = /\b(boys?|girls?|m[ae]n|wom[ae]n|guys?|lad(y|ies)|persons?|people|kids?|child(ren)?|characters?|dudes?|males?|females?|faces?|portraits?)\b/;
  const SCENERY = /\b(landscapes?|scenery|scenes?|sky|sun|moon|night|sunsets?|sunrise|dawn|dusk|mountains?|hills?|peaks?|valley|oceans?|sea|beach|lakes?|island|boats?|ships?|sail\w*|rivers?|water|coast|waves?|ponds?|desert|dunes?|cactus|city|skyline|buildings?|town|downtown|skyscrapers?|forest|trees?|woods?|park|pine|jungle|nature|house|cabin|cottage|home|hut|barn|village|farm|flowers?|garden|meadow|field|tulips?|roses?|birds?|snow\w*|winter|christmas|ice|frozen|rain\w*|storm|thunder|clouds?|space|planets?|galaxy|rockets?|spaceship|astronaut|universe|stars?|starry)\b/;
  // Common subjects that are NOT on the list, so "a dog on a beach" is declined instead of drawn without the dog.
  const NOT_DRAWABLE = /\b(dogs?|pupp(y|ies)|cats?|kittens?|horses?|ponies|pony|dragons?|dinosaurs?|dinos?|unicorns?|tigers?|bears?|wolf|wolves|fox(es)?|elephants?|giraffes?|zebras?|monkeys?|pandas?|koalas?|cows?|pigs?|sheep|goats?|chickens?|ducks?|owls?|eagles?|parrots?|penguins?|fish|sharks?|whales?|dolphins?|octopus|frogs?|snakes?|turtles?|butterfl(y|ies)|bees?|spiders?|insects?|cars?|trucks?|trains?|planes?|airplanes?|bikes?|bicycles?|motorcycles?|robots?|aliens?|monsters?|zombies?|ghosts?|skulls?|swords?|guns?|food|pizza|burgers?|cakes?|fruits?|apples?|bananas?|logos?|babies|baby|famil(y|ies)|couples?|superheroes|superhero|princess(es)?|princes?|kings?|queens?|knights?|wizards?|witch(es)?|ninjas?|pirates?|elf|elves|fair(y|ies)|mermaids?|angels?|demons?)\b/;

  /* ---------- The list ---------- */
  const SKETCH_LIST = [
    { name: "anime boy", example: "draw an anime boy", match: (t) => ANIME.test(t) && BOY.test(t) && !GIRL.test(t), draw: animeBoy },
    { name: "anime scenes", example: "draw an anime scene at sunset", match: (t) => ANIME.test(t) && !PERSON.test(t), draw: animeScene },
    { name: "real-life boy", example: "draw a boy", match: (t) => !ANIME.test(t) && BOY.test(t) && !GIRL.test(t), draw: (o) => person(o, "boy") },
    { name: "real-life girl", example: "draw a girl", match: (t) => !ANIME.test(t) && GIRL.test(t) && !BOY.test(t), draw: (o) => person(o, "girl") },
    { name: "bunny", example: "draw a bunny in a meadow", match: (t) => /\b(bunn(y|ies)|rabbits?|hares?)\b/.test(t), draw: bunny },
    { name: "lion", example: "draw a lion at sunset", match: (t) => /\b(lions?|lioness(es)?)\b/.test(t), draw: lion },
    { name: "landscapes & scenery (mountains, beaches, cities, forests, houses, flowers, snow, rain, space)", example: "draw a cabin in snowy mountains at night", match: (t) => SCENERY.test(t) && !PERSON.test(t), draw: null },
  ];

  /**
   * Check a drawing request against the list.
   * → { ok: true, entry }                       it's on the list
   * → { ok: false, subject, message }           it isn't: message is the kind decline
   */
  function checkSketch(prompt) {
    const t = " " + String(prompt).toLowerCase() + " ";
    const blocked = t.match(NOT_DRAWABLE);
    const entry = blocked ? null : SKETCH_LIST.find((e) => e.match(t));
    if (entry) return { ok: true, entry };
    const subject = subjectOf(prompt);
    return { ok: false, subject, message: declineMessage(subject) };
  }

  function subjectOf(prompt) {
    return String(prompt)
      .replace(/^\s*(please\s+)?(can|could|would)?\s*(you\s+)?(please\s+)?(draw|paint|sketch|make|create|show|illustrate)\s+(me\s+)?(an?\s+|the\s+|some\s+)?/i, "")
      .replace(/\s*(please)?[?.!]*\s*$/i, "")
      .trim() || "that";
  }

  function declineMessage(subject) {
    return `Sorry, I can't draw **${escapeMd(subject)}** yet 🙏 It isn't on my sketch list.\n\n` +
      `Here's what I *can* draw:\n` +
      SKETCH_LIST.map((e) => `- **${e.name}**, for example *"${e.example}"*`).join("\n") +
      `\n\nWant to try one of those instead?\n\n` + referenceLinks(subject);
  }

  /* Links to real examples on art sites. The chat shows them as one small
     "Searched N sites ✓" pill with each site's icon (see addSourcesChip in index.js). */
  const REFERENCE_SITES = [
    { name: "Pinterest", url: (q) => `https://www.pinterest.com/search/pins/?q=${q}` },
    { name: "DeviantArt", url: (q) => `https://www.deviantart.com/search?q=${q}` },
    { name: "ArtStation", url: (q) => `https://www.artstation.com/search?query=${q}` },
    { name: "Behance", url: (q) => `https://www.behance.net/search/projects?search=${q}` },
  ];
  function referenceLinks(subject) {
    const q = encodeURIComponent(subject + " drawing");
    return REFERENCE_SITES.map((s) => `[🔎 ${s.name}](${s.url(q)})`).join(" ");
  }
  const escapeMd = (s) => String(s).replace(/[*_`[\]<>#]/g, "");

  /* ---------- Drawing ---------- */
  // Pins come in different shapes for the board: square, 4:5 and 2:3 crops of a 1024×1024 picture.
  const CROPS = [1024, 820, 683, 1024, 768, 683];

  /** Draw one version of a listed sketch. Returns { svg, caption }. */
  function renderSketch(entry, prompt, variant = 0) {
    const t = " " + String(prompt).toLowerCase() + " ";
    const rand = rng(hash(t) + variant * 7919);
    const { defs, body, caption } = entry.draw({ t, variant, rand, time: timeOf(t, variant) });
    const w = CROPS[variant % CROPS.length], x = (1024 - w) / 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} 0 ${w} 1024" width="${w}" height="1024">\n<defs>${defs}</defs>\n${body}\n</svg>`;
    return { svg, caption };
  }

  function timeOf(t, variant) {
    if (/\b(night|moon|midnight|stars?|starry)\b/.test(t)) return "night";
    if (/\b(sunset|sunrise|dusk|dawn|evening|golden)\b/.test(t)) return "sunset";
    if (/\b(day|morning|noon|sunny|afternoon)\b/.test(t)) return "day";
    return ["day", "sunset", "night"][variant % 3];
  }

  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const r1 = (n) => Math.round(n * 10) / 10;
  const pick = (arr, i) => arr[((i % arr.length) + arr.length) % arr.length];

  const P = r1;

  /* ---------- Drawing helpers ---------- */
  /** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. */
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
    return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("");
  }

  /** One tapered lock of hair or fur: from (x,y) in direction ang, with a curve. */
  function lock(x, y, ang, len, w, bend, attrs) {
    const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, h = w / 2;
    const tx = x + dx * len + nx * bend, ty = y + dy * len + ny * bend;
    const mx = x + dx * len * 0.5 + nx * bend * 0.5, my = y + dy * len * 0.5 + ny * bend * 0.5;
    return `<path d="M${P(x + nx * h)} ${P(y + ny * h)} Q${P(mx + nx * h * 0.8)} ${P(my + ny * h * 0.8)} ${P(tx)} ${P(ty)} Q${P(mx - nx * h * 0.8)} ${P(my - ny * h * 0.8)} ${P(x - nx * h)} ${P(y - ny * h)} Z" ${attrs}/>`;
  }

  /** Fur tufts around the edge of an ellipse, so the outline looks soft instead of cut out. */
  function tufts(cx, cy, rx, ry, n, len, w, attrs, rand, a0 = 0, a1 = Math.PI * 2) {
    let s = "";
    for (let i = 0; i < n; i++) {
      const a = a0 + ((a1 - a0) * (i + rand() * 0.6)) / n;
      s += lock(cx + Math.cos(a) * rx * 0.93, cy + Math.sin(a) * ry * 0.93, a + (rand() - 0.5) * 0.5, len * (0.7 + rand() * 0.6), w * (0.8 + rand() * 0.4), (rand() - 0.5) * len * 0.6, attrs);
    }
    return s;
  }

  /** Short hair-like strokes along a curve (eyebrows, fur texture). */
  function hairStrokes(x0, y0, cx, cy, x1, y1, n, len, color, width, rand, lift = 0.55) {
    let s = "";
    const dir = x1 > x0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), u = 1 - t;
      const bx = u * u * x0 + 2 * u * t * cx + t * t * x1, by = u * u * y0 + 2 * u * t * cy + t * t * y1;
      const L = len * (1 - 0.45 * t) * (0.8 + rand() * 0.4);
      s += `<path d="M${P(bx - dir * 2)} ${P(by + 3 + (rand() - 0.5) * 4)} l${P(dir * L * 0.85)} ${P(-L * lift)}"/>`;
    }
    return `<g stroke="${color}" stroke-width="${width}" stroke-linecap="round" fill="none" opacity=".9">${s}</g>`;
  }

  // Paper grain and a soft vignette, laid over every sketch so it reads as a finished illustration.
  const FINISH_DEFS =
    `<filter id="grain" filterUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .2 0 0 0 -.07"/></filter>` +
    `<radialGradient id="vig" cx=".5" cy=".46" r=".78"><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></radialGradient>`;
  const FINISH = `<rect width="1024" height="1024" fill="url(#vig)"/><rect width="1024" height="1024" filter="url(#grain)" opacity=".7"/>`;

  /* ---------- Shared outdoor background (bunny, lion) ---------- */
  const SKIES = {
    day: ["#4a94e2", "#9cccf4", "#eaf5ff"],
    sunset: ["#2f2566", "#b9507a", "#ef9a5e", "#ffdc9c"],
    night: ["#050a20", "#101e4c", "#283c78"],
  };
  function outdoor(time, ground, rand, opts = {}) {
    const sky = SKIES[time], g = ground[time];
    const defs =
      `<linearGradient id="oSky" x1="0" y1="0" x2="0" y2="1">${sky.map((c, i) => `<stop offset="${P(i / (sky.length - 1))}" stop-color="${c}"/>`).join("")}</linearGradient>` +
      `<linearGradient id="oGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${g[0]}"/><stop offset="1" stop-color="${g[1]}"/></linearGradient>` +
      `<linearGradient id="oHaze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[sky.length - 1]}" stop-opacity="0"/><stop offset="1" stop-color="${sky[sky.length - 1]}" stop-opacity=".7"/></linearGradient>` +
      `<radialGradient id="oGlow"><stop offset="0" stop-color="#fff6d8" stop-opacity=".95"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>` +
      `<filter id="oSoft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>` +
      `<filter id="oFar" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.5"/></filter>`;
    let body = `<rect width="1024" height="1024" fill="url(#oSky)"/>`;
    if (time === "night") {
      let s = "";
      for (let i = 0; i < 170; i++) s += `<circle cx="${P(rand() * 1024)}" cy="${P(rand() * 620)}" r="${P(0.5 + rand() * 1.8)}" opacity="${P(0.3 + rand() * 0.7)}"/>`;
      body += `<g fill="#fff">${s}</g><circle cx="770" cy="190" r="170" fill="url(#oGlow)" opacity=".35"/><circle cx="770" cy="190" r="54" fill="#f4f1d8"/><circle cx="752" cy="176" r="10" fill="#dcd6b8"/><circle cx="790" cy="206" r="7" fill="#dcd6b8"/>`;
    } else if (time === "sunset") {
      body += `<circle cx="300" cy="620" r="300" fill="url(#oGlow)"/><circle cx="300" cy="620" r="78" fill="#ffe6a6"/>`;
    } else {
      body += `<circle cx="790" cy="160" r="200" fill="url(#oGlow)" opacity=".8"/><circle cx="790" cy="160" r="60" fill="#fff6c4"/>`;
    }
    if (time !== "night") {
      for (let i = 0; i < 3; i++) {
        const cx = 120 + rand() * 700, cy = 110 + rand() * 170;
        const col = time === "sunset" ? "#f7c2b0" : "#ffffff";
        body += `<g fill="${col}" opacity=".85" filter="url(#oSoft)"><ellipse cx="${P(cx)}" cy="${P(cy)}" rx="100" ry="26"/><ellipse cx="${P(cx + 40)}" cy="${P(cy - 18)}" rx="60" ry="30"/><ellipse cx="${P(cx - 40)}" cy="${P(cy - 8)}" rx="44" ry="22"/></g>`;
      }
    }
    // Far hills: lighter and blurred (atmospheric perspective), then haze, then the sharp near ground.
    body += `<path d="M0 630 Q 170 548 370 612 T 760 590 T 1024 612 L1024 1024 L0 1024 Z" fill="${shade(g[0], 0.25)}" opacity=".7" filter="url(#oFar)"/>`;
    if (opts.acacia) {
      const ax = rand() < 0.5 ? 150 + rand() * 80 : 800 + rand() * 80, ay = 630;
      const c = shade(g[1], -0.35);
      body += `<g fill="${c}" opacity=".75"><path d="M${P(ax - 4)} ${ay} L${P(ax - 2)} ${ay - 60} L${P(ax - 30)} ${ay - 86} L${P(ax - 26)} ${ay - 90} L${P(ax + 2)} ${ay - 66} L${P(ax + 24)} ${ay - 92} L${P(ax + 28)} ${ay - 88} L${P(ax + 6)} ${ay - 60} L${P(ax + 5)} ${ay} Z"/><ellipse cx="${P(ax)}" cy="${ay - 98}" rx="86" ry="16"/><ellipse cx="${P(ax - 30)}" cy="${ay - 106}" rx="44" ry="11"/><ellipse cx="${P(ax + 34)}" cy="${ay - 104}" rx="40" ry="10"/></g>`;
    }
    body += `<rect y="520" width="1024" height="150" fill="url(#oHaze)"/>`;
    body += `<path d="M0 690 Q 260 640 540 680 T 1024 670 L1024 1024 L0 1024 Z" fill="url(#oGround)"/>`;
    // Grass in three tones; blades get bigger toward the viewer.
    const tones = [shade(g[1], -0.25), g[1], shade(g[0], 0.18)];
    let grass = "";
    for (let i = 0; i < 260; i++) {
      const y = 690 + Math.pow(rand(), 0.7) * 334, k = (y - 690) / 334;
      const x = rand() * 1024, h = 8 + k * 34 + rand() * 10;
      grass += `<path d="M${P(x)} ${P(y)} q ${P((rand() - 0.5) * 8)} ${P(-h / 2)} ${P((rand() - 0.5) * 14)} ${P(-h)}" stroke="${pick(tones, i)}" stroke-width="${P(1.5 + k * 2.5)}"/>`;
    }
    body += `<g stroke-linecap="round" fill="none" opacity=".75">${grass}</g>`;
    return { defs, body };
  }

  /** A small five-petal flower. */
  function flower(x, y, s, color) {
    let petals = "";
    for (let k = 0; k < 5; k++) petals += `<ellipse cx="0" cy="${P(-7 * s)}" rx="${P(4.5 * s)}" ry="${P(7 * s)}" transform="rotate(${k * 72})"/>`;
    return `<g transform="translate(${P(x)} ${P(y)})"><path d="M0 0 q ${P(2 * s)} ${P(12 * s)} 0 ${P(24 * s)}" stroke="#3f7a35" stroke-width="${P(1.6 * s)}" fill="none"/><g fill="${color}">${petals}</g><circle r="${P(3.4 * s)}" fill="#ffd34d"/></g>`;
  }

  /* ---------- Bunny ---------- */
  function bunny({ variant, rand, time, t }) {
    const furs = [["#fbfaf7", "#d6cfd8", "#ffffff"], ["#b08f72", "#7d604a", "#d2b394"], ["#eedcc2", "#c6a985", "#fbf0de"], ["#9b9aa3", "#6a6972", "#c3c2ca"], ["#e3c9ae", "#b49072", "#f4e4d2"], ["#5d4a3e", "#3a2c24", "#86705f"]];
    const [fur, furD, furL] = pick(furs, variant);
    const meadow = { day: ["#86cc6c", "#4c9443"], sunset: ["#9aa456", "#5a6634"], night: ["#28483e", "#14302a"] };
    const bg = outdoor(time, meadow, rand);
    const s = 0.9 + (variant % 3) * 0.06, x = 512 + (rand() - 0.5) * 70;
    const flop = variant % 3 === 1; // one floppy ear on some versions
    const defs = bg.defs +
      `<radialGradient id="bFur" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="${furL}"/><stop offset=".55" stop-color="${fur}"/><stop offset="1" stop-color="${furD}"/></radialGradient>` +
      `<linearGradient id="bEar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7b9c4"/><stop offset="1" stop-color="#e98fa2"/></linearGradient>` +
      `<radialGradient id="bEye" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#6a4632"/><stop offset=".6" stop-color="#2a1810"/><stop offset="1" stop-color="#0c0605"/></radialGradient>` +
      `<radialGradient id="bShadow" cx=".75" cy=".8" r=".7"><stop offset="0" stop-color="${furD}" stop-opacity=".75"/><stop offset="1" stop-color="${furD}" stop-opacity="0"/></radialGradient>` +
      `<clipPath id="bBodyClip"><ellipse cx="0" cy="-118" rx="134" ry="124"/></clipPath>` +
      `<clipPath id="bHeadClip"><ellipse cx="0" cy="-278" rx="110" ry="96"/></clipPath>`;
    const tuftFill = `fill="${fur}"`, tuftLight = `fill="${furL}"`;
    const ear = (dir, rot) => `<g transform="translate(${dir * 46} -340) rotate(${rot}) scale(${dir} 1)">
  <path d="M-10 20 C-62 -70 -58 -232 -16 -252 C26 -268 44 -110 28 16 Z" fill="url(#bFur)"/>
  ${tufts(-10, -110, 34, 130, 18, 8, 7, tuftFill, rand, Math.PI * 0.55, Math.PI * 1.45)}
  <path d="M-6 6 C-42 -70 -40 -206 -14 -222 C10 -232 22 -100 14 2 Z" fill="url(#bEar)"/>
  <path d="M-12 -20 Q-20 -110 -16 -190 M-4 -40 Q-2 -110 -8 -170" stroke="#d8768c" stroke-width="2" fill="none" opacity=".6"/>
</g>`;
    let flowers = "";
    if (/\b(flowers?|garden|meadow|spring)\b/.test(t) || variant % 2 === 0) {
      for (let i = 0; i < 18; i++) {
        const fy = 740 + rand() * 270;
        flowers += flower(rand() * 1024, fy, 0.8 + ((fy - 740) / 270) * 1.4, pick(["#ff8fab", "#ffffff", "#c9a0ff", "#ffb86b"], i));
      }
    }
    let front = "";
    for (let i = 0; i < 60; i++) {
      const gx = -230 + rand() * 460, h = 16 + rand() * 30;
      front += `<path d="M${P(gx)} ${P(16 + rand() * 10)} q ${P((rand() - 0.5) * 10)} ${P(-h / 2)} ${P((rand() - 0.5) * 16)} ${P(-h)}"/>`;
    }
    const eye = (cx) => `<ellipse cx="${cx}" cy="-290" rx="23" ry="25" fill="${furD}" opacity=".5"/>
  <ellipse cx="${cx}" cy="-290" rx="20" ry="22" fill="url(#bEye)"/>
  <ellipse cx="${cx + 6}" cy="-298" rx="7" ry="8" fill="#fff"/><circle cx="${cx - 7}" cy="-281" r="3" fill="#fff" opacity=".85"/>
  <path d="M${cx - 22} -296 Q${cx} -318 ${cx + 22} -296" stroke="${furD}" stroke-width="3" fill="none" opacity=".7"/>`;
    const body = bg.body + flowers + `
<g transform="translate(${P(x)} 830) scale(${P(s)})">
  <ellipse cx="0" cy="8" rx="190" ry="26" fill="#000" opacity=".22"/>
  ${ear(-1, -10)}${ear(1, flop ? 48 : 8)}
  ${tufts(0, -118, 134, 124, 90, 13, 12, tuftFill, rand)}
  <ellipse cx="0" cy="-118" rx="134" ry="124" fill="url(#bFur)"/>
  <ellipse cx="-96" cy="-58" rx="62" ry="72" fill="url(#bFur)"/><ellipse cx="96" cy="-58" rx="62" ry="72" fill="url(#bFur)"/>
  <g clip-path="url(#bBodyClip)"><rect x="-140" y="-250" width="280" height="260" fill="url(#bShadow)"/><ellipse cx="0" cy="-100" rx="74" ry="84" fill="${furL}" opacity=".65"/></g>
  ${tufts(0, -100, 74, 84, 22, 10, 9, tuftLight, rand, Math.PI * 0.15, Math.PI * 0.85)}
  <ellipse cx="-74" cy="-8" rx="60" ry="21" fill="${fur}"/><ellipse cx="74" cy="-8" rx="60" ry="21" fill="${fur}"/>
  <path d="M-120 -6 v-10 M-108 -4 v-10 M108 -4 v-10 M120 -6 v-10" stroke="${furD}" stroke-width="2.5" stroke-linecap="round"/>
  <ellipse cx="-38" cy="-36" rx="25" ry="30" fill="${fur}"/><ellipse cx="38" cy="-36" rx="25" ry="30" fill="${fur}"/>
  <path d="M-46 -12 v-8 M-36 -10 v-8 M36 -10 v-8 M46 -12 v-8" stroke="${furD}" stroke-width="2.5" stroke-linecap="round"/>
  ${tufts(0, -278, 110, 96, 80, 10, 10, tuftFill, rand)}
  ${tufts(0, -262, 112, 84, 16, 20, 16, tuftLight, rand, Math.PI * 0.12, Math.PI * 0.88)}
  <ellipse cx="0" cy="-278" rx="110" ry="96" fill="url(#bFur)"/>
  <g clip-path="url(#bHeadClip)"><rect x="-120" y="-380" width="240" height="200" fill="url(#bShadow)" opacity=".8"/></g>
  ${eye(-46)}${eye(46)}
  <ellipse cx="-18" cy="-236" rx="20" ry="14" fill="${furL}"/><ellipse cx="18" cy="-236" rx="20" ry="14" fill="${furL}"/>
  <ellipse cx="-72" cy="-250" rx="22" ry="12" fill="#ff9fb0" opacity=".4"/><ellipse cx="72" cy="-250" rx="22" ry="12" fill="#ff9fb0" opacity=".4"/>
  <path d="M-12 -252 Q0 -260 12 -252 Q7 -243 0 -241 Q-7 -243 -12 -252 Z" fill="#ee8299"/>
  <ellipse cx="-3" cy="-254" rx="4" ry="2" fill="#fff" opacity=".6"/>
  <path d="M0 -241 v9 M0 -232 q-9 9 -19 3 M0 -232 q9 9 19 3" stroke="#6b4a4a" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <g stroke="${time === "night" ? "#c9c4d6" : "#ffffff"}" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".85">
    <path d="M-30 -240 Q-80 -258 -128 -252"/><path d="M-30 -234 Q-82 -236 -130 -226"/><path d="M-30 -228 Q-76 -218 -118 -202"/>
    <path d="M30 -240 Q80 -258 128 -252"/><path d="M30 -234 Q82 -236 130 -226"/><path d="M30 -228 Q76 -218 118 -202"/>
  </g>
  <g stroke="${meadow[time][1]}" stroke-width="3" stroke-linecap="round" fill="none">${front}</g>
</g>` + FINISH;
    return { defs: defs + FINISH_DEFS, body, caption: "a bunny" };
  }

  /* ---------- Lion ---------- */
  // Drawn like a wildlife portrait: head and flowing mane filling the frame.
  // The mane is one soft mass (light around the face, dark at the edge) filled with
  // hundreds of curved hair strands and feathered wisps, instead of hard shapes.
  function lion({ variant, rand, time }) {
    const manes = [["#4a250c", "#7a4216", "#a8662a", "#d6a056"], ["#33190a", "#5e3114", "#8c5224", "#bd8240"], ["#6e4216", "#9c6a2a", "#c8944a", "#ecc47a"]];
    const [m0, m1, m2, m3] = pick(manes, variant);
    const savanna = { day: ["#e3c06a", "#b88b3c"], sunset: ["#d4955a", "#985c30"], night: ["#403c5c", "#26243c"] };
    const bg = outdoor(time, savanna, rand, { acacia: true });
    const F = "M0 -150 C72 -150 114 -108 118 -40 C122 22 100 72 70 104 C50 128 26 150 0 152 C-26 150 -50 128 -70 104 C-100 72 -122 22 -118 -40 C-114 -108 -72 -150 0 -150 Z";

    // Mane outline: a wavy radius that hangs lower under the chin (onto the chest).
    const N = 64, radii = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, down = Math.max(0, Math.sin(a));
      radii.push(285 * (1 + 0.95 * down) * (1 - 0.1 * Math.abs(Math.cos(a))) * (0.92 + rand() * 0.12) * (i % 2 ? 1.06 : 1));
    }
    const R = (a) => {
      const f = (((a / (Math.PI * 2)) % 1) + 1) % 1 * N, i = Math.floor(f), t = f - i;
      return radii[i % N] * (1 - t) + radii[(i + 1) % N] * t;
    };
    const pt = (i) => { const a = (i / N) * Math.PI * 2; return [Math.cos(a) * radii[i % N], -10 + Math.sin(a) * radii[i % N]]; };
    let outline = "";
    for (let i = 0; i < N; i++) {
      const [x0, y0] = pt(i), [x1, y1] = pt(i + 1);
      outline += i === 0 ? `M${P((x0 + x1) / 2)} ${P((y0 + y1) / 2)}` : ` Q${P(x0)} ${P(y0)} ${P((x0 + x1) / 2)} ${P((y0 + y1) / 2)}`;
    }
    const [fx, fy] = pt(0), [gx, gy] = pt(1);
    outline += ` Q${P(fx)} ${P(fy)} ${P((fx + gx) / 2)} ${P((fy + gy) / 2)} Z`;

    const defs = bg.defs +
      `<radialGradient id="lMane" gradientUnits="userSpaceOnUse" cx="0" cy="-10" r="430"><stop offset=".25" stop-color="${m3}"/><stop offset=".45" stop-color="${m2}"/><stop offset=".72" stop-color="${m1}"/><stop offset="1" stop-color="${m0}"/></radialGradient>` +
      `<linearGradient id="lLight" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2c8" stop-opacity=".35"/><stop offset=".5" stop-color="#fff2c8" stop-opacity="0"/><stop offset="1" stop-color="#1a0c04" stop-opacity=".35"/></linearGradient>` +
      `<radialGradient id="lFace" cx=".42" cy=".3" r=".8"><stop offset="0" stop-color="#f6d08a"/><stop offset=".6" stop-color="#dfa556"/><stop offset="1" stop-color="#b77632"/></radialGradient>` +
      `<radialGradient id="lMuzzle" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fff3dc"/><stop offset="1" stop-color="#e7c690"/></radialGradient>` +
      `<radialGradient id="lIris" cx=".4" cy=".4" r=".7"><stop offset="0" stop-color="#ffd860"/><stop offset=".7" stop-color="#e09a1a"/><stop offset="1" stop-color="#8a5208"/></radialGradient>` +
      `<linearGradient id="lSide" x1="0" y1="0" x2="1" y2=".4"><stop offset=".45" stop-color="#6a3a14" stop-opacity="0"/><stop offset="1" stop-color="#6a3a14" stop-opacity=".45"/></linearGradient>` +
      `<filter id="lSoft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>` +
      `<filter id="lEdge" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="${variant + 3}"/><feDisplacementMap in="SourceGraphic" scale="22"/></filter>` +
      `<clipPath id="lFaceClip"><path d="${F}"/></clipPath>` +
      `<clipPath id="lManeClip"><path d="${outline}"/></clipPath>`;

    // Feathered wisps sticking out past the outline (drawn behind the mass).
    let wisps = "";
    for (let i = 0; i < 260; i++) {
      const a = rand() * Math.PI * 2, r = R(a) * (0.86 + rand() * 0.1), dir = a + (rand() - 0.5) * 0.7, L = 30 + rand() * 60, bend = (rand() - 0.5) * L * 0.8;
      const x = Math.cos(a) * r, y = -10 + Math.sin(a) * r, ex = x + Math.cos(dir) * L, ey = y + Math.sin(dir) * L;
      wisps += `<path d="M${P(x)} ${P(y)} Q${P((x + ex) / 2 - Math.sin(dir) * bend)} ${P((y + ey) / 2 + Math.cos(dir) * bend)} ${P(ex)} ${P(ey)}" stroke="${pick([m0, m1, shade(m0, 0.2)], i)}" stroke-width="${P(2 + rand() * 4)}" opacity="${P(0.5 + rand() * 0.4)}"/>`;
    }
    // Hair strands inside the mane: inner ones light, outer ones dark, each curving a little.
    const strands = [];
    for (let i = 0; i < 900; i++) {
      const a = rand() * Math.PI * 2, edge = R(a);
      const f = 0.36 + Math.pow(rand(), 0.8) * 0.62, r = edge * f;
      const x = Math.cos(a) * r, y = -10 + Math.sin(a) * r;
      const dir = a + (rand() - 0.5) * 0.45, L = 30 + rand() * 80 * f, bend = (rand() - 0.5) * L * 0.5;
      const ex = x + Math.cos(dir) * L, ey = y + Math.sin(dir) * L;
      const cx = (x + ex) / 2 - Math.sin(dir) * bend, cy = (y + ey) / 2 + Math.cos(dir) * bend;
      const lit = Math.cos(a + Math.PI * 0.75) > 0.3;
      const base = f < 0.55 ? m3 : f < 0.75 ? m2 : f < 0.9 ? m1 : m0;
      const col = rand() < 0.3 ? shade(base, -0.3) : lit ? shade(base, 0.22) : base;
      strands.push(`<path d="M${P(x)} ${P(y)} Q${P(cx)} ${P(cy)} ${P(ex)} ${P(ey)}" stroke="${col}" stroke-width="${P(2 + rand() * 4)}" opacity="${P(0.5 + rand() * 0.45)}"/>`);
    }
    // A lighter ruff of short fur right around the face.
    let ruff = "";
    for (let i = 0; i < 150; i++) {
      const a = rand() * Math.PI * 2, r = 140 + rand() * 50;
      const x = Math.cos(a) * r * 0.9, y = -4 + Math.sin(a) * r, L = 18 + rand() * 30;
      ruff += `<path d="M${P(x)} ${P(y)} q ${P(Math.cos(a) * L * 0.5 + (rand() - 0.5) * 8)} ${P(Math.sin(a) * L * 0.5)} ${P(Math.cos(a) * L)} ${P(Math.sin(a) * L)}" stroke="${pick([m3, shade(m3, 0.15), m2], i)}" stroke-width="${P(2 + rand() * 3)}"/>`;
    }
    let facefur = "";
    for (let i = 0; i < 160; i++) {
      const x = (rand() - 0.5) * 230, y = -140 + rand() * 280, a = Math.atan2(y + 160, x) + (rand() - 0.5) * 0.3, L = 7 + rand() * 7;
      facefur += `<path d="M${P(x)} ${P(y)} l${P(Math.cos(a) * L)} ${P(Math.sin(a) * L)}"/>`;
    }
    const ear = (x, d) => `<g transform="translate(${x} -120) rotate(${d * 14})"><ellipse rx="40" ry="34" fill="#b97c3a"/><ellipse rx="40" ry="34" fill="url(#lLight)"/><ellipse cy="4" rx="24" ry="20" fill="#5a3218"/><path d="M-14 16 q14 -22 28 0" stroke="#f0d29c" stroke-width="5" fill="none" opacity=".75"/><g stroke="#f0d29c" stroke-width="2" stroke-linecap="round" opacity=".6"><path d="M-8 -2 l-4 -10 M0 -4 l0 -11 M8 -2 l4 -10"/></g></g>`;
    const eye = (cx, dir) => `<g transform="translate(${cx} -34) scale(${dir} 1)">
  <path d="M30 -22 Q0 -40 -34 -24" stroke="#f7e2b4" stroke-width="7" fill="none" stroke-linecap="round" opacity=".85"/>
  <path d="M22 6 Q-2 -18 -30 -8 Q-6 14 22 6 Z" fill="url(#lIris)" stroke="#24140a" stroke-width="3.5" stroke-linejoin="round"/>
  <ellipse cx="-3" cy="-2" rx="6" ry="8" fill="#140a04"/><circle cx="-7" cy="-6" r="3" fill="#fff"/>
  <path d="M22 6 Q32 34 26 60" stroke="#3a2210" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>
</g>`;
    const sc = P(1 + (variant % 2) * 0.05);
    const body = bg.body + `
<g transform="translate(512 520) scale(${sc})">
  <path d="M-400 560 C-410 380 -330 260 -180 230 L180 230 C330 260 410 380 400 560 Z" fill="#b57a3a"/>
  <path d="M180 230 C330 260 410 380 400 560 L250 560 C260 420 230 320 180 230 Z" fill="#6a3a14" opacity=".3"/>
  <g fill="none" stroke-linecap="round">${wisps}</g>
  <path d="${outline}" fill="url(#lMane)" filter="url(#lEdge)"/>
  <g clip-path="url(#lManeClip)">
    <g fill="none" stroke-linecap="round">${strands.join("")}</g>
    <rect x="-520" y="-420" width="1040" height="960" fill="url(#lLight)"/>
  </g>
  <g transform="scale(1.2)">
  <g fill="none" stroke-linecap="round" opacity=".9">${ruff}</g>
  <ellipse cx="0" cy="168" rx="130" ry="44" fill="#2a1406" opacity=".35" filter="url(#lSoft)"/>
  ${ear(-92, -1)}${ear(92, 1)}
  <path d="${F}" fill="url(#lFace)"/>
  <g clip-path="url(#lFaceClip)">
    <rect x="-130" y="-160" width="260" height="320" fill="url(#lSide)"/>
    <path d="M-100 -62 Q-50 -96 0 -72 Q50 -96 100 -62 Q50 -74 0 -52 Q-50 -74 -100 -62 Z" fill="#7a4518" opacity=".32"/>
    <path d="M-24 -130 Q0 -140 24 -130 L22 24 L-22 24 Z" fill="#f8dba2" opacity=".5"/>
    <g stroke="#9c6026" stroke-width="1.6" stroke-linecap="round" opacity=".35">${facefur}</g>
  </g>
  ${eye(-50, 1)}${eye(50, -1)}
  <ellipse cx="-33" cy="64" rx="46" ry="36" fill="url(#lMuzzle)"/><ellipse cx="33" cy="64" rx="46" ry="36" fill="url(#lMuzzle)"/>
  <ellipse cx="0" cy="114" rx="34" ry="21" fill="#fbecd0"/>
  <path d="M-32 28 Q0 16 32 28 Q28 48 10 58 Q0 64 -10 58 Q-28 48 -32 28 Z" fill="#a85e4c" stroke="#2e1a10" stroke-width="3" stroke-linejoin="round"/>
  <ellipse cx="-4" cy="31" rx="12" ry="4" fill="#fff" opacity=".3"/>
  <path d="M-18 48 q6 6 12 2 M18 48 q-6 6 -12 2" stroke="#2e1a10" stroke-width="2.5" fill="none"/>
  <path d="M0 62 v16 M0 78 Q-18 96 -40 86 M0 78 Q18 96 40 86" stroke="#2e1a10" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <g fill="#5a3a22">${[-1, 1].map((d) => [0, 1, 2].map((k) => [0, 1, 2, 3].map((j) => `<circle cx="${d * (24 + j * 12)}" cy="${52 + k * 10 + j * 2}" r="1.8"/>`).join("")).join("")).join("")}</g>
  <g stroke="#fff" stroke-width="1.4" fill="none" opacity=".75" stroke-linecap="round">${[-1, 1].map((d) => [0, 1, 2].map((k) => `<path d="M${d * 60} ${60 + k * 10} Q${d * 110} ${50 + k * 16} ${d * 160} ${44 + k * 26}"/>`).join("")).join("")}</g>
  </g>
</g>` + FINISH;
    return { defs: defs + FINISH_DEFS, body, caption: "a lion" };
  }

  /* ---------- Real-life portraits (painted illustrations, not photos) ---------- */
  const SKINS = [["#f3cdb0", "#d29c7c"], ["#e2ad8a", "#b77a5a"], ["#c68a64", "#965e3c"], ["#8e5b3c", "#633a22"], ["#f6dcc7", "#d9ab8e"], ["#a9714d", "#77462c"]];
  const HAIRS = [["#2b1d16", "#5a4030"], ["#5a3a22", "#946640"], ["#14110f", "#4a403a"], ["#9a6a2c", "#e0b060"], ["#6b2f1d", "#b25a34"], ["#3a2a20", "#6a5240"]];
  const SHIRTS = [["#3b5b8c", "#223c64"], ["#c8553d", "#8e3626"], ["#2f6f5e", "#1b4a3e"], ["#ece6da", "#bdb3a0"], ["#6a4c93", "#45306a"], ["#2b2d35", "#121318"]];
  const IRIS = [["#7a5634", "#2e1d10"], ["#5a90c4", "#1f3f60"], ["#6c8c44", "#2d4219"], ["#9a7a44", "#4a3418"], ["#4a3426", "#140c07"]];
  const BACKS = [["#efe9f6", "#a99ec4"], ["#e3eef6", "#8eaac2"], ["#f7ebde", "#c8a582"], ["#e4f1e6", "#94b89c"], ["#f6e2e8", "#c696a6"], ["#e1e3ec", "#9398b2"]];

  function person({ variant, rand }, kind) {
    const girl = kind === "girl";
    const curly = variant % 3 === 2;
    const [sk, skD] = pick(SKINS, variant * 2 + (girl ? 1 : 0));
    const [hr, hrL] = pick(HAIRS, variant + (girl ? 2 : 0));
    const hrD = shade(hr, -0.35);
    const [sh, shD] = pick(SHIRTS, variant);
    const [ir, irD] = pick(IRIS, variant);
    const [bg, bgD] = pick(BACKS, variant);
    const lip = girl ? "#c2626a" : shade(skD, -0.05);
    const head = girl
      ? "M512 275 C632 275 684 365 680 470 C676 580 610 680 512 700 C414 680 348 580 344 470 C340 365 392 275 512 275 Z"
      : "M512 270 C635 270 688 360 684 470 C681 570 640 650 580 690 C550 708 474 708 444 690 C384 650 343 570 340 470 C336 360 389 270 512 270 Z";
    const HB = "M334 482 C320 330 410 236 520 238 C642 242 708 334 692 482 C680 420 662 382 642 360 C600 382 522 376 470 352 C440 374 402 382 372 372 C352 404 342 442 334 482 Z";
    const GB = "M330 470 C298 300 410 210 512 210 C614 210 726 300 694 470 C702 610 742 770 726 912 L604 912 C626 782 640 650 622 520 L402 520 C384 650 398 782 420 912 L298 912 C282 770 322 610 330 470 Z";
    const GF = "M344 482 C328 330 420 236 516 236 C622 236 702 330 682 474 C662 400 622 350 560 330 C520 384 440 404 380 414 C362 434 352 458 344 482 Z";
    const defs =
      `<radialGradient id="pBg" cx=".5" cy=".36" r=".8"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bgD}"/></radialGradient>` +
      `<radialGradient id="pSkin" cx=".42" cy=".36" r=".72"><stop offset="0" stop-color="${shade(sk, 0.08)}"/><stop offset=".65" stop-color="${sk}"/><stop offset="1" stop-color="${skD}"/></radialGradient>` +
      `<linearGradient id="pSide" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="${skD}" stop-opacity="0"/><stop offset="1" stop-color="${skD}" stop-opacity=".6"/></linearGradient>` +
      `<linearGradient id="pHair" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${hrL}"/><stop offset=".45" stop-color="${hr}"/><stop offset="1" stop-color="${hrD}"/></linearGradient>` +
      `<linearGradient id="pShirt" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${shade(sh, 0.12)}"/><stop offset="1" stop-color="${shD}"/></linearGradient>` +
      `<radialGradient id="pIris" cx=".45" cy=".42" r=".6"><stop offset="0" stop-color="${shade(ir, 0.35)}"/><stop offset=".55" stop-color="${ir}"/><stop offset="1" stop-color="${irD}"/></radialGradient>` +
      `<filter id="pBlur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>` +
      `<filter id="pSoft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>` +
      `<clipPath id="pFace"><path d="${head}"/></clipPath>` +
      `<clipPath id="pHairClip"><path d="${girl ? GF : HB}"/></clipPath>` +
      `<clipPath id="pBackClip"><path d="${GB}"/></clipPath>` +
      [452, 572].map((cx, i) => `<clipPath id="pEye${i}"><path d="M${cx - 38} 470 Q${cx} 444 ${cx + 38} 470 Q${cx} 490 ${cx - 38} 470 Z"/></clipPath>`).join("");

    let bokeh = "";
    for (let i = 0; i < 10; i++) bokeh += `<circle cx="${P(rand() * 1024)}" cy="${P(rand() * 760)}" r="${P(30 + rand() * 70)}" fill="#fff" opacity="${P(0.07 + rand() * 0.12)}" filter="url(#pBlur)"/>`;

    // Hair strands, following the flow from the crown.
    const strandSet = (n, fromY, endFn, clip) => {
      let s = "";
      for (let i = 0; i < n; i++) {
        const [ex, ey] = endFn(rand());
        const sx = 512 + (ex - 512) * 0.3 + (rand() - 0.5) * 50, sy = fromY + rand() * 24;
        const cx = (sx + ex) / 2 + (ex - 512) * 0.25, cy = Math.min(sy, ey) - 10 + (ey - sy) * 0.3;
        s += `<path d="M${P(sx)} ${P(sy)} Q${P(cx)} ${P(cy)} ${P(ex)} ${P(ey)}" stroke="${rand() < 0.55 ? hrD : hrL}" stroke-width="${P(1.5 + rand() * 2.5)}" opacity="${P(0.3 + rand() * 0.4)}"/>`;
      }
      return `<g clip-path="url(#${clip})" fill="none" stroke-linecap="round">${s}</g>`;
    };
    const curls = (n, test, rmin, rmax) => {
      let s = "", hi = "";
      for (let i = 0, tries = 0; i < n && tries < n * 40; tries++) {
        const x = 260 + rand() * 504, y = 180 + rand() * 740;
        if (!test(x, y)) continue;
        i++;
        const r = rmin + rand() * (rmax - rmin);
        s += `<circle cx="${P(x)}" cy="${P(y)}" r="${P(r)}" fill="${pick([hr, shade(hr, 0.1), shade(hr, -0.12)], i)}" stroke="${hrD}" stroke-width="1.6"/>`;
        hi += `<path d="M${P(x - r * 0.55)} ${P(y + r * 0.1)} a ${P(r * 0.55)} ${P(r * 0.55)} 0 1 1 ${P(r * 0.6)} ${P(r * 0.45)}"/>`;
      }
      return s + `<g stroke="${hrL}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".6">${hi}</g>`;
    };
    const inFace = (x, y) => ((x - 512) / 165) ** 2 + ((y - 495) / 220) ** 2 < 1;

    let backHair = "", frontHair = "";
    if (girl && curly) {
      backHair = `<ellipse cx="512" cy="540" rx="235" ry="345" fill="${hrD}"/>` + curls(560, (x, y) => ((x - 512) / 255) ** 2 + ((y - 520) / 370) ** 2 < 1 && y < 900 && !inFace(x, y), 13, 21);
      frontHair = curls(120, (x, y) => y < 360 + Math.abs(x - 512) * 0.2 && ((x - 512) / 190) ** 2 + ((y - 330) / 130) ** 2 < 1, 12, 18);
    } else if (girl) {
      backHair = `<path d="${GB}" fill="url(#pHair)"/>` + strandSet(70, 214, (r) => [306 + r * 412, 600 + rand() * 300], "pBackClip");
      frontHair = `<path d="${GF}" fill="url(#pHair)"/>` + strandSet(40, 240, (r) => [340 + r * 340, 330 + rand() * 120], "pHairClip") +
"";
    } else if (curly) {
      frontHair = `<path d="${HB}" fill="${hrD}"/>` + curls(280, (x, y) => ((x - 512) / 196) ** 2 + ((y - 350) / 136) ** 2 < 1 && y < 372 + Math.abs(x - 512) * 0.45, 11, 17);
    } else {
      let fringe = "";
      for (let k = 0; k < 15; k++) {
        const x = 372 + k * 20 + (rand() - 0.5) * 8, y = 350 + ((x - 512) / 150) ** 2 * 16;
        fringe += lock(x, y, Math.PI / 2 - 0.6 + (rand() - 0.5) * 0.3, 32 + rand() * 26, 22 + rand() * 10, (rand() - 0.5) * 14, `fill="${pick([hr, shade(hr, 0.08), hrD], k)}"`);
      }
      frontHair = `<path d="${HB}" fill="url(#pHair)"/>` + fringe + strandSet(55, 246, (r) => { const x = 336 + r * 354; return [x, x < 380 || x > 648 ? 400 + rand() * 70 : 352 + rand() * 26]; }, "pHairClip");
    }
    const shine = curly ? "" : `<path d="M410 300 C462 268 566 266 618 298" stroke="${hrL}" stroke-width="16" fill="none" opacity=".35" stroke-linecap="round" filter="url(#pSoft)"/>`;
    // Shadow the hair casts on the forehead.
    const hairShadow = curly
      ? `<ellipse cx="512" cy="360" rx="190" ry="60" fill="${skD}" opacity=".45" filter="url(#pSoft)"/>`
      : `<path d="${girl ? GF : HB}" transform="translate(0 14)" fill="${skD}" opacity=".5" filter="url(#pSoft)"/>`;

    const brows = hairStrokes(414, 428, 452, 404, 494, 420, girl ? 20 : 26, girl ? 11 : 14, hr, girl ? 2 : 2.8, rand, 0.5) +
      hairStrokes(610, 428, 572, 404, 530, 420, girl ? 20 : 26, girl ? 11 : 14, hr, girl ? 2 : 2.8, rand, 0.5) +
      `<path d="M414 428 Q452 404 494 420 M610 428 Q572 404 530 420" stroke="${hr}" stroke-width="${girl ? 5 : 8}" fill="none" opacity=".35" stroke-linecap="round"/>`;
    const eyes = [452, 572].map((cx, i) => {
      const out = i === 0 ? -1 : 1;
      let fibers = "";
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; fibers += `<path d="M${P(cx + Math.cos(a) * 7)} ${P(468 + Math.sin(a) * 7)} L${P(cx + Math.cos(a) * 14)} ${P(468 + Math.sin(a) * 14)}"/>`; }
      return `<ellipse cx="${cx}" cy="482" rx="40" ry="14" fill="${skD}" opacity=".3" filter="url(#pSoft)"/>
  <path d="M${cx - 38} 470 Q${cx} 444 ${cx + 38} 470 Q${cx} 490 ${cx - 38} 470 Z" fill="#f7f2ec"/>
  <g clip-path="url(#pEye${i})">
    <circle cx="${cx}" cy="468" r="16" fill="url(#pIris)" stroke="${irD}" stroke-width="2"/>
    <g stroke="${shade(ir, 0.4)}" stroke-width="1" opacity=".45">${fibers}</g>
    <circle cx="${cx}" cy="468" r="6.5" fill="#0e0907"/>
    <path d="M${cx - 40} 462 Q${cx} 446 ${cx + 40} 462 L${cx + 40} 440 L${cx - 40} 440 Z" fill="${skD}" opacity=".45"/>
    <path d="M${cx - 38} 470 Q${cx} 444 ${cx + 38} 470" stroke="#000" stroke-width="8" fill="none" opacity=".12"/>
  </g>
  <circle cx="${cx + 5}" cy="462" r="4" fill="#fff" opacity=".92"/><circle cx="${cx - 6}" cy="474" r="1.8" fill="#fff" opacity=".6"/>
  <path d="M${cx - 40} 471 Q${cx - 6} 438 ${cx + 40} 469" stroke="#2a1c16" stroke-width="${girl ? 5 : 4}" fill="none" stroke-linecap="round"/>
  <path d="M${cx - 34} 455 Q${cx} 434 ${cx + 34} 454" stroke="${skD}" stroke-width="2.5" fill="none" opacity=".75"/>
  <path d="M${cx - 30} 479 Q${cx} 489 ${cx + 32} 477" stroke="#d99a8e" stroke-width="2" fill="none" opacity=".7"/>
  ${girl ? `<path d="M${cx + out * 38} 469 l${out * 12} -10 M${cx + out * 30} 461 l${out * 9} -12 M${cx + out * 20} 456 l${out * 5} -12" stroke="#1e1410" stroke-width="2.6" stroke-linecap="round"/>` : ""}`;
    }).join("");

    const ear = `<path d="M352 448 C324 436 314 480 324 512 C330 538 348 548 362 536 Z" fill="${sk}"/><path d="M344 466 C332 472 332 500 342 520" stroke="${skD}" stroke-width="4" fill="none" opacity=".6" stroke-linecap="round"/>`;
    const collar = girl
      ? `<path d="M424 800 Q512 896 600 800 Z" fill="${sk}"/><path d="M424 800 Q512 896 600 800" stroke="${shD}" stroke-width="7" fill="none"/>
<path d="M448 842 Q480 852 500 846 M524 846 Q544 852 576 842" stroke="${skD}" stroke-width="3" fill="none" opacity=".55" stroke-linecap="round"/>
${variant % 2 ? `<path d="M452 806 Q512 868 572 806" stroke="#d8b25a" stroke-width="2.2" fill="none"/><circle cx="512" cy="868" r="6" fill="#e8c46a"/>` : ""}`
      : `<path d="M440 792 Q512 852 584 792" stroke="${shD}" stroke-width="13" fill="none"/><path d="M440 792 Q512 852 584 792" stroke="${shade(sh, 0.2)}" stroke-width="2" fill="none"/>`;
    const folds = `<g stroke="${shD}" stroke-width="5" fill="none" opacity=".45" stroke-linecap="round"><path d="M300 900 Q340 940 360 1010"/><path d="M724 900 Q684 940 664 1010"/><path d="M420 940 Q430 980 426 1024"/></g>`;

    const body = `<rect width="1024" height="1024" fill="url(#pBg)"/>${bokeh}
<ellipse cx="512" cy="1000" rx="420" ry="70" fill="#000" opacity=".14" filter="url(#pBlur)"/>
${backHair}
<path d="M150 1024 C160 904 262 842 404 816 C444 808 460 792 462 772 L562 772 C564 792 580 808 620 816 C762 842 864 904 874 1024 Z" fill="url(#pShirt)"/>
${folds}
<path d="M462 640 L458 792 Q512 822 566 792 L562 640 Z" fill="${sk}"/>
<path d="M530 650 L534 790 Q550 788 566 792 L562 640 Z" fill="${skD}" opacity=".45"/>
<path d="M462 646 Q512 742 562 646 L562 636 L462 636 Z" fill="${skD}" opacity=".8" filter="url(#pSoft)"/>
${collar}
${ear}<g transform="translate(1024 0) scale(-1 1)">${ear}</g>
${girl ? `<circle cx="340" cy="540" r="5" fill="#e8c46a"/><circle cx="684" cy="540" r="5" fill="#e8c46a"/>` : ""}
<path d="${head}" fill="url(#pSkin)"/>
<g clip-path="url(#pFace)">
  <rect x="330" y="260" width="370" height="460" fill="url(#pSide)"/>
  ${hairShadow}
  <ellipse cx="512" cy="712" rx="170" ry="60" fill="${skD}" opacity=".45" filter="url(#pBlur)"/>
  <ellipse cx="470" cy="350" rx="90" ry="46" fill="#fff" opacity=".13" filter="url(#pBlur)"/>
  <ellipse cx="436" cy="540" rx="40" ry="18" fill="#fff" opacity=".13" filter="url(#pSoft)"/>
  <ellipse cx="636" cy="560" rx="34" ry="70" fill="${skD}" opacity=".3" filter="url(#pBlur)"/>
  <ellipse cx="418" cy="566" rx="38" ry="20" fill="#e5777a" opacity="${girl ? 0.15 : 0.08}" filter="url(#pSoft)"/>
  <ellipse cx="606" cy="566" rx="38" ry="20" fill="#e5777a" opacity="${girl ? 0.15 : 0.08}" filter="url(#pSoft)"/>
</g>
${brows}
${eyes}
<path d="M520 482 Q534 528 540 552 Q528 550 516 540 Z" fill="${skD}" opacity=".45" filter="url(#pSoft)"/>
<path d="M506 484 Q500 528 492 548" stroke="${skD}" stroke-width="3" fill="none" opacity=".6" stroke-linecap="round"/>
<path d="M484 550 Q490 566 504 562 M540 550 Q534 566 520 562" stroke="${skD}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
<ellipse cx="497" cy="560" rx="7" ry="4" fill="${shade(skD, -0.35)}" opacity=".6"/><ellipse cx="527" cy="560" rx="7" ry="4" fill="${shade(skD, -0.35)}" opacity=".6"/>
<ellipse cx="512" cy="546" rx="10" ry="6" fill="#fff" opacity=".22"/>
<path d="M516 490 Q520 518 518 534" stroke="#fff" stroke-width="5" fill="none" opacity=".2" stroke-linecap="round"/>
<path d="M504 586 Q512 598 520 586" stroke="${skD}" stroke-width="3" fill="none" opacity=".5"/>
<path d="M468 612 Q490 598 512 605 Q534 598 556 612 Q512 620 468 612 Z" fill="${shade(lip, -0.12)}"/>
<path d="M468 612 Q512 622 556 612 Q540 640 512 643 Q484 640 468 612 Z" fill="${lip}"/>
<path d="M468 612 Q512 622 556 612" stroke="${shade(lip, -0.45)}" stroke-width="2.5" fill="none"/>
<ellipse cx="510" cy="629" rx="16" ry="4.5" fill="#fff" opacity=".28"/>
<path d="M484 662 Q512 676 540 662" stroke="${skD}" stroke-width="3" fill="none" opacity=".35" filter="url(#pSoft)"/>
${frontHair}
${shine}
` + FINISH;
    return { defs: defs + FINISH_DEFS, body, caption: girl ? "a portrait of a girl" : "a portrait of a boy" };
  }

  /* ---------- Anime boy ---------- */
  /* Anime boy, front view, built the way anime tutorials teach it:
     - Proportions: eyes on the middle line of the head, one eye-width apart; a narrow jaw
       with a defined jaw angle and a pointed chin; ears between the eye line and the nose.
     - Hair (bangs first, then the top with crossing strands, then the main mass, then the ends at
       the neck): curved, pointed clumps that grow from the crown, with volume above the skull.
     - Cel shading: hard-edged shadow under the bangs, under the chin and on the side away from the light.
     - Line weight: thick outer silhouette, thinner inner lines. */
  function animeBoy({ variant, rand }) {
    const hairs = [["#26223a", "#5a5290"], ["#2c4f9e", "#8fb4f4"], ["#d9692a", "#ffc58a"], ["#c9c6d8", "#ffffff"], ["#5c3a26", "#b07e5a"], ["#9e2338", "#f27b8e"]];
    const irises = [["#3b8ff0", "#102a6a"], ["#d94848", "#4e0c12"], ["#2fae7e", "#08402a"], ["#e6a52a", "#6a3c06"], ["#8c58e6", "#2e1270"], ["#1fa9ba", "#06404a"]];
    const backs = [["#cfe6ff", "#6fa6e6"], ["#ffe1ec", "#e08fb2"], ["#dcf5e6", "#72c39a"], ["#fff0cc", "#efae5c"], ["#e9e2ff", "#9584dc"], ["#d2f3f6", "#58b5c6"]];
    const outfits = [["#262a40", "#14162a"], ["#eceef4", "#b4b8c8"], ["#30609e", "#1a3862"], ["#2e3a2e", "#182018"], ["#7a2a32", "#4a141c"], ["#e8dcc2", "#b8a47e"]];
    const [hr, hrL] = pick(hairs, variant), [ir, irD] = pick(irises, variant), [bg, bgD] = pick(backs, variant), [jk, jkD] = pick(outfits, variant + 1);
    const hrD = shade(hr, -0.38), hrS = shade(hr, -0.2);
    const sk = "#ffe9dc", skS = "#f4c2ad", skD = "#e3a28e", line = "#2b1c24";
    const spiky = variant % 2 === 0; // two hair styles: spiky shounen hair, or softer swept hair
    const sweep = (variant % 3) - 1; // which way the bangs flow: -1 left, 0 middle, 1 right

    // Face: temples, cheekbones, a jaw angle, then a narrow pointed chin.
    const face = "M512 236 C606 236 664 306 664 410 C664 470 660 512 648 548 C630 592 568 636 520 656 Q512 659 504 656 C456 636 394 592 376 548 C364 512 360 470 360 410 C360 306 418 236 512 236 Z";
    const defs =
      `<linearGradient id="aBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bgD}"/><stop offset="1" stop-color="${bg}"/></linearGradient>` +
      `<linearGradient id="aHair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(hr, 0.12)}"/><stop offset=".6" stop-color="${hr}"/><stop offset="1" stop-color="${hrS}"/></linearGradient>` +
      `<linearGradient id="aIris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${irD}"/><stop offset=".45" stop-color="${ir}"/><stop offset="1" stop-color="${shade(ir, 0.55)}"/></linearGradient>` +
      `<linearGradient id="aJk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(jk, 0.12)}"/><stop offset="1" stop-color="${jkD}"/></linearGradient>` +
      `<linearGradient id="aSkin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sk}"/><stop offset="1" stop-color="${shade(sk, -0.03)}"/></linearGradient>` +
      `<clipPath id="aFace"><path d="${face}"/></clipPath>` +
      `<filter id="aGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>` +
      `<filter id="aBlur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>`;

    // Background: soft bokeh plus falling petals or sparkles.
    let deco = "";
    for (let i = 0; i < 9; i++) deco += `<circle cx="${P(rand() * 1024)}" cy="${P(rand() * 800)}" r="${P(30 + rand() * 70)}" fill="#fff" opacity="${P(0.1 + rand() * 0.16)}" filter="url(#aBlur)"/>`;
    if (variant % 2 === 0) {
      for (let i = 0; i < 22; i++) deco += `<path d="M0 0 C8 -10 20 -6 18 4 C14 12 4 12 0 0 Z" fill="#ffc4d6" opacity="${P(0.55 + rand() * 0.4)}" transform="translate(${P(rand() * 1024)} ${P(rand() * 1000)}) rotate(${P(rand() * 360)}) scale(${P(0.8 + rand() * 1.2)})"/>`;
    } else {
      let sp = "";
      for (let i = 0; i < 24; i++) {
        const x = rand() * 1024, y = rand() * 760, s = 4 + rand() * 9;
        sp += `<path d="M${P(x)} ${P(y - s)} L${P(x + s * 0.3)} ${P(y)} L${P(x)} ${P(y + s)} L${P(x - s * 0.3)} ${P(y)} Z M${P(x - s)} ${P(y)} L${P(x)} ${P(y + s * 0.3)} L${P(x + s)} ${P(y)} L${P(x)} ${P(y - s * 0.3)} Z" opacity="${P(0.4 + rand() * 0.5)}"/>`;
      }
      deco += `<g fill="#fff" filter="url(#aGlow)">${sp}</g><g fill="#fff">${sp}</g>`;
    }

    /** One clump of hair from root (x0,y0) to a pointed tip (x1,y1). bend curves it sideways; w is its width at the root. */
    const clump = (x0, y0, x1, y1, w, bend) => {
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, h = w / 2;
      const mx = x0 + dx * 0.5 + nx * bend, my = y0 + dy * 0.5 + ny * bend;
      const tipCurl = spiky ? 0.15 : 0.35; // soft hair bends more at the tip
      return `M${P(x0 + nx * h)} ${P(y0 + ny * h)} Q${P(mx + nx * h * 0.75)} ${P(my + ny * h * 0.75)} ${P(x1 + nx * bend * tipCurl)} ${P(y1 + ny * bend * tipCurl)} Q${P(mx - nx * h * 0.55)} ${P(my - ny * h * 0.55)} ${P(x0 - nx * h)} ${P(y0 - ny * h)} Z`;
    };
    const crownX = 512 + sweep * 26, crownY = 190;

    // 1. Back hair: the main mass behind the head, ending in clumps at the neck.
    let backPaths = "";
    for (const dir of [-1, 1]) {
      // Side mass: bulges out past the skull, then ends in pointed clumps around the neck
      // (tutorial step 4: finish the hair ends at the neck).
      const X = (dx) => P(512 + dir * dx), j = () => (rand() - 0.5) * 14;
      const flare = spiky ? 26 : 0;
      backPaths += `<path d="M${X(110)} 230 C${X(214)} 250 ${X(246 + flare)} 380 ${X(236 + flare)} 470 ` +
        `Q${X(232 + flare)} 560 ${X(244 + flare * 1.6 + j())} ${P(628 + j())} ` +
        `Q${X(214)} 600 ${X(200)} 572 Q${X(206 + flare + j())} 630 ${X(196 + flare + j())} ${P(672 + j())} ` +
        `Q${X(172)} 630 ${X(160)} 590 Q${X(160 + j())} 640 ${X(140 + j())} ${P(660 + j())} ` +
        `Q${X(130)} 560 ${X(120)} 430 Z"/>`;
    }
    if (spiky) {
      // A few spikes sticking up and out from the back of the head.
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k / 5 - 0.5) * 2.6 + (rand() - 0.5) * 0.12;
        const reach = 245 + rand() * 40 - Math.abs(k / 5 - 0.5) * 20;
        backPaths += `<path d="${clump(512 + Math.cos(a) * 90, 380 + Math.sin(a) * 120, 512 + Math.cos(a) * reach, 390 + Math.sin(a) * reach, 130, sweep * 26 + (rand() - 0.5) * 30)}"/>`;
      }
    }
    const backMass = `<path d="M344 590 C306 430 330 190 512 168 C694 190 718 430 680 590 Z"/>`;
    const backHair = `<g fill="${hrS}" stroke="${line}" stroke-width="6" stroke-linejoin="round">${backMass}${backPaths}</g><g fill="${hrS}">${backMass}${backPaths}</g>`;

    // 2. Bangs: clumps from the crown over the forehead, longer at the sides (they frame the face).
    const bangs = [];
    const nb = spiky ? 9 : 8;
    for (let k = 0; k < nb; k++) {
      const u = k / (nb - 1) - 0.5; // -0.5 … 0.5 across the forehead
      const tipX = 512 + u * 300 + sweep * 18 + (rand() - 0.5) * 14;
      const side = Math.abs(u);
      const tipY = 392 + side * side * 260 + (rand() - 0.3) * (spiky ? 40 : 22) + (k % 2) * 16;
      const rootX = crownX + u * 150, rootY = 250 + side * 30;
      bangs.push([rootX, rootY, tipX, tipY, 70 + rand() * 24 - side * 16, (u * 40 + sweep * 34) * (spiky ? 0.7 : 1.2)]);
    }
    // Side locks in front of the ears, down to the jaw.
    bangs.push([crownX - 110, 270, 370 + sweep * 6, 600, 64, -14], [crownX + 110, 270, 654 + sweep * 6, 600, 64, 14]);

    // Top of the head: volume above the skull, with strands crossing (step 2 of the tutorial).
    const top = `M350 470 C322 320 396 184 512 174 C628 184 702 320 674 470 C646 384 594 318 512 306 C430 318 378 384 350 470 Z`;
    // Each clump is its own <path>: one path with overlapping parts would leave holes in the hair.
    const frontHair = [top, ...bangs.map((b) => clump(...b))].map((d) => `<path d="${d}"/>`).join("");
    let crossing = "";
    for (let k = 0; k < 7; k++) {
      const u = k / 6 - 0.5;
      crossing += `M${P(crownX + u * 60)} ${P(196)} Q${P(512 + u * 200 - sweep * 20)} ${P(226 + Math.abs(u) * 30)} ${P(512 + u * 290 + (rand() - 0.5) * 20)} ${P(300 + Math.abs(u) * 90)} `;
    }

    // Cel shading on the hair: a darker band under each bang (lower half), and jagged highlight streaks.
    let hairShade = "";
    // A streak is pointed at both ends, so the shadow never shows a flat, blocky edge.
    const streak = (x0, y0, x1, y1, w) => {
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L * w, ny = dx / L * w;
      return `M${P(x0)} ${P(y0)} Q${P(x0 + dx * 0.4 + nx)} ${P(y0 + dy * 0.4 + ny)} ${P(x1)} ${P(y1)} Q${P(x0 + dx * 0.55 - nx * 0.2)} ${P(y0 + dy * 0.55 - ny * 0.2)} ${P(x0)} ${P(y0)} Z`;
    };
    for (const [x0, y0, x1, y1, w] of bangs) {
      const t = 0.42, sx = x0 + (x1 - x0) * t + w * 0.12, sy = y0 + (y1 - y0) * t;
      hairShade += `<path d="${streak(sx, sy, x1 - (x1 - x0) * 0.04, y1 - (y1 - y0) * 0.06, w * 0.38)}"/>`;
    }
    let shine = "";
    for (let k = 0; k < 9; k++) {
      const u = k / 8 - 0.5, x = 512 + u * 270 + sweep * 10, y = 242 + u * u * 150 + (rand() - 0.5) * 8;
      const ang = Math.atan2(y - crownY, x - crownX), len = 22 + rand() * 18, wid = 9 + rand() * 5;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      shine += `<path d="M${P(x - ca * len)} ${P(y - sa * len)} L${P(x - sa * wid / 2)} ${P(y + ca * wid / 2)} L${P(x + ca * len)} ${P(y + sa * len)} L${P(x + sa * wid / 2)} ${P(y - ca * wid / 2)} Z"/>`;
    }

    // 3. Eyes: sharper and wider than tall (boys' eyes), thick upper lash line, lid shadow over the iris.
    const eye = (cx, dir) => `<g transform="translate(${cx} 470) scale(${dir * 1.22} 1.22)">
  <path d="M-44 -6 Q-26 -30 8 -30 Q34 -28 42 -6 Q34 22 2 26 Q-30 24 -44 -6 Z" fill="#fdfcff"/>
  <path d="M-44 -6 Q-26 -30 8 -30 Q34 -28 42 -6 Q30 -14 6 -14 Q-24 -16 -44 -6 Z" fill="${shade(ir, -0.2)}" opacity=".18"/>
  <g clip-path="url(#aEyeC)">
    <circle cx="2" cy="2" r="27" fill="url(#aIris)" stroke="${irD}" stroke-width="2.5"/>
    <circle cx="2" cy="6" r="17" fill="none" stroke="${shade(ir, 0.4)}" stroke-width="1.5" opacity=".55"/>
    <ellipse cx="2" cy="4" rx="10" ry="14" fill="#120a18"/>
    <path d="M-50 -40 L50 -40 L50 -12 Q4 -2 -50 -10 Z" fill="${irD}" opacity=".45"/>
  </g>
  <ellipse cx="-8" cy="-10" rx="8" ry="6" fill="#fff"/><circle cx="12" cy="14" r="3.5" fill="#fff" opacity=".9"/>
  <path d="M-52 -2 Q-44 -26 -22 -33 Q8 -40 32 -30 Q42 -24 46 -10 Q38 -26 10 -30 Q-24 -30 -44 -6 Z" fill="${line}"/>
  <path d="M-52 -2 L-58 4 L-46 -4 Z" fill="${line}"/>
  <path d="M42 -6 Q44 0 40 6" stroke="${line}" stroke-width="2" fill="none"/>
  <path d="M-34 20 Q0 30 30 20" stroke="${line}" stroke-width="2.2" fill="none" opacity=".55" stroke-linecap="round"/>
  <path d="M-40 -44 Q-6 -52 30 -42" stroke="${skD}" stroke-width="2" fill="none" opacity=".8" stroke-linecap="round"/>
</g>`;
    const eyeClip = `<clipPath id="aEyeC"><path d="M-44 -6 Q-26 -30 8 -30 Q34 -28 42 -6 Q34 22 2 26 Q-30 24 -44 -6 Z"/></clipPath>`;
    // Eyebrows: thin, tapered, slightly slanted (they sit under the bangs).
    const brow = (dir) => `<path transform="translate(512 0) scale(${dir} 1)" d="M-24 404 Q-62 386 -112 392 Q-116 397 -110 399 Q-64 396 -26 412 Z" fill="${shade(hr, -0.2)}" stroke="${line}" stroke-width="1.5"/>`;

    // 4. Neck and shoulders: a real neck (not a stick), trapezius slope, collarbone.
    const neck = `<path d="M456 590 C460 640 456 690 440 734 L584 734 C568 690 564 640 568 590 Z" fill="${sk}" stroke="${line}" stroke-width="3.5"/>
<path d="M456 600 C488 662 536 664 568 600 L568 684 C540 708 484 708 456 684 Z" fill="${skS}"/>
<path d="M474 690 Q480 716 468 740 M550 690 Q544 716 556 740" stroke="${skD}" stroke-width="2.5" fill="none" opacity=".7"/>`;
    const style = variant % 3;
    const torso = "M118 1024 C130 920 210 852 360 812 C410 798 446 780 456 752 L568 752 C578 780 614 798 664 812 C814 852 894 920 906 1024 Z";
    let outfit = `<path d="${torso}" fill="url(#aJk)" stroke="${line}" stroke-width="5" stroke-linejoin="round"/>
<path d="M664 812 C814 852 894 920 906 1024 L742 1024 C730 936 700 862 664 812 Z" fill="${jkD}" opacity=".55"/>
<path d="M360 812 C300 840 262 900 250 1024" stroke="${jkD}" stroke-width="3" fill="none" opacity=".7"/><path d="M664 812 C724 840 762 900 774 1024" stroke="${jkD}" stroke-width="3" fill="none" opacity=".7"/>`;
    if (style === 0) {
      // School uniform (gakuran): standing collar and gold buttons.
      outfit += `<path d="M448 740 L444 800 Q512 830 580 800 L576 740 Q512 770 448 740 Z" fill="${shade(jk, 0.05)}" stroke="${line}" stroke-width="4" stroke-linejoin="round"/>
<path d="M512 814 V1024" stroke="${line}" stroke-width="3"/>${[870, 940, 1010].map((y) => `<circle cx="528" cy="${y}" r="9" fill="#e8c25a" stroke="${line}" stroke-width="2.5"/><circle cx="525" cy="${y - 3}" r="3" fill="#fff6c8"/>`).join("")}`;
    } else if (style === 1) {
      // Hoodie: hood around the neck, drawstrings.
      outfit += `<path d="M352 818 C380 748 450 742 470 760 L512 840 L554 760 C574 742 644 748 672 818 C620 870 560 880 512 880 C464 880 404 870 352 818 Z" fill="${jkD}" stroke="${line}" stroke-width="4" stroke-linejoin="round"/>
<path d="M486 846 Q480 910 482 966 M538 846 Q544 910 542 966" stroke="#f4f4f4" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="482" cy="970" r="7" fill="#dadada" stroke="${line}" stroke-width="2"/><circle cx="542" cy="970" r="7" fill="#dadada" stroke="${line}" stroke-width="2"/>`;
    } else {
      // Blazer, white shirt and tie.
      outfit += `<path d="M452 752 L512 878 L572 752 L548 744 L512 800 L476 744 Z" fill="#fbfbfd" stroke="${line}" stroke-width="3.5" stroke-linejoin="round"/>
<path d="M498 806 L526 806 L536 950 L512 980 L488 950 Z" fill="#c8323c" stroke="${line}" stroke-width="3" stroke-linejoin="round"/><path d="M496 784 L528 784 L526 808 L498 808 Z" fill="#a82830" stroke="${line}" stroke-width="3"/>
<path d="M452 752 L408 820 L470 846 L440 870 L500 1024 L512 878 Z M572 752 L616 820 L554 846 L584 870 L524 1024 L512 878 Z" fill="${jkD}" stroke="${line}" stroke-width="4" stroke-linejoin="round"/>`;
    }

    // Ears between the eye line and the nose.
    const ear = (dir) => `<g transform="translate(512 0) scale(${dir} 1)"><path d="M-150 450 C-178 440 -184 484 -172 512 C-164 530 -150 534 -144 524 Z" fill="${sk}" stroke="${line}" stroke-width="3.5"/><path d="M-156 466 C-170 470 -170 496 -160 508" stroke="${skD}" stroke-width="3" fill="none"/></g>`;

    const body = `<rect width="1024" height="1024" fill="url(#aBg)"/>${deco}
${backHair}
<g transform="translate(0 -28)">${outfit}</g>
${neck}
${ear(-1)}${ear(1)}
<path d="${face}" fill="url(#aSkin)"/>
<g clip-path="url(#aFace)">
  <g fill="${skS}" transform="translate(${8 + sweep * 4} 22)">${bangs.map((b) => `<path d="${clump(...b)}"/>`).join("")}</g>
  <path d="M636 380 C664 450 660 540 612 610 L700 700 L700 360 Z" fill="${skS}" opacity=".85"/>
</g>
<path d="${face}" fill="none" stroke="${line}" stroke-width="4.5" stroke-linejoin="round"/>
${brow(-1)}${brow(1)}
${eye(444, 1)}${eye(580, -1)}
<path d="M518 520 Q522 538 512 552 L522 552" stroke="${skD}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M490 596 Q512 604 534 594" stroke="#7e4446" stroke-width="3.5" fill="none" stroke-linecap="round"/>
<path d="M502 610 Q512 614 522 610" stroke="${skD}" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/>
<ellipse cx="410" cy="532" rx="30" ry="11" fill="#ff8a9a" opacity=".22" filter="url(#aGlow)"/><ellipse cx="614" cy="532" rx="30" ry="11" fill="#ff8a9a" opacity=".22" filter="url(#aGlow)"/>
<g fill="${hr}" stroke="${line}" stroke-width="5" stroke-linejoin="round">${frontHair}</g>
<g fill="url(#aHair)">${frontHair}</g>
<path d="${crossing}" stroke="${hrD}" stroke-width="2.5" fill="none" opacity=".5" stroke-linecap="round"/>
<g fill="${hrD}" opacity=".45">${hairShade}</g>
<g fill="${hrL}" opacity=".9">${shine}</g>
` + FINISH;
    return { defs: defs + eyeClip + FINISH_DEFS, body, caption: "an anime boy" };
  }

  /* ---------- Anime scene ---------- */
  function animeScene({ variant, rand, time }) {
    const skies = {
      day: ["#1462d2", "#4c9eec", "#c4e8ff"],
      sunset: ["#30257a", "#f06a92", "#ffaf68", "#ffeaa8"],
      night: ["#070c2a", "#16286a", "#4a5cb0"],
    };
    const sky = skies[time];
    const cloudLit = time === "day" ? "#ffffff" : time === "sunset" ? "#ffe4cc" : "#a2acdc";
    const cloudShade = time === "day" ? "#a9c8ec" : time === "sunset" ? "#cf6e96" : "#465290";
    const grass = time === "day" ? ["#62cc52", "#2b8436", "#9ae070"] : time === "sunset" ? ["#a2ac4c", "#4a5626", "#d8c870"] : ["#22505a", "#0c2830", "#3a7078"];
    const sea = time === "day" ? ["#2b8ae2", "#1658ae"] : time === "sunset" ? ["#e08294", "#663876"] : ["#1c2c6c", "#0a1440"];
    const defs =
      `<linearGradient id="sSky" x1="0" y1="0" x2="0" y2="1">${sky.map((c, i) => `<stop offset="${P(i / (sky.length - 1))}" stop-color="${c}"/>`).join("")}</linearGradient>` +
      `<linearGradient id="sCloud" x1="0" y1="0" x2="0" y2="1"><stop offset=".3" stop-color="${cloudLit}"/><stop offset="1" stop-color="${cloudShade}"/></linearGradient>` +
      `<linearGradient id="sSea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sea[0]}"/><stop offset="1" stop-color="${sea[1]}"/></linearGradient>` +
      `<linearGradient id="sGrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${grass[0]}"/><stop offset="1" stop-color="${grass[1]}"/></linearGradient>` +
      `<radialGradient id="sSun"><stop offset="0" stop-color="#fffbe8"/><stop offset=".22" stop-color="#fff2b8" stop-opacity=".9"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>` +
      `<filter id="sBlur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>`;
    let body = `<rect width="1024" height="1024" fill="url(#sSky)"/>`;
    const sx = time === "sunset" ? 300 : 780, sy = time === "sunset" ? 560 : time === "night" ? 200 : 160;
    if (time === "night") {
      let s = "";
      for (let i = 0; i < 260; i++) s += `<circle cx="${P(rand() * 1024)}" cy="${P(rand() * 600)}" r="${P(0.5 + rand() * 2)}" opacity="${P(0.3 + rand() * 0.7)}"/>`;
      body += `<g fill="#fff">${s}</g><path d="M160 130 l240 96" stroke="#fff" stroke-width="3" opacity=".75" stroke-linecap="round"/>`;
      body += `<circle cx="${sx}" cy="${sy}" r="220" fill="url(#sSun)" opacity=".4"/><circle cx="${sx}" cy="${sy}" r="82" fill="#fdf8e4"/><circle cx="${sx - 22}" cy="${sy - 14}" r="14" fill="#ece4c4"/><circle cx="${sx + 24}" cy="${sy + 20}" r="10" fill="#ece4c4"/>`;
    } else {
      body += `<circle cx="${sx}" cy="${sy}" r="320" fill="url(#sSun)"/>`;
      body += `<g stroke="#fff" opacity=".16" stroke-width="24" stroke-linecap="round">${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const a = (k / 8) * Math.PI * 2 + 0.2; return `<path d="M${sx} ${sy} L${P(sx + Math.cos(a) * 560)} ${P(sy + Math.sin(a) * 560)}"/>`; }).join("")}</g>`;
    }
    // Cumulus clouds: many puffs, a lit rim on top, a flat shaded base.
    const cloud = (cx, cy, s) => {
      let puffs = "", rims = "";
      for (let i = 0; i < 14; i++) {
        const px = cx + (i - 6.5) * 30 * s + (rand() - 0.5) * 24, py = cy - Math.sin((i / 13) * Math.PI) * 90 * s - rand() * 26, r = (46 + rand() * 40) * s;
        puffs += `<circle cx="${P(px)}" cy="${P(py)}" r="${P(r)}"/>`;
        rims += `<circle cx="${P(px - r * 0.12)}" cy="${P(py - r * 0.16)}" r="${P(r * 0.82)}"/>`;
      }
      return `<g fill="url(#sCloud)">${puffs}<ellipse cx="${P(cx)}" cy="${P(cy + 22 * s)}" rx="${P(220 * s)}" ry="${P(42 * s)}"/></g><g fill="${cloudLit}" opacity=".55">${rims}</g>`;
    };
    body += cloud(230 + rand() * 120, 330 + rand() * 60, 1.1) + cloud(730 + rand() * 120, 410 + rand() * 40, 0.8) + cloud(500, 530, 0.45);
    if (time !== "night") {
      let birds = "";
      for (let i = 0; i < 5; i++) { const bx = 420 + rand() * 300, by = 180 + rand() * 120, s = 6 + rand() * 6; birds += `<path d="M${P(bx - s)} ${P(by)} q ${P(s / 2)} ${P(-s / 2)} ${P(s)} 0 q ${P(s / 2)} ${P(-s / 2)} ${P(s)} 0"/>`; }
      body += `<g stroke="#2a2a3a" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".7">${birds}</g>`;
    }
    body += `<rect y="600" width="1024" height="120" fill="url(#sSea)"/>`;
    let glints = "";
    for (let i = 0; i < 30; i++) glints += `<rect x="${P(rand() * 980)}" y="${P(606 + rand() * 94)}" width="${P(20 + rand() * 60)}" height="2.5" rx="1"/>`;
    body += `<g fill="#fff" opacity=".5">${glints}</g>`;
    body += `<path d="M0 700 Q 300 610 620 680 T 1024 712 L1024 1024 L0 1024 Z" fill="url(#sGrass)"/>`;
    body += `<path d="M560 1024 Q 520 860 600 760 Q 640 712 700 700" stroke="${time === "night" ? "#3a4a5a" : "#e8d8a8"}" stroke-width="40" fill="none" opacity=".8" stroke-linecap="round"/>`;
    // Lone tree: dark leaf clusters with lit clusters on the sun side.
    const tx = 220 + rand() * 120, ty = 650;
    const leaf = time === "night" ? ["#0e2826", "#1e4a44", "#2e6a60"] : time === "sunset" ? ["#2e3a18", "#5a6a28", "#a0a040"] : ["#17572a", "#2f8a40", "#6ac45a"];
    let crown = "", lit = "";
    for (let i = 0; i < 18; i++) {
      const cx = tx + (rand() - 0.5) * 240, cy = ty - 210 + (rand() - 0.5) * 160, r = 46 + rand() * 40;
      crown += `<circle cx="${P(cx)}" cy="${P(cy)}" r="${P(r)}" fill="${leaf[i % 2]}"/>`;
      if (rand() < 0.6) lit += `<circle cx="${P(cx + (sx > tx ? 1 : -1) * r * 0.25)}" cy="${P(cy - r * 0.3)}" r="${P(r * 0.55)}" fill="${leaf[2]}" opacity=".7"/>`;
    }
    body += `<path d="M${P(tx - 16)} ${ty} L${P(tx - 8)} ${ty - 190} L${P(tx + 8)} ${ty - 190} L${P(tx + 18)} ${ty} Z" fill="#3a2a1e"/><path d="M${P(tx)} ${ty - 150} L${P(tx - 50)} ${ty - 210} M${P(tx + 4)} ${ty - 130} L${P(tx + 60)} ${ty - 190}" stroke="#3a2a1e" stroke-width="8" stroke-linecap="round"/>${crown}${lit}`;
    body += `<g stroke="#2a2a32" stroke-width="7"><path d="M760 760 V420 M730 450 H790 M880 790 V470 M850 500 H910"/></g>`;
    body += `<g stroke="#2a2a32" stroke-width="2" fill="none"><path d="M730 450 Q 805 500 850 500 M790 450 Q 850 495 910 500 M0 400 Q 380 470 730 450"/></g>`;
    let blades = "";
    for (let i = 0; i < 220; i++) {
      const y = 760 + Math.pow(rand(), 0.6) * 270, k = (y - 760) / 270, x = rand() * 1024, h = 14 + k * 50 + rand() * 14;
      blades += `<path d="M${P(x)} ${P(y)} q ${P((rand() - 0.5) * 12)} ${P(-h / 2)} ${P((rand() - 0.5) * 20)} ${P(-h)}" stroke="${pick(grass, i)}" stroke-width="${P(2 + k * 3)}"/>`;
    }
    body += `<g stroke-linecap="round" fill="none" opacity=".8">${blades}</g>`;
    if (time === "night") {
      let flies = "";
      for (let i = 0; i < 34; i++) flies += `<circle cx="${P(rand() * 1024)}" cy="${P(700 + rand() * 300)}" r="${P(2 + rand() * 3)}"/>`;
      body += `<g fill="#fff6a0" filter="url(#sBlur)">${flies}</g><g fill="#fffbd0">${flies}</g>`;
    }
    return { defs: defs + FINISH_DEFS, body: body + FINISH, caption: "an anime scene" };
  }

  const api = { SKETCH_LIST, checkSketch, renderSketch, referenceLinks };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SketchList = api;
})(typeof window !== "undefined" ? window : null);
