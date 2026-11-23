import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const modes = ['overview', 'repair', 'install', 'clean', 'washer-repair', 'washer-clean', 'fridge-repair'];
const focus = { overview: 'ac', repair: 'ac', install: 'ac', clean: 'ac', 'washer-repair': 'washer', 'washer-clean': 'washer', 'fridge-repair': 'fridge' };

// Inject inspection only into the Playwright page. Sampling can advance the real
// pose/visibility loop without spending a GPU frame on every numeric sample.
function installAudit() {
  const rigs = { ac: acTech, washer: washerTech, fridge: fridgeTech };
  const hasWasherProbe = typeof wProbeTip !== 'undefined';
  // Keep the saved before version comparable after the washer switches tools.
  const washerTool = hasWasherProbe ? wProbeGroup : wDriverGroup;
  const washerTip = hasWasherProbe ? wProbeTip : wDriverTip;
  const washerTerminal = hasWasherProbe ? washerProbeTerminal : pcbMountScrew;
  const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const world = (obj) => obj.getWorldPosition(v());
  const relative = (obj, frame = stageRoot) => frame.worldToLocal(world(obj)).toArray();
  function kneeBend(tech, side) {
    const bones = tech.boneByName;
    const knee = world(bones[side + 'Leg']);
    const thigh = knee.clone().sub(world(bones[side + 'UpLeg']));
    const shin = world(bones[side + 'Foot']).sub(knee);
    return THREE.MathUtils.radToDeg(thigh.angleTo(shin));
  }
  const contactDistance = (tip, part, point) => world(tip).distanceTo(part.localToWorld(point));
  const aimAngle = (base, tip, part, point) => {
    const origin = world(tip);
    return THREE.MathUtils.radToDeg(origin.clone().sub(world(base))
      .angleTo(part.localToWorld(point).sub(origin)));
  };
  const tubeEnd = (tube, port, atEnd, yOffset = 0) => {
    if (!tube.visible) return 0;
    const points = tube.userData.tubeCfg.curve.points;
    return points[atEnd ? points.length - 1 : 0].distanceTo(cablePoint(tube, port, yOffset));
  };
  function meterView(tech, base, normalTip) {
    if (!base.parent.visible) return null;
    const origins = ['LeftEye', 'RightEye'].map((bone) => world(tech.boneByName[bone]));
    const screen = world(base);
    const eyeCenter = origins[0].clone().lerp(origins[1], 0.5);
    const normal = world(normalTip).sub(screen);
    const bill = tech.boneByName.Head.children.flatMap((child) => child.children)
      .find((obj) => obj.material === matCapVisor);
    const blocked = origins.some((origin) => {
      const ray = screen.clone().sub(origin);
      return new THREE.Raycaster(origin, ray.clone().normalize(), 0, ray.length()).intersectObject(bill).length > 0;
    });
    return { angle: THREE.MathUtils.radToDeg(normal.angleTo(eyeCenter.sub(screen))), blocked };
  }
  function gloveOverlap(tech, part, side, radius, thickness) {
    const body = tech.rigRoot.getObjectByName('Wolf3D_Body');
    const { skinIndex: ids, skinWeight: weights } = body.geometry.attributes;
    const center = world(part);
    const p = v();
    let min = Infinity;
    let deep = 0;
    for (const i of new Set(body.geometry.index.array)) {
      const w = [weights.getX(i), weights.getY(i), weights.getZ(i), weights.getW(i)];
      const joints = [ids.getX(i), ids.getY(i), ids.getZ(i), ids.getW(i)];
      if (!body.skeleton.bones[joints[w.indexOf(Math.max(...w))]].name.startsWith(side + 'Hand')) continue;
      body.getVertexPosition(i, p);
      body.localToWorld(p).sub(center);
      const d = Math.hypot(Math.hypot(p.x, p.z) - radius, p.y);
      min = Math.min(min, d);
      if (d < thickness - 0.003) deep++;
    }
    return { min, deep };
  }
  function kneeClearance(tech, pad) {
    const trousers = tech.rigRoot.getObjectByName('Wolf3D_Outfit_Bottom');
    const knee = world(tech.boneByName.RightLeg);
    const p = v();
    let lowest = Infinity;
    for (let i = 0; i < trousers.geometry.attributes.position.count; i++) {
      trousers.getVertexPosition(i, p);
      trousers.localToWorld(p);
      if (p.distanceToSquared(knee) < 0.09 ** 2) lowest = Math.min(lowest, p.y);
    }
    return lowest - (pad ? world(pad).y + 0.011 : 0);
  }
  function fridgeHoseClearance() {
    const center = relative(collarRing, serviceBay);
    const paths = hoseSpecs.map(({ pts }) => new THREE.CatmullRomCurve3(pts).getPoints(160));
    const collarMin = Math.min(...paths.flat().map(({ x, y, z }) =>
      Math.hypot(Math.hypot(x - center[0], z - center[2]) - 0.10, y - center[1])));
    let pairMin = Infinity;
    for (const [index, hose] of paths.entries()) {
      for (const other of paths.slice(index + 1)) {
        for (const p of hose) for (const q of other) pairMin = Math.min(pairMin, p.distanceTo(q));
      }
    }
    return { collarMin, pairMin };
  }
  function washerCleaningArmClearance() {
    const rig = washerTech.rigRoot;
    const shirt = rig.children.find((mesh) => mesh.material === matUniformTorso);
    const { RightArm, RightForeArm, RightHand } = washerTech.boneByName;
    const local = (bone) => rig.worldToLocal(world(bone));
    const shoulder = local(RightArm);
    const elbow = local(RightForeArm);
    const wrist = local(RightHand);
    const direction = v(1).transformDirection(rig.matrixWorld);
    const ray = new THREE.Raycaster();
    shirt.computeBoundingSphere();
    const samples = [
      ...[0.58, 0.68, 0.78, 0.9, 1].map((t) => shoulder.clone().lerp(elbow, t)),
      ...[0.12, 0.24, 0.36, 0.48, 0.60, 0.72, 0.84, 1].map((t) => elbow.clone().lerp(wrist, t)),
    ];
    return Math.min(0.14, ...samples.map(({ x, y, z }) => {
      ray.set(rig.localToWorld(v(-1, y, z)), direction);
      const [hit] = ray.intersectObject(shirt);
      return hit ? rig.worldToLocal(hit.point).x - x : Infinity;
    }));
  }
  function measure(transition) {
    stageRoot.updateMatrixWorld(true);
    const metrics = {
      wrists: Object.fromEntries(Object.entries(rigs).map(([key, tech]) => [key, tech.getWristStats()])),
      acMeter: meterView(acTech, tClampCenter, tClampScreenTip),
      washerMeter: meterView(washerTech, wClampCenter, wClampScreenTip),
      attached: [
        typeof acPumpOutlet === 'undefined' ? 0 : tubeEnd(gunFeedHose, acPumpOutlet, false),
        tubeEnd(gunFeedHose, tGunPort, true),
        tubeEnd(probeLeadTube, tClampBottom, false),
        tubeEnd(probeLeadTube, tProbeRear, true),
        tubeEnd(washerLeadTube, wClampBottom, false),
        tubeEnd(washerLeadTube, washerTestTerminal, true, 0.009),
        tubeEnd(washerGunHose, wGunPort, true),
        typeof washerPumpOutlet === 'undefined' ? 0 : tubeEnd(washerGunHose, washerPumpOutlet, false),
        hasWasherProbe ? tubeEnd(washerProbeLead, wProbeSocket, false) : 0,
        hasWasherProbe ? tubeEnd(washerProbeLead, wProbeRear, true) : 0,
      ],
      tools: [techGunGroup.visible, techProbeGroup.visible, techWrenchGroup.visible, washerTool.visible, wSprayGunGroup.visible],
      acStep: relative(acTech.root, stepLadderGroup),
      washerKnees: ['LeftLeg', 'RightLeg'].map((name) => relative(washerTech.boneByName[name])),
      washerKneeBends: ['Left', 'Right'].map((side) => kneeBend(washerTech, side)),
      washerElbowHeight: world(washerTech.boneByName.RightForeArm).y - world(washerTech.boneByName.RightArm).y,
      targets: {
        probe: contactDistance(tProbeTip, acBodyGroup, v(0.75, -0.045, 0.14)),
        wrench: contactDistance(tWrenchJawCenter, condenserGroup, v(0.695, -0.35, -0.06)),
        washerProbe: contactDistance(washerTip, washerTerminal, v(0, 0.006, 0)),
        acSpray: aimAngle(tBrassCoupler, tNozzleTip, acGroup, v(-0.12, 2.79, -1.11)),
        washerSpray: aimAngle(wBrassCoupler, wNozzleTip, washerDisassembledRig, washerWashTarget.clone()),
        fridgeKnee: relative(fridgeTech.boneByName.RightLeg),
      },
    };
    if (!transition) {
      metrics.shoes = Object.fromEntries(Object.entries(rigs).map(([key, tech]) => [key, tech.getShoeStats(key === 'ac' ? stepLadderGroup : stageRoot)]));
      const tread = activeMode === 'install' ? ladderLevels[1] : ladderLevels[2];
      metrics.tread = [tread.z - tread.d / 2, tread.z + tread.d / 2, tread.y];
      const collarThickness = collarRing.geometry.parameters.tube;
      metrics.fridgeGloves = {
        valveGrip: gloveOverlap(fridgeTech, valveWheelRing, 'Right', 0.042, 0.008),
        rightCollar: gloveOverlap(fridgeTech, collarRing, 'Right', 0.10, collarThickness),
        leftCollar: gloveOverlap(fridgeTech, collarRing, 'Left', 0.10, collarThickness),
      };
      metrics.kneeClearance = [
        kneeClearance(fridgeTech, typeof fridgeKneePad === 'undefined' ? null : fridgeKneePad),
        activeMode === 'washer-clean' ? kneeClearance(washerTech, typeof washerKneePad === 'undefined' ? null : washerKneePad) : null,
      ];
    }
    return metrics;
  }
  window.__physicalAudit = {
    sweep(modes) {
      auditSkipDraw = true;
      try {
        const steady = modes.map((mode) => {
          setServiceMode(mode);
          return Array.from({ length: 51 }, (_, frame) => {
            applySceneState(frame / 10, 1 / 60, true);
            return measure(false);
          });
        });
        const transitions = [];
        for (const from of modes) for (const to of modes) {
          if (from === to) continue;
          setServiceMode(from);
          applySceneState(1.2, 1 / 60, true);
          setServiceMode(to);
          const frames = Array.from({ length: 37 }, (_, frame) => {
            if (frame > 0) applySceneState(1.2 + frame / 60, 1 / 60, false);
            return measure(true);
          });
          transitions.push({ from, to, frames });
        }
        setServiceMode('washer-clean');
        applySceneState(1.2, 1 / 60, true);
        return { steady, transitions, fridgeHoses: fridgeHoseClearance(), washerCleaningArmClearance: washerCleaningArmClearance() };
      } finally {
        auditSkipDraw = false;
      }
    },
    view(mode, subject, angle) {
      inspectCamOverride = null;
      setServiceMode(mode);
      targetYaw = typeof angle === 'number' ? angle : 0;
      auditSkipDraw = Boolean(subject);
      applySceneState(1.2, 1 / 60, true);
      auditSkipDraw = false;
      if (!subject) return;
      const tech = rigs[subject];
      const target = world(tech.boneByName.Hips).add(v(0, 0.13));
      const offsets = { front: [0.35, 0.2, 3.25], side: [2.15, 0.15, 2.6], low: [0.65, -0.48, 3.1] };
      const offset = v(...offsets[angle]);
      camera.position.copy(target).add(offset);
      camera.lookAt(target);
      renderer.render(scene, camera);
    },
    transitionView(from, to) {
      inspectCamOverride = null;
      setServiceMode(from);
      applySceneState(1.2, 1 / 60, true);
      setServiceMode(to);
      applySceneState(1.2 + 1 / 60, 1 / 60, false);
    },
  };
}

