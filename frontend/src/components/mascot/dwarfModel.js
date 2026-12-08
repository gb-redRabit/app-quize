/**
 * Krasnoludek-prawnik zbudowany z prymitywów Three.js.
 *
 * Model jest „riggowany” hierarchią grup (jointów). Każdy joint ma zapamiętaną
 * pozę spoczynkową (`userData.rest`), a animacje zapisują wyłącznie przesunięcia
 * względem niej. Rekwizyty (cylinder, monokl, teczka, zegarek, kodeks, młotek)
 * są pojedynczymi obiektami przepinanymi między socketami (głowa, dłonie,
 * kieszeń, plecy, podłoga) — nigdy nie są klonowane, więc nie ma „teleportów”.
 *
 * Konwencja stron: L/R = lewa/prawa strona POSTACI. Postać patrzy w +Z,
 * więc jej prawa ręka jest po stronie -X (lewa strona ekranu).
 */
export const DWARF_VARIANTS = {
  classic: {
    label: 'Grafitowy klasyk',
    jacket: 0x2f3542,
    jacketLight: 0x414958,
    trousers: 0x232733,
    vest: 0xe6ded0,
    shirt: 0xf8fafc,
    tie: 0x7f1d1d,
    hat: 0x1f2937,
    hatBand: 0x7f1d1d,
    skin: 0xf0c29a,
    skinDark: 0xd9a67e,
    beard: 0x7c4a2d,
    beardDark: 0x5b3520,
    hair: 0x6b4423,
    gold: 0xd4af37,
    shoe: 0x111827,
    leather: 0x5b3a29,
    glass: 0xbfdbfe,
    iris: 0x3b5b7a,
  },
  indigo: {
    label: 'Indygo i złoto',
    jacket: 0x312e81,
    jacketLight: 0x4338ca,
    trousers: 0x1e1b4b,
    vest: 0xd8c8a8,
    shirt: 0xf8fafc,
    tie: 0xb45309,
    hat: 0x111827,
    hatBand: 0xf59e0b,
    skin: 0xf0c29a,
    skinDark: 0xd9a67e,
    beard: 0x4b2e1b,
    beardDark: 0x382214,
    hair: 0x3f2a1d,
    gold: 0xf3c75b,
    shoe: 0x0f172a,
    leather: 0x3f2a1d,
    glass: 0xc7d2fe,
    iris: 0x4b3a2a,
  },
  cognac: {
    label: 'Koniak i szmaragd',
    jacket: 0x5b3a29,
    jacketLight: 0x75503b,
    trousers: 0x3f2a1d,
    vest: 0xd6c7a1,
    shirt: 0xf8fafc,
    tie: 0x14532d,
    hat: 0x2f2a25,
    hatBand: 0x14532d,
    skin: 0xf0c29a,
    skinDark: 0xd9a67e,
    beard: 0x9ca3af,
    beardDark: 0x6b7280,
    hair: 0x8b8f98,
    gold: 0xd4af37,
    shoe: 0x1f2937,
    leather: 0x6b4423,
    glass: 0xd1fae5,
    iris: 0x2f5d50,
  },
};

/** Wymiary szkieletu — używane też przez IK w animatorze. */
export const RIG_DIMENSIONS = {
  upperArm: 0.3,
  forearm: 0.29,
  handReach: 0.11,
  thigh: 0.26,
  shin: 0.24,
  hipHeight: 0.7,
  ankleHeight: 0.14,
};

