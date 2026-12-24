/**
 * Patches the deobfuscated game bundle with instrument-cluster integration
 * and writes static/js/main.ca6b3355.chunk.js
 */
const fs = require('fs');
const path = require('path');
// Every patch below goes through replaceOnce, which fails the build when its
// anchor is missing or matches more than once (scripts/lib/replace-once.js).
const { replaceOnce } = require('./lib/replace-once');

const root = path.join(__dirname, '..');
const sourcePath = path.join(root, 'src-extracted/deobfuscated.js');
const outPath = path.join(root, 'static/js/main.ca6b3355.chunk.js');

// Normalize line endings to LF. The patch anchors below are written with
// `\n`, so a CRLF checkout (e.g. Windows with core.autocrlf=true) would
// otherwise fail to match every multi-line anchor.
let src = fs.readFileSync(sourcePath, 'utf8').replace(/\r\n/g, '\n');

// --- Patch: throttleDisplay in VehicleController constructor ---
src = replaceOnce(
  src,
  '      this.uiTimer = 0;\n      this.speedFactor = 1;',
  '      this.uiTimer = 0;\n      this.throttleDisplay = 0;\n      this.instrumentCluster = null;\n      this.clusterMesh = null;\n      this.drivingMetrics = null;\n      this.speedFactor = 1;',
  'constructor fields',
);

// --- Patch: rename initVehicle skin variable so module THREE import `r` stays accessible ---
src = replaceOnce(
  src,
  `      const o = new ln.a();
      let r = _d;
      if (e.skins) {
        let t = Object.keys(e.skins)[0];
        for (let i in e.skins[t]) {
          r[i].color.setHex(e.skins[t][i]);
        }
      }`,
  `      const o = new ln.a();
      let skinPalette = _d;
      if (e.skins) {
        let t = Object.keys(e.skins)[0];
        for (let i in e.skins[t]) {
          skinPalette[i].color.setHex(e.skins[t][i]);
        }
      }`,
  'rename skin palette variable',
);

// --- Patch: reset cluster mesh ref on vehicle change (keep live cluster instance) ---
src = replaceOnce(
  src,
  '      for (this.update = this.updatePass; Ae.geo.children.length;) {\n        Ae.geo.remove(Ae.geo.children[Ae.geo.children.length - 1]);\n      }',
      `      this.clusterMesh = null;
      if (this.instrumentCluster) {
        this.instrumentCluster.applyToObject(Ae.geo, false);
      }
      for (this.update = this.updatePass; Ae.geo.children.length;) {
        Ae.geo.remove(Ae.geo.children[Ae.geo.children.length - 1]);
      }`,
  'initVehicle reset cluster mesh',
);

// --- Patch: body traverse unchanged; map texture hooked in initVehicle ---

// --- Patch: use canvas texture on shared map material ---
src = replaceOnce(
  src,
  `      if (e.map) {
        _d.map.map = nt(e.map);
      }`,
  `      if (e.map) {
        _d.map.map = nt(e.map);
      }`,
  'initVehicle map texture',
);

// --- Patch: steering wheel renderOrder ---
src = replaceOnce(
  src,
  `          Ae.steeringWheel = e;
          Ae.steeringWheel.visible = Fe.value.showWheel;
          Ae.geo.add(e);
        });`,
  `          Ae.steeringWheel = e;
          Ae.steeringWheel.visible = Fe.value.showWheel;
          e.traverse(child => {
            if (child.isMesh) child.renderOrder = 3;
          });
          Ae.geo.add(e);
        });`,
  'steering wheel renderOrder',
);

// --- Patch: dashboard renderOrder ---
src = replaceOnce(
  src,
  `          Ae.dashboard = e;
          Ae.geo.add(e);
        });
      } else if (Ae.dashboard) {`,
  `          Ae.dashboard = e;
          e.traverse(child => {
            if (child.isMesh) child.renderOrder = 2;
          });
          Ae.geo.add(e);
        });
      } else if (Ae.dashboard) {`,
  'dashboard renderOrder',
);

src = replaceOnce(
  src,
  `      this.dom.speed = document.getElementById("ui-speed-val");
      this.dom.dist = document.getElementById("ui-dist-val");
      this.initialisePosition();`,
  `      this.dom.speed = document.getElementById("ui-speed-val");
      this.dom.dist = document.getElementById("ui-dist-val");
      this.dom.mainStats = document.getElementById("main-stats");
      this.initialisePosition();`,
  'mainStats dom ref',
);

// --- Patch: updateUI cluster draw ---
const updateUIOld = `    updateUI() {
      this.dom.speed.innerHTML = (Bh.speed * this.speedFactor).toFixed(1);
      this.dom.dist.innerHTML = (Math.floor(Bh.dist * this.distFactor * 10) / 10).toFixed(1);
    }`;

const updateUINew = `    updateUI() {
      this.dom.speed.innerHTML = (Bh.speed * this.speedFactor).toFixed(1);
      this.dom.dist.innerHTML = (Math.floor(Bh.dist * this.distFactor * 10) / 10).toFixed(1);
      if (this.dom.mainStats) {
        const hide = this.instrumentCluster && Js.value;
        this.dom.mainStats.style.setProperty("display", hide ? "none" : "", hide ? "important" : "");
      }
      if (this.instrumentCluster && !Js.value) {
        this.instrumentCluster.applyToObject(Ae.geo, false);
      }
      if (this.instrumentCluster && Js.value) {
        if (!this.clusterMesh) {
          this.clusterMesh = this.instrumentCluster.applyToObject(Ae.geo, true);
        } else {
          this.instrumentCluster.applyToObject(Ae.geo, true);
        }
        this.instrumentCluster.syncPlacement(
          Ae.metrics.steeringPos,
          Fe.value.side == 0 ? -1 : 1,
        );
        const throttleTarget = Math.min(1, Math.abs(this.inputs.accel) / Ae.metrics.accel);
        this.throttleDisplay = this.throttleDisplay * 0.85 + throttleTarget * 0.15;
        const driveModes = ["AWD", "FWD", "RWD"];
        const speedUnits = ["MPH", "KPH"];
        const distUnits = ["MI", "KM"];
        this.instrumentCluster.draw({
          speedKph: Bh.speed * this.speedFactor,
          speedLerp: Ae.speedLerp,
          odometerKm: Math.floor(Bh.dist * this.distFactor),
          throttle: this.throttleDisplay,
          autodrive: ce.value,
          driveMode: driveModes[Fe.value.mode] || "AWD",
          speedUnit: speedUnits[ie.Units] || "KPH",
          distUnit: distUnits[ie.Units] || "KM",
          clock: new Date()
        });
        this.instrumentCluster.texture.needsUpdate = true;
      }
    }`;

src = replaceOnce(src, updateUIOld, updateUINew, 'updateUI cluster');

// --- Patch: create cluster during controller initialise ---
src = replaceOnce(
  src,
  `      this.onControllerChanged(D.value, true);
      this.initVehicle(je[Fe.value.type]);`,
  `      this.onControllerChanged(D.value, true);
      if (typeof InstrumentCluster !== "undefined" && !this.instrumentCluster) {
        try {
          this.instrumentCluster = new InstrumentCluster(r);
        } catch (clusterErr) {
          console.error("InstrumentCluster init failed", clusterErr);
        }
      }
      if (typeof DrivingMetrics !== "undefined" && !this.drivingMetrics) {
        try {
          this.drivingMetrics = new DrivingMetrics(r);
        } catch (metricsErr) {
          console.error("DrivingMetrics init failed", metricsErr);
        }
      }
      this.initVehicle(je[Fe.value.type]);`,
  'initialise cluster',
);

// --- Patch: re-apply cluster when initVehicle short-circuits ---
src = replaceOnce(
  src,
  `    initVehicle(e) {
      if (this.vehicleDef?.name == e.name) {
        return;
      }`,
  `    initVehicle(e) {
      if (this.vehicleDef?.name == e.name) {
        if (this.instrumentCluster) {
          this.clusterMesh = this.instrumentCluster.applyToObject(Ae.geo, Js.value) || this.clusterMesh;
        }
        return;
      }`,
  'initVehicle re-apply cluster',
);

// --- Patch: apply cluster after body model loads ---
src = replaceOnce(
  src,
  `        });
        this.positionHeadlights();
        this.updateHeadlights();
        e.rotation.y = -Math.PI / 2;
        Ae.geo.add(e);
      });
      o.load(s.default, t => {`,
  `        });
        this.positionHeadlights();
        this.updateHeadlights();
        e.rotation.y = -Math.PI / 2;
        Ae.geo.add(e);
        if (this.instrumentCluster) {
          this.clusterMesh = this.instrumentCluster.applyToObject(Ae.geo, Js.value) || this.clusterMesh;
        }
      });
      o.load(s.default, t => {`,
  'body load apply cluster',
);

// --- Patch: apply cluster after dashboard loads ---
src = replaceOnce(
  src,
  `          Ae.geo.add(e);
        });
      } else if (Ae.dashboard) {
        var l;`,
  `          Ae.geo.add(e);
          if (this.instrumentCluster) {
            this.clusterMesh = this.instrumentCluster.applyToObject(Ae.geo, Js.value) || this.clusterMesh;
          }
        });
      } else if (Ae.dashboard) {
        var l;`,
  'dashboard load apply cluster',
);

// --- Patch: keep cluster UI updated while stationed ---
src = replaceOnce(
  src,
  `      this.updateWheelMotion(e);
      this.updateChassisMotion(e);
      this.updateWheelState(e);
      this.audio.update(e);
      this.pdT = e;
    }
    updatePass(e, t) {}`,
  `      this.updateWheelMotion(e);
      this.updateChassisMotion(e);
      this.updateWheelState(e);
      this.audio.update(e);
      this.uiTimer += e;
      if (this.uiTimer > 0.033) {
        this.uiTimer -= 0.033;
        this.updateUI();
      }
      this.pdT = e;
    }
    updatePass(e, t) {}`,
  'updateStationed cluster UI',
);

// --- Patch: sample driving-performance telemetry each physics frame ---
src = replaceOnce(
  src,
  `      Ae.pVel.copy(Ae.vel);
      if (!isFinite(Ae.speed)) {`,
  `      Ae.pVel.copy(Ae.vel);
      if (this.drivingMetrics) {
        try {
          // ii() = engine's precise road projection: { d: perpendicular dist,
          // s: sign, w: interpolated road width, ... } (see deobfuscated ~3209).
          let _moff = NaN;
          let _mhalf = null;
          if (si.vehicleNode) {
            const _mp = ii(Ae.position.x, Ae.position.z, si.vehicleNode, true);
            if (_mp) {
              // Lane position relative to the EGO LANE CENTER, from the lane
              // stamps of the road under the car, so a lane change tapering in,
              // or a guided world's stamps, apply exactly where the road
              // changes. _mp.n is the node behind the car and _mp.t the
              // fraction to the next one; the lane fields are interpolated
              // along that segment like the half-width _mp.w, so the lane
              // centre moves smoothly through a taper.
              const _ln = _mp.n;
              if (_ln && _ln.laneIsDefault === false && _ln.laneEgoRatio != null && _ln.laneWidth > 0) {
                const _lx = _ln.next && _ln.next.laneIsDefault === false && _ln.next.laneEgoRatio != null && _ln.next.laneWidth > 0 ? _ln.next : _ln;
                const _lt = _mp.t || 0;
                const _ler = _ln.laneEgoRatio + (_lx.laneEgoRatio - _ln.laneEgoRatio) * _lt;
                // The stamp measures toward the ego's side (the driver's left
                // in left-hand traffic); d * s is + to the left.
                _moff = (_mp.d * _mp.s) - WR_hand() * _ler * _mp.w; // signed deviation from ego-lane center
                _mhalf = (_ln.laneWidth + (_lx.laneWidth - _ln.laneWidth) * _lt) / 2; // lane half-width (center to boundary)
              } else {
                // Default single carriageway: original behaviour. The engine
                // treats |rawProx| = 0.5 as the nominal driving line, so the
                // lane center sits at 0.5*(Yt - wheels.width/2) from the midline.
                const _usable = Yt - Ae.wheels.width / 2;
                const _laneCenter = 0.5 * _usable;
                _moff = (_mp.d - _laneCenter) * _mp.s;
                _mhalf = _laneCenter;
              }
            }
          }
          this.drivingMetrics.sample(e, {
            speed: Ae.speed,
            steer: Ae.steer,
            throttle: Math.abs(this.inputs.accel),
            brake: this.inputs.brake,
            accel: Ae.accel,
            heading: Ae.heading,
            posX: Ae.position.x,
            posZ: Ae.position.z,
            lateralOffset: _moff,
            laneHalfL: _mhalf,
            laneHalfR: _mhalf,
            nodeIndex: si.vehicleIndex,
            onRoad: Ae.onRoad,
            collided: this.didCollide,
            vehicle: Fe.value.type,
            units: ie.Units
          });
        } catch (_metricsSampleErr) {}
      }
      if (!isFinite(Ae.speed)) {`,
  'driving metrics sample',
);

// --- Patch: forward the analytics event seam (el.sendUpdate) to the API event
// bus. el's socket is null (no-op today), so this just re-exposes the existing
// event taxonomy (weatherChange, skinChange, cameraChange, driveModeChange,
// paused, resetCount, wrongWay, …) to window.PromptDrive subscribers. ---
src = replaceOnce(
  src,
  `    sendUpdate(e, t) {
      var i;
      if ((i = this.socket) !== null && i !== undefined) {`,
  `    sendUpdate(e, t) {
      var i;
      try {
        if (typeof window !== "undefined" && window.PromptDriveBridge) {
          window.PromptDriveBridge.emit(e, t);
        }
      } catch (_pdEmitErr) {}
      if ((i = this.socket) !== null && i !== undefined) {`,
  'PromptDrive event seam',
);

// --- Patch: register live engine handles on the API bridge at controller init.
// All referenced singletons (Ae, Fe, jh, ce, ie, zl, Ks, Vl, Y) and the THREE
// import `r` are module-scoped, so they are in scope here. This is the API
// equivalent of how the cluster/metrics instances are attached above. ---
src = replaceOnce(
  src,
  `      this.headlights = Ae.headlights;
      this.hasInit = true;`,
  `      this.headlights = Ae.headlights;
      this.hasInit = true;
      try {
        if (typeof window !== "undefined" && window.PromptDriveBridge) {
          window.PromptDriveBridge.attach({
            controller: this,
            ego: Ae,
            vehicleConfig: Fe,
            sceneConfig: jh,
            autodrive: ce,
            units: ie,
            world: zl,
            dayNight: Ks,
            speedControl: Vl,
            input: Y,
            inputMode: D,
            gamepadSettings: P,
            gamepadMap: T,
            ticker: oe,
            cameraDefs: Ol,
            THREE: r,
            drivingMetrics: this.drivingMetrics
          });
        }
      } catch (_pdAttachErr) {
        console.error("PromptDrive bridge attach failed", _pdAttachErr);
      }`,
  'PromptDrive bridge attach',
);

// --- Patch: virtual drive-input source (plan §5.4). OR programmatic inputs from
// window.PromptDrive.dynamic.input({...}) into the per-frame signals so a service
// can *drive* the car, not just configure it. Mirrors how controllerSignal is
// blended into steering elsewhere. ---
src = replaceOnce(
  src,
  `    handleInput(e) {
      this.hasBoost = this.hasBoost && (this.hasAccel || this.hasCruiseTarget);
      this.inputs.accel = 0;
      this.inputs.drive = 0;`,
  `    handleInput(e) {
      try {
        if (typeof window !== "undefined" && window.PromptDriveBridge && window.PromptDriveBridge.inputOverride) {
          const _pdo = window.PromptDriveBridge.inputOverride;
          const _orSig = (k, v) => { if (v != null) Y.signal[k] = Math.max(Y.signal[k] || 0, +v || 0); };
          _orSig("Forward", _pdo.forward);
          _orSig("Backward", _pdo.backward);
          _orSig("Left", _pdo.left);
          _orSig("Right", _pdo.right);
          _orSig("Boost", _pdo.boost);
          _orSig("Handbrake", _pdo.handbrake);
          // One-shot camera cycle: fire CameraMode for exactly this frame, then
          // clear so it advances a single mode per requested pulse.
          if (_pdo.cameraPulse) {
            Y.signal.CameraMode = 1;
            window.PromptDriveBridge.inputOverride.cameraPulse = false;
          }
        }
      } catch (_pdInputErr) {}
      this.hasBoost = this.hasBoost && (this.hasAccel || this.hasCruiseTarget);
      this.inputs.accel = 0;
      this.inputs.drive = 0;`,
  'PromptDrive virtual input',
);

