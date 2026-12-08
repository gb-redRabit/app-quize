/**
 * Low-poly krasnoludek-prawnik zbudowany z prymitywów Three.js.
 * `palette` pozwala przygotować warianty kolorystyczne bez duplikowania geometrii.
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
  },
};

function createMaterialFactory(THREE, gradientMap) {
  return (color, options = {}) =>
    new THREE.MeshToonMaterial({
      color,
      gradientMap,
      ...options,
    });
}

function addMesh(THREE, parent, geometry, material, position = {}, scale = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position.x || 0, position.y || 0, position.z || 0);
  if (scale.x || scale.y || scale.z) {
    mesh.scale.set(scale.x || 1, scale.y || 1, scale.z || 1);
  }
  parent.add(mesh);
  return mesh;
}

export function createGradientMap(THREE) {
  const steps = new Uint8Array([70, 140, 210, 255]);
  const texture = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

export function buildDwarf(THREE, gradientMap, palette = DWARF_VARIANTS.classic) {
  const toon = createMaterialFactory(THREE, gradientMap);
  const skin = toon(palette.skin);
  const skinDark = toon(palette.skinDark);
  const jacket = toon(palette.jacket);
  const jacketLight = toon(palette.jacketLight);
  const trousers = toon(palette.trousers);
  const vest = toon(palette.vest);
  const shirt = toon(palette.shirt);
  const tie = toon(palette.tie);
  const beard = toon(palette.beard);
  const beardDark = toon(palette.beardDark);
  const hair = toon(palette.hair);
  const gold = toon(palette.gold);
  const shoe = toon(palette.shoe);
  const leather = toon(palette.leather);
  const black = new THREE.MeshBasicMaterial({ color: 0x1f2937 });
  const glass = new THREE.MeshBasicMaterial({
    color: palette.glass,
    transparent: true,
    opacity: 0.28,
  });

  const group = new THREE.Group();
  group.scale.setScalar(0.9);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.58, 28),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.01, 0.18);
  group.add(shadow);

  // Nogi z kolanami: chodzenie, tupanie i taniec.
  const buildLeg = (side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.16, 0.67, 0);
    group.add(leg);
    addMesh(THREE, leg, new THREE.CylinderGeometry(0.12, 0.13, 0.26, 8), trousers, {
      y: -0.13,
    });
    addMesh(THREE, leg, new THREE.SphereGeometry(0.12, 8, 6), trousers, {
      y: -0.26,
    });

    const lowerLeg = new THREE.Group();
    lowerLeg.position.set(0, -0.26, 0);
    leg.add(lowerLeg);
    addMesh(THREE, lowerLeg, new THREE.CylinderGeometry(0.1, 0.12, 0.24, 8), trousers, {
      y: -0.12,
    });
    addMesh(THREE, lowerLeg, new THREE.BoxGeometry(0.28, 0.14, 0.46), shoe, {
      x: side * 0.01,
      y: -0.33,
      z: 0.14,
    });
    addMesh(THREE, lowerLeg, new THREE.BoxGeometry(0.3, 0.05, 0.16), black, {
      x: side * 0.01,
      y: -0.39,
      z: 0.36,
    });

    return { leg, lowerLeg };
  };

  const leftLegParts = buildLeg(-1);
  const rightLegParts = buildLeg(1);
  const legLeft = leftLegParts.leg;
  const legRight = rightLegParts.leg;
  const lowerLegLeft = leftLegParts.lowerLeg;
  const lowerLegRight = rightLegParts.lowerLeg;

  // Marynarka, kamizelka, koszula i krawat
  addMesh(THREE, group, new THREE.CylinderGeometry(0.38, 0.48, 0.58, 12), jacket, {
    y: 1.06,
  });
  addMesh(THREE, group, new THREE.CylinderGeometry(0.31, 0.39, 0.5, 12), vest, {
    y: 0.86,
    z: 0.12,
  });
  addMesh(THREE, group, new THREE.BoxGeometry(0.2, 0.5, 0.05), shirt, {
    y: 1.04,
    z: 0.47,
  });
  addMesh(THREE, group, new THREE.BoxGeometry(0.3, 0.44, 0.04), vest, {
    y: 0.88,
    z: 0.49,
  });
  addMesh(THREE, group, new THREE.BoxGeometry(0.09, 0.4, 0.035), tie, {
    y: 1.0,
    z: 0.52,
  });
  addMesh(THREE, group, new THREE.BoxGeometry(0.12, 0.08, 0.05), tie, {
    y: 1.2,
    z: 0.52,
  });
  addMesh(THREE, group, new THREE.BoxGeometry(0.05, 0.05, 0.045), gold, {
    y: 1.2,
    z: 0.55,
  });

  // Klapy marynarki
  addMesh(THREE, group, new THREE.BoxGeometry(0.11, 0.42, 0.05), jacketLight, {
    x: -0.22,
    y: 1.12,
    z: 0.46,
  }).rotation.z = 0.26;
  addMesh(THREE, group, new THREE.BoxGeometry(0.11, 0.42, 0.05), jacketLight, {
    x: 0.22,
    y: 1.12,
    z: 0.46,
  }).rotation.z = -0.26;

  // Guziki kamizelki i złoty łańcuszek zegarka
  for (const y of [0.78, 0.89, 1.0]) {
    addMesh(THREE, group, new THREE.SphereGeometry(0.022, 8, 6), gold, {
      y,
      z: 0.53,
    });
  }
  const chainPoints = [
    new THREE.Vector3(-0.12, 0.94, 0.54),
    new THREE.Vector3(0.02, 0.86, 0.56),
    new THREE.Vector3(0.17, 0.9, 0.54),
  ];
  const chainCurve = new THREE.CatmullRomCurve3(chainPoints);
  addMesh(
    THREE,
    group,
    new THREE.TubeGeometry(chainCurve, 12, 0.008, 5, false),
    gold
  );
  addMesh(THREE, group, new THREE.SphereGeometry(0.035, 8, 6), gold, {
    x: 0.18,
    y: 0.88,
    z: 0.54,
  });

  // Poszetka
  addMesh(THREE, group, new THREE.BoxGeometry(0.1, 0.08, 0.02), shirt, {
    x: 0.26,
    y: 1.13,
    z: 0.5,
  }).rotation.z = 0.35;

  // Poły marynarki z tyłu
  addMesh(THREE, group, new THREE.BoxGeometry(0.3, 0.44, 0.08), jacket, {
    x: -0.2,
    y: 0.56,
    z: -0.22,
  }).rotation.z = 0.08;
  addMesh(THREE, group, new THREE.BoxGeometry(0.3, 0.44, 0.08), jacket, {
    x: 0.2,
    y: 0.56,
    z: -0.22,
  }).rotation.z = -0.08;

  // Ramiona z łokciem: naturalne machanie i unoszenie rąk.
  const buildArm = (side) => {
    addMesh(THREE, group, new THREE.SphereGeometry(0.15, 10, 8), jacket, {
      x: side * 0.4,
      y: 1.3,
      z: 0.24,
    }, { x: 1, y: 0.9, z: 1 });

    const arm = new THREE.Group();
    arm.position.set(side * 0.4, 1.3, 0.32);
    arm.rotation.z = side * -0.1;
    group.add(arm);

    addMesh(THREE, arm, new THREE.CylinderGeometry(0.1, 0.12, 0.32, 8), jacket, {
      y: -0.16,
    });

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.32, 0);
    arm.add(forearm);
    addMesh(THREE, forearm, new THREE.CylinderGeometry(0.085, 0.1, 0.32, 8), jacket, {
      y: -0.16,
    });
    addMesh(THREE, forearm, new THREE.CylinderGeometry(0.095, 0.095, 0.07, 8), shirt, {
      y: -0.31,
    });
    addMesh(THREE, forearm, new THREE.SphereGeometry(0.12, 10, 8), skin, { y: -0.38 });

    return { arm, forearm };
  };

  const leftArmParts = buildArm(-1);
  const rightArmParts = buildArm(1);
  const armLeft = leftArmParts.arm;
  const armRight = rightArmParts.arm;
  const forearmLeft = leftArmParts.forearm;
  const forearmRight = rightArmParts.forearm;

  // Skórzana teczka w lewej dłoni.
  const briefcase = new THREE.Group();
  briefcase.position.set(-0.02, -0.46, 0.14);
  briefcase.rotation.set(0.08, 0.12, -0.06);
  forearmLeft.add(briefcase);
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.42, 0.3, 0.13), leather);
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.44, 0.04, 0.15), leather, {
    y: 0.14,
  });
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.1, 0.03, 0.16), gold, {
    y: 0.14,
    z: 0.01,
  });
  addMesh(THREE, briefcase, new THREE.TorusGeometry(0.08, 0.016, 6, 12, Math.PI), gold, {
    y: 0.19,
    z: 0.01,
  });

  // Kopia teczki do podrzutu (ginie z dłoni na czas animacji).
  const tossBriefcase = briefcase.clone(true);
  tossBriefcase.visible = false;
  tossBriefcase.position.set(-0.4, 0.8, 0.55);
  group.add(tossBriefcase);

  // Głowa
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.64, 0);
  group.add(headGroup);

  addMesh(THREE, headGroup, new THREE.SphereGeometry(0.45, 20, 16), skin);
  addMesh(THREE, headGroup, new THREE.SphereGeometry(0.11, 10, 8), skinDark, {
    y: -0.02,
    z: 0.43,
  });
  addMesh(THREE, headGroup, new THREE.SphereGeometry(0.12, 10, 8), skinDark, {
    x: -0.44,
    y: 0,
    z: 0,
  }, { x: 0.45, y: 1, z: 0.65 });
  addMesh(THREE, headGroup, new THREE.SphereGeometry(0.12, 10, 8), skinDark, {
    x: 0.44,
    y: 0,
    z: 0,
  }, { x: 0.45, y: 1, z: 0.65 });

  // Włosy i bokobrody pod cylindrem
  addMesh(
    THREE,
    headGroup,
    new THREE.SphereGeometry(0.46, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    hair,
    { y: 0.02, z: -0.03 },
    { y: 0.55, z: 1.02 }
  );
  addMesh(THREE, headGroup, new THREE.BoxGeometry(0.08, 0.26, 0.12), hair, {
    x: -0.4,
    y: -0.08,
    z: 0.12,
  }).rotation.z = -0.12;
  addMesh(THREE, headGroup, new THREE.BoxGeometry(0.08, 0.26, 0.12), hair, {
    x: 0.4,
    y: -0.08,
    z: 0.12,
  }).rotation.z = 0.12;

  // Broda, wąsy i usta
  addMesh(THREE, headGroup, new THREE.ConeGeometry(0.38, 0.58, 10), beard, {
    y: -0.36,
    z: 0.12,
  }).rotation.z = Math.PI;
  addMesh(THREE, headGroup, new THREE.SphereGeometry(0.11, 10, 8), beardDark, {
    x: -0.13,
    y: -0.12,
    z: 0.35,
  }, { x: 1.1, y: 0.42, z: 0.7 });
  addMesh(THREE, headGroup, new THREE.SphereGeometry(0.11, 10, 8), beardDark, {
    x: 0.13,
    y: -0.12,
    z: 0.35,
  }, { x: 1.1, y: 0.42, z: 0.7 });
  addMesh(THREE, headGroup, new THREE.TorusGeometry(0.08, 0.018, 6, 10, Math.PI), beardDark, {
    x: -0.2,
    y: -0.09,
    z: 0.36,
  }).rotation.z = Math.PI / 2;
  addMesh(THREE, headGroup, new THREE.TorusGeometry(0.08, 0.018, 6, 10, Math.PI), beardDark, {
    x: 0.2,
    y: -0.09,
    z: 0.36,
  }).rotation.z = -Math.PI / 2;

  // Oczy i brwi
  const eyeLeft = addMesh(
    THREE,
    headGroup,
    new THREE.SphereGeometry(0.052, 8, 6),
    black,
    { x: -0.18, y: 0.1, z: 0.42 }
  );
  const eyeRight = addMesh(
    THREE,
    headGroup,
    new THREE.SphereGeometry(0.052, 8, 6),
    black,
    { x: 0.18, y: 0.1, z: 0.42 }
  );
  const mouth = addMesh(
    THREE,
    headGroup,
    new THREE.BoxGeometry(0.12, 0.035, 0.03),
    black,
    { y: -0.19, z: 0.44 }
  );
  addMesh(THREE, headGroup, new THREE.BoxGeometry(0.16, 0.032, 0.04), beard, {
    x: -0.18,
    y: 0.27,
    z: 0.39,
  }).rotation.z = -0.12;
  addMesh(THREE, headGroup, new THREE.BoxGeometry(0.16, 0.032, 0.04), beard, {
    x: 0.18,
    y: 0.27,
    z: 0.39,
  }).rotation.z = 0.12;

  // Monokl na prawym oku + łańcuszek
  addMesh(THREE, headGroup, new THREE.TorusGeometry(0.13, 0.022, 8, 20), gold, {
    x: 0.18,
    y: 0.1,
    z: 0.41,
  });
  addMesh(THREE, headGroup, new THREE.CircleGeometry(0.115, 20), glass, {
    x: 0.18,
    y: 0.1,
    z: 0.405,
  });
  const monocleChain = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.3, 0.02, 0.38),
    new THREE.Vector3(0.39, -0.16, 0.25),
    new THREE.Vector3(0.34, -0.3, 0.08),
  ]);
  addMesh(
    THREE,
    headGroup,
    new THREE.TubeGeometry(monocleChain, 12, 0.008, 5, false),
    gold
  );

  // Gwiazdki do celebracji.
  const sparkleGroup = new THREE.Group();
  sparkleGroup.visible = false;
  group.add(sparkleGroup);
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
  const sparkleColors = [0xfacc15, 0xfef3c7, 0x818cf8, 0xf59e0b];
  const sparkles = [];
  for (let i = 0; i < 24; i += 1) {
    const material = new THREE.MeshBasicMaterial({
      color: sparkleColors[i % sparkleColors.length],
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(starGeometry, material);
    mesh.visible = false;
    mesh.userData = {
      angle: (i / 24) * Math.PI * 2,
      radius: 0.4 + (i % 5) * 0.12,
      offset: (i % 6) / 6,
      size: 0.8 + (i % 4) * 0.18,
    };
    sparkleGroup.add(mesh);
    sparkles.push(mesh);
  }

  return {
    group,
    headGroup,
    armLeft,
    armRight,
    forearmLeft,
    forearmRight,
    legLeft,
    legRight,
    lowerLegLeft,
    lowerLegRight,
    eyeLeft,
    eyeRight,
    mouth,
    sparkles,
    sparkleGroup,
    accessory: briefcase,
    tossBriefcase,
  };
}