export async function runPhysicalAudit(browser, url, shots) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const source = await fs.readFile(process.env.HERO_AUDIT_SOURCE || new URL('./index.html', import.meta.url), 'utf8');
  assert(source.includes('window.__hero3d = {'));
  await page.route('**/index.html?*', (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: source
      .replace('function applySceneState(elapsed', 'let auditSkipDraw = false;\n    function applySceneState(elapsed')
      .replace('renderer.render(scene, camera);\n      updateProjectedPins();', 'if (!auditSkipDraw) { renderer.render(scene, camera); updateProjectedPins(); }')
      .replace('window.__hero3d = {', '(' + installAudit.toString() + ')();\n    window.__hero3d = {'),
  }));
  try {
    await page.goto(url + '/index.html?t=1.2', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 90_000 });
    const measurements = await page.evaluate((modes) => window.__physicalAudit.sweep(modes), modes);
    await fs.writeFile(path.join(shots, 'measurements.json'), JSON.stringify({ modes, ...measurements }));
    console.log('Physical audit sampled 357 settled frames and 42 transitions:', shots);

    if (!process.env.HERO_AUDIT_NO_SHOTS) {
      for (const mode of modes) {
        for (const [name, angle] of [['default', 0], ['left', -0.52], ['right', 0.52]]) {
          await page.evaluate(([mode, angle]) => window.__physicalAudit.view(mode, null, angle), [mode, angle]);
          await page.screenshot({ path: path.join(shots, mode + '-' + name + '.png') });
        }
      }
      for (const [from, to] of [['install', 'repair'], ['washer-clean', 'washer-repair']]) {
        await page.evaluate(([from, to]) => window.__physicalAudit.transitionView(from, to), [from, to]);
        await page.screenshot({ path: path.join(shots, from + '-to-' + to + '-frame-1.png') });
      }
      // Capture each distinct working pose with the panels out of the way.
      await page.addStyleTag({ content: '.heroCopy,.stageDock,.stageTopHint,.calloutLayer,.heroReadabilityVeil,.chooserSection{visibility:hidden!important}' });
      for (const mode of modes.slice(1)) for (const angle of ['front', 'side', 'low']) {
        await page.evaluate(([mode, subject, angle]) => window.__physicalAudit.view(mode, subject, angle), [mode, focus[mode], angle]);
        await page.screenshot({ path: path.join(shots, mode + '-detail-' + angle + '.png') });
      }
    }
    assert.deepEqual(errors, []);
    if (!process.env.HERO_AUDIT_SOURCE) verifyPhysicalMeasurements(measurements);
    return measurements;
  } finally {
    await page.close();
  }
}