// --- Patch: never hard-pause the sim on low FPS. The engine raises the `ne`
// observable when it detects a stalled/slow first-load (checkNoGPU) or a sub-20
// FPS reading, and a truthy `ne` renders the full-screen, click-to-dismiss
// "Critically low FPS detected …" overlay (game-paused, g == 1) that blocks the
// participant. We drop the `ne.set(true)` from both detectors so the sim never
// gets blocked; the non-blocking "Low FPS?" hint (`hc`) is left untouched. ---
src = replaceOnce(
  src,
  `          if (this.checkNoGPU > 10) {
            ne.set(true);
            ne.disable();
          }`,
  `          if (this.checkNoGPU > 10) {
            ne.disable();
          }`,
  'low-FPS no-GPU no block',
);

src = replaceOnce(
  src,
  `      if (this.lowFPSWaiter > 3 && this.curFPS < 45 && this.curFPS > 15 && !hc.disabled) {
        if (this.curFPS < 20) {
          ne.set(true);
        }
        hc.set(true);
        hc.disable();
      }`,
  `      if (this.lowFPSWaiter > 3 && this.curFPS < 45 && this.curFPS > 15 && !hc.disabled) {
        hc.set(true);
        hc.disable();
      }`,
  'low-FPS stats no block',
);

// --- Patch: steering-wheel input takeover (wheel-controls-plan.md §3). When
// window.WheelControls is enabled and a device is present, the wheel subsystem
// computes the per-frame signals itself (calibrated rest→full pedal ranges,
// rotation-scaled steering, button→action bindings) and the stock gamepad
// mapping is skipped. With no device — or the subsystem disabled — behaviour
// is exactly stock. Runs inside input mode 2 (gamepad), so steering still
// flows through smoothControllerSteer and all downstream behaviour holds. ---
src = replaceOnce(
  src,
  `    updateGamepad() {
      H = T.value;
      Q = this.getGP();
      if (Q) {`,
  `    updateGamepad() {
      H = T.value;
      try {
        if (typeof window !== "undefined" && window.WheelControls && window.WheelControls.enabled() && window.WheelControls._engineApply(this)) {
          return;
        }
      } catch (_wcErr) {}
      Q = this.getGP();
      if (Q) {`,
  'WheelControls input takeover',
);

// ---------------------------------------------------------------------------
// Center console (window.CenterConsole, src/console/ -> static/js/console.js).
// The patches below anchor on text INSERTED by the cluster/metrics/bridge
// patches above, so they must stay after them in this file.
// ---------------------------------------------------------------------------

// --- Patch: centerConsole field in VehicleController constructor ---
src = replaceOnce(
  src,
  '      this.drivingMetrics = null;\n      this.speedFactor = 1;',
  '      this.drivingMetrics = null;\n      this.centerConsole = null;\n      this.speedFactor = 1;',
  'constructor centerConsole field',
);

// --- Patch: create the center console during controller initialise ---
src = replaceOnce(
  src,
  '      if (typeof DrivingMetrics !== "undefined" && !this.drivingMetrics) {',
  `      if (typeof CenterConsole !== "undefined" && !this.centerConsole) {
        try {
          this.centerConsole = new CenterConsole(r);
        } catch (consoleErr) {
          console.error("CenterConsole init failed", consoleErr);
        }
      }
      if (typeof DrivingMetrics !== "undefined" && !this.drivingMetrics) {`,
  'initialise center console',
);

// --- Patch: drive the console every updateUI tick (attach + redraw; the
// console itself gates all work on the first-person observable) ---
src = replaceOnce(
  src,
  '        this.instrumentCluster.texture.needsUpdate = true;\n      }\n    }',
  `        this.instrumentCluster.texture.needsUpdate = true;
      }
      if (this.centerConsole) {
        try {
          this.centerConsole.frame(Ae.geo, Js.value);
        } catch (consoleFrameErr) {}
      }
    }`,
  'updateUI center console frame',
);

// --- Patch: drop console meshes before initVehicle purges Ae.geo children ---
src = replaceOnce(
  src,
  `      this.clusterMesh = null;
      if (this.instrumentCluster) {
        this.instrumentCluster.applyToObject(Ae.geo, false);
      }`,
  `      this.clusterMesh = null;
      if (this.instrumentCluster) {
        this.instrumentCluster.applyToObject(Ae.geo, false);
      }
      if (this.centerConsole) {
        try {
          this.centerConsole.resetForVehicleChange();
        } catch (consoleResetErr) {}
      }`,
  'initVehicle reset center console',
);

// --- Patch: extend the bridge handles with the camera + road/audio seams the
// console (and future tools) need: Xs = the PerspectiveCamera, si = road
// state, ii/ti = road projection / closest node, Js = first-person
// observable, xe = the WebAudio manager. All module-scoped, in scope here. ---
src = replaceOnce(
  src,
  `            THREE: r,
            drivingMetrics: this.drivingMetrics
          });`,
  `            THREE: r,
            camera: Xs,
            roadState: si,
            project: ii,
            closestNode: ti,
            firstPerson: Js,
            audioManager: xe,
            drivingMetrics: this.drivingMetrics,
            centerConsole: this.centerConsole
          });`,
  'bridge attach center console handles',
);

// --- Patch: add a `showConsole` VehicleConfig field so the center console can
// be toggled from the game's own settings panel (like "Interior: Show wheel").
// Three insertions into the VehicleConfig triplet — storage key map (Pe),
// defaults (Ge), and the settings descriptors (Be) that the panel renders. ---
src = replaceOnce(
  src,
  '    showWheel: "config-vehicle-show-wheel",\n    autodriveSide: "config-autodrive-side",',
  '    showWheel: "config-vehicle-show-wheel",\n    showConsole: "config-vehicle-show-console",\n    autodriveSide: "config-autodrive-side",',
  'VehicleConfig showConsole storage key',
);

src = replaceOnce(
  src,
  '    showWheel: true,\n    seatAdjustment: 0,',
  '    showWheel: true,\n    showConsole: true,\n    seatAdjustment: 0,',
  'VehicleConfig showConsole default',
);

src = replaceOnce(
  src,
  `    showWheel: {
      readable: "Interior: Show wheel",
      desc: "Toggle visibility of the steering wheel",
      type: u.Boolean,
      default: true,
      onSet: e => We.set("showWheel", e)
    },
    steerRotationIndex: {`,
  `    showWheel: {
      readable: "Interior: Show wheel",
      desc: "Toggle visibility of the steering wheel",
      type: u.Boolean,
      default: true,
      onSet: e => We.set("showWheel", e)
    },
    showConsole: {
      readable: "Interior: Show center console",
      desc: "Toggle the in-cabin center-stack touchscreen (map / nav / audio / phone / comfort)",
      type: u.Boolean,
      default: true,
      onSet: e => We.set("showConsole", e)
    },
    steerRotationIndex: {`,
  'VehicleConfig showConsole descriptor',
);

// --- Patch: benchmark-mode headlight lock (car-bench-compat-plan.md §4.5 #1) ---
// In benchmark mode the vehicle state is Python-authoritative; only
// VehicleState's own projection (_applying) may drive the engine headlights.
// Gate setHeadlights itself so auto-dusk (deobf ~:10873), weather-forced
// (~:11205/:13083) and KeyH writes are blocked and reported, rather than
// silently flipping a mirrored field between eval snapshots.
src = replaceOnce(
  src,
  `    setHeadlights(e, t = false) {
      if (!!e || !!t || !this.headlights || !this.headlightsManual) {`,
  `    setHeadlights(e, t = false) {
      if (typeof window !== "undefined" && window.VehicleState && window.VehicleState._benchmark && !window.VehicleState._applying) {
        try { if (window.PromptDriveBridge) window.PromptDriveBridge.emit("vehicleExternalAttempt", { field: "head_lights_low_beams", source: "engine" }); } catch (_e) {}
        return;
      }
      if (!!e || !!t || !this.headlights || !this.headlightsManual) {`,
  'benchmark headlight lock',
);

// --- Patch: Truck vehicle definition (vehicles-plan.md §3) ---
// Cab-over 2-axle box truck. Meshes are generated by scripts/gen-vehicles.js
// and painted with the Roadster atlas (Ce); the Roadster's steering wheel and
// binnacle (i(40) / i(41)) are reused at the truck's raised steeringPos so the
// instrument cluster and wheel animation work unchanged. Coordinates follow
// the engine: x lateral, y up, z forward from the rear axle — except
// consoleMount, which is body-OBJ-local (x forward), like the console's MOUNT.
src = replaceOnce(
  src,
  `    Rover: {
      enabled: false,
      name: "Rover",`,
  `    Truck: {
      enabled: true,
      name: "Truck",
      bodyObj: { default: i.p + "static/media/truck-01.obj" },
      wheelObj: { default: i.p + "static/media/truck_wheel-01.obj" },
      steerObj: i(40),
      dashObj: i(41),
      map: Ce,
      icon: i.p + "static/media/veh_truck.svg",
      audio: {
        roll: ye,
        engine: Ie
      },
      wheels: {
        tyreWidth: 0.15,
        width: 2,
        widthHalf: 1,
        length: 4.2,
        radius: 0.5,
        circumference: 3.1416,
        travel: 0.14
      },
      skins: {
        basic: {
          body: 16316664
        }
      },
      metrics: {
        shadowMapSize: 8,
        steerSpeed: 0.6,
        accel: 7,
        reverse: 3,
        jerk: 16,
        brake: 5,
        mass: 7500,
        steerAccel: 6,
        maxSteer: 0.6,
        axleHeight: 0.5,
        dampening: 0.06,
        rockFactor: 5,
        drag: 0.0025,
        topSpeed: 25,
        rollResistance: 0.035,
        steerInterval: 2,
        slipBase: 1,
        slipMod: 0.25,
        aeroFactor: 0,
        headlightPos: {
          x: 0.92,
          y: 1.32,
          z: 5.4
        },
        steeringPos: {
          x: 0.6,
          y: 2.16,
          z: 4.78
        },
        steeringAngle: 0.55,
        consoleMount: {
          x: 4.9,
          y: 2.05
        },
        dims: {
          front: 5.5,
          rear: 2.27,
          width: 2.5
        }
      },
      cameras: {
        Chase: {
          pitch: {
            near: 0.3,
            far: 0.25
          },
          yOffset: {
            near: 2.6,
            far: 3.4
          },
          posOffset: [0, 0, 2.5],
          range: {
            near: 10,
            far: 12
          },
          farSpeed: 25,
          smoothFactor: 1.6
        },
        ChaseFar: {
          pitch: {
            near: 0.35,
            far: 0.28
          },
          yOffset: {
            near: 3,
            far: 5
          },
          posOffset: [0, 0, 2.5],
          range: {
            near: 15,
            far: 18
          },
          farSpeed: 25,
          smoothFactor: 1.4
        },
        FirstPerson: {
          isFirstPerson: true,
          nearPlane: 0.08,
          pitch: {
            near: 0.04,
            far: 0.04
          },
          yOffset: {
            near: 0.7,
            far: 0.7
          },
          posOffset: [0.6, 2.38, 4.3],
          range: {
            near: 0.75,
            far: 0.75
          },
          farSpeed: 25,
          smoothFactor: 0
        },
        Hood: {
          pitch: {
            near: 0.05,
            far: 0.05
          },
          yOffset: {
            near: 0.5,
            far: 0.5
          },
          posOffset: [0, 1, 5.6],
          range: {
            near: 0,
            far: 0
          },
          farSpeed: 25,
          smoothFactor: 0.3,
          hideVehicle: true
        }
      }
    },
    Rover: {
      enabled: false,
      name: "Rover",`,
  'Truck vehicle definition',
);

// --- Patch: vehicle menu/lookup (vehicles-plan.md §0) ---
// Bike and Coach meshes were never shipped in static/media, so selecting them
// left an empty rig. Offer only vehicles we can render; Ne.Bike / Ne.Bus stay
// defined (unreferenced) so they can return if their OBJs are recovered.
src = replaceOnce(
  src,
  `  const je = {
    Roadster: Ne.Roadster,
    Bike: Ne.Bike,
    Coach: Ne.Bus,
    Debug: Ne.Debug
  };
  const ze = ["Roadster", "Bike", "Coach"];`,
  `  const je = {
    Roadster: Ne.Roadster,
    Truck: Ne.Truck,
    Debug: Ne.Debug
  };
  const ze = ["Roadster", "Truck"];`,
  'vehicle menu and lookup',
);

// A stored type that is no longer offered (e.g. an old "Coach") falls back to
// the default vehicle instead of loading an empty rig.
src = replaceOnce(
  src,
  `        this[t] = e;
        console.log("VehicleConfig: Load ", t, e);`,
  `        if (t === "type" && !(e in je)) {
          e = Ge.type;
        }
        this[t] = e;
        console.log("VehicleConfig: Load ", t, e);`,
  'VehicleConfig unknown type fallback',
);

src = replaceOnce(
  src,
  `    changeVehicle(e) {
      this.initVehicle(je[e]);`,
  `    changeVehicle(e) {
      this.initVehicle(je[e] || je.Roadster);`,
  'changeVehicle unknown type fallback',
);

// ---------------------------------------------------------------------------
// Season × Time-of-day × Weather (prompt-drive-weather-season).
// ---------------------------------------------------------------------------

// --- Patch: rebuild each Hills skin's flat `weathers` list into a deterministic
// 4×4 grid so time-of-day and weather become INDEPENDENT axes:
//     weatherIndex = timeIdx*4 + weatherIdx
//     timeIdx:    0 morning, 1 midday, 2 dusk, 3 night
//     weatherIdx: 0 clear,   1 rain,   2 snow, 3 fog
// Clear reuses the existing hand-tuned time-of-day presets verbatim (so the
// day-night `cycles` still resolve by name); rain/snow/fog are composed by
// overlaying precipitation/haze onto that base and registered on Vs.weathers.
// The ordering + skin keys MUST stay in sync with src/api/config.js. This runs
// at module eval, before SceneConfig/buildSceneMeta, so the grid is already in
// place when the settings panel and sceneMeta read it. Only Hills (Vs) is
// gridded; Planet keeps raw skin/weatherIndex semantics.
src = replaceOnce(
  src,
  '  var Vs = Ms;',
  `  var Vs = Ms;
  (function pdBuildAtmosphereGrid() {
    try {
      var W = Vs.weathers;
      // Per-season (engine skin key) time-of-day base preset names.
      var BASES = {
        spring: ["springSunrise", "clearSpring", "autumnSunset", "night"],
        default: ["sunrise", "clear", "sunset", "night"],
        autumn: ["autumnSunrise", "clearAutumn", "twilight", "night"],
        winter: ["winterSunrise", "clearSnow", "winterSunset", "nightSnow"]
      };
      var rainAudio = (W.rain && W.rain.audio) || (W.springRain && W.springRain.audio) || null;
      var snowParticles = (W.snow && W.snow.particles) || { colour: 14406598, half: false, speed: 1.25 };
      var KINDS = ["clear", "rain", "snow", "fog"];
      var compose = function (baseName, kind, key) {
        var base = W[baseName] || W.default;
        if (kind === "clear") return baseName; // reuse the base preset verbatim
        var o = Object.assign({}, base);
        var bFar = base.fogFar != null ? base.fogFar : 1;
        if (kind === "rain") {
          o.dynamicFog = true;
          o.fogFar = Math.min(bFar, 0.7);
          o.dir = (base.dir != null ? base.dir : 0.8) * 0.6; // overcast gloom
          if (rainAudio) o.audio = Object.assign({}, base.audio, { ambiance: rainAudio.ambiance });
          delete o.particles; // engine has no rain mesh: haze + audio convey rain
        } else if (kind === "snow") {
          o.particles = snowParticles; // visible falling snow on any base
          o.dynamicFog = true;
          o.fogFar = Math.min(bFar, 0.7);
        } else if (kind === "fog") {
          o.dynamicFog = true;
          o.fogNear = 0;
          o.fogFar = 0.4; // thick synthetic haze (no dedicated engine fog preset)
          delete o.particles;
        }
        W[key] = o;
        return key;
      };
      for (var skinKey in BASES) {
        if (!Vs.skins[skinKey]) continue;
        var bases = BASES[skinKey];
        var grid = [];
        for (var ti = 0; ti < bases.length; ti++) {
          for (var wi = 0; wi < KINDS.length; wi++) {
            grid.push(compose(bases[ti], KINDS[wi], "pd_" + skinKey + "_" + ti + "_" + KINDS[wi]));
          }
        }
        Vs.skins[skinKey].weathers = grid;
      }
      Vs._pdAtmosphereGrid = true;
    } catch (_pdGridErr) {
      try { console.error("PromptDrive atmosphere grid failed", _pdGridErr); } catch (_e) {}
    }
  })();`,
  'atmosphere grid data',
);