export function createGradientMap(THREE) {
  const steps = new Uint8Array([70, 140, 210, 255]);
  const texture = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function mixColor(THREE, a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}

/** Profil tułowia (promień, wysokość) w układzie jointa `spine`. */
const TORSO_PROFILE = [
  [0.36, -0.05],
  [0.43, 0.05],
  [0.46, 0.17],
  [0.455, 0.29],
  [0.41, 0.41],
  [0.33, 0.51],
  [0.21, 0.59],
  [0.12, 0.63],
];

function torsoRadius(y) {
  if (y <= TORSO_PROFILE[0][1]) return TORSO_PROFILE[0][0];
  for (let i = 1; i < TORSO_PROFILE.length; i += 1) {
    const [r1, y1] = TORSO_PROFILE[i];
    const [r0, y0] = TORSO_PROFILE[i - 1];
    if (y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
  }
  return TORSO_PROFILE[TORSO_PROFILE.length - 1][0];
}

/** Z powierzchni tułowia dla danego x/y (przód postaci). */
function torsoFront(x, y, scale = 1) {
  const r = torsoRadius(y) * scale;
  return Math.sqrt(Math.max(0.0001, r * r - x * x));
}

export function buildDwarf(THREE, gradientMap, palette = DWARF_VARIANTS.classic) {
  const materialCache = new Map();
  const toon = (color, options = {}) => {
    const key = `${color}|${JSON.stringify(options)}`;
    if (!materialCache.has(key)) {
      materialCache.set(key, new THREE.MeshToonMaterial({ color, gradientMap, ...options }));
    }
    return materialCache.get(key);
  };
  const basic = (color, options = {}) => new THREE.MeshBasicMaterial({ color, ...options });

  const M = {
    skin: toon(palette.skin),
    skinDark: toon(palette.skinDark),
    nose: toon(mixColor(THREE, palette.skin, 0xd9665b, 0.32)),
    blush: basic(0xf08080, { transparent: true, opacity: 0.35, depthWrite: false }),
    jacket: toon(palette.jacket),
    jacketInner: toon(palette.jacket, { side: THREE.DoubleSide }),
    jacketLight: toon(palette.jacketLight),
    trousers: toon(palette.trousers),
    vest: toon(palette.vest),
    vestDark: toon(mixColor(THREE, palette.vest, 0x000000, 0.25)),
    shirt: toon(palette.shirt),
    tie: toon(palette.tie),
    hat: toon(palette.hat),
    hatTop: toon(mixColor(THREE, palette.hat, 0xffffff, 0.12)),
    hatBand: toon(palette.hatBand),
    beard: toon(palette.beard),
    beardDark: toon(palette.beardDark),
    hair: toon(palette.hair),
    gold: toon(palette.gold),
    shoe: toon(palette.shoe),
    sole: toon(0x0b0f17),
    leather: toon(palette.leather),
    leatherDark: toon(mixColor(THREE, palette.leather, 0x000000, 0.3)),
    eyeWhite: toon(0xffffff),
    iris: basic(palette.iris || 0x3b2a1a),
    black: basic(0x111827),
    white: basic(0xffffff),
    mouth: basic(0x4a1d1d),
    tongue: toon(0xe1777a),
    glass: basic(palette.glass, { transparent: true, opacity: 0.3, depthWrite: false }),
    paper: toon(0xfaf5e6),
    ink: basic(0x9ca3af),
    bookCover: toon(0x7f1d1d),
    wood: toon(0x7c4a2d),
    woodDark: toon(0x4a2c1a),
    shadow: basic(0x000000, { transparent: true, opacity: 0.2, depthWrite: false }),
  };

  const joints = {};
  const sockets = {};

  const mesh = (parent, geometry, material, pos = null, rot = null, scale = null) => {
    const m = new THREE.Mesh(geometry, material);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    parent.add(m);
    return m;
  };

  const joint = (name, parent, pos = [0, 0, 0], rot = [0, 0, 0]) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(g);
    joints[name] = g;
    return g;
  };

  const socket = (name, parent, pos = [0, 0, 0], rot = [0, 0, 0]) => {
    const g = new THREE.Group();
    g.name = `socket:${name}`;
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(g);
    sockets[name] = g;
    return g;
  };

  const capsule = (radius, length, cap = 4, radial = 8) =>
    new THREE.CapsuleGeometry(radius, length, cap, radial);

  // ---------------------------------------------------------------- root
  const root = new THREE.Group();
  root.name = 'dwarf';
  root.scale.setScalar(0.9);

  const shadow = mesh(root, new THREE.CircleGeometry(0.62, 32), M.shadow, [0, 0.005, 0.05], [
    -Math.PI / 2,
    0,
    0,
  ]);
  shadow.renderOrder = -1;

  socket('floor', root);
  socket('floorStand', root, [0.5, 0, 0.16]);
  const body = joint('body', root);
  const hips = joint('hips', body, [0, RIG_DIMENSIONS.hipHeight, 0]);

  // Miednica i pasek (schowane pod marynarką, widoczne przy pochyleniach).
  mesh(hips, new THREE.CylinderGeometry(0.34, 0.37, 0.24, 16), M.trousers, [0, -0.02, 0]);
  mesh(hips, new THREE.CylinderGeometry(0.372, 0.372, 0.05, 16), M.leather, [0, 0.07, 0]);

  // ---------------------------------------------------------------- nogi
  const SIDES = { L: 1, R: -1 };
  for (const [S, s] of Object.entries(SIDES)) {
    const leg = joint(`leg${S}`, hips, [s * 0.17, -0.06, 0]);
    mesh(leg, new THREE.CylinderGeometry(0.128, 0.116, 0.28, 12), M.trousers, [0, -0.13, 0]);

    const shin = joint(`shin${S}`, leg, [0, -RIG_DIMENSIONS.thigh, 0]);
    mesh(shin, new THREE.SphereGeometry(0.114, 12, 8), M.trousers);
    mesh(shin, new THREE.CylinderGeometry(0.11, 0.1, 0.24, 12), M.trousers, [0, -0.12, 0]);
    // Getry — elegancki dodatek prawnika.
    mesh(shin, new THREE.CylinderGeometry(0.104, 0.118, 0.085, 12), M.vest, [0, -0.205, 0]);
    mesh(shin, new THREE.SphereGeometry(0.012, 6, 4), M.gold, [s * 0.1, -0.2, 0.04]);

    const foot = joint(`foot${S}`, shin, [0, -RIG_DIMENSIONS.shin, 0]);
    mesh(foot, new THREE.BoxGeometry(0.22, 0.1, 0.3), M.shoe, [0, -0.07, 0.05]);
    mesh(foot, new THREE.SphereGeometry(0.12, 14, 8), M.shoe, [0, -0.08, 0.2], null, [
      0.92, 0.55, 1.05,
    ]);
    mesh(foot, new THREE.BoxGeometry(0.24, 0.03, 0.44), M.sole, [0, -0.125, 0.09]);
    mesh(foot, new THREE.BoxGeometry(0.08, 0.045, 0.02), M.gold, [0, -0.035, 0.205], [-0.55, 0, 0]);
    sockets[`toe${S}`] = socket(`toe${S}`, foot, [0, -0.14, 0.3]);
  }

  // ---------------------------------------------------------------- tułów
  const spine = joint('spine', hips, [0, 0.08, 0]);
  const torsoPoints = TORSO_PROFILE.map(([r, y]) => new THREE.Vector2(r, y));
  const gap = 0.44;
  mesh(spine, new THREE.LatheGeometry(torsoPoints, 28, gap, Math.PI * 2 - gap * 2), M.jacketInner);
  const vestPoints = TORSO_PROFILE.filter(([, y]) => y <= 0.42).map(
    ([r, y]) => new THREE.Vector2(r * 0.965, y)
  );
  vestPoints.push(new THREE.Vector2(torsoRadius(0.46) * 0.96, 0.46));
  mesh(spine, new THREE.LatheGeometry(vestPoints, 24), M.vest);
  const shirtPoints = [0.4, 0.46, 0.52, 0.58, 0.62].map(
    (y) => new THREE.Vector2(torsoRadius(y) * 0.975, y)
  );
  mesh(spine, new THREE.LatheGeometry(shirtPoints, 8, Math.PI * 2 - 0.42, 0.84), M.shirt);

  // Szpice kamizelki na dole.
  for (const s of [1, -1]) {
    mesh(spine, new THREE.ConeGeometry(0.06, 0.1, 4), M.vest, [
      s * 0.07,
      -0.07,
      torsoFront(s * 0.07, -0.04, 0.96),
    ], [Math.PI, 0, 0]);
  }

  // Guziki kamizelki.
  for (const y of [0.05, 0.16, 0.27, 0.37]) {
    mesh(spine, new THREE.SphereGeometry(0.022, 8, 6), M.gold, [0, y, torsoFront(0, y, 0.965) + 0.008]);
  }

  // Kieszonka na zegarek i znacznik kieszeni.
  mesh(spine, new THREE.BoxGeometry(0.11, 0.012, 0.02), M.vestDark, [
    -0.19,
    0.215,
    torsoFront(-0.19, 0.215, 0.965) + 0.003,
  ], [0, -0.45, 0]);
  socket('watchHome', spine, [-0.19, 0.17, torsoFront(-0.19, 0.17, 0.965) - 0.045], [
    -0.1,
    -0.45,
    0,
  ]);
  sockets.watchChainAnchor = socket('watchChainAnchor', spine, [
    0,
    0.16,
    torsoFront(0, 0.16, 0.965) + 0.02,
  ]);
  sockets.watchPocketLip = socket('watchPocketLip', spine, [
    -0.19,
    0.215,
    torsoFront(-0.19, 0.215, 0.965) + 0.01,
  ]);

  // Krawat — osobny joint z wtórnym bujaniem.
  const tie = joint('tie', spine, [0, 0.575, torsoFront(0, 0.575, 0.98) + 0.012], [-0.62, 0, 0]);
  mesh(tie, new THREE.BoxGeometry(0.075, 0.06, 0.04), M.tie);
  mesh(tie, new THREE.BoxGeometry(0.07, 0.24, 0.016), M.tie, [0, -0.15, 0]);
  mesh(tie, new THREE.BoxGeometry(0.05, 0.05, 0.016), M.tie, [0, -0.27, 0], [0, 0, Math.PI / 4]);
  mesh(tie, new THREE.BoxGeometry(0.09, 0.012, 0.02), M.gold, [0, -0.13, 0.012]);

  // Kołnierzyk koszuli.
  for (const s of [1, -1]) {
    mesh(spine, new THREE.BoxGeometry(0.1, 0.07, 0.02), M.shirt, [s * 0.06, 0.6, 0.13], [
      -0.4,
      s * 0.5,
      s * 0.5,
    ]);
  }

  // Klapy marynarki.
  for (const s of [1, -1]) {
    const lapel = mesh(spine, new THREE.BoxGeometry(0.09, 0.34, 0.025), M.jacketLight, [
      s * 0.17,
      0.42,
      torsoFront(s * 0.17, 0.42) + 0.005,
    ]);
    lapel.rotation.set(-0.62, s * 0.38, s * 0.3);
  }
  // Guziki marynarki na brzegu.
  for (const s of [1, -1]) {
    mesh(spine, new THREE.SphereGeometry(0.02, 8, 6), M.gold, [
      s * 0.2,
      0.14,
      torsoFront(s * 0.2, 0.14) + 0.005,
    ]);
  }

  // Poszetka (lewa pierś postaci = +X).
  const pocket = new THREE.Group();
  pocket.position.set(0.26, 0.38, torsoFront(0.26, 0.38) + 0.004);
  pocket.rotation.set(-0.5, 0.55, 0);
  spine.add(pocket);
  mesh(pocket, new THREE.BoxGeometry(0.12, 0.014, 0.02), M.jacketLight);
  for (const [x, h] of [
    [-0.035, 0.07],
    [0, 0.085],
    [0.035, 0.065],
  ]) {
    mesh(pocket, new THREE.ConeGeometry(0.022, h, 4), M.shirt, [x, h / 2, -0.004]);
  }

  // Poły fraka z tyłu.
  for (const [S, s] of Object.entries(SIDES)) {
    const tail = joint(`tail${S}`, spine, [s * 0.15, 0.02, -0.33], [0.14, 0, s * 0.05]);
    mesh(tail, new THREE.BoxGeometry(0.23, 0.42, 0.05), M.jacket, [0, -0.2, -0.015]);
    mesh(tail, new THREE.SphereGeometry(0.022, 8, 6), M.gold, [s * -0.06, -0.02, -0.04]);
  }

  // Kołnierz i poduszki ramion.
  mesh(spine, new THREE.TorusGeometry(0.16, 0.045, 6, 18), M.jacketLight, [0, 0.585, -0.02], [
    Math.PI / 2 + 0.25,
    0,
    0,
  ]);
  for (const s of [1, -1]) {
    mesh(spine, new THREE.SphereGeometry(0.15, 12, 10), M.jacket, [s * 0.33, 0.47, 0], null, [
      1.08, 0.82, 1.05,
    ]);
  }

  // Plecy — schowek na kodeks i młotek (zasłonięty tułowiem przed kamerą).
  socket('back', spine, [-0.2, 0.24, -0.5]);
  // Miejsce na książkę podczas czytania (przed piersią, strony do postaci).
  socket('reading', spine, [0, 0.36, 0.72], [-0.35, Math.PI, 0]);
  // Monokl zwisający na łańcuszku.
  socket('monocleDangle', spine, [-0.2, 0.3, torsoFront(-0.2, 0.3) + 0.04], [0.15, 0, 0]);

  // ---------------------------------------------------------------- ręce
  for (const [S, s] of Object.entries(SIDES)) {
    const arm = joint(`arm${S}`, spine, [s * 0.38, 0.47, 0], [0, 0, s * 0.45]);
    mesh(arm, new THREE.CylinderGeometry(0.106, 0.095, 0.32, 12), M.jacket, [0, -0.15, 0]);

    const fore = joint(`fore${S}`, arm, [0, -RIG_DIMENSIONS.upperArm, 0]);
    mesh(fore, new THREE.SphereGeometry(0.097, 12, 8), M.jacket);
    mesh(fore, new THREE.CylinderGeometry(0.095, 0.086, 0.26, 12), M.jacket, [0, -0.13, 0]);
    mesh(fore, new THREE.CylinderGeometry(0.099, 0.099, 0.04, 12), M.jacketLight, [0, -0.245, 0]);
    mesh(fore, new THREE.CylinderGeometry(0.078, 0.078, 0.05, 12), M.shirt, [0, -0.275, 0]);
    mesh(fore, new THREE.SphereGeometry(0.014, 6, 4), M.gold, [0, -0.275, 0.078]);

    // Dłoń: wnętrze dłoni = lokalne +Z, kciuk po stronie s*X (w spoczynku do przodu).
    const hand = joint(`hand${S}`, fore, [0, -RIG_DIMENSIONS.forearm, 0], [0, -s * (Math.PI / 2), 0]);
    mesh(hand, new THREE.SphereGeometry(0.084, 12, 10), M.skin, [0, -0.055, 0], null, [
      1.0, 1.05, 0.64,
    ]);

    const thumb = joint(`thumb${S}`, hand, [s * 0.058, -0.03, 0.03], [0, 0, s * 0.55]);
    mesh(thumb, capsule(0.026, 0.05), M.skin, [0, -0.04, 0]);

    const buildFinger = (name, x, radius, lenA, lenB) => {
      const prox = joint(name, hand, [x, -0.105, 0]);
      mesh(prox, capsule(radius, lenA), M.skin, [0, -lenA / 2, 0]);
      const dist = joint(`${name}Tip`, prox, [0, -lenA - radius * 0.6, 0]);
      mesh(dist, capsule(radius * 0.92, lenB), M.skin, [0, -lenB / 2, 0]);
      return prox;
    };
    buildFinger(`index${S}`, s * 0.04, 0.025, 0.035, 0.03);
    buildFinger(`fingers${S}`, -s * 0.005, 0.026, 0.035, 0.03);
    buildFinger(`ring${S}`, -s * 0.045, 0.024, 0.032, 0.026);

    // Punkt chwytu — wewnątrz zaciśniętej pięści.
    socket(`grip${S}`, hand, [0, -0.115, 0.045]);
    // Szczypta kciuk + palec wskazujący (monokl, strona kodeksu).
    socket(`pinch${S}`, hand, [s * 0.045, -0.15, 0.04]);
    // Czubek palca wskazującego (do wskazywania/dotyku).
    socket(`fingertip${S}`, joints[`index${S}Tip`], [0, -0.05, 0]);
  }

  // ---------------------------------------------------------------- głowa
  const neck = joint('neck', spine, [0, 0.58, 0.02]);
  mesh(neck, new THREE.CylinderGeometry(0.14, 0.16, 0.2, 12), M.skin, [0, 0.06, 0]);
  const head = joint('head', neck, [0, 0.26, 0.02]);

  mesh(head, new THREE.SphereGeometry(0.42, 28, 20), M.skin, null, null, [1, 0.96, 0.97]);
  for (const s of [1, -1]) {
    mesh(head, new THREE.SphereGeometry(0.1, 10, 8), M.skin, [s * 0.405, 0, -0.02], null, [
      0.42, 0.9, 0.62,
    ]);
    mesh(head, new THREE.SphereGeometry(0.06, 8, 6), M.skinDark, [s * 0.43, 0, 0], null, [
      0.3, 0.7, 0.42,
    ]);
    mesh(head, new THREE.SphereGeometry(0.07, 10, 8), M.blush, [s * 0.25, -0.05, 0.32], null, [
      1, 0.7, 0.35,
    ]);
  }
  mesh(head, new THREE.SphereGeometry(0.115, 16, 12), M.nose, [0, -0.03, 0.42], null, [
    1, 0.88, 0.95,
  ]);

  // Włosy i bokobrody.
  mesh(
    head,
    new THREE.SphereGeometry(0.435, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    M.hair,
    [0, 0.02, -0.04],
    [-0.42, 0, 0]
  );
  for (const s of [1, -1]) {
    mesh(head, new THREE.BoxGeometry(0.09, 0.28, 0.13), M.hair, [s * 0.385, -0.06, 0.1], [
      0,
      0,
      s * 0.1,
    ]);
    mesh(head, new THREE.SphereGeometry(0.14, 10, 8), M.hair, [s * 0.28, -0.06, -0.24]);
  }

  // Oczy: białko, tęczówka (obracana), powieka (obracana).
  for (const [S, s] of Object.entries(SIDES)) {
    const eye = joint(`eye${S}`, head, [s * 0.16, 0.1, 0.355]);
    mesh(eye, new THREE.SphereGeometry(0.072, 16, 12), M.eyeWhite);
    const look = joint(`look${S}`, eye);
    mesh(look, new THREE.SphereGeometry(0.04, 12, 8), M.iris, [0, 0, 0.05], null, [1, 1, 0.45]);
    mesh(look, new THREE.SphereGeometry(0.022, 10, 8), M.black, [0, 0, 0.066], null, [1, 1, 0.4]);
    mesh(look, new THREE.SphereGeometry(0.009, 6, 4), M.white, [0.014, 0.016, 0.073]);
    const lid = joint(`lid${S}`, eye);
    mesh(
      lid,
      new THREE.SphereGeometry(0.08, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      M.skin
    );
    mesh(lid, new THREE.TorusGeometry(0.08, 0.009, 4, 18, Math.PI), M.beardDark, null, [
      Math.PI / 2,
      0,
      0,
    ]);

    const brow = joint(`brow${S}`, head, [s * 0.17, 0.25, 0.37], [0, 0, -s * 0.08]);
    mesh(brow, new THREE.BoxGeometry(0.17, 0.045, 0.06), M.beard);
    mesh(brow, new THREE.SphereGeometry(0.03, 8, 6), M.beard, [s * 0.08, -0.01, 0]);
  }

  // Wąsy z podkręconymi końcami.
  for (const [S, s] of Object.entries(SIDES)) {
    const must = joint(`must${S}`, head, [s * 0.025, -0.13, 0.47]);
    mesh(must, new THREE.SphereGeometry(0.09, 12, 8), M.beardDark, [s * 0.075, 0, 0], [
      0,
      0,
      s * 0.18,
    ], [1.3, 0.5, 0.6]);
    mesh(must, new THREE.TorusGeometry(0.042, 0.02, 6, 14, Math.PI * 1.25), M.beardDark, [
      s * 0.18,
      0.035,
      -0.01,
    ], [0, s > 0 ? 0 : Math.PI, -Math.PI * 0.55]);
  }

  // Usta (otwierane przez skalę).
  const mouth = joint('mouth', head, [0, -0.215, 0.455]);
  mesh(mouth, new THREE.SphereGeometry(0.06, 12, 8), M.mouth, null, null, [1.15, 1, 0.35]);
  mesh(mouth, new THREE.SphereGeometry(0.035, 10, 6), M.tongue, [0, -0.02, 0.012], null, [
    1.1, 0.7, 0.4,
  ]);

  // Broda: masa + zapleciony koniec ze złotym koralikiem.
  const beard = joint('beard', head, [0, -0.16, 0.14]);
  mesh(beard, new THREE.SphereGeometry(0.36, 20, 14), M.beard, [0, -0.13, 0.04], null, [
    1.08, 1, 0.78,
  ]);
  for (const s of [1, -1]) {
    mesh(beard, new THREE.SphereGeometry(0.16, 12, 10), M.beard, [s * 0.27, -0.01, -0.03]);
    mesh(beard, capsule(0.022, 0.2), M.beardDark, [s * 0.13, -0.2, 0.3], [0.3, 0, s * 0.18]);
  }
  mesh(beard, capsule(0.02, 0.18), M.beardDark, [0, -0.25, 0.31], [0.25, 0, 0]);
  const beardTip = joint('beardTip', beard, [0, -0.38, 0.08]);
  mesh(beardTip, new THREE.ConeGeometry(0.24, 0.34, 16), M.beard, [0, -0.13, 0], [Math.PI, 0, 0]);
  mesh(beardTip, new THREE.TorusGeometry(0.088, 0.03, 8, 16), M.gold, [0, -0.17, 0], [
    Math.PI / 2,
    0,
    0,
  ]);
  mesh(beardTip, new THREE.ConeGeometry(0.075, 0.13, 10), M.beard, [0, -0.255, 0], [Math.PI, 0, 0]);

  // Sockety głowy.
  socket('hatHome', head, [0, 0.335, -0.02], [-0.05, 0, -0.07]);
  socket('monocleHome', head, [-0.16, 0.1, 0.432]);
  sockets.monocleChainAnchor = socket('monocleChainAnchor', spine, [
    -0.3,
    0.46,
    torsoFront(-0.3, 0.46) + 0.01,
  ]);

  // ---------------------------------------------------------------- rekwizyty
  const props = {};
  const propParts = {};

  // Cylinder.
  const hat = new THREE.Group();
  hat.name = 'prop:hat';
  mesh(hat, new THREE.CylinderGeometry(0.46, 0.46, 0.035, 32), M.hat);
  mesh(hat, new THREE.TorusGeometry(0.455, 0.022, 6, 36), M.hat, null, [Math.PI / 2, 0, 0]);
  mesh(hat, new THREE.CylinderGeometry(0.305, 0.29, 0.5, 28), M.hat, [0, 0.27, 0]);
  mesh(hat, new THREE.CylinderGeometry(0.307, 0.307, 0.02, 28), M.hatTop, [0, 0.525, 0]);
  mesh(hat, new THREE.CylinderGeometry(0.297, 0.297, 0.09, 28), M.hatBand, [0, 0.065, 0]);
  mesh(hat, new THREE.BoxGeometry(0.1, 0.07, 0.02), M.gold, [0, 0.065, 0.298]);
  mesh(hat, new THREE.BoxGeometry(0.06, 0.035, 0.024), M.hatBand, [0, 0.065, 0.3]);
  mesh(hat, new THREE.CircleGeometry(0.288, 28), M.hatBand, [0, -0.019, 0], [Math.PI / 2, 0, 0]);
  props.hat = hat;
  // Punkt chwytu: przednia krawędź ronda od strony prawej ręki.
  propParts.hatGrip = socket('hatGrip', hat, [-0.2, 0.0, 0.4]);

  // Monokl.
  const monocle = new THREE.Group();
  monocle.name = 'prop:monocle';
  mesh(monocle, new THREE.TorusGeometry(0.095, 0.015, 8, 28), M.gold);
  mesh(monocle, new THREE.CircleGeometry(0.088, 24), M.glass, [0, 0, -0.002]);
  mesh(monocle, new THREE.SphereGeometry(0.018, 8, 6), M.gold, [-0.105, 0, 0]);
  props.monocle = monocle;
  propParts.monocleKnob = socket('monocleKnob', monocle, [-0.11, 0, 0]);

  // Teczka (origin = uchwyt).
  const briefcase = new THREE.Group();
  briefcase.name = 'prop:briefcase';
  mesh(briefcase, new THREE.TorusGeometry(0.068, 0.016, 6, 14, Math.PI), M.leatherDark, [0, -0.075, 0]);
  for (const x of [-0.068, 0.068]) {
    mesh(briefcase, new THREE.BoxGeometry(0.03, 0.025, 0.04), M.gold, [x, -0.085, 0]);
  }
  mesh(briefcase, new THREE.BoxGeometry(0.42, 0.3, 0.13), M.leather, [0, -0.25, 0]);
  mesh(briefcase, new THREE.BoxGeometry(0.43, 0.075, 0.142), M.leatherDark, [0, -0.13, 0]);
  mesh(briefcase, new THREE.BoxGeometry(0.07, 0.05, 0.02), M.gold, [0, -0.165, 0.073]);
  for (const x of [-0.195, 0.195]) {
    for (const z of [-0.055, 0.055]) {
      mesh(briefcase, new THREE.BoxGeometry(0.04, 0.04, 0.03), M.gold, [x, -0.39, z]);
    }
  }
  props.briefcase = briefcase;

  // Zegarek kieszonkowy (origin = środek koperty, tarcza w +Z).
  const watch = new THREE.Group();
  watch.name = 'prop:watch';
  mesh(watch, new THREE.CylinderGeometry(0.065, 0.065, 0.026, 24), M.gold, null, [Math.PI / 2, 0, 0]);
  mesh(watch, new THREE.CircleGeometry(0.055, 24), M.paper, [0, 0, 0.0135]);
  mesh(watch, new THREE.BoxGeometry(0.006, 0.042, 0.003), M.black, [0, 0.016, 0.016]);
  mesh(watch, new THREE.BoxGeometry(0.03, 0.006, 0.003), M.black, [0.012, 0, 0.016]);
  mesh(watch, new THREE.CylinderGeometry(0.012, 0.012, 0.025, 10), M.gold, [0, 0.075, 0]);
  mesh(watch, new THREE.TorusGeometry(0.014, 0.004, 6, 10), M.gold, [0, 0.096, 0]);
  const watchLid = new THREE.Group();
  watchLid.position.set(0, -0.065, 0.014);
  watch.add(watchLid);
  mesh(watchLid, new THREE.CylinderGeometry(0.066, 0.066, 0.008, 24), M.gold, [0, 0.065, 0.004], [
    Math.PI / 2,
    0,
    0,
  ]);
  props.watch = watch;
  propParts.watchLid = watchLid;
  propParts.watchChainPoint = socket('watchChainPoint', watch, [0, 0.1, 0]);

  // Kodeks (origin = grzbiet; połowa L leży w -X, R otwiera się na +X, strony w +Z).
  const book = new THREE.Group();
  book.name = 'prop:book';
  const bookL = new THREE.Group();
  bookL.position.set(0, 0, 0.025);
  book.add(bookL);
  mesh(bookL, new THREE.BoxGeometry(0.25, 0.34, 0.02), M.bookCover, [-0.125, 0, -0.035]);
  mesh(bookL, new THREE.BoxGeometry(0.23, 0.32, 0.025), M.paper, [-0.12, 0, -0.0125]);
  for (let i = 0; i < 5; i += 1) {
    mesh(bookL, new THREE.BoxGeometry(0.17, 0.008, 0.002), M.ink, [-0.12, 0.1 - i * 0.045, 0.001]);
  }
  const bookR = new THREE.Group();
  bookR.position.set(0, 0, 0.025);
  book.add(bookR);
  mesh(bookR, new THREE.BoxGeometry(0.25, 0.34, 0.02), M.bookCover, [0.125, 0, -0.035]);
  mesh(bookR, new THREE.BoxGeometry(0.23, 0.32, 0.025), M.paper, [0.12, 0, -0.0125]);
  for (let i = 0; i < 5; i += 1) {
    mesh(bookR, new THREE.BoxGeometry(0.17, 0.008, 0.002), M.ink, [0.12, 0.1 - i * 0.045, 0.001]);
  }
  // Złoty paragraf na okładce (widoczny, gdy książka jest zamknięta).
  mesh(bookR, new THREE.TorusGeometry(0.035, 0.01, 6, 14), M.gold, [0.125, 0.03, -0.047]);
  mesh(bookR, new THREE.TorusGeometry(0.035, 0.01, 6, 14), M.gold, [0.125, -0.03, -0.047]);
  const bookPage = new THREE.Group();
  bookR.add(bookPage);
  mesh(bookPage, new THREE.BoxGeometry(0.225, 0.31, 0.004), M.paper, [0.115, 0, 0.003]);
  props.book = book;
  propParts.bookR = bookR;
  propParts.bookPage = bookPage;
  propParts.bookGripL = socket('bookGripL', bookL, [-0.2, -0.13, -0.04]);
  propParts.bookCornerR = socket('bookCornerR', bookR, [0.22, -0.12, -0.02]);
  propParts.bookPageCorner = socket('bookPageCorner', bookPage, [0.2, -0.12, 0.01]);

  // Młotek sędziowski (origin = chwyt, trzonek w +Y).
  const gavel = new THREE.Group();
  gavel.name = 'prop:gavel';
  mesh(gavel, new THREE.CylinderGeometry(0.018, 0.022, 0.34, 10), M.wood, [0, 0.1, 0]);
  mesh(gavel, new THREE.SphereGeometry(0.026, 8, 6), M.woodDark, [0, -0.07, 0]);
  mesh(gavel, new THREE.CylinderGeometry(0.055, 0.055, 0.18, 16), M.woodDark, [0, 0.28, 0], [
    0,
    0,
    Math.PI / 2,
  ]);
  for (const x of [-0.06, 0.06]) {
    mesh(gavel, new THREE.CylinderGeometry(0.058, 0.058, 0.02, 16), M.gold, [x, 0.28, 0], [
      0,
      0,
      Math.PI / 2,
    ]);
  }
  props.gavel = gavel;
  propParts.gavelHead = socket('gavelHead', gavel, [0, 0.28, 0]);

  // Miejsca domowe rekwizytów.
  const homes = {
    hat: 'hatHome',
    monocle: 'monocleHome',
    briefcase: 'gripL',
    watch: 'watchHome',
    book: 'back',
    gavel: 'back',
  };
  // Kanoniczne przesunięcia rekwizytów względem socketów.
  const offsets = {
    briefcase: {
      gripL: { pos: [0, 0.01, 0.0], rot: [0, Math.PI / 2, 0] },
      gripR: { pos: [0, 0.01, 0.0], rot: [0, -Math.PI / 2, 0] },
      floor: { pos: [0.56, 0.068, 0.02], rot: [-Math.PI / 2, 0, 0] },
      floorStand: { pos: [0, 0.405, 0], rot: [0, 0, 0] },
    },
    gavel: {
      gripR: { pos: [0, 0, 0], rot: [0, 0, Math.PI / 2] },
      back: { pos: [0, 0, 0], rot: [0, 0, 0] },
    },
    book: {
      gripR: { pos: [0.02, -0.02, 0.08], rot: [-1.961, -0.748, -2.818] },
      back: { pos: [0, 0, 0], rot: [0, 0, 0] },
    },
    watch: {
      gripR: { pos: [0, -0.02, 0.05], rot: [2.39, -0.183, 1.963] },
      watchHome: { pos: [0, 0, 0], rot: [0, 0, 0] },
    },
  };

  for (const [name, socketName] of Object.entries(homes)) {
    const prop = props[name];
    sockets[socketName].add(prop);
    const offset = offsets[name]?.[socketName];
    if (offset) {
      prop.position.set(...offset.pos);
      prop.rotation.set(...offset.rot);
    }
  }
  props.book.visible = false;
  props.gavel.visible = false;

  // ---------------------------------------------------------------- łańcuszki
  const beadGeometry = new THREE.SphereGeometry(0.009, 5, 4);
  const makeChain = (count) => {
    const beads = [];
    for (let i = 0; i < count; i += 1) {
      const bead = new THREE.Mesh(beadGeometry, M.gold);
      root.add(bead);
      beads.push(bead);
    }
    return beads;
  };
  const chains = {
    monocle: {
      beads: makeChain(22),
      from: propParts.monocleKnob,
      to: sockets.monocleChainAnchor,
      length: 0.62,
      bulge: [-0.08, 0, 0.08],
    },
    watch: {
      beads: makeChain(16),
      from: propParts.watchChainPoint,
      to: sockets.watchChainAnchor,
      length: 0.46,
      bulge: [0, 0, 0.05],
    },
  };

  // ---------------------------------------------------------------- efekty
  const fx = new THREE.Group();
  fx.name = 'fx';
  root.add(fx);

  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? 0.09 : 0.036;
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const starGeometry = new THREE.ShapeGeometry(starShape);
  const fxMaterial = (color, opacity = 0) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

  const pools = { star: [], dust: [], note: [], ring: [], puff: [] };
  const sparkleColors = [0xfacc15, 0xfef3c7, 0x818cf8, 0xf59e0b];
  for (let i = 0; i < 28; i += 1) {
    const star = new THREE.Mesh(starGeometry, fxMaterial(sparkleColors[i % sparkleColors.length]));
    star.visible = false;
    fx.add(star);
    pools.star.push(star);
  }
  const dustGeometry = new THREE.SphereGeometry(0.06, 8, 6);
  for (let i = 0; i < 12; i += 1) {
    const puff = new THREE.Mesh(dustGeometry, fxMaterial(0xd6d3d1));
    puff.visible = false;
    fx.add(puff);
    pools.dust.push(puff);
  }
  for (let i = 0; i < 3; i += 1) {
    const puff = new THREE.Mesh(dustGeometry, fxMaterial(0xe0f2fe));
    puff.visible = false;
    fx.add(puff);
    pools.puff.push(puff);
  }
  const ringGeometry = new THREE.TorusGeometry(0.12, 0.012, 6, 28);
  for (let i = 0; i < 3; i += 1) {
    const ring = new THREE.Mesh(ringGeometry, fxMaterial(0xfacc15));
    ring.visible = false;
    fx.add(ring);
    pools.ring.push(ring);
  }
  const noteHead = new THREE.SphereGeometry(0.035, 8, 6);
  const noteStem = new THREE.BoxGeometry(0.012, 0.12, 0.012);
  const noteFlag = new THREE.BoxGeometry(0.05, 0.014, 0.012);
  for (let i = 0; i < 8; i += 1) {
    const note = new THREE.Group();
    const material = fxMaterial(i % 2 ? 0x6366f1 : 0xf59e0b);
    mesh(note, noteHead, material, [0, 0, 0], null, [1.2, 0.9, 0.6]);
    mesh(note, noteStem, material, [0.034, 0.06, 0]);
    mesh(note, noteFlag, material, [0.054, 0.115, 0], [0, 0, -0.5]);
    note.userData.material = material;
    note.visible = false;
    fx.add(note);
    pools.note.push(note);
  }

  // Żarówka „mam pomysł”.
  const bulb = new THREE.Group();
  bulb.visible = false;
  const bulbGlass = fxMaterial(0xfde047, 1);
  mesh(bulb, new THREE.SphereGeometry(0.1, 14, 10), bulbGlass);
  mesh(bulb, new THREE.CylinderGeometry(0.045, 0.05, 0.07, 10), fxMaterial(0x9ca3af, 1), [0, -0.11, 0]);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    mesh(bulb, new THREE.BoxGeometry(0.012, 0.06, 0.012), bulbGlass, [
      Math.cos(angle) * 0.17,
      Math.sin(angle) * 0.17,
      0,
    ], [0, 0, angle - Math.PI / 2]);
  }
  fx.add(bulb);

  // Kropla potu.
  const sweat = new THREE.Group();
  sweat.visible = false;
  const sweatMaterial = fxMaterial(0x7dd3fc, 1);
  mesh(sweat, new THREE.SphereGeometry(0.04, 10, 8), sweatMaterial);
  mesh(sweat, new THREE.ConeGeometry(0.04, 0.07, 10), sweatMaterial, [0, 0.05, 0]);
  fx.add(sweat);

  // Zapisz pozy spoczynkowe wszystkich jointów.
  for (const node of Object.values(joints)) {
    node.userData.rest = {
      position: node.position.clone(),
      rotation: node.rotation.clone(),
      scale: node.scale.clone(),
    };
  }

  return {
    group: root,
    root,
    joints,
    sockets,
    props,
    propParts,
    homes,
    offsets,
    chains,
    shadow,
    fx: { group: fx, pools, bulb, sweat },
  };
}