function verifyPhysicalMeasurements({ steady, transitions, fridgeHoses, washerCleaningArmClearance }) {
  const near = (value, tolerance, message) =>
    assert(Number.isFinite(value) && Math.abs(value) <= tolerance, `${message} (${value})`);

  function checkPose(frame, mode, label) {
    for (const wrists of Object.values(frame.wrists)) {
      for (const wrist of Object.values(wrists)) near(wrist.bendDeg, 34.5, label + ' wrist');
    }
    for (const meter of [frame.acMeter, frame.washerMeter]) {
      if (!meter) continue;
      near(meter.angle, 5, label + ' screen facing the operator');
      assert(!meter.blocked, label + ' visor obstructs the gauge');
    }
    for (const offset of frame.attached) near(offset, 0.001, label + ' hose detaches');
    const { probe, wrench, washerProbe, acSpray, washerSpray } = frame.targets;
    if (mode === 'repair') near(probe, 0.008, label + ' AC probe contact');
    if (mode === 'install') near(wrench, 0.01, label + ' wrench contact');
    if (frame.tools[3]) {
      near(washerProbe, 0.01, label + ' washer probe contact');
      for (const bend of frame.washerKneeBends) near(bend, 20, label + ' washer technician standing');
      assert(frame.washerElbowHeight < -0.07, label + ' washer technician raises right elbow');
    }
    if (frame.tools[0]) near(acSpray, 18, label + ' AC nozzle points away from coil');
    if (frame.tools[4]) near(washerSpray, 18, label + ' washer nozzle points away from drum');
    assert.deepEqual(frame.tools.slice(1, 5), [
      mode === 'repair', mode === 'install', mode !== 'washer-clean', mode === 'washer-clean',
    ], label + ' tools must match stance on the same frame');
    near(frame.acStep[1] - (mode === 'install' ? 0.52 : 0.74), 0.002, label + ' ladder height');
  }

  assert.equal(steady.flat().length, 357);
  for (const [i, mode] of modes.entries()) {
    for (const [frameIndex, frame] of steady[i].entries()) {
      const label = `${mode} / ${frameIndex / 10}s`;
      checkPose(frame, mode, label);
      const [front, back, height] = frame.tread;
      for (const side of ['left', 'right']) {
        near(frame.shoes.ac[side + 'MinY'] - height, 0.008, label + ' boot misses step');
        const [zMin, zMax] = frame.shoes.ac[side + 'RefZ'];
        assert(zMin >= front - 0.012 && zMax <= back + 0.012, label + ' boot overhangs step');
        for (const tech of ['washer', 'fridge']) {
          near(frame.shoes[tech][side + 'MinY'], 0.018, label + ' ' + tech + ' boot misses floor');
        }
      }
      if (mode === 'washer-clean') near(frame.washerKnees[1][1] - 0.058, 0.028, label + ' washer kneeling stance');
      near(frame.targets.fridgeKnee[1] - 0.058, 0.028, label + ' fridge kneeling stance');
      near(frame.kneeClearance[0], 0.006, label + ' fridge knee misses pad');
      if (mode === 'washer-clean') near(frame.kneeClearance[1], 0.006, label + ' washer knee misses pad');
      const { valveGrip, rightCollar, leftCollar } = frame.fridgeGloves;
      near(valveGrip.min - 0.008, 0.008, label + ' fridge grip contact');
      assert.equal(valveGrip.deep, 0, label + ' right glove cuts through the valve');
      assert(rightCollar.min >= 0.010, label + ' right glove cuts through the collar');
      assert(leftCollar.min > 0.05, label + ' resting left hand reaches into the collar');
    }
  }
  assert.equal(transitions.length, 42);
  for (const { from, to, frames } of transitions) {
    assert.equal(frames.length, 37);
    for (const [index, frame] of frames.entries()) {
      checkPose(frame, index === 0 ? from : to, `${from} to ${to} / frame ${index}`);
    }
  }
  assert(fridgeHoses.collarMin > 0.026 && fridgeHoses.pairMin > 0.022, 'Fridge hoses intersect the collar or each other');
  assert(washerCleaningArmClearance >= 0.04, `Washer spray arm intersects the shirt (${washerCleaningArmClearance} m)`);
}