// --- Patch: sensible scene default under the new grid. The stock default was
// skin "summer" (not a real skin key — it was sanitised to "default") with
// weatherIndex 2 (which is now morning/snow). Point it at the real "default"
// (summer) skin and grid index 4 = midday + clear.
src = replaceOnce(
  src,
  '    skin: "summer",\n    weatherIndex: 2,',
  '    skin: "default",\n    weatherIndex: 4,',
  'scene default midday/clear grid index',
);

// --- Patch: rebuild the scene settings panel into three independent rows
// (Season / Time of day / Weather) + the cycle timer, for the gridded Hills
// scene. Other scenes (Planet) fall back to the stock season→weather layout.
// New time-of-day / weather icon assets live in static/media (the stock weather
// icons w_*.svg were missing entirely). Row order + the 4×4 index math mirror
// src/api/config.js.
src = replaceOnce(
  src,
  `  const Bp = () => {
    const [e, t] = Object(s.useState)(jh.sceneMeta.scenes[jh.sceneMeta.current]);
    const [i, n] = Object(s.useState)(jh.value.skin);
    const a = Object(s.useCallback)(() => {
      t(jh.sceneMeta.scenes[jh.value.sceneName]);
      n("default");
    }, [t]);
    Object(s.useEffect)(() => {
      jh.addListener("sceneName", a);
      return () => {
        jh.removeListener("sceneName", a);
      };
    }, [a]);
    Object(s.useEffect)(() => {
      jh.addListener("skin", n);
      return () => {
        jh.removeListener("skin", n);
      };
    }, [n]);
    Object(s.useEffect)(() => {
      jh.addListener("seed", a);
      return () => {
        jh.removeListener("seed", a);
      };
    }, [a]);
    const o = Object(s.useCallback)((t, i) => {
      jh.set("skin", e.skins[t]);
      jh.set("weatherIndex", i);
    }, [e]);
    const r = Object(s.useCallback)(t => {
      jh.set("skin", e.skins[t]);
      jh.set("weatherIndex", 0);
    }, [e]);
    let h = e.skins;
    let l = e.skinNames;
    let d = e.skinWeathers;
    return Object(vc.jsxs)(Vp, {
      icon: wp,
      children: [h.length && h.map((e, t) => Object(vc.jsx)(Xp, {
        selected: e == i,
        icon: Np[l[e]],
        label: l[e],
        onMouseDown: () => r(t),
        children: d[e].map((s, n) => Object(vc.jsx)(Gp, {
          canSelect: e == i,
          configKey: "weatherIndex",
          configVal: n,
          icon: kp[s],
          onMouseDown: () => o(t, n)
        }, n))
      }, e)), e.hasCycles && Object(vc.jsx)(Pp, {}), Object(vc.jsx)("div", {
        className: "stack-back",
        style: {
          width: "200px"
        }
      })]
    });
  };`,
  `  var pdIconMorning = i.p + "static/media/td_morning.svg";
  var pdIconMidday = i.p + "static/media/td_midday.svg";
  var pdIconDusk = i.p + "static/media/td_dusk.svg";
  var pdIconNight = i.p + "static/media/td_night.svg";
  var pdIconWxClear = i.p + "static/media/wx_clear.svg";
  var pdIconWxRain = i.p + "static/media/wx_rain.svg";
  var pdIconWxSnow = i.p + "static/media/wx_snow.svg";
  var pdIconWxFog = i.p + "static/media/wx_fog.svg";
  const pdTimeLabels = ["morning", "midday", "dusk", "night"];
  const pdTimeIcons = [pdIconMorning, pdIconMidday, pdIconDusk, pdIconNight];
  const pdWeatherLabels = ["clear", "rain", "snow", "fog"];
  const pdWeatherIcons = [pdIconWxClear, pdIconWxRain, pdIconWxSnow, pdIconWxFog];
  const pdWeatherSpan = pdTimeLabels.length * pdWeatherLabels.length;
  const Bp = () => {
    const [meta, setMeta] = Object(s.useState)(jh.sceneMeta.scenes[jh.sceneMeta.current]);
    const [skin, setSkinState] = Object(s.useState)(jh.value.skin);
    const [wx, setWx] = Object(s.useState)(jh.value.weatherIndex);
    const onScene = Object(s.useCallback)(() => {
      setMeta(jh.sceneMeta.scenes[jh.value.sceneName]);
      setSkinState(jh.value.skin);
      setWx(jh.value.weatherIndex);
    }, []);
    Object(s.useEffect)(() => {
      jh.addListener("sceneName", onScene);
      jh.addListener("seed", onScene);
      jh.addListener("skin", setSkinState);
      jh.addListener("weatherIndex", setWx);
      return () => {
        jh.removeListener("sceneName", onScene);
        jh.removeListener("seed", onScene);
        jh.removeListener("skin", setSkinState);
        jh.removeListener("weatherIndex", setWx);
      };
    }, [onScene]);
    const skinKeys = (meta && meta.skins) || [];
    const skinNames = (meta && meta.skinNames) || {};
    const isGrid = jh.value.sceneName === "Hills";
    if (!isGrid) {
      const d = (meta && meta.skinWeathers) || {};
      return Object(vc.jsxs)(Vp, {
        icon: wp,
        children: [skinKeys.length && skinKeys.map(k => Object(vc.jsx)(Xp, {
          selected: k == skin,
          icon: Np[skinNames[k]],
          label: skinNames[k],
          onMouseDown: () => { jh.set("skin", k); jh.set("weatherIndex", 0); },
          children: (d[k] || []).map((nm, wi) => Object(vc.jsx)(Gp, {
            canSelect: k == skin,
            configKey: "weatherIndex",
            configVal: wi,
            icon: kp[nm],
            onMouseDown: () => { jh.set("skin", k); jh.set("weatherIndex", wi); }
          }, wi))
        }, k)), meta && meta.hasCycles && Object(vc.jsx)(Pp, {}), Object(vc.jsx)("div", {
          className: "stack-back",
          style: { width: "200px" }
        })]
      });
    }
    const safeWx = ((Math.round(wx) % pdWeatherSpan) + pdWeatherSpan) % pdWeatherSpan;
    const timeIdx = Math.floor(safeWx / pdWeatherLabels.length);
    const wxIdx = safeWx % pdWeatherLabels.length;
    const seasonHeader = Np[skinNames[skin]] || Np.summer;
    return Object(vc.jsxs)(Vp, {
      icon: wp,
      children: [Object(vc.jsx)(Xp, {
        selected: false,
        icon: seasonHeader,
        label: skinNames[skin] || "season",
        children: skinKeys.map(k => Object(vc.jsx)(qp, {
          selected: k == skin,
          icon: Np[skinNames[k]],
          onMouseDown: () => jh.set("skin", k)
        }, k))
      }, "pd-season"), Object(vc.jsx)(Xp, {
        selected: false,
        icon: pdTimeIcons[timeIdx],
        label: pdTimeLabels[timeIdx],
        children: pdTimeLabels.map((lb, ti) => Object(vc.jsx)(qp, {
          selected: ti == timeIdx,
          icon: pdTimeIcons[ti],
          onMouseDown: () => jh.set("weatherIndex", ti * pdWeatherLabels.length + wxIdx)
        }, lb))
      }, "pd-time"), Object(vc.jsx)(Xp, {
        selected: false,
        icon: pdWeatherIcons[wxIdx],
        label: pdWeatherLabels[wxIdx],
        children: pdWeatherLabels.map((lb, wi) => Object(vc.jsx)(qp, {
          selected: wi == wxIdx,
          icon: pdWeatherIcons[wi],
          onMouseDown: () => jh.set("weatherIndex", timeIdx * pdWeatherLabels.length + wi)
        }, lb))
      }, "pd-weather"), Object(vc.jsx)(Pp, {}), Object(vc.jsx)("div", {
        className: "stack-back",
        style: { width: "200px" }
      })]
    });
  };`,
  'scene panel three-axis rebuild',
);

// ---------------------------------------------------------------------------
// Shuttle — driverless people-mover (vehicles-plan.md §4).
// ---------------------------------------------------------------------------

// --- Patch: Shuttle vehicle definition ---
// No steering wheel / binnacle (driverless). `seats` are the passenger camera
// positions selected by the `passengerSeat` setting (vehicle coords: x
// lateral, y up, z forward from the rear axle; yaw PI = facing backwards).
// `infoDisplay` places the passenger screen on the front header (body-OBJ
// frame, x forward) and `consoleMount: null` hides the center console.
// `bendSpeed` lowers the autopilot's bend target (default 15 m/s) to suit a
// 12 m/s vehicle; `driverless` turns the autopilot on whenever it loads.
src = replaceOnce(
  src,
  `    Rover: {
      enabled: false,
      name: "Rover",`,
  `    Shuttle: {
      enabled: true,
      name: "Shuttle",
      driverless: true,
      bodyObj: { default: i.p + "static/media/shuttle-01.obj" },
      wheelObj: { default: i.p + "static/media/shuttle_wheel-01.obj" },
      map: Ce,
      icon: i.p + "static/media/veh_shuttle.svg",
      audio: {
        roll: ye,
        engine: Ie
      },
      wheels: {
        tyreWidth: 0.12,
        width: 1.75,
        widthHalf: 0.875,
        length: 2.9,
        radius: 0.38,
        circumference: 2.3876,
        travel: 0.1
      },
      skins: {
        basic: {
          body: 16316664
        }
      },
      metrics: {
        shadowMapSize: 8,
        steerSpeed: 0.5,
        accel: 6,
        reverse: 2,
        jerk: 6,
        brake: 3,
        mass: 2500,
        steerAccel: 5,
        maxSteer: 0.62,
        axleHeight: 0.38,
        dampening: 0.07,
        rockFactor: 4,
        drag: 0.003,
        topSpeed: 12,
        bendSpeed: 5,
        rollResistance: 0.04,
        steerInterval: 2,
        slipBase: 1,
        slipMod: 0.25,
        aeroFactor: 0,
        headlightPos: {
          x: 0.6,
          y: 0.88,
          z: 3.9
        },
        seats: [{
          name: "Rear bench, window",
          pos: [0.6, 1.6, -0.6],
          yaw: 0
        }, {
          name: "Rear bench, centre",
          pos: [0, 1.6, -0.6],
          yaw: 0
        }, {
          name: "Front bench, facing back",
          pos: [0.6, 1.6, 3.5],
          yaw: Math.PI
        }, {
          name: "Standing, by the door",
          pos: [-0.55, 2.05, 1.45],
          yaw: 0
        }],
        infoDisplay: {
          x: 3.79,
          y: 2.2,
          z: 0,
          width: 1.2,
          height: 0.37
        },
        consoleMount: null,
        dims: {
          front: 3.85,
          rear: 0.95,
          width: 2.1
        }
      },
      cameras: {
        Chase: {
          pitch: {
            near: 0.3,
            far: 0.25
          },
          yOffset: {
            near: 1.6,
            far: 2.2
          },
          posOffset: [0, 0, 1.45],
          range: {
            near: 7,
            far: 8
          },
          farSpeed: 12,
          smoothFactor: 1.4
        },
        ChaseFar: {
          pitch: {
            near: 0.35,
            far: 0.28
          },
          yOffset: {
            near: 2.5,
            far: 3.5
          },
          posOffset: [0, 0, 1.45],
          range: {
            near: 11,
            far: 13
          },
          farSpeed: 12,
          smoothFactor: 1.2
        },
        FirstPerson: {
          isFirstPerson: true,
          nearPlane: 0.05,
          pitch: {
            near: 0.03,
            far: 0.03
          },
          yOffset: {
            near: 0.7,
            far: 0.7
          },
          posOffset: [0.6, 1.6, -0.6],
          range: {
            near: 0.75,
            far: 0.75
          },
          farSpeed: 12,
          smoothFactor: 0
        },
        Hood: {
          pitch: {
            near: 0.05,
            far: 0.05
          },
          yOffset: {
            near: 0.4,
            far: 0.4
          },
          posOffset: [0, 0.8, 4],
          range: {
            near: 0,
            far: 0
          },
          farSpeed: 12,
          smoothFactor: 0.3,
          hideVehicle: true
        }
      }
    },
    Rover: {
      enabled: false,
      name: "Rover",`,
  'Shuttle vehicle definition',
);

src = replaceOnce(
  src,
  `    Truck: Ne.Truck,
    Debug: Ne.Debug
  };
  const ze = ["Roadster", "Truck"];`,
  `    Truck: Ne.Truck,
    Shuttle: Ne.Shuttle,
    Debug: Ne.Debug
  };
  const ze = ["Roadster", "Truck", "Shuttle"];`,
  'vehicle menu adds Shuttle',
);

// --- Patch: `passengerSeat` VehicleConfig field — which of the vehicle's
// `metrics.seats` the first-person camera uses (shuttle). Same triplet as
// showConsole: storage key (Pe), default (Ge), settings descriptor (Be). ---
src = replaceOnce(
  src,
  '    showConsole: "config-vehicle-show-console",\n',
  '    showConsole: "config-vehicle-show-console",\n    passengerSeat: "config-vehicle-passenger-seat",\n',
  'VehicleConfig passengerSeat storage key',
);

src = replaceOnce(
  src,
  '    showConsole: true,\n',
  '    showConsole: true,\n    passengerSeat: 0,\n',
  'VehicleConfig passengerSeat default',
);

src = replaceOnce(
  src,
  `      onSet: e => We.set("showConsole", e)
    },`,
  `      onSet: e => We.set("showConsole", e)
    },
    passengerSeat: {
      readable: "Shuttle: Passenger seat",
      desc: "Where the in-cabin camera sits in the driverless shuttle",
      type: u.Enum,
      default: 0,
      labels: ["Rear bench, window", "Rear bench, centre", "Front bench, facing back", "Standing, by the door"],
      onSet: e => We.set("passengerSeat", e)
    },`,
  'VehicleConfig passengerSeat descriptor',
);

// --- Patch: first-person camera on a passenger seat. Vehicles with
// `metrics.seats` place the camera at the selected seat (not mirrored by the
// driver-side setting) and add the seat's yaw, so a rear-facing bench looks
// backwards. Seat height / adjustment still apply. ---
src = replaceOnce(
  src,
  `    updateFirstPerson(e) {
      this.camera.position.set(this.mode.posOffset.x * this.posOffsetX, this.mode.posOffset.y + Fe.value.seatHeight, this.mode.posOffset.z + Fe.value.seatAdjustment).applyQuaternion(Ae.quaternion).add(Ae.position);
      let t = Ae.heading - Math.PI;`,
  `    updateFirstPerson(e) {
      const pdSeats = Ae.metrics && Ae.metrics.seats;
      const pdSeat = pdSeats && pdSeats.length ? pdSeats[Math.max(0, Math.min(pdSeats.length - 1, Fe.value.passengerSeat | 0))] : null;
      if (pdSeat) {
        const pdFwd = Math.cos(pdSeat.yaw || 0);
        this.camera.position.set(pdSeat.pos[0], pdSeat.pos[1] + Fe.value.seatHeight, pdSeat.pos[2] + Fe.value.seatAdjustment * pdFwd).applyQuaternion(Ae.quaternion).add(Ae.position);
      } else {
        this.camera.position.set(this.mode.posOffset.x * this.posOffsetX, this.mode.posOffset.y + Fe.value.seatHeight, this.mode.posOffset.z + Fe.value.seatAdjustment).applyQuaternion(Ae.quaternion).add(Ae.position);
      }
      let t = Ae.heading - Math.PI + (pdSeat ? pdSeat.yaw || 0 : 0);
      if (t > Math.PI) {
        t -= Math.PI * 2;
      }`,
  'first-person passenger seat',
);

// --- Patch: per-vehicle autopilot bend speed. The bend target was a fixed
// 15 m/s blended toward topSpeed·k on straights — above a slow vehicle's top
// speed, so it would corner faster than it cruises. `metrics.bendSpeed`
// (default 15, i.e. unchanged for Roadster/Truck) caps it. The straight-road
// speed goes through WR_cruiseTop: a guided world's speed limit (a highway at
// 130 km/h) raises it; elsewhere it is unchanged. ---
src = replaceOnce(
  src,
  `      if (Fe.value.autodriveSide == 0) {
        this.lookahead = 15 + this.bendinessVal * (Ae.metrics.topSpeed * 0.8 - 15);`,
  `      const pdBend = Ae.metrics.bendSpeed || 15;
      if (Fe.value.autodriveSide == 0) {
        this.lookahead = pdBend + this.bendinessVal * (WR_cruiseTop(Ae.metrics.topSpeed * 0.8, si.vehicleNode, Ae.metrics.topSpeed) - pdBend);`,
  'autopilot bend speed (centre)',
);

src = replaceOnce(
  src,
  `        this.lookahead = 15 + this.bendinessVal * (Ae.metrics.topSpeed * 0.6 - 15);`,
  `        this.lookahead = pdBend + this.bendinessVal * (WR_cruiseTop(Ae.metrics.topSpeed * 0.6, si.vehicleNode, Ae.metrics.topSpeed) - pdBend);`,
  'autopilot bend speed (lane)',
);

// --- Patch: driverless vehicles start on autopilot. Switching it off hands
// control to a "safety operator" (normal manual input). ---
src = replaceOnce(
  src,
  `        this.resetToNode(si.vehicleNode);
        this.update = this.updateStationed;
        hd.pause();
      });`,
  `        this.resetToNode(si.vehicleNode);
        this.update = this.updateStationed;
        hd.pause();
        if (e.driverless && !ce.value) {
          try {
            ce.set(true);
          } catch (pdAutoErr) {}
        }
      });`,
  'driverless autopilot on load',
);

// ---------------------------------------------------------------------------
// Off-world (Planet) scene removed. Its meshes and textures (marsrock.obj,
// marsmarker.obj, marsbarrier.obj, earthrise.webp, mars_*/venus_*/moon_*
// textures, road_offworld.webp, ...) were never shipped in static/media/, so
// its asset loader waits forever and the engine shows "Critical Error"
// (LOAD ERROR: Stuck at progress scene). The choice is saved, and the error
// screen's reload only changes the seed, so every later load failed too.
// Hills is the only scene: the menu no longer offers Off-world, a stored
// Planet falls back to Hills on load, and a live switch to Planet is refused.
// Map selection is redone by the worlds plan (worlds-plan.md WP7).
// ---------------------------------------------------------------------------

// --- Patch: the scene menu no longer offers Off-world. Its entries are world
// kinds (worlds plan, section B): RURAL, HIGHWAY, SUBURBAN
// and URBAN, plus a read-only entry naming a running journey or test world.
// The engine's own scene stays Hills. Without world.js the menu offers RURAL
// only. ---
src = replaceOnce(
  src,
  `            options: ["HILLS", "OFF-WORLD"],
            bgs: [Ap, yp],
            selectedIndex: Ih.indexOf(v),
            onSelectIndex: e => {
              if (e < 2) {
                w(Ih[e]);
              }
            }`,
  `            options: WR_menuOptions(),
            bgs: WR_menuBgs(Ap),
            selectedIndex: WR_menuKeys().indexOf(v),
            onSelectIndex: e => {
              const wrKeys = WR_menuKeys();
              if (e < wrKeys.length) {
                w(wrKeys[e]);
              }
            }`,
  'scene menu offers world kinds',
);

// --- Patch (worlds B): the scene menu's selection starts at the running
// world's kind, not the engine's scene name (always Hills). ---
src = replaceOnce(
  src,
  `    const [a, o] = Object(s.useState)(jh.value.sceneName);`,
  `    const [a, o] = Object(s.useState)(WR_menuKind());`,
  'scene menu applied kind',
);
src = replaceOnce(
  src,
  `    const [v, w] = Object(s.useState)(jh.value.sceneName);`,
  `    const [v, w] = Object(s.useState)(WR_menuKind());`,
  'scene menu picked kind',
);

// --- Patch (worlds B / C): for a guided scene the road complexity row names
// relief (FLAT ... STEEP): the same five stored levels, which change only the
// hills of a guided road. ---
src = replaceOnce(
  src,
  `            options: ["STRAIGHT", "CASUAL", "EASY", "NORMAL", "HARD"],`,
  `            options: WR_levelOptions(v, ["STRAIGHT", "CASUAL", "EASY", "NORMAL", "HARD"]),`,
  'road complexity labels per scene',
);

// --- Patch (worlds B): "apply changes" with another scene kind stores that
// world, persists the seed and the level, and reloads into it. The engine's
// scene name is never written (it stays Hills). The same kind keeps the live
// regeneration: a new seed rebuilds the road, a new level the terrain. ---
src = replaceOnce(
  src,
  `                if (e) {
                  if (l) {
                    Ve(m);
                    jh.set("topography", f, true);
                    jh.set("sceneName", v, true);
                    jh.set("seed", m);
                  } else if (c) {
                    jh.set("topography", f, true);
                    jh.set("sceneName", v);
                  } else {
                    jh.set("topography", f);
                  }`,
  `                if (e) {
                  if (c && WR_menuSwitch(v)) {
                    if (l) {
                      Ve(m);
                    }
                    jh.set("topography", f, true);
                    WR_menuReload();
                    return;
                  }
                  if (l) {
                    Ve(m);
                    jh.set("topography", f, true);
                    jh.set("seed", m);
                  } else if (u) {
                    jh.set("topography", f);
                  }`,
  'scene menu applies a world kind',
);

// --- Patch: a stored Planet scene loads as Hills (and is saved as Hills), so a
// browser stuck in the Off-world crash loop recovers on its next load. ---
src = replaceOnce(
  src,
  `          if (!(e in yh)) {
            console.warn("Loaded unrecognsied scene name " + e + ", restoring default");`,
  `          if (e === "Planet") {
            console.warn("SceneConfig: the Off-world (Planet) scene is unavailable (its assets are not shipped); loading Hills");
            e = Ch.sceneName;
          } else if (!(e in yh)) {
            console.warn("Loaded unrecognsied scene name " + e + ", restoring default");`,
  'stored Planet scene loads as Hills',
);

// --- Patch: refuse a live switch to Planet from any other path. ---
src = replaceOnce(
  src,
  `    set(e, t, i = false) {
      if (i || !d.value) {
        if (e == "verticalFov") {`,
  `    set(e, t, i = false) {
      if (e == "sceneName" && t === "Planet") {
        console.warn("SceneConfig: the Off-world (Planet) scene is unavailable (its assets are not shipped); staying on " + this.value.sceneName);
        return;
      }
      if (i || !d.value) {
        if (e == "verticalFov") {`,
  'refuse a switch to Planet',
);

// ---------------------------------------------------------------------------
// Live seed change. The scene menu's "apply changes" stores the new seed (Ve)
// and then sets jh "seed", whose listener records the seed for analytics
// before it regenerates the road. The analytics profile is only filled by
// loadPlayerProfile(), which nothing calls in this build (there is no
// analytics socket), so playerProfile stays {} and recordSeed threw on
// `seeds.includes`: the road was never regenerated, and the new seed showed
// only on the next load (worlds-plan.md Appendix L.5, L.7).
// ---------------------------------------------------------------------------

// --- Patch: record a seed only when the analytics profile has a seed list. ---
src = replaceOnce(
  src,
  `    recordSeed(e) {
      if (!this.playerProfile.seeds.includes(e)) {
        this.playerProfile.seeds.push(e);
      }
    }`,
  `    recordSeed(e) {
      const pdSeeds = this.playerProfile && this.playerProfile.seeds;
      if (Array.isArray(pdSeeds) && !pdSeeds.includes(e)) {
        pdSeeds.push(e);
      }
    }`,
  'recordSeed without an analytics profile',
);

// ---------------------------------------------------------------------------
// Guided worlds (window.WorldRoads, src/world/ -> static/js/world.js).
// See worlds-plan.md §4.3. The engine keeps its single linked-list road; when
// a world is active the midline generator takes its steering scalar from
// WorldRoads instead of the heightmap feelers. With no world active every
// patch below is a no-op, so pinned map geometry is unchanged.
// ---------------------------------------------------------------------------

// --- Patch: WorldRoads helpers, shared by the seams below. Every helper is
// guarded so a missing or throwing facade can never break generation. ---
src = replaceOnce(
  src,
  `  const laneNextWidth = prevW => {`,
  `  const WR_get = () => {
    try {
      return typeof window !== "undefined" && window.WorldRoads ? window.WorldRoads : null;
    } catch (wrErr) {
      return null;
    }
  };
  // True when a guided world drives the midline. Constant for a session.
  const WR_on = () => {
    try {
      const wr = WR_get();
      return !!(wr && wr._on && wr._on());
    } catch (wrErr) {
      return false;
    }
  };
  // Steer that creates node k + 1. Non-finite values fall back to straight so
  // a bad table can never produce a NaN node (which stalls the whole world).
  // The first bad steer is logged; the facade counts all of them.
  let WR_steerWarned = false;
  const WR_badSteer = (k, detail) => {
    if (!WR_steerWarned) {
      WR_steerWarned = true;
      console.warn("WorldRoads: non-finite steer for node " + (k + 1) + " (" + detail + "); continuing straight");
    }
    try {
      const wr = WR_get();
      if (wr && wr._engineSteerError) wr._engineSteerError(k, detail);
    } catch (wrErr) {}
  };
  const WR_steer = k => {
    let v;
    try {
      v = isFinite(WR_gateV) ? WR_gateV : WR_get()._steer(k);
    } catch (wrErr) {
      WR_badSteer(k, wrErr && wrErr.message ? wrErr.message : wrErr);
      return 0;
    }
    if (typeof v === "number" && isFinite(v)) return Math.max(-2.5, Math.min(2.5, v));
    WR_badSteer(k, v);
    return 0;
  };
  // Saved-progress key suffix (seam S6). Empty for the native rural road, so
  // native keys are unchanged; a guided world never resumes a rural drive.
  const WR_suffix = () => {
    try {
      const wr = WR_get();
      const s = wr && wr._on && wr._on() && wr._suffix ? wr._suffix() : "";
      return typeof s === "string" ? s : "";
    } catch (wrErr) {
      return "";
    }
  };
  // Per-frame follow-up (seam S7), beside trafficTick. Attaches lazily once the
  // car sits on a node, like RoadTraffic.
  let WR_attached = false;
  const WR_tick = dt => {
    if (!WR_on()) return;
    try {
      const wr = WR_get();
      if (!WR_attached) {
        if (!si || !si.vehicleNode) return;
        WR_attached = true;
        if (wr._engineAttach) wr._engineAttach({ roadState: si, ego: Ae, sceneConfig: jh, THREE: r, world: zl, groundAt: WR_groundAt, retractFloor: WR_retractFloor, farRegen: WR_farRegen });
      }
      if (wr._engineUpdate) wr._engineUpdate(dt);
    } catch (wrErr) {}
  };
  // The engine is rebuilding the road (seam S7).
  const WR_reset = () => {
    if (!WR_on()) return;
    WR_attached = false;
    try {
      const wr = WR_get();
      if (wr._engineReset) wr._engineReset();
    } catch (wrErr) {}
  };
  // The midline starts a road from this seed (every load, every retry and
  // every live regeneration), before its first steer. A synthetic world lays
  // its road out from it; a suburban world plans its houses from a little
  // behind the car's start node (initial) on.
  const WR_begin = (seed, initial, origin) => {
    if (!WR_on()) return;
    try {
      const wr = WR_get();
      if (wr._engineBegin) wr._engineBegin({ seed: seed, initial: initial, origin: origin ? { x: origin.x, z: origin.z } : null });
    } catch (wrErr) {}
  };
  // A journey with native rural legs (plan section D, T2) asks the facade,
  // once per extendMidline() call, who steers the next node: the engine's
  // own generator (WR_gate false) or the journey (true, the steer in
  // WR_gateV). Every other guided world is guided everywhere, the rural road
  // nowhere. Constant per page: WR_gateC().
  let WR_gateCache = null;
  const WR_gateC = () => {
    if (WR_gateCache === null) {
      try {
        const wr = WR_get();
        WR_gateCache = !!(WR_on() && wr._gateOn && wr._gateOn() === true);
      } catch (wrErr) {
        WR_gateCache = false;
      }
    }
    return WR_gateCache;
  };
  let WR_gateV = NaN;
  // The last n road nodes ({ x, z }, oldest first, the tail last).
  const WR_behind = n => {
    const out = [];
    for (let p = si.tail; p && out.length < n; p = p.prev) out.push({ x: p.p.x, z: p.p.z });
    return out.reverse();
  };
  // The generator takes the road (back) from the tail, or gives it up: its
  // own state is set as after a retraction to the tail, with no target to
  // avoid, no bridge and no overflow (the journey reached the axis heading).
  const WR_reseed = ml => {
    try {
      const t = si.tail;
      ml.bridging = false;
      ml.allowEmergencyBridge = false;
      ml.resetBridgeState();
      ml.antiTargetRange = 0;
      ml.antiWeight = 0;
      ml.trackIndex = null;
      ml.trackRevertCount = 0;
      ml.antiTargetTriggerCount = 0;
      ml.antiTargetRevert = 40;
      ml.antiResetIndex = t.i;
      ml.maxRetractIndex = Math.max(ml.maxRetractIndex, t.i);
      ml.generationResets = 0;
      ml.prevT = t.t || 0;
      ml.originOverflow = 0;
      const dx = Math.cos(t.a);
      const dz = Math.sin(t.a);
      const side = -(-dz * ml.originDir.x + dx * ml.originDir.z);
      ml.prevOriginSide = side !== 0 ? side / Math.abs(side) : 0;
      ml.waterFactor = Math.max(Math.min(1, 1 - (t.p.y - ll) / (ll * 2)), 0);
      for (const tr of ml.turnTrackers) {
        tr.n = t;
        tr.da = t.da;
        for (let j = 0; j < tr.m && tr.n.prev; j++) {
          tr.n = tr.n.prev;
          tr.da += tr.n.da;
        }
      }
    } catch (wrErr) {}
  };
  // Seam G1: true when the journey steers the node after the tail.
  const WR_gate = ml => {
    WR_gateV = NaN;
    if (!WR_on()) return false;
    if (!WR_gateC()) return true;
    try {
      const t = si.tail;
      const g = WR_get()._gate(t.i, { x: t.p.x, z: t.p.z, a: t.a, bridging: !!ml.bridging }, WR_behind);
      if (g && (g.reseed || g.latched || g.enter)) WR_reseed(ml);
      if (!g || g.native) return false;
      if (typeof g.steer === "number" && isFinite(g.steer)) WR_gateV = g.steer;
      return true;
    } catch (wrErr) {
      return true;
    }
  };
  // A node's height before the engine's smoothing, which a running game has
  // already applied behind the smoothing window and a load has not: the
  // generator's bridges read it, so a journey's road is the same whether it
  // was loaded or driven to. Everywhere else the height as it stands, as the
  // engine reads it.
  const WR_rawY = (n, ml) => (WR_gateC() && ml.smoothWindowHead && n.i < ml.smoothWindowHead.i ? n.p.y + n.h : n.p.y);
  const WR_rawD2 = (n, ml, t) => {
    if (!WR_gateC()) return n.p.distanceToSquared(t);
    const dx = n.p.x - t.x;
    const dy = WR_rawY(n, ml) - t.y;
    const dz = n.p.z - t.z;
    return dx * dx + dy * dy + dz * dz;
  };
  // Seam G2: the lowest tail node the generator may retract to (the start
  // of its stretch), or -Infinity.
  const WR_floor = () => {
    if (!WR_gateC()) return -Infinity;
    try {
      const f = WR_get()._floor();
      return typeof f === "number" && isFinite(f) ? f : -Infinity;
    } catch (wrErr) {
      return -Infinity;
    }
  };
  // Live journey edits (plan section D): the engine builds its road some
  // 2,000 nodes ahead of the car, so an edit to the legs ahead takes the
  // road back to node k (WorldRoads._retractWant) and lets the generator
  // build the edited legs from there, as after one of its own retractions.
  // WR_retractFloor is the lowest k it may take: past every node the near
  // grid, the road meshes, the far grid's lookahead and the fine samples
  // have built from, plus a margin. Infinity until the road runs.
  const WR_RETRACT_MARGIN = 20;
  const WR_retractFloor = () => {
    try {
      if (!si || !si.tail || !si.vehicleNode || !zl) return Infinity;
      let k = si.vehicleIndex;
      const ng = zl.nearGrid;
      const fg = zl.farGrid;
      const rc = zl.roadController;
      if (ng && Array.isArray(ng.lods)) for (const l of ng.lods) if (l && l.node && isFinite(l.node.i)) k = Math.max(k, l.node.i);
      if (rc && isFinite(rc.farIndex)) k = Math.max(k, rc.farIndex);
      if (fg && isFinite(fg.checkIndex)) k = Math.max(k, fg.checkIndex);
      if (si.discretisedTail && isFinite(si.discretisedTail.i)) k = Math.max(k, si.discretisedTail.i);
      return k + WR_RETRACT_MARGIN;
    } catch (wrErr) {
      return Infinity;
    }
  };
  // Far cells to build again (their heights and their sunk road tiles), at
  // most once each: the engine's far grid generates staged cells a few rows
  // a frame and shows each one when it is done.
  // force: a cell being built too (its nodes were taken back).
  const WR_farStage = (fg, cell, force) => {
    if (!cell) return;
    const queued = fg.stagingCells.indexOf(cell) >= 0;
    if (!force && (!cell.ready || queued)) return;
    const key = cell.originCoords;
    const e = key ? key.x : null;
    const t = key ? key.z : null;
    const exit = e !== null && kl[e] && kl[e][t] && kl[e][t].i <= si.tail.i ? kl[e][t] : si.tail;
    cell.genRow = 0;
    cell.resetOverlapMap(exit, e !== null && Dl[e] ? Dl[e][t] : null);
    if (!queued && cell.ready) fg.stagingCells.push(cell);
  };
  // The far grid sinks its terrain under the near grid's strip along the
  // road (Dl, tile vertices round every node). The nodes taken back (gone:
  // x, z pairs) leave no strip: their vertices are dropped and the nodes
  // kept before the cut mark theirs again (the overlap check goes back
  // there); cells holding a dropped vertex are built again.
  const WR_farForget = (gone, back) => {
    const fg = zl && zl.farGrid;
    if (!fg || !gone.length) return;
    const R = Ml + 1;
    const cells = new Set();
    const drop = (e, t, i, s) => {
      const c = Dl[e] && Dl[e][t];
      if (c && c[i] && i in c && s in c[i]) {
        delete c[i][s];
        cells.add(e + "," + t);
      }
    };
    for (let g = 0; g < gone.length; g += 2) {
      const tx = Math.floor(gone[g] / zt);
      const tz = Math.floor(gone[g + 1] / zt);
      for (let dx = -R; dx <= R + 1; dx++) {
        for (let dz = -R; dz <= R + 1; dz++) {
          const X = (tx + dx) * zt;
          const Z = (tz + dz) * zt;
          const e = Math.floor(X / Mt);
          const t = Math.floor(Z / Mt);
          const i = Math.round((X - e * Mt) / zt);
          const s2 = Math.round((Z - t * Mt) / zt);
          drop(e, t, i, s2);
          if (i === 0) drop(e - 1, t, Dt, s2);
          if (s2 === 0) drop(e, t - 1, i, Dt);
          if (i === 0 && s2 === 0) drop(e - 1, t - 1, Dt, Dt);
        }
      }
    }
    // Cells last touched by a node taken back end on the tail; cells first
    // touched by one have no road now (as after the engine's own reset).
    const T = si.tail;
    const stale = n => !!n && typeof n.i === "number" && n.i > T.i;
    for (const e of Object.keys(kl)) for (const t of Object.keys(kl[e])) if (stale(kl[e][t])) kl[e][t] = T;
    for (const e of Object.keys(Cl)) {
      for (const t of Object.keys(Cl[e])) {
        if (stale(Cl[e][t])) {
          delete Cl[e][t];
          if (kl[e]) delete kl[e][t];
        }
      }
    }
    // A loaded cell (and its wall renderer, which walks the road from them)
    // holding a node taken back holds the tail instead, and is built again:
    // the nodes taken back keep their links, and once the road grows past
    // their indices a walk from one would run off their old end.
    const forced = new Set();
    for (const e of Object.keys(fg.loadedCells)) {
      for (const t of Object.keys(fg.loadedCells[e])) {
        const c = fg.loadedCells[e][t];
        if (!c) continue;
        let hit = false;
        if (stale(c.originNode)) {
          c.originNode = T;
          hit = true;
        }
        if (stale(c.exitNode)) {
          c.exitNode = T;
          hit = true;
        }
        const w = c.farWallRenderer;
        if (w && (stale(w.originNode) || stale(w.entryNode) || stale(w.exitNode))) hit = true;
        if (hit) {
          cells.add(e + "," + t);
          forced.add(e + "," + t);
        }
      }
    }
    if (back && back.next) {
      fg.overlapCheckNode = back.next;
      fg.overlapPrevCheck.x = Math.floor(back.p.x / zt);
      fg.overlapPrevCheck.z = Math.floor(back.p.z / zt);
    }
    for (const key of cells) {
      const [e, t] = key.split(",");
      WR_farStage(fg, fg.loadedCells[e] && fg.loadedCells[e][t], forced.has(key));
    }
  };
  // Build again every loaded far cell that reaches u >= from along the axis
  // (o: { x, z, cx, cz }): a live edit changed the relief there. Returns the
  // number of cells staged.
  const WR_farRegen = (from, o) => {
    try {
      const fg = zl && zl.farGrid;
      if (!fg || !o || !isFinite(from)) return 0;
      let n = 0;
      for (const e of Object.keys(fg.loadedCells)) {
        for (const t of Object.keys(fg.loadedCells[e])) {
          const cell = fg.loadedCells[e][t];
          if (!cell || !cell.originPos) continue;
          let top = -Infinity;
          for (const [ax, az] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const u = (cell.originPos.x + ax * Mt - o.x) * o.cx + (cell.originPos.z + az * Mt - o.z) * o.cz;
            if (u > top) top = u;
          }
          if (top < from) continue;
          const before = fg.stagingCells.length;
          WR_farStage(fg, cell);
          n += fg.stagingCells.length - before;
        }
      }
      return n;
    } catch (wrErr) {
      return 0;
    }
  };
  // After a cut the road and the far grid's overlap check catch up with
  // the car in bursts (WR_burst nodes a frame instead of one) until both
  // reach 1,000 nodes ahead again: the far grid stages no cell while its
  // overlap check is behind.
  let WR_burst = 0;
  const WR_regrow = ml => {
    if (!WR_burst) return;
    if (si.tail.i >= si.vehicleIndex + 1000 && zl && zl.farGrid && zl.farGrid.overlapCheckNode.i >= si.vehicleIndex + 1000) {
      WR_burst = 0;
      return;
    }
    for (let j = 1; j < WR_burst && ml.didExtend && si.tail.i < si.vehicleIndex + mt; j++) {
      ml.extendMidline();
      ml.smoothHeight();
    }
  };
  // The cut itself, at the top of the midline's update: the tail goes back
  // to node k (no further than the floor, never onto a bridge: the facade
  // then asks again further on), the
  // smoothing window and the generator's state follow it as after its own
  // retractions, and the update reports a reset so the road, the scene and
  // both grids handle it. The facade hears the outcome (_retractDone).
  const WR_retractNow = ml => {
    if (!WR_gateC()) return false;
    let wr = null;
    let k = NaN;
    try {
      wr = WR_get();
      if (!wr || typeof wr._retractWant !== "function") return false;
      k = wr._retractWant();
    } catch (wrErr) {
      return false;
    }
    if (!(typeof k === "number" && isFinite(k))) return false;
    try {
      k = Math.floor(k);
      const floor = WR_retractFloor();
      if (k >= si.tail.i) {
        wr._retractDone({ ok: true, k: si.tail.i, floor: floor, cut: 0 });
        return false;
      }
      if (k < floor) {
        wr._retractDone({ ok: false, k: null, floor: floor, cut: 0 });
        return false;
      }
      // Never onto a bridge (the edit was checked for node k exactly).
      let at = si.tail;
      while (at && at.i > k) at = at.prev;
      if (!at || at.bridge || (at.next && at.next.bridge) || at.i !== k) {
        wr._retractDone({ ok: false, k: null, floor: floor, cut: 0, bridge: true });
        return false;
      }
      k = at.i;
      const gone = [];
      const from = si.tail.i;
      while (si.tail.i > k) {
        if (si.tail.prev == null || si.tail.i - si.head.i < ft) break;
        gone.push(si.tail.p.x, si.tail.p.z);
        si.tail = si.tail.prev;
        delete si.tail.next;
        si.tail.next = null;
      }
      if (ml.smoothWindowHead.i > si.tail.i - ft) {
        let j = 0;
        if (ml.smoothWindowHead.i <= si.tail.i) {
          j = Math.max(0, si.tail.i - ml.smoothWindowHead.i);
        } else {
          ml.smoothWindowHead = si.tail;
          ml.smoothWindowHead.p.y += ml.smoothWindowHead.h;
        }
        for (; j <= ft; j++) {
          if (ml.smoothWindowHead.prev) {
            ml.smoothWindowHead = ml.smoothWindowHead.prev;
            ml.smoothWindowHead.p.y += ml.smoothWindowHead.h;
          }
        }
      }
      WR_reseed(ml);
      ml.didExtend = false;
      let back = si.tail;
      for (let j = 0; j < 30 && back.prev; j++) back = back.prev;
      WR_farForget(gone, back.prev ? back.prev : null);
      WR_burst = 8;
      wr._retractDone({ ok: true, k: si.tail.i, floor: floor, cut: from - si.tail.i });
      return true;
    } catch (wrErr) {
      try {
        wr._retractDone({ ok: false, k: null, floor: NaN, cut: 0, error: String(wrErr && wrErr.message) });
      } catch (wrErr2) {}
      return false;
    }
  };
  // Pose { x, z, a } of node 0, or null to keep the engine's own origin.
  const WR_pose0 = () => {
    try {
      const wr = WR_get();
      const p = wr && wr._on && wr._on() && wr._pose0 ? wr._pose0() : null;
      return p && isFinite(p.x) && isFinite(p.z) && isFinite(p.a) ? p : null;
    } catch (wrErr) {
      return null;
    }
  };
  // Terrain profile (seam S4): { heightmap, roadWidth, smoothWindow } that
  // replaces the topography's entry, or the entry itself when no world is
  // active or the profile is incomplete (a NaN height would bury the road).
  // name is the topography's name (road complexity): a world with a relief
  // ladder picks that level's rung.
  const WR_terrain = (topo, name) => {
    if (!WR_on()) return topo;
    try {
      const wr = WR_get();
      const t = wr._terrain ? wr._terrain(name) : null;
      const h = t && t.heightmap;
      if (h && isFinite(h.heightScale) && isFinite(h.heightOffset) && Array.isArray(h.resolutions) && h.resolutions.length > 0 && isFinite(t.roadWidth) && t.roadWidth > 0 && Number.isInteger(t.smoothWindow) && t.smoothWindow > 0) {
        return t;
      }
      if (t) console.warn("WorldRoads: incomplete terrain profile; keeping the topography's terrain");
    } catch (wrErr) {}
    return topo;
  };
  // The Hills scene's height object (seam S4 / worlds A): the engine's own
  // heightmap class built from the (world) terrain profile, then wrapped for
  // a journey's blended relief: the terrain's own calls pass two arguments to
  // getXZ, the road's midline calls a third.
  // Without a world this is exactly new Heightmap(seed, topo.heightmap).
  const WR_heightmap = (seed, terrain, Heightmap) => {
    const hm = new Heightmap(seed, terrain.heightmap);
    WR_blend(hm, seed, terrain, Heightmap);
    return hm;
  };
  // A journey's relief (plan section D, M2): every leg stands on its kind's
  // rung, so the height object holds one engine heightmap per distinct rung
  // (the base one is hm itself) and answers by the axis distance u of
  // (x, z) from node 0: one rung inside a leg, a smoothstep between two in
  // the band at a boundary. The rungs and the bands live on the facade
  // (terrain.journey.live: profiles, names, first, bands) and follow its
  // seed; a live edit may add rungs, so each one's heightmap is built when
  // first asked. Every journey is wrapped (one rung and no band answer the
  // base heightmap itself). Both argument forms blend the same way; the
  // argument count reaches each heightmap unchanged.
  const WR_blend = (hm, seed, terrain, Heightmap) => {
    const j = terrain && terrain.journey;
    if (!WR_on() || !j || !j.live || !Array.isArray(j.live.profiles) || !Array.isArray(j.live.names)) return;
    try {
      const live = j.live;
      const own = { getXZ: hm.getXZ, getXZLayer: hm.getXZLayer };
      const first = live.first;
      const base = live.names[first];
      const maps = [];
      const one = (i, fn, self, args) => {
        if (i === first || live.names[i] === base) return own[fn].apply(self, args);
        let m = maps[i];
        if (!m) m = maps[i] = new Heightmap(seed, live.profiles[i]);
        return m[fn].apply(m, args);
      };
      const at = (fn, self, args) => {
        // The axis starts at node 0, which a journey that opens on a rural
        // leg finds as the engine does (its search sees that leg's relief):
        // until then (live.origin null) the first leg's relief only.
        const o = live.origin;
        if (!o) return one(first, fn, self, args);
        const u = (args[0] - o.x) * o.cx + (args[1] - o.z) * o.cz;
        const bands = live.bands;
        let p = live.first;
        for (let b = 0; b < bands.length; b++) {
          const band = bands[b];
          if (u < band.a) break;
          if (u < band.a + band.len) {
            let t = (u - band.a) / band.len;
            t = t * t * (3 - 2 * t);
            const h0 = one(band.from, fn, self, args);
            return h0 + (one(band.to, fn, self, args) - h0) * t;
          }
          p = band.to;
        }
        return one(p, fn, self, args);
      };
      hm.getXZ = function () {
        return at("getXZ", this, arguments);
      };
      hm.getXZLayer = function () {
        return at("getXZLayer", this, arguments);
      };
    } catch (wrErr) {}
  };
  // Road-aware ground (worlds A): the height the near terrain will have at
  // (x, z), for scenery built before the near grid reaches it. It repeats
  // the near cells' blend (lerpHeight, with the apron patch): held at the
  // road's height over the carriageway, the verge and the apron, then eased
  // up to the terrain over rm metres. node is any node near (x, z); the
  // nearest segment is found from it as the engine does (ii). The terrain
  // is asked in its own two-argument form.
  const WR_groundAt = (x, z, node) => {
    const hm = zl && zl.heightmap;
    if (!hm || typeof hm.getXZ !== "function") return null;
    const terrain = () => hm.getXZ(x, z);
    try {
      if (!node || !node.p || !node.next || !node.next.p) return terrain();
      const l = ii(x, z, node);
      if (!l || !l.n || !l.n.next || !isFinite(l.d) || !isFinite(l.y)) return terrain();
      const h = l.n.h + l.t * (l.n.next.h - l.n.h);
      const gfa = l.n.gfa + l.t * (l.n.next.gfa - l.n.gfa);
      let ga = Math.max(Math.abs(l.g), Math.abs(h)) / 3.6;
      let w = l.w + Ut + ga;
      if (WR_decoC()) {
        w += WR_apron(l);
      }
      const y = l.y - (0.01 + gfa * 0.01);
      ga = 1 - ga * ga;
      const rm = 4 + Math.min(0.75, Math.max(0.4, ga)) * 16;
      if (!(l.d < w + rm)) return terrain();
      if (l.d < w && !l.n.bridge) return y;
      let lt = oi.hockeyLerp(Math.max(0, Math.min(1, (l.d - w) * 2 / rm)));
      const g = terrain();
      if (l.n.bridge && g < 0) {
        lt = g > -y ? Math.max(lt, g / -y) : 1;
      }
      const out = g * lt + y * (1 - lt);
      return isFinite(out) ? out : terrain();
    } catch (wrErr) {
      try {
        return terrain();
      } catch (wrErr2) {
        return null;
      }
    }
  };
  // Scene menu (worlds B): the scene row's entries are world kinds, served by
  // WorldRoads._menu. Without world.js the row offers RURAL only.
  const WR_menu = () => {
    try {
      const wr = WR_get();
      return wr && wr._menu ? wr._menu : null;
    } catch (wrErr) {
      return null;
    }
  };
  const WR_menuKeys = () => {
    try {
      const m = WR_menu();
      const k = m && m.keys();
      if (Array.isArray(k) && k.length > 0) return k;
    } catch (wrErr) {}
    return ["rural"];
  };
  const WR_menuKind = () => {
    try {
      const m = WR_menu();
      const k = m && m.current();
      if (typeof k === "string") return k;
    } catch (wrErr) {}
    return "rural";
  };
  const WR_menuOptions = () => {
    try {
      const m = WR_menu();
      const l = m && m.labels();
      if (Array.isArray(l) && l.length > 0) return l;
    } catch (wrErr) {}
    return ["RURAL"];
  };
  const WR_menuBgs = hills => {
    try {
      const m = WR_menu();
      const b = m && m.bgs(hills);
      if (Array.isArray(b) && b.length > 0) return b;
    } catch (wrErr) {}
    return [hills];
  };
  const WR_levelOptions = (key, own) => {
    try {
      const m = WR_menu();
      const l = m && m.levelLabels(key);
      if (Array.isArray(l) && l.length === own.length) return l;
    } catch (wrErr) {}
    return own;
  };
  const WR_menuSwitch = key => {
    try {
      const m = WR_menu();
      return !!(m && m.switchTo(key));
    } catch (wrErr) {
      return false;
    }
  };
  const WR_menuReload = () => {
    try {
      const m = WR_menu();
      if (m) {
        m.reload();
        return;
      }
    } catch (wrErr) {}
    window.location.reload();
  };
  // Lane stamps (seam S3). True when the world stamps every node's lanes
  // itself, so a LaneRoads change must leave the road alone. Constant for a
  // session.
  const WR_lanes = () => {
    if (!WR_on()) return false;
    try {
      const wr = WR_get();
      return !!(wr._lanes && wr._lanes());
    } catch (wrErr) {
      return false;
    }
  };
  // Cached WR_on() for hot paths (terrain vertices, walls). Constant for a page.
  let WR_onCache = null;
  const WR_onC = () => (WR_onCache === null ? (WR_onCache = WR_on()) : WR_onCache);
  // Traffic hand (worlds-plan WP11): 1 left-hand traffic (the engine's own,
  // always on the rural road), -1 right-hand. Lane stamps measure positions
  // toward the ego's side of the road; the sites that turn them into the node
  // normal's direction (autopilot line, lane markings, warning signs, metrics)
  // multiply by this. Constant for a page.
  let WR_handCache = 0;
  const WR_hand = () => {
    if (WR_handCache === 0) {
      let h = 1;
      try {
        const wr = WR_get();
        if (WR_onC() && wr._hand && wr._hand() === -1) h = -1;
      } catch (wrErr) {}
      WR_handCache = h;
    }
    return WR_handCache;
  };
  // Warning signs stand on the near side of the road (the driver's left in
  // left-hand traffic): in right-hand traffic, mirror the spot the engine
  // chose across the node's centre point.
  const WR_mirrorSign = (pos, node) => {
    if (WR_hand() !== -1 || !pos || !node || !node.p) return;
    pos.x = 2 * node.p.x - pos.x;
    pos.z = 2 * node.p.z - pos.z;
  };
  // Decoration (seam S5): true when the world has a decoration table, so the
  // gates below run. Constant for a page; false on the rural road.
  let WR_decoCache = null;
  const WR_decoC = () => {
    if (WR_decoCache === null) {
      WR_decoCache = false;
      if (WR_onC()) {
        try {
          const wr = WR_get();
          WR_decoCache = !!(wr._deco && wr._deco());
        } catch (wrErr) {}
      }
    }
    return WR_decoCache;
  };
  // Replace the LaneRoads stamp of a new node with the world's stamp for its
  // index: the lane fields, the half-width w (computed as laneRestampAhead
  // does) and the speed limit vmax in m/s. A missing or unusable stamp keeps
  // the LaneRoads stamp, so a bad table never leaves a node without a width.
  // Then the node's decoration (seam S5), which needs the final width.
  let WR_stampWarned = false;
  const WR_stampLanes = (wr, node) => {
    const s = wr._stamp ? wr._stamp(node.i) : null;
    if (!s) return;
    if (!(isFinite(s.laneTotal) && s.laneTotal >= 1 && isFinite(s.laneWidth) && s.laneWidth > 0 && isFinite(s.laneDivRatio) && isFinite(s.laneEgoRatio))) {
      if (!WR_stampWarned) {
        WR_stampWarned = true;
        console.warn("WorldRoads: unusable lane stamp for node " + node.i + "; keeping the LaneRoads lanes");
      }
      return;
    }
    node.laneTotal = s.laneTotal;
    node.laneDivRatio = s.laneDivRatio;
    node.laneEgoRatio = s.laneEgoRatio;
    node.laneWidth = s.laneWidth;
    node.laneIsDefault = false;
    node.w = node.laneTotal * node.laneWidth / 2;
    if (typeof s.vmax === "number" && isFinite(s.vmax) && s.vmax > 0) node.vmax = s.vmax;
  };
  const WR_stamp = node => {
    if (!WR_on()) return;
    try {
      WR_stampLanes(WR_get(), node);
    } catch (wrErr) {}
    if (!WR_decoC()) return;
    try {
      // A shared frozen profile, or null where the engine decorates as usual.
      node.wrDeco = WR_get()._decoNode(node) || null;
    } catch (wrErr) {
      node.wrDeco = null;
    }
    try {
      // Flat ground beyond the verge under the street kit's pavement (WP8)
      // or the highway kit's cross-section (WP10).
      const ap = WR_get()._apron ? WR_get()._apron(node.i, node.w) : 0;
      node.wrApron = typeof ap === "number" && isFinite(ap) && ap > 0 ? Math.min(ap, 20) : 0;
    } catch (wrErr) {
      node.wrApron = 0;
    }
    try {
      // The highway kit's guardrail (driver's left) and median barrier
      // (right) stop the car as the engine's own walls do (WP10). Set before
      // the engine's wall generators run, which then leave the node alone.
      const wl = WR_get()._walls ? WR_get()._walls(node.i, node.w) : null;
      if (wl) {
        if (typeof wl.left === "number" && isFinite(wl.left) && wl.left > node.w) node.lWallDist = wl.left;
        if (typeof wl.right === "number" && isFinite(wl.right) && wl.right > node.w) node.rWallDist = wl.right;
      }
    } catch (wrErr) {}
  };
  // Apron (WP8) at a road projection l (node l.n, fraction l.t to the next
  // node): metres added to the flat strip of the terrain. 0 on the rural road.
  const WR_apron = l => {
    if (!WR_decoC()) return 0;
    const a = l.n;
    const b = a && a.next;
    const wa = a && a.wrApron > 0 ? a.wrApron : 0;
    const wb = b && b.wrApron > 0 ? b.wrApron : 0;
    return wa === wb ? wa : wa + l.t * (wb - wa);
  };
  // --- Decoration gates (seam S5). Each returns the native answer on the
  // rural road and in a world without a decoration table. ---
  // Road walls, fences, guardrails, caps and end markers allowed at a node.
  const WR_wallsAt = node => !(WR_decoC() && node && node.wrDeco && node.wrDeco.walls === false);
  // Vegetation edgeDist metres outside the carriageway of the segment that
  // starts at node: 0 none, 1 grass only, 3 grass and trees.
  const WR_vegLevel = (node, edgeDist) => {
    const d = node && node.wrDeco;
    if (!d) return 3;
    return edgeDist < d.grass ? 0 : edgeDist < d.trees ? 1 : 3;
  };
  // Edge distance of world (x, z) for a decoration gate. edgeDist is the
  // engine's (ii: from the segment whose node normal lines bracket the
  // point). Inside a tight turn those lines cross a few metres from the road,
  // and past the crossing the bracketing segment need not be the nearest, so
  // ii can overstate the distance (by about a metre 12 m inside an 80° turn in
  // two nodes). The chords of the two segments either side are checked too; a
  // chord lies inside the curve, so this only ever makes a gate stricter.
  const WR_edgeNear = (node, edgeDist, x, z) => {
    let e = edgeDist;
    let a = node;
    for (let k = 0; k < 2 && a.prev; k++) a = a.prev;
    for (let k = 0; k < 5 && a && a.next; k++, a = a.next) {
      const b = a.next;
      const dx = b.p.x - a.p.x;
      const dz = b.p.z - a.p.z;
      const len2 = dx * dx + dz * dz;
      if (!(len2 > 0)) continue;
      let u = ((x - a.p.x) * dx + (z - a.p.z) * dz) / len2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const d = Math.hypot(a.p.x + u * dx - x, a.p.z + u * dz - z) - (a.w + u * (b.w - a.w));
      if (d < e) e = d;
    }
    return e;
  };
  // Record the vegetation level of near-terrain vertex t (row * res1 + col,
  // as heights and treeMask; at world x, z) on its cell, for the grass
  // placer. A grass blade or bush lands up to half a metre from its vertex on
  // each axis (Ao), so the vertex must be that much farther out for the blade
  // to stay outside the grass band, and a vertex that close to a zone line
  // (the normal line of the node where a zone starts) takes the stricter zone.
  const WR_GRASS_JITTER = Math.SQRT1_2;
  const WR_ahead = (node, x, z) => node.n.z * (x - node.p.x) - node.n.x * (z - node.p.z);
  const WR_vegOf = (d, edge) => (!d ? 3 : d.grass > 0 && edge < d.grass + WR_GRASS_JITTER ? 0 : edge < d.trees ? 1 : 3);
  // A suburban world's cul-de-sacs (WP18): paving at world (x, z), within a
  // blade's reach, where no grass grows. The facade says once whether its
  // world has any (_paves); the others never pay for the call.
  let WR_pavedFn;
  const WR_pavedAt = (x, z) => {
    if (WR_pavedFn === undefined) {
      try {
        const w = WR_get();
        WR_pavedFn = w && typeof w._pavedAt === "function" && typeof w._paves === "function" && w._paves() === true ? w._pavedAt : null;
      } catch (wrErr) {
        WR_pavedFn = null;
      }
    }
    if (!WR_pavedFn) return false;
    try {
      return WR_pavedFn(x, z) === true;
    } catch (wrErr) {
      return false;
    }
  };
  const WR_vegNear = (cell, t, node, edgeDist, x, z) => {
    const size = cell.res1 * cell.res1;
    if (!cell.wrVeg || cell.wrVeg.length !== size) cell.wrVeg = new Uint8Array(size);
    if (!node) {
      cell.wrVeg[t] = 3;
      return;
    }
    const d = node.wrDeco;
    const dPrev = node.prev ? node.prev.wrDeco : d;
    const dNext = node.next ? node.next.wrDeco : d;
    if (!d && !dPrev && !dNext) {
      cell.wrVeg[t] = 3;
      return;
    }
    const edge = WR_edgeNear(node, edgeDist, x, z);
    let level = WR_vegOf(d, edge);
    if (dPrev !== d && WR_ahead(node, x, z) < WR_GRASS_JITTER) level = Math.min(level, WR_vegOf(dPrev, edge));
    if (dNext !== d && WR_ahead(node.next, x, z) > -WR_GRASS_JITTER) level = Math.min(level, WR_vegOf(dNext, edge));
    if (level > 0 && WR_pavedAt(x, z)) level = 0;
    cell.wrVeg[t] = level;
  };
  // A suburban or urban world's building stands at world (x, z) (WP18,
  // WP19): no tree there.
  const WR_builtAt = (x, z) => {
    try {
      const w = WR_get();
      return !!w && typeof w._builtAt === "function" && w._builtAt(x, z) === true;
    } catch (wrErr) {
      return false;
    }
  };
  // A near tree at world (x, z), edgeDist outside the carriageway by ii.
  const WR_nearTreeOk = (node, edgeDist, x, z) => (!(node && node.wrDeco) || WR_vegLevel(node, WR_edgeNear(node, edgeDist, x, z)) === 3) && !WR_builtAt(x, z);
  // Trees and field walls cleared at world (x, z), beyond the near terrain.
  const WR_clearAt = (x, z) => {
    try {
      return WR_get()._clearAt(x, z) === true;
    } catch (wrErr) {
      return false;
    }
  };
  // A roadside object (engine type name) at node index k: warning signs
  // follow the zone's signs flag; wall caps and verge (wall-end) markers its
  // walls flag; anything else (bridge supports) stays.
  const WR_objectOk = (type, k) => {
    if (type !== "WarningSign" && type !== "WallCap" && type !== "VergeMarker") return true;
    let d = null;
    try {
      d = WR_get()._decoAt(k);
    } catch (wrErr) {
      return true;
    }
    if (!d) return true;
    return type === "WarningSign" ? d.signs !== false : d.walls !== false;
  };
  // Trim a road wall segment (startNode .. endNode, both drawn) to the nodes
  // whose zone allows walls: the first allowed run from its start. A segment
  // that loses an end is a copy, so the generator's own record (which a later
  // contiguous segment updates) is untouched. Null when nothing is left.
  const WR_wallSeg = e => {
    if (!WR_decoC()) return e;
    let s = e.startNode;
    const end = e.endNode;
    while (s && s.i < end.i && !WR_wallsAt(s)) s = s.next;
    if (!s || s.i >= end.i) return null;
    let t = s;
    while (t.i < end.i && t.next && WR_wallsAt(t.next)) t = t.next;
    if (t.i - s.i < 1) return null;
    if (s === e.startNode && t === end) return e;
    const c = new e.constructor(s, t, e.type, e.distance);
    c.contiguousStart = s === e.startNode && e.contiguousStart;
    return c;
  };
  // Collision distance of a road wall at a node: in a guided world never
  // inside the node's carriageway plus verge, wherever the segment's own
  // distance came from (the rule laneRestampAhead applies on the rural road).
  const WR_wallMag = (node, dist) => (WR_onC() ? Math.max(dist, node.w + Ut) : dist);
  // Autopilot speed limit at the car (m/s): the lowest per-node vmax over the
  // next WR_VMAX_NODES nodes, each raised by the distance from the car (x, z)
  // left to brake for it at WR_VMAX_DECEL (v^2 = vmax^2 + 2 a d). A node's
  // limit holds from that node on, so the one the car is past (the vehicle
  // node) applies now. Infinity when nothing ahead has a limit, and always on
  // the rural road. While the limit binds, the autopilot brakes with
  // WR_VMAX_BRAKE per unit of relative overspeed (the native gain is 1, which
  // needs ~15% overspeed to follow a 2 m/s^2 curve).
  const WR_VMAX_DECEL = 2;
  const WR_VMAX_NODES = 40;
  const WR_VMAX_BRAKE = 8;
  // Share of the limit below it over which the throttle fades out while the
  // autopilot holds a limit (native: 20% of its target).
  const WR_VMAX_HOLD = 0.02;
  const WR_vmaxAhead = (node, x, z) => {
    if (!node || !WR_on()) return Infinity;
    let lim = Infinity;
    let d = 0;
    for (let j = 0; j < WR_VMAX_NODES && node; j++) {
      if (node.vmax > 0) {
        const v = Math.sqrt(node.vmax * node.vmax + 2 * WR_VMAX_DECEL * d);
        if (v < lim) lim = v;
      }
      const nx = node.next;
      if (!nx) break;
      const ex = nx.p.x - node.p.x;
      const ez = nx.p.z - node.p.z;
      const len = Math.sqrt(ex * ex + ez * ez);
      // First edge: only what is left of it in front of the car.
      d += j === 0 && len > 0 ? Math.max(0, len - Math.max(0, ((x - node.p.x) * ex + (z - node.p.z) * ez) / len)) : len;
      node = nx;
    }
    return lim;
  };
  // Autopilot cruise speed on a straight (m/s). The engine cruises at a share
  // of the vehicle's top speed (native: topSpeed * 0.6 in a lane, 0.8 on the
  // centre line), 97 km/h for the Roadster. Where a guided world sets a limit
  // at the car's node, the straight-road target is raised to 10% over it (up
  // to 95% of the top speed), so on a straight the limit binds and the car
  // holds it (WR_vmaxAhead, WR_VMAX_HOLD): a highway is driven at 130 km/h.
  // Bends still slow it as before. Rural: the native speed.
  const WR_cruiseTop = (native, node, topSpeed) => {
    if (!WR_onC() || !node || !(node.vmax > 0)) return native;
    return Math.max(native, Math.min(node.vmax * 1.1, topSpeed * 0.95));
  };
  const laneNextWidth = prevW => {`,
  'WorldRoads helpers',
);

// --- Patch (seam S1, open): in a guided world skip the native steering
// decision: heightmap contour following, slope limits, the pull back to the
// start heading, the turn trackers that retract the tail, and bridging. The
// feelers above this point still run, so gradLat / gradLon stay meaningful. ---
src = replaceOnce(
  src,
  `      cl.gradLon /= dl;
      cl.bT = 0;
      if (cl.feelDif !== 0) {`,
  `      cl.gradLon /= dl;
      cl.bT = 0;
      if (!WR_gate(this)) {
      if (cl.feelDif !== 0) {`,
  'WorldRoads guided steer (open)',
);

// --- Patch (seam S1, close): take the steer from the world instead. The
// common tail below turns it into a node exactly as it does for a native
// steer, so every node invariant (a, da, t, c, n) holds by construction. ---
src = replaceOnce(
  src,
  `      if (this.isStraight) {
        cl.bT = 0;
      }
      this.prevT = cl.bT;`,
  `      if (this.isStraight) {
        cl.bT = 0;
      }
      } else {
        cl.bT = WR_steer(si.tail.i);
      }
      this.prevT = cl.bT;`,
  'WorldRoads guided steer (close)',
);

// --- Patch (seam S2): node 0 sits at the world's origin. This also bypasses
// the native search loop, which never terminates on terrain below 20 m. ---
src = replaceOnce(
  src,
  `    getOriginPose(e = 0) {
      let t = new window.alea(Ze);`,
  `    getOriginPose(e = 0) {
      const wrPose = WR_pose0();
      if (wrPose) {
        this.vehicleOrigin.set(wrPose.x, this.getHeightAt(wrPose.x, wrPose.z), wrPose.z);
        return this.vehicleOrigin;
      }
      let t = new window.alea(Ze);`,
  'WorldRoads origin',
);

// --- Patch (seam S2): the midline names its seed before the first steer, so
// a synthetic world (highway) lays its road out from the scene seed. ---
src = replaceOnce(
  src,
  `    reset(e, t) {
      this.revert();
      laneSync();
      this.rand = new window.alea(e);`,
  `    reset(e, t) {
      this.revert();
      laneSync();
      this.rand = new window.alea(e);
      WR_begin(e, jh.initialNode, t);`,
  'WorldRoads begin',
);

// --- Patch (plan section D, live journey edits): the midline takes its
// road back when the facade asks (WR_retractNow) and catches up in bursts
// after it (WR_regrow). Identity off a journey. ---
src = replaceOnce(
  src,
  `    update() {
      if (si.tail.i < si.vehicleIndex + mt) {
        this.extendMidline();
        this.smoothHeight();
      } else if (si.tail.i - si.head.i > mt) {`,
  `    update() {
      if (WR_retractNow(this)) {
        return false;
      }
      if (si.tail.i < si.vehicleIndex + mt) {
        this.extendMidline();
        this.smoothHeight();
        WR_regrow(this);
      } else if (si.tail.i - si.head.i > mt) {`,
  'WorldRoads journey retract',
);

// The far grid's overlap check catches up in the same bursts.
src = replaceOnce(
  src,
  `      } else if (this.overlapCheckNode.i < si.vehicleIndex + 1000) {
        this.updateOverlapMap();
      } else if (this.preStagedCells.length) {`,
  `      } else if (this.overlapCheckNode.i < si.vehicleIndex + 1000) {
        for (let wrJ = 0; wrJ < (WR_burst || 1); wrJ++) {
          if (wrJ > 0 && !(this.overlapCheckNode.next && this.overlapCheckNode.i < si.vehicleIndex + 1000)) break;
          this.updateOverlapMap();
        }
      } else if (this.preStagedCells.length) {`,
  'WorldRoads journey retract overlap',
);

// --- Patch (plan section D, T2, seam G2): in a journey with native rural
// legs the generator never retracts its tail below the start of its own
// stretch (WR_floor), so a rural leg never eats into the guided leg before
// it. -Infinity everywhere else: the native retraction is unchanged. ---
src = replaceOnce(
  src,
  `          pl.resetIndex = si.tail.i - pl.revertDistance;`,
  `          pl.resetIndex = Math.max(si.tail.i - pl.revertDistance, WR_floor());`,
  'WorldRoads journey retraction floor',
);

// --- Patch (plan section D, T2): a journey's bridges read node heights
// before smoothing (WR_rawY, WR_rawD2), the same in a load and in a drive.
// Unchanged on every other road. ---
src = replaceOnce(
  src,
  `            this.bridge.landing.y = (this.bridge.spawnNode.p.y + this.bridge.landing.y) / 2;`,
  `            this.bridge.landing.y = (WR_rawY(this.bridge.spawnNode, this) + this.bridge.landing.y) / 2;`,
  'WorldRoads journey bridge height',
);
src = replaceOnce(
  src,
  `      let s = this.bridge.spawnNode.p.distanceToSquared(this.bridge.landing);`,
  `      let s = WR_rawD2(this.bridge.spawnNode, this, this.bridge.landing);`,
  'WorldRoads journey bridge start distance',
);
src = replaceOnce(
  src,
  `      for (let r = 0; r < 20 && i.prev && !(Math.abs(i.p.y - this.bridge.landing.y) > 2); r++) {
        e = i.p.distanceToSquared(this.bridge.landing);`,
  `      for (let r = 0; r < 20 && i.prev && !(Math.abs(WR_rawY(i, this) - this.bridge.landing.y) > 2); r++) {
        e = WR_rawD2(i, this, this.bridge.landing);`,
  'WorldRoads journey bridge start search',
);

// --- Patch (plan section D, T2, seam G3): the loader's "bad seed" restart
// (a new start heading, the road from node 0 again) is off in a journey
// with native rural legs: node 0's heading is the journey's axis, and the
// journey steers a stalled rural stretch back to it instead. ---
src = replaceOnce(
  src,
  `          if (this.antiTargetRevert == 320 || this.generationResets > this.maxResets || si.tail.prev == null) {`,
  `          if (!WR_gateC() && (this.antiTargetRevert == 320 || this.generationResets > this.maxResets || si.tail.prev == null)) {`,
  'WorldRoads journey loader restart',
);

// --- Patch (seam S2): node 0 takes the world's initial heading. ---
src = replaceOnce(
  src,
  `        a: Math.PI / 2,
        da: 0,
        t: 0,`,
  `        a: WR_pose0() ? WR_pose0().a : Math.PI / 2,
        da: 0,
        t: 0,`,
  'WorldRoads initial heading',
);

// The heightmap's constructor caches cell (0, 0) without an access record, so
// once its cache overflows, clearCache reads cacheAccess['0'] and throws. The
// rural road (and every world near the origin) visits cell 0 first and never
// sees it; a test world posed far away (&worldPose=) does. The guard is a
// no-op on every path that did not throw before.
src = replaceOnce(
  src,
  `        for (vi.ox in this.cache) {
          for (vi.oz in this.cache[vi.ox]) {`,
  `        for (vi.ox in this.cache) {
          if (!this.cacheAccess[vi.ox]) {
            this.cacheAccess[vi.ox] = {};
          }
          for (vi.oz in this.cache[vi.ox]) {`,
  'Heightmap cache access guard',
);

// --- Patch (seam S3): a world with a lane table stamps the head node... ---
src = replaceOnce(
  src,
  `      laneStampNode(si.head);
      si.tail = si.head;`,
  `      laneStampNode(si.head);
      WR_stamp(si.head);
      si.tail = si.head;`,
  'WorldRoads head stamp',
);

// --- Patch (seam S3): ...and every new node, right after the LaneRoads stamp
// and before anything reads its width. ---
src = replaceOnce(
  src,
  `      laneStampNode(i);
      if (this.bridging || this.isStraight && i.p.y <= 2) {`,
  `      laneStampNode(i);
      WR_stamp(i);
      if (this.bridging || this.isStraight && i.p.y <= 2) {`,
  'WorldRoads node stamp',
);

// --- Patch (seam S3): a LaneRoads change restamps the road ahead of the car;
// in a world that stamps its own lanes it must not, so the world's layout
// (a taper included) survives any lane-config change. ---
src = replaceOnce(
  src,
  `  const laneRestampAhead = () => {
    if (typeof si === "undefined" || !si || !si.vehicleNode) return;`,
  `  const laneRestampAhead = () => {
    if (typeof si === "undefined" || !si || !si.vehicleNode) return;
    if (WR_lanes()) return;`,
  'WorldRoads lane lock',
);

// --- Patch (seam S3): ...and the stored LaneRoads intent does not reach the
// engine at all there. laneSync resolves the topography's single carriageway
// instead, so the global half-width Yt (drystone walls and wall caps, bridge
// supports) is the same whatever layout the panel or API has stored. ---
src = replaceOnce(
  src,
  `      cfg = (typeof window !== "undefined" && window.LaneRoads) ? window.LaneRoads.get() : null;
    } catch (laneCfgErr) { cfg = null; }`,
  `      cfg = (typeof window !== "undefined" && window.LaneRoads) ? window.LaneRoads.get() : null;
    } catch (laneCfgErr) { cfg = null; }
    if (WR_lanes()) cfg = null;`,
  'WorldRoads lane intent ignored',
);

// --- Patch (seam S3): the autopilot keeps to the world's per-node speed
// limit (vmax), braking ahead of a lower one. The curvature target lets the
// car run up to 1.5x over before braking on a straight, then brakes in
// proportion to the overspeed; for a limit, braking starts 1% over it and
// is firm enough to follow the WR_VMAX_DECEL curve. Rural: WR_vmaxAhead is
// Infinity, nothing changes. ---
src = replaceOnce(
  src,
  `      this.targetSpeed = this.lookahead;
      if (Ae.speed > this.targetSpeed) {`,
  `      this.targetSpeed = this.lookahead;
      const wrVmax = WR_vmaxAhead(si.vehicleNode, Ae.position.x, Ae.position.z);
      const wrVmaxBound = wrVmax < this.targetSpeed;
      if (wrVmaxBound) this.targetSpeed = wrVmax;
      if (Ae.speed > this.targetSpeed) {`,
  'WorldRoads autopilot speed limit',
);
src = replaceOnce(
  src,
  `        this.brakeFactor = 1 + this.bendinessMax * 3;`,
  `        if (wrVmaxBound) this.brakeThreshold = Math.min(this.brakeThreshold, 1.01);
        this.brakeFactor = 1 + this.bendinessMax * 3;`,
  'WorldRoads autopilot limit braking',
);
src = replaceOnce(
  src,
  `          this.inputs.brake *= this.brakeFactor;`,
  `          this.inputs.brake *= this.brakeFactor;
          if (wrVmaxBound) this.inputs.brake = Math.max(this.inputs.brake, (Ae.speed / this.targetSpeed - 1) * WR_VMAX_BRAKE);`,
  'WorldRoads autopilot limit brake gain',
);
// The native throttle fades out over the last 20% below the target, so the
// car settles well short of it (114 km/h for a 130 km/h target). Held at a
// limit, it fades over the last WR_VMAX_HOLD instead: the car cruises within
// about 2% of the limit.
src = replaceOnce(
  src,
  `          this.inputs.accel = Ae.metrics.accel * (1 - Math.max(0.1, (Ae.speed - this.targetSpeed * 0.8) / (this.targetSpeed * 0.2)));`,
  `          this.inputs.accel = Ae.metrics.accel * (1 - Math.max(0.1, (Ae.speed - this.targetSpeed * 0.8) / (this.targetSpeed * 0.2)));
          if (wrVmaxBound) this.inputs.accel = Ae.metrics.accel * Math.min(1, Math.max(0.1, (this.targetSpeed - Ae.speed) / (this.targetSpeed * WR_VMAX_HOLD)));`,
  'WorldRoads autopilot limit hold',
);

// --- Patch (seam S4): in a guided world the Hills scene builds its heightmap,
// road smoothing and road width from the world's terrain profile instead of
// the topography's (no water, sea walls or bridges; grades under 8%). The
// heightmap is a pure function of (seed, parameters), so swapping parameters
// is all the wrapper needs today. The Planet scene keeps its own terrain. A
// journey's heightmap is also wrapped to blend its legs' relief (WR_blend). ---
src = replaceOnce(
  src,
  `      this.heightmap = new wi(e, Vs.topography[s].heightmap);
      bt(Vs.topography[s].smoothWindow);
      Vt(Vs.topography[s].roadWidth);`,
  `      const wrTerrain = WR_terrain(Vs.topography[s], s);
      this.heightmap = WR_heightmap(e, wrTerrain, wi);
      bt(wrTerrain.smoothWindow);
      Vt(wrTerrain.roadWidth);`,
  'WorldRoads terrain',
);

// --- Patch (worlds A): the world's ground height under a point (camera
// floor, signs, traffic) asks the heightmap with two arguments, the terrain's
// own form, where it used to pass an undefined third and so got the road's
// form, which a wrapped heightmap may answer differently. With a plain
// heightmap both forms are the same number (getXZ treats a missing depth as
// its own). ---
src = replaceOnce(
  src,
  `    getHeight(e, t, i) {
      let s = this.nearGrid.testHeight(e.x, e.z);
      return s || this.heightmap.getXZ(e.x, e.z, i);
    }`,
  `    getHeight(e, t, i) {
      let s = this.nearGrid.testHeight(e.x, e.z);
      return s || (i === undefined ? this.heightmap.getXZ(e.x, e.z) : this.heightmap.getXZ(e.x, e.z, i));
    }`,
  'WorldRoads ground height uses the terrain form',
);

// --- Patch (seam S6): saved progress is keyed per world. Without this a
// guided drive saves under the rural key and the next rural load on that seed
// resumes mid-road (Appendix E.10). Rural keys are unchanged. ---
src = replaceOnce(
  src,
  `    getConfigKey() {
      return this.value.seed + "_" + this.value.sceneName + "_" + this.value.topography;
    }`,
  `    getConfigKey() {
      return this.value.seed + "_" + this.value.sceneName + "_" + this.value.topography + WR_suffix();
    }`,
  'WorldRoads progress key',
);

// --- Patch (seam S6): fastest-mile records are per topography and assume the
// native road. A guided world neither breaks personal records nor submits to
// the leaderboard. ---
src = replaceOnce(
  src,
  `    checkRecordBreak(e, t, i) {
      return !(e < 1) &&`,
  `    checkRecordBreak(e, t, i) {
      return !WR_on() && !(e < 1) &&`,
  'WorldRoads record gate',
);
src = replaceOnce(
  src,
  `    submitRecord(e, t, i, s, n = "Anonymous") {
      if (Wh.value) {`,
  `    submitRecord(e, t, i, s, n = "Anonymous") {
      if (Wh.value && !WR_on()) {`,
  'WorldRoads leaderboard gate',
);

// --- Patch (seam S7): follow the drive every frame, beside the traffic tick
// (inside the same try / catch as the rest of the update). ---
src = replaceOnce(
  src,
  `        trafficTick(e, this.vehicleController);`,
  `        trafficTick(e, this.vehicleController);
        WR_tick(e);`,
  'WorldRoads tick',
);

// --- Patch (seam S7): the road is being regenerated (seed, topography or
// scene change); the facade re-attaches when the car is placed again. ---
src = replaceOnce(
  src,
  `    pregenerate() {
      d.set(true);`,
  `    pregenerate() {
      d.set(true);
      WR_reset();`,
  'WorldRoads reset',
);

// ---------------------------------------------------------------------------
// Seam S5: roadside decoration. A world with a decoration table (WorldRoads
// _deco) marks every node with its zone's profile (node.wrDeco, set in
// WR_stamp); the gates below drop the engine's walls, warning signs, grass,
// bushes, trees and field walls where the profile clears them. Without a
// table every gate returns the native answer. The wall-distance patches
// (drystone from the node's width, collision never inside the carriageway)
// apply in every guided world: with lane stamps the global half-width Yt is
// not the road's.
// ---------------------------------------------------------------------------

// --- Patch (S5): warning signs (turn, gradient, chevrons), wall caps and
// verge markers are refused at a node whose zone clears them. Callers already
// handle an undefined result (the not-yet-loaded path returns it too). ---
src = replaceOnce(
  src,
  `    addObject(e, t, i, s, n = null) {
      if (!(e in $n)) {`,
  `    addObject(e, t, i, s, n = null) {
      if (WR_decoC() && !WR_objectOk(e, s)) {
        return;
      }
      if (!(e in $n)) {`,
  'WorldRoads roadside objects',
);

// --- Patch (S5): road walls, fences and guardrails (Hills wall controller).
// A segment is trimmed to the nodes whose zone allows walls, and in a guided
// world its collision distance at each node is at least that node's
// half-width plus verge (a segment's distance comes from one node). ---
src = replaceOnce(
  src,
  `      this.addRightSegment(this.drystoneGenerator.generateRight(this.genNodeRight));
      this.addRightSegment(this.barrierGenerator.generateRight(this.genNodeRight));
    }
    addRightSegment(e) {
      if (!e) {
        return;
      }
      let t = e.startNode;
      while (t.i < e.endNode.i) {
        if (!t.rWallDist || t.rWallDist > e.distance) {
          t.rWallDist = e.distance;
          t.wallSide = -1;
        }
        t = t.next;
      }
      this.segments.push(e);
    }
    addLeftSegment(e) {
      if (!e) {
        return;
      }
      let t = e.startNode;
      while (t.i < e.endNode.i) {
        if (!t.lWallDist || t.lWallDist > -e.distance) {
          t.lWallDist = -e.distance;
          t.wallSide = 1;
        }
        t = t.next;
      }
      this.segments.push(e);
    }`,
  `      this.addRightSegment(this.drystoneGenerator.generateRight(this.genNodeRight));
      this.addRightSegment(this.barrierGenerator.generateRight(this.genNodeRight));
    }
    addRightSegment(e) {
      if (!e) {
        return;
      }
      e = WR_wallSeg(e);
      if (!e) {
        return;
      }
      let t = e.startNode;
      while (t.i < e.endNode.i) {
        const wrDist = WR_wallMag(t, e.distance);
        if (!t.rWallDist || t.rWallDist > wrDist) {
          t.rWallDist = wrDist;
          t.wallSide = -1;
        }
        t = t.next;
      }
      this.segments.push(e);
    }
    addLeftSegment(e) {
      if (!e) {
        return;
      }
      e = WR_wallSeg(e);
      if (!e) {
        return;
      }
      let t = e.startNode;
      while (t.i < e.endNode.i) {
        const wrDist = WR_wallMag(t, -e.distance);
        if (!t.lWallDist || t.lWallDist > wrDist) {
          t.lWallDist = wrDist;
          t.wallSide = 1;
        }
        t = t.next;
      }
      this.segments.push(e);
    }`,
  'WorldRoads road walls',
);

// --- Patch (S5): a drystone wall stands one metre outside the node's own
// carriageway in a guided world (the global Yt is the topography's
// half-width there, not a stamped road's). ---
src = replaceOnce(
  src,
  `    getDistFromGradient(e) {
      return Yt + 1;
    }`,
  `    getDistFromGradient(e) {
      return (WR_onC() && this.drawNode ? this.drawNode.w : Yt) + 1;
    }`,
  'WorldRoads drystone distance',
);
src = replaceOnce(
  src,
  `          this.p.x += e.n.x * (Yt + 1.1) * this.side;
          this.p.z += e.n.z * (Yt + 1.1) * this.side;`,
  `          this.p.x += e.n.x * ((WR_onC() ? e.w : Yt) + 1.1) * this.side;
          this.p.z += e.n.z * ((WR_onC() ? e.w : Yt) + 1.1) * this.side;`,
  'WorldRoads drystone cap distance',
);

// --- Patch (S5): a field wall that reaches the road ends at the node's own
// edge in a guided world (Lo is fixed at Yt + 1.25 when the module loads). ---
src = replaceOnce(
  src,
  `                Po.d = Lo + 0.1;
                Po.na.set(`,
  `                Po.d = (WR_onC() ? Po.rd.n.w + 1.25 : Lo) + 0.1;
                Po.na.set(`,
  'WorldRoads field wall end',
);

// --- Patch (S5): the drystone runs between field walls that meet the road
// are marked on the nodes (dswl / dswr, and dsel / dser at a lone end), and
// the drystone generator builds from those marks. A zone without walls gets
// no marks; in a guided world the mark sits at the node's own edge. ---
src = replaceOnce(
  src,
  `            while (Po.curNode.i <= Po.target.i) {
              Po.curNode.dswl = Lo;
              Po.curNode = Po.curNode.next;
            }
          } else if (!Po.curNode.prev?.dswl) {
            Po.curNode.dsel = true;
          }`,
  `            while (Po.curNode.i <= Po.target.i) {
              if (WR_wallsAt(Po.curNode)) Po.curNode.dswl = WR_onC() ? Po.curNode.w + 1.25 : Lo;
              Po.curNode = Po.curNode.next;
            }
          } else if (!Po.curNode.prev?.dswl && WR_wallsAt(Po.curNode)) {
            Po.curNode.dsel = true;
          }`,
  'WorldRoads drystone marks (left)',
);
src = replaceOnce(
  src,
  `            while (Po.curNode.i <= Po.target.i) {
              Po.curNode.dswr = -Lo;
              Po.curNode = Po.curNode.next;
            }
          } else if (!Po.curNode.prev?.dswr) {
            Po.curNode.dser = true;
          }`,
  `            while (Po.curNode.i <= Po.target.i) {
              if (WR_wallsAt(Po.curNode)) Po.curNode.dswr = WR_onC() ? -(Po.curNode.w + 1.25) : -Lo;
              Po.curNode = Po.curNode.next;
            }
          } else if (!Po.curNode.prev?.dswr && WR_wallsAt(Po.curNode)) {
            Po.curNode.dser = true;
          }`,
  'WorldRoads drystone marks (right)',
);

// --- Patch (S5): near terrain cells record, per vertex, what may grow there
// (0 nothing, 1 grass, 3 everything) from the node it projects onto and its
// distance outside the carriageway, computed here anyway. ---
src = replaceOnce(
  src,
  `        this.heights[t] = s;
        this.roadProx[t] = i;
        this.treeMask[t] = 0;`,
  `        this.heights[t] = s;
        this.roadProx[t] = i;
        if (WR_decoC()) WR_vegNear(this, t, n.n, i, a, o);
        this.treeMask[t] = 0;`,
  'WorldRoads near vegetation level',
);

// --- Patch (S5): no grass or bushes where a vertex is cleared, and no tree
// shading on the ground where trees are. ---
src = replaceOnce(
  src,
  `        this.treeMask[Mo.ind] = Mo.tm;
        if (this.renderFoliage && (Mo.grassProb =`,
  `        this.treeMask[Mo.ind] = this.wrVeg && this.wrVeg[Mo.ind] < 3 ? 0 : Mo.tm;
        if (this.renderFoliage && !(this.wrVeg && this.wrVeg[Mo.ind] === 0) && (Mo.grassProb =`,
  'WorldRoads near grass',
);

// --- Patch (S5): no near tree inside a zone's tree band (checked against the
// node the tree projects onto, as the native road-distance test is). ---
src = replaceOnce(
  src,
  `          s.e = Ut + Math.abs(s.da);
          if (s.d - (s.w + s.e) > 2) {`,
  `          s.e = Ut + Math.abs(s.da);
          if (s.d - (s.w + s.e) > 2 && (!WR_decoC() || WR_nearTreeOk(s.n, s.d - s.w, e.position[0] * Tt + this.originPos.x, e.position[1] * Tt + this.originPos.z))) {`,
  'WorldRoads near trees',
);
src = replaceOnce(
  src,
  `        if (e.d < e.w + 4 && (e.s > 0 && this.originNode.dswl || e.s < 0 && this.originNode.dswr)) {`,
  `        if (e.d < e.w + 4 && (e.s > 0 && this.originNode.dswl || e.s < 0 && this.originNode.dswr) && (!WR_decoC() || WR_nearTreeOk(e.n, e.d - e.w, this.originPos.x + 5, this.originPos.z + 5))) {`,
  'WorldRoads wall-end trees',
);

// --- Patch (S5): far terrain tiles place no trees in a 10 m cell the clear
// raster marks (cells next to the road belong to the near terrain). ---
src = replaceOnce(
  src,
  `        Zo.tm = this.treeMap[Zo.index3];
        if (Zo.tm != 0 && (Zo.doContinue = false,`,
  `        Zo.tm = this.treeMap[Zo.index3];
        if (Zo.tm != 0 && WR_decoC() && WR_clearAt(this.originPos.x + e * 10 + 5, this.originPos.z + Zo.i * 10 + 5)) {
          Zo.tm = 0;
        }
        if (Zo.tm != 0 && (Zo.doContinue = false,`,
  'WorldRoads far trees',
);

// --- Patch (S5): field walls (and the trees along them) stop where the clear
// raster marks the ground: a cleared vertex is skipped like one under water,
// which ends the wall's strip there. Near walls ignore water, so they get the
// same test. ---
src = replaceOnce(
  src,
  `          Po.byWater = Po.h < 5;`,
  `          Po.byWater = Po.h < 5;
          Po.wrClear = WR_decoC() && WR_clearAt(Po.nextVert.x + this.originPos.x, Po.nextVert.y + this.originPos.z);
          if (Po.wrClear) {
            Po.byWater = true;
          }`,
  'WorldRoads field walls cleared',
);
src = replaceOnce(
  src,
  `          if (Po.nearWall && jh.value.detailLodIndex > 0) {`,
  `          if (Po.nearWall && jh.value.detailLodIndex > 0 && !Po.wrClear) {`,
  'WorldRoads near field walls cleared',
);

// --- Patch (S5, WP8 apron): the near terrain of the Hills scene is held at
// road level over the carriageway plus the engine's verge (w + Ut + ga), then
// blends up to the heightmap. Where a zone has a street kit the flat strip is
// widened by the kit's apron, so the ground stays below the sidewalk instead
// of rising through it. The asphalt paint (signedRoadProx, computed before
// this from the native width) is unchanged. ---
src = replaceOnce(
  src,
  `      i.gfa = i.n.gfa + i.t * (i.n.next.gfa - i.n.gfa);
      i.ga = Math.max(Math.abs(i.g), Math.abs(i.h)) / 3.6;
      i.w += Ut + i.ga;`,
  `      i.gfa = i.n.gfa + i.t * (i.n.next.gfa - i.n.gfa);
      i.ga = Math.max(Math.abs(i.g), Math.abs(i.h)) / 3.6;
      i.w += Ut + i.ga;
      if (WR_decoC()) {
        i.w += WR_apron(i);
      }`,
  'WorldRoads terrain apron',
);

// ---------------------------------------------------------------------------
// Traffic hand (worlds-plan WP11). The lane stamps (laneDivRatio,
// laneEgoRatio) measure positions toward the ego's side of the road. The
// engine is left-hand traffic: the ego's side is the driver's left, the -n
// side of the node normal. In a right-hand world (WorldRoads._hand() === -1)
// it is the +n side, so every site that turns a stamp into a position along
// n multiplies by WR_hand(). On the rural road WR_hand() is 1 and nothing
// changes, except that the lane markings now follow the stamps' side (see
// the shader patch).
// ---------------------------------------------------------------------------

// --- Patch (WP11): hand uniform of the lane-marking shader. ---
src = replaceOnce(
  src,
  `  const laneU = { uMarkings: { value: 1 } };`,
  `  const laneU = { uMarkings: { value: 1 }, uHand: { value: 1 } };`,
  'WorldRoads hand uniform',
);
src = replaceOnce(
  src,
  `    e.uniforms.uMarkings = laneU.uMarkings;`,
  `    e.uniforms.uMarkings = laneU.uMarkings;
    try {
      laneU.uHand.value = WR_hand();
    } catch (wrErr) {}
    e.uniforms.uHand = laneU.uHand;`,
  'WorldRoads hand uniform bind',
);
// The shader's source is a JS string with escaped newlines ('\\n' below).
src = replaceOnce(
  src,
  'varying vec3 vLaneParam;\\n  uniform float uMarkings;\\n',
  'varying vec3 vLaneParam;\\n  uniform float uMarkings;\\n  uniform float uHand;\\n',
  'WorldRoads hand uniform declaration',
);
// --- Patch (WP11): the markings' lateral axis points to the ego's side, as
// the stamps do. The ribbon's uv.x is 1 on the +n edge, so the engine's
// (vUv.x - 0.5) ran the other way: an asymmetric two-way layout (2+1, 3+2)
// had its divider and lane lines mirrored about the centre line, the yellow
// line on the ego's side of where the lanes really split. Symmetric and
// one-way layouts look the same either way. ---
src = replaceOnce(
  src,
  'float S = (vUv.x - 0.5) * 2.0 * hw;        // signed lateral position (m)',
  'float S = (0.5 - vUv.x) * 2.0 * hw * uHand; // lateral position (m), + toward the ego side',
  'WorldRoads hand markings axis',
);

// --- Patch (WP11): the autopilot's lane line and the reset pose. The side
// setting (Left / None / Right) is relative to the traffic hand: "Left", the
// default, keeps to the ego's side in both. ---
src = replaceOnce(
  src,
  `      const adSide = trafficLaneCentred() ? -1 : Fe.value.autodriveSide;`,
  `      // Right-hand traffic: the ego's side is +n (WR_hand() -1).
      const adSide = WR_hand() * (trafficLaneCentred() ? -1 : Fe.value.autodriveSide);`,
  'WorldRoads hand autopilot line',
);
src = replaceOnce(
  src,
  `        (trafficLaneCentred() ? -1 : Fe.value.autodriveSide);`,
  `        WR_hand() * (trafficLaneCentred() ? -1 : Fe.value.autodriveSide);`,
  'WorldRoads hand reset pose',
);
// d * s is + to the driver's left; the ego lane centre lies on the right in
// right-hand traffic.
src = replaceOnce(
  src,
  `      let _egoTarget = _hw * _egoRatio;`,
  `      let _egoTarget = _hw * _egoRatio * WR_hand();`,
  'WorldRoads hand autopilot proximity',
);

// --- Patch (WP11): turn and gradient warning signs on the near side. The
// engine puts them on the left (-n) and, where the road bends one way, on the
// right; in right-hand traffic the test and the spot are mirrored. ---
src = replaceOnce(
  src,
  `          if (this.placementNode.da < -0.1) {
            s = Fa - ((e = this.placementNode.prev)`,
  `          if (this.placementNode.da * WR_hand() < -0.1) {
            s = Fa - ((e = this.placementNode.prev)`,
  'WorldRoads hand turn sign side',
);
src = replaceOnce(
  src,
  `          }
          if (this.turnTail.i >= this.lastSignIndex && this.turnTail.i - this.lastSignIndex < 5) {`,
  `          }
          WR_mirrorSign(this.placementPos, this.placementNode);
          if (this.turnTail.i >= this.lastSignIndex && this.turnTail.i - this.lastSignIndex < 5) {`,
  'WorldRoads hand turn sign mirror',
);
src = replaceOnce(
  src,
  `          e = Fa - this.placementNode.a;
          if (this.placementNode.da < -0.1) {`,
  `          e = Fa - this.placementNode.a;
          if (this.placementNode.da * WR_hand() < -0.1) {`,
  'WorldRoads hand gradient sign side',
);
src = replaceOnce(
  src,
  `          }
          this.lastSignIndex = this.gradTail.i;`,
  `          }
          WR_mirrorSign(this.placementPos, this.placementNode);
          this.lastSignIndex = this.gradTail.i;`,
  'WorldRoads hand gradient sign mirror',
);

// --- Patch (WP11): publish the hand with the resolved lane geometry
// (LaneRoads.resolved(), traffic's laneGeometry()). ---
src = replaceOnce(
  src,
  `    laneResolved = { halfWidth, laneWidth, forward: fwd, backward: bwd, dividerOffset, egoCenterSigned, egoRatio, isDefault, total, dividerRatio };`,
  `    laneResolved = { halfWidth, laneWidth, forward: fwd, backward: bwd, dividerOffset, egoCenterSigned, egoRatio, isDefault, total, dividerRatio };
    try {
      laneResolved.hand = WR_hand() < 0 ? "right" : "left";
    } catch (laneHandErr) {
      laneResolved.hand = "left";
    }`,
  'WorldRoads hand lane geometry',
);

fs.writeFileSync(outPath, src);
console.log('Wrote patched main bundle to', outPath);
