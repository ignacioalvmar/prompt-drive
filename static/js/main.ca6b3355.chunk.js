(this["webpackJsonppromptdrive"] = this["webpackJsonppromptdrive"] || []).push([[0], [,,,,,,,,,,,,,,,,, function (e, t, i) {}, function (e, t, i) {}, function (e, t, i) {}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/debug_body.193b9327.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/debug_wheel.291c4dc1.obj";
}, function (e, t, i) {},,,,,,,,,,, function (e, t, i) {}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/mono_2.a6225cf4.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/mono_wheel.0c7cdca8.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/bus-02.07c5f9f2.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/bus-wheel.32095e6e.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/roadster-07-int.9a99909d.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/roadster_wheel_02.bbc40837.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/steering_wheel.9e78c67a.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/dashboard.fee32a07.obj";
}, function (e, t, i) {
  "use strict";

  i.r(t);
  t.default = i.p + "static/media/marsrock.055b2928.obj";
},,,,,, function (e, t, i) {},, function (e, t, i) {}, function (e, t, i) {}, function (e, t, i) {}, function (e, t, i) {}, function (e, t, i) {}, function (e, t, i) {}, function (e, t, i) {}, function (e, t, i) {
  "use strict";

  i.r(t);
  var s = i(2);
  var n = i.n(s);
  var a = i(23);
  var o = i.n(a);
  i(33);
  i(19);
  var r = i(1);
  var h = i(27);
  class l {
    constructor(e = null, t = null) {
      this.listeners = [];
      this.value = null;
      this.storageKey = null;
      this.default = null;
      this.value = e;
      this.default = e;
      this.storageKey = t;
      if (t && localStorage.getItem(t)) {
        try {
          this.value = JSON.parse(localStorage.getItem(t));
          if (typeof this.value === "object") {
            this.value = {
              ...e,
              ...this.value
            };
            console.log(this.value);
          }
        } catch (i) {
          console.warn("Failed to load saved value for ", t);
        }
      }
    }
    reset() {
      this.set(JSON.parse(JSON.stringify(this.default)));
    }
    set(e) {
      if (this.value !== e) {
        this.value = e;
        this.onChanged(this.value);
        if (this.storageKey) {
          localStorage.setItem(this.storageKey, JSON.stringify(this.value));
        }
      }
    }
    onChanged(e) {
      for (let t of this.listeners) {
        t(e);
      }
    }
    addListener(e) {
      if (typeof e === "function") {
        if (!this.listeners.includes(e)) {
          this.listeners.push(e);
        }
      }
    }
    removeListener(e) {
      let t = this.listeners.indexOf(e);
      if (t >= 0) {
        this.listeners.splice(t, 1);
      }
    }
  }
  var d = new l(true);
  var c = {
    mouseWidgetHeight: 24,
    mouseWidgetWidth: 640,
    useMouse: true
  };
  class p {
    constructor(e, t = null, i = (e, t) => t) {
      this.listeners = {
        any: []
      };
      this.value = {};
      this.default = {};
      this.storageKey = null;
      for (let a in e) {
        this.default[a] = JSON.parse(JSON.stringify(e[a]));
      }
      this.storageKey = t;
      let s = false;
      if (t && localStorage.getItem(t)) {
        try {
          let n = i(t, JSON.parse(localStorage.getItem(t)));
          if (e) {
            for (let t in e) {
              if (t in n) {
                this.value[t] = n[t];
                this[t] = n[t];
              } else {
                this.value[t] = e[t];
                this[t] = e[t];
              }
            }
          } else {
            for (let e in n) {
              this.value[e] = n[e];
              this[e] = n[e];
            }
          }
          s = true;
        } catch (n) {
          console.warn("Failed to load saved value for ", t);
        }
      }
      if (!s && e) {
        for (let a in e) {
          this.value[a] = e[a];
          this[a] = e[a];
        }
      }
    }
    reset() {
      this.setMany(this.default);
    }
    setMany(e) {
      for (let t in e) {
        this.set(t, e[t], true);
      }
      for (let t in e) {
        this.onChanged(t, this.value[t]);
      }
    }
    set(e, t, i = false) {
      if (e in this.value && this.value[e] !== t) {
        this.value[e] = t;
        this[e] = t;
        if (!i) {
          this.onChanged(e, this.value[e]);
        }
        if (this.storageKey) {
          localStorage.setItem(this.storageKey, JSON.stringify(this.value));
        }
      }
    }
    onChanged(e, t) {
      for (let i of this.listeners[e] || []) {
        i(t);
      }
      for (let i of this.listeners.any || []) {
        i(e);
      }
    }
    addListener(e, t) {
      if (typeof t === "function") {
        if (!(e in this.listeners)) {
          this.listeners[e] = [];
        }
        this.listeners[e].push(t);
      }
    }
    removeListener(e, t) {
      if (!(e in this.listeners)) {
        return;
      }
      let i = this.listeners[e].indexOf(t);
      if (i >= 0) {
        this.listeners[e].splice(i, 1);
      }
    }
  }
  var u = {
    Boolean: 0,
    Enum: 1,
    Integer: 2,
    Float: 3,
    IntegerRange: 4,
    FloatRange: 5
  };
  const g = new l({
    Forward: "0",
    Backward: "2",
    Boost: "0",
    Handbrake: "",
    ToggleHandbrake: "",
    Autodrive: "",
    Reset: "",
    Headlights: "",
    StickySteer: "",
    NextScene: "",
    PrevScene: "",
    CameraMode: "",
    Mute: "",
    Pause: "",
    ToggleUI: "",
    ToggleDebug: ""
  }, "controls_mouse");
  const m = new p({
    axisWidth: 0.5,
    steerSmoothing: 0.5,
    steerRange: 0.9,
    linearity: 0.25
  }, "controls_mouse_settings");
  const x = {
    axisWidth: {
      readable: "Steer bar width",
      desc: "Sets how much of the screen width is used for steering input",
      type: u.FloatRange,
      default: 0.5,
      min: 0.2,
      max: 1,
      precision: 2
    },
    steerSmoothing: {
      readable: "Steer smoothing",
      desc: "Applies gentle smoothing to the steering input",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2
    },
    steerRange: {
      readable: "Steer range",
      desc: "Alters the maximum steer angle",
      type: u.FloatRange,
      default: 0.9,
      min: 0.25,
      max: 1,
      precision: 2
    },
    linearity: {
      readable: "Steer linearity",
      desc: "Less linearity means more precision at small steer angles",
      type: u.FloatRange,
      default: 0.25,
      min: 0,
      max: 1,
      precision: 2
    }
  };
  const v = {
    F3: true,
    F4: true,
    Tab: true
  };
  var w = new class {
    constructor() {
      this.key = {};
      this.keyHeld = {};
      this.mouse = {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2
      };
      this.mouseDown = [];
      this.mouseScreen = {
        x: 0,
        y: 0
      };
      this.mouseAxis = {
        x: 0,
        y: 0
      };
      this.listeners = {};
      this.scrollLock = null;
      this.mouseDidMove = true;
      this.click = {
        left: false,
        right: false
      };
      this.onMouseDownBound = this.onMouseDown.bind(this);
      this.onMouseUpBound = this.onMouseUp.bind(this);
      this.hideCursorInterval = null;
      this.onMouseMoveBound = this.onMouseMove.bind(this);
      this.scroll = 0;
      this.scrollDelta = 0;
      this.scrollFactor = -1;
      this.onScrollBound = this.onScroll.bind(this);
      this.scrollSense = 0.05;
      this.onKeyDownBound = e => {
        this.onKeyDown(e);
      };
      this.onKeyDown = this.onKeyDownUnlocked;
      this.onKeyDownNull = () => {};
      this.onKeyUpBound = e => {
        this.onKeyUp(e);
      };
      this.onKeyUp = this.onKeyUpUnlocked;
      this.onKeyUpNull = () => {};
      this.mouseEnabled = true;
      this.keysLocked = false;
      this.mouseWasEnabled = true;
      this.halfScreen = {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2
      };
    }
    init(e, t) {
      this.dom = e;
      this.canvas = t;
      this.dom.addEventListener("mousedown", this.onMouseDownBound, false);
      this.dom.addEventListener("mouseup", this.onMouseUpBound, false);
      this.dom.addEventListener("mousemove", this.onMouseMoveBound, false);
      this.dom.addEventListener("wheel", this.onScrollBound, false);
      this.dom.addEventListener("keydown", this.onKeyDownBound, false);
      this.dom.addEventListener("keyup", this.onKeyUpBound, false);
      setInterval(() => {
        if (this.mouseDidMove) {
          this.canvas.style.cursor = "default";
        } else {
          this.canvas.style.cursor = "none";
        }
        this.mouseDidMove = false;
      }, 750);
    }
    destroy() {
      this.dom.removeEventListener("mousedown", this.onMouseDownBound, false);
      this.dom.removeEventListener("mouseup", this.onMouseUpBound, false);
      this.dom.removeEventListener("mousemove", this.onMouseMoveBound, false);
      this.dom.removeEventListener("wheel", this.onScrollBound, false);
      this.dom.removeEventListener("keydown", this.onKeyDownBound, false);
      this.dom.removeEventListener("keyup", this.onKeyUpBound, false);
    }
    addListener(e, t) {
      if (!(e in this.listeners)) {
        this.listeners[e] = [];
      }
      this.listeners[e].push(t);
    }
    removeListener(e, t) {
      if (e in this.listeners) {
        let i = this.listeners[e].indexOf(t);
        if (i >= 0) {
          this.listeners[e].splice(i, 1);
        }
      }
    }
    onMouseDown(e) {
      if (this.mouseEnabled) {
        this.mouseDown[e.button] = true;
        if (e.button == 0) {
          this.click.left = true;
        } else if (e.button == 2) {
          this.click.right = true;
        }
        e.preventDefault();
      }
    }
    onMouseUp(e) {
      if (this.mouseEnabled) {
        this.mouseDown[e.button] = false;
        if (e.button == 0) {
          this.click.left = false;
        } else if (e.button == 2) {
          this.click.right = false;
        }
        e.preventDefault();
      }
    }
    onMouseMove(e) {
      if (this.mouseEnabled) {
        this.mouse.x = e.clientX;
        this.mouseWidth = Math.max(320, m.axisWidth * window.innerWidth);
        this.mouseScreen.x = Math.max(Math.min(1, (e.clientX - window.innerWidth / 2) / window.innerWidth * 2), -1);
        this.mouseAxis.x = Math.max(Math.min(1, (e.clientX - this.halfScreen.x) / this.mouseWidth * 2), -1);
        this.mouse.y = e.clientY;
        this.mouseHeight = window.innerHeight * (c.mouseWidgetHeight / 100);
        this.mouseScreen.y = -(e.clientY - window.innerHeight / 2) / (window.innerHeight / 2);
        this.mouseAxis.y = -(e.clientY - (this.halfScreen.y - this.mouseHeight) - this.halfScreen.y) / this.halfScreen.y * 2;
        if (!this.mouseDidMove) {
          this.canvas.style.cursor = "default";
        }
        this.mouseDidMove = true;
      }
    }
    onScroll(e) {
      this.scrollDelta = e.deltaY > 0 ? 1 : -1;
      this.scroll += this.scrollDelta * this.scrollSense;
      this.scroll = Math.min(Math.max(this.scroll, -1), 1);
    }
    onKey(e) {
      if (e in this.listeners) {
        for (let t of this.listeners[e]) {
          t();
        }
        return true;
      }
      return false;
    }
    onKeyDownUnlocked(e) {
      this.key[e.code] = true;
      if (this.onKey(e.code) || v[e.code]) {
        e.preventDefault();
      }
      this.keyHeld[e.code] = true;
    }
    onKeyUpUnlocked(e) {
      this.key[e.code] = false;
      this.keyHeld[e.code] = false;
    }
    resetKeyState() {
      for (let e in this.key) {
        this.key[e] = false;
      }
    }
    setMouseEnabled(e) {
      this.mouseEnabled = e;
      this.scroll = 0;
      this.mouseAxis.x = 0;
      this.mouseAxis.y = 0;
      for (let t = 0; t < this.mouseDown.length; t++) {
        this.mouseDown[t] = false;
      }
      this.click.left = false;
      this.click.right = false;
    }
    lockKeys() {
      if (!this.keysLocked) {
        this.resetKeyState();
        this.mouseWasEnabled = this.mouseEnabled;
        this.setMouseEnabled(false);
        this.keysLocked = true;
        this.onKeyDown = this.onKeyDownNull;
        this.onKeyUp = this.onKeyUpNull;
      }
    }
    unlockKeys() {
      if (this.keysLocked) {
        this.keysLocked = false;
        this.setMouseEnabled(true);
        this.onKeyDown = this.onKeyDownUnlocked;
        this.onKeyUp = this.onKeyUpUnlocked;
      }
    }
    lockScroll(e) {
      if (this.scrollLock == null) {
        this.scrollLock = e;
      }
    }
    unlockScroll(e) {
      if (this.scrollLock == e) {
        this.scrollLock = null;
      }
    }
    setSize(e, t) {
      this.halfScreen.x = e / 2;
      this.halfScreen.y = t / 2;
    }
  }();
  var f = class {
    static update(e, t) {}
  };
  const b = new l({
    Forward: "KeyW",
    Left: "KeyA",
    Backward: "KeyS",
    Right: "KeyD",
    Boost: "ShiftLeft",
    Handbrake: "Space",
    ToggleHandbrake: "KeyB",
    Autodrive: "KeyF",
    Reset: "KeyR",
    Headlights: "KeyH",
    StickySteer: "KeyV",
    NextScene: "KeyE",
    PrevScene: "KeyQ",
    CameraMode: "KeyC",
    Mute: "KeyM",
    Pause: "KeyP",
    ToggleUI: "KeyU",
    ToggleCinecam: "KeyT",
    ToggleDebug: "F3",
    ToggleSpeedControl: "KeyZ",
    IncSpeedControl: "KeyI",
    DecSpeedControl: "KeyK"
  }, "controls_keys");
  const A = new p({
    toggleBoost: false,
    doubleTapBoost: true,
    softSteer: true,
    steerSpeed: 1,
    recenterSpeed: 2,
    lockedSteerSpeed: 0.6
  }, "controls_keys_settings");
  const y = {
    toggleBoost: {
      readable: "Boost Style",
      type: u.Boolean,
      default: false,
      labels: ["hold", "toggle"]
    },
    doubleTapBoost: {
      readable: "Double-tap to boost",
      desc: "Engage boost by double-tapping forwards",
      type: u.Boolean,
      default: true
    },
    softSteer: {
      readable: "Steer Input Style",
      desc: "Soft steering is more gentle; Quick steering is more direct",
      type: u.Boolean,
      default: true,
      labels: ["quick", "soft"]
    },
    steerSpeed: {
      readable: "Steer Sensitivity",
      desc: "How quickly the wheels turn under input",
      type: u.FloatRange,
      default: 1,
      min: 0.5,
      max: 5
    },
    recenterSpeed: {
      readable: "Re-center Sensitivity",
      desc: "How quickly the wheels recenter when input is released",
      type: u.FloatRange,
      default: 2,
      min: 0.5,
      max: 5
    },
    lockedSteerSpeed: {
      readable: "Locked Steer Sensitivity",
      desc: "Steer sensitivity when using steer lock",
      type: u.FloatRange,
      default: 0.6,
      min: 0.25,
      max: 1,
      precision: 2
    }
  };
  let I;
  class S extends f {
    static update(e, t) {
      I = b.value;
      t.Forward = 0;
      t.Backward = 0;
      t.Left = 0;
      t.Right = 0;
      t.Handbrake = 0;
      t.StickySteer = 0;
      t.Boost = 0;
      if (w.key[I.Forward]) {
        t.Forward = 1;
      }
      if (w.key[I.Backward]) {
        t.Backward = 1;
      }
      if (w.key[I.Left]) {
        t.Left = 1;
      }
      if (w.key[I.Right]) {
        t.Right = 1;
      }
      if (w.key[I.Handbrake]) {
        t.Handbrake = 1;
      }
      if (w.key[I.Boost]) {
        t.Boost = 1;
      }
      if (w.key[I.StickySteer]) {
        t.StickySteer = 1;
      }
    }
  }
  S.label = "Keys";
  const M = [S, S, S];
  var D = new l(0, "config-controller-index");
  const C = new l({
    Translate: "WASD",
    Rotate: "Mouse Look",
    Elevate: "Left Click",
    Descend: "Right Click",
    Zoom: "Scrollwheel",
    DoubleSpeed: "ShiftLeft",
    ResetCamera: "G",
    MatchSpeed: "CapsLock",
    ToggleCinecam: "T (default)"
  });
  const k = new p({
    baseSpeed: 1,
    boostFactor: 2,
    elevationSpeed: 0.3,
    mouseSense: 1,
    smoothing: 0.5,
    zoomSpeed: 1
  }, "constrols_cinecam_settings");
  const N = {
    baseSpeed: {
      readable: "Base speed",
      type: u.FloatRange,
      default: 1,
      min: 0.2,
      max: 4
    },
    boostFactor: {
      readable: "Boost factor",
      type: u.FloatRange,
      default: 2,
      min: 0.5,
      max: 5
    },
    elevationSpeed: {
      readable: "Elevation speed",
      type: u.FloatRange,
      default: 0.33,
      min: 0.1,
      max: 2
    },
    mouseSense: {
      readable: "Mouse sensitivity",
      type: u.FloatRange,
      default: 1,
      min: 0.1,
      max: 3
    },
    smoothing: {
      readable: "Mouse smoothing",
      type: u.FloatRange,
      default: 0.5,
      min: 0,
      max: 1
    },
    zoomSpeed: {
      readable: "Zoom sensitivity",
      type: u.FloatRange,
      default: 1,
      min: 1,
      max: 5
    }
  };
  var j = new l(false);
  const z = 0;
  const O = 1;
  const L = {
    Forward: {
      type: z,
      index: 7
    },
    Left: {
      type: O,
      index: 0,
      sign: -1,
      max: 1
    },
    Backward: {
      type: z,
      index: 6
    },
    Right: {
      type: O,
      index: 0,
      sign: 1,
      max: 1
    },
    Boost: {
      type: z,
      index: 1
    },
    Handbrake: {
      type: z,
      index: 5
    },
    ToggleHandbrake: {
      type: z,
      index: 4
    },
    Autodrive: {
      type: z,
      index: 0
    },
    Reset: {
      type: z,
      index: 3
    },
    Headlights: {
      type: z,
      index: 13
    },
    StickySteer: null,
    NextScene: {
      type: z,
      index: 15
    },
    PrevScene: {
      type: z,
      index: 14
    },
    CameraMode: {
      type: z,
      index: 12
    },
    Mute: null,
    Pause: null,
    ToggleUI: null,
    ToggleDebug: null,
    ToggleSpeedControl: null,
    IncSpeedControl: null,
    DecSpeedControl: null
  };
  new l(null);
  const R = {
    connected: true,
    axes: [0, 0],
    buttons: [{
      pressed: false,
      touched: false,
      value: 0
    }, {
      pressed: false,
      touched: false,
      value: 0
    }, {
      pressed: false,
      touched: false,
      value: 0
    }, {
      pressed: false,
      touched: false,
      value: 0
    }, {
      pressed: false,
      touched: false,
      value: 0
    }]
  };
  navigator.getGamepads;
  const T = new l(L, "controls_gamepad");
  const P = new p({
    autoBoost: false,
    steerSmoothing: 0.25,
    steerRange: 0.9,
    linearity: 0.25,
    deadzone: 1
  }, "controls_gamepad_settings");
  const G = {
    autoBoost: {
      readable: "Max throttle boosts",
      desc: "Applies boost when at max throttle",
      type: u.Boolean,
      default: false
    },
    steerSmoothing: {
      readable: "Steer smoothing",
      desc: "Applies gentle smoothing to the steering input",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2
    },
    steerRange: {
      readable: "Steer range",
      desc: "Alters the maximum steer angle",
      type: u.FloatRange,
      default: 0.9,
      min: 0.25,
      max: 1,
      precision: 2
    },
    linearity: {
      readable: "Steer linearity",
      desc: "Less linearity means more precision at small steer angles",
      type: u.FloatRange,
      default: 0.25,
      min: 0,
      max: 1,
      precision: 2
    },
    deadzone: {
      readable: "Axis Deadzone",
      desc: "Width of deadzone as a percentage",
      type: u.FloatRange,
      default: 0.5,
      min: 0,
      max: 10,
      precision: 1
    }
  };
  const B = {
    Forward: 0,
    Left: 1,
    Right: 2,
    Backward: 3,
    Handbrake: 4,
    ToggleHandbrake: 18,
    Boost: 5,
    Autodrive: 6,
    Reset: 7,
    NextScene: 8,
    PrevScene: 9,
    StickySteer: 10,
    Headlights: 11,
    CameraMode: 12,
    ToggleUI: 13,
    ToggleDebug: 14,
    ToggleCinecam: 15,
    ToggleSpeedControl: 16,
    IncSpeedControl: 17,
    DecSpeedControl: 18,
    Mute: 19,
    Pause: 20
  };
  const W = {
    Handbrake: true,
    Autodrive: true,
    Headlights: true,
    StickySteer: true,
    Boost: false,
    CameraMode: true,
    NextScene: true,
    PrevScene: true,
    ToggleUI: true,
    ToggleDebug: true,
    ToggleCinecam: true,
    ToggleHandbrake: true,
    ToggleSpeedControl: true,
    Reset: true,
    Mute: true,
    Pause: true
  };
  const F = {
    Autodrive: true,
    Headlights: true,
    CameraMode: true,
    NextScene: true,
    PrevScene: true,
    ToggleUI: true,
    ToggleDebug: true,
    ToggleCinecam: true,
    ToggleSpeedControl: true,
    Reset: true,
    IncSpeedControl: true,
    DecSpeedControl: true,
    Mute: true,
    Pause: true,
    ToggleHandbrake: true
  };
  let E;
  let Z;
  let H;
  let Q;
  var Y = new class {
    getGP() {
      var e;
      var t;
      return ((e = (t = navigator).getGamepads) === null || e === undefined ? undefined : e.call(t)[0]) || null;
    }
    constructor() {
      this.keys = {};
      this.signal = {};
      this.controllerSignal = {};
      this.gamepadDidPress = {};
      this.listeners = {};
      this.dom = {};
      this.keyMapCopy = {};
      this.deadzoneMin = 0.05;
      this.deadzoneFactor = 1.05;
      this.onKeyMapChangedBound = this.onKeyMapChanged.bind(this);
      this.onPauseBound = () => this.on("Pause");
      this.onMuteBound = () => this.on("Mute");
      this.onControllerChangedBound = this.onControllerChanged.bind(this);
      this.isCinecam = false;
      this.hadController = 0;
      this.onToggleCinecamBound = this.onToggleCinecam.bind(this);
      this.verifiedGamepadMap = false;
      this.held = {
        Autodrive: false,
        Headlights: false
      };
      this.toggled = {
        Handbrake: false,
        Boost: false
      };
      this.keyState = {
        lastAccel: 0,
        hasAccel: false,
        hasBoost: false
      };
      this.mouseOff = false;
      this.useMouseSim = false;
      this.onGamepadRemapped = () => {};
      this.remappingGamepad = false;
      this.remappingGamepadControl = null;
      this.remapInitState = {};
      for (let e in B) {
        this.signal[e] = 0;
        this.controllerSignal[e] = 0;
        this.listeners[e] = [];
      }
      D.addListener(this.onControllerChangedBound);
      this.controller = M[D.value];
      this.keyController = M[0];
      this.addListener("ToggleCinecam", this.onToggleCinecamBound);
      P.addListener("deadzone", this.updateGamepadDeadzone.bind(this));
      this.updateGamepadDeadzone();
      b.addListener(this.onKeyMapChangedBound);
      this.onKeyMapChanged(b.value);
      this.keys = w.key;
    }
    updateGamepadDeadzone(e = P.deadzone) {
      this.deadzoneMin = e / 100;
      this.deadzoneFactor = 1 / (1 - this.deadzoneMin);
    }
    initialise() {
      this.dom.mouseMarker = document.getElementById("ui-mouse-bar-marker");
    }
    onKeyMapChanged(e) {
      if (this.keyMapCopy == null) {
        this.keyMapCopy = {};
        w.addListener(e.Pause, this.onPauseBound);
        w.addListener(e.Mute, this.onMuteBound);
      } else {
        if (this.keyMapCopy.Pause !== e.Pause) {
          w.removeListener(this.keyMapCopy.Pause, this.onPauseBound);
          w.addListener(e.Pause, this.onPauseBound);
        }
        if (this.keyMapCopy.Mute !== e.Mute) {
          w.removeListener(this.keyMapCopy.Mute, this.onMuteBound);
          w.addListener(e.Mute, this.onMuteBound);
        }
      }
      Object.assign(this.keyMapCopy, e);
    }
    init() {}
    onControllerChanged(e) {
      if (e == 2) {
        this.verifiedGamepadMap = false;
        Q = this.getGP();
        if (!Q) {
          return;
        }
        this.verifyControllerMap();
      }
    }
    onToggleCinecam() {
      if (j.value) {
        D.set(this.hadController);
      } else {
        this.hadController = D.value;
        D.set(0);
      }
      j.set(!j.value);
    }
    verifyControllerMap() {
      Q = this.getGP();
      if (!Q) {
        return;
      }
      let e = {};
      for (let t in T.value) {
        let i = T.value[t];
        if (i) {
          if (i.type == z && Q.buttons.length <= i.index) {
            e[t] = null;
            console.warn("Unsetting missing button control for ", t);
          }
          if (i.type == O && Q.axes.length <= i.index) {
            e[t] = null;
            console.warn("Unsetting missing axis control for ", t);
          }
        }
      }
      T.set({
        ...T.value,
        ...e
      });
      this.verifiedGamepadMap = true;
    }
    halfLerp(e) {
      return ((3 - (e = e / 2 + 0.5) * 2) * e * e - 0.5) * 2;
    }
    update() {
      this.updateKeys();
      if (j.value) {
        this.signal.Left = 0;
        this.signal.Right = 0;
        this.signal.Forward = 0;
        this.signal.Backward = 0;
        this.signal.Handbrake = this.toggled.Handbrake || this.signal.Handbrake > 0 ? 1 : 0;
        return;
      }
      if (D.value == 1) {
        this.updateMouse();
        this.signal.Forward = Math.min(1, this.signal.Forward + this.controllerSignal.Forward);
        this.signal.Backward = Math.min(1, this.signal.Backward + this.controllerSignal.Backward);
      } else if (D.value == 2) {
        this.updateGamepad();
        this.signal.Forward = Math.min(1, this.signal.Forward + this.controllerSignal.Forward);
        this.signal.Backward = Math.min(1, this.signal.Backward + this.controllerSignal.Backward);
      }
      if (this.signal.ToggleHandbrake) {
        this.toggled.Handbrake = !this.toggled.Handbrake;
        this.on("ToggleHandbrake", this.toggled.Handbrake);
      } else if (this.toggled.Handbrake && this.signal.Handbrake) {
        this.toggled.Handbrake = false;
        this.on("ToggleHandbrake", false);
      }
      this.signal.Handbrake = this.toggled.Handbrake || this.signal.Handbrake > 0 ? 1 : 0;
    }
    updateKeys() {
      E = b.value;
      this.signal.Forward = 0;
      if (w.key[E.Forward] || w.key.ArrowUp) {
        if (!this.keyState.hasAccel && A.doubleTapBoost) {
          if (!this.keyState.hasAccel && oe.appTime - this.keyState.lastAccel < 0.2) {
            if (A.toggleBoost) {
              this.toggled.Boost = !this.toggled.Boost;
              this.keyState.boostFromTap = this.toggled.Boost;
            } else {
              this.keyState.boostFromTap = true;
            }
          }
          this.keyState.lastAccel = oe.appTime;
        }
        this.signal.Forward = 1;
        this.keyState.hasAccel = true;
      } else {
        this.keyState.hasAccel = false;
        this.keyState.boostFromTap = false;
      }
      this.signal.Backward = 0;
      if (w.key[E.Backward] || w.key.ArrowDown) {
        this.signal.Backward = 1;
      }
      this.signal.StickySteer = w.key[E.StickySteer] ? 1 : 0;
      this.signal.Left = 0;
      if (w.key[E.Left] || w.key.ArrowLeft) {
        this.signal.Left = 1;
      }
      this.signal.Right = 0;
      if (w.key[E.Right] || w.key.ArrowRight) {
        this.signal.Right = 1;
      }
      this.signal.Handbrake = w.key[E.Handbrake] ? 1 : 0;
      this.checkDebouncedKey("ToggleHandbrake", false);
      if (this.keyState.boostFromTap) {
        this.signal.Boost = 1;
      } else if (A.toggleBoost) {
        this.checkDebouncedKey("Boost", false);
        if (this.signal.Boost) {
          this.toggled.Boost = !this.toggled.Boost;
          this.keyState.boostFromTap = false;
        }
        this.signal.Boost = this.toggled.Boost;
      } else {
        this.signal.Boost = w.key[E.Boost] ? 1 : 0;
      }
      this.signal.Reset = w.key[E.Reset] ? 1 : 0;
      if (this.signal.Reset) {
        w.key[E.Reset] = false;
      }
      this.checkDebouncedKey("Autodrive");
      this.checkDebouncedKey("Headlights");
      this.checkDebouncedKey("CameraMode");
      this.checkDebouncedKey("NextScene");
      this.checkDebouncedKey("PrevScene");
      this.checkDebouncedKey("ToggleUI");
      this.checkDebouncedKey("ToggleDebug");
      this.checkDebouncedKey("ToggleCinecam");
      this.checkDebouncedKey("ToggleSpeedControl");
      this.checkDebouncedKey("IncSpeedControl");
      this.checkDebouncedKey("DecSpeedControl");
    }
    updateMouse() {
      Z = g.value;
      for (let e in Z) {
        if (Z[e] !== null) {
          this.getMouseValue(e);
        }
      }
      this.controllerSignal.Left = 0;
      this.controllerSignal.Right = 0;
      if (w.mouseAxis.y > 0) {
        this.controllerSignal.Left = Math.min(0, w.mouseAxis.x) * -1;
        this.controllerSignal.Right = Math.max(0, w.mouseAxis.x);
        this.dom.mouseMarker.style.transform = "translateX(" + (50 + w.mouseAxis.x * 50) + "%)";
        this.mouseOff = false;
      } else if (!this.mouseOff) {
        this.dom.mouseMarker.style.transform = "translateX(50%)";
        this.mouseOff = true;
      }
    }
    getMouseValue(e) {
      this.c = Z[e];
      this.v = w.mouseDown[this.c] ? 1 : 0;
      if (this.v > 0) {
        if (F[e]) {
          if (!this.gamepadDidPress[e]) {
            this.gamepadDidPress[e] = true;
            if (W[e]) {
              this.signal[e] = 1;
            }
            this.on(e, 1);
          }
        } else {
          this.signal[e] = 1;
        }
      } else {
        this.gamepadDidPress[e] = false;
      }
      this.controllerSignal[e] = this.v;
    }
    updateGamepadSim() {
      Q = R;
      Q.buttons[0].value = w.mouseDown[0] ? 1 : 0;
      Q.buttons[1].value = w.mouseDown[1] ? 1 : 0;
      Q.buttons[2].value = w.mouseDown[2] ? 1 : 0;
      Q.buttons[3].value = w.mouseDown[3] ? 1 : 0;
      Q.buttons[4].value = w.mouseDown[4] ? 1 : 0;
      Q.axes[0] = w.mouseAxis.x;
      Q.axes[1] = w.mouseAxis.y;
    }
    updateGamepad() {
      H = T.value;
      try {
        if (typeof window !== "undefined" && window.WheelControls && window.WheelControls.enabled() && window.WheelControls._engineApply(this)) {
          return;
        }
      } catch (_wcErr) {}
      Q = this.getGP();
      if (Q) {
        if (this.remappingGamepad) {
          this.updateGamepadRemap();
        } else {
          for (let e in H) {
            this.getGamepadValue(e);
          }
          if (P.autoBoost) {
            this.signal.Boost = this.signal.Boost || this.controllerSignal.Forward > 0.99;
          }
        }
      } else {
        this.controllerSignal.Forward = 0;
        this.controllerSignal.Backward = 0;
      }
    }
    updateGamepadRemap() {
      Q = this.getGP();
      if (!Q) {
        return;
      }
      let e;
      let t;
      let i;
      let s = null;
      if (Q.axes) {
        for (let h = 0; h < Q.axes.length; h++) {
          e = this.remapInitState.axes?.[h] || 0;
          if (this.remapInitState.axes && Math.abs(Q.axes[h] - e) > 0.2) {
            t = Math.sign(Q.axes[h]);
            if (t < 0) {
              i = Q.axisMinimums?.[h] || -1;
              i = Math.abs(i);
            } else {
              i = Q.axisMaximums?.[h] || 1;
            }
            s = {
              type: O,
              index: h,
              sign: t,
              max: i
            };
            break;
          }
        }
      } else {
        console.warn("No axes detected");
      }
      if (s == null && Q.buttons) {
        for (let h = 0; h < Q.buttons.length; h++) {
          var r;
          e = ((r = this.remapInitState.buttons) === null || r === undefined ? undefined : r[h].value) || 0;
          if (Math.abs(Q.buttons[h].value - e) > 0.5 || Q.buttons[h].pressed) {
            s = {
              type: z,
              index: h
            };
            this.gamepadDidPress[this.remappingGamepadControl] = true;
            break;
          }
        }
      }
      if (s !== null) {
        let e = JSON.parse(JSON.stringify(T.value));
        T.set({
          ...e,
          [this.remappingGamepadControl]: s
        });
        this.onGamepadRemapped();
        this.cancelGamepadRemap();
      }
    }
    cancelGamepadRemap() {
      this.remappingGamepad = false;
      this.onGamepadRemapped = () => {};
    }
    initGamepadRemap(e, t) {
      Q = this.getGP();
      this.remapInitState = null;
      if (Q && Q.axes && Q.buttons) {
        w.setMouseEnabled(true);
        this.remapInitState = {
          axes: [],
          buttons: []
        };
        for (let e of Q.axes) {
          this.remapInitState.axes.push(e);
        }
        for (let e of Q.buttons) {
          this.remapInitState.buttons.push({
            pressed: e.pressed,
            value: e.value
          });
        }
        this.remappingGamepadControl = t;
        this.onGamepadRemapped = e;
        this.remappingGamepad = true;
      } else {
        console.warn("No gamepad state found; cannot remap");
      }
    }
    getGamepadValue(e, t = false) {
      this.controllerSignal[e] = 0;
      this.c = H[e];
      if (this.c) {
        if (this.c.type == z && Q.buttons[this.c.index]) {
          this.v = Math.abs(Q.buttons[this.c.index].value) || 0;
          if (this.v == 0 && Q.buttons[this.c.index].pressed) {
            this.v = 1;
          }
          if (this.v > 0) {
            if (F[e]) {
              if (!this.gamepadDidPress[e]) {
                this.gamepadDidPress[e] = true;
                if (W[e]) {
                  this.signal[e] = 1;
                }
                if (!this.remappingGamepad) {
                  this.on(e, 1);
                }
              }
            } else {
              this.signal[e] = this.v;
            }
          } else {
            this.gamepadDidPress[e] = false;
          }
          this.controllerSignal[e] = this.v;
        } else {
          this.v = Q.axes[this.c.index] || 0;
          if (Math.sign(this.v) == this.c.sign) {
            this.c.max ||= 1;
            this.v = Math.max(0, (this.v * this.c.sign - this.deadzoneMin) * this.deadzoneFactor) / this.c.max;
            this.controllerSignal[e] = this.v;
          }
        }
      }
    }
    checkDebouncedKey(e, t = true) {
      this.signal[e] = 0;
      if (w.key[E[e]]) {
        if (!this.held[e]) {
          this.signal[e] = 1;
          this.held[e] = true;
          if (t) {
            this.on(e);
          }
        }
      } else {
        this.held[e] = false;
      }
    }
    addListener(e, t) {
      if (typeof t === "function") {
        if (!this.listeners[e].includes(t)) {
          this.listeners[e].push(t);
        }
      }
    }
    removeListener(e, t) {
      if (!(e in this.listeners)) {
        return;
      }
      let i = this.listeners[e].indexOf(t);
      if (i >= 0) {
        this.listeners[e].splice(i, 1);
      }
    }
    on(e, t = null) {
      for (let i of this.listeners[e]) {
        i(t);
      }
    }
  }();
  var V = {
    Forward: "KeyW",
    Left: "KeyA",
    Right: "KeyD",
    Backward: "KeyS",
    LeftArrow: "ArrowLeft",
    UpArrow: "ArrowUp",
    RightArrow: "ArrowRight",
    DownArrow: "ArrowDown",
    Handbrake: "Space",
    CameraMatchSpeed: "CapsLock",
    BoostAccel: "ShiftLeft",
    BoostAccel2: "ShiftRight",
    Auto: "Equal",
    Mute: "KeyM",
    PageUp: "PageUp",
    PageDown: "PageDown",
    Q: "KeyQ",
    E: "KeyE",
    Camera: "KeyC",
    StickySteer: "IntlBackslash",
    Shift: "ShiftLeft",
    SwitchDrive: "KeyB",
    NodeDebug: "KeyN",
    Reset: "KeyR",
    Lights: "KeyL",
    Headlights: "KeyH",
    Pause: "KeyP",
    UI: "KeyU",
    Debug: "F3",
    Debug2: "F4",
    Reload: "F6",
    StepTicker: "BracketRight",
    Ackermann: "KeyX",
    AutoDrive: "KeyF",
    NextSkin: "KeyG",
    NextTopo: "KeyH",
    Esc: "Escape",
    Any: -1,
    Fullscreen: "F11",
    Control: "ControlLeft",
    T: "KeyT",
    Tab: "Tab",
    Plus: "NumpadAdd",
    Minus: "NumpadSubtract",
    CameraToggle: "Tab",
    ResetCamera: "KeyG",
    Caps: "CapsLock",
    Num1: "Digit1"
  };
  const U = () => {
    let e = false;
    if (/(android|bb\d+|meego).+mobile|avantgo|bada\/|blackberry|blazer|compal|elaine|fennec|hiptop|iemobile|ip(hone|od)|ipad|iris|kindle|Android|Silk|lge |maemo|midp|mmp|netfront|opera m(ob|in)i|palm( os)?|phone|p(ixi|re)\/|plucker|pocket|psp|series(4|6)0|symbian|treo|up\.(browser|link)|vodafone|wap|windows (ce|phone)|xda|xiino/i.test(navigator.userAgent) || /1207|6310|6590|3gso|4thp|50[1-6]i|770s|802s|a wa|abac|ac(er|oo|s\-)|ai(ko|rn)|al(av|ca|co)|amoi|an(ex|ny|yw)|aptu|ar(ch|go)|as(te|us)|attw|au(di|\-m|r |s )|avan|be(ck|ll|nq)|bi(lb|rd)|bl(ac|az)|br(e|v)w|bumb|bw\-(n|u)|c55\/|capi|ccwa|cdm\-|cell|chtm|cldc|cmd\-|co(mp|nd)|craw|da(it|ll|ng)|dbte|dc\-s|devi|dica|dmob|do(c|p)o|ds(12|\-d)|el(49|ai)|em(l2|ul)|er(ic|k0)|esl8|ez([4-7]0|os|wa|ze)|fetc|fly(\-|_)|g1 u|g560|gene|gf\-5|g\-mo|go(\.w|od)|gr(ad|un)|haie|hcit|hd\-(m|p|t)|hei\-|hi(pt|ta)|hp( i|ip)|hs\-c|ht(c(\-| |_|a|g|p|s|t)|tp)|hu(aw|tc)|i\-(20|go|ma)|i230|iac( |\-|\/)|ibro|idea|ig01|ikom|im1k|inno|ipaq|iris|ja(t|v)a|jbro|jemu|jigs|kddi|keji|kgt( |\/)|klon|kpt |kwc\-|kyo(c|k)|le(no|xi)|lg( g|\/(k|l|u)|50|54|\-[a-w])|libw|lynx|m1\-w|m3ga|m50\/|ma(te|ui|xo)|mc(01|21|ca)|m\-cr|me(rc|ri)|mi(o8|oa|ts)|mmef|mo(01|02|bi|de|do|t(\-| |o|v)|zz)|mt(50|p1|v )|mwbp|mywa|n10[0-2]|n20[2-3]|n30(0|2)|n50(0|2|5)|n7(0(0|1)|10)|ne((c|m)\-|on|tf|wf|wg|wt)|nok(6|i)|nzph|o2im|op(ti|wv)|oran|owg1|p800|pan(a|d|t)|pdxg|pg(13|\-([1-8]|c))|phil|pire|pl(ay|uc)|pn\-2|po(ck|rt|se)|prox|psio|pt\-g|qa\-a|qc(07|12|21|32|60|\-[2-7]|i\-)|qtek|r380|r600|raks|rim9|ro(ve|zo)|s55\/|sa(ge|ma|mm|ms|ny|va)|sc(01|h\-|oo|p\-)|sdk\/|se(c(\-|0|1)|47|mc|nd|ri)|sgh\-|shar|sie(\-|m)|sk\-0|sl(45|id)|sm(al|ar|b3|it|t5)|so(ft|ny)|sp(01|h\-|v\-|v )|sy(01|mb)|t2(18|50)|t6(00|10|18)|ta(gt|lk)|tcl\-|tdg\-|tel(i|m)|tim\-|t\-mo|to(pl|sh)|ts(70|m\-|m3|m5)|tx\-9|up(\.b|g1|si)|utst|v400|v750|veri|vi(rg|te)|vk(40|5[0-3]|\-v)|vm40|voda|vulc|vx(52|53|60|61|70|80|81|83|85|98)|w3c(\-| )|webc|whit|wi(g |nc|nw)|wmlb|wonu|x700|yas\-|your|zeto|zte\-/i.test(navigator.userAgent.substr(0, 4))) {
      e = true;
    }
    return e;
  };
  var X = U() && window.localStorage.getItem("force-allow-mobile") === null;
  var J = window.localStorage.getItem("isDev");
  const q = {
    AudioLevel: "AudioLevel",
    Units: "Units",
    AutoPause: "AutoPause",
    DoubleTap: "DoubleTap",
    ShowWorm: "ShowWorm",
    Barriers: "Barriers"
  };
  const K = 0;
  const _ = 1;
  const $ = {
    AudioLevel: 0.5,
    Units: 0,
    AutoPause: 0,
    MouseLook: false,
    ShowWorm: _,
    Barriers: true
  };
  const ee = {
    Units: {
      readable: "Units",
      type: u.Boolean,
      default: false,
      labels: ["miles", "kilometres"],
      onSet: e => te.set("Units", e ? 1 : 0)
    },
    MouseLook: {
      readable: "Mouse look (first-person)",
      type: u.Boolean,
      default: false,
      labels: ["off", "on"],
      onSet: e => te.set("MouseLook", e)
    },
    AutoPause: {
      readable: "Pause on window change",
      desc: "Enabling this will prevent the game from running in a separate window/monitor",
      type: u.Boolean,
      default: 1,
      labels: ["off", "on"],
      onSet: e => te.set("AutoPause", e ? 1 : 0)
    },
    ShowWorm: {
      readable: "Show upcoming road worm",
      type: u.Enum,
      default: _,
      labels: ["Always", "Manual drive only", "Never"],
      onSet: e => te.set("ShowWorm", e)
    },
    Barriers: {
      readable: "Walls and barriers",
      desc: "Enables and disables the collidable barriers beside the road",
      type: u.Boolean,
      default: 1,
      labels: ["disabled", "enabled"],
      onSet: e => te.set("Barriers", e ? 1 : 0)
    }
  };
  const te = new class extends p {
    constructor(...e) {
      super(...e);
      this.value = $;
      this.loadConfig();
      if (!window.localStorage.getItem("barrier-fix")) {
        this.value.Barriers = true;
        this.Barriers = true;
        window.localStorage.setItem("barrier-fix", true);
      }
    }
    set(e, t) {
      super.set(e, t);
      window.localStorage.setItem(q[e], t);
    }
    loadConfig() {
      let e;
      let t;
      for (t in this.value) {
        e = JSON.parse(window.localStorage.getItem(q[t]) || $[t]);
        console.log("GameConfig: Load ", t, e);
        this.set(t, e);
      }
    }
  }($);
  var ie = te;
  const se = "no_prompt_ha";
  var ne = new class extends l {
    constructor(...e) {
      super(...e);
      this.default = false;
      this.value = false;
      this.disabled = window.localStorage.getItem(se) != null;
    }
    disable() {
      this.disabled = true;
      window.localStorage.setItem(se, true);
    }
  }();
  const ae = window.location.pathname.includes("dash");
  var oe = new class {
    constructor() {
      this.appTime = 0;
      this.listeners = [];
      this.stateListeners = [];
      this.blurListeners = [];
      this.slowListeners = [];
      this.slowInterval = 20;
      this.slowTimer = null;
      this.wasPaused = false;
      this.paused = false;
      this.blurred = false;
      this.playSpeed = 1;
      this.onSplash = false;
      this.playLocked = false;
      this.pausedInterval = null;
      this.tick30Bound = this.tick30.bind(this);
      this.startTime = Date.now() / 1000;
      this.playTime = 0;
      this.pTime = this.startTime;
      this.pSlowTime = this.startTime;
      Y.addListener("Pause", () => {
        this.toggle(true);
      });
      if (J) {
        w.addListener(V.StepTicker, this.tickOnce.bind(this));
        w.addListener(V.Plus, () => {
          this.playSpeed += 0.25;
          console.log(this.playSpeed);
        });
        w.addListener(V.Minus, () => {
          if (this.playSpeed > 0.3) {
            this.playSpeed -= 0.25;
          }
          console.log(this.playSpeed);
        });
      }
      ne.addListener(() => {
        this.retire(true);
      });
      window.onblur = () => {
        if (ie.value.AutoPause == 1) {
          this.pause();
        }
      };
      window.onfocus = () => {
        if (!this.wasPaused) {
          this.resume();
        }
      };
      document.addEventListener("visibilitychange", e => {
        if (document.visibilityState == "visible") {
          this.blurred = false;
          this.updateBlurListeners();
        } else {
          this.blurred = true;
          this.updateBlurListeners();
        }
      });
      if (!X && !ae) {
        this.tick();
        this.slowTimer = setInterval(this.tick30Bound, this.slowInterval);
      }
    }
    toggle(e = false) {
      if (this.paused) {
        this.resume(e);
      } else {
        this.wasPaused = true;
        this.pause(e);
      }
    }
    retire() {
      this.paused = true;
      this.updateStateListeners();
      cancelAnimationFrame(this.tickRAF);
      clearInterval(this.slowTimer);
      this.tick = () => {};
      this.resume = () => {};
    }
    pause(e = false) {
      this.playLocked = e || this.playLocked;
      if (!ae && !this.paused) {
        this.paused = true;
        this.pausedInterval = setInterval(this.tickPaused, 100);
        this.updateStateListeners();
        cancelAnimationFrame(this.tickRAF);
        clearInterval(this.slowTimer);
      }
    }
    resume(e = false) {
      if ((!this.playLocked || !!e) && !ae) {
        if (this.paused) {
          this.paused = false;
          this.playLocked = false;
          this.wasPaused = false;
          clearInterval(this.pausedInterval);
          this.updateStateListeners();
          this.pTime = Date.now() / 1000;
          this.pSlowTime = this.pTime;
          this.tick();
          this.slowTimer = setInterval(this.tick30Bound, this.slowInterval);
        }
      }
    }
    tick() {
      this.tickRAF = requestAnimationFrame(() => this.tick());
      this.time = Date.now() / 1000;
      this.appTime = this.time - this.startTime;
      this.dT = this.time - this.pTime;
      this.dT = this.dT > 0.1 ? 0.1 : this.dT;
      if (this.dT) {
        this.playTime += this.dT;
        this.dT *= this.playSpeed;
        this.updateListeners();
      }
      this.pTime = this.time;
    }
    tickPaused() {
      Y.update();
    }
    tick30() {
      this.slowTime = Date.now() / 1000;
      this.slowdT = this.slowTime - this.pSlowTime;
      this.updateSlowListeners(this.slowdT);
      this.pSlowTime = this.slowTime;
    }
    tickOnce() {
      console.log("\n\n ---------- STEP ---------- \n\n");
      this.paused = true;
      cancelAnimationFrame(this.tickRAF);
      clearInterval(this.slowTimer);
      this.time = Date.now() / 1000;
      this.appTime = this.time - this.startTime;
      this.dT = 0.016;
      this.updateListeners();
      this.pTime = this.time;
      this.tick30();
    }
    updateListeners() {
      this.listeners.map(e => e(this.dT, this.appTime));
    }
    addListener(e) {
      if (!this.listeners.includes(e)) {
        this.listeners.push(e);
      }
    }
    removeListener(e) {
      let t = this.listeners.indexOf(e);
      if (t >= 0) {
        this.listeners.splice(t, 1);
      }
    }
    updateSlowListeners() {
      this.slowListeners.map(e => e(this.slowdT, this.appTime));
    }
    addSlowListener(e) {
      if (!this.slowListeners.includes(e)) {
        this.slowListeners.push(e);
      }
    }
    removeSlowListener(e) {
      let t = this.slowListeners.indexOf(e);
      if (t >= 0) {
        this.slowListeners.splice(t, 1);
      }
    }
    updateStateListeners() {
      this.stateListeners.map(e => e(this.paused));
    }
    addStateListener(e) {
      if (!this.stateListeners.includes(e)) {
        this.stateListeners.push(e);
      }
    }
    removeStateListener(e) {
      let t = this.stateListeners.indexOf(e);
      if (t >= 0) {
        this.stateListeners.splice(t, 1);
      }
    }
    updateBlurListeners() {
      this.blurListeners.map(e => e(this.blurred));
    }
    addBlurListener(e) {
      if (!this.blurListeners.includes(e)) {
        this.blurListeners.push(e);
      }
    }
    removeBlurListener(e) {
      let t = this.blurListeners.indexOf(e);
      if (t >= 0) {
        this.blurListeners.splice(t, 1);
      }
    }
  }();
  const re = {};
  let he = window.location.search.substring(1).split("&");
  for (let ku of he) {
    let e = ku.split("=");
    if (e[0].length) {
      try {
        re[e[0]] = JSON.parse(e[1]);
      } catch (Cu) {
        re[e[0]] = e[1].toString();
      }
    }
  }
  var le = re;
  let de = le.autodrive == 1;
  if (!de && le.autodrive !== false) {
    de = window.localStorage.getItem("has-autodrive") !== null;
  }
  const WR_openNoAuto = () => {
    try {
      return !!(typeof window !== "undefined" && window.WorldRoads && window.WorldRoads._open && window.WorldRoads._open());
    } catch (wrErr) {
      return false;
    }
  };
  if (de && WR_openNoAuto()) {
    de = false;
  }
  var ce = new class extends l {
    set(e) {
      if (e && WR_openNoAuto()) {
        super.set(false);
        return;
      }
      super.set(e);
      if (e) {
        window.localStorage.setItem("has-autodrive", true);
      } else {
        window.localStorage.removeItem("has-autodrive");
      }
    }
  }(de);
  var pe = i.p + "static/media/surface_hit.8d170970.wav";
  var ue = i.p + "static/media/auto_on.b61cfb94.mp3";
  var ge = i.p + "static/media/auto_off.5f03ab8c.mp3";
  r.b.prototype.stop = function () {
    if (this.hasPlaybackControl !== false) {
      this._progress = 0;
      if (this.source) {
        this.source.stop();
        this.source.onended = null;
      }
      this.isPlaying = false;
      return this;
    }
    console.warn("THREE.Audio: this Audio has no playback control.");
  };
  r.b.prototype.setVolumeStoppable = function (e) {
    this.gain.gain.setTargetAtTime(e, this.context.currentTime, 0.01);
    if (!this.isPlaying && e > 0) {
      this.play();
    } else if (this.isPlaying && e == 0) {
      this.pause();
    }
    return this;
  };
  const me = {
    bonk: {
      src: pe,
      sound: null
    },
    autoOn: {
      src: ue,
      sound: null,
      vol: 0.5
    },
    autoOff: {
      src: ge,
      sound: null,
      vol: 0.5
    }
  };
  var xe = new class {
    constructor() {
      this.loader = new r.d();
      this.hasInit = false;
      this.muted = false;
      this.prevLevel = 0.5;
      this.onAutodriveBound = this.onAutodrive.bind(this);
      this.onLevelChangedBound = this.onLevelChanged.bind(this);
      this.wasMuted = false;
      this.onTickerStateBound = this.onTickerState.bind(this);
      this.fadeInBound = this.fadeIn.bind(this);
      this.fadeCounter = 0;
      this.fadeTime = 1;
      this.initListeners = [];
      this.listener = new r.c();
      oe.addStateListener(this.onTickerStateBound);
      oe.addBlurListener(this.onTickerStateBound);
      this.listener.setMasterVolume(ie.AudioLevel);
      this.prevLevel = ie.AudioLevel;
      ie.addListener(q.AudioLevel, this.onLevelChangedBound);
      ce.addListener(this.onAutodriveBound);
    }
    onAutodrive(e) {
      if (e) {
        this.play("autoOn");
      } else {
        this.play("autoOff");
      }
    }
    onLevelChanged(e) {
      this.muted = e == 0;
      this.listener.setMasterVolume(e);
    }
    onTickerState(e) {
      if (oe.paused || oe.blurred) {
        this.wasMuted = this.muted;
        this.listener.setMasterVolume(0);
      } else if (!this.wasMuted) {
        this.listener.setMasterVolume(ie.AudioLevel);
      }
    }
    init() {
      if (this.hasInit) {
        return;
      }
      let e;
      if (this.listener.context.state !== "running") {
        this.listener.context.resume();
        this.listener.setMasterVolume(0);
        oe.addListener(this.fadeInBound);
      }
      for (let t in me) {
        e = me[t];
        this.loadAudio(e);
      }
      this.hasInit = true;
      for (let t of this.initListeners) {
        t();
      }
    }
    fadeIn(e) {
      this.fadeCounter += e;
      let t = Math.min(ie.AudioLevel, this.fadeCounter / this.fadeTime);
      this.listener.setMasterVolume(t);
      if (this.fadeCounter / this.fadeTime >= 1) {
        oe.removeListener(this.fadeInBound);
      }
    }
    play(e) {
      if (e in me && me[e].sound) {
        if (me[e].sound.isPlaying) {
          me[e].sound.stop();
        }
        me[e].sound.play();
      }
    }
    loadAudio(e) {
      let t = new r.b(this.listener);
      this.loader.load(e.src, i => {
        t.setBuffer(i);
        e.sound = t;
        if (e.vol) {
          t.setVolume(e.vol);
        }
      });
    }
    getAudio(e, t) {
      let i = new r.b(this.listener);
      this.loader.load(e, e => {
        i.setBuffer(e);
        t(i);
      });
    }
    getPositionalAudio(e, t, i = null) {
      if (i == null) {
        i = new r.M(this.listener);
      }
      this.loader.load(e, e => {
        i.setBuffer(e);
        t(i);
      });
    }
    mute() {
      this.muted = true;
      this.listener.setMasterVolume(0);
    }
    unmute() {
      this.muted = false;
      this.listener.setMasterVolume(1);
    }
    toggleMute() {
      if (oe.paused) {
        this.wasMuted = !this.wasMuted;
      } else {
        this.muted = !this.muted;
        if (this.muted && ie.AudioLevel > 0) {
          this.prevLevel = ie.AudioLevel;
        }
        ie.set(q.AudioLevel, this.muted ? 0 : this.prevLevel);
      }
    }
    addInitListener(e) {
      this.initListeners.push(e);
    }
  }();
  const ve = "reset";
  const we = "modelChanged";
  const fe = "headlights";
  class be extends r.G {
    constructor() {
      super();
      this.listeners = {};
      this.headlightColour = 16777215;
      this.geo = new r.G();
      this.pPosition = new r.W();
      this.frontAxlePosition = new r.W();
      this.fwd = new r.W();
      this.accel = new r.W();
      this.pVel = new r.W();
      this.vel = new r.W();
      this.velDir = new r.W();
      this.speed = 0;
      this.steer = 0;
      this.steerL = 0;
      this.steerR = 0;
      this.direction = 0;
      this.drive = 0;
      this.braking = false;
      this.handbrake = false;
      this.heading = 0;
      this.gradient = 0;
      this.roll = 0;
      this.pitch = 0;
      this.headlights = true;
      this.headlightsManual = false;
      this.downforce = 0;
      this.brakeForce = 0;
      this.brakeLerp = 0;
      this.slip = 0;
      this.speedLerp = 0;
      this.powerLerp = 0;
      this.motionHeading = 0;
      this.wrongWay = false;
      this.rockLonTarget = 0;
      this.rockLon = 0;
      this.rockLatTarget = 0;
      this.rockLat = 0;
      this.lights = {
        left: {
          light: null,
          target: null
        },
        right: {
          light: null,
          target: null
        }
      };
      this.hasInit = false;
      this.steerDifferential = 1;
      this.rearSteerDifferential = 1;
      this.frSteerDifferential = 1;
      this.intensityFactor = 1;
      this.headlightIntensity = 1;
      this.add(this.geo);
      this.lightsContainer = new r.G();
      let e = new r.G();
      let t = new r.T(16777215, 1, 80, 0.5, 0.5, 1.8);
      t.target = e;
      this.lights.left.light = t;
      this.lights.left.target = e;
      let i = new r.G();
      this.lights.right.target = i;
      let s = t.clone();
      s.target = i;
      this.lights.right.light = s;
      this.lightsContainer.add(t);
      this.lightsContainer.add(s);
      this.lightsContainer.add(e);
      this.lightsContainer.add(i);
      this.add(this.lightsContainer);
      this.setHeadlightColour(this.headlightColour);
      this.frustumCulled = false;
      this.matrixAutoUpdate = false;
      this.matrixWorldAutoUpdate = false;
      this.hasInit = true;
    }
    setHeadlightColour(e) {
      this.headlightColour = e;
      this.lights.left.light.color.setHex(e);
      this.lights.right.light.color.setHex(e);
    }
    update() {}
    reset() {
      this.pPosition.copy(this.position);
      this.speed = 0;
      this.pVel.set(0, 0, 0);
      this.vel.set(0, 0, 0);
      this.velDir.set(0, 0, 0);
      this.accel.set(0, 0, 0);
      this.steer = 0;
      this.steerL = 0;
      this.steerR = 0;
      this.drive = 0;
      this.direction = 0;
      this.braking = false;
      this.handbrake = false;
      this.downforce = 0;
      this.brakeForce = 0;
      this.brakeLerp = 0;
      this.speedLerp = 0;
      this.powerLerp = 0;
      this.wrongWay = false;
      this.slip = 0;
      this.frontAxlePosition.copy(this.position);
      this.fireEvent("reset");
    }
    updateSteer() {
      let e = Math.sin(this.steer);
      let t = Math.cos(this.steer) * this.wheels.length * 2;
      let i = this.wheels.length * 2 * e / (t - this.wheels.width * e);
      let s = this.wheels.length * 2 * e / (t + this.wheels.width * e);
      this.steerL = Math.atan(i);
      this.steerR = Math.atan(s);
      this.frSteerDifferential = this.wheels.length / Math.sin(this.steer) / (this.wheels.length / Math.tan(this.steer)) || 1;
      if (!this.bike) {
        this.steerDifferential = this.wheels.length / Math.sin(this.steerL) / (this.wheels.length / Math.sin(this.steerR)) || 1;
        this.rearSteerDifferential = this.wheels.length / i / (this.wheels.length / s) || 1;
        this.frSteerDifferential = this.wheels.length / Math.sin(this.steer) / (this.wheels.length / Math.tan(this.steer)) || 1;
        this.steerDifferential *= this.frSteerDifferential;
        this.rearSteerDifferential /= this.frSteerDifferential;
      }
    }
    setModel(e) {
      this.reset();
      this.metrics = e.metrics;
      this.wheels = e.wheels;
      this.cameras = e.cameras;
      this.bike = !!e.bike;
      if (this.hasInit) {
        this.lights.left.light.position.copy(this.metrics.headlightPos);
        this.lights.left.target.position.copy(this.metrics.headlightPos);
        this.lights.left.target.position.z += 1;
        this.lights.left.target.position.y -= 0.05;
        this.lights.right.light.position.copy(this.lights.left.light.position);
        this.lights.right.light.position.x *= -1;
        this.lights.right.target.position.copy(this.lights.left.target.position);
        this.lights.right.target.position.x *= -1;
      }
      this.fireEvent(we);
    }
    setHeadlights(e, t = false) {
      if (typeof window !== "undefined" && window.VehicleState && window.VehicleState._benchmark && !window.VehicleState._applying) {
        try { if (window.PromptDriveBridge) window.PromptDriveBridge.emit("vehicleExternalAttempt", { field: "head_lights_low_beams", source: "engine" }); } catch (_e) {}
        return;
      }
      if (!!e || !!t || !this.headlights || !this.headlightsManual) {
        this.headlightsManual = (this.headlightsManual || t) && e;
        this.headlights = e;
        this.intensityFactor = e ? 1 : 0;
        this.setHeadlightIntensity(this.headlightIntensity);
        this.fireEvent(fe);
      }
    }
    setHeadlightIntensity(e) {
      this.headlightIntensity = e;
      this.lights.right.light.intensity = e * this.intensityFactor;
      this.lights.left.light.intensity = e * this.intensityFactor;
    }
    fireEvent(e, t = null) {
      if (e in this.listeners) {
        this.listeners[e].map(e => e(t));
      }
    }
    addListener(e, t) {
      if (!(e in this.listeners)) {
        this.listeners[e] = [];
      }
      this.listeners[e].push(t);
    }
    removeListener(e, t) {
      if (!(e in this.listeners)) {
        return;
      }
      let i = this.listeners[e].indexOf(t);
      if (i >= 0) {
        this.listeners[e].splice(i, 1);
      }
    }
  }
  var Ae = new be();
  var ye = i.p + "static/media/rolling_06.ca3a3b85.mp3";
  var Ie = i.p + "static/media/veh_accel_06.9e103abb.mp3";
  var Se = i.p + "static/media/veh_car.9991c48a.svg";
  var Me = i.p + "static/media/veh_bus.9b1fce50.svg";
  var De = i.p + "static/media/veh_bike.af1bd6f4.svg";
  var Ce = i.p + "static/media/roadster-07b_map.9b87de0b.jpg";
  const ke = {
    Chase: {
      pitch: {
        near: 0.3,
        far: 0.2
      },
      yOffset: {
        near: 0.8,
        far: 1
      },
      posOffset: [0, 0, 1.4],
      range: {
        near: 4,
        far: 4.75
      },
      farSpeed: 45,
      smoothFactor: 1.5
    },
    ChaseFar: {
      pitch: {
        near: 0.25,
        far: 0.15
      },
      yOffset: {
        near: 1,
        far: 2
      },
      posOffset: [0, 0, 1.4],
      range: {
        near: 6,
        far: 9
      },
      farSpeed: 45,
      smoothFactor: 1.25
    },
    FirstPerson: {
      pitch: {
        near: 0.05,
        far: 0.05
      },
      yOffset: {
        near: 0.7,
        far: 0.7
      },
      posOffset: [0, 0.45, 3.2],
      range: {
        near: 0.75,
        far: 0.75
      },
      farSpeed: 45,
      smoothFactor: 0.3
    },
    Bonnet: {
      pitch: {
        near: 0.05,
        far: 0.05
      },
      yOffset: {
        near: 0.6,
        far: 0.6
      },
      posOffset: [0, 0.4, 3.4],
      range: {
        near: 0,
        far: 0
      },
      farSpeed: 45,
      smoothFactor: 0.3,
      hideVehicle: true
    }
  };
  const Ne = {
    Debug: {
      enabled: false,
      name: "Debug",
      skins: [],
      bodyObj: i(20),
      wheelObj: i(21),
      icon: Se,
      audio: {
        roll: ye,
        engine: Ie
      },
      wheels: {
        tyreWidth: 0.1,
        width: 1.36,
        widthHalf: 0.68,
        length: 2.75,
        radius: 0.342665,
        circumference: 2.1,
        travel: 0.07
      },
      metrics: {
        shadowMapSize: 4,
        accel: 9,
        reverse: 5,
        jerk: 48,
        brake: 8,
        mass: 700,
        maxSteer: 0.68,
        axleHeight: 0.342665,
        dampening: 0.04,
        rockFactor: 4,
        drag: 0.001,
        topSpeed: 45,
        rollResistance: 0.06,
        steerInterval: 1,
        slipBase: 0.1,
        slipMod: 0.05,
        aeroFactor: 0.5,
        headlightPos: {
          x: 0.64,
          y: 0.7,
          z: 3.1
        }
      },
      cameras: ke
    },
    Bike: {
      enabled: false,
      name: "Bike",
      skins: [],
      bike: true,
      bodyObj: i(34),
      wheelObj: i(35),
      icon: De,
      audio: {
        roll: ye,
        engine: Ie
      },
      materials: {},
      wheels: {
        tyreWidth: 0.077,
        width: 0,
        widthHalf: 0,
        length: 1.95,
        radius: 0.26,
        circumference: 1.63,
        travel: 0.07
      },
      metrics: {
        shadowMapSize: 4,
        steerSpeed: 1.57,
        accel: 11,
        reverse: 5,
        jerk: 48,
        brake: 8,
        mass: 700,
        steerAccel: 8,
        maxSteer: 0.4,
        dampening: 0.08,
        rockFactor: 5,
        drag: 0.001,
        topSpeed: 53,
        rollResistance: 0.04,
        steerInterval: 1.8,
        slipBase: 1,
        slipMod: 0,
        aeroFactor: 0.4,
        headlightPos: {
          x: 0.3,
          y: 0.75,
          z: 2.25
        }
      },
      cameras: {
        Chase: {
          pitch: {
            near: 0.3,
            far: 0.2
          },
          yOffset: {
            near: 0.8,
            far: 1
          },
          posOffset: [0, 0, 1],
          range: {
            near: 3.5,
            far: 4.5
          },
          farSpeed: 50,
          smoothFactor: 0.85,
          hideVehicle: false
        },
        ChaseFar: {
          pitch: {
            near: 0.25,
            far: 0.15
          },
          yOffset: {
            near: 1,
            far: 2
          },
          posOffset: [0, 0, 1],
          range: {
            near: 6,
            far: 9
          },
          farSpeed: 50,
          smoothFactor: 0.65
        },
        FirstPerson: {
          pitch: {
            near: 0.05,
            far: 0.05
          },
          yOffset: {
            near: 0.7,
            far: 0.7
          },
          posOffset: [0, 0.4, 2.3],
          range: {
            near: 0.75,
            far: 0.75
          },
          farSpeed: 50,
          smoothFactor: 0.2,
          hideVehicle: true
        }
      }
    },
    Bus: {
      enabled: true,
      name: "Coach",
      skins: [],
      bodyObj: i(36),
      wheelObj: i(37),
      icon: Me,
      audio: {
        roll: ye,
        engine: Ie
      },
      wheels: {
        tyreWidth: 0.2,
        width: 2.24,
        widthHalf: 1.12,
        length: 5.47,
        radius: 0.3955,
        circumference: 2.485,
        travel: 0.16
      },
      metrics: {
        shadowMapSize: 8,
        steerSpeed: 0.45,
        accel: 6,
        reverse: 5,
        jerk: 12,
        brake: 4,
        mass: 1400,
        steerAccel: 6,
        maxSteer: 0.65,
        axleHeight: 0.3955,
        dampening: 0.06,
        rockFactor: 5,
        drag: 0.002,
        topSpeed: 32,
        rollResistance: 0.03,
        steerInterval: 2,
        slipBase: 1,
        slipMod: 0.25,
        aeroFactor: 0,
        headlightPos: {
          x: 0.75,
          y: 0.75,
          z: 7.25
        }
      },
      cameras: {
        Chase: {
          pitch: {
            near: 0.35,
            far: 0.3
          },
          yOffset: {
            near: 1.6,
            far: 2.6
          },
          posOffset: [0, 0, 2.7],
          range: {
            near: 9,
            far: 11
          },
          farSpeed: 30,
          smoothFactor: 1.6
        },
        ChaseFar: {
          pitch: {
            near: 0.4,
            far: 0.3
          },
          yOffset: {
            near: 2,
            far: 4
          },
          posOffset: [0, 0, 2.7],
          range: {
            near: 14,
            far: 16
          },
          farSpeed: 30,
          smoothFactor: 1.4
        },
        FirstPerson: {
          pitch: {
            near: 0.05,
            far: 0.05
          },
          yOffset: {
            near: 1.8,
            far: 1.8
          },
          posOffset: [0, 0, 6.6],
          range: {
            near: 0.75,
            far: 0.75
          },
          farSpeed: 30,
          smoothFactor: 0.4,
          hideVehicle: true
        }
      }
    },
    Roadster: {
      enabled: true,
      name: "Roadster",
      bodyObj: i(38),
      wheelObj: i(39),
      steerObj: i(40),
      dashObj: i(41),
      map: Ce,
      icon: Se,
      audio: {
        roll: ye,
        engine: Ie
      },
      wheels: {
        tyreWidth: 0.1,
        width: 1.36,
        widthHalf: 0.68,
        length: 2.75,
        radius: 0.342665,
        circumference: 2.1,
        travel: 0.07
      },
      skins: {
        basic: {
          body: 16316664
        }
      },
      metrics: {
        shadowMapSize: 4,
        steerSpeed: 1.57,
        accel: 9,
        reverse: 5,
        jerk: 64,
        brake: 8,
        mass: 700,
        steerAccel: 12,
        maxSteer: 0.68,
        axleHeight: 0.342665,
        dampening: 0.04,
        rockFactor: 4,
        drag: 0.001,
        topSpeed: 45,
        rollResistance: 0.06,
        steerInterval: 1,
        slipBase: 0.2,
        slipMod: 0.1,
        aeroFactor: 0.4,
        headlightPos: {
          x: 0.64,
          y: 0.7,
          z: 3.1
        },
        steeringPos: {
          x: 0.32,
          y: 0.82,
          z: 1.75
        },
        steeringAngle: 0.3
      },
      cameras: {
        ...ke,
        Bonnet: {
          pitch: {
            near: 0.05,
            far: 0.05
          },
          yOffset: {
            near: 0.7,
            far: 0.7
          },
          posOffset: [0, 0.45, 3.2],
          range: {
            near: 0.75,
            far: 0.75
          },
          farSpeed: 45,
          smoothFactor: 0.3
        },
        Hood: {
          pitch: {
            near: 0.05,
            far: 0.05
          },
          yOffset: {
            near: 0.6,
            far: 0.6
          },
          posOffset: [0, 0.4, 3.4],
          range: {
            near: 0,
            far: 0
          },
          farSpeed: 45,
          smoothFactor: 0.3,
          hideVehicle: true
        },
        FirstPerson: {
          isFirstPerson: true,
          nearPlane: 0.08,
          pitch: {
            near: 0.025,
            far: 0.025
          },
          yOffset: {
            near: 0.7,
            far: 0.7
          },
          posOffset: [0.32, 1.08, 1.3],
          range: {
            near: 0.75,
            far: 0.75
          },
          farSpeed: 45,
          smoothFactor: 0
        }
      }
    },
    Truck: {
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
    Shuttle: {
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
      name: "Rover",
      skins: [],
      bodyObj: i(20),
      wheelObj: i(21),
      icon: Se,
      audio: {
        roll: ye,
        engine: Ie
      },
      materials: {},
      wheels: {
        tyreWidth: 0.25,
        width: 2,
        widthHalf: 1,
        length: 3,
        radius: 0.4,
        circumference: 2.513,
        travel: 0.15
      },
      metrics: {
        shadowMapSize: 4,
        steerSpeed: 1.57,
        accel: 7,
        reverse: 5,
        jerk: 48,
        brake: 8,
        mass: 700,
        steerAccel: 12,
        maxSteer: 0.68,
        axleHeight: 0.4,
        dampening: 0.03,
        rockFactor: 5,
        drag: 0.001,
        topSpeed: 35,
        rollResistance: 0.06,
        steerInterval: 1,
        slipBase: 0.1,
        slipMod: 0.05,
        aeroFactor: 0.5,
        headlightPos: {
          x: 0.64,
          y: 0.7,
          z: 3.1
        }
      },
      cameras: ke
    }
  };
  const je = {
    Roadster: Ne.Roadster,
    Truck: Ne.Truck,
    Shuttle: Ne.Shuttle,
    Debug: Ne.Debug
  };
  const ze = ["Roadster", "Truck", "Shuttle"];
  const Oe = 0;
  const Le = 1;
  const Re = 2;
  const Te = [270, 360, 450, 720, 900];
  const Pe = {
    type: "config-vehicle-type",
    mode: "config-vehicle-mode",
    input: "config-vehicle-input",
    side: "config-vehicle-side",
    seat: "config-vehicle-seat",
    steerRotation: "config-vehicle-steer-angle",
    steerRotationIndex: "config-vehicle-steer-index",
    gripFactor: "config-vehicle-grip",
    speedFactor: "config-vehicle-speed",
    seatAdjustment: "config-vehicle-seat-adjustment",
    seatHeight: "config-vehicle-seat-height",
    showWheel: "config-vehicle-show-wheel",
    showConsole: "config-vehicle-show-console",
    passengerSeat: "config-vehicle-passenger-seat",
    autodriveSide: "config-autodrive-side",
    autodriveSideIndex: "config-autodrive-side-index"
  };
  const Ge = {
    type: "Roadster",
    mode: 0,
    input: 0,
    side: 0,
    seat: 0,
    steerRotationIndex: 0,
    steerRotation: 270,
    gripFactor: 1,
    speedFactor: 1,
    showWheel: true,
    showConsole: true,
    passengerSeat: 0,
    seatAdjustment: 0,
    seatHeight: 0,
    autodriveSide: -1,
    autodriveSideIndex: 0
  };
  const Be = {
    mode: {
      readable: "Drive Mode",
      desc: "Controls which wheels receive acceleration power",
      type: u.Enum,
      default: Oe,
      labels: ["All-wheel drive", "Front-wheel drive", "Rear-wheel drive"],
      onSet: e => We.set("mode", e)
    },
    autodriveSideIndex: {
      readable: "Autodrive lane",
      type: u.Enum,
      default: 0,
      labels: ["Left", "None", "Right"],
      onSet: e => {
        We.set("autodriveSideIndex", e);
        We.set("autodriveSide", e - 1);
      }
    },
    gripFactor: {
      readable: "Tyre grip factor",
      desc: "Lower values will be more slippery",
      type: u.FloatRange,
      default: 1,
      min: 0.25,
      max: 3,
      precision: 2,
      onSet: e => We.set("gripFactor", e)
    },
    speedFactor: {
      readable: "Speed factor",
      desc: "Alter the motor power",
      type: u.FloatRange,
      default: 1,
      min: 0.5,
      max: 2,
      precision: 2,
      onSet: e => We.set("speedFactor", e)
    },
    side: {
      readable: "Interior: Driver side",
      type: u.Boolean,
      default: true,
      labels: ["right", "left"],
      onSet: e => We.set("side", e ? 1 : 0)
    },
    seat: {
      readable: "Interior: Seat",
      type: u.Boolean,
      default: true,
      labels: ["driver", "passenger"],
      onSet: e => We.set("seat", e ? 1 : 0)
    },
    showWheel: {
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
    passengerSeat: {
      readable: "Shuttle: Passenger seat",
      desc: "Where the in-cabin camera sits in the driverless shuttle",
      type: u.Enum,
      default: 0,
      labels: ["Rear bench, window", "Rear bench, centre", "Front bench, facing back", "Standing, by the door"],
      onSet: e => We.set("passengerSeat", e)
    },
    steerRotationIndex: {
      readable: "Interior: Max wheel rotation",
      desc: "Adjusts the range of animation of the steering wheel (visual only)",
      type: u.Enum,
      default: 0,
      labels: Te,
      onSet: e => {
        We.set("steerRotationIndex", e);
        We.set("steerRotation", Te[e]);
      }
    },
    seatAdjustment: {
      readable: "Interior: Seat adjustment",
      desc: "Slide the camera forwards/backwards in first-person view",
      type: u.FloatRange,
      default: 0,
      min: -0.25,
      max: 0.25,
      precision: 2,
      onSet: e => We.set("seatAdjustment", e)
    },
    seatHeight: {
      readable: "Interior: Seat height",
      desc: "Slide the camera up/down in first-person view",
      type: u.FloatRange,
      default: 0,
      min: -0.05,
      max: 0.05,
      precision: 2,
      onSet: e => We.set("seatHeight", e)
    }
  };
  const We = new class extends p {
    constructor() {
      super();
      this.value = Ge;
      this.loadConfig();
    }
    set(e, t) {
      super.set(e, t);
      window.localStorage.setItem(Pe[e], t);
    }
    resetMemory() {
      for (let e in this.value) {
        window.localStorage.setItem(Pe[e], Ge[e]);
      }
    }
    loadConfig() {
      let e;
      let t;
      for (t in this.value) {
        e = localStorage.getItem(Pe[t]);
        if (e !== null) {
          if (t !== "type") {
            try {
              e = JSON.parse(window.localStorage.getItem(Pe[t]));
            } catch (Cu) {
              console.warn("Failed to load setting from storage: ", t);
              e = Ge[t];
            }
          }
        } else {
          e = Ge[t];
        }
        if (t === "type" && !(e in je)) {
          e = Ge.type;
        }
        this[t] = e;
        console.log("VehicleConfig: Load ", t, e);
        this.set(t, e);
      }
    }
  }();
  var Fe = We;
  const Ee = () => Date.now().toString(16).substring(3);
  let Ze = Ee();
  let He = 0;
  let Qe = window.location.search.substring(1).split("&");
  let Ye = localStorage.getItem("seed");
  if (Ye) {
    console.log("Restoring seed from local storage");
    Ze = Ye;
    let e = localStorage.getItem("config-scene-topography") || "normal";
    let t = Ze + "?" + e;
    let i = 0;
    try {
      i = JSON.parse(localStorage.getItem(t)) || 0;
      console.log("Restoring saved progress to node ", i);
    } catch (Cu) {
      console.warn("Could not load saved progress for seed ", Ze);
    }
    He = i;
  }
  if (Qe.length) {
    for (let ku of Qe) {
      let e = ku.split("=");
      if (e[0] == "seed") {
        console.log("Overriding seed with querystring");
        Ze = e[1];
      } else if (e[0] == "node") {
        console.log("Overriding start node with querystring");
        try {
          He = JSON.parse(e[1]);
        } catch (Cu) {
          console.error("Invalid start node param");
        }
      }
    }
  }
  localStorage.setItem("seed", Ze);
  const Ve = (e = null, t = false) => {
    if (e === null) {
      e = Ee();
    }
    return (e = e.toString()) == Ze || !Ue(e) && (localStorage.setItem("seed", e), t && window.location.reload(), Ze = e, true);
  };
  const Ue = e => {
    let t = e.toString();
    return (!!(t.length <= 0) || !!t.includes("?") || !!t.includes(" ")) && (console.warn("Invalid seed ", t), true);
  };
  Ze = Ze.toString();
  console.log("SEED: ", Ze);
  Ye = localStorage.getItem("start-node");
  if (Ye) {
    console.log("Restoring starting node as ", Ye);
    try {
      He = JSON.parse(Ye);
    } catch (Cu) {
      console.warn("Failed to retrieve intial node from ls");
    }
  }
  localStorage.removeItem("start-node");
  if (He > 0) {
    He -= 5;
  }
  var Xe = "\n\n  uniform sampler2D noiseMap;\n  uniform bool isNight;\n\n  attribute float variant;\n  // attribute vec3 groundNormal;\n  attribute float shadow;\n\n  #define SPRITE_NORMAL vec3(0.0, 1.0, 0.0);\n\n  varying vec2 vUvOffset;\n  varying float vShadow;\n  varying float vNoise;\n\n  varying float vLightGrass;\n  varying float vDarkGrass;\n  #ifdef TREES\n    uniform bool highDef;\n  #endif\n\n";
  var Je = "\n\n  // Get uvLookup  from variant\n\n  /* Indexed into the texture as such:\n\n    2 | 3\n    - + -\n    0 | 1\n\n  */\n\n  vShadow = 1.0 - shadow;\n\n  // Common pieces for bush and grass\n  #if defined(GRASS) || defined(BUSH)\n    // We're only interested in the INSTANCE position for this, not vertex pos\n    vec4 wPos = modelMatrix * instanceMatrix * vec4(1.0);\n\n    float fade = texture2D(noiseMap, vec2(\n      wPos.x / 100.0,\n      wPos.z / 100.0\n    )).r;\n\n    float fade0 = texture2D(noiseMap, vec2(\n      wPos.x / 800.0,\n      wPos.z / 800.0\n    )).r;\n\n    float fade1 = texture2D(noiseMap, vec2(\n      wPos.x / 6400.0,\n      wPos.z / 6400.0\n    )).r;\n\n    fade0 = min(max(0.0,(fade0 - 0.25) * 2.0), 1.0);\n    float fade1b = min(max(0.0,(fade1 - 0.25) * 2.0), 1.0);\n\n    float heightVal = min(1.0, wPos.y/100.0);\n\n    vDarkGrass = 1.0;//1.1 - fade1b * 0.1;\n    vLightGrass = max(0.0, fade1b * heightVal * (fade0 + heightVal));\n\n    if(variant < 2.0) {\n      vLightGrass *= variant / 4.0 + 0.5;\n    }\n\n    #ifdef GRASS\n      float vari = 2.0;\n      if(shadow > 0.1) {\n        vari = floor(fade * 2.0) + 2.0;\n      }\n\n    #endif\n\n    #ifdef BUSH\n      float vari = variant; // Use given actual type for bushes maybe?\n    #endif\n\n    vUvOffset.x = mod(vari, 2.0) * 0.5;\n    vUvOffset.y = floor(vari / 2.0) * 0.5;\n\n  #endif\n\n  // Grass specific pieces\n  #ifdef GRASS\n\n    vNoise = fade;\n\n    if((vLightGrass + vNoise / 10.0 > 0.5 || fade < 0.25) && variant > 0.8) {\n      // 0, 0 for lower left, which is the pale hay type\n      vUvOffset *= 0.0;\n    }\n\n    //// HEATHER\n\n    heightVal =\n      min(1.0, wPos.y / 170.0)\n      *\n      fade1\n      *\n      (texture2D(noiseMap, vec2(\n        wPos.x / 1200.0,\n        wPos.z / 1200.0\n      )).r / 2.0 + 0.5);\n\n    heightVal = smoothstep(0.47, 0.53, heightVal) * fade0;\n\n    if(heightVal > 0.5 && variant > 0.8) {\n\n      // Sink the bush at the edges of the heather patch\n      transformed.y -= 1.0 - heightVal;\n\n      vUvOffset.x = 0.5;\n      vUvOffset.y = 0.0;\n      vLightGrass = 1.0 - heightVal;// - 0.5) * 2.0;\n      vDarkGrass = 1.0;\n    }\n\n  #endif\n\n\n  #ifdef TREES\n\n    vec4 wPos = modelMatrix * instanceMatrix * vec4( 1.0 );\n\n    vNoise = texture2D(noiseMap, vec2(\n      wPos.x / 4000.0,\n      wPos.z / 4000.0\n    )).r\n    *\n    texture2D(noiseMap, vec2(\n      wPos.x / 800.0,\n      wPos.z / 800.0\n    )).r;\n    // *\n    // (min(1.0, wPos.y / 25.0)) * 2.0\n    // -\n    // 0.5;\n\n    // vNoise *= 0.4;\n\n    // float vari = texture2D(noiseMap, vec2(\n    //   wPos.x / 200.0,\n    //   wPos.z / 200.0\n    // )).r;\n    //\n    // // Manually sample ranges\n    // if(vari < 0.4) {\n    //   vari = 0.0;\n    // } else if(vari < 0.6) {\n    //   vari = 1.0;\n    // } else {\n    //   vari = 2.0;\n    // }\n\n    // abuse vShadow for more texture\n    if(highDef) {\n      vShadow = texture2D(noiseMap, vec2(\n        wPos.x / 20.0,\n        wPos.z / 20.0\n      )).r - 0.5;\n    }\n\n    vUvOffset.x = mod(variant, 2.0) * 0.5;\n    vUvOffset.y = floor(variant / 2.0) * 0.5;\n\n  #endif\n\n  #ifdef AUTO_NORMAL\n    vNormal = SPRITE_NORMAL;\n  #endif\n";
  var qe = "\n  varying vec2 vUvOffset;\n  varying float vShadow;\n  varying float vNoise;\n\n  varying float vLightGrass;\n  varying float vDarkGrass;\n\n  uniform vec4 colouration;\n\n  #ifdef TREES\n    uniform sampler2D mapb;\n    uniform bool highDef;\n  #endif\n";
  var Ke = "\n\nvec4 texelColor = texture2D( map, vUv + vUvOffset );\n\n  #ifdef GRASS\n    texelColor += colouration * vLightGrass * vNoise;\n    texelColor.rgb *= vDarkGrass;\n    texelColor.rgb *= vShadow;\n  #endif\n\n  #ifdef BUSH\n    texelColor.rgb *= 1.0 - (vLightGrass * 0.1);\n    texelColor.rgb *= vShadow;\n  #endif\n\n  #ifdef TREES\n    // Possibly use a second set\n    if(highDef == true) {\n      if(vNoise > 0.25) {\n        texelColor = texture2D( mapb, vUv + vUvOffset );\n      }\n      texelColor += colouration * vShadow;\n    }\n  #endif\n\n  diffuseColor *= texelColor;\n";
  const _e = new r.U();
  const $e = (e, t = 1, i = r.O) => {
    let s = _e.load(e);
    s.wrapS = i;
    s.wrapT = i;
    s.anisotropy = t;
    return s;
  };
  const et = (e, t = {}) => {
    for (let i in t) {
      e.userData[i] = {
        value: t[i]
      };
    }
    e.userData.isNight = {
      value: false
    };
    return i => {
      for (let s in t) {
        i.uniforms[s] = e.userData[s];
      }
      i.uniforms.isNight = e.userData.isNight;
      i.vertexShader = i.vertexShader.replace("#define STANDARD", "#define STANDARD\n" + Xe);
      i.vertexShader = i.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n" + Je);
      i.fragmentShader = i.fragmentShader.replace("#define STANDARD", "#define STANDARD\n" + qe);
      i.fragmentShader = i.fragmentShader.replace("#include <normal_fragment_begin>", "\n  float faceDirection = -1.0;\n  vec3 normal = normalize(vNormal);\n  vec3 geometryNormal = normal;\n");
      i.fragmentShader = i.fragmentShader.replace("#include <map_fragment>", Ke);
      i.fragmentShader = i.fragmentShader.replace("#include <lights_fragment_begin>", "\n/**\n * This is a template that can be used to light a material, it uses pluggable\n * RenderEquations (RE)for specific lighting scenarios.\n *\n * Instructions for use:\n * - Ensure that both RE_Direct, RE_IndirectDiffuse and RE_IndirectSpecular are defined\n * - If you have defined an RE_IndirectSpecular, you need to also provide a Material_LightProbeLOD. <---- ???\n * - Create a material parameter that is to be passed as the third parameter to your lighting functions.\n *\n * TODO:\n * - Add area light support.\n * - Add sphere light support.\n * - Add diffuse light probe (irradiance cubemap) support.\n */\n\nGeometricContext geometry;\n\ngeometry.position = - vViewPosition;\ngeometry.normal = normal;\ngeometry.viewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );\n\n#ifdef USE_CLEARCOAT\n\n\tgeometry.clearcoatNormal = clearcoatNormal;\n\n#endif\n\n#ifdef USE_IRIDESCENCE\n\n\tfloat dotNVi = saturate( dot( normal, geometry.viewDir ) );\n\n\tif ( material.iridescenceThickness == 0.0 ) {\n\n\t\tmaterial.iridescence = 0.0;\n\n\t} else {\n\n\t\tmaterial.iridescence = saturate( material.iridescence );\n\n\t}\n\n\tif ( material.iridescence > 0.0 ) {\n\n\t\tmaterial.iridescenceFresnel = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );\n\n\t\t// Iridescence F0 approximation\n\t\tmaterial.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );\n\n\t}\n\n#endif\n\nIncidentLight directLight;\n\n#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )\n\n\tPointLight pointLight;\n\t#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0\n\tPointLightShadow pointLightShadow;\n\t#endif\n\n\t#pragma unroll_loop_start\n\tfor ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {\n\n\t\tpointLight = pointLights[ i ];\n\n\t\tgetPointLightInfo( pointLight, geometry, directLight );\n\n\t\t#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )\n\t\tpointLightShadow = pointLightShadows[ i ];\n\t\tdirectLight.color *= all( bvec2( directLight.visible, receiveShadow ) ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;\n\t\t#endif\n\n\t\tRE_Direct( directLight, geometry, material, reflectedLight );\n\n\t}\n\t#pragma unroll_loop_end\n\n#endif\n\n/* REFERENCE\n\nvoid getSpotLightInfo( const in SpotLight spotLight, const in GeometricContext geometry, out IncidentLight light ) {\n  vec3 lVector = spotLight.position - geometry.position;\n  light.direction = normalize( lVector );\n  float angleCos = dot( light.direction, spotLight.direction );\n  float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );\n  if ( spotAttenuation > 0.0 ) {\n    float lightDistance = length( lVector );\n    light.color = spotLight.color * spotAttenuation;\n    light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );\n    light.visible = ( light.color != vec3( 0.0 ) );\n  } else {\n    light.color = vec3( 0.0 );\n    light.visible = false;\n  }\n}\n\nstruct SpotLight {\n  vec3 position;\n  \n\t\tvec3 direction;\n  \n\t\tvec3 color;\n  \n\t\tfloat distance;\n  \n\t\tfloat decay;\n  \n\t\tfloat coneCos;\n  \n\t\tfloat penumbraCos;\n  \n\t\n}\n\n*/\n\n#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )\n\n\tSpotLight spotLight;\n\tvec4 spotColor;\n\tvec3 spotLightCoord;\n\tbool inSpotLightMap;\n\n\t#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0\n\tSpotLightShadow spotLightShadow;\n\t#endif\n\n  #ifdef AUTO_NORMAL\n    geometry.normal = geometry.viewDir;\n  #endif\n\n\t#pragma unroll_loop_start\n\tfor ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {\n\n\t\tspotLight = spotLights[ i ];\n\n    // Temper the intensity since we're directly reflecting; 100%  is just too bright\n    spotLight.color *= 0.75;\n    // Extra tempering if autonorm (perfectly vertical)\n    #ifdef AUTO_NORMAL\n      spotLight.color *= 0.33;\n    #endif\n\n\t\tgetSpotLightInfo( spotLight, geometry, directLight );\n\n\t\t// spot lights are ordered [shadows with maps, shadows without maps, maps without shadows, none]\n\t\t#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )\n\t\t#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX\n\t\t#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )\n\t\t#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS\n\t\t#else\n\t\t#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )\n\t\t#endif\n\n\t\t#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )\n\t\t\tspotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;\n\t\t\tinSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );\n\t\t\tspotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );\n\t\t\tdirectLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;\n\t\t#endif\n\n\t\t#undef SPOT_LIGHT_MAP_INDEX\n\n\t\t#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )\n\t\tspotLightShadow = spotLightShadows[ i ];\n\t\tdirectLight.color *= all( bvec2( directLight.visible, receiveShadow ) ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;\n\t\t#endif\n\n\t\tRE_Direct( directLight, geometry, material, reflectedLight );\n\n\t}\n\t#pragma unroll_loop_end\n  geometry.normal = normal;\n\n#endif\n\n#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )\n\n\tDirectionalLight directionalLight;\n\t#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\n\tDirectionalLightShadow directionalLightShadow;\n\t#endif\n\n\t#pragma unroll_loop_start\n\tfor ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {\n\n\t\tdirectionalLight = directionalLights[ i ];\n\n\t\tgetDirectionalLightInfo( directionalLight, geometry, directLight );\n\n\t\t#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )\n\t\tdirectionalLightShadow = directionalLightShadows[ i ];\n\t\tdirectLight.color *= all( bvec2( directLight.visible, receiveShadow ) ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#endif\n\n\t\tRE_Direct( directLight, geometry, material, reflectedLight );\n\n\t}\n\t#pragma unroll_loop_end\n\n#endif\n\n#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )\n\n\tRectAreaLight rectAreaLight;\n\n\t#pragma unroll_loop_start\n\tfor ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {\n\n\t\trectAreaLight = rectAreaLights[ i ];\n\t\tRE_Direct_RectArea( rectAreaLight, geometry, material, reflectedLight );\n\n\t}\n\t#pragma unroll_loop_end\n\n#endif\n\n#if defined( RE_IndirectDiffuse )\n\n\tvec3 iblIrradiance = vec3( 0.0 );\n\n\tvec3 irradiance = getAmbientLightIrradiance( ambientLightColor );\n\n\tirradiance += getLightProbeIrradiance( lightProbe, geometry.normal );\n\n\t#if ( NUM_HEMI_LIGHTS > 0 )\n\n\t\t#pragma unroll_loop_start\n\t\tfor ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {\n\n\t\t\tirradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometry.normal );\n\n\t\t}\n\t\t#pragma unroll_loop_end\n\n\t#endif\n\n#endif\n\n#if defined( RE_IndirectSpecular )\n\n\tvec3 radiance = vec3( 0.0 );\n\tvec3 clearcoatRadiance = vec3( 0.0 );\n\n#endif\n");
    };
  };
  const tt = e => {
    e.vertexShader = e.vertexShader.replace("#define STANDARD", "#define STANDARD\n" + Xe);
    e.vertexShader = e.vertexShader.replace("#include <uv2_vertex>", "#include <uv2_vertex>\n" + Je);
    e.fragmentShader = e.fragmentShader.replace("#define STANDARD", "#define STANDARD\n" + qe);
    e.fragmentShader = e.fragmentShader.replace("#include <map_fragment>", Ke);
  };
  const it = (e, t = 0.75, i = 0, s = null, n = {}, a = {}) => {
    let o = new r.F({
      map: $e(e, i, r.h),
      alphaTest: t,
      side: r.k,
      depthTest: true,
      roughness: 1,
      defines: n
    });
    if (s) {
      o.normalMap = $e(s, i);
    }
    o.onBeforeCompile = et(o, a);
    return o;
  };
  const st = (e, t = 0.75, i = 0, s = null, n = null, a = {}, o = {}) => {
    let h = new r.F({
      map: $e(e, i, r.O),
      alphaTest: t,
      side: r.k,
      depthTest: true,
      roughness: 1,
      defines: a
    });
    if (s) {
      h.normalMap = $e(s, i);
    }
    h.onBeforeCompile = et(h, o);
    return h;
  };
  var nt = $e;
  const at = [{
    midlineHorizon: 2000,
    midlineFineHorizon: 100,
    farSize: 200,
    viewDist: 200,
    fwdHorizon: 40,
    rearHorizon: 10,
    nearFwdHorizon: 15,
    wallGenHorizon: 65,
    wallRenderHorizon: 20
  }, {
    midlineHorizon: 2000,
    midlineFineHorizon: 100,
    farSize: 400,
    viewDist: 800,
    fwdHorizon: 90,
    rearHorizon: 15,
    nearFwdHorizon: 25,
    wallGenHorizon: 80,
    wallRenderHorizon: 35
  }, {
    midlineHorizon: 2000,
    midlineFineHorizon: 110,
    farSize: 700,
    viewDist: 1400,
    fwdHorizon: 180,
    rearHorizon: 20,
    nearFwdHorizon: 30,
    wallGenHorizon: 95,
    wallRenderHorizon: 50
  }, {
    midlineHorizon: 2000,
    midlineFineHorizon: 125,
    farSize: 1000,
    viewDist: 2000,
    fwdHorizon: 250,
    rearHorizon: 30,
    nearFwdHorizon: 40,
    wallGenHorizon: 115,
    wallRenderHorizon: 70
  }, {
    midlineHorizon: 2000,
    midlineFineHorizon: 150,
    farSize: 1500,
    viewDist: 3000,
    fwdHorizon: 250,
    rearHorizon: 40,
    nearFwdHorizon: 50,
    wallGenHorizon: 140,
    wallRenderHorizon: 90
  }];
  const ot = [{
    medRes: 5,
    nearRes: 10
  }, {
    medRes: 8,
    nearRes: 16
  }, {
    medRes: 10,
    nearRes: 20
  }, {
    medRes: 12,
    nearRes: 24
  }];
  const rt = isNaN(parseInt(window.localStorage.getItem("config-view-lod-index"))) ? 2 : parseInt(window.localStorage.getItem("config-view-lod-index"));
  let ht = isNaN(parseInt(window.localStorage.getItem("config-detail-lod-index"))) ? 1 : parseInt(window.localStorage.getItem("config-detail-lod-index"));
  let lt = at[rt];
  let dt = ot[ht];
  const ct = e => {
    lt = at[e];
    Mt = lt.farSize;
    Dt = Mt / 10;
    kt = lt.viewDist;
    Nt = kt / Math.cos(Ct * (Math.PI / 180) / 2 * (window.screen.availWidth / window.screen.availHeight));
    mt = lt.midlineHorizon;
    wt = lt.midlineFineHorizon;
    Lt = lt.fwdHorizon;
    Rt = lt.rearHorizon;
    Gt = lt.nearFwdHorizon;
    Bt = lt.rearHorizon;
    Jt = lt.wallGenHorizon;
    qt = lt.wallRenderHorizon;
    jt.density = Math.sqrt(5 / (kt * kt));
  };
  const pt = e => {
    dt = ot[e];
    ht = e;
    Ot = dt.medRes;
    Pt = dt.nearRes;
    jt = e > 1 ? new r.q(16777215, Math.sqrt(5 / (kt * kt))) : new r.p(16777215, kt * 0.1, kt);
  };
  const ut = (e, t, i) => {
    jt.color.setHex(e);
    jt.near = t;
    jt.far = i;
    if (jt.isFogExp2) {
      jt.density = Math.sqrt(5 / (i * i));
    }
  };
  const gt = () => jt;
  let mt = 1500;
  const xt = 1000;
  const vt = mt - xt;
  let wt = lt.midlineFineHorizon;
  let ft = 7;
  const bt = e => {
    ft = e;
  };
  const At = new r.a(16777215, 0.1);
  const yt = new r.s(16777215, 16777215, 0.2);
  const It = new r.j(16777215, 0.6);
  It.sunOffset = new r.W(0, 100, 0);
  const St = new r.i(16777215);
  let Mt = lt.farSize;
  let Dt = Mt / 10;
  let Ct = 68;
  let kt = Mt * Math.floor(2.5);
  let Nt = kt / Math.cos(Ct * (Math.PI / 180) / 2 * (window.screen.availWidth / window.screen.availHeight));
  let jt = new r.p(16777215, kt * 0.1, kt);
  const zt = 10;
  let Ot = dt.medRes;
  let Lt = lt.fwdHorizon;
  let Rt = lt.rearHorizon;
  const Tt = 10;
  let Pt = dt.nearRes;
  let Gt = lt.nearFwdHorizon;
  let Bt = Rt;
  let Wt = 1.4;
  const Ft = e => {
    Wt = e;
  };
  let Et = 0.95;
  const Zt = e => {
    Et = e;
  };
  let Ht = 0.85;
  const Qt = e => {
    Ht = e;
  };
  let Yt = 3;
  // --- Dynamic multi-lane roads -------------------------------------------
  // Yt is the *spawn* road half-width assigned to new midline nodes. The base
  // road width comes from the active topography; lane intent (how many lanes
  // each way + optional width override) comes from window.LaneRoads. laneSync()
  // resolves intent -> geometry, sets Yt, pushes shader uniforms, and publishes
  // the resolved numbers for the metrics subsystem. All of it no-ops safely to
  // the original single-carriageway behaviour when LaneRoads is absent.
  let laneBaseRoadWidth = 3;
  let laneResolved = {
    halfWidth: 3, laneWidth: 3, forward: 1, backward: 1,
    dividerOffset: 0, egoCenterSigned: 0, egoRatio: 0, isDefault: true, total: 2, dividerRatio: 0
  };
  // Global on/off for road markings; the layout itself is carried PER-NODE (see
  // laneSync / node creation) so a lane change applies to the road generated
  // ahead of the car and only becomes visible as the car drives into it.
  const laneU = { uMarkings: { value: 1 }, uHand: { value: 1 } };
  // How many midline nodes ahead of the car a lane-config change starts applying.
  // It must sit just BEYOND the road-surface / terrain / tree build frontier so
  // the new layout is built fresh — and, crucially, so the autodrive line and the
  // rendered road both meet the change at the SAME place (no early autopilot
  // reaction the moment the config button is pressed). The change then rolls in
  // as the car drives into it. ~60 nodes ≈ the distance the renderer already leads.
  const LANE_LOOKAHEAD = 60;
  // Number of midline nodes a single ±1 lane change tapers over, so a lane is
  // added / dropped continuously (a real merge or lane-gain), not as a hard step.
  const LANE_RAMP = 9;
  // Latches once the car has actually started moving (see lanePublishApplied);
  // before that, the lane-config UI/API allows any layout (initial configuration).
  let laneHasDriven = false;
  // Re-resolve lane intent (window.LaneRoads) against the topography base width.
  const laneSync = () => {
    let cfg = null;
    try {
      cfg = (typeof window !== "undefined" && window.LaneRoads) ? window.LaneRoads.get() : null;
    } catch (laneCfgErr) { cfg = null; }
    if (WR_lanes()) cfg = null;
    const fwd = cfg ? cfg.forward : 1;
    const bwd = cfg ? cfg.backward : 1;
    const laneWidth = (cfg && cfg.width) ? cfg.width : laneBaseRoadWidth;
    const total = Math.max(1, fwd + bwd);
    const halfWidth = total * laneWidth / 2;
    const dividerOffset = (bwd - fwd) * laneWidth / 2;
    const dividerRatio = (bwd - fwd) / total; // = dividerOffset / halfWidth
    // Traffic road actors need the ego on a real lane, not the road centre:
    // with traffic enabled the default 1+1 layout is treated as lane-centred
    // (identical width, ego line moves to lane 1, markings drawn) — plan §3
    // of traffic-vehicles-plan.md. Static per session (traffic enable/disable
    // applies on reload), so the ego line never jumps mid-drive.
    const isDefault = fwd === 1 && bwd === 1 && (!cfg || cfg.width == null) && !trafficLaneCentred();
    // Ego drives the innermost forward lane; default 1+1 keeps the original
    // midline-centred line (egoRatio 0) so driving feel is unchanged.
    const egoCenterSigned = isDefault ? 0 : (dividerOffset + laneWidth / 2);
    const egoRatio = isDefault ? 0 : (dividerRatio + 1 / total); // = egoCenterSigned / halfWidth
    laneResolved = { halfWidth, laneWidth, forward: fwd, backward: bwd, dividerOffset, egoCenterSigned, egoRatio, isDefault, total, dividerRatio };
    try {
      laneResolved.hand = WR_hand() < 0 ? "right" : "left";
    } catch (laneHandErr) {
      laneResolved.hand = "left";
    }
    Yt = halfWidth;
    try {
      if (typeof window !== "undefined" && window.LaneRoads) window.LaneRoads._resolved = laneResolved;
    } catch (lanePubErr) {}
    // When the config changes mid-drive, re-stamp the road ahead of the car so the
    // new layout tapers in beyond the build frontier. The first sync (scene init)
    // just records the signature. laneWidth is in the signature so width-only
    // changes also taper in.
    const sig = total + ":" + dividerRatio.toFixed(3) + ":" + laneWidth.toFixed(2);
    if (laneSig && laneSig !== sig) laneRestampAhead();
    laneSig = sig;
  };
  let laneSig = "";
  // Publish the lane layout actually under the car (rounded per direction) and
  // whether the car has started driving. The lane-config UI/API reads these to
  // restrict mid-drive changes to ±1 lane per direction (so each transition is a
  // single continuous merge/gain); before the car moves any layout is allowed.
  const lanePublishApplied = () => {
    try {
      if (typeof window === "undefined" || !window.LaneRoads) return;
      const node = (typeof si !== "undefined" && si && si.vehicleNode) ? si.vehicleNode : null;
      let fwd = laneResolved.forward;
      let bwd = laneResolved.backward;
      if (node && node.laneTotal) {
        const t = node.laneTotal;
        const dr = node.laneDivRatio || 0;
        fwd = Math.max(0, Math.round(t * (1 - dr) / 2));
        bwd = Math.max(0, Math.round(t * (1 + dr) / 2));
      }
      window.LaneRoads._applied = { forward: fwd, backward: bwd };
      if (!laneHasDriven && typeof Ae !== "undefined" && Ae && Ae.speed > 0.5) laneHasDriven = true;
      window.LaneRoads._driving = laneHasDriven;
    } catch (lanePubErr2) {}
  };
  // A node carries (laneTotal, laneDivRatio, laneEgoRatio, laneWidth,
  // laneIsDefault) and its half-width is laneTotal*laneWidth/2. The road surface,
  // markings, autodrive line, verge and barriers all derive from these, so a
  // layout change is purely spatial (applies to the road ahead of the car).
  const laneStampTarget = node => {
    node.laneTotal = laneResolved.total;
    node.laneDivRatio = laneResolved.dividerRatio;
    node.laneEgoRatio = laneResolved.egoRatio;
    node.laneWidth = laneResolved.laneWidth;
    node.laneIsDefault = laneResolved.isDefault;
  };
  // Re-stamp the road ahead of the car: hold the current layout until
  // LANE_LOOKAHEAD nodes ahead, taper to the new target over LANE_RAMP nodes,
  // then hold the target to the tail. Width, lane count, divider and ego offset
  // interpolate together (lane width stays constant while a lane grows in / merges
  // out at the carriageway edge), and any barrier collision is pushed off the
  // now-wider carriageway so it can't end up inside a lane.
  const laneRestampAhead = () => {
    if (typeof si === "undefined" || !si || !si.vehicleNode) return;
    if (WR_lanes()) return;
    let node = si.vehicleNode;
    for (let i = 0; i < LANE_LOOKAHEAD && node.next; i++) node = node.next;
    const from = node.prev || node;
    const t0 = (from.laneTotal != null) ? from.laneTotal : laneResolved.total;
    const d0 = (from.laneDivRatio != null) ? from.laneDivRatio : laneResolved.dividerRatio;
    const e0 = (from.laneEgoRatio != null) ? from.laneEgoRatio : laneResolved.egoRatio;
    const w0 = (from.laneWidth != null) ? from.laneWidth : laneResolved.laneWidth;
    let step = 0;
    while (node) {
      step++;
      const a = step >= LANE_RAMP ? 1 : (step / LANE_RAMP);
      const s = a * a * (3 - 2 * a); // smoothstep
      node.laneTotal = t0 + (laneResolved.total - t0) * s;
      node.laneDivRatio = d0 + (laneResolved.dividerRatio - d0) * s;
      node.laneEgoRatio = e0 + (laneResolved.egoRatio - e0) * s;
      node.laneWidth = w0 + (laneResolved.laneWidth - w0) * s;
      node.laneIsDefault = s >= 1 ? laneResolved.isDefault : false;
      node.w = node.laneTotal * node.laneWidth / 2;
      if (node.rWallDist != null && Math.abs(node.rWallDist) < node.w + Ut) node.rWallDist = node.w + Ut;
      if (node.lWallDist != null && Math.abs(node.lWallDist) < node.w + Ut) node.lWallDist = -(node.w + Ut);
      node = node.next;
    }
  };
  // Per-node spawn width at the (distant) midline frontier: just the current
  // target. Near-car tapers are handled by laneRestampAhead when the config
  // changes; between changes the config is stable so the frontier matches.
  const WR_get = () => {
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
      v = WR_get()._steer(k);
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
        if (wr._engineAttach) wr._engineAttach({ roadState: si, ego: Ae, sceneConfig: jh, THREE: r, world: zl });
      }
      if (wr._engineUpdate) wr._engineUpdate(dt);
    } catch (wrErr) {}
  };
  // Map worlds (WP15) fetch and check their corridor before the road exists:
  // true holds the engine's generate(), which the facade calls again once
  // the corridor checks out, or never when it fails (the facade then shows a
  // blocking overlay). False, at once, on the rural road and every other
  // world.
  const WR_defer = run => {
    if (!WR_on()) return false;
    try {
      const wr = WR_get();
      return !!(wr._defer && wr._defer(run));
    } catch (wrErr) {
      return false;
    }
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
  const WR_begin = (seed, initial) => {
    if (!WR_on()) return;
    try {
      const wr = WR_get();
      if (wr._engineBegin) wr._engineBegin({ seed: seed, initial: initial });
    } catch (wrErr) {}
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
  const WR_terrain = topo => {
    if (!WR_on()) return topo;
    try {
      const wr = WR_get();
      const t = wr._terrain ? wr._terrain() : null;
      const h = t && t.heightmap;
      if (h && isFinite(h.heightScale) && isFinite(h.heightOffset) && Array.isArray(h.resolutions) && h.resolutions.length > 0 && isFinite(t.roadWidth) && t.roadWidth > 0 && Number.isInteger(t.smoothWindow) && t.smoothWindow > 0) {
        return t;
      }
      if (t) console.warn("WorldRoads: incomplete terrain profile; keeping the topography's terrain");
    } catch (wrErr) {}
    return topo;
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
  // A map world's building stands at world (x, z) (WP16): no tree there.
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
  // Open worlds (WP20): every street of a world pack, the engine's own road an
  // idle dummy far from the town. Constant for a page; false on the rural road
  // and in every other world, where the seams below do nothing.
  let WR_openCache = null;
  const WR_openC = () => {
    if (WR_openCache === null) {
      let v = false;
      try {
        const wr = WR_get();
        v = !!(WR_onC() && wr._open && wr._open());
      } catch (wrErr) {}
      WR_openCache = v;
    }
    return WR_openCache;
  };
  // What a wheel at (x, z) stands on in an open world, off the engine's near
  // cells: a street (road grip, on the road), its verge band, or the ground
  // (the engine's own answer, grass, stands).
  const WR_openGround = (x, z, out) => {
    try {
      const c = WR_get()._openGround(x, z);
      if (c === 0) {
        out.f = Wt;
        out.r = true;
      } else if (c === 1) {
        out.f = Et;
      }
    } catch (wrErr) {}
  };
  // Where setPose puts the car in an open world ({ x, z, h }), or null.
  const WR_openPose = (x, z, h) => {
    try {
      const p = WR_get()._openPose(x, z, h);
      return p && isFinite(p.x) && isFinite(p.z) && isFinite(p.h) ? p : null;
    } catch (wrErr) {
      return null;
    }
  };
  // The car's offset from its lane's centre in an open world ({ off, half },
  // + to the driver's left), for the metrics; null off the streets.
  const WR_openLane = () => {
    try {
      const l = WR_get()._openLane();
      return l && isFinite(l.off) && isFinite(l.half) ? l : null;
    } catch (wrErr) {
      return null;
    }
  };
  const laneNextWidth = prevW => {
    laneSync();
    return Yt;
  };
  // Stamp the current lane structure onto a freshly-created midline node.
  const laneStampNode = node => {
    laneStampTarget(node);
  };
  const Vt = e => {
    Yt = e;
    laneBaseRoadWidth = e;
    laneSync();
  };
  const Ut = 0.4;
  const Xt = new r.F({
    map: null,
    alphaTest: 0.75
  });
  // Dynamic lane markings painted onto the road-surface ribbon. UV.x runs 0..1
  // across the full carriageway and each vertex carries laneParam = (localHalf
  // width, laneCount, dividerRatio) — captured per midline node when generated —
  // so the markings match whatever lane layout was active for that stretch of
  // road (changes apply ahead of the car). Same-direction lane lines are dashed;
  // the opposing-traffic divider (yellow) and the road edges are solid. The road
  // texture is flattened to clean asphalt first so its baked centre line is gone.
  Xt.onBeforeCompile = e => {
    e.uniforms.uMarkings = laneU.uMarkings;
    try {
      laneU.uHand.value = WR_hand();
    } catch (wrErr) {}
    e.uniforms.uHand = laneU.uHand;
    e.vertexShader = e.vertexShader.replace(
      "#include <common>",
      "#include <common>\n  attribute vec3 laneParam;\n  varying vec3 vLaneParam;\n"
    );
    e.vertexShader = e.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n  vLaneParam = laneParam;\n"
    );
    e.fragmentShader = e.fragmentShader.replace(
      "#include <map_pars_fragment>",
      "#include <map_pars_fragment>\n  varying vec3 vLaneParam;\n  uniform float uMarkings;\n  uniform float uHand;\n"
    );
    e.fragmentShader = e.fragmentShader.replace(
      "#include <map_fragment>",
      "#include <map_fragment>\n\n  if(uMarkings > 0.5) {\n    float hw = max(0.5, vLaneParam.x);        // local road half-width (m)\n    float total = max(1.0, vLaneParam.y);     // lane count across the road\n    float dratio = vLaneParam.z;              // divider offset / half-width\n    float S = (0.5 - vUv.x) * 2.0 * hw * uHand; // lateral position (m), + toward the ego side\n    float laneW = 2.0 * hw / total;\n    float divOff = hw * dratio;\n    float bwd = total * (1.0 + dratio) * 0.5;  // oncoming-lane count\n    float aa = 0.05;\n    float lw = 0.10;                           // half line width (m)\n    // flatten texture to clean asphalt (removes any baked-in markings)\n    float gy = min(dot(diffuseColor.rgb, vec3(0.3333)), 0.46);\n    diffuseColor.rgb = vec3(gy);\n    float k = floor((S - divOff) / laneW + 0.5);\n    float boundary = divOff + k * laneW;\n    // same-direction lane lines: dashed (longitudinal UV drives the dash)\n    float dash = step(0.4, fract(vUv.y * 0.5));\n    // fade a lane line as it nears the carriageway edge, so a lane that grows in\n    // (or merges out) as the road widens/narrows appears/disappears smoothly\n    float edgeFade = smoothstep(hw - 0.10, hw - 0.45, abs(boundary));\n    float laneLine = 0.0;\n    if(abs(k) >= 1.0) {\n      laneLine = (1.0 - smoothstep(lw - aa, lw + aa, abs(S - boundary))) * dash * edgeFade;\n    }\n    // edge lines: solid\n    float edge = 1.0 - smoothstep(lw - aa, lw + aa, abs(abs(S) - (hw - 0.30)));\n    float white = max(laneLine, edge);\n    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.93, 0.93), white);\n    // opposing-traffic divider: solid yellow (only when there are oncoming lanes)\n    if(bwd > 0.5) {\n      float yellow = 1.0 - smoothstep(lw - aa, lw + aa, abs(S - divOff));\n      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.74, 0.20), yellow);\n    }\n  }\n"
    );
  };
  let Jt = lt.wallGenHorizon;
  let qt = lt.wallRenderHorizon;
  const Kt = 30;
  lt.treeRenderHorizon;
  const _t = new r.C({
    depthTest: false,
    fog: true,
    map: nt(null, 2)
  });
  _t.userData.nearCol = {
    value: new r.i(0)
  };
  _t.userData.farCol = {
    value: new r.i(65535)
  };
  _t.userData.hasClouds = {
    value: true
  };
  _t.userData.camPos = {
    value: new r.W()
  };
  _t.userData.time = {
    value: 0
  };
  _t.onBeforeCompile = e => {
    e.uniforms.nearCol = _t.userData.nearCol;
    e.uniforms.farCol = _t.userData.farCol;
    e.uniforms.hasClouds = _t.userData.hasClouds;
    e.uniforms.camPos = _t.userData.camPos;
    e.uniforms.time = _t.userData.time;
    e.vertexShader = e.vertexShader.replace("#include <uv_pars_vertex>", "#include <uv_pars_vertex>\n\n  uniform float time;\n  uniform vec3 camPos;\n\n  varying vec4 wPos;\n  varying vec2 vUUv;\n  varying vec2 vUUUv;\n\n  float skyScale = 7000.0; // Width of sky texture in metres\n  float skyScale2 = 5600.0;\n");
    e.vertexShader = e.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n\n  wPos = modelMatrix * vec4( position, 1.0 );\n\n  // Distance (height) from camera to virtual plane\n  // Big hmm here, these values may intersect with road on rare occasions, could min them\n  float h0 = 350.0 - camPos.y;\n  // Distance from camera to image plane\n  float h1 = 450.0 - camPos.y;\n\n  float lowerScale = skyScale2 * h1 / h0;\n  float motionScale = (h1 - h0) / h0;\n\n  vUUv.x = wPos.x + time;\n  vUUv.y = wPos.z + time;\n\n  vUUv /= skyScale;\n\n  vUUUv.x = ((wPos.x + camPos.x * motionScale ) / lowerScale) + (3000.0 + time) / skyScale2;\n  vUUUv.y = ((wPos.z + camPos.z * motionScale ) / lowerScale) + (3000.0 + time) / skyScale2;\n\n");
    e.vertexShader = e.vertexShader.replace("#include <fog_vertex>", "vFogDepth = -mvPosition.z;\n#ifdef FOG_EXP2\nvFogDepth = max(0.0, (vFogDepth - fogNear) * (fogFar / (fogFar - fogNear)));\n#endif\n");
    e.fragmentShader = e.fragmentShader.replace("#include <uv_pars_fragment>", "#include <uv_pars_fragment>\n\n  uniform vec3 nearCol;\n  uniform vec3 farCol;\n  uniform bool hasClouds;\n\n  varying vec2 vUUv;\n  varying vec2 vUUUv;\n\n  const highp float NOISE_GRANULARITY = 0.1;\n\n  highp float random(vec2 coords) {\n     return (fract(sin(dot(coords.xy, vec2(12.9898,78.233))) * 43758.5453) * 0.2) - 0.1;\n  }\n");
    e.fragmentShader = e.fragmentShader.replace("#include <aomap_fragment>", "#include <aomap_fragment>\n\n  float vX = (vUv.x - 0.5) * 5.0;\n  float vY = (vUv.y - 0.5) * 5.0;\n\n  float dist = max(0.0, 1.0 - sqrt((vX * vX) + (vY * vY)));\n\n  // DITHERING - todo only on high qual?\n  // dist += random(vec2(vX, vY));\n\n  vec4 skyCol = vec4(mix(farCol, nearCol, dist*dist), 1.0);\n\n  if(hasClouds) {\n\n    // vec4 upperClouds = texture2D(map, vUUv);\n    // vec4 lowerClouds = texture2D(map, vUUUv);\n    //\n    // if(lowerClouds.a > 0.5) {\n    //   lowerClouds.rgb = mix(lowerClouds.rgb, vec3(1.0, 0.5, 0.28), (lowerClouds.a - 0.5) * 2.0);\n    // }\n    //\n    // vec4 cloudCol = max(upperClouds, lowerClouds);\n\n    vec4 cloudCol = max(texture2D( map, vUUv ), texture2D(map, vUUUv)); // MAX\n    // vec4 cloudCol = texture2D( map, vUUv ) * texture2D(map, vUUUv); // MULTIPLY\n    // vec4 cloudCol = (texture2D(map, vUUv) + texture2D( map, vUUUv )) / 2.0; // AVERAGE\n\n    // Apply colour if we have it?\n\n    diffuseColor = mix(skyCol, cloudCol, cloudCol.a);\n\n  } else {\n    diffuseColor = skyCol;\n  }\n\n");
    return e;
  };
  const $t = {
    discretisedTail: null,
    head: null,
    tail: null,
    vehicleIndex: 0,
    vehicleNode: null,
    initIndex: 0
  };
  const ei = {};
  const ti = (e, t, i, s = false, n = false) => {
    ei.checkNode = i;
    ei.dist = (i.p.x - e) * (i.p.x - e) + (i.p.z - t) * (i.p.z - t);
    ei.closestDist = ei.dist;
    ei.closestNode = ei.checkNode;
    ei.closestFwdDist = ei.dist;
    ei.closestRearDist = ei.dist;
    ei.checkInterval = 10;
    for (; ei.checkInterval > 0; ei.checkInterval -= 9) {
      ei.checkMargin = ei.checkInterval == 10 ? 1.9 : 1.2;
      ei.closestFwdNode = ei.closestNode;
      ei.closestRearNode = ei.closestNode;
      ei.lastChance = false;
      ei.checkCount = 0;
      ei.checkNode = ei.closestFwdNode;
      while (!(ei.checkCount >= 10) && !(ei.checkNode.i + ei.checkInterval > $t.tail.i)) {
        if (ei.checkInterval > 1) {
          ei.checkNode = ei.checkNode.next.next.next.next.next.next.next.next.next.next;
        } else {
          ei.checkNode = ei.checkNode.next;
        }
        ei.dist = (ei.checkNode.p.x - e) * (ei.checkNode.p.x - e) + (ei.checkNode.p.z - t) * (ei.checkNode.p.z - t);
        if (ei.dist < ei.closestDist) {
          ei.lastChance = false;
          ei.closestDist = ei.dist;
          ei.closestFwdDist = ei.closestDist;
          ei.closestFwdNode = ei.checkNode;
        } else if (ei.dist < ei.closestDist * ei.checkMargin) {
          ei.lastChance = false;
        } else {
          if (ei.lastChance) {
            break;
          }
          ei.lastChance = true;
        }
        ei.checkCount++;
      }
      ei.checkNode = ei.closestRearNode;
      ei.lastChance = false;
      ei.checkCount = 0;
      while (!(ei.checkCount >= 10) && !(ei.checkNode.i - ei.checkInterval < $t.head.i)) {
        if (ei.checkInterval > 1) {
          ei.checkNode = ei.checkNode.prev.prev.prev.prev.prev.prev.prev.prev.prev.prev;
        } else {
          ei.checkNode = ei.checkNode.prev;
        }
        ei.dist = (ei.checkNode.p.x - e) * (ei.checkNode.p.x - e) + (ei.checkNode.p.z - t) * (ei.checkNode.p.z - t);
        if (ei.dist < ei.closestDist) {
          ei.lastChance = false;
          ei.closestDist = ei.dist;
          ei.closestRearDist = ei.closestDist;
          ei.closestRearNode = ei.checkNode;
        } else if (ei.dist < ei.closestDist * ei.checkMargin) {
          ei.lastChance = false;
        } else {
          if (ei.lastChance) {
            break;
          }
          ei.lastChance = true;
        }
        ei.checkCount++;
      }
      if (ei.closestFwdDist < ei.closestRearDist) {
        ei.closestNode = ei.closestFwdNode;
      } else {
        ei.closestNode = ei.closestRearNode;
      }
      if (!s) {
        break;
      }
    }
    return {
      n: ei.closestNode,
      d2: ei.closestDist
    };
  };
  const ii = (e, t, i, s = false, n = false) => {
    ei.side = i.n.x * (t - i.p.z) - i.n.z * (e - i.p.x);
    if (n) {
      console.log(e, t, i.p.x, i.p.z);
    }
    if (ei.side < 0 && i.next?.next) {
      for (ei.t = i.next.n.x * (t - i.next.p.z) - i.next.n.z * (e - i.next.p.x); ei.t < 0 && i.next;) {
        ei.side = ei.t;
        i = i.next;
        ei.t = i.next.n.x * (t - i.next.p.z) - i.next.n.z * (e - i.next.p.x);
      }
    } else {
      while (ei.side > 0 && i.prev) {
        i = i.prev;
        ei.side = i.n.x * (t - i.p.z) - i.n.z * (e - i.p.x);
      }
    }
    ei.x1 = i.p.x;
    ei.z1 = i.p.z;
    ei.x2 = i.next.p.x;
    ei.z2 = i.next.p.z;
    ei.len = (ei.x2 - ei.x1) * (ei.x2 - ei.x1) + (ei.z2 - ei.z1) * (ei.z2 - ei.z1);
    ei.t = ((e - ei.x1) * (ei.x2 - ei.x1) + (t - ei.z1) * (ei.z2 - ei.z1)) / ei.len;
    ei.t = Math.max(Math.min(ei.t, 1), 0);
    if (s && i.next.ps?.length) {
      ei.t1 = Math.min(0.999, ei.t) * i.ps.length;
      ei.t2 = Math.floor(ei.t1);
      ei.t1 = ei.t1 - ei.t2;
      ei.pa = i.ps[ei.t2];
      ei.na = i.ns[ei.t2];
      ei.pb = i.next.p;
      ei.nb = i.next.n;
      if (ei.t2 < i.ps.length - 1) {
        ei.pb = i.ps[ei.t2 + 1];
        ei.nb = i.ns[ei.t2 + 1];
      }
      if (n) {
        console.log(ei.t1, ei.t2);
      }
      if (ei.na === undefined || ei.pa === undefined) {
        console.log("UNDEFINED looking up ", e, t);
        console.log(i);
        console.log(i.ps);
        console.log(i.ps?.length);
        console.log(i.ns);
        console.log(i.ns?.length);
        console.log(ei.t1, ei.t2);
      }
      ei.side = ei.na.x * (t - ei.pa.z) - ei.na.z * (e - ei.pa.x);
      if (ei.side < 0 && ei.t2 < i.ps.length - 2) {
        if (ei.nb.x * (t - ei.pb.z) - ei.nb.z * (e - ei.pb.x) < 0) {
          ei.t2++;
          ei.pa = i.ps[ei.t2];
          ei.pb = i.ps[ei.t2 + 1];
          ei.na = i.ns[ei.t2];
        }
      } else if (ei.side > 0 && ei.t2 > 0) {
        ei.t2--;
        ei.pa = i.ps[ei.t2];
        ei.pb = i.ps[ei.t2 + 1];
        ei.na = i.ns[ei.t2];
      }
      ei.x1 = ei.pa.x;
      ei.z1 = ei.pa.z;
      ei.x2 = ei.pb.x;
      ei.z2 = ei.pb.z;
      ei.len = (ei.x2 - ei.x1) * (ei.x2 - ei.x1) + (ei.z2 - ei.z1) * (ei.z2 - ei.z1);
      ei.t1 = ((e - ei.x1) * (ei.x2 - ei.x1) + (t - ei.z1) * (ei.z2 - ei.z1)) / ei.len;
      ei.x3 = ei.x1 + ei.t1 * (ei.x2 - ei.x1);
      ei.z3 = ei.z1 + ei.t1 * (ei.z2 - ei.z1);
      ei.x1 = ei.x3 - e;
      ei.z1 = ei.z3 - t;
      ei.side = ei.x1 * ei.na.x + ei.z1 * ei.na.z;
      return {
        d: Math.sqrt(ei.x1 * ei.x1 + ei.z1 * ei.z1),
        y: ei.pa.y + ei.t1 * (ei.pb.y - ei.pa.y),
        da: i.da + ei.t * (i.next.da - i.da),
        s: ei.side < 0 ? -1 : 1,
        w: i.w + ei.t * (i.next.w - i.w),
        g: i.g + ei.t * (i.next.g - i.g),
        t: ei.t,
        n: i
      };
    }
    ei.x3 = ei.x1 + ei.t * (ei.x2 - ei.x1);
    ei.z3 = ei.z1 + ei.t * (ei.z2 - ei.z1);
    ei.x1 = ei.x3 - e;
    ei.z1 = ei.z3 - t;
    ei.side = ei.x1 * i.n.x + ei.z1 * i.n.z;
    return {
      d: Math.sqrt(ei.x1 * ei.x1 + ei.z1 * ei.z1),
      y: i.p.y + ei.t * (i.next.p.y - i.p.y),
      da: i.da + ei.t * (i.next.da - i.da),
      s: ei.side < 0 ? -1 : 1,
      w: i.w + ei.t * (i.next.w - i.w),
      g: i.g + ei.t * (i.next.g - i.g),
      t: ei.t,
      n: i
    };
  };
  var si = $t;
  // --- Traffic road actors (window.RoadTraffic) engine seam. -----------------
  // The traffic subsystem (src/traffic/ -> static/js/traffic.js) owns all NPC
  // vehicle logic; the engine only (1) hands it live handles once the world
  // exists and (2) ticks it each rendered frame from the view update. Both are
  // guarded so the game runs unchanged when the bundle is absent or traffic is
  // disabled. See traffic-vehicles-plan.md.
  // Latched on first use (scene init) so a mid-session config change can never
  // move the ego driving line — traffic enablement applies on reload.
  let trafficLaneCentredLatch = null;
  const trafficLaneCentred = () => {
    if (trafficLaneCentredLatch === null) {
      try {
        trafficLaneCentredLatch = !!(typeof window !== "undefined" && window.RoadTraffic && window.RoadTraffic.get().enabled);
      } catch (trafficCfgErr) {
        trafficLaneCentredLatch = false;
      }
    }
    return trafficLaneCentredLatch;
  };
  let trafficAttached = false;
  const trafficTick = (dt, controller) => {
    try {
      if (typeof window === "undefined" || !window.RoadTraffic || WR_openC()) return;
      if (!trafficAttached) {
        if (!si.vehicleNode || !controller) return; // world not live yet
        trafficAttached = true;
        window.RoadTraffic._engineAttach({
          roadState: si,
          project: ii,
          closestNode: ti,
          vehicleDefs: je,
          materials: _d,
          world: zl,
          ego: Ae,
          camera: Xs,
          THREE: r,
          objLoader: ln,
          controller: controller,
          laneGeometry: () => laneResolved,
          sceneFog: () => {
            try {
              return tl.fog;
            } catch (trafficFogErr) {
              return null;
            }
          },
          sceneSeed: typeof Ze !== "undefined" ? Ze : "",
          barrierMargin: Ut
        });
      }
      window.RoadTraffic._engineUpdate(dt);
    } catch (trafficTickErr) {
      // Traffic must never break the game loop; repeated failures disable the
      // manager inside the bundle itself.
    }
  };
  const ni = new r.W(0, 1, 0);
  const ai = {};
  class oi {
    static initialise(e) {
      console.log("Loading near grid cell...");
      e();
    }
    constructor(e, t, i, s = false) {
      this.retired = false;
      this.isDebug = false;
      this.centroid = new r.W();
      this.genRow = 0;
      this.genIndex = 0;
      this.nodeIndex = 0;
      this.meshReady = false;
      this.foliRow = 0;
      this.foliIndex = 0;
      this.foliageReady = false;
      this.lod = 0;
      this.tileCoords = {
        x: 0,
        z: 0
      };
      this.originNode = null;
      this.isDebug = false;
      this.farCell = {
        x: 0,
        z: 0
      };
      this.initialised = false;
      this.getHeight = () => {};
      this.lod = e;
      this.heightmap = i;
      this.heights = [];
      this.res = t;
      this.res1 = t + 1;
      this.grads = [];
      this.norms = new Float32Array(this.res1 * this.res1 * 3);
      this.verts = new Float32Array(this.res1 * this.res1 * 3);
      this.roadProx = new Float32Array(this.res1 * this.res1);
      this.treeMask = new Float32Array(this.res1 * this.res1);
      this.curves = new Float32Array(this.res1 * this.res1);
      this.signedRoadProx = [];
    }
    initGeneration(e, t, i, s = false, n) {
      this.initialised = false;
      this.retired = false;
      this.hide();
      this.active = false;
      this.originNode = e;
      this.originIndex = e.i;
      this.coords = t;
      this.tileCoords = {
        x: t.x % Dt,
        z: t.z % Dt
      };
      this.heightmap = n;
      if (this.tileCoords.x < 0) {
        this.tileCoords.x += Dt;
      }
      if (this.tileCoords.z < 0) {
        this.tileCoords.z += Dt;
      }
      this.originPos = {
        x: t.x * Tt,
        y: 0,
        z: t.z * Tt
      };
      this.originPos.y = this.heightmap.getXZ(this.originPos.x, this.originPos.z);
      this.centroid.set(this.originPos.x + 5, this.originPos.y, this.originPos.z + 5);
      this.tileset = i;
      this.tileIndex = i.nextTileIndex++;
      this.tileset.registerCallback(this.tileIndex, e => {
        this.tileIndex = e;
      });
      this.tileset.setRetireIndex(this.originIndex);
      if (this.tileIndex == 0) {
        this.tileset.setOrigin(this.originPos);
      }
      this.indexOffset = this.tileIndex * this.tileset.vertexCount;
      this.genRow = 0;
      this.genIndex = 0;
      this.farCell.x = Math.floor(this.originPos.x / Mt);
      this.farCell.z = Math.floor(this.originPos.z / Mt);
      this.preHeights = [];
      if (jh.value.detailLodIndex == 0) {
        this.precomputeHeights();
        this.getHeight = this.lookupHeight2;
      } else {
        this.getHeight = n.getXZ.bind(n);
      }
      this.preCurves = [];
      this.precomputeCurvature();
      this.initialised = this.preInitialise(s);
      if (this.initialised && s) {
        while (!this.generate());
        this.display(this.lod == 1);
      }
    }
    preInitialise() {
      return true;
    }
    static sharpLerpAB(e, t, i) {
      return (t - e) * i + e;
    }
    static hockeyLerp(e) {
      if (e > 0.3333) {
        let t = 1 - (e - 0.3333) / 0.6667;
        return 1 - t * t * 0.5;
      }
      return e * 1.5;
    }
    getNormal(e, t) {
      let i;
      let s;
      i = e < 0 ? Math.floor((Tt + e % Tt) / Tt * this.res) : Math.floor(e % Tt / Tt * this.res);
      s = t < 0 ? Math.floor((Tt + t % Tt) / Tt * this.res) : Math.floor(t % Tt / Tt * this.res);
      let n = (i * this.res1 + s) * 3;
      return [this.norms[n], this.norms[n + 1], this.norms[n + 2]];
    }
    getNormalAtIndex(e) {}
    lookupHeight(e, t) {
      ai.tx = (e - this.originPos.x) / Tt * this.res;
      ai.tz = (t - this.originPos.z) / Tt * this.res;
      ai.x = Math.floor(ai.tx);
      ai.z = Math.floor(ai.tz);
      ai.tx -= ai.x;
      ai.tz -= ai.z;
      ai.xi = ai.x * this.res1;
      ai.zi = ai.z;
      ai.c1 = this.heights[ai.xi + ai.zi] * (1 - ai.tx) + this.heights[ai.xi + this.res1 + ai.zi] * ai.tx;
      ai.c2 = this.heights[ai.xi + ai.zi + 1] * (1 - ai.tx) + this.heights[ai.xi + this.res1 + ai.zi + 1] * ai.tx;
      return ai.c1 * (1 - ai.tz) + ai.c2 * ai.tz;
    }
    lerpHeight(e, t, i) {
      ai.lh = 0;
      i.h = i.n.h + i.t * (i.n.next.h - i.n.h);
      i.gfa = i.n.gfa + i.t * (i.n.next.gfa - i.n.gfa);
      i.ga = Math.max(Math.abs(i.g), Math.abs(i.h)) / 3.6;
      i.w += Ut + i.ga;
      if (WR_decoC()) {
        i.w += WR_apron(i);
      }
      i.y -= 0.01 + i.gfa * 0.01;
      i.ga = 1 - i.ga * i.ga;
      ai.rm = 4 + Math.min(0.75, Math.max(0.4, i.ga)) * 16;
      if (i.d < i.w + ai.rm) {
        if (i.d < i.w && !i.n.bridge) {
          ai.lh = i.y;
        } else {
          ai.lt = Math.max(0, Math.min(1, (i.d - i.w) * 2 / ai.rm));
          ai.lt = oi.hockeyLerp(ai.lt);
          ai.lh = this.getHeight(e, t);
          if (i.n.bridge && ai.lh < 0) {
            if (ai.lh > -i.y) {
              ai.lt = Math.max(ai.lt, ai.lh / -i.y);
            } else {
              ai.lt = 1;
            }
          }
          ai.lh = ai.lh * ai.lt + i.y * (1 - ai.lt);
        }
      } else {
        ai.lh = this.getHeight(e, t);
      }
      return ai.lh;
    }
    static lerpHeightGlobal(e, t, i, s) {
      let n = 0;
      i.ga = Math.max(Math.abs(i.g), Math.abs(i.n.h)) / 3.6;
      i.w += Ut + i.ga;
      i.y -= 0.01 + i.n.gfa * 0.02;
      i.ga = 1 - i.ga * i.ga;
      ai.rm = 4 + Math.min(0.75, Math.max(0.4, i.ga)) * 16;
      if (i.d < i.w + ai.rm) {
        if (i.d < i.w && !i.n.bridge) {
          n = i.y;
        } else {
          let a = Math.max(0, Math.min(1, (i.d - i.w) * 2 / ai.rm));
          a = oi.hockeyLerp(a);
          n = s(e, t);
          if (i.n.bridge && n < 0) {
            a = n > -i.y ? Math.max(a, n / -i.y) : 1;
          }
          n = n * a + i.y * (1 - a);
        }
      } else {
        n = s(e, t);
      }
      return n;
    }
    lookupHeight2(e, t) {
      ai.tx = (e - this.originPos.x) / Tt;
      ai.tz = (t - this.originPos.z) / Tt;
      if (ai.tx < 0) {
        ai.tx += 1;
        if (ai.tz < 0) {
          ai.tz += 1;
          ai.c1 = this.preHeights[0] * (1 - ai.tx) + this.preHeights[1] * ai.tx;
          ai.c2 = this.preHeights[4] * (1 - ai.tx) + this.preHeights[5] * ai.tx;
        } else if (ai.tz > 1) {
          ai.tz -= 1;
          ai.c1 = this.preHeights[8] * (1 - ai.tx) + this.preHeights[9] * ai.tx;
          ai.c2 = this.preHeights[12] * (1 - ai.tx) + this.preHeights[13] * ai.tx;
        } else {
          ai.c1 = this.preHeights[4] * (1 - ai.tx) + this.preHeights[5] * ai.tx;
          ai.c2 = this.preHeights[8] * (1 - ai.tx) + this.preHeights[9] * ai.tx;
        }
      } else if (ai.tx > 1) {
        ai.tx -= 1;
        if (ai.tz < 0) {
          ai.tz += 1;
          ai.c1 = this.preHeights[2] * (1 - ai.tx) + this.preHeights[3] * ai.tx;
          ai.c2 = this.preHeights[6] * (1 - ai.tx) + this.preHeights[7] * ai.tx;
        } else if (ai.tz > 1) {
          ai.tz -= 1;
          ai.c1 = this.preHeights[10] * (1 - ai.tx) + this.preHeights[11] * ai.tx;
          ai.c2 = this.preHeights[14] * (1 - ai.tx) + this.preHeights[15] * ai.tx;
        } else {
          ai.c1 = this.preHeights[6] * (1 - ai.tx) + this.preHeights[7] * ai.tx;
          ai.c2 = this.preHeights[10] * (1 - ai.tx) + this.preHeights[11] * ai.tx;
        }
      } else if (ai.tz < 0) {
        ai.tz += 1;
        ai.c1 = this.preHeights[1] * (1 - ai.tx) + this.preHeights[2] * ai.tx;
        ai.c2 = this.preHeights[5] * (1 - ai.tx) + this.preHeights[6] * ai.tx;
      } else if (ai.tz > 1) {
        ai.tz -= 1;
        ai.c1 = this.preHeights[9] * (1 - ai.tx) + this.preHeights[10] * ai.tx;
        ai.c2 = this.preHeights[13] * (1 - ai.tx) + this.preHeights[14] * ai.tx;
      } else {
        ai.c1 = this.preHeights[5] * (1 - ai.tx) + this.preHeights[6] * ai.tx;
        ai.c2 = this.preHeights[9] * (1 - ai.tx) + this.preHeights[10] * ai.tx;
      }
      return ai.c1 * (1 - ai.tz) + ai.c2 * ai.tz;
    }
    generate() {
      if (!this.initialised) {
        this.initialised = this.preInitialise();
        return false;
      }
      if (this.genRow > this.res) {
        return true;
      }
      let e;
      let t;
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      let h;
      this.genIndex = this.genRow * (this.res + 1) * 3;
      r = this.genRow / this.res * 10;
      for (let l = 0; l <= this.res; l++) {
        h = l / this.res * 10;
        e = this.genIndex + l * 3;
        t = e / 3;
        a = r + this.originPos.x;
        o = h + this.originPos.z;
        n = ii(a, o, this.originNode, this.lod == 1);
        n.e = Ut + Math.abs(n.da);
        this.signedRoadProx[t] = n.d - (n.w + n.e);
        i = n.d - n.w;
        s = this.lerpHeight(a, o, n);
        if (this.isDebug) {
          console.log(n.t, n.n.h, n.n.gfa, n.n.next.gfa);
        }
        this.heights[t] = s;
        this.roadProx[t] = i;
        if (WR_decoC()) WR_vegNear(this, t, n.n, i, a, o);
        this.treeMask[t] = 0;
        this.verts[e] = a - this.tileset.origin.x;
        this.verts[e + 1] = s - this.tileset.origin.y;
        this.verts[e + 2] = o - this.tileset.origin.z;
      }
      if (this.genRow > 0) {
        this.computeSquareNormalsRow(this.genRow - 1);
        this.postProcessRow(this.genRow - 1);
      }
      this.genRow++;
      if (this.genRow > this.res) {
        this.computeSquareNormalsRow(this.genRow - 1);
        this.centroid.y = (this.heights[0] + this.heights[this.res] + this.heights[this.res * this.res1] + this.heights[this.res1 * this.res + this.res]) / 4;
        this.centroid.sub(this.tileset.origin);
        this.postProcessRow(this.genRow - 1);
        this.postProcessCell();
      }
      return this.genRow > this.res;
    }
    postProcessRow(e) {}
    postProcessCell() {}
    computeSquareNormalsRow(e) {
      let t;
      let i;
      let s;
      let n;
      let a;
      let o;
      let h;
      let l;
      let d;
      let c;
      let p = Tt / this.res;
      let u = p * 2;
      let g = new r.W();
      let m = new r.W();
      d = e * this.res1;
      t = 0;
      for (; t <= this.res; t++) {
        o = e * p + this.originPos.x;
        h = t * p + this.originPos.z;
        if (t == 0) {
          o = e * p + this.originPos.x;
          h = this.originPos.z - p;
          l = ii(o, h, this.originNode, this.lod == 1);
          n = this.lerpHeight(o, h, l);
        } else {
          n = this.heights[d + (t - 1)];
        }
        if (t == this.res) {
          o = e * p + this.originPos.x;
          h = this.originPos.z + (t + 1) * p;
          l = ii(o, h, this.originNode, this.lod == 1);
          a = this.lerpHeight(o, h, l);
        } else {
          a = this.heights[d + (t + 1)];
        }
        if (e == 0) {
          o = this.originPos.x - p;
          h = t * p + this.originPos.z;
          l = ii(o, h, this.originNode, this.lod == 1);
          i = this.lerpHeight(o, h, l);
        } else {
          i = this.heights[(e - 1) * this.res1 + t];
        }
        if (e == this.res) {
          o = (e + 1) * p + this.originPos.x;
          h = t * p + this.originPos.z;
          l = ii(o, h, this.originNode, this.lod == 1);
          s = this.lerpHeight(o, h, l);
        } else {
          s = this.heights[(e + 1) * this.res1 + t];
        }
        g.set(u, s - i, 0);
        m.set(0, a - n, u);
        g.cross(m).normalize().negate();
        c = (d + t) * 3;
        this.norms[c] = g.x;
        this.norms[c + 1] = g.y;
        this.norms[c + 2] = g.z;
        let r = e / this.res1;
        let x = t / this.res1;
        let v = this.preCurves[0] * (1 - r) + this.preCurves[1] * r;
        let w = this.preCurves[2] * (1 - r) + this.preCurves[3] * r;
        this.curves[d + t] = v * (1 - x) + w * x;
        this.grads[d + t] = 1 - Math.abs(g.dot(ni));
      }
    }
    precomputeHeights() {
      this.preHeights.length = 0;
      let e;
      let t;
      let i = this.originPos.x;
      let s = this.originPos.z;
      for (t = -1; t < 3; t++) {
        for (e = -1; e < 3; e++) {
          this.preHeights.push(this.heightmap.getXZ(i + e * 10, s + t * 10));
        }
      }
    }
    precomputeCurvature() {
      let e = this.originPos.x;
      let t = this.originPos.z;
      this.getCurvature(e, t);
      this.getCurvature(e + 10, t);
      this.getCurvature(e, t + 10);
      this.getCurvature(e + 10, t + 10);
    }
    getCurvature(e, t, i = 5) {
      let s = this.heightmap.getXZLayer(e - i, t, 0) + this.heightmap.getXZLayer(e + i, t, 0) + this.heightmap.getXZLayer(e, t - i, 0) + this.heightmap.getXZLayer(e, t + i, 0);
      s = s / 4 - this.heightmap.getXZ(e, t);
      this.preCurves.push(s * 0.02);
    }
    display(e = false) {
      this.active = true;
      this.tileset.tileReady(this.tileIndex, this.verts, this.norms, this.curves, this.roadProx, this.treeMask, this.centroid, e);
    }
    show() {
      this.tileset.draw();
      this.active = true;
    }
    hide() {
      this.active = false;
    }
    retire() {
      this.tileset.hideTile(this.tileIndex);
      this.retired = true;
    }
  }
  var ri = oi;
  class hi extends r.g {
    constructor(e, t) {
      super();
      let i;
      let s;
      let n;
      let a;
      let o = [];
      let h = [];
      let l = [];
      let d = [];
      this.res = e;
      this.size = t;
      this.count = (e + 1) * (e + 1);
      for (let r = 0; r <= e; r++) {
        for (let c = 0; c <= e; c++) {
          o.push(r / e * t, 0, c / e * t);
          l.push(0);
          if (r < e && c < e) {
            i = r * (e + 1) + c;
            s = r * (e + 1) + (c + 1);
            n = (r + 1) * (e + 1) + c;
            a = (r + 1) * (e + 1) + (c + 1);
            h.push(i, s, n);
            h.push(s, a, n);
          }
          d.push(0);
        }
      }
      this.setIndex(h);
      this.setAttribute("position", new r.o(new Float32Array(o), 3));
      this.setAttribute("heightOffset", new r.o(new Float32Array(l), 1));
      this.attributes.heightOffset.setUsage(r.l);
      this.setAttribute("normal", new r.o(new Float32Array(o.length), 3));
      this.attributes.normal.setUsage(r.l);
      this.setAttribute("curvature", new r.o(new Float32Array(d), 1));
      this.attributes.curvature.setUsage(r.l);
    }
    computeBoundingSphere() {
      if (this.boundingSphere == null) {
        this.boundingSphere = new r.R(new r.W(), 0);
      }
      const e = this.attributes.position.array;
      const t = this.attributes.heightOffset.array;
      let i = e.length;
      let s = t.length;
      let n = e[i - 3] - e[0];
      let a = t[s - 1] - t[0];
      let o = e[i - 1] - e[2];
      let h = n * n + a * a + o * o;
      let l = this.res * (this.res + 1);
      let d = this.res;
      let c = l * 3;
      let p = d * 3;
      n = e[p] - e[c];
      a = t[d] - t[l];
      o = e[p + 2] - e[c + 2];
      let u = n * n + a * a + o * o;
      if (u > h) {
        this.boundingSphere.radius = Math.sqrt(u) / 2;
        this.boundingSphere.center.set((e[c] + e[p]) / 2, (t[l] + t[d]) / 2, (e[c + 2] + e[p + 2]) / 2);
      } else {
        this.boundingSphere.radius = Math.sqrt(h) / 2;
        this.boundingSphere.center.set((e[0] + e[i - 3]) / 2, (t[0] + t[s - 1]) / 2, (e[2] + e[i - 1]) / 2);
      }
      if (isNaN(this.boundingSphere.radius)) {
        console.error("THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The \"position\" attribute is likely to have NaN values.", this);
      }
    }
    computeTriangleNormals() {
      const e = this.index;
      const t = this.attributes.position;
      const i = this.attributes.normal;
      const s = new r.W();
      const n = new r.W();
      const a = new r.W();
      const o = new r.W();
      const h = new r.W();
      const l = new r.W();
      const d = new r.W();
      const c = new r.W();
      let p;
      let u;
      let g;
      for (let r = 0, m = e.count; r < m; r += 3) {
        p = e.getX(r + 0);
        u = e.getX(r + 1);
        g = e.getX(r + 2);
        s.fromBufferAttribute(t, p);
        n.fromBufferAttribute(t, u);
        a.fromBufferAttribute(t, g);
        d.subVectors(a, n);
        c.subVectors(s, n);
        d.cross(c);
        o.fromBufferAttribute(i, p);
        h.fromBufferAttribute(i, u);
        l.fromBufferAttribute(i, g);
        o.add(d);
        h.add(d);
        l.add(d);
        i.setXYZ(p, o.x, o.y, o.z);
        i.setXYZ(u, h.x, h.y, h.z);
        i.setXYZ(g, l.x, l.y, l.z);
      }
      this.normalizeNormals();
      this.attributes.normal.needsUpdate = true;
    }
  }
  const li = new r.W(0, 1, 0);
  const di = {
    vecV: new r.W(),
    vecH: new r.W()
  };
  var ci = class {
    constructor(e, t) {
      this.isDebug = false;
      this.genRow = 0;
      this.genIndex = 0;
      this.nodeIndex = 0;
      this.latestIndex = 0;
      this.overlapIndex = 0;
      this.overlapCells = [];
      this.needsOverlapRedraw = false;
      this.ready = false;
      this.originNode = null;
      this.exitNode = null;
      this.isDebug = false;
      this.res = Dt;
      this.res1 = this.res + 1;
      this.res3 = this.res1 * 3;
      this.size = Mt;
      this.heightmap = e;
      this.heights = [];
      this.grads = [];
      this.geo = new hi(this.res, this.size);
      this.ground = new r.B(this.geo, t);
      this.verts = this.geo.attributes.position.array;
      this.heightOffsets = this.geo.attributes.heightOffset.array;
      this.mesh = new r.G();
      this.mesh.matrixAutoUpdate = false;
      this.mesh.renderOrder = 10;
      this.mesh.add(this.ground);
      this.mesh.visible = false;
    }
    initGeneration(e, t, i, s, n, a, o = false) {
      this.hide();
      this.originNode = i;
      this.exitNode = s;
      this.originCoords = {
        x: e,
        z: t
      };
      this.originPos = {
        x: e * this.size,
        y: 0,
        z: t * this.size
      };
      this.heightmap = a;
      this.mesh.position.copy(this.originPos);
      this.needsOverlapRedraw = o;
      this.genRow = 0;
      this.genIndex = 0;
      this.overlapIndex = 0;
      this.overlapCells.length = 0;
      this.overlapTile = null;
      if (n) {
        this.overlapTile = n;
        this.overlapCells = Object.keys(this.overlapTile);
      }
      this.originPos.y = this.heightmap.getXZ(this.originPos.x, this.originPos.z);
      this.mesh.position.y = this.originPos.y;
      this.isDebug = false;
      this.ready = false;
    }
    resetOverlapMap(e, t) {
      this.exitNode = e;
      this.overlapIndex = 0;
      this.overlapCells.length = 0;
      this.overlapTile = null;
      if (t) {
        this.overlapTile = t;
        this.overlapCells = Object.keys(this.overlapTile);
      }
    }
    forceGenerate() {
      while (!this.generate());
      this.display();
    }
    generate() {
      if (this.genRow <= this.res) {
        this.genIndex = this.genRow * this.res1 * 3;
        di.i = 0;
        for (; di.i <= this.res; di.i++) {
          di.index = this.genIndex + di.i * 3;
          di.index3 = this.genRow * this.res1 + di.i;
          di.x = this.verts[di.index] + this.originPos.x;
          di.z = this.verts[di.index + 2] + this.originPos.z;
          di.h = this.heightmap.getXZ(di.x, di.z);
          this.heights[di.index3] = di.h;
          this.heightOffsets[di.index3] = di.h - this.mesh.position.y;
        }
        if (this.genRow > 0) {
          this.computeSquareNormalsRow(this.genRow - 1);
        }
        this.genRow++;
        if (this.genRow > this.res) {
          this.computeSquareNormalsRow(this.genRow - 1);
          this.geo.attributes.normal.needsUpdate = true;
          this.geo.attributes.curvature.needsUpdate = true;
        }
        return false;
      }
      if (this.overlapIndex < this.overlapCells.length) {
        di.ox = this.overlapCells[this.overlapIndex];
        for (di.oz in this.overlapTile[di.ox]) {
          if (!(this.overlapTile[di.ox][di.oz] < 0)) {
            di.index = di.ox * this.res1 + di.oz * 1;
            this.heightOffsets[di.index] = this.heights[di.index] - this.mesh.position.y - (6 + this.overlapTile[di.ox][di.oz] * 2.5);
          }
        }
        this.overlapIndex++;
        return false;
      }
      if (this.mesh.visible) {
        this.display();
      }
      this.ready = true;
      return true;
    }
    lookupHeight(e, t) {
      if (e < 0 || e > Mt || t < 0 || t > Mt) {
        return this.heightmap.getXZ(this.originPos.x + e, this.originPos.z + t);
      } else {
        di.cx = Math.max(e / 10, 0);
        di.cz = Math.max(t / 10, 0);
        di.ix = Math.min(Dt - 1, Math.floor(di.cx));
        di.iz = Math.min(Dt - 1, Math.floor(di.cz));
        di.index = this.res1 * di.ix + di.iz;
        di.px = di.cx - di.ix;
        di.pz = di.cz - di.iz;
        di.hx = this.heights[di.index] * (1 - di.px) + this.heights[di.index + this.res1] * di.px;
        di.hz = this.heights[di.index + 1] * (1 - di.px) + this.heights[di.index + this.res1 + 1] * di.px;
        return di.hx * (1 - di.pz) + di.hz * di.pz;
      }
    }
    display(e = false) {
      if (e && !this.ready) {
        while (!this.generate());
      }
      this.geo.attributes.heightOffset.needsUpdate = true;
      this.geo.computeBoundingSphere();
      this.mesh.updateMatrix();
      this.show();
    }
    retire() {
      this.hide();
    }
    show() {
      this.mesh.visible = true;
    }
    hide() {
      this.mesh.visible = false;
    }
    computeSquareNormalsRow(e) {
      di.d = Mt / this.res;
      di.d2 = di.d * 2;
      di.normalAttribute = this.geo.attributes.normal;
      di.curvatureAttribute = this.geo.attributes.curvature;
      di.rowIndex = e * this.res1;
      di.j = 0;
      for (; di.j <= this.res; di.j++) {
        di.hAvg = 0;
        di.tX = e * di.d + this.originPos.x;
        di.tZ = di.j * di.d + this.originPos.z;
        di.hAvg += this.heightmap.getXZLayer(di.tX + 5, di.tZ, 0);
        di.hAvg += this.heightmap.getXZLayer(di.tX - 5, di.tZ, 0);
        di.hAvg += this.heightmap.getXZLayer(di.tX, di.tZ + 5, 0);
        di.hAvg += this.heightmap.getXZLayer(di.tX, di.tZ - 5, 0);
        di.hAvg = di.hAvg / 4 - this.heights[di.rowIndex + di.j];
        if (di.j == 0) {
          di.tX = e * di.d + this.originPos.x;
          di.tZ = this.originPos.z - di.d;
          di.left = this.heightmap.getXZ(di.tX, di.tZ);
        } else {
          di.left = this.heights[di.rowIndex + (di.j - 1)];
        }
        if (di.j == this.res) {
          di.tX = e * di.d + this.originPos.x;
          di.tZ = this.originPos.z + (di.j + 1) * di.d;
          di.right = this.heightmap.getXZ(di.tX, di.tZ);
        } else {
          di.right = this.heights[di.rowIndex + (di.j + 1)];
        }
        if (e == 0) {
          di.tX = this.originPos.x - di.d;
          di.tZ = di.j * di.d + this.originPos.z;
          di.up = this.heightmap.getXZ(di.tX, di.tZ);
        } else {
          di.up = this.heights[(e - 1) * this.res1 + di.j];
        }
        if (e == this.res) {
          di.tX = (e + 1) * di.d + this.originPos.x;
          di.tZ = di.j * di.d + this.originPos.z;
          di.down = this.heightmap.getXZ(di.tX, di.tZ);
        } else {
          di.down = this.heights[(e + 1) * this.res1 + di.j];
        }
        di.vecV.set(di.d2, di.down - di.up, 0);
        di.vecH.set(0, di.right - di.left, di.d2);
        di.vecV.cross(di.vecH).normalize().negate();
        di.normalAttribute.setXYZ(di.rowIndex + di.j, di.vecV.x, di.vecV.y, di.vecV.z);
        this.grads[di.rowIndex + di.j] = 1 - Math.abs(di.vecV.dot(li));
        di.curvatureAttribute.array[di.rowIndex + di.j] = di.hAvg * 0.02;
      }
    }
  };
  class pi {
    constructor() {
      this.nearGridCell = ri;
      this.farGridCell = ci;
    }
    sanitiseConfig(e) {
      if (!this.skinList.includes(e.value.skin)) {
        console.log("Scene config not compatible; reverting to default skin");
        e.set("skin", "default", true);
        e.set("weatherIndex", 0, true);
      }
    }
    loader() {
      return 1;
    }
    updateConfig(e, t) {}
    reset(e, t, i) {
      this.initialise(e, t, i);
    }
    initialise(e, t, i) {
      this.seed = e;
      i();
    }
    onMidlineReady() {}
    onGridReady() {}
    nextWeather() {}
    setScene(e) {}
    setWeather(e) {}
    nextSkin() {}
    nextTopography() {}
    prepareGeometry() {}
    update() {}
    destroy() {}
    onToggleBarriers(e) {}
  }
  pi.sceneName = "Scene";
  pi.hasTrees = true;
  pi.hasGrass = true;
  var ui = class {
    constructor(e) {
      this.rand = new window.alea(e || Ze);
    }
    generate() {}
    getXZ(e, t) {
      return 0;
    }
    getCell(e, t) {
      if (!(e in this.cacheAccess)) {
        this.cacheAccess[e] = {};
      }
      this.cacheAccess[e][t] = true;
      if (!this.cache[e] || !this.cache[e][t]) {
        this.cacheCell(e, t);
      }
      if (!(e in this.cacheAccess)) {
        this.cacheAccess[e] = {};
      }
      this.cacheAccess[e][t] = true;
      return this.cache[e][t];
    }
    clearCache() {
      if (this.cacheCount <= this.maxCached) {
        return;
      }
      let e;
      let t;
      for (e in this.cache) {
        for (t in this.cache[e]) {
          if (this.cacheAccess[e][t]) {
            this.cacheAccess[e][t] = false;
          } else {
            delete this.cache[e][t];
            delete this.cacheAccess[e][t];
            this.cacheCount--;
            if (this.cacheCount <= this.maxCached) {
              break;
            }
          }
        }
        if (this.cacheCount <= this.maxCached) {
          break;
        }
      }
    }
    generateCell(e, t) {
      return [];
    }
    cacheCell(e, t) {
      this.cacheCount++;
      this.clearCache();
      let i = this.generateCell(e, t);
      if (!(e in this.cache)) {
        this.cache[e] = {};
      }
      this.cache[e][t] = i;
    }
    destroy() {}
  };
  const gi = "Hanne!";
  const mi = {
    layer: 0,
    d: 0,
    h: 0,
    sq: 0,
    sqb: 0,
    wx: 0,
    wz: 0,
    ox: 0,
    oz: 0,
    px: 0,
    pz: 0,
    cell: null,
    ix: 0,
    iz: 0,
    depth: 0
  };
  const xi = {
    ...mi
  };
  const vi = {};
  var wi = class extends ui {
    constructor(...e) {
      super(...e);
      this.resolution = 5;
      this.depth = 3;
      this.upscale = 2;
      this.heightScale = 1;
      this.heightOffset = 0;
      this.upscaleType = 0;
      this.controls = [];
      this.cache = {};
      this.cacheAccess = {};
      this.cacheCount = 0;
      this.maxCached = 9;
      this.qCache = {};
      this.smoothingFunc = () => {};
      this.useQuick = false;
      let t = e[1] || {};
      if (t.heightScale !== null) {
        this.heightScale = t.heightScale;
      }
      if (t.resolution !== null) {
        this.resolution = t.resolution;
      }
      this.seed = e[0] || gi;
      this.depth = t.depth || 3;
      this.radiusType = t.radiusType == null ? 1 : t.radiusType;
      this.upscale = t.upscale || 2;
      this.upscaleType = t.upscaleType == null ? 0 : t.upscaleType;
      this.upscaleFactor = t.upscaleFactor == null ? 2 : t.upscaleFactor;
      this.squared = t.squared || false;
      this.compound = t.compound || false;
      this.depthHeightFactor = t.depthHeightFactor || 1;
      this.smoothLerpIndex = t.smoothLerp == null ? 2 : t.smoothLerp;
      switch (this.smoothLerpIndex) {
        case 2:
          this.smoothingFunc = this.smootherLerp;
          break;
        case 1:
          this.smoothingFunc = this.smoothLerp;
          break;
        case 0:
        default:
          this.smoothingFunc = this.sharpLerp;
      }
      if (t.resolutions != null) {
        this.resolutions = t.resolutions;
        this.resolution = this.resolutions[0];
        this.depth = this.resolutions.length;
      } else {
        this.resolutions = [this.resolution];
        for (let e = 0; e < this.depth - 1; e++) {
          this.resolutions.push(this.calculateNextDepthResolution(this.resolutions[e], e));
        }
      }
      this.controls = [];
      this.cellScaleMetres = 1000;
      this.cellScaleWorld = 3000;
      this.heightOffset = t.heightOffset;
      this.cacheCell(0, 0);
    }
    cosLerp(e) {
      return Math.cos(e * 3.1415) + 1;
    }
    sharpLerp(e) {
      return 1 - e;
    }
    smoothLerp(e) {
      return (3 - e * 2) * -1 * e * e + 1;
    }
    smootherLerp(e) {
      return (e * (e * 6 - 15) + 10) * e * e * e * -1 + 1;
    }
    sharpLerpAB(e, t, i) {
      return (t - e) * i + e;
    }
    smootherLerpAB(e, t, i) {
      return (i * (i * 6 - 15) + 10) * i * i * i * (t - e) + e;
    }
    lerpHeight(e, t, i, s) {
      if ((e = (s.x - t) * (s.x - t) + (s.z - i) * (s.z - i)) < s.r2) {
        return this.smoothingFunc(e / s.r2) * s.y;
      } else {
        return 0;
      }
    }
    clearCache() {
      if (!(this.cacheCount <= this.maxCached)) {
        for (vi.ox in this.cache) {
          if (!this.cacheAccess[vi.ox]) {
            this.cacheAccess[vi.ox] = {};
          }
          for (vi.oz in this.cache[vi.ox]) {
            if (this.cacheAccess[vi.ox][vi.oz]) {
              this.cacheAccess[vi.ox][vi.oz] = false;
            } else {
              delete this.cache[vi.ox][vi.oz];
              delete this.cacheAccess[vi.ox][vi.oz];
              this.cacheCount--;
              if (this.cacheCount <= this.maxCached) {
                break;
              }
            }
          }
          if (this.cacheCount <= this.maxCached) {
            break;
          }
        }
      }
    }
    cacheCell(e, t) {
      this.cacheCount++;
      this.clearCache();
      vi.cell = [];
      vi.hFactor = 1;
      vi.rand = new window.alea(this.seed + e + t);
      vi.depthRes = this.resolution;
      vi.layer = [];
      vi.dhf = this.depthHeightFactor;
      vi.d = 0;
      for (; vi.d < this.depth; vi.d++) {
        vi.depthRes = this.resolutions[vi.d];
        vi.hFactor = this.resolution / vi.depthRes * vi.dhf;
        vi.dhf *= this.depthHeightFactor;
        vi.layer = [];
        vi.rad = 1 / vi.depthRes;
        vi.i = 0;
        for (; vi.i < vi.depthRes; vi.i++) {
          vi.subLayer = [];
          vi.j = 0;
          for (; vi.j < vi.depthRes; vi.j++) {
            vi.h = vi.rand() * 2 - 1;
            if (this.squared) {
              if (vi.h < 0) {
                vi.h *= -vi.h * (1 + vi.h) * 4;
              } else {
                vi.h *= vi.h * (1 - vi.h) * 4;
              }
            }
            vi.h *= vi.hFactor;
            vi.subLayer.push({
              x: (vi.i + 0.5) / vi.depthRes,
              y: vi.h * this.heightScale,
              z: (vi.j + 0.5) / vi.depthRes,
              r: vi.rad,
              r2: vi.rad * vi.rad
            });
          }
          vi.layer.push(vi.subLayer);
        }
        vi.cell.push(vi.layer);
      }
      if (!(e in this.cache)) {
        this.cache[e] = {};
      }
      this.cache[e][t] = vi.cell;
    }
    calculateNextDepthResolution(e, t) {
      switch (this.upscaleType) {
        case 5:
          let i;
          let s = this.resolution;
          let n = this.resolution;
          for (let e = 0; e < t + 1; e++) {
            i = s + n;
            n = s;
            s = i;
          }
          return i;
        case 4:
          return e * this.upscaleFactor + (t + 1);
        case 3:
          return Math.round(e * this.upscaleFactor);
        case 2:
          return Math.pow(this.resolution, t + 2);
        case 1:
          return this.resolution + Math.pow(this.upscale, t + 1);
        case 0:
        default:
          return e + this.upscale * (t + 1);
      }
    }
    getNextDepthResolution(e, t) {
      return this.resolutions[t + 1];
    }
    getResolution(e, t) {
      return this.resolutions[t];
    }
    getNode(e, t, i, s) {}
    getCell(e, t) {
      if (!(e in this.cacheAccess)) {
        this.cacheAccess[e] = {};
      }
      this.cacheAccess[e][t] = true;
      if (!this.cache[e] || !this.cache[e][t]) {
        this.cacheCell(e, t);
      }
      if (!(e in this.cacheAccess)) {
        this.cacheAccess[e] = {};
      }
      this.cacheAccess[e][t] = true;
      return this.cache[e][t];
    }
    getQuickCell(e, t) {
      if (!this.cache[e] || !this.cache[e][t]) {
        this.cacheCell(e, t);
      }
      if (!(e in this.cacheAccess)) {
        this.cacheAccess[e] = {};
      }
      this.cacheAccess[e][t] = true;
      if (!this.qCache[e] || !this.qCache[e][t]) {
        this.quickCache(e, t, this.cache[e][t][this.depth - 1]);
      }
      return this.qCache[e][t];
    }
    quickCache(e, t, i) {
      if (e in this.qCache) {
        if (t in this.qCache[e]) {
          return;
        }
      } else {
        this.qCache[e] = {};
      }
      let s = [];
      this.useQuick = false;
      for (let n of i) {
        let i = [];
        for (let s of n) {
          i.push({
            x: s.x,
            y: this.getXZ((e + s.x) * this.cellScaleWorld, (t + s.z) * this.cellScaleWorld),
            z: s.z,
            r: s.r,
            r2: s.r2
          });
        }
        s.push(i);
      }
      this.useQuick = true;
      this.qCache[e][t] = s;
    }
    getXZQuick(e, t) {
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      xi.d = 0;
      xi.h = 0;
      xi.wx = e / this.cellScaleWorld;
      xi.wz = t / this.cellScaleWorld;
      xi.ox = Math.floor(xi.wx);
      xi.oz = Math.floor(xi.wz);
      xi.px = xi.wx - xi.ox;
      xi.pz = xi.wz - xi.oz;
      xi.layer = this.getQuickCell(xi.ox, xi.oz);
      xi.sq = this.getResolution(this.resolution, this.depth - 1);
      xi.sqb = xi.sq - 1;
      xi.ssq = xi.sq;
      xi.ssqb = xi.sqb;
      i = xi.px * xi.sq - 0.5;
      xi.ix = Math.floor(xi.px * xi.sq - 0.5);
      s = xi.pz * xi.sq - 0.5;
      xi.iz = Math.floor(xi.pz * xi.sq - 0.5);
      i -= xi.ix;
      s -= xi.iz;
      if (xi.ix >= 0) {
        n = xi.iz >= 0 ? xi.layer[xi.ix][xi.iz].y : this.getQuickCell(xi.ox, xi.oz - 1)[xi.ix][xi.sqb].y;
        a = xi.iz < xi.ssqb ? xi.layer[xi.ix][xi.iz + 1].y : this.getQuickCell(xi.ox, xi.oz + 1)[xi.ix][0].y;
      } else {
        n = xi.iz >= 0 ? this.getQuickCell(xi.ox - 1, xi.oz)[xi.sqb][xi.iz].y : this.getQuickCell(xi.ox - 1, xi.oz - 1)[xi.sqb][xi.sqb].y;
        a = xi.iz < xi.ssqb ? this.getQuickCell(xi.ox - 1, xi.oz)[xi.sqb][xi.iz + 1].y : this.getQuickCell(xi.ox - 1, xi.oz + 1)[xi.sqb][0].y;
      }
      if (xi.ix < xi.ssqb) {
        o = xi.iz >= 0 ? xi.layer[xi.ix + 1][xi.iz].y : this.getQuickCell(xi.ox, xi.oz - 1)[xi.ix + 1][xi.sqb].y;
        r = xi.iz < xi.ssqb ? xi.layer[xi.ix + 1][xi.iz + 1].y : this.getQuickCell(xi.ox, xi.oz + 1)[xi.ix + 1][0].y;
      } else {
        o = xi.iz >= 0 ? this.getQuickCell(xi.ox + 1, xi.oz)[0][xi.iz].y : this.getQuickCell(xi.ox + 1, xi.oz - 1)[0][xi.sqb].y;
        r = xi.iz < xi.ssqb ? this.getQuickCell(xi.ox + 1, xi.oz)[0][xi.iz + 1].y : this.getQuickCell(xi.ox + 1, xi.oz + 1)[0][0].y;
      }
      n = this.sharpLerpAB(n, a, s);
      o = this.sharpLerpAB(o, r, s);
      return this.sharpLerpAB(n, o, i);
    }
    getXZLayer(e, t, i) {
      mi.layer = 0;
      mi.d = 0;
      mi.h = 0;
      mi.sq = this.resolution;
      mi.sqb = mi.sq - 1;
      mi.wx = e / this.cellScaleWorld;
      mi.wz = t / this.cellScaleWorld;
      mi.ox = Math.floor(mi.wx);
      mi.oz = Math.floor(mi.wz);
      mi.px = mi.wx - mi.ox;
      mi.pz = mi.wz - mi.oz;
      mi.cell = this.getCell(mi.ox, mi.oz);
      let s = this.depth;
      mi.depth = 0;
      let n = 0;
      for (mi.layer of mi.cell) {
        if (n++ === i) {
          if (mi.depth == s) {
            break;
          }
          mi.ix = Math.floor(mi.px * mi.sq - 0.5);
          mi.iz = Math.floor(mi.pz * mi.sq - 0.5);
          mi.th = 0;
          if (mi.ix >= 0) {
            if (mi.iz >= 0) {
              mi.th += this.lerpHeight(mi.d, mi.px, mi.pz, mi.layer[mi.ix][mi.iz]);
            } else {
              mi.th += this.lerpHeight(mi.d, mi.px, mi.pz + 1, this.getCell(mi.ox, mi.oz - 1)[mi.depth][mi.ix][mi.sqb]);
            }
            if (mi.iz < mi.sqb) {
              mi.th += this.lerpHeight(mi.d, mi.px, mi.pz, mi.layer[mi.ix][mi.iz + 1]);
            } else {
              mi.th += this.lerpHeight(mi.d, mi.px, mi.pz - 1, this.getCell(mi.ox, mi.oz + 1)[mi.depth][mi.ix][0]);
            }
          } else {
            if (mi.iz >= 0) {
              mi.th += this.lerpHeight(mi.d, mi.px + 1, mi.pz, this.getCell(mi.ox - 1, mi.oz)[mi.depth][mi.sqb][mi.iz]);
            } else {
              mi.th += this.lerpHeight(mi.d, mi.px + 1, mi.pz + 1, this.getCell(mi.ox - 1, mi.oz - 1)[mi.depth][mi.sqb][mi.sqb]);
            }
            if (mi.iz < mi.sqb) {
              mi.th += this.lerpHeight(mi.d, mi.px + 1, mi.pz, this.getCell(mi.ox - 1, mi.oz)[mi.depth][mi.sqb][mi.iz + 1]);
            } else {
              mi.th += this.lerpHeight(mi.d, mi.px + 1, mi.pz - 1, this.getCell(mi.ox - 1, mi.oz + 1)[mi.depth][mi.sqb][0]);
            }
          }
          if (mi.ix < mi.sqb) {
            if (mi.iz >= 0) {
              mi.th += this.lerpHeight(mi.d, mi.px, mi.pz, mi.layer[mi.ix + 1][mi.iz]);
            } else {
              mi.th += this.lerpHeight(mi.d, mi.px, mi.pz + 1, this.getCell(mi.ox, mi.oz - 1)[mi.depth][mi.ix + 1][mi.sqb]);
            }
            if (mi.iz < mi.sqb) {
              mi.th += this.lerpHeight(mi.d, mi.px, mi.pz, mi.layer[mi.ix + 1][mi.iz + 1]);
            } else {
              mi.th += this.lerpHeight(mi.d, mi.px, mi.pz - 1, this.getCell(mi.ox, mi.oz + 1)[mi.depth][mi.ix + 1][0]);
            }
          } else {
            if (mi.iz >= 0) {
              mi.th += this.lerpHeight(mi.d, mi.px - 1, mi.pz, this.getCell(mi.ox + 1, mi.oz)[mi.depth][0][mi.iz]);
            } else {
              mi.th += this.lerpHeight(mi.d, mi.px - 1, mi.pz + 1, this.getCell(mi.ox + 1, mi.oz - 1)[mi.depth][0][mi.sqb]);
            }
            if (mi.iz < mi.sqb) {
              mi.th += this.lerpHeight(mi.d, mi.px - 1, mi.pz, this.getCell(mi.ox + 1, mi.oz)[mi.depth][0][mi.iz + 1]);
            } else {
              mi.th += this.lerpHeight(mi.d, mi.px - 1, mi.pz - 1, this.getCell(mi.ox + 1, mi.oz + 1)[mi.depth][0][0]);
            }
          }
          mi.h += mi.th;
          mi.depth++;
          mi.sq = this.resolutions[mi.depth];
          mi.sqb = mi.sq - 1;
        } else {
          mi.depth++;
          mi.sq = this.resolutions[mi.depth];
          mi.sqb = mi.sq - 1;
        }
      }
      return mi.h + this.heightOffset;
    }
    getXZ(e, t, i) {
      mi.d = 0;
      mi.h = 0;
      mi.heightFactor = 1;
      mi.sq = this.resolution;
      mi.sqb = mi.sq - 1;
      mi.wx = e / this.cellScaleWorld;
      mi.wz = t / this.cellScaleWorld;
      mi.ox = Math.floor(mi.wx);
      mi.oz = Math.floor(mi.wz);
      mi.px = mi.wx - mi.ox;
      mi.pz = mi.wz - mi.oz;
      mi.cell = this.getCell(mi.ox, mi.oz);
      i = i || this.depth;
      mi.depth = 0;
      for (mi.layer of mi.cell) {
        if (mi.depth == i) {
          break;
        }
        mi.ix = Math.floor(mi.px * mi.sq - 0.5);
        mi.iz = Math.floor(mi.pz * mi.sq - 0.5);
        mi.th = 0;
        if (mi.ix >= 0) {
          if (mi.iz >= 0) {
            mi.th += this.lerpHeight(mi.d, mi.px, mi.pz, mi.layer[mi.ix][mi.iz]);
          } else {
            mi.th += this.lerpHeight(mi.d, mi.px, mi.pz + 1, this.getCell(mi.ox, mi.oz - 1)[mi.depth][mi.ix][mi.sqb]);
          }
          if (mi.iz < mi.sqb) {
            mi.th += this.lerpHeight(mi.d, mi.px, mi.pz, mi.layer[mi.ix][mi.iz + 1]);
          } else {
            mi.th += this.lerpHeight(mi.d, mi.px, mi.pz - 1, this.getCell(mi.ox, mi.oz + 1)[mi.depth][mi.ix][0]);
          }
        } else {
          if (mi.iz >= 0) {
            mi.th += this.lerpHeight(mi.d, mi.px + 1, mi.pz, this.getCell(mi.ox - 1, mi.oz)[mi.depth][mi.sqb][mi.iz]);
          } else {
            mi.th += this.lerpHeight(mi.d, mi.px + 1, mi.pz + 1, this.getCell(mi.ox - 1, mi.oz - 1)[mi.depth][mi.sqb][mi.sqb]);
          }
          if (mi.iz < mi.sqb) {
            mi.th += this.lerpHeight(mi.d, mi.px + 1, mi.pz, this.getCell(mi.ox - 1, mi.oz)[mi.depth][mi.sqb][mi.iz + 1]);
          } else {
            mi.th += this.lerpHeight(mi.d, mi.px + 1, mi.pz - 1, this.getCell(mi.ox - 1, mi.oz + 1)[mi.depth][mi.sqb][0]);
          }
        }
        if (mi.ix < mi.sqb) {
          if (mi.iz >= 0) {
            mi.th += this.lerpHeight(mi.d, mi.px, mi.pz, mi.layer[mi.ix + 1][mi.iz]);
          } else {
            mi.th += this.lerpHeight(mi.d, mi.px, mi.pz + 1, this.getCell(mi.ox, mi.oz - 1)[mi.depth][mi.ix + 1][mi.sqb]);
          }
          if (mi.iz < mi.sqb) {
            mi.th += this.lerpHeight(mi.d, mi.px, mi.pz, mi.layer[mi.ix + 1][mi.iz + 1]);
          } else {
            mi.th += this.lerpHeight(mi.d, mi.px, mi.pz - 1, this.getCell(mi.ox, mi.oz + 1)[mi.depth][mi.ix + 1][0]);
          }
        } else {
          if (mi.iz >= 0) {
            mi.th += this.lerpHeight(mi.d, mi.px - 1, mi.pz, this.getCell(mi.ox + 1, mi.oz)[mi.depth][0][mi.iz]);
          } else {
            mi.th += this.lerpHeight(mi.d, mi.px - 1, mi.pz + 1, this.getCell(mi.ox + 1, mi.oz - 1)[mi.depth][0][mi.sqb]);
          }
          if (mi.iz < mi.sqb) {
            mi.th += this.lerpHeight(mi.d, mi.px - 1, mi.pz, this.getCell(mi.ox + 1, mi.oz)[mi.depth][0][mi.iz + 1]);
          } else {
            mi.th += this.lerpHeight(mi.d, mi.px - 1, mi.pz - 1, this.getCell(mi.ox + 1, mi.oz + 1)[mi.depth][0][0]);
          }
        }
        mi.temper = 1;
        if (mi.depth > 0) {
          mi.temper = Math.min(Math.max(0.25, (mi.h + this.heightOffset + 30) / 80), 1);
        }
        mi.h += mi.th * mi.temper;
        mi.depth++;
        mi.sq = this.resolutions[mi.depth];
        mi.sqb = mi.sq - 1;
      }
      return mi.h + this.heightOffset;
    }
  };
  var fi = i.p + "static/media/grass_summer_01.bb65c929.webp";
  var bi = i.p + "static/media/gravel_01.72d5f86f.webp";
  var Ai = i.p + "static/media/rock_06.7e502144.webp";
  var yi = i.p + "static/media/forest_summer_01.629b3e11.webp";
  var Ii = i.p + "static/media/heather_01.3b4049ea.webp";
  var Si = i.p + "static/media/sand_01.8bf3d9a0.webp";
  var Mi = i.p + "static/media/road_03.29415d96.webp";
  var Di = i.p + "static/media/road_03_base.2e84c9f2.webp";
  var Ci = i.p + "static/media/foliage_grass_summer.2ca20eaf.webp";
  var ki = i.p + "static/media/foliage_bush_summer.7d19f331.webp";
  var Ni = i.p + "static/media/trees_summer_far_04.9b418c41.webp";
  var ji = i.p + "static/media/trees_summer_near_04.0b483335.webp";
  var zi = i.p + "static/media/trees_summer_far_04b.71d33b5e.webp";
  var Oi = i.p + "static/media/trees_summer_near_04b.c599bf59.webp";
  var Li = i.p + "static/media/trees_autumn_near_01.e4b1c1b7.webp";
  var Ri = i.p + "static/media/trees_autumn_far_01.476e1169.webp";
  var Ti = i.p + "static/media/trees_autumn_near_01b.784c372a.webp";
  var Pi = i.p + "static/media/trees_autumn_far_01b.b7bc28be.webp";
  var Gi = i.p + "static/media/grass_autumn_01.c593833e.webp";
  var Bi = i.p + "static/media/forest_autumn_01.cd958a6a.webp";
  var Wi = i.p + "static/media/foliage_grass_autumn.f92557d8.webp";
  var Fi = i.p + "static/media/foliage_bush_autumn.f642e219.webp";
  var Ei = i.p + "static/media/trees_spring_near_01.2740d9e4.webp";
  var Zi = i.p + "static/media/trees_spring_far_01.e5b43ddb.webp";
  var Hi = i.p + "static/media/trees_spring_far_01b.77e3faf6.webp";
  var Qi = i.p + "static/media/trees_spring_near_01b.dc9a1b07.webp";
  var Yi = i.p + "static/media/grass_spring_01.768b870f.webp";
  var Vi = i.p + "static/media/heather_spring_01.73869f54.webp";
  var Ui = i.p + "static/media/foliage_grass_spring.2de5b784.webp";
  var Xi = i.p + "static/media/foliage_bush_spring.53436f47.webp";
  var Ji = i.p + "static/media/snow_01.5d24a4d9.webp";
  var qi = i.p + "static/media/forest_winter.d339edd9.webp";
  var Ki = i.p + "static/media/road_04.c4c154ee.webp";
  var _i = i.p + "static/media/road_04_base.2ca13356.webp";
  var $i = i.p + "static/media/trees_winter_near_01.bc2b0a44.webp";
  var es = i.p + "static/media/trees_winter_far_01.22579e5a.webp";
  var ts = i.p + "static/media/trees_winter_near_01b.6c45b1e5.webp";
  var is = i.p + "static/media/trees_winter_far_01b.d995fc50.webp";
  var ss = i.p + "static/media/rock_06_winter.1a82fc8c.webp";
  var ns = i.p + "static/media/foliage_brush_winter.3157e6a1.webp";
  var as = i.p + "static/media/concrete_01.467e237b.webp";
  var os = i.p + "static/media/drystone_04.c9668f42.webp";
  var rs = i.p + "static/media/drystone_04_snow.aee09a95.webp";
  var hs = i.p + "static/media/wall_barrier_wood.06bbc7c3.webp";
  var ls = i.p + "static/media/wall_barrier_wood_snow.5df52f00.webp";
  var ds = i.p + "static/media/clouds_01b.d86e8361.webp";
  var cs = i.p + "static/media/clouds_02.d765d208.webp";
  var ps = i.p + "static/media/clouds_03.0544ea9f.webp";
  var us = i.p + "static/media/clouds_04.bdcd8039.webp";
  var gs = i.p + "static/media/clouds_sunrise_b.76566df4.webp";
  var ms = i.p + "static/media/clouds_autumn_sunset.97e16563.webp";
  var xs = i.p + "static/media/clouds_winter_sunrise.10f858c5.webp";
  var vs = i.p + "static/media/ambiance_summer_low.0e101ef7.mp3";
  var ws = i.p + "static/media/ambiance_spring.791a03fe.mp3";
  var fs = i.p + "static/media/ambiance_cloudy.4d5b0a33.mp3";
  var bs = i.p + "static/media/wind_02.deef0e2d.mp3";
  var As = i.p + "static/media/rock_06_bump.12f4b9f0.webp";
  var ys = i.p + "static/media/crossfade_fine.0d1ec73b.webp";
  var Is = i.p + "static/media/crossfade_finest.3013f964.webp";
  var Ss = i.p + "static/media/sea_waves.fba92bab.webp";
  const Ms = {
    treemap: {
      heightScale: 1,
      heightOffset: 1.25,
      resolutions: [3, 13, 41],
      squared: true,
      depthHeightFactor: 1.8,
      threshold: 0.3,
      threshold2: 0.6,
      threshold3: 0.65
    },
    topography: {
      straight: {
        heightmap: {
          heightScale: 190,
          heightOffset: 80,
          resolutions: [3, 7],
          compound: false,
          squared: true,
          depthHeightFactor: 0.6
        },
        roadWidth: 3.2,
        smoothWindow: 7
      },
      casual: {
        heightmap: {
          heightScale: 160,
          heightOffset: 110,
          resolutions: [5],
          compound: false,
          squared: true,
          depthHeightFactor: 0.9
        },
        roadWidth: 3.2,
        smoothWindow: 7
      },
      normal: {
        heightmap: {
          heightScale: 160,
          heightOffset: 95,
          resolutions: [3, 12, 24],
          compound: false,
          squared: true,
          depthHeightFactor: 1
        },
        roadWidth: 3,
        smoothWindow: 7
      },
      hard: {
        heightmap: {
          heightScale: 165,
          heightOffset: 120,
          resolutions: [3, 12, 24, 36],
          compound: false,
          squared: true,
          depthHeightFactor: 0.98
        },
        roadWidth: 2.8,
        smoothWindow: 5
      },
      easy: {
        heightmap: {
          heightScale: 180,
          heightOffset: 110,
          resolutions: [3, 12],
          compound: false,
          squared: true,
          depthHeightFactor: 0.9
        },
        roadWidth: 3.2,
        smoothWindow: 7
      },
      flat: {
        heightmap: {
          heightScale: 0,
          heightOffset: 50,
          resolution: 1,
          depth: 1,
          upscale: 1
        },
        roadWidth: 20,
        smoothWindow: 7
      }
    },
    weathers: {
      default: {
        audio: {
          ambiance: {
            src: vs,
            ls: 0.1,
            le: 0.1
          },
          wind: {
            src: bs,
            ls: 0.07,
            le: 0.07
          }
        },
        water: 7048371,
        waterSkyReflection: 10143703,
        underwater: 4215398,
        col: 16121855,
        hemTop: 6710886,
        hemGround: 16777215,
        skyCol: 6859256,
        skyColFar: 13368830,
        skyMap: ds,
        amb: 0,
        hem: 0.6,
        dir: 0.9,
        fogNear: 0.25,
        fogFar: 1,
        sunPos: [0, 100, 0]
      },
      clear: {
        col: 15794175,
        skyCol: 6859256,
        skyColFar: 13368830,
        hemTop: 13688285,
        hemGround: 6317670,
        water: 7048371,
        waterSkyReflection: 10143703,
        underwater: 4215398,
        amb: 0.2,
        hem: 0.2,
        dir: 0.8,
        fogNear: 0.5,
        fogFar: 1,
        sunPos: [0, 100, 0]
      },
      clearSpring: {
        col: 16777200,
        skyCol: 5815520,
        skyColFar: 11599615,
        hemTop: 12303274,
        hemGround: 8947831,
        water: 8034974,
        waterSkyReflection: 10872550,
        underwater: 4478295,
        amb: 0,
        hem: 0.6,
        dir: 0.8,
        fogNear: 0.1,
        fogFar: 1,
        sunPos: [0, 100, 0],
        audio: {
          ambiance: {
            src: ws,
            ls: 0.1,
            le: 0.1
          },
          wind: {
            src: bs,
            ls: 0.07,
            le: 0.07
          }
        }
      },
      clearAutumn: {
        col: 15794175,
        skyCol: 6859256,
        skyColFar: 13368830,
        hemTop: 11582395,
        hemGround: 8423560,
        water: 7048371,
        waterSkyReflection: 10143703,
        underwater: 4281193,
        amb: 0,
        hem: 0.5,
        dir: 0.7,
        fogNear: 0.2,
        fogFar: 1,
        sunPos: [0, 100, 0]
      },
      clearSnow: {
        col: 16645887,
        skyCol: 6611189,
        skyColFar: 9627639,
        skyMap: null,
        hemTop: 11582395,
        hemGround: 10529450,
        water: 9151142,
        waterSkyReflection: 11592172,
        underwater: 4213066,
        amb: 0.4,
        hem: 0,
        dir: 0.6,
        fogNear: -0.1,
        fogFar: 1
      },
      sunrise: {
        col: 16760805,
        skyCol: 14000311,
        skyColFar: 15752863,
        skyMap: gs,
        hemTop: 16760805,
        hemGround: 7825015,
        water: 11240347,
        waterSkyReflection: 13792927,
        underwater: 4536640,
        amb: 0,
        hem: 0.4,
        dir: 0.2,
        fogNear: 0,
        fogFar: 1
      },
      springSunrise: {
        col: 16763868,
        skyCol: 14517675,
        skyColFar: 16750020,
        skyMap: gs,
        hemTop: 16770028,
        hemGround: 7825015,
        water: 12682908,
        waterSkyReflection: 14388399,
        underwater: 4537407,
        amb: 0,
        hem: 0.5,
        dir: 0.25,
        fogNear: 0,
        fogFar: 1,
        audio: {
          ambiance: {
            src: ws,
            ls: 0.1,
            le: 0.1
          },
          wind: {
            src: bs,
            ls: 0.07,
            le: 0.07
          }
        }
      },
      autumnSunrise: {
        col: 15191218,
        skyCol: 12886223,
        skyColFar: 12371399,
        skyMap: null,
        hemTop: 15191218,
        water: 8285060,
        waterSkyReflection: 9939630,
        underwater: 3748667,
        hemGround: 16777215,
        amb: 0,
        hem: 0.4,
        dir: 0.1,
        fogNear: 0.25,
        fogFar: 1
      },
      winterSunrise: {
        col: 16641966,
        skyCol: 7829367,
        skyColFar: 13948336,
        skyMap: xs,
        hemTop: 13948336,
        hemGround: 5592405,
        water: 8158057,
        waterSkyReflection: 13088880,
        underwater: 4013366,
        amb: 0,
        hem: 0.5,
        dir: 0.25,
        fogNear: 0.25,
        fogFar: 1,
        particles: {
          colour: 12368284,
          half: true,
          speed: 0.8
        }
      },
      sunset: {
        col: 16761489,
        skyCol: 6611189,
        skyColFar: 16769464,
        skyMap: us,
        hemTop: 16772047,
        hemGround: 7829367,
        water: 10062204,
        waterSkyReflection: 14595739,
        underwater: 4209463,
        amb: 0.2,
        hem: 0.4,
        dir: 0.3,
        fogNear: 0,
        fogFar: 1
      },
      twilight: {
        col: 10650820,
        skyCol: 4539806,
        skyColFar: 10387156,
        skyMap: ps,
        hemTop: 10650820,
        hemGround: 6710886,
        water: 4868728,
        waterSkyReflection: 8152737,
        underwater: 2829110,
        amb: 0,
        hem: 0.4,
        dir: 0.2,
        fogNear: 0,
        fogFar: 1,
        headlights: true
      },
      autumnSunset: {
        col: 16767690,
        skyCol: 7562623,
        skyColFar: 13672883,
        skyMap: ms,
        hemTop: 15380673,
        hemGround: 6710886,
        water: 5984868,
        waterSkyReflection: 13209736,
        underwater: 3749181,
        amb: 0,
        hem: 0.5,
        dir: 0.2,
        fogNear: 0,
        fogFar: 1
      },
      winterSunset: {
        col: 14849919,
        skyCol: 15267574,
        skyColFar: 16566188,
        skyMap: null,
        hemTop: 16433573,
        hemGround: 6710886,
        water: 6903885,
        waterSkyReflection: 11903124,
        underwater: 3353897,
        amb: 0,
        hem: 0.3,
        dir: 0.1,
        fogNear: 0,
        fogFar: 1,
        headlights: true
      },
      rain: {
        audio: {
          ambiance: {
            src: fs,
            ls: 0.1,
            le: 0.1
          }
        },
        col: 11843770,
        hemTop: 11183520,
        hemGround: 6709334,
        skyCol: 10988204,
        skyColFar: 11843770,
        skyMap: ps,
        water: 7631213,
        waterSkyReflection: 10330788,
        underwater: 3552307,
        amb: 0,
        hem: 0.6,
        dir: 0.5,
        fogNear: 0,
        fogFar: 1,
        dynamicFog: true
      },
      springRain: {
        audio: {
          ambiance: {
            src: fs,
            ls: 0.1,
            le: 0.1
          }
        },
        col: 13750208,
        hemTop: 13421772,
        hemGround: 8947848,
        skyCol: 11381664,
        skyColFar: 13421248,
        skyMap: ds,
        water: 8159347,
        waterSkyReflection: 12304304,
        underwater: 3618868,
        amb: 0,
        hem: 0.6,
        dir: 0.6,
        fogNear: 0,
        fogFar: 1,
        dynamicFog: true
      },
      autumnRain: {
        audio: {
          ambiance: {
            src: fs,
            ls: 0.1,
            le: 0.1
          }
        },
        col: 10262415,
        hemTop: 16773350,
        hemGround: 6709334,
        skyCol: 9539465,
        skyColFar: 10263189,
        skyMap: cs,
        water: 4670524,
        waterSkyReflection: 7696744,
        underwater: 2828839,
        amb: 0,
        hem: 0.5,
        dir: 0.2,
        fogNear: 0,
        fogFar: 1,
        dynamicFog: true
      },
      night: {
        audio: {
          ambiance: {
            src: fs,
            ls: 0.1,
            le: 0.1
          }
        },
        col: 1184020,
        skyCol: 1184020,
        skyColFar: 1184020,
        skyMap: cs,
        water: 131332,
        waterSkyReflection: 1184020,
        underwater: 131332,
        amb: 1.25,
        hem: 0,
        dir: 0,
        fogNear: 0.1,
        fogFar: 1,
        headlights: true
      },
      nightSnow: {
        audio: {
          ambiance: {
            src: fs,
            ls: 0.1,
            le: 0.1
          }
        },
        col: 1184020,
        skyCol: 1184020,
        skyColFar: 1184020,
        skyMap: cs,
        water: 131332,
        waterSkyReflection: 1184020,
        underwater: 131332,
        amb: 1.25,
        hem: 0,
        dir: 0,
        fogNear: 0,
        fogFar: 0.5,
        headlights: true,
        particles: {
          colour: 2236962,
          half: false,
          speed: 1.75
        }
      },
      snow: {
        audio: {
          ambiance: {
            src: fs,
            ls: 0.1,
            le: 0.1
          }
        },
        col: 11772819,
        skyCol: 11246985,
        skyColFar: 11180677,
        skyMap: ps,
        water: 8353387,
        waterSkyReflection: 10655879,
        underwater: 3552048,
        hemTop: 14275267,
        hemGround: 6709334,
        amb: 0,
        hem: 0.6,
        dir: 0.3,
        fogNear: -0.1,
        fogFar: 0.6,
        dynamicFog: true,
        particles: {
          colour: 14406598,
          half: false,
          speed: 1.25
        }
      }
    },
    skins: {
      spring: {
        name: "spring",
        weathers: ["springSunrise", "clearSpring", "springRain", "autumnSunset", "night"],
        cycles: [["clearSpring", "autumnSunset", "night", "night", "springSunrise"], ["springRain", "autumnSunset", "night", "night", "springSunrise"]],
        grass: Yi,
        heather: Vi,
        foliage: {
          trees: [Zi, Ei],
          treesb: [Hi, Qi],
          grass: Ui,
          bush: Xi,
          grassColouration: [20 / 255, 10 / 255, 20 / 255, 0],
          treeColouration: [-0.07, 0.1, 0.05, 0]
        }
      },
      default: {
        name: "summer",
        weathers: ["sunrise", "clear", "rain", "sunset", "night"],
        cycles: [["clear", "sunset", "night", "night", "sunrise"], ["rain", "sunset", "night", "night", "sunrise"]],
        grass: fi,
        gravel: bi,
        rock: Ai,
        forest: yi,
        heather: Ii,
        water: 11057343,
        sand: Si,
        road: Mi,
        roadBase: Di,
        walls: {
          sea: as,
          fence: hs,
          drystone: os
        },
        foliage: {
          trees: [Ni, ji],
          treesb: [zi, Oi],
          grass: Ci,
          bush: ki,
          grassColouration: [52 / 255, 20 / 255, 36 / 255, 0],
          treeColouration: [-0.05, 0.1, 0.1, 0]
        }
      },
      autumn: {
        name: "autumn",
        weathers: ["autumnSunrise", "clearAutumn", "autumnRain", "twilight", "night"],
        cycles: [["clear", "twilight", "night", "night", "autumnSunrise"], ["autumnRain", "twilight", "night", "night", "autumnSunrise"]],
        grass: Gi,
        forest: Bi,
        gravel: bi,
        foliage: {
          trees: [Ri, Li],
          treesb: [Pi, Ti],
          grass: Wi,
          bush: Fi,
          grassColouration: [60 / 255, 25 / 255, 45 / 255, 0],
          treeColouration: [0.1, -0.05, 0, 0]
        }
      },
      winter: {
        name: "winter",
        weathers: ["winterSunrise", "clearSnow", "snow", "winterSunset", "nightSnow"],
        cycles: [["snow", "winterSunset", "night", "night", "winterSunrise"], ["clearSnow", "winterSunset", "night", "night", "winterSunrise"]],
        grass: Ji,
        gravel: Ji,
        forest: qi,
        heather: qi,
        sand: qi,
        road: Ki,
        roadBase: _i,
        rock: ss,
        water: 12110031,
        foliage: {
          trees: [es, $i],
          treesb: [is, ts],
          grass: null,
          bush: ns,
          grassColouration: [0, 0, 0, 0],
          treeColouration: [0.15, 0.15, 0.15, 0]
        },
        friction: {
          road: 1.1,
          side: 0.8,
          grass: 0.6
        },
        walls: {
          drystone: rs,
          fence: ls
        }
      }
    },
    time: {
      noon: {}
    }
  };
  const Ds = (e, t) => {
    Ns = ks[e];
    zs = js[e];
    Ls = Os[e];
    Ts = Rs[e];
    Ws = Bs[t];
    Fs = Ws / 20;
    Hs = t > 1;
    if (t == 0) {
      Qs = 2;
    } else if (t == 1) {
      Qs = Math.floor(Nt / 100);
    } else if (t == 2) {
      Qs = Math.floor(Mt / 50);
    } else if (t == 3) {
      Qs = Math.floor(Mt / 25);
    }
    Ys(t);
  };
  const Cs = new r.F({
    map: nt(fi, 0),
    displacementMap: nt(As, 4)
  });
  const ks = [700, 2000, 3500, 6000, 8000];
  let Ns = 3500;
  const js = [200, 400, 600, 800, 900];
  let zs = 400;
  const Os = [20, 50, 100, 150, 200];
  let Ls = 100;
  const Rs = [15, 20, 25, 30, 40];
  let Ts = 10;
  const Ps = nt(ys);
  const Gs = [it(null, 0.75, 4, null, {
    TREES: "",
    AUTO_NORMAL: ""
  }, {
    noiseMap: Ps,
    mapb: null,
    highDef: true,
    colouration: [0, 0, 0, 0]
  }), it(null, 0.75, 4, null, {
    TREES: "",
    AUTO_NORMAL: ""
  }, {
    noiseMap: Ps,
    mapb: null,
    highDef: true,
    colouration: [0, 0, 0, 0]
  })];
  const Bs = [5000, 10000, 20000, 30000, 40000];
  let Ws = 5000;
  let Fs = Ws / 20;
  const Es = [it(null, 0.75, 4, null, {
    GRASS: "",
    AUTO_NORMAL: ""
  }, {
    noiseMap: Ps,
    colouration: [0, 0, 0, 0]
  }), it(null, 0.75, 4, null, {
    BUSH: "",
    AUTO_NORMAL: ""
  }, {
    noiseMap: Ps,
    colouration: [0, 0, 0, 0]
  })];
  Cs.userData.grassMap = {
    value: null
  };
  Cs.userData.sandMap = {
    value: null
  };
  Cs.userData.rockMap = {
    value: nt(As, 4)
  };
  Cs.userData.rockBumpMap = {
    value: null
  };
  Cs.userData.gravelMap = {
    value: null
  };
  Cs.userData.heatherMap = {
    value: null
  };
  Cs.userData.forestMap = {
    value: null
  };
  Cs.userData.roadBaseMap = {
    value: null
  };
  Cs.userData.fadeRockMap = {
    value: nt(ys, 4)
  };
  Cs.userData.fadeFiner = {
    value: nt(Is, 4)
  };
  Cs.userData.colouration = {
    value: [0.18, 0.08, 0.1, 0]
  };
  Cs.onBeforeCompile = e => {
    e.uniforms.grassMap = Cs.userData.grassMap;
    e.uniforms.sandMap = Cs.userData.sandMap;
    e.uniforms.rockMap = Cs.userData.rockMap;
    e.uniforms.rockBumpMap = Cs.userData.rockBumpMap;
    e.uniforms.gravelMap = Cs.userData.gravelMap;
    e.uniforms.heatherMap = Cs.userData.heatherMap;
    e.uniforms.forestMap = Cs.userData.forestMap;
    e.uniforms.roadBaseMap = Cs.userData.roadBaseMap;
    e.uniforms.fadeRockMap = Cs.userData.fadeRockMap;
    e.uniforms.fadeFiner = Cs.userData.fadeFiner;
    e.uniforms.colouration = Cs.userData.colouration;
    e.vertexShader = e.vertexShader.replace("#include <displacementmap_pars_vertex>", "\n\nattribute float heightOffset;\nattribute float roadProximity;\nattribute float treeMask;\nattribute float curvature;\nattribute float grass;\n\nvarying float height;\nvarying float steepness;\nvarying float roadProx;\nvarying float vTreeMask;\nvarying vec2 vWv;\nvarying vec2 vWWv;\nvarying float vCurvature;\nvarying float vGrass;\nvarying float vLightGrass;\nvarying float vDarkGrass;\nvarying float vHeather;\n\nfloat wuvSize = 800.0;\n\nuniform sampler2D displacementMap;\nuniform sampler2D fadeRockMap;\n\nfloat map(float value, float min1, float max1, float min2, float max2) {\n  return min2 + (value - min1) * (max2 - min2) / (max1 - min1);\n}\n\nvec3 upvec = vec3(0.0,1.0,0.0);\n\n");
    e.vertexShader = e.vertexShader.replace("#include <displacementmap_vertex>", "\n\n  vec4 wPos = modelMatrix * vec4( position, 1.0 );\n\n  height = wPos.y + heightOffset;\n\n  // Unclear if worthwhile...\n  // if(abs(wPos.x) > 14000.0) {\n  //   wPos.x = mod(wPos.x, 14000.0);\n  // }\n  // if(abs(wPos.z) > 14000.0) {\n  //   wPos.z = mod(wPos.z, 14000.0);\n  // }\n\n  // Set UVs from world pos\n  vUv.x = wPos.x / 10.0;\n  vUv.y = wPos.z / 10.0;\n\n\n  // 0 is perfectly flat, 1 is 90 degrees\n  steepness = 1.0 - dot(normal, upvec);\n  steepness = clamp(steepness * 2.0, 0.0, 1.0);\n\n  // Anything up to 0.8 is 1\n  // 0.8 down to 0.6\n  // 0.6 and under is 0\n\n  // steepness = 1.0 - clamp((steepness - 0.6) / 0.2, 0.0, 1.0);\n  // steepness = 1.0 - map(steepness, 0.2, 0.7, 0.0, 1.0);\n\n  // steepness = 1.0 - steepness;//clamp((steepness * 2.0), 0.0, 1.0);\n  // steepness = map(steepness, 0.0, 1.0, 0.3, 0.7);\n\n  vWv.x = wPos.x / wuvSize;\n  vWv.y = wPos.z / wuvSize;\n\n  vWWv.x = vWv.x / 8.0;\n  vWWv.y = vWv.y / 8.0;\n\n  // MAGIC NUMBERS TO BE TWEAKED BASED ON HEIGHT PARAMETERS\n  if(curvature > 0.0) {\n    vCurvature = max(-1.0, curvature * -4.0);\n  } else {\n    vCurvature = min(1.0, curvature * -4.0);\n  }\n\n  //// GET FADES\n\n  float fade0 = texture2D(fadeRockMap, vWv).r;\n  float fade1 = texture2D(fadeRockMap, vWWv).r;\n  float fade2 = (texture2D(fadeRockMap,\n    vec2(\n      vWWv.x = wPos.x / 1200.0,\n      vWWv.y = wPos.z / 1200.0\n    )\n  ).r / 2.0) + 0.5;\n\n  //// HEATHER\n\n  vHeather = smoothstep(0.47, 0.53, min(1.0,height / 170.0) * fade1 * fade2);\n\n  //// GRASSES\n\n  // Focus contrast on middle range for sharper edges\n\n  fade0 = min(max(0.0,(fade0 - 0.25) * 2.0), 1.0);\n  fade1 = min(max(0.0,(fade1 - 0.25) * 2.0), 1.0);\n\n  float heightVal = min(1.0, height/100.0);\n  vLightGrass = min(1.0, max(0.0, fade1 * heightVal * (fade0 + heightVal)));\n  if(roadProximity > 0.0 && roadProximity < 2.0) {\n    vLightGrass *= roadProximity / 4.0 + 0.5;\n    vHeather *= roadProximity / 2.0;\n  }\n  vDarkGrass = 1.0;// 1.1 - (fade1 * 0.1);\n\n\n  //// ROAD PROX\n\n  roadProx = roadProximity;\n\n  if(roadProx < 0.0) {\n    steepness = 0.0;\n  }\n\n  //// TREE MASK\n\n  vTreeMask = treeMask;\n\n  //// GRASS  FIDDLING\n\n  // if(vCurvature > 0.0) {\n  //   vGrass = grass * vCurvature;\n  // } else {\n  //   vGrass = 0.0;\n  // }\n  // vGrass = grass * min(1.0, height / 100.0);\n\n  vGrass = grass;\n\n  vWWv.x = wPos.x / 400.0;\n  vWWv.y = wPos.z / 400.0;\n\n  transformed += vec3(0.0, heightOffset, 0.0);\n\n  // Experimenting with displacement map\n  transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vUv ).x * steepness * 1.25 );\n\n");
    e.fragmentShader = e.fragmentShader.replace("#include <map_pars_fragment>", "\n\n  varying float height;\n  varying float steepness;\n  varying float roadProx;\n  varying float vTreeMask;\n  varying float vCurvature;\n  varying float vGrass;\n  varying vec2 vWv;\n  varying vec2 vWWv;\n  varying float vLightGrass;\n  varying float vDarkGrass;\n  varying float vHeather;\n\n  uniform sampler2D grassMap;\n  uniform sampler2D sandMap;\n  uniform sampler2D rockMap;\n  uniform sampler2D rockMapBump;\n  uniform sampler2D gravelMap;\n  uniform sampler2D forestMap;\n  uniform sampler2D heatherMap;\n  uniform sampler2D fadeRockMap;\n  uniform sampler2D fadeFiner;\n\n  uniform vec4 colouration;\n\n  vec4 rockTex;\n\n  vec4 terrainBlend(vec4 tx1, float w1, vec4 tx2, float w2, float depth) {\n    // Perform the blending\n    float ma = max(tx1.a + w1, tx2.a + w2) - depth;\n    float b1 = max(tx1.a + w1 - ma, 0.0);\n    float b2 = max(tx2.a + w2 - ma, 0.0);\n\n    return ((tx1 * b1) + (tx2 * b2)) / (b1 + b2);\n  }\n\n  vec4 roadCol = vec4(0.45, 0.45, 0.474, 1.0);\n\n\n");
    e.fragmentShader = e.fragmentShader.replace("#include <map_fragment>", "\n\n  float fade = texture2D(fadeRockMap, vUv).r;\n  float fade1 = texture2D(fadeRockMap, vWv).r;\n  float fade2 = (texture2D(fadeRockMap, vWWv).r / 2.0) + 0.5;\n\n  float heightVal = min(1.0, (height/ 150.0));\n\n  vec4 darkGrass = texture2D(heatherMap, vUv);\n  darkGrass.a = darkGrass.g;\n\n  //// GRASS 1\n\n  vec4 texelColor = texture2D( grassMap, vUv );\n\n  //// LIGHT GRASS\n\n  texelColor += colouration * vLightGrass;\n\n  //// HEATHER\n\n  texelColor = mix(texelColor, darkGrass, vHeather * smoothstep(0.3, 0.7, fade1));\n\n  //// TREE MASK\n\n  texelColor = mix(texelColor, texture2D(forestMap, vUv), vTreeMask);\n  // texelColor.a = 1.0;\n  // vec4 forestCol = texture2D(forestMap, vUv);\n  // forestCol.a = 1.0 + fade * 0.1;//forestCol.r;// - fade * 0.5;\n  // texelColor = terrainBlend(\n  //   texelColor,\n  //   1.0-vTreeMask,\n  //   forestCol,\n  //   vTreeMask + fade * 0.25,\n  //   0.25\n  // );\n  // texelColor.a = 1.0;\n\n  //// DARK GRASS\n\n  texelColor *= vDarkGrass;\n\n  //// SAND BLEND\n\n  if(height < 4.0) {\n    float dark = 1.0 - vTreeMask * 0.3;\n    if(height < 0.0) {\n      texelColor = texture2D(sandMap, vUv) * 0.8333;\n    } else {\n      if(height < 2.0) {\n        dark = min(dark, 1.0 - (2.0 - height) / 12.0);\n      }\n      texelColor = mix(texture2D(sandMap, vUv) * dark, texelColor, height / 4.0);\n    }\n  }\n\n  //// ROADSIDE GRAVEL\n\n  if(roadProx < -0.2) {\n    texelColor = roadCol; // TODO pass in different colour as tex?\n  } else if(roadProx != 0.0 && roadProx < 0.7) {\n\n    float rp = roadProx / 0.7;\n\n    texelColor = mix(\n      texture2D(gravelMap, vUv),\n      texelColor,\n      smoothstep(\n        rp + 0.15,\n        rp - 0.15,\n        fade\n      )\n    );\n    // // Texture blend mode, not worth it\n    // vec4 gravelTex = texture2D(gravelMap, vUv);\n    // // float rp = roadProx / 1.25;\n    // gravelTex.a = gravelTex.r * gravelTex.r;\n    // texelColor.a = fade;\n    //\n    // texelColor = terrainBlend(\n      //   texelColor,\n      //   rp,\n      //   gravelTex,\n      //   1.0-rp,\n      //   0.1\n      // );\n\n\n\n\n  }\n\n  //// STEEPNESS CLIFF\n\n\n  if(roadProx == 0.0) {\n    rockTex = texture2D(rockMap, vWv) * (1.0 - vTreeMask * 0.5);\n    rockTex.a = 1.0 - texture2D(rockMapBump, vWv).r;\n  } else {\n    rockTex = texture2D(rockMap, vUv) * (1.0 - vTreeMask * 0.5);\n    rockTex.a = texture2D(rockMapBump, vUv).r;\n  }\n\n  texelColor.a = 0.2 + fade1 * 0.2;\n  texelColor = terrainBlend(texelColor,0.7, rockTex, steepness, 0.06);\n  texelColor.a = 1.0;\n\n  //// FINAL COMPOSITION\n\n  diffuseColor *= texelColor;\n\n");
    return e;
  };
  let Zs = null;
  let Hs = false;
  let Qs = 50;
  const Ys = e => {
    var t;
    if ((t = Zs) !== null && t !== undefined) {
      t.dispose();
    }
    let i = {};
    if (e > 0) {
      i.WATER_WAVES = "";
      if (e > 1) {
        i.WATER_DEPTH = "";
      }
    }
    Zs = new r.C({
      wireframe: false
    });
    Zs.defines = i;
    Zs.userData.camPos = {
      value: new r.W()
    };
    Zs.userData.skyCol = {
      value: [1, 1, 1, 1]
    };
    Zs.userData.waves = {
      value: nt(Ss, 4)
    };
    Zs.userData.sunCol = {
      value: [1, 1, 1, 1]
    };
    Zs.userData.time = {
      value: 0
    };
    Zs.onBeforeCompile = e => {
      e.uniforms.camPos = Zs.userData.camPos;
      e.uniforms.skyCol = Zs.userData.skyCol;
      e.uniforms.waves = Zs.userData.waves;
      e.uniforms.sunCol = Zs.userData.sunCol;
      e.uniforms.time = Zs.userData.time;
      e.vertexShader = e.vertexShader.replace("#include <color_pars_vertex>", "#include <color_pars_vertex>\n\n\n  #ifdef WATER_DEPTH\n\n    attribute float depth;\n\n  #endif\n\n  #ifdef WATER_WAVES\n\n    uniform float time;\n\n    varying vec2 vUw;\n    varying vec2 vUUw;\n    varying vec2 vUUUw;\n\n  #endif\n\n  varying vec4 wPos;\n\n  #ifdef WATER_DEPTH\n\n    varying float vDepth;\n\n  #endif\n\n");
      e.vertexShader = e.vertexShader.replace("#include <color_vertex>", "#include <color_vertex>\n\n\n  wPos = modelMatrix * vec4( position, 1.0 );\n\n  #ifdef WATER_WAVES\n\n    // 50 and 200 for normal map\n\n\n    vUw.x = (time + wPos.x) / 200.0;\n    vUw.y = (time + wPos.z) / 200.0;\n\n    vUUw.x = (wPos.x - time) / 800.0;\n    vUUw.y = (wPos.z - time) / 800.0;\n\n    vUUUw.x = (wPos.x - time) / 300.0;\n    vUUUw.y = (wPos.z - time) / 300.0;\n  #endif\n\n  #ifdef WATER_DEPTH\n    vDepth = depth;\n  #endif\n\n");
      e.fragmentShader = e.fragmentShader.replace("#include <map_pars_fragment>", "#include <map_pars_fragment>\n\n\n\nuniform vec3 camPos;\nuniform vec4 skyCol;\nuniform vec4 sunCol;\n\n#ifdef WATER_WAVES\n  uniform sampler2D waves;\n\n  varying vec2 vUw;\n  varying vec2 vUUw;\n  varying vec2 vUUUw;\n\n#endif\n\nvarying vec4 wPos;\n\n#ifdef WATER_DEPTH\n  varying float vDepth;\n#endif\n\nvec3 upvec = vec3(0.0,1.0,0.0);\n\n\n");
      e.fragmentShader = e.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n\n\n  #ifdef WATER_DEPTH\n    // Abandon water rendering if it's well under ground\n    if(vDepth > 10.0) {\n      discard;\n    }\n  #endif\n  \n  vec3 camNorm = normalize(vec3(\n    camPos.x - wPos.x,\n    camPos.y - wPos.y,\n    camPos.z - wPos.z\n  ));\n\n  float seaDot = dot(camNorm, upvec);\n\n  #if defined(WATER_WAVES) || defined(WATER_DEPTH)\n\n\n    // Add lightness\n    float wave1 = texture2D(waves, vUw).r + 0.1;\n    float wave2 = texture2D(waves, vUUw).r + 0.1;\n\n    // Add darkness?\n    float wave4 = (texture2D(waves, vUUUw).r + 0.1);\n    float wave5 = (texture2D(waves, vUUw - vUw).r + 0.1);\n\n    //// WAVE RIPPLES\n\n    float darkReflect = 0.0;\n\n    #ifdef WATER_DEPTH\n\n      if(vDepth > -2.0) {\n        if(vDepth > -1.0) {\n          darkReflect = 1.0;\n        } else {\n          darkReflect = (2.0 + vDepth);\n        }\n      }\n\n    #endif\n\n    // Extra dark ripples by sea edge\n    seaDot += wave4 * wave5 * (0.5 + darkReflect / 4.0);\n    // No ripples by sea edge\n    seaDot -= wave1 * wave2 * (1.0 - darkReflect);\n\n    //// EDGE HIGHLIGHT\n\n    #ifdef WATER_DEPTH\n\n      if(vDepth < 0.0) {\n        if(vDepth > -2.0) {\n          seaDot -= (2.0 + vDepth) * 0.05 * (1.0 - wave2);\n        }\n      } else {\n        seaDot -= 0.1 * (1.0 - wave2);\n      }\n    #endif\n\n    //// CLAMP SEADOT\n\n    seaDot = min(max(0.0, seaDot), 1.0);\n\n    //// BLEND SKY WITH DARK BY SEADOT\n\n    float seaDotMix = 1.0 - seaDot;\n    diffuseColor = mix(diffuseColor, skyCol, seaDotMix * seaDotMix);\n\n    //// DARKEN DEPTHS\n\n    #ifdef WATER_DEPTH\n\n      if(vDepth < 0.0) {\n        diffuseColor *= 1.0 - min(1.0, vDepth / -15.0) * 0.2;\n      }\n\n    #endif\n\n    //// HIGHLIGHTS ON SHALLOW ANGLES\n\n    float sunDotMix = 0.0;\n    if(seaDot < 0.125) {\n      sunDotMix = 1.0 - seaDot * 8.0;\n    }\n    diffuseColor = mix(diffuseColor, sunCol, sunDotMix * sunDotMix);\n\n  #else\n    float seaDotMix = 1.0 - seaDot;\n    diffuseColor = mix(diffuseColor, skyCol, seaDotMix * seaDotMix);\n  #endif\n\n  //// FINALISE\n\n  diffuseColor.a = 1.0;\n\n");
      return e;
    };
  };
  Ds(rt, ht);
  var Vs = Ms;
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
  })();
  const Us = new r.I(Ct, 1, 0.35, Nt);
  Us.fwd = new r.W(0, 0, 1);
  var Xs = Us;
  var Js = new l();
  const qs = [0, 180, 480, 900];
  var Ks = new class extends l {
    constructor(...e) {
      super(...e);
      this.default = 0;
      this.value = 0;
      this.cycleLength = qs[0];
    }
    set(e) {
      this.cycleLength = qs[e];
      super.set(e);
    }
  }();
  const _s = {
    ambient: {
      readable: "Ambient",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2,
      onSet: e => $s.set("ambient", e)
    },
    wind: {
      readable: "Wind",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2,
      onSet: e => $s.set("wind", e)
    },
    engine: {
      readable: "Engine",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2,
      onSet: e => $s.set("engine", e)
    },
    brakes: {
      readable: "Brakes",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2,
      onSet: e => $s.set("brakes", e)
    },
    tyres: {
      readable: "Tyres rolling",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2,
      onSet: e => $s.set("tyres", e)
    },
    skidding: {
      readable: "Tyres skidding",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2,
      onSet: e => $s.set("skidding", e)
    },
    collisions: {
      readable: "Collisions",
      type: u.FloatRange,
      default: 1,
      min: 0,
      max: 1,
      precision: 2,
      onSet: e => $s.set("collisions", e)
    }
  };
  const $s = new p({
    ambient: 1,
    wind: 1,
    engine: 1,
    brakes: 1,
    tyres: 1,
    skidding: 1,
    collisions: 1
  }, "audio-levels", (e, t) => {
    for (let i in t) {
      t[i] = Math.max(Math.min(_s[i].max, t[i]), _s[i].min);
    }
    return t;
  });
  var en = $s;
  const tn = "1.1.4";
  let sn = localStorage.getItem("seen-version");
  const nn = sn !== null && sn !== tn;
  const an = ["Added link to Driftmas 2023", "Added a setting to disable roadside barriers"];
  const on = {
    targetDate: "January",
    changes: ["Prompt Drive release", "New engine for performance & graphics upgrades", "Mobile support"]
  };
  window.localStorage.setItem("seen-version", tn);
  window.localStorage.removeItem("undefined");
  var rn = tn;
  var hn = {
    version: rn,
    seed: Ze,
    "draw-calls": 0,
    "heightmap-cache": 0,
    "roadside-objects": 0,
    farcells: 0,
    "farcells-staged": 0,
    "nearcell-staged": 0
  };
  var ln = i(10);
  class dn extends r.G {
    constructor(...e) {
      super(...e);
      this.geoSource = null;
      this.materials = {};
      this.objectType = "root";
      this.worldPosition = new r.W();
      this.variant = 0;
      this.variantMaterials = [];
    }
    initialiseGeometry(e) {
      if (this.geoSource) {
        dn.loader.load(this.geoSource, t => {
          t.traverse(e => {
            if (e.isMesh) {
              e.userData.matName = e.name.split("_")[1];
              if (e.userData.matName in this.materials) {
                e.material = this.materials[e.userData.matName];
              } else {
                e.material = this.materials.default;
              }
            }
          });
          this.add(t);
          e(this);
        });
      }
    }
    destroy() {
      this.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
        }
      });
    }
    updatePosition() {
      this.position.subVectors(this.worldPosition, this.parent.position);
    }
    updateRetireIndex(e) {
      this.retireIndex = e + 5;
    }
    setVariant(e) {
      if (e < 0 || e >= this.variantMaterials.length) {
        console.warn("No variant index " + e + " found for object type " + this.objectType);
      } else {
        this.variantIndex = e;
        this.traverse(e => {
          if (e.isMesh && e.userData.matName in this.variantMaterials[this.variantIndex]) {
            e.material = this.variantMaterials[this.variantIndex][e.userData.matName];
          }
        });
      }
    }
  }
  dn.loader = new ln.a();
  var cn = dn;
  var pn = i.p + "static/media/sign.c5b548a5.obj";
  var un = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAsTAAALEwEAmpwYAAAFuGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDE2OjI4OjE1WiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQxNjoyODoxNVoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDE2OjI4OjE1WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDpmMThkYjE2OS1mMjY5LTI3NGYtYWMwNC1mYzhmZGIwMmY5M2QiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDo0MGQyNWZiNi04NDU4LTFjNGUtYjJjNS0wMTExOGEzYzRjMGQiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDplZjM0ZDlmZi04MWQ5LTdlNGItOGYxMS0zZTFiY2UzMDJjNzUiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIiBwaG90b3Nob3A6Q29sb3JNb2RlPSIzIj4gPHhtcE1NOkhpc3Rvcnk+IDxyZGY6U2VxPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0iY3JlYXRlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDplZjM0ZDlmZi04MWQ5LTdlNGItOGYxMS0zZTFiY2UzMDJjNzUiIHN0RXZ0OndoZW49IjIwMjItMDItMDFUMTY6Mjg6MTVaIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiLz4gPHJkZjpsaSBzdEV2dDphY3Rpb249InNhdmVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOmYxOGRiMTY5LWYyNjktMjc0Zi1hYzA0LWZjOGZkYjAyZjkzZCIgc3RFdnQ6d2hlbj0iMjAyMi0wMi0wMVQxNjoyODoxNVoiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8L3JkZjpTZXE+IDwveG1wTU06SGlzdG9yeT4gPC9yZGY6RGVzY3JpcHRpb24+IDwvcmRmOlJERj4gPC94OnhtcG1ldGE+IDw/eHBhY2tldCBlbmQ9InIiPz4VqR/6AAAADElEQVQIHWOo598OAAJWAUbmdvdzAAAAAElFTkSuQmCC";
  const gn = 0;
  const mn = 1;
  const xn = 2;
  const vn = 3;
  const wn = 5;
  const fn = 6;
  const bn = 8;
  const An = 9;
  const yn = 10;
  const In = 11;
  const Sn = [{
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAFuGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDE4OjU5OjA5WiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQxODo1OTowOVoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDE4OjU5OjA5WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDo3YzM5YjcwZC00NGU0LTUzNDYtOTEwOS0xMjU3MjhiZjg3OGUiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDpmNDc1ZTE1MS02MmZhLTE4NDItOWM0Mi0yMjdkNzRjOTk4NzQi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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAFuGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDE4OjU4OjI0WiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQxODo1ODoyNFoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDE4OjU4OjI0WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDo2OTlkMTg2MC02NjVlLTZiNGItODIxMS00YTJmODZjMDY5NTkiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDplOWM1MThkMy1jOWM1LTBkNDAtODZjYS1mNTI3M2QwYjQzODgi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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAFuGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDE4OjU0OjEwWiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQxODo1NDoxMFoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDE4OjU0OjEwWiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDphNTNlOTZlZC0wNzg5LTc2NDQtYmU3Yi05YjZkYTVjZTk5ZTAiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDoxNzlkMmIyNi01ZTcwLWJiNGEtODAyMS1jMjE1Y2ZmMmY3ZDgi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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAFuGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDE4OjU0OjM4WiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQxODo1NDozOFoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDE4OjU0OjM4WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDoyOTg4MjdkYy01Y2Y1LWIyNGItOGE2ZS03Njk4OTJiYThkZmUiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDozNTQwZGNiOS04NTBhLWFkNGEtODQyYS0xNzIxMjA4NzA0N2Ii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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAGNmlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpwaG90b3Nob3A9Imh0dHA6Ly9ucy5hZG9iZS5jb20vcGhvdG9zaG9wLzEuMC8iIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDIwOjI3OjMzWiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQyMDoyNzozM1oiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDIwOjI3OjMzWiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDoxZWNhNDY1ZC1jOTQyLTBjNDMtOWJkZS1iMzg2YTNkNWU1OGUiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDo2ZDAyZjIxMi00NDRkLTEzNGUtYmU4Yy0xOWI1ZTg4ODFkOGEiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDo0NTZjZGY2YS01OTc2LTU3NDQtYjJhMS1jYmIyOTgwNjc1NzUiIHBob3Rvc2hvcDpDb2xvck1vZGU9IjMiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIj4gPHhtcE1NOkhpc3Rvcnk+IDxyZGY6U2VxPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0iY3JlYXRlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDo0NTZjZGY2YS01OTc2LTU3NDQtYjJhMS1jYmIyOTgwNjc1NzUiIHN0RXZ0OndoZW49IjIwMjItMDItMDFUMjA6Mjc6MzNaIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiLz4gPHJkZjpsaSBzdEV2dDphY3Rpb249InNhdmVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOjFlY2E0NjVkLWM5NDItMGM0My05YmRlLWIzODZhM2Q1ZTU4ZSIgc3RFdnQ6d2hlbj0iMjAyMi0wMi0wMVQyMDoyNzozM1oiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8L3JkZjpTZXE+IDwveG1wTU06SGlzdG9yeT4gPHBob3Rvc2hvcDpUZXh0TGF5ZXJzPiA8cmRmOkJhZz4gPHJkZjpsaSBwaG90b3Nob3A6TGF5ZXJOYW1lPSIhIiBwaG90b3Nob3A6TGF5ZXJUZXh0PSIhIi8+IDwvcmRmOkJhZz4gPC9waG90b3Nob3A6VGV4dExheWVycz4gPC9yZGY6RGVzY3JpcHRpb24+IDwvcmRmOlJERj4gPC94OnhtcG1ldGE+IDw/eHBhY2tldCBlbmQ9InIiPz5dhtDoAAAT3klEQVR42u1dB1hU17aOJkaTm+Sq8ba85OZ9uffl3rwkNsoMZehSpDcBQVREY8MWY8t9scUYTYwxRk1ixR5jbyDNmWEGGDoiIlYsMAxNkTblzKx39qENRoR9mIEZ2Pv7fs8ZmjPn//c6a+291jovAMALBP0X5CIQAZCLQARAQARAQARAQATQN5FsxesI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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAHzGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpwaG90b3Nob3A9Imh0dHA6Ly9ucy5hZG9iZS5jb20vcGhvdG9zaG9wLzEuMC8iIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMlQxNDo1NDoyMloiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAyVDE0OjU0OjIyWiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDpiNTZiYjAwNS02YmRjLWY5NDMtYjY4MS02OTQ4MWE2MDY0OTgiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDpiMWUxMGI5Mi03YTkzLTMwNDAtOGFjMC1hNTE1ODRkZTZlZWIiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDo3NzA5MDQ4Ny1jZDE3LWI3NGUtYWQ1Zi0zODU4ZjExYjc5MzAiIHBob3Rvc2hvcDpDb2xvck1vZGU9IjMiIHBob3Rvc2hvcDpJQ0NQcm9maWxlPSJzUkdCIElFQzYxOTY2LTIuMSIgZGM6Zm9ybWF0PSJpbWFnZS9wbmciPiA8eG1wTU06SGlzdG9yeT4gPHJkZjpTZXE+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJjcmVhdGVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOjc3MDkwNDg3LWNkMTctYjc0ZS1hZDVmLTM4NThmMTFiNzkzMCIgc3RFdnQ6d2hlbj0iMjAyMi0wMi0wMVQyMDoyNzoxMloiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6ZmRmZTJhMGQtMmM0OS0zYzQ0LWEzZjEtNGJiZmQzYWJiY2YyIiBzdEV2dDp3aGVuPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgc3RFdnQ6c29mdHdhcmVBZ2VudD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIiBzdEV2dDpjaGFuZ2VkPSIvIi8+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJzYXZlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDpiNTZiYjAwNS02YmRjLWY5NDMtYjY4MS02OTQ4MWE2MDY0OTgiIHN0RXZ0OndoZW49IjIwMjItMDItMDJUMTQ6NTQ6MjJaIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPC9yZGY6U2VxPiA8L3htcE1NOkhpc3Rvcnk+IDxwaG90b3Nob3A6VGV4dExheWVycz4gPHJkZjpCYWc+IDxyZGY6bGkgcGhvdG9zaG9wOkxheWVyTmFtZT0iMTUlIiBwaG90b3Nob3A6TGF5ZXJUZXh0PSIxNSUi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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAHzGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpwaG90b3Nob3A9Imh0dHA6Ly9ucy5hZG9iZS5jb20vcGhvdG9zaG9wLzEuMC8iIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMlQxNDo1Mzo1NloiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAyVDE0OjUzOjU2WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDo4YTExMzQzMS00MWJlLTNiNGEtODk1Yy0xODBkOTYzNzdkNmYiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDpjN2VmYjY3MS0xZGRjLWJkNGYtYWE5NS0xNTU5ZGU0ODczZWMiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDo3NzA5MDQ4Ny1jZDE3LWI3NGUtYWQ1Zi0zODU4ZjExYjc5MzAiIHBob3Rvc2hvcDpDb2xvck1vZGU9IjMiIHBob3Rvc2hvcDpJQ0NQcm9maWxlPSJzUkdCIElFQzYxOTY2LTIuMSIgZGM6Zm9ybWF0PSJpbWFnZS9wbmciPiA8eG1wTU06SGlzdG9yeT4gPHJkZjpTZXE+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJjcmVhdGVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOjc3MDkwNDg3LWNkMTctYjc0ZS1hZDVmLTM4NThmMTFiNzkzMCIgc3RFdnQ6d2hlbj0iMjAyMi0wMi0wMVQyMDoyNzoxMloiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6ZmRmZTJhMGQtMmM0OS0zYzQ0LWEzZjEtNGJiZmQzYWJiY2YyIiBzdEV2dDp3aGVuPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgc3RFdnQ6c29mdHdhcmVBZ2VudD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIiBzdEV2dDpjaGFuZ2VkPSIvIi8+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJzYXZlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDo4YTExMzQzMS00MWJlLTNiNGEtODk1Yy0xODBkOTYzNzdkNmYiIHN0RXZ0OndoZW49IjIwMjItMDItMDJUMTQ6NTM6NTZaIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPC9yZGY6U2VxPiA8L3htcE1NOkhpc3Rvcnk+IDxwaG90b3Nob3A6VGV4dExheWVycz4gPHJkZjpCYWc+IDxyZGY6bGkgcGhvdG9zaG9wOkxheWVyTmFtZT0iMjAlIiBwaG90b3Nob3A6TGF5ZXJUZXh0PSIyMCUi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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAGNmlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpwaG90b3Nob3A9Imh0dHA6Ly9ucy5hZG9iZS5jb20vcGhvdG9zaG9wLzEuMC8iIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQyMDoyNzoxMloiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDpmZGZlMmEwZC0yYzQ5LTNjNDQtYTNmMS00YmJmZDNhYmJjZjIiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDo1NzMxZDNmYy1mOWY2LTZjNDMtYmYwNy02ZjVjNWE2MjkzNGUiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDo3NzA5MDQ4Ny1jZDE3LWI3NGUtYWQ1Zi0zODU4ZjExYjc5MzAiIHBob3Rvc2hvcDpDb2xvck1vZGU9IjMiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIj4gPHhtcE1NOkhpc3Rvcnk+IDxyZGY6U2VxPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0iY3JlYXRlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDo3NzA5MDQ4Ny1jZDE3LWI3NGUtYWQ1Zi0zODU4ZjExYjc5MzAiIHN0RXZ0OndoZW49IjIwMjItMDItMDFUMjA6Mjc6MTJaIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiLz4gPHJkZjpsaSBzdEV2dDphY3Rpb249InNhdmVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOmZkZmUyYTBkLTJjNDktM2M0NC1hM2YxLTRiYmZkM2FiYmNmMiIgc3RFdnQ6d2hlbj0iMjAyMi0wMi0wMVQyMDoyNzoxMloiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8L3JkZjpTZXE+IDwveG1wTU06SGlzdG9yeT4gPHBob3Rvc2hvcDpUZXh0TGF5ZXJzPiA8cmRmOkJhZz4gPHJkZjpsaSBwaG90b3Nob3A6TGF5ZXJOYW1lPSIhIiBwaG90b3Nob3A6TGF5ZXJUZXh0PSIhIi8+IDwvcmRmOkJhZz4gPC9waG90b3Nob3A6VGV4dExheWVycz4gPC9yZGY6RGVzY3JpcHRpb24+IDwvcmRmOlJERj4gPC94OnhtcG1ldGE+IDw/eHBhY2tldCBlbmQ9InIiPz64/6jGAAAT1klEQVR42u2dB1hU17bHo4nR5Ca5arwtL7l5X+59uTcviY0yQxm6FOlNQBEV0diwxdhyX2wxRhNjjFGTWLHH2BtKc2aYAYaOiIgVCwxDk86UM7Pe2QchMyrCPszADOz9fX/PAKIzZ/3OPmutvfY6LwDAC0R9V+QkEADISSAAEBEAiAgARASA3qlkG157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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAHLmlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpwaG90b3Nob3A9Imh0dHA6Ly9ucy5hZG9iZS5jb20vcGhvdG9zaG9wLzEuMC8iIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMlQxNDo1Mjo1NloiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAyVDE0OjUyOjU2WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDo1YjQ3ZTcyNS03MjJjLWY1NGQtOTNkNC05MWI2MDE3MzY2OTAiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDo3YTRjZWRiMC0xYjkzLWMwNDMtODJkMC0yMTQ1ZmM5MDllMjciIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDo3NzA5MDQ4Ny1jZDE3LWI3NGUtYWQ1Zi0zODU4ZjExYjc5MzAiIHBob3Rvc2hvcDpDb2xvck1vZGU9IjMiIHBob3Rvc2hvcDpJQ0NQcm9maWxlPSJzUkdCIElFQzYxOTY2LTIuMSIgZGM6Zm9ybWF0PSJpbWFnZS9wbmciPiA8eG1wTU06SGlzdG9yeT4gPHJkZjpTZXE+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJjcmVhdGVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOjc3MDkwNDg3LWNkMTctYjc0ZS1hZDVmLTM4NThmMTFiNzkzMCIgc3RFdnQ6d2hlbj0iMjAyMi0wMi0wMVQyMDoyNzoxMloiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6ZmRmZTJhMGQtMmM0OS0zYzQ0LWEzZjEtNGJiZmQzYWJiY2YyIiBzdEV2dDp3aGVuPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgc3RFdnQ6c29mdHdhcmVBZ2VudD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIiBzdEV2dDpjaGFuZ2VkPSIvIi8+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJzYXZlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDo1YjQ3ZTcyNS03MjJjLWY1NGQtOTNkNC05MWI2MDE3MzY2OTAiIHN0RXZ0OndoZW49IjIwMjItMDItMDJUMTQ6NTI6NTZaIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPC9yZGY6U2VxPiA8L3htcE1NOkhpc3Rvcnk+IDxwaG90b3Nob3A6VGV4dExheWVycz4gPHJkZjpCYWc+IDxyZGY6bGkgcGhvdG9zaG9wOkxheWVyTmFtZT0iMTUlIiBwaG90b3Nob3A6TGF5ZXJUZXh0PSIxNSUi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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAHLmlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpwaG90b3Nob3A9Imh0dHA6Ly9ucy5hZG9iZS5jb20vcGhvdG9zaG9wLzEuMC8iIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMlQxNDo1MzoxN1oiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAyVDE0OjUzOjE3WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDpiNTk0OGVkNi1mZTViLWE0NGEtYjZlMy04ZDM5ZGJjOTdjMzUiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDpiZDJlYzBkOS00Yjg0LTI4NDAtYWZjOC0wOWM3OTVkMTkyMGQiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDo3NzA5MDQ4Ny1jZDE3LWI3NGUtYWQ1Zi0zODU4ZjExYjc5MzAiIHBob3Rvc2hvcDpDb2xvck1vZGU9IjMiIHBob3Rvc2hvcDpJQ0NQcm9maWxlPSJzUkdCIElFQzYxOTY2LTIuMSIgZGM6Zm9ybWF0PSJpbWFnZS9wbmciPiA8eG1wTU06SGlzdG9yeT4gPHJkZjpTZXE+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJjcmVhdGVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOjc3MDkwNDg3LWNkMTctYjc0ZS1hZDVmLTM4NThmMTFiNzkzMCIgc3RFdnQ6d2hlbj0iMjAyMi0wMi0wMVQyMDoyNzoxMloiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6ZmRmZTJhMGQtMmM0OS0zYzQ0LWEzZjEtNGJiZmQzYWJiY2YyIiBzdEV2dDp3aGVuPSIyMDIyLTAyLTAxVDIwOjI3OjEyWiIgc3RFdnQ6c29mdHdhcmVBZ2VudD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIiBzdEV2dDpjaGFuZ2VkPSIvIi8+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJzYXZlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDpiNTk0OGVkNi1mZTViLWE0NGEtYjZlMy04ZDM5ZGJjOTdjMzUiIHN0RXZ0OndoZW49IjIwMjItMDItMDJUMTQ6NTM6MTdaIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPC9yZGY6U2VxPiA8L3htcE1NOkhpc3Rvcnk+IDxwaG90b3Nob3A6VGV4dExheWVycz4gPHJkZjpCYWc+IDxyZGY6bGkgcGhvdG9zaG9wOkxheWVyTmFtZT0iMjAlIiBwaG90b3Nob3A6TGF5ZXJUZXh0PSIyMCUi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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAFuGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDIwOjM1OjE1WiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQyMDozNToxNVoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDIwOjM1OjE1WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDo1YjcyNGQ1Yy0xMTE2LTZhNDktYjBlNy01YWNjZDlkZDA2M2MiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDpmN2ViYTA2Ni1lYmRmLWJiNDgtYWVkYi0zODkzZDdmMDM0MTMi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", 0.75, 0, un)
  }, {
    sign: it("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAFuGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTAyLTAxVDIwOjM1OjQxWiIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0wMi0wMVQyMDozNTo0MVoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTAyLTAxVDIwOjM1OjQxWiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDo0ODBhMzZmZS05MDViLTU0NDAtYmE4ZS1jNjNlNDc4ZWRlY2IiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDo1Nzg2ZDY0Yi0xOTczLTYwNDQtYjdjOS04YmEyZTM0MWQ3MGMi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", 0.75, 0, un)
  }];
  const Mn = new r.D({
    color: 16777215
  });
  var Dn = class extends cn {
    constructor(...e) {
      super(...e);
      this.geoSource = pn;
      this.objectType = "WarningSign";
      this.variantMaterials = Sn;
      this.materials = {
        pole: Mn,
        sign: this.variantMaterials[0].sign
      };
    }
  };
  var Cn = i.p + "static/media/vergemarker.f5ec7eac.obj";
  const kn = {
    white: new r.D({
      color: 16777215,
      emissive: 16777215,
      emissiveIntensity: 0.2
    }),
    black: new r.D({
      color: 3355443,
      flatShading: true
    }),
    reflect: new r.D({
      color: 16720418,
      emissive: 16720418,
      emissiveIntensity: 0.2
    })
  };
  var Nn = class extends cn {
    constructor(...e) {
      super(...e);
      this.geoSource = Cn;
      this.objectType = "VergeMarker";
      this.materials = kn;
    }
  };
  const jn = {
    main: new r.D({
      color: 8947848
    })
  };
  var zn = class extends cn {
    constructor(...e) {
      super(...e);
      this.geoSource = null;
      this.objectType = "BridgeSupport";
      this.materials = jn;
    }
    initialiseGeometry(e) {
      super.initialiseGeometry();
      let t = new r.B(new r.e(Yt * 2, 20, 1), this.materials.main);
      t.position.y = -10.5;
      this.add(t);
      e(this);
    }
  };
  var On = i.p + "static/media/wallcap.aac16301.obj";
  var Ln = class {
    constructor() {
      this.boundingSphere = new r.R();
      this.bounds = {
        maxX: 0,
        minX: 0,
        maxY: 0,
        minY: 0,
        maxZ: 0,
        minZ: 0
      };
      this.seg = {};
      this.drawNode = null;
      this.drawnNode = 0;
    }
    static checkMakeSegment(e) {}
    computeBoundingSphere() {}
    drawSegment() {}
    drawNextNode() {}
    postProcess() {}
    retire() {
      this.drawnNode = 0;
    }
  };
  var Rn = i.p + "static/media/concrete_01.76bdb714.jpg";
  const Tn = 1 / 6;
  const Pn = Tn * 2;
  const Gn = 151;
  const Bn = {};
  class Wn extends Ln {
    constructor(e = null, t = null) {
      super();
      this.mapSource = Rn;
      this.normSource = null;
      this.getHeightAt = t;
      this.material = new r.F({
        map: null,
        flatShading: true
      });
      this.mesh = new r.B(Wn.getGeo(), this.material);
      this.mesh.matrixAutoUpdate = false;
      this.mesh.geometry.setDrawRange(0, 0);
      this.posAttribute = this.mesh.geometry.attributes.position;
      this.posArr = this.posAttribute.array;
      this.uvAttribute = this.mesh.geometry.attributes.uv;
      this.uvArr = this.uvAttribute.array;
      if (e) {
        this.drawSegment(e);
      }
      this.applyMaterial();
    }
    applyMaterial() {
      if (this.mapSource) {
        this.material.map = nt(this.mapSource, 4);
      }
      if (this.normSource) {
        this.material.normalMap = nt(this.normSource, 4);
      }
    }
    setMap(e) {
      this.material.map = e;
    }
    drawSegment(e) {
      this.seg = e;
      this.drawNode = this.seg.startNode;
      this.pi = 0;
      this.ui = 0;
      this.ox = this.seg.startNode.p.x;
      this.oz = this.seg.startNode.p.z;
      this.lOffset = this.seg.distance < 0 ? Tn : 0;
      this.uvDist = 0;
      this.ux2 = 0.46153846153846156;
      this.ux1 = 1 - this.ux2;
      this.ni = 0;
      return this.drawNextNode();
    }
    drawNextNode() {
      Bn.dnp = this.drawNode.p;
      if (this.ni > 0) {
        this.bounds.maxX = Math.max(this.bounds.maxX, Bn.dnp.x - this.ox);
        this.bounds.minX = Math.min(this.bounds.minX, Bn.dnp.x - this.ox);
        this.bounds.maxY = Math.max(this.bounds.maxY, Bn.dnp.y);
        this.bounds.minY = Math.min(this.bounds.minY, Bn.dnp.y);
        this.bounds.maxZ = Math.max(this.bounds.maxZ, Bn.dnp.z - this.oz);
        this.bounds.minZ = Math.min(this.bounds.minZ, Bn.dnp.z - this.oz);
      } else {
        this.bounds.maxX = Bn.dnp.x - this.ox;
        this.bounds.minX = Bn.dnp.x - this.ox;
        this.bounds.maxY = Bn.dnp.y;
        this.bounds.minY = Bn.dnp.y;
        this.bounds.maxZ = Bn.dnp.z - this.oz;
        this.bounds.minZ = Bn.dnp.z - this.oz;
      }
      Bn.j = 0;
      for (; Bn.j < this.drawNode.ps.length; Bn.j += 2) {
        Bn.pj = this.drawNode.ps[Bn.j];
        Bn.nj = this.drawNode.ns[Bn.j];
        Bn.x = Bn.pj.x + Bn.nj.x * (this.seg.distance - this.lOffset);
        Bn.xw = Bn.x + Bn.nj.x * Tn;
        Bn.z = Bn.pj.z + Bn.nj.z * (this.seg.distance - this.lOffset);
        Bn.zw = Bn.z + Bn.nj.z * Tn;
        this.posArr[this.pi++] = Bn.x - this.ox - Bn.nj.x * Pn;
        this.posArr[this.pi++] = Bn.pj.y;
        this.posArr[this.pi++] = Bn.z - this.oz - Bn.nj.z * Pn;
        this.posArr[this.pi++] = Bn.x - this.ox;
        this.posArr[this.pi++] = Bn.pj.y + 1;
        this.posArr[this.pi++] = Bn.z - this.oz;
        this.posArr[this.pi++] = Bn.xw - this.ox;
        this.posArr[this.pi++] = Bn.pj.y + 1;
        this.posArr[this.pi++] = Bn.zw - this.oz;
        this.posArr[this.pi++] = Bn.xw - this.ox + Bn.nj.x * Pn;
        this.posArr[this.pi++] = Bn.pj.y;
        this.posArr[this.pi++] = Bn.zw - this.oz + Bn.nj.z * Pn;
        if (!this.seg.contiguousStart && this.ni == 0 && Bn.j == 0) {
          this.posArr[this.pi - 11] -= 1;
          this.posArr[this.pi - 8] -= 1;
          this.posArr[this.pi - 5] -= 1;
          this.posArr[this.pi - 2] -= 1;
        }
        this.uvArr[this.ui++] = 1;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = this.ux1;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = this.ux2;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = 0;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvDist++;
      }
      this.ni++;
      this.drawNode = this.drawNode.next;
      return !(this.drawNode.i < this.seg.endNode.i) && (Bn.pj = this.drawNode.p, Bn.nj = this.drawNode.n, Bn.x = Bn.pj.x + Bn.nj.x * (this.seg.distance - this.lOffset), Bn.xw = Bn.x + Bn.nj.x * Tn, Bn.z = Bn.pj.z + Bn.nj.z * (this.seg.distance - this.lOffset), Bn.zw = Bn.z + Bn.nj.z * Tn, this.posArr[this.pi++] = Bn.x - this.ox - Bn.nj.x * Pn, this.posArr[this.pi++] = Bn.pj.y, this.posArr[this.pi++] = Bn.z - this.oz - Bn.nj.z * Pn, this.posArr[this.pi++] = Bn.x - this.ox, this.posArr[this.pi++] = Bn.pj.y + 1, this.posArr[this.pi++] = Bn.z - this.oz, this.posArr[this.pi++] = Bn.xw - this.ox, this.posArr[this.pi++] = Bn.pj.y + 1, this.posArr[this.pi++] = Bn.zw - this.oz, this.posArr[this.pi++] = Bn.xw - this.ox + Bn.nj.x * Pn, this.posArr[this.pi++] = Bn.pj.y, this.posArr[this.pi++] = Bn.zw - this.oz + Bn.nj.z * Pn, this.seg.contiguousEnd || (this.posArr[this.pi - 11] -= 1, this.posArr[this.pi - 8] -= 1, this.posArr[this.pi - 5] -= 1, this.posArr[this.pi - 2] -= 1), this.uvArr[this.ui++] = 1, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = 0.55, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = 0.45, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = 0, this.uvArr[this.ui++] = this.uvDist, this.mesh.geometry.setDrawRange(0, this.seg.length * 5 * 6 * 3), this.computeBoundingSphere(), this.mesh.geometry.boundingSphere = this.boundingSphere, this.mesh.position.set(this.ox, -0.25, this.oz), this.posAttribute.needsUpdate = true, this.uvAttribute.needsUpdate = true, this.mesh.visible = true, this.mesh.updateMatrix(), true);
    }
    computeBoundingSphere() {
      Bn.minX = this.bounds.minX;
      Bn.maxX = this.bounds.maxX;
      Bn.minY = this.bounds.minY;
      Bn.maxY = this.bounds.maxY;
      Bn.minZ = this.bounds.minZ;
      Bn.maxZ = this.bounds.maxZ;
      this.boundingSphere.center.x = (Bn.minX + Bn.maxX) / 2;
      this.boundingSphere.center.y = (Bn.minY + Bn.maxY) / 2;
      this.boundingSphere.center.z = (Bn.minZ + Bn.maxZ) / 2;
      this.boundingSphere.radius = Math.sqrt((Bn.maxX - Bn.minX) * (Bn.maxX - Bn.minX) + (Bn.maxY - Bn.minY) * (Bn.maxY - Bn.minY) + (Bn.maxZ - Bn.minZ) * (Bn.maxZ - Bn.minZ)) / 2 + 10;
    }
    retire() {
      this.mesh.visible = false;
    }
    static getNorms() {
      let e = [];
      for (let t = 0; t < Gn; t++) {
        e.push(1, 0, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0);
      }
      return e;
    }
    static getGeo() {
      let e = new r.g();
      e.setIndex(Wn.getIndex());
      e.setAttribute("position", new r.o(new Float32Array(1812), 3));
      e.attributes.position.setUsage(r.l);
      e.setAttribute("uv", new r.o(new Float32Array(1208), 2));
      e.attributes.uv.setUsage(r.l);
      return e;
    }
    static getIndex() {
      let e;
      let t;
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      let h = [];
      for (let l = 0; l < Gn; l++) {
        e = l * 4;
        t = e + 1;
        i = e + 2;
        s = e + 3;
        n = (l + 1) * 4;
        a = n + 1;
        o = n + 2;
        r = n + 3;
        h.push(e, t, n, t, a, n, t, i, a, i, o, a, i, s, o, s, r, o);
      }
      return h;
    }
  }
  var Fn = Wn;
  var En = class {
    constructor(e, t, i, s) {
      this.startNode = e;
      this.endNode = t;
      this.type = i;
      this.distance = s;
      this.length = t.i - e.i;
      this.contiguousStart = false;
      this.contiguousEnd = false;
    }
    copy(e) {
      this.startNode = e.startNode;
      this.endNode = e.endNode;
      this.type = e.type;
      this.distance = e.distance;
      this.length = e.length;
      this.contiguousStart = e.contiguousStart;
      this.contiguousEnd = e.contiguousEnd;
    }
  };
  var Zn = class {
    constructor(e, t) {
      this.prevRight = new En(e, e, -1, 0);
      this.prevLeft = new En(e, e, -1, 0);
      this.typeID = t;
    }
    generateLeft(e) {
      this.test = this.testLeft;
      this.prev = this.prevLeft;
      this.side = -1;
      this.seg = null;
      if (e.i > this.prev.endNode.i && this.testGenLeft(e)) {
        this.seg = this.generate(e);
        if (this.seg) {
          this.prevLeft = this.seg;
        }
      }
      return this.seg;
    }
    testGenLeft(e) {
      return false;
    }
    generateRight(e) {
      this.test = this.testRight;
      this.prev = this.prevRight;
      this.side = 1;
      this.seg = null;
      if (e.i > this.prev.endNode.i && this.testGenRight(e)) {
        this.seg = this.generate(e);
        if (this.seg) {
          this.prevRight = this.seg;
        }
      }
      return this.seg;
    }
    testGenRight(e) {
      return false;
    }
    generate(e) {}
  };
  var Hn = class {
    constructor(e = 10, t = 1, i = 0) {
      this.rands = [];
      this.index = 0;
      this.rand = new window.alea(Ze);
      for (let s = 0; s < e; s++) {
        this.rands.push(this.rand() * t - i);
      }
      this.count = e;
      this.index = 0;
    }
    next() {
      if (this.index >= this.count) {
        this.index = 0;
      }
      return this.rands[this.index++];
    }
  };
  const Qn = 1.2;
  const Yn = 0.3;
  const Vn = 0.2;
  const Un = new Hn(23, 0.1);
  const Xn = new Hn(37, 0.2);
  const Jn = new r.F({
    map: nt(null, 4),
    flatShading: true
  });
  const qn = {};
  class Kn extends Zn {
    constructor(...e) {
      super(...e);
      this.p = new r.W();
    }
    generate(e) {
      let t = e;
      while (t.prev && this.test(t.prev) && e.i - t.i < 4) {
        t = t.prev;
      }
      while (this.test(e.next) && e.next.i - t.i < Kt) {
        e = e.next;
      }
      if (e.i - t.i < 1) {
        if (e.i == t.i) {
          this.p.copy(e.p);
          this.p.x += e.n.x * ((WR_onC() ? e.w : Yt) + 1.1) * this.side;
          this.p.z += e.n.z * ((WR_onC() ? e.w : Yt) + 1.1) * this.side;
          ta.addObject(ea.WallCap, this.p, Math.PI - e.a, e.i);
        }
        return null;
      }
      let i = new En(t, e, this.typeID, this.side < 0 ? -t.dswl : -t.dswr);
      if (this.prev.endNode.i == t.i && this.prev.type == i.type) {
        this.prev.contiguousEnd = true;
        i.contiguousStart = true;
        i.distance = this.prev.distance;
      }
      return i;
    }
    testGenLeft(e) {
      return e.dsel !== undefined || e.dswl !== undefined;
    }
    testGenRight(e) {
      return e.dser !== undefined || e.dswr !== undefined;
    }
    testGen(e) {
      return e.dswl !== undefined || e.dswr !== undefined;
    }
    testLeft(e) {
      return e.dswl !== undefined;
    }
    testRight(e) {
      return e.dswr !== undefined;
    }
  }
  var _n = class extends Fn {
    constructor(...e) {
      super(...e);
      this.p = new r.W();
      this.mesh.material = Jn;
    }
    getDistFromGradient(e) {
      return (WR_onC() && this.drawNode ? this.drawNode.w : Yt) + 1;
    }
    drawSegment(e) {
      this.seg = e;
      this.drawNode = this.seg.startNode;
      this.pi = 0;
      this.ui = 0;
      this.ox = this.seg.startNode.p.x;
      this.oz = this.seg.startNode.p.z;
      this.lOffset = this.seg.distance < 0 ? Yn : 0;
      this.uvDist = 0;
      this.ux2 = 0.4444444444444445;
      this.ux1 = 1 - this.ux2;
      this.ni = 0;
      this.side = e.distance < 0 ? -1 : 1;
      this.h = 0;
      this.d = 0;
      return this.drawNextNode();
    }
    drawNextNode() {
      qn.dnp = this.drawNode.p;
      if (this.ni > 0) {
        this.bounds.maxX = Math.max(this.bounds.maxX, qn.dnp.x - this.ox);
        this.bounds.minX = Math.min(this.bounds.minX, qn.dnp.x - this.ox);
        this.bounds.maxY = Math.max(this.bounds.maxY, qn.dnp.y);
        this.bounds.minY = Math.min(this.bounds.minY, qn.dnp.y);
        this.bounds.maxZ = Math.max(this.bounds.maxZ, qn.dnp.z - this.oz);
        this.bounds.minZ = Math.min(this.bounds.minZ, qn.dnp.z - this.oz);
      } else {
        this.bounds.maxX = qn.dnp.x - this.ox;
        this.bounds.minX = qn.dnp.x - this.ox;
        this.bounds.maxY = qn.dnp.y;
        this.bounds.minY = qn.dnp.y;
        this.bounds.maxZ = qn.dnp.z - this.oz;
        this.bounds.minZ = qn.dnp.z - this.oz;
      }
      this.seg.distance = this.getDistFromGradient(this.drawNode.g) * this.side;
      qn.j = 0;
      for (; qn.j < this.drawNode.ps.length; qn.j += 2) {
        qn.pj = this.drawNode.ps[qn.j];
        qn.nj = this.drawNode.ns[qn.j];
        qn.x = qn.pj.x + qn.nj.x * (this.seg.distance - this.lOffset + this.d);
        qn.xw = qn.x + qn.nj.x * Yn;
        qn.z = qn.pj.z + qn.nj.z * (this.seg.distance - this.lOffset + this.d);
        qn.zw = qn.z + qn.nj.z * Yn;
        qn.y = this.drawNode.ps[qn.j].y;
        this.posArr[this.pi++] = qn.x - this.ox - qn.nj.x * Vn;
        this.posArr[this.pi++] = qn.y;
        this.posArr[this.pi++] = qn.z - this.oz - qn.nj.z * Vn;
        this.posArr[this.pi++] = qn.x - this.ox;
        this.posArr[this.pi++] = qn.y + Qn + this.h;
        this.posArr[this.pi++] = qn.z - this.oz;
        this.posArr[this.pi++] = qn.xw - this.ox;
        this.posArr[this.pi++] = qn.y + Qn + this.h;
        this.posArr[this.pi++] = qn.zw - this.oz;
        this.posArr[this.pi++] = qn.xw - this.ox + qn.nj.x * Vn;
        this.posArr[this.pi++] = qn.y;
        this.posArr[this.pi++] = qn.zw - this.oz + qn.nj.z * Vn;
        this.uvArr[this.ui++] = 1;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = this.ux1;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = this.ux2;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = 0;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvDist++;
        this.h = Un.next();
        this.d = Xn.next();
      }
      this.ni++;
      this.drawNode = this.drawNode.next;
      return !(this.drawNode.i < this.seg.endNode.i) && (this.h = 0, this.d = 0, qn.pj = this.drawNode.p, qn.nj = this.drawNode.n, qn.x = qn.pj.x + qn.nj.x * (this.seg.distance - this.lOffset + this.d), qn.xw = qn.x + qn.nj.x * Yn, qn.z = qn.pj.z + qn.nj.z * (this.seg.distance - this.lOffset + this.d), qn.zw = qn.z + qn.nj.z * Yn, qn.y = qn.pj.y, this.posArr[this.pi++] = qn.x - this.ox - qn.nj.x * Vn, this.posArr[this.pi++] = qn.y, this.posArr[this.pi++] = qn.z - this.oz - qn.nj.z * Vn, this.posArr[this.pi++] = qn.x - this.ox, this.posArr[this.pi++] = qn.y + Qn, this.posArr[this.pi++] = qn.z - this.oz, this.posArr[this.pi++] = qn.xw - this.ox, this.posArr[this.pi++] = qn.y + Qn, this.posArr[this.pi++] = qn.zw - this.oz, this.posArr[this.pi++] = qn.xw - this.ox + qn.nj.x * Vn, this.posArr[this.pi++] = qn.y, this.posArr[this.pi++] = qn.zw - this.oz + qn.nj.z * Vn, this.uvArr[this.ui++] = 1, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = this.ux1, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = this.ux2, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = 0, this.uvArr[this.ui++] = this.uvDist, this.mesh.geometry.setDrawRange(0, this.seg.length * 5 * 6 * 3), this.computeBoundingSphere(), this.mesh.geometry.boundingSphere = this.boundingSphere, this.mesh.position.set(this.ox, -0.35, this.oz), this.posAttribute.needsUpdate = true, this.uvAttribute.needsUpdate = true, this.mesh.visible = true, this.mesh.updateMatrix(), this.seg.contiguousStart || (this.p.x = (this.posArr[0] + this.posArr[9]) / 2 + this.mesh.position.x, this.p.y = this.posArr[1], this.p.z = (this.posArr[2] + this.posArr[11]) / 2 + this.mesh.position.z, ta.addObject(ea.WallCap, this.p, Math.PI + Math.PI / 2 - this.seg.startNode.a, this.seg.startNode.i)), this.seg.contiguousEnd || (this.p.x = (this.posArr[this.pi - 3] + this.posArr[this.pi - 12]) / 2 + this.mesh.position.x, this.p.y = this.posArr[this.pi - 2], this.p.z = (this.posArr[this.pi - 1] + this.posArr[this.pi - 10]) / 2 + this.mesh.position.z, ta.addObject(ea.WallCap, this.p, Math.PI + Math.PI / 2 - this.seg.endNode.a, this.seg.endNode.i)), true);
    }
  };
  const $n = {
    VergeMarker: {
      class: Nn,
      geo: null
    },
    WarningSign: {
      class: Dn,
      geo: null
    },
    BridgeSupport: {
      class: zn,
      geo: null
    },
    WallCap: {
      class: class extends cn {
        constructor(...e) {
          super(...e);
          this.geoSource = On;
          this.objectType = "WallCap";
          this.materials = {
            default: Jn
          };
        }
      },
      geo: null
    }
  };
  const ea = {
    VergeMarker: "VergeMarker",
    WarningSign: "WarningSign",
    BridgeSupport: "BridgeSupport",
    WallCap: "WallCap"
  };
  var ta = new class {
    constructor() {
      this.lastRepositionIndex = 0;
      this.pools = {};
      this.active = [];
      this.loadingQueue = [];
      this.getHeightAt = () => {};
      this.loadCounter = 0;
      this.didLoadBound = this.didLoad.bind(this);
      this.addObjectBound = this.addObject.bind(this);
      this.container = new r.G();
      this.container.matrixAutoUpdate = false;
      this.loadingQueue = [];
    }
    destroy() {
      this.loadingQueue.length = 0;
      for (let i in this.pools) {
        var e;
        for (let e of this.pools[i]) {
          e.destroy();
        }
        if ((e = $n[i].geo) !== null && e !== undefined) {
          e.destroy();
        }
      }
      for (let i of this.active) {
        var t;
        if ((t = i.destroy) !== null && t !== undefined) {
          t.call(i);
        }
      }
      this.container.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
          e.material.dispose();
        }
      });
      this.active.length = 0;
      this.pools = {};
      while (this.container.children.length) {
        this.container.remove(this.container.children[0]);
      }
    }
    initialise(e) {
      this.getHeightAt = e;
      this.initLibrary();
    }
    initLibrary() {
      for (let e in $n) {
        this.loadObject(e);
        this.pools[e] = [];
      }
    }
    loadObject(e) {
      let t = $n[e];
      let i = new t.class();
      i.initialiseGeometry(() => {
        t.geo = i;
        this.didLoad();
      });
    }
    didLoad() {
      this.loadCounter++;
      if (this.loadCounter >= Object.keys($n).length) {
        while (this.loadingQueue.length) {
          let e = this.loadingQueue.pop();
          this.addObject(...e);
        }
      }
    }
    addCustom(e, t, i, s, n = null) {
      n ||= 5;
      if (si.vehicleIndex > s + n) {
        return;
      }
      let a;
      e.keyName = null;
      e.worldPosition = t.clone();
      e.position.subVectors(e.worldPosition, this.container.position);
      e.rotation.y = i;
      e.visible = true;
      e.retireIndex = s + n;
      this.container.add(e);
      a = 0;
      for (; a < this.active.length && !(this.active[a].retireIndex > e.retireIndex); a++);
      this.active.splice(a, 0, e);
    }
    addObject(e, t, i, s, n = null) {
      if (WR_decoC() && !WR_objectOk(e, s)) {
        return;
      }
      if (!(e in $n)) {
        console.error("Unrecognised roadside object type ", e);
        return;
      }
      if (!$n[e].geo) {
        this.loadingQueue.push([e, t, i, s, n]);
        return;
      }
      let a;
      let o;
      if (this.pools[e].length) {
        a = this.pools[e].pop();
      } else {
        a = $n[e].geo.clone();
        this.container.add(a);
        hn["roadside-objects"]++;
      }
      a.keyName = e;
      a.worldPosition.copy(t);
      a.position.subVectors(a.worldPosition, this.container.position);
      a.rotation.y = i;
      a.visible = true;
      a.retireIndex = s + 5;
      if (n !== null) {
        a.setVariant(n);
      }
      o = 0;
      for (; o < this.active.length && !(this.active[o].retireIndex > a.retireIndex); o++);
      this.active.splice(o, 0, a);
      return a;
    }
    update() {
      if (this.active.length && si.vehicleIndex >= this.active[0].retireIndex) {
        let e = this.active.shift();
        e.visible = false;
        if (e.keyName) {
          this.pools[e.keyName].push(e);
        } else {
          this.container.remove(e);
        }
      }
      if (this.active.length > 30) {
        let e = this.active.shift();
        e.visible = false;
        if (e.keyName) {
          this.pools[e.keyName].push(e);
        } else {
          this.container.remove(e);
        }
      }
      if (si.vehicleIndex - this.lastRepositionIndex > 100) {
        this.container.position.x = si.vehicleNode.p.x;
        this.container.position.z = si.vehicleNode.p.z;
        this.container.updateMatrix();
        for (let e of this.container.children) {
          e.position.subVectors(e.worldPosition, this.container.position);
        }
        this.lastRepositionIndex = si.vehicleIndex;
      }
    }
  }();
  var ia = i.p + "static/media/wall_barrier_02.44c5c0ea.webp";
  var sa = i.p + "static/media/wall_barrier_02_n.0c79c69f.webp";
  const na = 0.78;
  const aa = 151;
  let oa = 0.55;
  let ra = 0.68;
  let ha = 0.88;
  let la = 0;
  let da = null;
  const ca = st(ia, 0.75, 8, sa, null, {});
  const pa = {};
  class ua extends Ln {
    constructor(e = null) {
      super();
      this.p = new r.W();
      this.mapSource = null;
      this.normSource = null;
      this.bounds = {
        maxX: 0,
        minX: 0,
        maxY: 0,
        minY: 0,
        maxZ: 0,
        minZ: 0
      };
      this.material = ca;
      this.mesh = new r.B(ua.getGeo(), this.material);
      this.mesh.matrixAutoUpdate = false;
      this.mesh.geometry.setDrawRange(0, 0);
      this.posAttribute = this.mesh.geometry.attributes.position;
      this.posArr = this.posAttribute.array;
      this.normAttribute = this.mesh.geometry.attributes.normal;
      this.normArr = this.normAttribute.array;
      this.uvAttribute = this.mesh.geometry.attributes.uv;
      this.uvArr = this.uvAttribute.array;
      if (e) {
        this.drawSegment(e);
      }
      this.applyMaterial();
    }
    applyMaterial() {
      if (this.mapSource) {
        this.material.map = nt(this.mapSource, 4);
      }
      if (this.normSource) {
        this.material.normalMap = nt(this.normSource, 4);
      }
    }
    setMap(e) {
      this.material.map = e;
    }
    drawSegment(e) {
      this.seg = e;
      this.drawNode = this.seg.startNode;
      this.pi = 0;
      this.normi = 0;
      this.ui = 0;
      this.ox = this.seg.startNode.p.x;
      this.oz = this.seg.startNode.p.z;
      this.uvDist = 0;
      this.side = Math.sign(e.distance);
      this.ni = 0;
      return this.drawNextNode();
    }
    drawNextNode() {
      pa.dnp = this.drawNode.p;
      if (this.ni > 0) {
        this.bounds.maxX = Math.max(this.bounds.maxX, pa.dnp.x - this.ox);
        this.bounds.minX = Math.min(this.bounds.minX, pa.dnp.x - this.ox);
        this.bounds.maxY = Math.max(this.bounds.maxY, pa.dnp.y);
        this.bounds.minY = Math.min(this.bounds.minY, pa.dnp.y);
        this.bounds.maxZ = Math.max(this.bounds.maxZ, pa.dnp.z - this.oz);
        this.bounds.minZ = Math.min(this.bounds.minZ, pa.dnp.z - this.oz);
      } else {
        this.bounds.maxX = pa.dnp.x - this.ox;
        this.bounds.minX = pa.dnp.x - this.ox;
        this.bounds.maxY = pa.dnp.y;
        this.bounds.minY = pa.dnp.y;
        this.bounds.maxZ = pa.dnp.z - this.oz;
        this.bounds.minZ = pa.dnp.z - this.oz;
      }
      pa.j = 0;
      for (; pa.j < this.drawNode.ps.length; pa.j += 2) {
        pa.pj = this.drawNode.ps[pa.j];
        pa.nj = this.drawNode.ns[pa.j];
        pa.njs = {
          x: pa.nj.x * -this.side,
          z: pa.nj.z * -this.side
        };
        pa.x = pa.pj.x + pa.nj.x * this.seg.distance;
        pa.x1 = pa.x + pa.nj.x * 0.1 * this.side;
        pa.z = pa.pj.z + pa.nj.z * this.seg.distance;
        pa.z1 = pa.z + pa.nj.z * 0.1 * this.side;
        this.normArr[this.pi] = pa.njs.x;
        this.posArr[this.pi++] = pa.x1 - this.ox;
        this.normArr[this.pi] = 0;
        this.posArr[this.pi++] = pa.pj.y;
        this.normArr[this.pi] = pa.njs.z;
        this.posArr[this.pi++] = pa.z1 - this.oz;
        if (ht > 2) {
          this.normArr[this.pi] = pa.njs.x;
          this.posArr[this.pi++] = pa.x1 - this.ox;
          this.normArr[this.pi] = 0;
          this.posArr[this.pi++] = pa.pj.y + 0.42900000000000005;
          this.normArr[this.pi] = pa.njs.z;
          this.posArr[this.pi++] = pa.z1 - this.oz;
        }
        if (ht > 1) {
          this.normArr[this.pi] = pa.njs.x;
          this.posArr[this.pi++] = pa.x - this.ox;
          this.normArr[this.pi] = 0;
          this.posArr[this.pi++] = pa.pj.y + 0.5304000000000001;
          this.normArr[this.pi] = pa.njs.z;
          this.posArr[this.pi++] = pa.z - this.oz;
        }
        if (ht > 0) {
          this.normArr[this.pi] = pa.njs.x;
          this.posArr[this.pi++] = pa.x - this.ox;
          this.normArr[this.pi] = 0;
          this.posArr[this.pi++] = pa.pj.y + 0.6864;
          this.normArr[this.pi] = pa.njs.z;
          this.posArr[this.pi++] = pa.z - this.oz;
        }
        this.normArr[this.pi] = pa.njs.x;
        this.posArr[this.pi++] = pa.x1 - this.ox;
        this.normArr[this.pi] = 0;
        this.posArr[this.pi++] = pa.pj.y + na;
        this.normArr[this.pi] = pa.njs.z;
        this.posArr[this.pi++] = pa.z1 - this.oz;
      }
      this.ni++;
      this.drawNode = this.drawNode.next;
      if (this.drawNode.i < this.seg.endNode.i) {
        return false;
      }
      pa.pj = this.drawNode.p;
      pa.nj = this.drawNode.n;
      pa.njs = {
        x: pa.nj.x * -this.side,
        z: pa.nj.z * -this.side
      };
      pa.x = pa.pj.x + pa.nj.x * this.seg.distance;
      pa.z = pa.pj.z + pa.nj.z * this.seg.distance;
      pa.x1 = pa.x + pa.nj.x * 0.1 * this.side;
      pa.z1 = pa.z + pa.nj.z * 0.1 * this.side;
      this.normArr[this.pi] = pa.njs.x;
      this.posArr[this.pi++] = pa.x1 - this.ox;
      this.normArr[this.pi] = 0;
      this.posArr[this.pi++] = pa.pj.y;
      this.normArr[this.pi] = pa.njs.z;
      this.posArr[this.pi++] = pa.z1 - this.oz;
      if (ht > 2) {
        this.normArr[this.pi] = pa.njs.x;
        this.posArr[this.pi++] = pa.x1 - this.ox;
        this.normArr[this.pi] = 0;
        this.posArr[this.pi++] = pa.pj.y + 0.42900000000000005;
        this.normArr[this.pi] = pa.njs.z;
        this.posArr[this.pi++] = pa.z1 - this.oz;
      }
      if (ht > 1) {
        this.normArr[this.pi] = pa.njs.x;
        this.posArr[this.pi++] = pa.x - this.ox;
        this.normArr[this.pi] = 0;
        this.posArr[this.pi++] = pa.pj.y + 0.5304000000000001;
        this.normArr[this.pi] = pa.njs.z;
        this.posArr[this.pi++] = pa.z - this.oz;
      }
      if (ht > 0) {
        this.normArr[this.pi] = pa.njs.x;
        this.posArr[this.pi++] = pa.x - this.ox;
        this.normArr[this.pi] = 0;
        this.posArr[this.pi++] = pa.pj.y + 0.6864;
        this.normArr[this.pi] = pa.njs.z;
        this.posArr[this.pi++] = pa.z - this.oz;
      }
      this.normArr[this.pi] = pa.njs.x;
      this.posArr[this.pi++] = pa.x1 - this.ox;
      this.normArr[this.pi] = 0;
      this.posArr[this.pi++] = pa.pj.y + na;
      this.normArr[this.pi] = pa.njs.z;
      this.posArr[this.pi++] = pa.z1 - this.oz;
      this.mesh.geometry.setDrawRange(0, this.seg.length * 5 * ((ht + 1) * 2) * 3);
      this.computeBoundingSphere();
      this.mesh.geometry.boundingSphere = this.boundingSphere;
      this.mesh.position.set(this.ox, -0.15, this.oz);
      this.posAttribute.needsUpdate = true;
      this.normAttribute.needsUpdate = true;
      this.mesh.visible = true;
      this.mesh.updateMatrix();
      if (!this.seg.contiguousStart) {
        this.p.x = this.posArr[0] + this.mesh.position.x;
        this.p.y = this.posArr[1];
        this.p.z = this.posArr[2] + this.mesh.position.z;
        ta.addObject(ea.VergeMarker, this.p, Math.PI + Math.PI / 2 - this.seg.startNode.a, this.seg.startNode.i);
        pa.ii = 0;
        for (; pa.ii < ht + 2; pa.ii++) {
          this.posArr[pa.ii * 3 + 1] -= na;
        }
      }
      if (!this.seg.contiguousEnd) {
        for (pa.ii = 0; pa.ii < ht + 2; pa.ii++) {
          this.posArr[this.pi - (pa.ii * 3 + 2)] -= na;
        }
      }
      return true;
    }
    retire() {
      this.mesh.visible = false;
    }
    computeBoundingSphere() {
      pa.minX = this.bounds.minX;
      pa.maxX = this.bounds.maxX;
      pa.minY = this.bounds.minY;
      pa.maxY = this.bounds.maxY;
      pa.minZ = this.bounds.minZ;
      pa.maxZ = this.bounds.maxZ;
      this.boundingSphere.center.x = (pa.minX + pa.maxX) / 2;
      this.boundingSphere.center.y = (pa.minY + pa.maxY) / 2;
      this.boundingSphere.center.z = (pa.minZ + pa.maxZ) / 2;
      this.boundingSphere.radius = Math.sqrt((pa.maxX - pa.minX) * (pa.maxX - pa.minX) + (pa.maxY - pa.minY) * (pa.maxY - pa.minY) + (pa.maxZ - pa.minZ) * (pa.maxZ - pa.minZ)) / 2 + 10;
    }
    static getNorms() {
      let e = [];
      for (let t = 0; t < aa * (ht + 2); t++) {
        e.push(0, 0, 1);
      }
      return e;
    }
    static getUV() {
      let e = [];
      for (let t = 0; t < aa; t++) {
        if (ht == 0) {
          e.push(t, 0, t, 1);
        } else if (ht == 1) {
          e.push(t, 0, t, ha, t, 1);
        } else if (ht == 2) {
          e.push(t, 0, t, oa, t, ha, t, 1);
        } else {
          e.push(t, 0, t, oa, t, ra, t, ha, t, 1);
        }
      }
      return e;
    }
    static getGeo() {
      if (da !== null && la == ht) {
        return da.clone();
      }
      let e = new r.g();
      e.setIndex(ua.getIndex());
      e.setAttribute("position", new r.o(new Float32Array((ht + 2) * 453), 3));
      e.attributes.position.setUsage(r.l);
      e.setAttribute("uv", new r.o(new Float32Array(ua.getUV()), 2));
      let t = new Float32Array(ua.getNorms());
      e.setAttribute("normal", new r.o(t, 3));
      e.attributes.normal.setUsage(r.l);
      da = e;
      la = ht;
      return e;
    }
    static getIndex() {
      let e = [];
      if (ht == 0) {
        let t;
        let i;
        let s;
        let n;
        for (let a = 0; a < aa; a++) {
          t = a * 2;
          i = t + 1;
          s = (a + 1) * 2;
          n = s + 1;
          e.push(t, i, s);
          e.push(i, n, s);
        }
      } else if (ht == 1) {
        let t;
        let i;
        let s;
        let n;
        let a;
        let o;
        for (let r = 0; r < aa; r++) {
          t = r * 3;
          i = t + 1;
          s = t + 2;
          n = (r + 1) * 3;
          a = n + 1;
          o = n + 2;
          e.push(t, i, n, i, a, n, i, s, a, s, o, a);
        }
      } else if (ht == 2) {
        let t;
        let i;
        let s;
        let n;
        let a;
        let o;
        let r;
        let h;
        for (let l = 0; l < aa; l++) {
          t = l * 4;
          i = t + 1;
          s = t + 2;
          n = t + 3;
          a = (l + 1) * 4;
          o = a + 1;
          r = a + 2;
          h = a + 3;
          e.push(t, i, a, i, o, a, i, s, o, s, r, o, s, n, r, n, h, r);
        }
      } else {
        let t;
        let i;
        let s;
        let n;
        let a;
        let o;
        let r;
        let h;
        let l;
        let d;
        for (let c = 0; c < aa; c++) {
          t = c * 5;
          i = t + 1;
          s = t + 2;
          n = t + 3;
          a = t + 4;
          o = (c + 1) * 5;
          r = o + 1;
          h = o + 2;
          l = o + 3;
          d = o + 4;
          e.push(t, i, o, i, r, o, i, s, r, s, h, r, s, n, h, n, l, h, n, a, l, a, d, l);
        }
      }
      return e;
    }
  }
  class ga extends Zn {
    constructor(...e) {
      super(...e);
      this.fenceID = 4;
    }
    generate(e) {
      let t = e.prev;
      for (e = e.next; this.test(t) && t.prev && t.i > this.prev.endNode.i && e.i - t.i < 11;) {
        t = t.prev;
      }
      for (t.i - this.prev.endNode.i < 4 && (t = this.prev.endNode); this.test(e) && e.i - t.i < Kt;) {
        e = e.next;
      }
      let i = this.typeID;
      if (jh.value.detailLodIndex > 1 && (t.i % 2 == 0 || this.prev.endNode.i == t.i && this.prev.type == this.fenceID)) {
        i = this.fenceID;
      }
      // Place the rail beyond the WIDEST point of the span, not just the start
      // node's width, so a barrier never ends up inside the carriageway where the
      // road widens (e.g. a lane added ahead). Keeps it at the road's extreme.
      let _bMaxW = t.w;
      for (let _bn = t; _bn && _bn.i <= e.i; _bn = _bn.next) {
        if (_bn.w > _bMaxW) _bMaxW = _bn.w;
      }
      let s = new En(t, e, i, (_bMaxW + Ut) * this.side);
      if (this.prev.endNode.i == t.i && this.prev.type == s.type) {
        this.prev.contiguousEnd = true;
        s.contiguousStart = true;
        s.distance = this.prev.distance;
      }
      return s;
    }
    testGenLeft(e) {
      return !e.bridge && e.lWallDist == null && e.i >= this.prevLeft.endNode.i && (e.g < -1 || e.g < 0 && e.da > 0.2 && e.h < 0.6);
    }
    testGenRight(e) {
      return !e.bridge && e.rWallDist == null && e.i >= this.prevRight.endNode.i && (e.g > 1 || e.g > 0 && e.da < -0.2 && e.h < 0.6);
    }
    testLeft(e) {
      return !e.bridge && e.p.y > 3 && (e.g < -0.5 || e.g < 0.1 && e.da < -0.05 && e.h < 0.6);
    }
    testRight(e) {
      return !e.bridge && e.p.y > 3 && (e.g > 0.5 || e.g > -0.1 && e.da > 0.05 && e.h < 0.6);
    }
  }
  var ma = ua;
  var xa = i.p + "static/media/wall_barrier_wood_n.f554ec90.webp";
  let va = 0.52;
  let wa = 0.56;
  let fa = 0.8;
  let ba = 0.956;
  let Aa = 0;
  let ya = null;
  const Ia = st(null, 0.75, 8, xa, null, {});
  const Sa = {};
  class Ma extends Ln {
    constructor(e = null) {
      super();
      this.p = new r.W();
      this.postIndex = [];
      this.fenceIndex = [];
      this.drawIndex = [];
      this.fenceIndexTemplate = [];
      this.mapSource = null;
      this.normSource = null;
      this.bounds = {
        maxX: 0,
        minX: 0,
        maxY: 0,
        minY: 0,
        maxZ: 0,
        minZ: 0
      };
      this.material = Ia;
      this.mesh = new r.B(Ma.getGeo(), this.material);
      this.mesh.matrixAutoUpdate = false;
      this.mesh.geometry.setDrawRange(0, 0);
      this.posAttribute = this.mesh.geometry.attributes.position;
      this.posArr = this.posAttribute.array;
      this.normAttribute = this.mesh.geometry.attributes.normal;
      this.normArr = this.normAttribute.array;
      this.uvAttribute = this.mesh.geometry.attributes.uv;
      this.uvArr = this.uvAttribute.array;
      this.fenceIndexTemplate = Ma.getFenceIndex();
      if (e) {
        this.drawSegment(e);
      }
      this.applyMaterial();
    }
    applyMaterial() {
      if (this.mapSource) {
        this.material.map = nt(this.mapSource, 4);
      }
      if (this.normSource) {
        this.material.normalMap = nt(this.normSource, 4);
      }
    }
    setMap(e) {
      this.material.map = e;
    }
    drawSegment(e) {
      this.seg = e;
      this.drawNode = this.seg.startNode;
      this.pi = 0;
      this.ui = 0;
      this.normi = 0;
      this.postI = (this.seg.length * 2 + 1) * 6 * 3;
      this.postUVI = (this.seg.length * 2 + 1) * 6 * 2;
      this.postIndex.length = 0;
      this.ox = this.seg.startNode.p.x;
      this.oz = this.seg.startNode.p.z;
      this.uvDist = 0;
      this.side = Math.sign(e.distance);
      this.ni = 0;
      this.si = 0;
      this.fenceDrawCount = this.seg.length * 60;
      this.fenceVertCount = 0;
      this.fenceIndex.length = 0;
      this.fenceTriangleCount = 0;
      this.postIndexCount = (this.seg.length * 2 + 1) * 6;
      this.postDrawCount = 0;
      return this.drawNextNode();
    }
    updateBounds() {
      Sa.dnp = this.drawNode.p;
      if (this.ni > 0) {
        this.bounds.maxX = Math.max(this.bounds.maxX, Sa.dnp.x - this.ox);
        this.bounds.minX = Math.min(this.bounds.minX, Sa.dnp.x - this.ox);
        this.bounds.maxY = Math.max(this.bounds.maxY, Sa.dnp.y);
        this.bounds.minY = Math.min(this.bounds.minY, Sa.dnp.y);
        this.bounds.maxZ = Math.max(this.bounds.maxZ, Sa.dnp.z - this.oz);
        this.bounds.minZ = Math.min(this.bounds.minZ, Sa.dnp.z - this.oz);
      } else {
        this.bounds.maxX = Sa.dnp.x - this.ox;
        this.bounds.minX = Sa.dnp.x - this.ox;
        this.bounds.maxY = Sa.dnp.y;
        this.bounds.minY = Sa.dnp.y;
        this.bounds.maxZ = Sa.dnp.z - this.oz;
        this.bounds.minZ = Sa.dnp.z - this.oz;
      }
    }
    drawFenceVert(e, t, i, s, n = 0) {
      this.normArr[this.pi] = Sa.njs.x;
      this.posArr[this.pi++] = e;
      this.normArr[this.pi] = 0;
      this.posArr[this.pi++] = Sa.pj.y + t * 1 + n;
      this.normArr[this.pi] = Sa.njs.z;
      this.posArr[this.pi++] = i;
      this.uvArr[this.ui++] = this.si;
      this.uvArr[this.ui++] = s * 0.4;
    }
    buildNextFenceIndex() {
      Sa.fi = this.fenceTriangleCount * 3;
      Sa.i = 0;
      for (; Sa.i < 30; Sa.i++) {
        this.fenceIndex.push(this.fenceIndexTemplate[Sa.fi + Sa.i]);
      }
      this.fenceTriangleCount += 10;
    }
    drawFencePost() {
      Sa.xA = Sa.x - Sa.nj.x * 0.02 * this.side + -Sa.nj.z * 0.06;
      Sa.zA = Sa.z - Sa.nj.z * 0.02 * this.side + Sa.nj.x * 0.06;
      Sa.xB = Sa.x + Sa.nj.x * 0.11 * this.side + -Sa.nj.z * 0.06;
      Sa.zB = Sa.z + Sa.nj.z * 0.11 * this.side + Sa.nj.x * 0.06;
      Sa.xC = Sa.x + Sa.nj.x * 0.11 * this.side - -Sa.nj.z * 0.06;
      Sa.zC = Sa.z + Sa.nj.z * 0.11 * this.side - Sa.nj.x * 0.06;
      Sa.xD = Sa.x - Sa.nj.x * 0.02 * this.side - -Sa.nj.z * 0.06;
      Sa.zD = Sa.z - Sa.nj.z * 0.02 * this.side - Sa.nj.x * 0.06;
      Sa.njs.x = 0;
      Sa.njs.z = 0;
      Sa.nup = 1;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xA;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zA;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xA;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y + 1 + 0.03;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zA;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xB;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zB;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xB;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y + 1 + 0.03;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zB;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xC;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zC;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xC;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y + 1 + 0.03;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zC;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xD;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zD;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xD;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y + 1 + 0.03;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zD;
      this.normArr[this.postI] = Sa.njs.x;
      this.posArr[this.postI++] = Sa.xD;
      this.normArr[this.postI] = Sa.nup;
      this.posArr[this.postI++] = Sa.pj.y + 1 + 0.03;
      this.normArr[this.postI] = Sa.njs.z;
      this.posArr[this.postI++] = Sa.zD;
      this.uvArr[this.postUVI++] = 0.25;
      this.uvArr[this.postUVI++] = 1;
      this.uvArr[this.postUVI++] = 0.25;
      this.uvArr[this.postUVI++] = 0.5;
      this.uvArr[this.postUVI++] = 0.5;
      this.uvArr[this.postUVI++] = 1;
      this.uvArr[this.postUVI++] = 0.5;
      this.uvArr[this.postUVI++] = 0.5;
      this.uvArr[this.postUVI++] = 0.75;
      this.uvArr[this.postUVI++] = 1;
      this.uvArr[this.postUVI++] = 0.75;
      this.uvArr[this.postUVI++] = 0.5;
      this.uvArr[this.postUVI++] = 0;
      this.uvArr[this.postUVI++] = 1;
      this.uvArr[this.postUVI++] = 0;
      this.uvArr[this.postUVI++] = 0.5;
      this.uvArr[this.postUVI++] = 0.5;
      this.uvArr[this.postUVI++] = 0.42;
      this.postIndex.push(this.postIndexCount, this.postIndexCount + 3, this.postIndexCount + 1, this.postIndexCount, this.postIndexCount + 2, this.postIndexCount + 3, this.postIndexCount + 2, this.postIndexCount + 5, this.postIndexCount + 3, this.postIndexCount + 2, this.postIndexCount + 4, this.postIndexCount + 5, this.postIndexCount + 4, this.postIndexCount + 7, this.postIndexCount + 5, this.postIndexCount + 4, this.postIndexCount + 6, this.postIndexCount + 7, this.postIndexCount + 6, this.postIndexCount + 1, this.postIndexCount + 7, this.postIndexCount + 6, this.postIndexCount, this.postIndexCount + 1, this.postIndexCount + 1, this.postIndexCount + 3, this.postIndexCount + 8, this.postIndexCount + 3, this.postIndexCount + 5, this.postIndexCount + 8);
      this.postIndexCount += 9;
      this.postDrawCount += 30;
    }
    drawNextNode(e = false) {
      this.updateBounds();
      Sa.j = 0;
      for (; Sa.j < this.drawNode.ps.length; Sa.j += 5) {
        Sa.pj = this.drawNode.ps[Sa.j];
        Sa.nj = this.drawNode.ns[Sa.j];
        Sa.njs = {
          x: Sa.nj.x * -this.side,
          z: Sa.nj.z * -this.side
        };
        Sa.x = Sa.pj.x + Sa.nj.x * this.seg.distance - this.ox;
        Sa.x1 = Sa.x + Sa.nj.x * 0.08 * this.side;
        Sa.z = Sa.pj.z + Sa.nj.z * this.seg.distance - this.oz;
        Sa.z1 = Sa.z + Sa.nj.z * 0.08 * this.side;
        Sa.rand = Math.random() * 0.06 - 0.03;
        Sa.rand2 = Math.random() * 0.06 - 0.03;
        this.drawFenceVert(Sa.x, 0, Sa.z, 0, Sa.rand);
        this.drawFenceVert(Sa.x, wa, Sa.z, va, Sa.rand);
        this.drawFenceVert(Sa.x1, wa, Sa.z1, wa, Sa.rand);
        this.drawFenceVert(Sa.x, fa, Sa.z, fa, Sa.rand2);
        this.drawFenceVert(Sa.x, 1, Sa.z, ba, Sa.rand2);
        this.drawFenceVert(Sa.x1, 1, Sa.z1, 1, Sa.rand2);
        if (this.ni > 0 || Sa.j == 0) {
          this.buildNextFenceIndex();
        }
        if (this.ni > 0 || this.seg.contiguousStart || Sa.j > 0) {
          this.drawFencePost();
        }
        this.si++;
      }
      this.ni++;
      this.drawNode = this.drawNode.next;
      if (this.drawNode.i < this.seg.endNode.i) {
        return false;
      }
      this.updateBounds();
      Sa.pj = this.drawNode.p;
      Sa.nj = this.drawNode.n;
      Sa.njs = {
        x: Sa.nj.x * -this.side,
        z: Sa.nj.z * -this.side
      };
      Sa.x = Sa.pj.x + Sa.nj.x * this.seg.distance - this.ox;
      Sa.z = Sa.pj.z + Sa.nj.z * this.seg.distance - this.oz;
      Sa.x1 = Sa.x + Sa.nj.x * 0.1 * this.side;
      Sa.z1 = Sa.z + Sa.nj.z * 0.1 * this.side;
      this.drawFenceVert(Sa.x, 0, Sa.z, 0);
      this.drawFenceVert(Sa.x, wa, Sa.z, va);
      this.drawFenceVert(Sa.x1, wa, Sa.z1, wa);
      this.drawFenceVert(Sa.x, fa, Sa.z, fa);
      this.drawFenceVert(Sa.x, 1, Sa.z, ba);
      this.drawFenceVert(Sa.x1, 1, Sa.z1, 1);
      this.buildNextFenceIndex();
      if (this.seg.contiguousEnd) {
        this.drawFencePost();
      }
      this.si++;
      this.mesh.geometry.setDrawRange(0, this.fenceDrawCount + this.postDrawCount);
      this.computeBoundingSphere();
      this.mesh.geometry.boundingSphere = this.boundingSphere;
      this.drawIndex = this.fenceIndex.concat(this.postIndex);
      this.mesh.geometry.setIndex(this.drawIndex);
      this.mesh.position.set(this.ox, -0.15, this.oz);
      this.posAttribute.needsUpdate = true;
      this.normAttribute.needsUpdate = true;
      this.uvAttribute.needsUpdate = true;
      this.mesh.visible = true;
      this.mesh.updateMatrix();
      if (!this.seg.contiguousStart) {
        this.p.x = this.posArr[0] + this.mesh.position.x;
        this.p.y = this.posArr[1];
        this.p.z = this.posArr[2] + this.mesh.position.z;
        ta.addObject(ea.VergeMarker, this.p, Math.PI + Math.PI / 2 - this.seg.startNode.a, this.seg.startNode.i);
        Sa.ii = 0;
        for (; Sa.ii < 6; Sa.ii++) {
          this.posArr[Sa.ii * 3 + 1] -= 1;
        }
      }
      if (!this.seg.contiguousEnd) {
        for (Sa.ii = 0; Sa.ii < 6; Sa.ii++) {
          this.posArr[this.pi - (Sa.ii * 3 + 2)] -= 1;
        }
      }
      return true;
    }
    retire() {
      this.mesh.visible = false;
    }
    computeBoundingSphere() {
      Sa.minX = this.bounds.minX;
      Sa.maxX = this.bounds.maxX;
      Sa.minY = this.bounds.minY;
      Sa.maxY = this.bounds.maxY;
      Sa.minZ = this.bounds.minZ;
      Sa.maxZ = this.bounds.maxZ;
      this.boundingSphere.center.x = (Sa.minX + Sa.maxX) / 2;
      this.boundingSphere.center.y = (Sa.minY + Sa.maxY) / 2;
      this.boundingSphere.center.z = (Sa.minZ + Sa.maxZ) / 2;
      this.boundingSphere.radius = Math.sqrt((Sa.maxX - Sa.minX) * (Sa.maxX - Sa.minX) + (Sa.maxY - Sa.minY) * (Sa.maxY - Sa.minY) + (Sa.maxZ - Sa.minZ) * (Sa.maxZ - Sa.minZ)) / 2 + 10;
    }
    static getNorms() {
      let e = [];
      for (let t = 0; t < 366; t++) {
        e.push(0, 0, 1);
      }
      return e;
    }
    static getUV() {
      let e = [];
      for (let t = 0; t < 61; t++) {
        e.push(t, 0, t, va, t, wa, t, fa, t, ba, t, 1);
      }
      return e;
    }
    static getGeo() {
      if (ya !== null && Aa == ht) {
        return ya.clone();
      }
      let e = new r.g();
      e.setAttribute("position", new r.o(new Float32Array(5490), 3));
      e.attributes.position.setUsage(r.l);
      e.setAttribute("uv", new r.o(new Float32Array(3660), 2));
      e.attributes.uv.setUsage(r.l);
      e.setAttribute("normal", new r.o(new Float32Array(5490), 3));
      e.attributes.normal.setUsage(r.l);
      ya = e;
      Aa = ht;
      return e;
    }
    static getFenceIndex() {
      let e;
      let t;
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      let h;
      let l;
      let d;
      let c;
      let p = [];
      for (let u = 0; u < 61; u++) {
        e = u * 6;
        t = e + 1;
        i = e + 2;
        s = e + 3;
        n = e + 4;
        a = e + 5;
        o = (u + 1) * 6;
        r = o + 1;
        h = o + 2;
        l = o + 3;
        d = o + 4;
        c = o + 5;
        p.push(e, t, o, t, r, o, t, i, r, i, h, r, i, s, h, s, l, h, s, n, l, n, d, l, n, a, d, a, c, d);
      }
      return p;
    }
  }
  var Da = Ma;
  const Ca = 2.3;
  const ka = 0.3833333333333333;
  const Na = 0.19166666666666665;
  const ja = new r.F({
    map: null,
    flatShading: true
  });
  const za = {};
  class Oa extends Zn {
    generate(e) {
      let t = e.prev;
      for (e = e.next; this.testGen(t) && t.prev && e.i - t.i < 4;) {
        t = t.prev;
      }
      for (t.i - this.prev.endNode.i < 4 && (t = this.prev.endNode); this.testGen(e) && e.i - t.i < Kt;) {
        e = e.next;
      }
      let i = new En(t, e, this.typeID, (t.w + 0) * this.side);
      if (this.prev.endNode.i == t.i && this.prev.type == i.type) {
        this.prev.contiguousEnd = true;
        i.contiguousStart = true;
        i.distance = this.prev.distance;
      }
      return i;
    }
    testGenLeft(e) {
      return e.bridge && e.i >= this.prev.endNode.i;
    }
    testGenRight(e) {
      return e.bridge && e.i >= this.prev.endNode.i;
    }
    testGen(e) {
      return e.bridge && e.i >= this.prev.endNode.i;
    }
    testLeft(e) {
      return e.bridge;
    }
    testRight(e) {
      return e.bridge;
    }
  }
  var La = class extends Fn {
    constructor(...e) {
      super(...e);
      this.mapSource = Vs.skins.default.walls.sea;
      this.p = new r.W();
      this.mesh.material = ja;
    }
    drawSegment(e) {
      this.seg = e;
      this.drawNode = this.seg.startNode;
      this.pi = 0;
      this.ui = 0;
      this.ox = this.seg.startNode.p.x;
      this.oz = this.seg.startNode.p.z;
      this.lOffset = this.seg.distance < 0 ? ka : 0;
      this.uvDist = 0;
      this.ux1 = 1.15;
      this.ux2 = 1.3416666666666666;
      this.ux3 = 2.4916666666666663;
      this.ni = 0;
      return this.drawNextNode();
    }
    drawNextNode() {
      za.dnp = this.drawNode.p;
      if (this.ni > 0) {
        this.bounds.maxX = Math.max(this.bounds.maxX, za.dnp.x - this.ox);
        this.bounds.minX = Math.min(this.bounds.minX, za.dnp.x - this.ox);
        this.bounds.maxY = Math.max(this.bounds.maxY, za.dnp.y);
        this.bounds.minY = Math.min(this.bounds.minY, za.dnp.y);
        this.bounds.maxZ = Math.max(this.bounds.maxZ, za.dnp.z - this.oz);
        this.bounds.minZ = Math.min(this.bounds.minZ, za.dnp.z - this.oz);
      } else {
        this.bounds.maxX = za.dnp.x - this.ox;
        this.bounds.minX = za.dnp.x - this.ox;
        this.bounds.maxY = za.dnp.y;
        this.bounds.minY = za.dnp.y;
        this.bounds.maxZ = za.dnp.z - this.oz;
        this.bounds.minZ = za.dnp.z - this.oz;
      }
      za.j = 0;
      for (; za.j < this.drawNode.ps.length; za.j += 2) {
        za.pj = this.drawNode.ps[za.j];
        za.nj = this.drawNode.ns[za.j];
        za.x = za.pj.x + za.nj.x * (this.seg.distance - this.lOffset);
        za.xw = za.x + za.nj.x * ka;
        za.z = za.pj.z + za.nj.z * (this.seg.distance - this.lOffset);
        za.zw = za.z + za.nj.z * ka;
        this.posArr[this.pi++] = za.x - this.ox - za.nj.x * Na;
        this.posArr[this.pi++] = za.pj.y;
        this.posArr[this.pi++] = za.z - this.oz - za.nj.z * Na;
        this.posArr[this.pi++] = za.x - this.ox;
        this.posArr[this.pi++] = za.pj.y + Ca;
        this.posArr[this.pi++] = za.z - this.oz;
        this.posArr[this.pi++] = za.xw - this.ox;
        this.posArr[this.pi++] = za.pj.y + Ca;
        this.posArr[this.pi++] = za.zw - this.oz;
        this.posArr[this.pi++] = za.xw - this.ox + za.nj.x * Na;
        this.posArr[this.pi++] = za.pj.y;
        this.posArr[this.pi++] = za.zw - this.oz + za.nj.z * Na;
        if (!this.seg.contiguousStart && this.ni == 0 && za.j == 0) {
          this.posArr[this.pi - 11] -= 1.15;
          this.posArr[this.pi - 8] -= 1.15;
          this.posArr[this.pi - 5] -= 1.15;
          this.posArr[this.pi - 2] -= 1.15;
        }
        this.uvArr[this.ui++] = 0;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = this.ux1;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = this.ux2;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvArr[this.ui++] = this.ux3;
        this.uvArr[this.ui++] = this.uvDist;
        this.uvDist++;
      }
      this.ni++;
      this.drawNode = this.drawNode.next;
      return !(this.drawNode.i < this.seg.endNode.i) && (za.pj = this.drawNode.p, za.nj = this.drawNode.n, za.x = za.pj.x + za.nj.x * (this.seg.distance - this.lOffset), za.xw = za.x + za.nj.x * ka, za.z = za.pj.z + za.nj.z * (this.seg.distance - this.lOffset), za.zw = za.z + za.nj.z * ka, this.posArr[this.pi++] = za.x - this.ox - za.nj.x * Na, this.posArr[this.pi++] = za.pj.y, this.posArr[this.pi++] = za.z - this.oz - za.nj.z * Na, this.posArr[this.pi++] = za.x - this.ox, this.posArr[this.pi++] = za.pj.y + Ca, this.posArr[this.pi++] = za.z - this.oz, this.posArr[this.pi++] = za.xw - this.ox, this.posArr[this.pi++] = za.pj.y + Ca, this.posArr[this.pi++] = za.zw - this.oz, this.posArr[this.pi++] = za.xw - this.ox + za.nj.x * Na, this.posArr[this.pi++] = za.pj.y, this.posArr[this.pi++] = za.zw - this.oz + za.nj.z * Na, this.seg.contiguousEnd || (this.posArr[this.pi - 11] -= Ca, this.posArr[this.pi - 8] -= Ca, this.posArr[this.pi - 5] -= Ca, this.posArr[this.pi - 2] -= Ca), this.uvArr[this.ui++] = 1, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = 0.55, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = 0.45, this.uvArr[this.ui++] = this.uvDist, this.uvArr[this.ui++] = 0, this.uvArr[this.ui++] = this.uvDist, this.mesh.geometry.setDrawRange(0, this.seg.length * 5 * 6 * 3), this.computeBoundingSphere(), this.mesh.geometry.boundingSphere = this.boundingSphere, this.mesh.position.set(this.ox, -1.5, this.oz), this.posAttribute.needsUpdate = true, this.uvAttribute.needsUpdate = true, this.mesh.visible = true, this.mesh.updateMatrix(), this.seg.contiguousStart || (this.p.x = (this.posArr[0] + this.posArr[9]) / 2 + this.mesh.position.x, this.p.y = this.posArr[7] - 1.15, this.p.z = (this.posArr[2] + this.posArr[11]) / 2 + this.mesh.position.z, ta.addObject(ea.VergeMarker, this.p, Math.PI + Math.PI / 2 - this.seg.startNode.a, this.seg.startNode.i)), true);
    }
  };
  const Ra = new r.F({
    map: null,
    flatShading: true
  });
  class Ta extends Fn {
    constructor(...e) {
      super(...e);
      this.mapSource = Vs.skins.default.walls.sea;
      this.mesh.material = Ra;
    }
  }
  Ta.waterHeight = 2.5;
  Ta.waterThreshold = 3;
  class Pa extends Zn {
    constructor(...e) {
      super(...e);
      this.drystoneID = 2;
    }
    generate(e) {
      let t = e.prev;
      for (e = e.next; this.test(t) && t.prev && e.i - t.i < 4 && t.i > this.prev.endNode.i && e.i - t.i < Kt;) {
        t = t.prev;
      }
      for (t.i - this.prev.endNode.i < 4 && (t = this.prev.endNode); this.test(e) && e.i - t.i < Kt;) {
        e = e.next;
      }
      let i = this.typeID;
      if (t.i % 2 == 0 || this.prev.endNode.i == t.i && this.prev.type == this.drystoneID) {
        i = this.drystoneID;
      }
      let s = new En(t, e, i, (t.w + 1) * this.side);
      if (this.prev.endNode.i >= t.i && this.prev.type == s.type) {
        this.prev.contiguousEnd = true;
        s.contiguousStart = true;
        s.distance = this.prev.distance;
      }
      return s;
    }
    testGenLeft(e) {
      return e.i >= this.prev.endNode.i && this.testGen(e) && this.testLeft(e);
    }
    testGenRight(e) {
      return e.i >= this.prev.endNode.i && this.testGen(e) && this.testRight(e);
    }
    testGen(e) {
      return !e.bridge && (e.p.y <= Ta.waterHeight || e.i == this.prev.endNode.i && e.p.y < Ta.waterThreshold);
    }
    testLeft(e) {
      return !e.bridge && (e.g < 0.15 || e.p.y < Ta.waterThreshold && e.h < -0.5);
    }
    testRight(e) {
      return !e.bridge && (e.g > 0.15 || e.p.y < Ta.waterThreshold && e.h < -0.5);
    }
  }
  const Ga = {
    Barrier: 0,
    SeaWall: 1,
    Drystone: 2,
    Bridge: 3,
    Fence: 4
  };
  const Ba = [ma, Ta, _n, La, Da];
  var Wa = class {
    constructor(e) {
      this.activeSegments = [];
      this.prevSegmentsLeft = [];
      this.prevSegmentsRight = [];
      this.stagedSegments = [];
      this.count = 0;
      this.prevWasContiguous = false;
      this.getHeightAt = e;
      this.container = new r.G();
      this.segments = [];
      this.initPools();
    }
    destroy() {
      for (this.container.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
        }
      }); this.container.children.length;) {
        this.container.remove(this.container.children[0]);
      }
    }
    initialise() {
      this.renderIndex = si.vehicleIndex;
      this.genNode = si.vehicleNode;
      this.genIndex = si.vehicleIndex;
      this.genNodeLeft = si.vehicleNode;
      this.genNodeRight = si.vehicleNode;
      this.bridgeWallGenerator = new Oa(si.vehicleNode, Ga.Bridge);
      this.seaWallGenerator = new Pa(si.vehicleNode, Ga.SeaWall);
      this.seaWallGenerator.drystoneID = Ga.Drystone;
      this.drystoneGenerator = new Kn(si.vehicleNode, Ga.Drystone, this.getHeightAt);
      this.barrierGenerator = new ga(si.vehicleNode, Ga.Barrier);
      do {
        this.updateGeneration();
      } while (this.genIndex < si.vehicleIndex + Jt);
      while (this.segments.length > 0 && si.vehicleIndex + qt >= this.segments[0].startNode.i) {
        this.drawNextSegment();
      }
      do {
        this.updateStaged();
      } while (this.stagedSegments.length);
    }
    initPools() {
      this.pools = [];
      let e;
      let t;
      let i = Object.keys(Ga).length;
      for (e = 0; e < i; e++) {
        t = new Ba[e](null, this.getHeightAt);
        this.container.add(t.mesh);
        this.pools.push([t]);
      }
    }
    setSkin(e) {}
    handleMidlineReset() {
      if (si.tail.i < this.genNodeLeft.i || si.tail.i < this.genNodeRight.i) {
        console.error("Wall controller must handle reset gracefully");
        this.genNodeLeft = si.tail;
        this.genNodeRight = si.tail;
        this.renderIndex = si.tail.i;
      }
    }
    updateGeneration() {
      if (this.genIndex < si.vehicleIndex + Jt) {
        this.genIndex++;
      }
      if (this.genNodeLeft.i < this.genIndex) {
        this.genNodeLeft = this.genNodeLeft.next;
        this.checkGenerateLeftSegment();
      }
      if (this.genNodeRight.i < this.genIndex) {
        this.genNodeRight = this.genNodeRight.next;
        this.checkGenerateRightSegment();
      }
    }
    update() {
      for (this.updateGeneration(); this.segments.length > 0 && si.vehicleIndex + qt >= this.segments[0].startNode.i;) {
        this.drawNextSegment();
      }
      if (this.activeSegments.length) {
        while (si.vehicleIndex > this.activeSegments[0].endNode.i + 10 && (this.retireSegment(this.activeSegments.shift()), this.activeSegments.length != 0));
      }
    }
    updateStaged() {
      if (this.stagedSegments.length && this.stagedSegments[0].drawNextNode()) {
        this.stagedSegments.shift();
        hn.walls = this.activeSegments.length + " (" + this.stagedSegments.length + ")";
      }
    }
    checkGenerateLeftSegment() {
      this.addLeftSegment(this.bridgeWallGenerator.generateLeft(this.genNodeLeft));
      this.addLeftSegment(this.seaWallGenerator.generateLeft(this.genNodeLeft));
      this.addLeftSegment(this.drystoneGenerator.generateLeft(this.genNodeLeft));
      this.addLeftSegment(this.barrierGenerator.generateLeft(this.genNodeLeft));
    }
    checkGenerateRightSegment() {
      this.addRightSegment(this.bridgeWallGenerator.generateRight(this.genNodeRight));
      this.addRightSegment(this.seaWallGenerator.generateRight(this.genNodeRight));
      this.addRightSegment(this.drystoneGenerator.generateRight(this.genNodeRight));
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
    }
    getSegmentObject(e) {
      let t;
      if (this.pools[e].length) {
        t = this.pools[e].pop();
      } else {
        t = new (0, Ba[e])(null, this.getHeightAt);
        this.container.add(t.mesh);
      }
      return t;
    }
    drawNextSegment() {
      let e = this.segments.shift();
      let t = this.getSegmentObject(e.type);
      if (!t.drawSegment(e)) {
        this.stagedSegments.push(t);
      }
      e.obj = t;
      this.activeSegments.push(e);
      hn.walls = this.activeSegments.length + " (" + this.stagedSegments.length + ")";
    }
    retireSegment(e) {
      e.obj.retire();
      hn.walls = this.activeSegments.length + " (" + this.stagedSegments.length + ")";
      this.pools[e.type].push(e.obj);
    }
    disable() {
      this.container.visible = false;
    }
    enable() {
      this.container.visible = true;
    }
  };
  const Fa = Math.PI * 1.5;
  var Ea = class {
    constructor() {
      this.root = null;
      this.turnTail = null;
      this.gradTail = null;
      this.chevTail = null;
      this.placementNode = null;
      this.placementPos = new r.W();
      this.lastSignIndex = 0;
      this.lastSignPos = new r.W();
      this.lastSignRot = 0;
      this.dA = 0;
      this.lastTurnIndex = -10;
      this.lastTurnType = null;
      this.lastTurnGeo = null;
      this.turnDir = 0;
      this.dH = 0;
      this.lastGradIndex = -16;
      this.lastGradGeo = null;
      this.taildH = 0;
      this.curHillDir = 0;
      this.onHill = false;
      this.steepness = 0;
      this.curHillSteepness = 0;
      this.cA = 0;
      this.lastChevIndex = 0;
      this.chevDir = 0;
    }
    initialise() {
      this.root = si.vehicleNode.next.next.next;
      this.turnTail = this.root;
      this.dA = this.root.da;
      this.gradTail = this.root;
      this.chevTail = this.root;
      this.cA = Math.abs(this.root.da);
      while (this.turnTail.i < this.root.i + 5) {
        this.turnTail = this.turnTail.next;
        this.dA += this.turnTail.da;
      }
      while (this.gradTail.i < this.root.i + 8) {
        this.gradTail = this.gradTail.next;
      }
      while (this.chevTail.i < this.root.i + 4) {
        this.chevTail = this.chevTail.next;
        this.cA += Math.abs(this.chevTail.da);
      }
      while (this.root.i < si.vehicleNode.i + 25) {
        this.update();
      }
    }
    destroy() {
      for (this.container.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
        }
      }); this.container.children.length;) {
        this.container.remove(this.container.children[0]);
      }
    }
    handleMidlineReset() {
      console.warn("No midline reset handling for SignController");
    }
    update() {
      this.checkPlaceTurnSign();
      this.checkPlaceGradientSign();
      this.checkPlaceChevron();
      this.root = this.root.next;
    }
    checkPlaceTurnSign() {
      this.dA -= this.root.da;
      this.turnTail = this.turnTail.next;
      this.dA += this.turnTail.da;
      this.turnDir = this.dA < 0 ? 1 : -1;
      if (Math.abs(this.dA) > 0.9) {
        if (this.turnTail.i - this.lastTurnIndex > 10) {
          this.placementNode = this.root.prev.prev.prev;
          if (this.placementNode.bridge) {
            return;
          }
          let s;
          var e;
          var t;
          var i;
          if (this.placementNode.da * WR_hand() < -0.1) {
            s = Fa - ((e = this.placementNode.prev) === null || e === undefined || (t = e.prev) === null || t === undefined || (i = t.prev) === null || i === undefined ? undefined : i.a) || this.placementNode.a;
            this.placementPos.set(this.placementNode.p.x + this.placementNode.n.x * (this.placementNode.w + 1), this.placementNode.p.y, this.placementNode.p.z + this.placementNode.n.z * (this.placementNode.w + 1));
          } else {
            s = Fa - this.placementNode.a;
            this.placementPos.set(this.placementNode.p.x - this.placementNode.n.x * (this.placementNode.w + 1), this.placementNode.p.y, this.placementNode.p.z - this.placementNode.n.z * (this.placementNode.w + 1));
          }
          WR_mirrorSign(this.placementPos, this.placementNode);
          if (this.turnTail.i >= this.lastSignIndex && this.turnTail.i - this.lastSignIndex < 5) {
            this.combineWithLastGradSign(this.turnTail.i, s);
          }
          this.lastTurnType = this.turnDir < 0 ? gn : mn;
          this.lastTurnIndex = this.turnTail.i;
          this.lastTurnGeo = ta.addObject(ea.WarningSign, this.placementPos, s, this.placementNode.i, this.lastTurnType);
          this.lastSignIndex = this.turnTail.i;
          this.lastSignPos.copy(this.placementPos);
          this.lastSignRot = s;
        } else if (this.lastTurnGeo) {
          if (this.turnDir > 0 && this.lastTurnType == gn) {
            this.lastTurnIndex = this.turnTail.i;
            this.lastTurnType = xn;
            this.lastTurnGeo.setVariant(xn);
          } else if (this.turnDir < 0 && this.lastTurnType == mn) {
            this.lastTurnIndex = this.turnTail.i;
            this.lastTurnType = vn;
            this.lastTurnGeo.setVariant(vn);
          }
        }
      }
    }
    combineWithLastGradSign(e, t) {
      if (this.lastGradGeo) {
        this.lastGradGeo.worldPosition.copy(this.placementPos);
        this.lastGradGeo.worldPosition.y -= 0.65;
        this.lastGradGeo.updatePosition();
        this.lastGradGeo.updateRetireIndex(e);
        this.lastGradGeo.rotation.y = t;
      }
    }
    checkPlaceGradientSign() {
      var e;
      this.gradTail = this.gradTail.next;
      this.dH = this.gradTail.p.y - this.root.p.y;
      this.climbing = this.dH > 0;
      this.dH = Math.abs(this.dH);
      this.steepness = this.dH > 12 ? this.dH > 16 ? 2 : 1 : 0;
      this.taildH = this.gradTail.p.y - this.gradTail.prev.p.y;
      if (this.onHill) {
        if (this.curHillDir > 0 && this.taildH < 0 || this.curHillDir < 0 && this.taildH > 0) {
          this.onHill = false;
        } else if (this.steepness > this.curHillSteepness) {
          if ((e = this.lastGradGeo) !== null && e !== undefined) {
            e.setVariant(this.curHillDir > 0 ? fn : An);
          }
        }
      } else if (this.steepness > 0 && this.gradTail.i - this.lastGradIndex > 16) {
        let e;
        let n;
        this.onHill = true;
        this.curHillDir = this.climbing ? 1 : -1;
        this.curHillSteepness = this.steepness;
        if (this.gradTail.i - 3 - this.lastSignIndex < 5) {
          this.lastGradIndex = this.lastSignIndex;
          this.placementPos.copy(this.lastSignPos);
          this.placementPos.y -= 0.65;
          e = this.lastSignRot;
        } else {
          this.lastGradIndex = this.gradTail.i;
          this.placementNode = this.root.prev.prev.prev;
          if (this.placementNode.bridge) {
            return;
          }
          var t;
          var i;
          var s;
          e = Fa - this.placementNode.a;
          if (this.placementNode.da * WR_hand() < -0.1) {
            this.placementPos.set(this.placementNode.p.x + this.placementNode.n.x * (this.placementNode.w + 1), this.placementNode.p.y, this.placementNode.p.z + this.placementNode.n.z * (this.placementNode.w + 1));
            e = Fa - ((t = this.placementNode.prev) === null || t === undefined || (i = t.prev) === null || i === undefined || (s = i.prev) === null || s === undefined ? undefined : s.a) || this.placementNode.a;
          } else {
            this.placementPos.set(this.placementNode.p.x - this.placementNode.n.x * (this.placementNode.w + 1), this.placementNode.p.y, this.placementNode.p.z - this.placementNode.n.z * (this.placementNode.w + 1));
          }
          WR_mirrorSign(this.placementPos, this.placementNode);
          this.lastSignIndex = this.gradTail.i;
          this.lastSignPos.copy(this.placementPos);
          this.lastSignRot = e;
        }
        n = this.climbing ? this.steepness > 1 ? fn : wn : this.steepness > 1 ? An : bn;
        this.lastGradGeo = ta.addObject(ea.WarningSign, this.placementPos, e, this.placementNode.i, n);
      }
    }
    checkPlaceChevron() {
      this.chevTail = this.chevTail.next;
      if (this.chevTail.i - this.lastChevIndex < 8) {
        this.cA -= Math.abs(this.root.da);
        this.cA += Math.abs(this.chevTail.da);
        return;
      }
      this.chevDir = this.chevTail.da < 0 ? 1 : -1;
      if (Math.abs(this.chevTail.da) > 0.6 && this.cA < 0.6) {
        var e;
        var t;
        this.placementNode = this.chevTail;
        if (Math.abs(this.placementNode.prev.da) > 0.25) {
          this.placementNode = this.placementNode.prev;
        }
        this.lastChevIndex = this.chevTail.i;
        let i = Fa - (((e = this.placementNode.prev) === null || e === undefined || (t = e.prev) === null || t === undefined ? undefined : t.a) || this.placementNode.a);
        this.placementPos.set(this.placementNode.p.x - this.placementNode.n.x * (this.placementNode.w + 0.7) * this.chevDir, this.placementNode.p.y - 0.6, this.placementNode.p.z - this.placementNode.n.z * (this.placementNode.w + 0.7) * this.chevDir);
        ta.addObject(ea.WarningSign, this.placementPos, i, this.placementNode.i, this.chevDir < 0 ? yn : In);
        if (this.placementNode.ps) {
          this.placementPos.set(this.placementNode.ps[4].x - this.placementNode.ns[4].x * (this.placementNode.w + 0.7) * this.chevDir, this.placementNode.ps[4].y - 0.6, this.placementNode.ps[4].z - this.placementNode.ns[4].z * (this.placementNode.w + 0.7) * this.chevDir);
          ta.addObject(ea.WarningSign, this.placementPos, i, this.placementNode.i, this.chevDir < 0 ? yn : In);
          this.placementNode = this.placementNode.prev;
          this.placementPos.set(this.placementNode.ps[6].x - this.placementNode.ns[6].x * (this.placementNode.w + 0.7) * this.chevDir, this.placementNode.ps[6].y - 0.6, this.placementNode.ps[6].z - this.placementNode.ns[6].z * (this.placementNode.w + 0.7) * this.chevDir);
          ta.addObject(ea.WarningSign, this.placementPos, i, this.placementNode.i, this.chevDir < 0 ? yn : In);
        } else {
          console.warn("Attempting to place chevron without fine points");
        }
      }
      this.cA -= Math.abs(this.root.da);
      this.cA += Math.abs(this.chevTail.da);
    }
  };
  const Za = Math.PI * 1.5;
  class Ha extends r.G {
    constructor() {
      super();
      this.shadowMat = new r.C({
        transparent: true,
        opacity: 0.33,
        color: 0
      });
      this.waterOffset = 0.03;
      this.p = new r.W();
      this.originPos = new r.W();
      this.geo = new r.g();
      this.geo.setIndex(this.getIndex(26));
      this.geo.setAttribute("position", new r.o(new Float32Array(156), 3));
      this.verts = this.geo.attributes.position.array;
      this.geo.attributes.position.setUsage(r.l);
      let e = new r.B(this.geo, this.shadowMat);
      this.add(e);
    }
    drawBridge(e) {
      this.originPos.copy(e.p);
      let t;
      let i;
      let s;
      let n = 0;
      let a = e;
      for (n = 0; n < 25 && (this.p.copy(a.p).sub(this.originPos), i = a.n, s = a.w + 0.6, t = n * 6, this.verts[t] = this.p.x + i.x * s, this.verts[t + 1] = -this.originPos.y + this.waterOffset, this.verts[t + 2] = this.p.z + i.z * s, this.verts[t + 3] = this.p.x - i.x * s, this.verts[t + 4] = -this.originPos.y + this.waterOffset, this.verts[t + 5] = this.p.z - i.z * s, a.bridge); n++) {
        a = a.next;
      }
      this.geo.setDrawRange(0, (n - 1) * 6);
      this.geo.attributes.position.needsUpdate = true;
      this.geo.computeBoundingSphere();
    }
    getIndex(e) {
      let t;
      let i;
      let s;
      let n;
      let a = [];
      for (let o = 0; o < e - 1; o++) {
        t = o * 2;
        i = t + 1;
        s = (o + 1) * 2;
        n = s + 1;
        a.push(t, s, i);
        a.push(i, s, n);
      }
      return a;
    }
  }
  class Qa extends r.G {
    constructor() {
      super();
      this.waterOffset = 0.03;
      this.wallMaterial = new r.F({
        color: 12303291,
        side: r.k,
        flatShading: true
      });
      this.p = new r.W();
      this.originPos = new r.W();
      this.geo = new r.g();
      this.geo.setIndex(this.getIndex(25));
      this.geo.setAttribute("position", new r.o(new Float32Array(312), 3));
      this.verts = this.geo.attributes.position.array;
      this.geo.attributes.position.setUsage(r.l);
      let e = new r.B(this.geo, this.wallMaterial);
      this.add(e);
    }
    drawBridge(e) {
      this.originPos.copy(e.p);
      let t;
      let i;
      let s;
      let n = 0;
      let a = e;
      for (n = 0; n < 25 && (this.p.copy(a.p).sub(this.originPos), i = a.n, s = a.w + 0.6, t = n * 12, this.verts[t] = this.p.x + i.x * s, this.verts[t + 1] = this.p.y + 1, this.verts[t + 2] = this.p.z + i.z * s, this.verts[t + 3] = this.p.x + i.x * s, this.verts[t + 4] = this.p.y - 1, this.verts[t + 5] = this.p.z + i.z * s, this.verts[t + 6] = this.p.x - i.x * s, this.verts[t + 7] = this.p.y - 1, this.verts[t + 8] = this.p.z - i.z * s, this.verts[t + 9] = this.p.x - i.x * s, this.verts[t + 10] = this.p.y + 1, this.verts[t + 11] = this.p.z - i.z * s, a.bridge); n++) {
        a = a.next;
      }
      this.geo.setDrawRange(0, (n - 1) * 18);
      this.geo.attributes.position.needsUpdate = true;
      this.geo.computeBoundingSphere();
    }
    getIndex(e) {
      let t;
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      let h;
      let l = [];
      for (let d = 0; d < e; d++) {
        t = d * 4;
        i = t + 1;
        s = t + 2;
        n = t + 3;
        a = (d + 1) * 4;
        o = a + 1;
        r = a + 2;
        h = a + 3;
        l.push(t, i, a, i, o, a, i, s, o, s, r, o, s, n, r, n, h, r);
      }
      return l;
    }
  }
  var Ya = class {
    constructor() {
      this.root = null;
      this.tail = null;
      this.shadowPool = [];
      this.wallPool = [];
    }
    initialise() {
      for (this.root = si.vehicleNode; this.root.i < si.vehicleNode.i + 100;) {
        this.update();
      }
    }
    getShadowObject() {
      if (this.shadowPool.length && !this.shadowPool[0].visible) {
        return this.shadowPool.shift();
      }
      {
        let e = new Ha();
        this.shadowPool.push(e);
        return e;
      }
    }
    getWallObject() {
      if (this.wallPool.length && !this.wallPool[0].visible) {
        return this.wallPool.shift();
      }
      {
        let e = new Qa();
        this.wallPool.push(e);
        return e;
      }
    }
    update() {
      if (this.root.bridge) {
        let e = this.root.next;
        while (e.bridge) {
          if (e.next == null) {
            throw new Error("Bridge end null, root/end ", this.root.i, e.i);
          }
          e = e.next;
        }
        let t = e.i - this.root.i;
        let i = this.getWallObject();
        i.drawBridge(this.root);
        ta.addCustom(i, this.root.p, 0, this.root.i, -(qt - 10));
        let s = this.getShadowObject();
        s.drawBridge(this.root);
        ta.addCustom(s, this.root.p, 0, e.i, 50);
        let n = (t + 1) % 2;
        while (this.root.bridge) {
          if (n % 2 == 0) {
            ta.addObject(ea.BridgeSupport, this.root.p, Za - this.root.a, this.root.i);
          }
          this.root = this.root.next;
          n++;
        }
      }
      this.root = this.root.next;
    }
  };
  const Va = 0.04;
  const Ua = new r.L({
    color: 16777215,
    fog: false,
    size: 0.04,
    transparent: true,
    opacity: 0
  });
  Ua.userData.headlightPos = {
    value: new r.W()
  };
  Ua.userData.headlightDir = {
    value: new r.W()
  };
  Ua.onBeforeCompile = e => {
    e.uniforms.headlightPos = Ua.userData.headlightPos;
    e.uniforms.headlightDir = Ua.userData.headlightDir;
    e.vertexShader = e.vertexShader.replace("#include <clipping_planes_pars_vertex>", "#include <clipping_planes_pars_vertex>\n\n  uniform vec3 headlightPos;\n  uniform vec3 headlightDir;\n\n  varying float vBrightness;\n");
    e.vertexShader = e.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n\n\n  vec4 wPos = modelMatrix * vec4(position, 1.0);\n\n  vec3 carDir = headlightPos - wPos.xyz;\n\n  // Distance to catseyes,\n  float carDist = length(carDir);\n\n  if(carDist < 150.0) {\n    // View distance of 150m\n    float distBrightnessFactor = 1.0 - (carDist - 50.0) / 100.0;\n\n    // Check if car is aiming at the light close enough\n    float angleBrightnessFactor = max(0.0, dot(normal, headlightDir));\n\n    // Check\n    float coneBrightnessFactor = dot(headlightDir, normalize(carDir));\n    coneBrightnessFactor = (coneBrightnessFactor - 0.8) / 0.2;\n\n    // NOTE: Could set the road colour here to save on transparency rendering\n    vBrightness = distBrightnessFactor * angleBrightnessFactor * coneBrightnessFactor;\n  } else {\n    vBrightness = 0.0;\n  }\n\n");
    e.fragmentShader = e.fragmentShader.replace("#include <clipping_planes_pars_fragment>", "#include <clipping_planes_pars_fragment>\n\n\n  varying float vBrightness;\n\n");
    e.fragmentShader = e.fragmentShader.replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\n\n\n  diffuseColor.a = vBrightness;\n\n");
  };
  const Xa = {};
  var Ja = class {
    constructor() {
      this.container = new r.G();
      this.instances = [];
      this.eyeOffset = 0;
      this.genNode = null;
      this.seenIndex = 0;
    }
    initInstances() {
      for (let e = 0; e < 2; e++) {
        this.instances.push(this.getInstance());
      }
    }
    getInstance() {
      let e = new r.g();
      e.setAttribute("position", new r.o(new Float32Array(this.pointsCount * 3), 3));
      e.attributes.position.setUsage(r.l);
      e.setAttribute("normal", new r.o(new Float32Array(this.pointsCount * 3), 3));
      e.attributes.normal.setUsage(r.l);
      let t = new r.K(e, Ua);
      t.visible = true;
      t.frustumCulled = false;
      t.matrixAutoUpdate = false;
      this.container.add(t);
      return t;
    }
    initialise() {
      this.eyeSpacing = 6.25;
      this.pointsCount = Math.ceil(400 / this.eyeSpacing) * 2;
      this.eyeOffset = this.eyeSpacing * 0.25;
      this.genNode = si.head;
      this.seenIndex = si.head.i;
      this.initInstances();
      this.prepNextInstance();
      while (this.seenIndex < si.vehicleIndex + 56) {
        this.update();
      }
    }
    update() {
      if (this.seenIndex < si.vehicleIndex + 56) {
        this.drawNextNode();
        this.genNode = this.genNode.next;
        this.seenIndex = this.genNode.i;
        if (this.curInstance.userData.retireIndex <= si.vehicleIndex) {
          this.curInstance.visible = false;
        }
      }
      Ua.userData.headlightDir.value.copy(Ae.fwd).negate();
      Ua.userData.headlightPos.value.copy(Ae.frontAxlePosition);
      Ua.uniformsNeedUpdate = true;
    }
    drawNextNode() {
      if (this.eyeOffset >= 0 && this.eyeOffset < 10) {
        Xa.placementDist = this.eyeOffset;
        Xa.psA = Math.max(0, Math.floor(Xa.placementDist));
        Xa.pa = this.genNode.ps[Xa.psA];
        if (Xa.psA < 9) {
          Xa.pb = this.genNode.ps[Xa.psA + 1];
        } else {
          Xa.pb = this.genNode.next.ps[0];
        }
        Xa.pLerp = Xa.placementDist - Xa.psA;
        Xa.p = {
          x: Xa.pa.x * (1 - Xa.pLerp) + Xa.pb.x * Xa.pLerp,
          y: Xa.pa.y * (1 - Xa.pLerp) + Xa.pb.y * Xa.pLerp,
          z: Xa.pa.z * (1 - Xa.pLerp) + Xa.pb.z * Xa.pLerp
        };
        Xa.n = this.genNode.ns[Xa.psA];
        Xa.nn = {
          x: Xa.n.x,
          z: Xa.n.z
        };
        this.curNormArr[this.curIndex] = -Xa.n.z;
        this.curPosArr[this.curIndex++] = Xa.p.x + Xa.nn.x * Va - this.curInstanceOffset.x;
        this.curNormArr[this.curIndex] = 0;
        this.curPosArr[this.curIndex++] = Xa.p.y + 0.03 - this.curInstanceOffset.y;
        this.curNormArr[this.curIndex] = Xa.n.x;
        this.curPosArr[this.curIndex++] = Xa.p.z + Xa.nn.z * Va - this.curInstanceOffset.z;
        this.curNormArr[this.curIndex] = -Xa.n.z;
        this.curPosArr[this.curIndex++] = Xa.p.x - Xa.nn.x * Va - this.curInstanceOffset.x;
        this.curNormArr[this.curIndex] = 0;
        this.curPosArr[this.curIndex++] = Xa.p.y + 0.03 - this.curInstanceOffset.y;
        this.curNormArr[this.curIndex] = Xa.n.x;
        this.curPosArr[this.curIndex++] = Xa.p.z - Xa.nn.z * Va - this.curInstanceOffset.z;
        if (this.curIndex > this.maxIndex - 6) {
          this.cycleInstances();
        }
        this.eyeOffset = Xa.placementDist;
      }
      this.eyeOffset = this.eyeOffset + this.eyeSpacing;
      if (this.eyeOffset < 10) {
        this.drawNextNode();
      } else {
        this.eyeOffset -= 10;
      }
    }
    cycleInstances() {
      this.curInstance.geometry.attributes.position.needsUpdate = true;
      this.curInstance.geometry.attributes.normal.needsUpdate = true;
      this.curInstance.updateMatrix();
      this.curInstance.visible = true;
      this.curInstance.userData.retireIndex = this.genNode.i + 3;
      this.instances.push(this.instances.shift());
      this.prepNextInstance();
    }
    prepNextInstance() {
      this.curInstance = this.instances[0];
      this.curPosArr = this.curInstance.geometry.attributes.position.array;
      this.curNormArr = this.curInstance.geometry.attributes.normal.array;
      this.curInstanceOffset = {
        x: 0,
        y: 0,
        z: 0
      };
      if (this.genNode) {
        this.curInstanceOffset = this.genNode.p;
      }
      this.curInstance.position.copy(this.curInstanceOffset);
      this.curIndex = 0;
      this.maxIndex = this.pointsCount * 3;
    }
  };
  var qa = i.p + "static/media/flake.d6a06041.webp";
  const Ka = new r.L({
    size: 0.02,
    map: nt(qa, 4),
    alphaTest: 0.455
  });
  Ka.userData.time = {
    value: 0
  };
  Ka.userData.speed = {
    value: 1.25
  };
  Ka.userData.noise = {
    value: nt(Is, 4)
  };
  Ka.userData.offset = {
    value: new r.W()
  };
  Ka.userData.boxWidth = {
    value: 30
  };
  Ka.userData.boxHeight = {
    value: 30
  };
  Ka.userData.headlightOn = {
    value: true
  };
  Ka.userData.headlightPos = {
    value: new r.W()
  };
  Ka.userData.headlightDir = {
    value: new r.W()
  };
  Ka.userData.snowCol = {
    value: new r.i(16777215)
  };
  Ka.userData.minDist = {
    value: 0
  };
  Ka.onBeforeCompile = e => {
    e.uniforms.time = Ka.userData.time;
    e.uniforms.speed = Ka.userData.speed;
    e.uniforms.noise = Ka.userData.noise;
    e.uniforms.offset = Ka.userData.offset;
    e.uniforms.boxWidth = Ka.userData.boxWidth;
    e.uniforms.boxHeight = Ka.userData.boxHeight;
    e.uniforms.headlightOn = Ka.userData.headlightOn;
    e.uniforms.headlightPos = Ka.userData.headlightPos;
    e.uniforms.headlightDir = Ka.userData.headlightDir;
    e.uniforms.snowCol = Ka.userData.snowCol;
    e.uniforms.minDist = Ka.userData.minDist;
    e.vertexShader = e.vertexShader.replace("#include <fog_pars_vertex>", "#include <fog_pars_vertex>\n\n\n  uniform float time;\n  uniform sampler2D noise;\n  uniform vec3 offset;\n  uniform float boxWidth;\n  uniform float boxHeight;\n  uniform float minDist;\n  uniform float speed;\n\n  uniform bool headlightOn;\n  uniform vec3 headlightPos;\n  uniform vec3 headlightDir;\n\n  varying float vBrightness;\n  varying float skip;\n\n  float SPEED = 1.0;\n\n");
    e.vertexShader = e.vertexShader.replace("#include <project_vertex>", "\n\n  // divide x/z by turbulence factor/scale factor\n  // divide time by wind speed factr\n\n  vec4 wPos = modelMatrix * vec4( position, 1.0 );\n\n  vec2 wuv = vec2(\n    transformed.x/50. + time/200.,\n    transformed.z/50. + time/200.\n  );\n\n\n  float noise = texture2D(noise, wuv).r;\n\n  // fall speed\n  transformed.y = mod(mod(transformed.y - offset.y, boxWidth) - time * speed, boxHeight);\n  transformed.x = mod(transformed.x - offset.x, boxWidth);\n  transformed.z = mod(transformed.z - offset.z, boxWidth);\n\n  transformed.x += noise * 2.;\n  transformed.z += cos(noise);\n\n  //// PROJECT VERTEX\n\n  vec4 mvPosition = vec4( transformed, 1.0 );\n\n  #ifdef USE_INSTANCING\n\n    mvPosition = instanceMatrix * mvPosition;\n\n  #endif\n\n  mvPosition = modelViewMatrix * mvPosition;\n\n  gl_Position = projectionMatrix * mvPosition;\n\n  //// EXCLUSION BY CAM DIST\n\n  skip = 0.0;\n  if(-mvPosition.z < minDist) {\n    skip = 1.0;\n  }\n\n  //// BRIGHTNESS\n\n  vBrightness = 0.0;\n\n  if(headlightOn) {\n      wPos = modelMatrix * vec4( transformed, 1.0 );\n\n      vec3 carDir = headlightPos - wPos.xyz;\n\n      // Distance to catseyes,\n      float carDist = length(carDir);\n\n      if(carDist < 100.0) {\n        // View distance of 150m\n        float distBrightnessFactor = 1.0 - (carDist - 25.0) / 75.0;\n\n        // Check\n        carDir.y *= 1.75;\n        float coneBrightnessFactor = dot(headlightDir, normalize(carDir));\n        coneBrightnessFactor = (coneBrightnessFactor - 0.8) / 0.2;\n\n\n        // NOTE: Could set the road colour here to save on transparency rendering\n        vBrightness = distBrightnessFactor * coneBrightnessFactor;\n      }\n  }\n\n  vBrightness = max(0., vBrightness);\n\n");
    e.vertexShader = e.vertexShader.replace("#include <logdepthbuf_vertex>", "\n\n  gl_PointSize = (0.02 + noise*0.025) * ( scale / - mvPosition.z );//0.0;//10. + mvPosition.z;// / 10.0;\n\n\n#include <logdepthbuf_vertex>");
    e.fragmentShader = e.fragmentShader.replace("#include <clipping_planes_pars_fragment>", "#include <clipping_planes_pars_fragment>\n\n\n  uniform vec3 snowCol;\n  varying float vBrightness;\n  varying float skip;\n\n");
    e.fragmentShader = e.fragmentShader.replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\n\n\n  if(skip > 0.5) {\n    discard;\n  }\n\n  diffuseColor.rgb = snowCol + vec3(vBrightness);//vBrightness;\n\n");
    return e;
  };
  var _a = class {
    constructor() {
      this.density = 200;
      this.boxWidth = 30;
      this.boxHeight = 30;
      this.boxWidthHalf = this.boxWidth / 2;
      this.container = new r.G();
      this.onFirstPersonBound = this.onFirstPerson.bind(this);
      this.tVec = new r.W();
      this.camFwd = new r.W();
      this.speed = 1.25;
      this.weatherDisabled = false;
      let e;
      let t;
      let i = [];
      let s = [];
      for (let n = 0; n <= this.density; n++) {
        for (let a = 0; a <= this.density; a++) {
          e = n / this.density;
          t = a / this.density;
          i.push(e * this.boxWidth, Math.random() * this.boxHeight, t * this.boxWidth);
          if (n % 3 == 0 && a % 3 == 0) {
            s.push(e * this.boxWidth, Math.random() * this.boxHeight, t * this.boxWidth);
          }
        }
      }
      this.halfGeo = new r.g();
      this.halfGeo.setAttribute("position", new r.o(s, 3));
      this.fullGeo = new r.g();
      this.fullGeo.setAttribute("position", new r.o(i, 3));
      this.points = new r.K(this.halfGeo, Ka);
      this.points.position.x -= this.boxWidthHalf;
      this.points.position.y -= this.boxHeight / 2;
      this.points.position.z -= this.boxWidthHalf;
      this.container.add(this.points);
      Js.addListener(this.onFirstPersonBound);
    }
    destroy() {
      Js.removeListener(this.onFirstPersonBound);
    }
    onFirstPerson(e) {
      Ka.userData.minDist.value = e ? 0.85 : 0;
    }
    update() {
      if (this.points.visible) {
        if (Xs.parent) {
          this.tVec.copy(Xs.parent.position);
        } else {
          this.tVec.copy(Xs.position);
        }
        Xs.getWorldDirection(this.camFwd);
        this.camFwd.y = 0;
        Xs.fwd.copy(this.camFwd).normalize();
        this.tVec.add(Xs.fwd.multiplyScalar(this.boxWidthHalf));
        this.container.position.copy(this.tVec);
        Ka.userData.time.value = oe.appTime;
        Ka.userData.offset.value.copy(this.container.position);
        Ka.userData.headlightOn.value = Ae.headlights;
        Ka.userData.headlightDir.value.copy(Ae.fwd).negate();
        Ka.userData.headlightPos.value.copy(Ae.frontAxlePosition);
        Ka.uniformsNeedUpdate = true;
      }
    }
    onWeatherCycleChanged(e) {
      this.weatherDisabled = e;
      this.points.visible = this.points.visible && !this.weatherDisabled;
    }
    setWeather(e) {
      if (e) {
        this.points.visible = true;
        if (e.half) {
          this.points.geometry = this.halfGeo;
        } else {
          this.points.geometry = this.fullGeo;
        }
        Ka.userData.speed.value = e.speed || 1.25;
        Ka.userData.snowCol.value.setHex(e.colour);
        Ka.uniformsNeedUpdate = true;
      } else {
        this.points.visible = false;
      }
    }
  };
  const $a = {};
  const eo = Math.PI * 2;
  var to = class extends ui {
    constructor(...e) {
      super(...e);
      this.gradients = [];
      this.heightOffset = 150;
      this.heightInitial = 1;
      this.resolution = 2;
      this.depth = 3;
      this.upscale = 5;
      this.cache = {};
      this.cacheAccess = {};
      this.cacheCount = 0;
      this.maxCached = 12;
      this.cellScaleMetres = 1500;
      this.cellScaleWorld = 1500;
      this.squared = false;
      this.compound = false;
      this.useQuick = false;
      this.resolutions = [];
      this.smooth = false;
      let t = e[1] || {};
      this.seed = e[0] || "foliage";
      this.heightScale = t.heightScale || 1;
      this.heightInitial = "heightInitial" in t ? t.heightInitial : 1;
      this.resolution = t.resolution || 5;
      this.depth = t.depth || 3;
      this.upscale = t.upscale || 3;
      this.heightOffset = t.heightOffset || 0;
      this.upscaleFactor = t.upscaleFactor || 2;
      this.squared = t.squared || false;
      this.squareLayers = t.squareLayers || this.depth;
      this.compound = t.compound || false;
      this.threshold = t.threshold || 0.7;
      this.threshold2 = t.threshold2 || 0.8;
      this.threshold3 = t.threshold3 || 0.9;
      this.smooth = !!t.smooth;
      this.gap1 = this.threshold2 - this.threshold;
      this.gap2 = this.threshold3 - this.threshold2;
      this.gap3 = 1 - this.threshold3;
      if (t.resolutions != null) {
        this.resolutions = t.resolutions;
        this.resolution = this.resolutions[0];
        this.depth = this.resolutions.length;
      } else {
        this.resolutions = [this.resolution];
        for (let e = 0; e < this.depth - 1; e++) {
          this.resolutions.push(this.calculateNextDepthResolution(this.resolutions[e], e));
        }
      }
      this.cellScaleWorld = this.cellScaleMetres;
    }
    generateCell(e, t) {
      let i;
      let s;
      let n;
      let a;
      let o = new window.alea(this.seed + e + t);
      let r = this.resolution;
      let h = [];
      let l = [];
      for (i = 0; i < this.depth; i++) {
        l = [];
        s = 0;
        for (; s < r; s++) {
          l.push([]);
          n = 0;
          for (; n < r; n++) {
            a = o() * eo;
            l[s].push({
              x: Math.cos(a),
              y: Math.sin(a)
            });
          }
        }
        h.push(l);
        r = this.getNextDepthResolution(r, i);
      }
      return h;
    }
    calculateNextDepthResolution(e, t) {
      return Math.round(e * this.upscaleFactor);
    }
    getNextDepthResolution(e, t) {
      return this.resolutions[t + 1];
    }
    dotGridGradient(e, t, i, s, n) {
      this.grad = e[t][i];
      return (s - t) * this.grad.x + (n - i) * this.grad.y;
    }
    sharpLerp(e, t, i) {
      return (t - e) * i + e;
    }
    smoothLerp(e, t, i) {
      return (t - e) * (3 - i * 2) * i * i + e;
    }
    smootherLerp(e, t, i) {
      return (i * (i * 6 - 15) + 10) * i * i * i * (t - e) + e;
    }
    getXZ(e, t, i) {
      $a.d = 0;
      $a.h = 0;
      $a.sq = this.resolution;
      $a.sqb = $a.sq - 1;
      $a.wx = e / this.cellScaleWorld;
      $a.wz = t / this.cellScaleWorld;
      $a.ox = Math.floor($a.wx);
      $a.oz = Math.floor($a.wz);
      $a.px = $a.wx - $a.ox;
      $a.pz = $a.wz - $a.oz;
      $a.cell = this.getCell($a.ox, $a.oz);
      i = i || this.depth;
      $a.depth = 0;
      $a.h = this.heightInitial;
      $a.heightFactor = 1;
      $a.ch = 0;
      for ($a.layer of $a.cell) {
        if ($a.depth == i) {
          break;
        }
        $a.sx = $a.px * $a.sq;
        $a.sz = $a.pz * $a.sq;
        $a.ix = Math.floor($a.sx);
        $a.ix1 = $a.ix + 1;
        $a.iz = Math.floor($a.sz);
        $a.iz1 = $a.iz + 1;
        $a.qx = $a.sx - $a.ix;
        $a.qz = $a.sz - $a.iz;
        $a.n0 = this.dotGridGradient($a.layer, $a.ix, $a.iz, $a.sx, $a.sz);
        if ($a.ix1 < $a.sq) {
          $a.n1 = this.dotGridGradient($a.layer, $a.ix1, $a.iz, $a.sx, $a.sz);
        } else {
          $a.n1 = this.dotGridGradient(this.getCell($a.ox + 1, $a.oz)[$a.depth], 0, $a.iz, $a.sx - $a.sq, $a.sz);
        }
        $a.int0 = this.sharpLerp($a.n0, $a.n1, $a.qx);
        if ($a.iz1 < $a.sq) {
          $a.n0 = this.dotGridGradient($a.layer, $a.ix, $a.iz1, $a.sx, $a.sz);
          if ($a.ix1 < $a.sq) {
            $a.n1 = this.dotGridGradient($a.layer, $a.ix1, $a.iz1, $a.sx, $a.sz);
          } else {
            $a.n1 = this.dotGridGradient(this.getCell($a.ox + 1, $a.oz)[$a.depth], 0, $a.iz1, $a.sx - $a.sq, $a.sz);
          }
        } else {
          $a.n0 = this.dotGridGradient(this.getCell($a.ox, $a.oz + 1)[$a.depth], $a.ix, 0, $a.sx, $a.sz - $a.sq);
          if ($a.ix1 < $a.sq) {
            $a.n1 = this.dotGridGradient(this.getCell($a.ox, $a.oz + 1)[$a.depth], $a.ix1, 0, $a.sx, $a.sz - $a.sq);
          } else {
            $a.n1 = this.dotGridGradient(this.getCell($a.ox + 1, $a.oz + 1)[$a.depth], 0, 0, $a.sx - $a.sq, $a.sz - $a.sq);
          }
        }
        $a.int1 = this.sharpLerp($a.n0, $a.n1, $a.qx);
        $a.heightFactor = 1 / ($a.depth + 1);
        $a.h += this.sharpLerp($a.int0, $a.int1, $a.qz) * $a.heightFactor;
        $a.sq = this.getNextDepthResolution($a.sq, $a.depth);
        $a.depth++;
      }
      if (this.squared) {
        if ($a.h < 0) {
          $a.h *= -$a.h * (1 + $a.h) * 4;
        } else {
          $a.h *= $a.h * (1 - $a.h) * 4;
        }
      }
      $a.h = $a.h * this.heightScale + this.heightOffset;
      if (this.smooth) {
        if ($a.h > this.threshold) {
          if ($a.h > this.threshold3) {
            return 2 + ($a.h - this.threshold3) / this.gap3;
          } else if ($a.h > this.threshold2) {
            return 1 + ($a.h - this.threshold2) / this.gap2;
          } else {
            return ($a.h - this.threshold) / this.gap1;
          }
        } else {
          $a.h;
          return 0;
        }
      } else if ($a.h > this.threshold) {
        if ($a.h > this.threshold3) {
          return 3;
        } else if ($a.h > this.threshold2) {
          return 2;
        } else {
          return 1;
        }
      } else {
        return 0;
      }
    }
    getXZLayer(e, t, i) {
      $a.d = 0;
      $a.h = 0;
      $a.sq = this.resolution;
      $a.sqb = $a.sq - 1;
      $a.wx = e / this.cellScaleWorld;
      $a.wz = t / this.cellScaleWorld;
      $a.ox = Math.floor($a.wx);
      $a.oz = Math.floor($a.wz);
      $a.px = $a.wx - $a.ox;
      $a.pz = $a.wz - $a.oz;
      $a.cell = this.getCell($a.ox, $a.oz);
      $a.depth = 0;
      $a.h = this.heightInitial;
      $a.heightFactor = 1;
      $a.ch = 0;
      for ($a.layer of $a.cell) {
        if ($a.depth < i) {
          $a.sq = this.getNextDepthResolution($a.sq, $a.depth);
          $a.depth++;
        } else {
          if ($a.depth == this.depth || $a.depth > i) {
            break;
          }
          $a.sx = $a.px * $a.sq;
          $a.sz = $a.pz * $a.sq;
          $a.ix = Math.floor($a.sx);
          $a.ix1 = $a.ix + 1;
          $a.iz = Math.floor($a.sz);
          $a.iz1 = $a.iz + 1;
          $a.qx = $a.sx - $a.ix;
          $a.qz = $a.sz - $a.iz;
          $a.n0 = this.dotGridGradient($a.layer, $a.ix, $a.iz, $a.sx, $a.sz);
          if ($a.ix1 < $a.sq) {
            $a.n1 = this.dotGridGradient($a.layer, $a.ix1, $a.iz, $a.sx, $a.sz);
          } else {
            $a.n1 = this.dotGridGradient(this.getCell($a.ox + 1, $a.oz)[$a.depth], 0, $a.iz, $a.sx - $a.sq, $a.sz);
          }
          $a.int0 = this.smootherLerp($a.n0, $a.n1, $a.qx);
          if ($a.iz1 < $a.sq) {
            $a.n0 = this.dotGridGradient($a.layer, $a.ix, $a.iz1, $a.sx, $a.sz);
            if ($a.ix1 < $a.sq) {
              $a.n1 = this.dotGridGradient($a.layer, $a.ix1, $a.iz1, $a.sx, $a.sz);
            } else {
              $a.n1 = this.dotGridGradient(this.getCell($a.ox + 1, $a.oz)[$a.depth], 0, $a.iz1, $a.sx - $a.sq, $a.sz);
            }
          } else {
            $a.n0 = this.dotGridGradient(this.getCell($a.ox, $a.oz + 1)[$a.depth], $a.ix, 0, $a.sx, $a.sz - $a.sq);
            if ($a.ix1 < $a.sq) {
              $a.n1 = this.dotGridGradient(this.getCell($a.ox, $a.oz + 1)[$a.depth], $a.ix1, 0, $a.sx, $a.sz - $a.sq);
            } else {
              $a.n1 = this.dotGridGradient(this.getCell($a.ox + 1, $a.oz + 1)[$a.depth], 0, 0, $a.sx - $a.sq, $a.sz - $a.sq);
            }
          }
          $a.int1 = this.smootherLerp($a.n0, $a.n1, $a.qx);
          $a.heightFactor = this.resolution / $a.sq;
          if (this.compound) {
            $a.heightFactor *= $a.h;
          }
          $a.h += this.smootherLerp($a.int0, $a.int1, $a.qz) * $a.heightFactor;
          $a.sq = this.getNextDepthResolution($a.sq, $a.depth);
          $a.depth++;
        }
      }
      if (this.squared) {
        $a.h *= $a.h;
      }
      $a.h += $a.ch;
      return $a.h * this.heightScale + this.heightOffset;
    }
    smootherLerpW(e) {
      return (e * (e * 6 - 15) + 10) * e * e * e * -1 + 1;
    }
    sharpLerpW(e) {
      return 1 - e;
    }
    smoothLerpW(e) {
      return (3 - e * 2) * -1 * e * e + 1;
    }
  };
  const io = {
    layer: 0,
    d: 0,
    h: 0,
    sq: 0,
    sqb: 0,
    wx: 0,
    wz: 0,
    ox: 0,
    oz: 0,
    px: 0,
    pz: 0,
    cell: null,
    ix: 0,
    iz: 0,
    depth: 0
  };
  const so = {
    ...io
  };
  var no = class extends ui {
    constructor(...e) {
      super(...e);
      this.resolution = 5;
      this.depth = 3;
      this.upscale = 2;
      this.heightScale = 1;
      this.heightOffset = 0;
      this.upscaleType = 0;
      this.controls = [];
      this.cache = {};
      this.cacheAccess = {};
      this.cacheCount = 0;
      this.maxCached = 9;
      this.qCache = {};
      this.smoothingFunc = () => {};
      this.useQuick = false;
      let t = e[1] || {};
      if (t.heightScale !== null) {
        this.heightScale = t.heightScale;
      }
      if (t.resolution !== null) {
        this.resolution = t.resolution;
      }
      this.seed = e[0] || gi;
      this.depth = t.depth || 3;
      this.radiusType = t.radiusType == null ? 1 : t.radiusType;
      this.upscale = t.upscale || 2;
      this.upscaleType = t.upscaleType == null ? 0 : t.upscaleType;
      this.upscaleFactor = t.upscaleFactor == null ? 2 : t.upscaleFactor;
      this.threshold = t.threshold;
      this.threshold2 = t.threshold2;
      this.threshold3 = t.threshold3;
      this.squared = t.squared || false;
      this.compound = t.compound || false;
      this.depthHeightFactor = t.depthHeightFactor || 1;
      this.smoothLerpIndex = t.smoothLerp == null ? 2 : t.smoothLerp;
      switch (this.smoothLerpIndex) {
        case 2:
          this.smoothingFunc = this.smootherLerp;
          break;
        case 1:
          this.smoothingFunc = this.smoothLerp;
          break;
        case 0:
        default:
          this.smoothingFunc = this.sharpLerp;
      }
      if (t.resolutions != null) {
        this.resolutions = t.resolutions;
        this.resolution = this.resolutions[0];
        this.depth = this.resolutions.length;
      } else {
        this.resolutions = [this.resolution];
        for (let e = 0; e < this.depth - 1; e++) {
          this.resolutions.push(this.calculateNextDepthResolution(this.resolutions[e], e));
        }
      }
      this.controls = [];
      this.cellScaleMetres = 1000;
      this.cellScaleWorld = 3000;
      this.heightOffset = t.heightOffset;
    }
    cosLerp(e) {
      return Math.cos(e * 3.1415) + 1;
    }
    sharpLerp(e) {
      return 1 - e;
    }
    smoothLerp(e) {
      return (3 - e * 2) * -1 * e * e + 1;
    }
    smootherLerp(e) {
      return (e * (e * 6 - 15) + 10) * e * e * e * -1 + 1;
    }
    sharpLerpAB(e, t, i) {
      return (t - e) * i + e;
    }
    smootherLerpAB(e, t, i) {
      return (i * (i * 6 - 15) + 10) * i * i * i * (t - e) + e;
    }
    lerpHeight(e, t, i, s) {
      if ((e = (s.x - t) * (s.x - t) + (s.z - i) * (s.z - i)) < s.r2) {
        return this.sharpLerp(e / s.r2) * s.y;
      } else {
        return 0;
      }
    }
    clearCache() {
      if (this.cacheCount <= this.maxCached) {
        return;
      }
      let e;
      let t;
      for (e in this.cache) {
        for (t in this.cache[e]) {
          if (this.cacheAccess[e][t]) {
            this.cacheAccess[e][t] = false;
          } else {
            delete this.cache[e][t];
            delete this.cacheAccess[e][t];
            this.cacheCount--;
            if (this.cacheCount <= this.maxCached) {
              break;
            }
          }
        }
        if (this.cacheCount <= this.maxCached) {
          break;
        }
      }
    }
    cacheCell(e, t) {
      let i;
      this.cacheCount++;
      this.clearCache();
      let s = [];
      let n = 1;
      let a = new window.alea(this.seed + e + t);
      let o = this.resolution;
      let r = [];
      let h = this.depthHeightFactor;
      for (i = 0; i < this.depth; i++) {
        let e;
        let t;
        let l;
        let d;
        let c;
        o = this.resolutions[i];
        n = this.resolution / o * h;
        h *= this.depthHeightFactor;
        r = [];
        c = 1 / o;
        t = 0;
        for (; t < o; t++) {
          e = [];
          l = 0;
          for (; l < o; l++) {
            d = a() * 2 - 1;
            if (this.squared) {
              d *= d < 0 ? -d * (1 + d) * 4 : d * (1 - d) * 4;
            }
            d *= n;
            e.push({
              x: (t + 0.5) / o,
              y: d * this.heightScale,
              z: (l + 0.5) / o,
              r: c,
              r2: c * c
            });
          }
          r.push(e);
        }
        s.push(r);
      }
      if (!(e in this.cache)) {
        this.cache[e] = {};
      }
      this.cache[e][t] = s;
    }
    calculateNextDepthResolution(e, t) {
      switch (this.upscaleType) {
        case 5:
          let i;
          let s = this.resolution;
          let n = this.resolution;
          for (let e = 0; e < t + 1; e++) {
            i = s + n;
            n = s;
            s = i;
          }
          return i;
        case 4:
          return e * this.upscaleFactor + (t + 1);
        case 3:
          return Math.round(e * this.upscaleFactor);
        case 2:
          return Math.pow(this.resolution, t + 2);
        case 1:
          return this.resolution + Math.pow(this.upscale, t + 1);
        case 0:
        default:
          return e + this.upscale * (t + 1);
      }
    }
    getNextDepthResolution(e, t) {
      return this.resolutions[t + 1];
    }
    getResolution(e, t) {
      return this.resolutions[t];
    }
    getNode(e, t, i, s) {}
    getCell(e, t) {
      if (!(e in this.cacheAccess)) {
        this.cacheAccess[e] = {};
      }
      this.cacheAccess[e][t] = true;
      if (!this.cache[e] || !this.cache[e][t]) {
        this.cacheCell(e, t);
      }
      if (!(e in this.cacheAccess)) {
        this.cacheAccess[e] = {};
      }
      this.cacheAccess[e][t] = true;
      return this.cache[e][t];
    }
    getQuickCell(e, t) {
      if (!this.cache[e] || !this.cache[e][t]) {
        this.cacheCell(e, t);
      }
      if (!(e in this.cacheAccess)) {
        this.cacheAccess[e] = {};
      }
      this.cacheAccess[e][t] = true;
      if (!this.qCache[e] || !this.qCache[e][t]) {
        this.quickCache(e, t, this.cache[e][t][this.depth - 1]);
      }
      return this.qCache[e][t];
    }
    quickCache(e, t, i) {
      if (e in this.qCache) {
        if (t in this.qCache[e]) {
          return;
        }
      } else {
        this.qCache[e] = {};
      }
      let s = [];
      this.useQuick = false;
      for (let n of i) {
        let i = [];
        for (let s of n) {
          i.push({
            x: s.x,
            y: this.getXZ((e + s.x) * this.cellScaleWorld, (t + s.z) * this.cellScaleWorld),
            z: s.z,
            r: s.r,
            r2: s.r2
          });
        }
        s.push(i);
      }
      this.useQuick = true;
      this.qCache[e][t] = s;
    }
    getXZQuick(e, t) {
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      so.d = 0;
      so.h = 0;
      so.wx = e / this.cellScaleWorld;
      so.wz = t / this.cellScaleWorld;
      so.ox = Math.floor(so.wx);
      so.oz = Math.floor(so.wz);
      so.px = so.wx - so.ox;
      so.pz = so.wz - so.oz;
      so.layer = this.getQuickCell(so.ox, so.oz);
      so.sq = this.getResolution(this.resolution, this.depth - 1);
      so.sqb = so.sq - 1;
      so.ssq = so.sq;
      so.ssqb = so.sqb;
      i = so.px * so.sq - 0.5;
      so.ix = Math.floor(so.px * so.sq - 0.5);
      s = so.pz * so.sq - 0.5;
      so.iz = Math.floor(so.pz * so.sq - 0.5);
      i -= so.ix;
      s -= so.iz;
      if (so.ix >= 0) {
        n = so.iz >= 0 ? so.layer[so.ix][so.iz].y : this.getQuickCell(so.ox, so.oz - 1)[so.ix][so.sqb].y;
        a = so.iz < so.ssqb ? so.layer[so.ix][so.iz + 1].y : this.getQuickCell(so.ox, so.oz + 1)[so.ix][0].y;
      } else {
        n = so.iz >= 0 ? this.getQuickCell(so.ox - 1, so.oz)[so.sqb][so.iz].y : this.getQuickCell(so.ox - 1, so.oz - 1)[so.sqb][so.sqb].y;
        a = so.iz < so.ssqb ? this.getQuickCell(so.ox - 1, so.oz)[so.sqb][so.iz + 1].y : this.getQuickCell(so.ox - 1, so.oz + 1)[so.sqb][0].y;
      }
      if (so.ix < so.ssqb) {
        o = so.iz >= 0 ? so.layer[so.ix + 1][so.iz].y : this.getQuickCell(so.ox, so.oz - 1)[so.ix + 1][so.sqb].y;
        r = so.iz < so.ssqb ? so.layer[so.ix + 1][so.iz + 1].y : this.getQuickCell(so.ox, so.oz + 1)[so.ix + 1][0].y;
      } else {
        o = so.iz >= 0 ? this.getQuickCell(so.ox + 1, so.oz)[0][so.iz].y : this.getQuickCell(so.ox + 1, so.oz - 1)[0][so.sqb].y;
        r = so.iz < so.ssqb ? this.getQuickCell(so.ox + 1, so.oz)[0][so.iz + 1].y : this.getQuickCell(so.ox + 1, so.oz + 1)[0][0].y;
      }
      n = this.sharpLerpAB(n, a, s);
      o = this.sharpLerpAB(o, r, s);
      return this.sharpLerpAB(n, o, i);
    }
    getXZLayer(e, t, i) {
      io.layer = 0;
      io.d = 0;
      io.h = 0;
      io.sq = this.resolution;
      io.sqb = io.sq - 1;
      io.wx = e / this.cellScaleWorld;
      io.wz = t / this.cellScaleWorld;
      io.ox = Math.floor(io.wx);
      io.oz = Math.floor(io.wz);
      io.px = io.wx - io.ox;
      io.pz = io.wz - io.oz;
      io.cell = this.getCell(io.ox, io.oz);
      let s = this.depth;
      io.depth = 0;
      let n = 0;
      for (io.layer of io.cell) {
        if (n++ === i) {
          if (io.depth == s) {
            break;
          }
          io.ix = Math.floor(io.px * io.sq - 0.5);
          io.iz = Math.floor(io.pz * io.sq - 0.5);
          io.th = 0;
          if (io.ix >= 0) {
            if (io.iz >= 0) {
              io.th += this.lerpHeight(io.d, io.px, io.pz, io.layer[io.ix][io.iz]);
            } else {
              io.th += this.lerpHeight(io.d, io.px, io.pz + 1, this.getCell(io.ox, io.oz - 1)[io.depth][io.ix][io.sqb]);
            }
            if (io.iz < io.sqb) {
              io.th += this.lerpHeight(io.d, io.px, io.pz, io.layer[io.ix][io.iz + 1]);
            } else {
              io.th += this.lerpHeight(io.d, io.px, io.pz - 1, this.getCell(io.ox, io.oz + 1)[io.depth][io.ix][0]);
            }
          } else {
            if (io.iz >= 0) {
              io.th += this.lerpHeight(io.d, io.px + 1, io.pz, this.getCell(io.ox - 1, io.oz)[io.depth][io.sqb][io.iz]);
            } else {
              io.th += this.lerpHeight(io.d, io.px + 1, io.pz + 1, this.getCell(io.ox - 1, io.oz - 1)[io.depth][io.sqb][io.sqb]);
            }
            if (io.iz < io.sqb) {
              io.th += this.lerpHeight(io.d, io.px + 1, io.pz, this.getCell(io.ox - 1, io.oz)[io.depth][io.sqb][io.iz + 1]);
            } else {
              io.th += this.lerpHeight(io.d, io.px + 1, io.pz - 1, this.getCell(io.ox - 1, io.oz + 1)[io.depth][io.sqb][0]);
            }
          }
          if (io.ix < io.sqb) {
            if (io.iz >= 0) {
              io.th += this.lerpHeight(io.d, io.px, io.pz, io.layer[io.ix + 1][io.iz]);
            } else {
              io.th += this.lerpHeight(io.d, io.px, io.pz + 1, this.getCell(io.ox, io.oz - 1)[io.depth][io.ix + 1][io.sqb]);
            }
            if (io.iz < io.sqb) {
              io.th += this.lerpHeight(io.d, io.px, io.pz, io.layer[io.ix + 1][io.iz + 1]);
            } else {
              io.th += this.lerpHeight(io.d, io.px, io.pz - 1, this.getCell(io.ox, io.oz + 1)[io.depth][io.ix + 1][0]);
            }
          } else {
            if (io.iz >= 0) {
              io.th += this.lerpHeight(io.d, io.px - 1, io.pz, this.getCell(io.ox + 1, io.oz)[io.depth][0][io.iz]);
            } else {
              io.th += this.lerpHeight(io.d, io.px - 1, io.pz + 1, this.getCell(io.ox + 1, io.oz - 1)[io.depth][0][io.sqb]);
            }
            if (io.iz < io.sqb) {
              io.th += this.lerpHeight(io.d, io.px - 1, io.pz, this.getCell(io.ox + 1, io.oz)[io.depth][0][io.iz + 1]);
            } else {
              io.th += this.lerpHeight(io.d, io.px - 1, io.pz - 1, this.getCell(io.ox + 1, io.oz + 1)[io.depth][0][0]);
            }
          }
          io.h += io.th;
          io.depth++;
          io.sq = this.resolutions[io.depth];
          io.sqb = io.sq - 1;
        } else {
          io.depth++;
          io.sq = this.resolutions[io.depth];
          io.sqb = io.sq - 1;
        }
      }
      return io.h + this.heightOffset;
    }
    getXZ(e, t, i) {
      io.d = 0;
      io.h = 0;
      io.heightFactor = 1;
      io.sq = this.resolution;
      io.sqb = io.sq - 1;
      io.wx = e / this.cellScaleWorld;
      io.wz = t / this.cellScaleWorld;
      io.ox = Math.floor(io.wx);
      io.oz = Math.floor(io.wz);
      io.px = io.wx - io.ox;
      io.pz = io.wz - io.oz;
      io.cell = this.getCell(io.ox, io.oz);
      i = i || this.depth;
      io.depth = 0;
      for (io.layer of io.cell) {
        if (io.depth == i) {
          break;
        }
        io.ix = Math.floor(io.px * io.sq - 0.5);
        io.iz = Math.floor(io.pz * io.sq - 0.5);
        io.th = 0;
        if (io.ix >= 0) {
          if (io.iz >= 0) {
            io.th += this.lerpHeight(io.d, io.px, io.pz, io.layer[io.ix][io.iz]);
          } else {
            io.th += this.lerpHeight(io.d, io.px, io.pz + 1, this.getCell(io.ox, io.oz - 1)[io.depth][io.ix][io.sqb]);
          }
          if (io.iz < io.sqb) {
            io.th += this.lerpHeight(io.d, io.px, io.pz, io.layer[io.ix][io.iz + 1]);
          } else {
            io.th += this.lerpHeight(io.d, io.px, io.pz - 1, this.getCell(io.ox, io.oz + 1)[io.depth][io.ix][0]);
          }
        } else {
          if (io.iz >= 0) {
            io.th += this.lerpHeight(io.d, io.px + 1, io.pz, this.getCell(io.ox - 1, io.oz)[io.depth][io.sqb][io.iz]);
          } else {
            io.th += this.lerpHeight(io.d, io.px + 1, io.pz + 1, this.getCell(io.ox - 1, io.oz - 1)[io.depth][io.sqb][io.sqb]);
          }
          if (io.iz < io.sqb) {
            io.th += this.lerpHeight(io.d, io.px + 1, io.pz, this.getCell(io.ox - 1, io.oz)[io.depth][io.sqb][io.iz + 1]);
          } else {
            io.th += this.lerpHeight(io.d, io.px + 1, io.pz - 1, this.getCell(io.ox - 1, io.oz + 1)[io.depth][io.sqb][0]);
          }
        }
        if (io.ix < io.sqb) {
          if (io.iz >= 0) {
            io.th += this.lerpHeight(io.d, io.px, io.pz, io.layer[io.ix + 1][io.iz]);
          } else {
            io.th += this.lerpHeight(io.d, io.px, io.pz + 1, this.getCell(io.ox, io.oz - 1)[io.depth][io.ix + 1][io.sqb]);
          }
          if (io.iz < io.sqb) {
            io.th += this.lerpHeight(io.d, io.px, io.pz, io.layer[io.ix + 1][io.iz + 1]);
          } else {
            io.th += this.lerpHeight(io.d, io.px, io.pz - 1, this.getCell(io.ox, io.oz + 1)[io.depth][io.ix + 1][0]);
          }
        } else {
          if (io.iz >= 0) {
            io.th += this.lerpHeight(io.d, io.px - 1, io.pz, this.getCell(io.ox + 1, io.oz)[io.depth][0][io.iz]);
          } else {
            io.th += this.lerpHeight(io.d, io.px - 1, io.pz + 1, this.getCell(io.ox + 1, io.oz - 1)[io.depth][0][io.sqb]);
          }
          if (io.iz < io.sqb) {
            io.th += this.lerpHeight(io.d, io.px - 1, io.pz, this.getCell(io.ox + 1, io.oz)[io.depth][0][io.iz + 1]);
          } else {
            io.th += this.lerpHeight(io.d, io.px - 1, io.pz - 1, this.getCell(io.ox + 1, io.oz + 1)[io.depth][0][0]);
          }
        }
        io.h += io.th;
        io.depth++;
        io.sq = this.resolutions[io.depth];
        io.sqb = io.sq - 1;
      }
      io.h += this.heightOffset;
      if (io.h > this.threshold) {
        if (io.h > this.threshold3) {
          io.th *= io.th;
          if (io.th > 0.11) {
            if (io.th > 0.13) {
              return 2;
            } else {
              return 1;
            }
          } else {
            return 0;
          }
        } else if (io.h > this.threshold2) {
          return 1;
        } else {
          return 2;
        }
      } else {
        return 3;
      }
    }
  };
  var ao = new class {
    constructor() {
      this.lib = {
        trees: {},
        brush: {}
      };
      this.randMaps = {
        trees: [[], [], []],
        brush: []
      };
      this.stagedTiles = {
        trees: {},
        brush: {}
      };
      this.hasTrees = true;
      this.hasGrass = true;
      this.rand = new window.alea(Ze);
      this.rands = [];
      this.randIndex = 0;
      this.farTreeInstancePool = [];
      this.buildLibrary();
      this.buildRandMaps();
      this.buildRands();
    }
    buildMap(e) {
      this.treeMap = new no(Ze, e);
      this.grassMap = new to(Ze, {
        heightScale: 2,
        heightOffset: 0.5,
        heightInitial: 0,
        resolutions: [5],
        threshold: 0.05,
        threshold2: 0.25,
        threshold3: 0.5,
        smooth: true
      });
    }
    buildRandMaps() {
      let e;
      let t;
      let i;
      for (e = 1; e <= 8; e++) {
        for (i = 0; i < this.randMaps.trees.length; i++) {
          let e = [];
          let s = Math.ceil((i + this.rand()) * 1.4);
          let n = 0.05;
          let a = 1 - n * 2;
          for (t = 0; t < s; t++) {
            e.push(n + this.rand() * a, n + this.rand() * a);
          }
          this.randMaps.trees[i].push(e);
        }
      }
    }
    buildRands() {
      for (let e = 0; e < 101; e++) {
        this.rands.push(this.rand());
      }
    }
    getRand() {
      if (this.randIndex >= this.rands.length) {
        this.randIndex = 0;
      }
      return this.rands[this.randIndex++];
    }
    getTreesAt(e, t) {
      this.t = this.treeMap.getXZ(e, t);
      if (this.t) {
        return this.getSeededTreeMap(this.t, (e + t) / 10);
      } else {
        return null;
      }
    }
    getSeededTreeMap(e, t) {
      return this.randMaps.trees[e - 1][t & 7];
    }
    getTreeMap(e) {
      return this.randMaps.trees[e - 1][Math.floor(this.getRand() * 8)];
    }
    buildLibrary() {
      let e = new r.g();
      let t = new Float32Array([-0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5, 0, 0, -0.5]);
      e.setAttribute("position", new r.o(t, 3));
      let i = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
      e.setAttribute("normal", new r.o(i, 3));
      let s = new Float32Array([0, 0, 0, 0.49, 0.5, 0.49, 0.5, 0, 0, 0, 0, 0.49, 0.5, 0.49, 0.5, 0]);
      e.setAttribute("uv", new r.o(s, 2));
      e.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
      this.baseGeo = e;
      let n = e.clone();
      n.scale(8, 8, 8);
      this.lib.trees.far = {
        geo: n,
        mat: Gs[0]
      };
      let a = e.clone();
      let o = new Float32Array([0, 0, 0, 0.49, 0.25, 0.49, 0.25, 0, 0.25, 0, 0.25, 0.49, 0.5, 0.49, 0.5, 0]);
      a.setAttribute("uv", new r.o(o, 2));
      let h = a.clone();
      h.scale(8, 8, 8);
      this.lib.trees.near = {
        geo: h,
        mat: Gs[1]
      };
      let l = e.clone();
      l.scale(1.6, 1.6, 1.6);
      this.lib.brush.grass = {
        geo: l,
        mat: Es[0]
      };
      let d = a.clone();
      d.scale(1.6, 1.6, 1.6);
      this.lib.brush.bush = {
        geo: d,
        mat: Es[1]
      };
    }
    getGrassInstance(e) {
      let t = new r.u(this.lib.brush.grass.geo.clone(), this.lib.brush.grass.mat, e);
      t.matrixAutoUpdate = false;
      t.geometry.setAttribute("variant", new r.t(new Float32Array(e), 1));
      t.instanceVariant = t.geometry.attributes.variant;
      t.instanceVariant.setUsage(r.l);
      t.geometry.setAttribute("shadow", new r.t(new Float32Array(e), 1));
      t.instanceShadow = t.geometry.attributes.shadow;
      t.instanceShadow.setUsage(r.l);
      t.position.y = -0.1;
      t.instanceMatrix.setUsage(r.l);
      return t;
    }
    getBushInstance(e) {
      let t = new r.u(this.lib.brush.bush.geo.clone(), this.lib.brush.bush.mat, e);
      t.matrixAutoUpdate = false;
      t.geometry.setAttribute("variant", new r.t(new Float32Array(e), 1));
      t.instanceVariant = t.geometry.attributes.variant;
      t.instanceVariant.setUsage(r.l);
      t.geometry.setAttribute("shadow", new r.t(new Float32Array(e), 1));
      t.instanceShadow = t.geometry.attributes.shadow;
      t.instanceShadow.setUsage(r.l);
      t.position.y = -0.1;
      t.instanceMatrix.setUsage(r.l);
      return t;
    }
    prepareTreeInstance(e, t, i = true) {
      e.geometry.setAttribute("variant", new r.t(new Float32Array(t), 1));
      e.instanceVariant = e.geometry.attributes.variant;
      e.instanceVariant.setUsage(r.l);
      if (i) {
        e.geometry.setAttribute("shadow", new r.t(new Float32Array(t), 1));
        e.instanceShadow = e.geometry.attributes.shadow;
        e.instanceShadow.setUsage(r.l);
      }
      e.position.y = -0.5;
      e.instanceMatrix.setUsage(r.l);
    }
    getNearTreeDetailInstance(e) {
      let t = new r.u(this.lib.trees.detail.geo.clone(), this.lib.trees.detail.mat, e);
      t.matrixAutoUpdate = false;
      t.frustumCulled = true;
      this.prepareTreeInstance(t, e, false);
      return t;
    }
    getNearTreeInstance(e) {
      let t = new r.u(this.lib.trees.near.geo.clone(), this.lib.trees.near.mat, e);
      t.matrixAutoUpdate = false;
      this.prepareTreeInstance(t, e, false);
      return t;
    }
    returnFarTreeInstance(e) {
      e.visible = false;
      e.count = 0;
      this.farTreeInstancePool.push(e);
    }
    getFarTreeInstance(e) {
      if (this.farTreeInstancePool.length) {
        return this.farTreeInstancePool.pop();
      }
      let t = new r.u(this.lib.trees.far.geo.clone(), this.lib.trees.far.mat, e);
      t.matrixAutoUpdate = false;
      t.frustumCulled = true;
      this.prepareTreeInstance(t, e, false);
      return t;
    }
  }();
  const oo = new r.A();
  class ro {
    constructor() {
      this.initNodeIndex = 0;
      this.retireNodeIndex = -1;
      this.showNodeIndex = 0;
    }
  }
  var ho = class {
    constructor(e, t, i = 50, s = null) {
      this.lodInstances = [[], []];
      this.stagedInstances = [[], []];
      this.activeInstances = [[], []];
      this.currentInstances = [];
      this.minRenderDist = 50;
      this.maxInstanceRange = 50;
      this.debug = false;
      this.skipLod = null;
      this.instanceCounter = 0;
      this.container = new r.G();
      this.instanceType = e;
      this.skipLod = s;
      this.instanceCount = t;
      this.minRenderDist = i;
      this.maxInstanceRange = i;
    }
    revert(e, t) {
      this.instanceCount = e || this.instanceCount;
      this.minRenderDist = t || this.minRenderDist;
      this.maxInstanceRange = this.minRenderDist;
      this.destroy();
      this.lodInstances[0].length = 0;
      this.lodInstances[1].length = 0;
      this.stagedInstances[0].length = 0;
      this.stagedInstances[1].length = 0;
      this.activeInstances[0].length = 0;
      this.activeInstances[1].length = 0;
      this.initialise();
    }
    reset() {
      for (let e of this.currentInstances) {
        if (e != null) {
          e.index = 0;
          e.showNodeIndex = 0;
          e.retireNodeIndex = 0;
          e.initNodeIndex = 0;
          e.mesh.count = 0;
          e.mesh.visible = false;
        }
      }
      this.lodInstances[0].length = 0;
      this.lodInstances[1].length = 0;
      this.stagedInstances[0].length = 0;
      this.stagedInstances[1].length = 0;
      this.activeInstances[0].length = 0;
      this.activeInstances[1].length = 0;
    }
    destroy() {
      this.container.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
        }
      });
      this.container.clear();
    }
    initialise() {
      if (this.skipLod !== 0) {
        hn["instance-" + this.instanceType.typeName + "-0"] = 1;
        this.currentInstances[0] = this.getInstance(si.head.p);
      }
      if (this.skipLod !== 1) {
        hn["instance-" + this.instanceType.typeName + "-1"] = 1;
        this.currentInstances[1] = this.getInstance(si.head.p);
      }
    }
    initInstance(e) {}
    getInstance(e = null) {
      let t = new this.instanceType();
      t.mesh.matrixAutoUpdate = false;
      if (e) {
        t.mesh.position.copy(e);
        t.mesh.updateMatrix();
      }
      t.mesh.visible = false;
      t.iid = this.instanceCounter++;
      this.container.add(t.mesh);
      return t;
    }
    addInstance(e, t, i, s, n, a = null, o = 0) {
      let r = this.currentInstances[e];
      if (r.index == 0) {
        this.stageInstance(e, r, s, n);
      } else {
        r.retireNodeIndex = s + 3;
      }
      oo.makeTranslation(-r.mesh.position.x, -r.mesh.position.y, -r.mesh.position.z);
      t.premultiply(oo);
      r.mesh.setMatrixAt(r.index, t);
      r.index++;
      if (r.index >= this.instanceCount) {
        this.cycleInstances(e);
      }
    }
    stageInstance(e, t, i, s) {
      t.initNodeIndex = i;
      t.showNodeIndex = i - this.minRenderDist;
      t.retireNodeIndex = i + this.maxInstanceRange + 3;
      t.mesh.position.copy(s);
      t.mesh.updateMatrix();
      this.stagedInstances[e].push(t);
    }
    updateInstanceState(e) {
      e.mesh.instanceMatrix.needsUpdate = true;
      e.mesh.count = Math.min(this.instanceCount, Math.max(0, e.index));
    }
    updateCurrentInstance(e) {
      let t = this.currentInstances[e];
      if (si.vehicleIndex >= t.showNodeIndex) {
        this.updateInstanceState(t);
      }
    }
    initialiseVisible() {
      let e;
      let t;
      do {
        e = this.stagedInstances[0].length;
        t = this.stagedInstances[1].length;
        this.updateVisible();
      } while (e != this.stagedInstances[0].length || t !== this.stagedInstances[1].length);
    }
    updateVisible() {
      if (this.skipLod !== 0) {
        this.t = this.stagedInstances[0];
        if (this.t.length && si.vehicleIndex >= this.t[0].showNodeIndex) {
          this.updateInstanceState(this.t[0]);
          this.t[0].mesh.visible = true;
          this.activeInstances[0].push(this.t.shift());
        }
        this.t = this.activeInstances[0];
        if (this.t.length && this.t[0].retireNodeIndex <= si.vehicleIndex) {
          this.t[0].mesh.visible = false;
          this.lodInstances[0].push(this.activeInstances[0].shift());
        }
        if (this.currentInstances[0].index && si.vehicleIndex >= this.currentInstances[0].initNodeIndex) {
          this.cycleInstances(0);
        }
        hn["instance-" + this.instanceType.typeName + "-0"] = this.activeInstances[0].length + "(" + this.stagedInstances[0].length + ")";
      }
      if (this.skipLod !== 1) {
        this.t = this.stagedInstances[1];
        if (this.t.length && si.vehicleIndex >= this.t[0].showNodeIndex) {
          this.updateInstanceState(this.t[0]);
          this.t[0].mesh.visible = true;
          this.activeInstances[1].push(this.t.shift());
        }
        this.t = this.activeInstances[1];
        if (this.t.length && this.t[0].retireNodeIndex <= si.vehicleIndex) {
          this.t[0].mesh.visible = false;
          this.lodInstances[1].push(this.activeInstances[1].shift());
        }
        if (this.currentInstances[1].index && si.vehicleIndex >= this.currentInstances[1].initNodeIndex) {
          this.cycleInstances(1);
        }
        hn["instance-" + this.instanceType.typeName + "-1"] = this.activeInstances[1].length + "(" + this.stagedInstances[1].length + ")";
      }
    }
    cycleInstances(e) {
      let t = this.currentInstances[e];
      if (t.mesh.count != t.index) {
        this.updateInstanceState(t);
      }
      if (this.lodInstances[e].length) {
        t = this.lodInstances[e].pop();
      } else {
        t = this.getInstance();
        hn["instance-" + this.instanceType.typeName + "-" + e] = this.activeInstances[e].length + "(" + (this.stagedInstances[e].length + 1) + ")";
      }
      t.index = 0;
      t.mesh.count = 0;
      t.mesh.visible = false;
      this.currentInstances[e] = t;
    }
  };
  const lo = new r.A();
  var co = class extends ho {
    addInstance(e, t, i, s, n, a = null, o = null) {
      this.temp = this.currentInstances[e];
      if (this.temp.index == 0) {
        this.stageInstance(e, this.temp, s, n);
      } else if (s > this.temp.retireNodeIndex) {
        this.temp.retireNodeIndex = s;
      }
      lo.makeTranslation(-this.temp.mesh.position.x, -this.temp.mesh.position.y, -this.temp.mesh.position.z);
      t.premultiply(lo);
      this.temp.mesh.setMatrixAt(this.temp.index, t);
      this.temp.mesh.instanceVariant.array[this.temp.index] = i;
      if (o !== null) {
        this.temp.mesh.instanceShadow.array[this.temp.index] = o;
      }
      this.temp.index++;
      if (this.temp.index >= this.instanceCount) {
        this.cycleInstances(e, s, n);
      }
    }
    updateInstanceState(e) {
      e.mesh.instanceMatrix.needsUpdate = true;
      e.mesh.instanceVariant.needsUpdate = true;
      if (e.mesh.instanceShadow) {
        e.mesh.instanceShadow.needsUpdate = true;
      }
      e.mesh.count = Math.min(this.instanceCount, Math.max(0, e.index));
    }
    updateCurrentInstance(e) {
      let t = this.currentInstances[e];
      if (si.vehicleIndex >= t.showNodeIndex && t.mesh.count < t.index) {
        this.updateInstanceState(t);
      }
    }
    cycleInstances(e) {
      let t = this.currentInstances[e];
      t.retireNodeIndex += 5;
      if (t.mesh.count != t.index) {
        this.updateInstanceState(t);
      }
      if (this.lodInstances[e].length) {
        t = this.lodInstances[e].pop();
      } else {
        t = this.getInstance();
        hn["instance-" + this.instanceType.typeName + "-" + e] = this.activeInstances[e].length + "(" + this.stagedInstances[e].length + ")";
      }
      t.index = 0;
      t.mesh.count = 0;
      t.mesh.visible = false;
      this.currentInstances[e] = t;
    }
  };
  class po extends ro {
    constructor() {
      super();
      this.index = 0;
      this.mesh = ao.getNearTreeInstance(zs);
      this.retireNodeIndex = -1;
      this.showNodeIndex = 0;
    }
  }
  po.typeName = "trees";
  var uo = new co(po, zs, Ls, 1);
  class go extends ro {
    constructor() {
      super();
      this.index = 0;
      this.mesh = ao.getGrassInstance(Ws);
      this.mesh.receiveShadow = jh.value.detailLodIndex > 0;
      this.retireNodeIndex = -1;
      this.showNodeIndex = 0;
    }
  }
  go.typeName = "grass";
  var mo = new co(go, Ws, Ts);
  class xo extends ro {
    constructor() {
      super();
      this.index = 0;
      this.mesh = ao.getBushInstance(Fs);
      this.mesh.receiveShadow = jh.value.detailLodIndex > 1;
      this.retireNodeIndex = -1;
      this.showNodeIndex = 0;
    }
  }
  xo.typeName = "bush";
  var vo = new co(xo, Fs, Ts, 0);
  const wo = {};
  const fo = new r.G();
  const bo = new Hn(157);
  const Ao = new Hn(157, 1, 0.5);
  const yo = new Hn(103, 6.28);
  const Io = new Hn(101, 4);
  const So = new Hn(101, 0.4);
  const Mo = {};
  class Do extends ri {
    constructor(...e) {
      super(...e);
      this.treeDensity = false;
      this.forceTrees = false;
      this.trees = [];
      this.treeMaskCorners = [];
      this.treeDensity = 0;
      this.renderFoliage = true;
    }
    display(...e) {
      super.display(...e);
      if (this.lod == 1 && this.tileset.mesh.visible) {
        mo.updateCurrentInstance(1);
        vo.updateCurrentInstance(1);
      }
    }
    preInitialise(e) {
      this.forceTrees = e;
      this.trees.length = 0;
      this.renderFoliage = jh.value.detailLodIndex > 0;
      Mo.treeMask = wo[this.farCell.x]?.[this.farCell.z];
      if (!Mo.treeMask) {
        return false;
      }
      Mo.res1 = Dt + 1;
      Mo.treeIndex = this.tileCoords.x * Mo.res1 + this.tileCoords.z;
      this.treeMaskCorners[0] = Mo.treeMask[Mo.treeIndex];
      this.treeMaskCorners[1] = Mo.treeMask[Mo.treeIndex + Mo.res1];
      this.treeMaskCorners[2] = Mo.treeMask[Mo.treeIndex + 1];
      this.treeMaskCorners[3] = Mo.treeMask[Mo.treeIndex + 1 + Mo.res1];
      this.treeDensity = this.treeMaskCorners.reduce((e, t) => e + t, 0) / 4;
      let i = ao.getTreesAt(this.originPos.x, this.originPos.z);
      if (i) {
        let e;
        let t;
        let s;
        for (t = 0; t < i.length; t += 2) {
          s = yo.next();
          e = {
            position: [i[t], i[t + 1]],
            rotation: s,
            type: Math.round(s / 2)
          };
          s = ii(e.position[0] * Tt + this.originPos.x, e.position[1] * Tt + this.originPos.z, this.originNode, false);
          s.e = Ut + Math.abs(s.da);
          if (s.d - (s.w + s.e) > 2 && (!WR_decoC() || WR_nearTreeOk(s.n, s.d - s.w, e.position[0] * Tt + this.originPos.x, e.position[1] * Tt + this.originPos.z))) {
            this.trees.push(e);
          }
        }
      } else if (this.originNode.dswl || this.originNode.dswr) {
        let e = ii(this.originPos.x + 5, this.originPos.z + 5, this.originNode);
        if (e.d < e.w + 4 && (e.s > 0 && this.originNode.dswl || e.s < 0 && this.originNode.dswr) && (!WR_decoC() || WR_nearTreeOk(e.n, e.d - e.w, this.originPos.x + 5, this.originPos.z + 5))) {
          let t = (e.w + 2 - e.d) / 10;
          if (t > 0 && t < 0.2) {
            this.trees.push({
              position: [0.5 - t * this.originNode.n.x * e.s, 0.5 - t * this.originNode.n.z * e.s],
              rotation: t * 15,
              type: Math.floor(t * 12)
            });
          }
        }
      }
      return true;
    }
    postProcessRow(e) {
      this.placeGrassRow(e);
    }
    postProcessCell() {
      if (this.lod == 0 || this.forceTrees) {
        let e;
        let t;
        let i;
        for (let s of this.trees) {
          e = Math.floor(s.position[0] * this.res);
          t = Math.floor(s.position[1] * this.res);
          i = e * this.res1 + t;
          if (this.grads[i] < 0.2 && this.heights[i] > 1) {
            fo.position.set((this.coords.x + s.position[0]) * Tt, this.heights[i] - (0.5 + this.grads[i]), (this.coords.z + s.position[1]) * Tt);
            Mo.tms = (this.treeDensity * 3 - 1) * 0.15 + 1;
            Mo.hb = Mo.tms + (So.next() - 0.2) * Mo.tms;
            fo.scale.set(Mo.hb, Mo.hb, Mo.hb);
            fo.rotation.y = s.rotation;
            fo.updateMatrix();
            uo.addInstance(0, fo.matrix, s.type, this.originIndex, fo.position);
          }
        }
      }
    }
    nearestTreeDist(e, t) {
      let i;
      let s = -1;
      for (let n of this.trees) {
        i = (n.position[0] - e) * (n.position[0] - e) + (n.position[1] - t) * (n.position[1] - t);
        if (i < s || s < 0) {
          s = i;
        }
      }
      return s;
    }
    placeGrassRow(e) {
      for (Mo.j = 0; Mo.j <= this.res; Mo.j++) {
        Mo.ind = e * this.res1 + Mo.j;
        Mo.h = this.heights[Mo.ind];
        Mo.r = this.signedRoadProx[Mo.ind];
        Mo.n = [this.norms[Mo.ind * 3], this.norms[Mo.ind * 3 + 1], this.norms[Mo.ind * 3 + 2]];
        Mo.az = e / this.res;
        Mo.ax = Mo.j / this.res;
        Mo.ma = this.treeMaskCorners[2] * Mo.ax + this.treeMaskCorners[0] * (1 - Mo.ax);
        Mo.mb = this.treeMaskCorners[3] * Mo.ax + this.treeMaskCorners[1] * (1 - Mo.ax);
        Mo.tm = Mo.mb * Mo.az + Mo.ma * (1 - Mo.az);
        if (Mo.r < 2) {
          Mo.tm *= Mo.r / 2;
        }
        this.treeMask[Mo.ind] = this.wrVeg && this.wrVeg[Mo.ind] < 3 ? 0 : Mo.tm;
        if (this.renderFoliage && !(this.wrVeg && this.wrVeg[Mo.ind] === 0) && (Mo.grassProb = Mo.j < this.res1 && Mo.r > 0.2 && Mo.r < 20 ? Mo.h > 2 ? this.grads[Mo.ind] < 0.2 ? 1 : 0.4 - this.grads[Mo.ind] : Mo.h - 1 : 0, Mo.grassProb > bo.next())) {
          if (Mo.r < Ut) {
            Mo.h -= Ut - Mo.r;
          } else {
            Mo.h -= Mo.r / 20;
          }
          fo.position.set((this.coords.x + Mo.az) * Tt + Ao.next(), Mo.h - this.grads[Mo.ind] / 2 + Ao.next() * 0.2, (this.coords.z + Mo.ax) * Tt + Ao.next());
          fo.rotation.y = yo.next();
          Mo.treeProx = this.nearestTreeDist(Mo.az, Mo.ax);
          if (Mo.treeProx < 0) {
            Mo.treeProx = 0;
          } else {
            Mo.treeProx = 0.25 - Math.min(0.25, Mo.treeProx / 0.25);
            if (Mo.r < 4) {
              Mo.treeProx *= Mo.r / 4;
            }
          }
          this.treeMask[Mo.ind] = Math.max(this.treeMask[Mo.ind], Mo.treeProx * 4);
          Mo.treeProx = this.treeMask[Mo.ind] / 2 + Math.abs(this.grads[Mo.ind] / 2);
          Mo.bushProb = this.treeDensity + 0.008;
          if (Mo.bushProb < 0.5 && (this.originNode.dswl || this.originNode.dswr) && Mo.r > 1 && Mo.r < 1.6) {
            Mo.side = -this.originNode.n.z * (this.originPos.z + Mo.az * 10 - this.originNode.p.z) - this.originNode.n.x * (this.originPos.x + Mo.ax * 10 - this.originNode.p.x);
            if (this.originNode.dswl && Mo.side > 0 || this.originNode.dswr && Mo.side < 0) {
              Mo.bushProb += 0.33;
            }
            if (Mo.bushProb > 1) {
              Mo.bushProb = 1;
            }
          }
          if (Mo.r < 0.5 || Mo.r > 4) {
            Mo.bushProb = 0;
          } else if (Mo.r < 1) {
            Mo.bushProb *= (Mo.r - 0.5) * 4;
          } else if (Mo.r < 2) {
            Mo.bushProb *= 2;
          } else if (Mo.r < 4) {
            Mo.bushProb *= 4 - Mo.r;
          }
          Mo.bushProb *= 0.25;
          if (this.lod == 1 && Mo.bushProb > Math.random()) {
            fo.scale.x = fo.scale.y = fo.scale.z = Math.min(Mo.r, 1 + this.treeDensity * So.next());
            fo.rotation.y = yo.next();
            fo.updateMatrix();
            vo.addInstance(1, fo.matrix, Math.floor(Io.next()), this.originIndex, fo.position, Mo.n, Mo.treeProx);
            continue;
          }
          fo.scale.y = 1;
          if (Mo.r > 1) {
            if (Mo.r > 2) {
              fo.scale.y += this.treeDensity * 0.5;
            } else {
              fo.scale.y += (Mo.r - 1) * this.treeDensity * 0.5;
            }
          } else {
            fo.scale.y = Math.max(0.75, Mo.r);
          }
          fo.scale.x = fo.scale.z = fo.scale.y;
          fo.updateMatrix();
          mo.addInstance(this.lod, fo.matrix, Mo.r, this.originIndex, fo.position, Mo.n, Mo.treeProx);
        }
      }
    }
  }
  Do.paved = true;
  var Co = Do;
  const ko = {
    size: 1000,
    nodes: [[0, 0], [200, 0], [400, 0], [600, 0], [750, 0], [1000, 0], [0, 200], [200, 100], [400, 100], [550, 200], [750, 200], [1000, 150], [0, 300], [200, 300], [300, 300], [500, 300], [800, 350], [1000, 350], [0, 500], [150, 500], [300, 450], [500, 450], [600, 450], [800, 450], [1000, 500], [0, 700], [150, 700], [300, 700], [300, 650], [400, 650], [600, 650], [700, 650], [800, 650], [1000, 650], [0, 850], [200, 850], [300, 850], [400, 850], [500, 850], [700, 800], [850, 800], [1000, 800], [0, 1000], [200, 1000], [300, 1000], [500, 1000], [700, 1000], [850, 1000], [1000, 1000]],
    fields: [{
      nodes: [0, 1, 7, 6],
      center: [100, 75],
      radius2: 25625,
      radius: 160.0781059358212,
      walls: [0, 1, 2, 3]
    }, {
      nodes: [1, 2, 8, 7],
      center: [300, 50],
      radius2: 12500,
      walls: [4, 5, 6, 1],
      radius: 111.80339887498948
    }, {
      nodes: [2, 3, 9, 8],
      center: [487.5, 75],
      radius2: 19531.25,
      walls: [7, 8, 9, 5],
      radius: 139.75424859373686
    }, {
      nodes: [3, 4, 10, 9],
      center: [662.5, 100],
      radius2: 22656.25,
      walls: [10, 11, 12, 8],
      radius: 150.5199322349037
    }, {
      nodes: [4, 5, 11, 10],
      center: [875, 87.5],
      radius2: 28281.25,
      walls: [13, 14, 15, 11],
      radius: 168.17030058842138
    }, {
      nodes: [6, 7, 13, 12],
      center: [100, 225],
      radius2: 25625,
      walls: [2, 16, 17, 18],
      radius: 160.0781059358212
    }, {
      nodes: [7, 8, 14, 13],
      center: [275, 200],
      radius2: 25625,
      walls: [6, 19, 20, 16],
      radius: 160.0781059358212
    }, {
      nodes: [8, 9, 15, 14],
      center: [437.5, 225],
      radius2: 24531.25,
      walls: [9, 21, 22, 19],
      radius: 156.62455107677084
    }, {
      nodes: [9, 10, 16, 15],
      center: [650, 262.5],
      radius2: 30156.25,
      walls: [12, 23, 24, 21],
      radius: 173.65554986812256
    }, {
      nodes: [10, 11, 17, 16],
      center: [887.5, 262.5],
      radius2: 25312.5,
      walls: [15, 25, 26, 23],
      radius: 159.0990257669732
    }, {
      nodes: [12, 13, 19, 18],
      center: [87.5, 400],
      radius2: 22656.25,
      walls: [17, 27, 28, 29],
      radius: 150.5199322349037
    }, {
      nodes: [13, 14, 20, 19],
      center: [237.5, 387.5],
      radius2: 20312.5,
      walls: [20, 30, 31, 27],
      radius: 142.52192813739225
    }, {
      nodes: [14, 15, 21, 20],
      center: [400, 375],
      radius2: 15625,
      walls: [22, 32, 33, 30],
      radius: 125
    }, {
      nodes: [15, 16, 23, 22, 21],
      center: [640, 400],
      radius2: 29600,
      walls: [24, 34, 35, 36, 32],
      radius: 172.04650534085255
    }, {
      nodes: [16, 17, 24, 23],
      center: [900, 412.5],
      radius2: 17656.25,
      walls: [26, 37, 38, 34],
      radius: 132.87682265918312
    }, {
      nodes: [18, 19, 26, 25],
      center: [75, 600],
      radius2: 15625,
      walls: [28, 39, 40, 41],
      radius: 125
    }, {
      nodes: [19, 20, 28, 27, 26],
      center: [240, 600],
      radius2: 26100,
      walls: [31, 42, 43, 44, 39],
      radius: 161.55494421403512
    }, {
      nodes: [20, 21, 29, 28],
      center: [375, 550],
      radius2: 25625,
      walls: [33, 45, 46, 42],
      radius: 160.0781059358212
    }, {
      nodes: [21, 22, 30, 29],
      center: [525, 550],
      radius2: 25625,
      walls: [36, 47, 48, 45],
      radius: 160.0781059358212
    }, {
      nodes: [22, 23, 32, 31, 30],
      center: [700, 570],
      radius2: 24400,
      walls: [35, 49, 50, 51, 47],
      radius: 156.20499351813308
    }, {
      nodes: [23, 24, 33, 32],
      center: [900, 562.5],
      radius2: 22656.25,
      walls: [38, 52, 53, 49],
      radius: 150.5199322349037
    }, {
      nodes: [25, 26, 35, 34],
      center: [87.5, 775],
      radius2: 18281.25,
      walls: [40, 54, 55, 56],
      radius: 135.2081728298996
    }, {
      nodes: [26, 27, 36, 35],
      center: [237.5, 775],
      radius2: 13281.25,
      walls: [44, 57, 58, 54],
      radius: 115.2443057161611
    }, {
      nodes: [27, 28, 29, 37, 36],
      center: [340, 740],
      radius2: 15700,
      walls: [43, 46, 59, 60, 57],
      radius: 125.29964086141668
    }, {
      nodes: [29, 30, 38, 37],
      center: [475, 750],
      radius2: 25625,
      walls: [48, 61, 62, 59],
      radius: 160.0781059358212
    }, {
      nodes: [30, 31, 39, 38],
      center: [625, 737.5],
      radius2: 28281.25,
      walls: [51, 63, 64, 61],
      radius: 168.17030058842138
    }, {
      nodes: [31, 32, 40, 39],
      center: [762.5, 725],
      radius2: 13281.25,
      walls: [50, 65, 66, 63],
      radius: 115.2443057161611
    }, {
      nodes: [32, 33, 41, 40],
      center: [912.5, 725],
      radius2: 18281.25,
      walls: [53, 67, 68, 65],
      radius: 135.2081728298996
    }, {
      nodes: [34, 35, 43, 42],
      center: [100, 925],
      radius2: 15625,
      walls: [55, 69, 70, 71],
      radius: 125
    }, {
      nodes: [35, 36, 37, 44, 43],
      center: [280, 910],
      radius2: 18000,
      walls: [58, 60, 72, 73, 69],
      radius: 134.16407864998737
    }, {
      nodes: [37, 38, 45, 44],
      center: [425, 925],
      radius2: 21250,
      walls: [62, 74, 75, 72],
      radius: 145.7737973711325
    }, {
      nodes: [38, 39, 46, 45],
      center: [600, 912.5],
      radius2: 22656.25,
      walls: [64, 76, 77, 74],
      radius: 150.5199322349037
    }, {
      nodes: [39, 40, 47, 46],
      center: [775, 900],
      radius2: 15625,
      walls: [66, 78, 79, 76],
      radius: 125
    }, {
      nodes: [40, 41, 48, 47],
      center: [925, 900],
      radius2: 15625,
      walls: [68, 80, 81, 78],
      radius: 125
    }],
    walls: [[0, 0, 200, 0], [200, 0, 200, 100], [200, 100, 0, 200], [0, 200, 0, 0], [200, 0, 400, 0], [400, 0, 400, 100], [400, 100, 200, 100], [400, 0, 600, 0], [600, 0, 550, 200], [550, 200, 400, 100], [600, 0, 750, 0], [750, 0, 750, 200], [750, 200, 550, 200], [750, 0, 1000, 0], [1000, 0, 1000, 150], [1000, 150, 750, 200], [200, 100, 200, 300], [200, 300, 0, 300], [0, 300, 0, 200], [400, 100, 300, 300], [300, 300, 200, 300], [550, 200, 500, 300], [500, 300, 300, 300], [750, 200, 800, 350], [800, 350, 500, 300], [1000, 150, 1000, 350], [1000, 350, 800, 350], [200, 300, 150, 500], [150, 500, 0, 500], [0, 500, 0, 300], [300, 300, 300, 450], [300, 450, 150, 500], [500, 300, 500, 450], [500, 450, 300, 450], [800, 350, 800, 450], [800, 450, 600, 450], [600, 450, 500, 450], [1000, 350, 1000, 500], [1000, 500, 800, 450], [150, 500, 150, 700], [150, 700, 0, 700], [0, 700, 0, 500], [300, 450, 300, 650], [300, 650, 300, 700], [300, 700, 150, 700], [500, 450, 400, 650], [400, 650, 300, 650], [600, 450, 600, 650], [600, 650, 400, 650], [800, 450, 800, 650], [800, 650, 700, 650], [700, 650, 600, 650], [1000, 500, 1000, 650], [1000, 650, 800, 650], [150, 700, 200, 850], [200, 850, 0, 850], [0, 850, 0, 700], [300, 700, 300, 850], [300, 850, 200, 850], [400, 650, 400, 850], [400, 850, 300, 850], [600, 650, 500, 850], [500, 850, 400, 850], [700, 650, 700, 800], [700, 800, 500, 850], [800, 650, 850, 800], [850, 800, 700, 800], [1000, 650, 1000, 800], [1000, 800, 850, 800], [200, 850, 200, 1000], [200, 1000, 0, 1000], [0, 1000, 0, 850], [400, 850, 300, 1000], [300, 1000, 200, 1000], [500, 850, 500, 1000], [500, 1000, 300, 1000], [700, 800, 700, 1000], [700, 1000, 500, 1000], [850, 800, 850, 1000], [850, 1000, 700, 1000], [1000, 800, 1000, 1000], [1000, 1000, 850, 1000]],
    nodeToFields: [[0], [0, 1], [1, 2], [2, 3], [3, 4], [4], [0, 5], [0, 1, 5, 6], [1, 2, 6, 7], [2, 3, 7, 8], [3, 4, 8, 9], [4, 9], [5, 10], [5, 6, 10, 11], [6, 7, 11, 12], [7, 8, 12, 13], [8, 9, 13, 14], [9, 14], [10, 15], [10, 11, 15, 16], [11, 12, 16, 17], [12, 13, 17, 18], [13, 18, 19], [13, 14, 19, 20], [14, 20], [15, 21], [15, 16, 21, 22], [16, 22, 23], [16, 17, 23], [17, 18, 23, 24], [18, 19, 24, 25], [19, 25, 26], [19, 20, 26, 27], [20, 27], [21, 28], [21, 22, 28, 29], [22, 23, 29], [23, 24, 29, 30], [24, 25, 30, 31], [25, 26, 31, 32], [26, 27, 32, 33], [27, 33], [28], [28, 29], [29, 30], [30, 31], [31, 32], [32, 33], [33]]
  };
  var No = ko;
  let jo = Mt;
  let zo = jo * 2 * 3;
  const Oo = 1.45;
  const Lo = Yt + 1.25;
  const Ro = new Hn(97);
  const To = new r.F({
    map: nt(null),
    side: r.k,
    flatShading: true,
    emissiveIntensity: 0.01
  });
  const Po = {};
  class Go extends r.g {
    constructor() {
      super();
      this.wallMap = [];
      this.curVertIndex = 0;
      this.curIndex = 0;
      let e = jo * 2 * 3;
      this.setIndex(new Float32Array((jo - 1) * 2));
      this.setAttribute("position", new r.o(new Float32Array(e), 3));
      this.attributes.position.setUsage(r.l);
      let t = [];
      let i = 0;
      for (let s = 0; s < e; s += 6) {
        t.push(0, i, 0.45, i);
        i += 2;
      }
      this.setAttribute("uv", new r.o(new Float32Array(t), 2));
      this.attributes.uv.setUsage(r.l);
      this.matrixAutoUpdate = false;
      this.setDrawRange(0, 0);
    }
  }
  var Bo = class {
    constructor(e, t, i, s, n) {
      this.verts = [];
      this.index = [];
      this.wallMap = [];
      this.wallsToDraw = [];
      this.fieldMap = [];
      this.leftWallNodes = [];
      this.rightWallNodes = [];
      this.curWallIndex = 0;
      this.curVertIndex = 0;
      this.curUVIndex = 0;
      this.curIndex = 0;
      this.fieldMapOffset = new r.V();
      this.getXZ = () => {};
      this.getXZQuick = () => {};
      this.addTree = () => {};
      this.initialised = false;
      this.initCounter = 0;
      this.ready = false;
      this.renderWalls = true;
      this.distantResolution = 20;
      this.fieldChance = 0;
      this.getXZ = e;
      this.getXZQuick = t;
      this.getTreeDensity = i;
      this.addTree = s;
      jo = Mt;
      zo = jo * 2 * 3;
      this.renderWalls = n;
      this.geo = new Go();
      this.verts = this.geo.attributes.position.array;
      this.uvs = this.geo.attributes.uv.array;
      this.index = [];
      this.mesh = new r.B(this.geo, To);
      this.mesh.visible = false;
      Po.na = new r.V();
      Po.nb = new r.V();
      Po.t = new r.V();
      Po.ti = new r.V();
      Po.nextVert = new r.V();
    }
    initialise(e, t = null, i = null, s = false, n = true) {
      this.originPos = e;
      this.debug = s;
      if (t && i) {
        if (n) {
          this.originNode = t;
          Po.midNodeIndex = (i.i - t.i) / 2;
          Po.i = 0;
          for (; Po.i < Po.midNodeIndex && this.originNode.next; Po.i++) {
            this.originNode = this.originNode.next;
          }
        }
        this.entryNode = t;
        this.exitNode = i;
        this.distantResolution = 10;
        this.checkBothDirections = i.i - t.i > Mt * 0.15 || !n;
      } else {
        this.originNode = null;
        this.entryNode = null;
        this.exitNode = null;
        this.distantResolution = 20;
      }
      this.wallMap.length = 0;
      this.fieldMap.length = 0;
      this.skippedNodes = [];
      this.wallsToDraw.length = 0;
      this.wallTileOffsets = [];
      this.wallOffsets = [];
      this.skippedFieldNodes = [];
      this.skippedFieldNodeIDs = [];
      this.skippedFieldNodeOffset = [];
      this.leftWallNodes.length = 0;
      this.rightWallNodes.length = 0;
      this.index.length = 0;
      this.curWallIndex = 0;
      this.curVertIndex = 0;
      this.curUVIndex = 0;
      this.curIndex = 0;
      if (n) {
        this.geo.setDrawRange(0, 0);
      }
      this.fieldMapOffset.x = this.originPos.x % 1000;
      this.fieldMapOffset.z = this.originPos.z % 1000;
      if (this.fieldMapOffset.x < 0) {
        this.fieldMapOffset.x += 1000;
      }
      if (this.fieldMapOffset.z < 0) {
        this.fieldMapOffset.z += 1000;
      }
      this.initialised = false;
      this.initCounter = 0;
      this.ready = false;
    }
    continueInitialise() {
      if (this.initCounter < No.fields.length) {
        Po.fi = this.initCounter;
        Po.f = No.fields[this.initCounter++];
        Po.fX = Po.f.center[0] - this.fieldMapOffset.x;
        Po.fZ = Po.f.center[1] - this.fieldMapOffset.z;
        Po.tX = 0;
        Po.tZ = 0;
        if (Po.fX < 0) {
          Po.fX += 1000;
          Po.tX = 1000;
        }
        if (Po.fZ < 0) {
          Po.fZ += 1000;
          Po.tZ = 1000;
        }
        Po.tX -= this.fieldMapOffset.x;
        Po.tZ -= this.fieldMapOffset.z;
        Po.debug = this.debug && (Po.fi == 24 || Po.fi == 25);
        if (Po.fX < Mt && Po.fZ < Mt) {
          for (Po.fn of Po.f.nodes) {
            Po.fnn = No.nodes[Po.fn];
            Po.fnX = Po.fnn[0] - this.fieldMapOffset.x;
            Po.fnZ = Po.fnn[1] - this.fieldMapOffset.z;
            if (Po.fnX < 0) {
              Po.fnX += 1000;
            }
            if (Po.fnZ < 0) {
              Po.fnZ += 1000;
            }
            if (Po.fnX > Mt || Po.fnZ > Mt) {
              return;
            }
          }
          Po.h = this.getXZQuick(Po.fX, Po.fZ);
          if (Po.h > 10 && Po.h < 100 && this.getTreeDensity(Po.fX, Po.fZ) == 0) {
            Po.fX += this.originPos.x;
            Po.fZ += this.originPos.z;
            if (this.originNode) {
              if (this.checkBothDirections) {
                Po.rd = ti(Po.fX, Po.fZ, this.entryNode, true, Po.debug);
                Po.rd2 = ti(Po.fX, Po.fZ, this.exitNode, true, Po.debug);
                if (Po.rd.d2 > Po.rd2.d2) {
                  Po.rd = Po.rd2;
                }
              } else {
                Po.rd = ti(Po.fX, Po.fZ, this.originNode, true, Po.debug);
              }
              if (Po.rd.d2 > Po.f.radius2) {
                for (Po.w of Po.f.walls) {
                  if (!this.wallMap[Po.w]) {
                    this.wallMap[Po.w] = true;
                    this.wallOffsets.push([Po.tX, Po.tZ]);
                    this.wallsToDraw.push(No.walls[Po.w]);
                    this.fieldMap[Po.fi] = true;
                  }
                }
              } else {
                for (Po.sni of Po.f.nodes) {
                  this.skippedFieldNodes[Po.sni] = Po.rd.n;
                  this.skippedFieldNodeIDs[Po.sni] = true;
                  this.skippedFieldNodeOffset[Po.sni] = [Po.tX, Po.tZ];
                }
              }
            } else {
              for (Po.w of Po.f.walls) {
                if (!this.wallMap[Po.w]) {
                  this.wallMap[Po.w] = true;
                  this.wallOffsets.push([Po.tX, Po.tZ]);
                  this.wallsToDraw.push(No.walls[Po.w]);
                  this.fieldMap[Po.fi] = true;
                }
              }
            }
          }
        }
      } else {
        Po.rightIndex = -1;
        Po.leftIndex = -1;
        Po.ni = 0;
        for (; Po.ni < No.nodes.length; Po.ni++) {
          if (this.skippedFieldNodeIDs[Po.ni]) {
            for (Po.fi of No.nodeToFields[Po.ni]) {
              if (this.fieldMap[Po.fi]) {
                Po.node = No.nodes[Po.ni];
                Po.offset = this.skippedFieldNodeOffset[Po.ni];
                Po.rd = ii(Po.node[0] + Po.offset[0] + this.originPos.x, Po.node[1] + Po.offset[1] + this.originPos.z, this.skippedFieldNodes[Po.ni]);
                if (Po.rd.d > No.fields[Po.fi].radius || Po.rd.s < 0 && Po.rd.n.g < -1.5 || Po.rd.s > 0 && Po.rd.n.g > 1.5) {
                  break;
                }
                Po.doBreak = false;
                if (Po.rd.s < 0) {
                  for (Po.rwn of this.rightWallNodes) {
                    if (Math.abs(Po.rd.n.i - Po.rwn.i) == 1) {
                      Po.doBreak = true;
                      break;
                    }
                  }
                  if (Po.doBreak) {
                    break;
                  }
                  this.rightWallNodes.push(Po.rd.n);
                  Po.rightIndex = this.wallsToDraw.length;
                } else {
                  for (Po.lwn of this.leftWallNodes) {
                    if (Math.abs(Po.rd.n.i - Po.lwn.i) == 1) {
                      Po.doBreak = true;
                      break;
                    }
                  }
                  if (Po.doBreak) {
                    break;
                  }
                  this.leftWallNodes.push(Po.rd.n);
                  Po.leftIndex = this.wallsToDraw.length;
                }
                Po.d = (WR_onC() ? Po.rd.n.w + 1.25 : Lo) + 0.1;
                Po.na.set(Po.rd.n.p.x - Po.rd.n.n.x * Po.d * Po.rd.s, Po.rd.n.p.z - Po.rd.n.n.z * Po.d * Po.rd.s);
                this.wallsToDraw.push([Po.node[0], Po.node[1], Po.na.x - this.originPos.x - Po.offset[0], Po.na.y - this.originPos.z - Po.offset[1], Po.rd.n]);
                this.wallOffsets.push(Po.offset);
                break;
              }
            }
          }
        }
        if (this.rightWallNodes.length == 1) {
          this.wallsToDraw.splice(Po.rightIndex, 1);
          this.wallOffsets.splice(Po.rightIndex, 1);
          if (Po.rightIndex < Po.leftIndex) {
            Po.leftIndex--;
          }
        }
        if (this.leftWallNodes.length == 1) {
          this.wallsToDraw.splice(Po.leftIndex, 1);
          this.wallOffsets.splice(Po.leftIndex, 1);
        }
        this.initialised = true;
        this.ready = this.curWallIndex >= this.wallsToDraw.length;
      }
    }
    buildNextWall() {
      if (this.initialised) {
        if (this.curVertIndex >= zo || this.curWallIndex >= this.wallsToDraw.length || !this.renderWalls) {
          this.ready = true;
          this.finalise();
          return;
        }
        Po.cwi = this.wallsToDraw.length - 1 - this.curWallIndex;
        Po.nodes = this.wallsToDraw[Po.cwi];
        Po.offset = this.wallOffsets[Po.cwi];
        Po.na.set(Po.nodes[0], Po.nodes[1]);
        Po.nb.set(Po.nodes[2], Po.nodes[3]);
        Po.d = Po.na.distanceTo(Po.nb);
        Po.t.subVectors(Po.nb, Po.na).normalize();
        Po.ti.set(-Po.t.y, Po.t.x);
        Po.fieldToTile = {
          x: Po.offset[0],
          z: Po.offset[1]
        };
        Po.fieldToWorld = {
          x: Po.fieldToTile.x + this.originPos.x,
          z: Po.fieldToTile.z + this.originPos.z
        };
        Po.refreshIndex = true;
        Po.n = Po.nodes[4];
        Po.nearWall = !!Po.n;
        Po.distanceBetween = 0;
        Po.minDist = Po.n ? 1 : 10;
        Po.hOffset = this.originPos.y + 0.6;
        Po.doBreak = false;
        while (true) {
          if (Po.d < Po.minDist) {
            Po.na.copy(Po.nb);
            Po.hOffset += 0.2;
            Po.distanceBetween = Po.d;
            Po.doBreak = true;
          } else {
            Po.na.x += Po.t.x * Po.distanceBetween;
            Po.na.y += Po.t.y * Po.distanceBetween;
          }
          Po.nextVert.copy(Po.na);
          if (Po.nearWall && Po.d < 15) {
            Po.rd = ii(Po.nextVert.x + Po.fieldToWorld.x, Po.nextVert.y + Po.fieldToWorld.z, Po.n);
            Po.h = ri.lerpHeightGlobal(Po.nextVert.x + Po.fieldToWorld.x, Po.nextVert.y + Po.fieldToWorld.z, Po.rd, this.getXZ);
          } else {
            Po.h = this.getXZQuick(Po.nextVert.x + Po.fieldToTile.x, Po.nextVert.y + Po.fieldToTile.z);
          }
          Po.nextVert.x += Po.fieldToTile.x;
          Po.nextVert.y += Po.fieldToTile.z;
          Po.byWater = Po.h < 5;
          Po.wrClear = WR_decoC() && WR_clearAt(Po.nextVert.x + this.originPos.x, Po.nextVert.y + this.originPos.z);
          if (Po.wrClear) {
            Po.byWater = true;
          }
          Po.h -= Po.hOffset;
          if (Po.nearWall && jh.value.detailLodIndex > 0 && !Po.wrClear) {
            this.verts[this.curVertIndex++] = Po.nextVert.x + Po.ti.x * 0.2;
            this.verts[this.curVertIndex++] = Po.h;
            this.verts[this.curVertIndex++] = Po.nextVert.y + Po.ti.y * 0.2;
            this.verts[this.curVertIndex++] = Po.nextVert.x + Po.ti.x * 0.1;
            this.verts[this.curVertIndex++] = Po.h + Oo;
            this.verts[this.curVertIndex++] = Po.nextVert.y + Po.ti.y * 0.1;
            this.verts[this.curVertIndex++] = Po.nextVert.x - Po.ti.x * 0.1;
            this.verts[this.curVertIndex++] = Po.h + Oo;
            this.verts[this.curVertIndex++] = Po.nextVert.y - Po.ti.y * 0.1;
            this.verts[this.curVertIndex++] = Po.nextVert.x - Po.ti.x * 0.2;
            this.verts[this.curVertIndex++] = Po.h;
            this.verts[this.curVertIndex++] = Po.nextVert.y - Po.ti.y * 0.2;
            this.uvs[this.curUVIndex++] = 0;
            this.uvs[this.curUVIndex++] = Po.d * 0.46;
            this.uvs[this.curUVIndex++] = 0.44;
            this.uvs[this.curUVIndex++] = Po.d * 0.46;
            this.uvs[this.curUVIndex++] = 0.56;
            this.uvs[this.curUVIndex++] = Po.d * 0.46;
            this.uvs[this.curUVIndex++] = 1;
            this.uvs[this.curUVIndex++] = Po.d * 0.46;
            if (!Po.refreshIndex) {
              Po.ii = this.curIndex - 4;
              this.index.push(Po.ii, Po.ii + 5, Po.ii + 1, Po.ii, Po.ii + 4, Po.ii + 5, Po.ii + 1, Po.ii + 6, Po.ii + 2, Po.ii + 1, Po.ii + 5, Po.ii + 6, Po.ii + 2, Po.ii + 7, Po.ii + 3, Po.ii + 2, Po.ii + 6, Po.ii + 7);
            }
            this.curIndex += 4;
            Po.refreshIndex = false;
          } else if (Po.byWater) {
            Po.refreshIndex = true;
          } else {
            this.verts[this.curVertIndex++] = Po.nextVert.x;
            this.verts[this.curVertIndex++] = Po.h;
            this.verts[this.curVertIndex++] = Po.nextVert.y;
            this.verts[this.curVertIndex++] = Po.nextVert.x;
            this.verts[this.curVertIndex++] = Po.h + Oo;
            this.verts[this.curVertIndex++] = Po.nextVert.y;
            this.uvs[this.curUVIndex++] = 0;
            this.uvs[this.curUVIndex++] = Po.d * 0.46;
            this.uvs[this.curUVIndex++] = 0.46;
            this.uvs[this.curUVIndex++] = Po.d * 0.46;
            if (!Po.refreshIndex) {
              Po.ii = this.curIndex - 2;
              this.index.push(Po.ii, Po.ii + 3, Po.ii + 1, Po.ii, Po.ii + 2, Po.ii + 3);
            }
            this.curIndex += 2;
            Po.refreshIndex = false;
          }
          if (Po.n) {
            Po.distanceBetween = Math.min(10, Math.max(2, Po.d / 2));
            if (!Po.byWater && Po.d > 20 && Ro.next() < 0.1) {
              this.addTree(Po.nextVert.x, Po.h, Po.nextVert.y);
            }
          } else {
            Po.distanceBetween = this.distantResolution;
            if (!Po.byWater && Ro.next() < 0.2) {
              this.addTree(Po.nextVert.x, Po.h, Po.nextVert.y);
            }
          }
          Po.d -= Po.distanceBetween;
          if (this.curVertIndex >= zo) {
            this.curWallIndex = this.wallsToDraw.length;
            break;
          }
          if (Po.doBreak) {
            break;
          }
        }
        this.curWallIndex++;
        this.ready = this.curWallIndex >= this.wallsToDraw.length;
        if (this.ready) {
          this.finalise();
        }
      } else {
        this.continueInitialise();
      }
    }
    finalise() {
      if (this.leftWallNodes.length > 1) {
        this.leftWallNodes = this.leftWallNodes.sort((e, t) => e.i < t.i ? -1 : 1);
        Po.ci = 0;
        for (; Po.ci < this.leftWallNodes.length - 1; Po.ci++) {
          Po.curNode = this.leftWallNodes[Po.ci];
          Po.target = this.leftWallNodes[Po.ci + 1];
          if (Po.target.i - Po.curNode.i < 30) {
            while (Po.curNode.i <= Po.target.i) {
              if (WR_wallsAt(Po.curNode)) Po.curNode.dswl = WR_onC() ? Po.curNode.w + 1.25 : Lo;
              Po.curNode = Po.curNode.next;
            }
          } else if (!Po.curNode.prev?.dswl && WR_wallsAt(Po.curNode)) {
            Po.curNode.dsel = true;
          }
        }
      }
      if (this.rightWallNodes.length > 1) {
        this.rightWallNodes = this.rightWallNodes.sort((e, t) => e.i < t.i ? -1 : 1);
        Po.ci = 0;
        for (; Po.ci < this.rightWallNodes.length - 1; Po.ci++) {
          Po.curNode = this.rightWallNodes[Po.ci];
          Po.target = this.rightWallNodes[Po.ci + 1];
          if (Po.target.i - Po.curNode.i < 30) {
            while (Po.curNode.i <= Po.target.i) {
              if (WR_wallsAt(Po.curNode)) Po.curNode.dswr = WR_onC() ? -(Po.curNode.w + 1.25) : -Lo;
              Po.curNode = Po.curNode.next;
            }
          } else if (!Po.curNode.prev?.dswr && WR_wallsAt(Po.curNode)) {
            Po.curNode.dser = true;
          }
        }
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.uv.needsUpdate = true;
      this.geo.setDrawRange(0, this.index.length);
      this.geo.setIndex(this.index);
      this.mesh.updateMatrix();
      this.mesh.visible = true;
    }
  };
  const Wo = new r.G();
  const Fo = new Hn(103, Math.PI * 2);
  const Eo = new Hn(51, 0.4);
  const Zo = {
    vecV: new r.W(),
    vecH: new r.W()
  };
  var Ho = class extends ci {
    constructor(...e) {
      super(...e);
      this.maxTreeCount = 5120;
      this.treeMapRows = [];
      this.treeInstanceIndex = 0;
      this.treeMap = [];
      this.currentTreeInstance = 0;
      this.treeInstances = [];
      this.farWallRenderer = null;
      this.ready = false;
      this.isDebug = false;
      this.treeGenIndex = 0;
      this.treeMapTile = null;
      this.nearestNode = null;
      this.sea = null;
      this.seaRes = 10;
      this.seaDepth = null;
      this.seaDepthIndex = 0;
      this.seaRow = 0;
      this.maxTreeCount = Ns;
      this.treeInstances.push(ao.getFarTreeInstance(this.maxTreeCount));
      this.trees = this.treeInstances[0];
      this.trees.count = 0;
      this.geo.setAttribute("treeMask", new r.o(new Float32Array(this.geo.count), 1));
      this.geo.attributes.treeMask.setUsage(r.l);
      this.treeMask = this.geo.attributes.treeMask.array;
      this.geo.setAttribute("grass", new r.o(new Float32Array(this.geo.count), 1));
      this.geo.attributes.grass.setUsage(r.l);
      this.grassArr = this.geo.attributes.grass.array;
      this.mesh.add(this.trees);
      this.renderFarWalls = jh.value.detailLodIndex > 0;
      this.farWallRenderer = new Bo((e, t) => this.heightmap.getXZ(e, t), (e, t) => this.lookupHeight(e, t), (e, t) => this.lookupTreemapDensity(e, t), (e, t, i) => this.addWallTree(e, t, i), this.renderFarWalls);
      if (this.renderFarWalls) {
        this.mesh.add(this.farWallRenderer.mesh);
      }
    }
    initGeneration(e, t, i, s, n, a, o) {
      super.initGeneration(e, t, i, s, n, a, o);
      this.treeInstanceIndex = 0;
      this.treeGenIndex = 0;
      for (let r of this.treeInstances) {
        r.count = 0;
        r.visible = false;
      }
      this.currentTreeInstance = 0;
      this.trees = this.treeInstances[this.currentTreeInstance];
      this.trees.visible = true;
      wo[e] ||= {};
      wo[e][t] = null;
      if (Hs) {
        if (!this.sea) {
          this.sea = this.getSeaMesh();
          this.mesh.add(this.sea);
        }
        this.seaDepth = this.sea.geometry.attributes.depth.array;
        this.seaDepthIndex = 0;
        this.seaRow = 0;
        this.sea.visible = true;
        this.sea.position.y = -this.mesh.position.y;
      } else {
        if (this.sea) {
          this.sea.visible = false;
        }
        this.seaRow = Qs + 1;
      }
      this.farWallRenderer.initialise(this.originPos, i, s, this.debug);
      if ((e + t) % 3 == 0) {
        this.farWallRenderer.ready = true;
      }
    }
    resetOverlapMap(e, t) {
      super.resetOverlapMap(e, t);
      this.treeInstanceIndex = 0;
      this.treeGenIndex = 0;
      this.currentTreeInstance = 0;
      this.trees = this.treeInstances[this.currentTreeInstance];
      this.trees.visible = true;
      this.farWallRenderer.initialise(this.originPos, this.originNode, e, this.debug, false);
      if ((this.originCoords.x + this.originCoords.z) % 3 == 0) {
        this.farWallRenderer.ready = true;
      }
    }
    getSeaMesh() {
      let e = new r.J(this.size, this.size, Qs, Qs);
      e.setAttribute("depth", new r.o(new Float32Array((Qs + 1) * (Qs + 1)), 1));
      e.attributes.depth.setUsage(r.l);
      let t = new r.B(e, Zs);
      t.position.x += this.size / 2;
      t.position.z += this.size / 2;
      t.rotation.x = -Math.PI / 2;
      return t;
    }
    generate() {
      if (this.genRow <= this.res) {
        this.genIndex = this.genRow * this.res1 * 3;
        Zo.i = 0;
        for (; Zo.i <= this.res; Zo.i++) {
          Zo.index = this.genIndex + Zo.i * 3;
          Zo.index3 = this.genRow * this.res1 + Zo.i;
          Zo.x = this.verts[Zo.index] + this.originPos.x;
          Zo.z = this.verts[Zo.index + 2] + this.originPos.z;
          Zo.h = this.heightmap.getXZ(Zo.x, Zo.z);
          this.heights[Zo.index3] = Zo.h;
          this.heightOffsets[Zo.index3] = Zo.h - this.mesh.position.y;
          this.treeMask[Zo.index3] = 0;
          this.treeMap[Zo.index3] = ao.treeMap.getXZ(Zo.x, Zo.z);
          if (Zo.h < 100) {
            this.grassArr[Zo.index3] = ao.grassMap.getXZ(Zo.x, Zo.z) / 3 * (Zo.h / 100);
          } else {
            this.grassArr[Zo.index3] = ao.grassMap.getXZ(Zo.x, Zo.z) / 3;
          }
        }
        if (this.genRow > 0) {
          this.computeSquareNormalsRow(this.genRow - 1);
        }
        this.genRow++;
        if (this.genRow > this.res) {
          this.computeSquareNormalsRow(this.genRow - 1);
          this.geo.attributes.normal.needsUpdate = true;
          this.geo.attributes.curvature.needsUpdate = true;
          this.geo.attributes.grass.needsUpdate = true;
        }
        return false;
      }
      if (this.overlapIndex < this.overlapCells.length) {
        Zo.ox = this.overlapCells[this.overlapIndex];
        for (Zo.oz in this.overlapTile[Zo.ox]) {
          if (!(this.overlapTile[Zo.ox][Zo.oz] < 0)) {
            Zo.index = Zo.ox * this.res1 + Zo.oz * 1;
            this.heightOffsets[Zo.index] = this.heights[Zo.index] - this.mesh.position.y - (6 + this.overlapTile[Zo.ox][Zo.oz] * 2.5);
          }
        }
        this.overlapIndex++;
        return false;
      }
      if (this.treeGenIndex < this.res) {
        this.computeTreeRow(this.treeGenIndex);
        this.treeGenIndex++;
        return false;
      }
      if (!this.farWallRenderer.ready) {
        this.farWallRenderer.buildNextWall();
        return false;
      }
      if (this.seaRow <= Qs) {
        Zo.genIndex = this.seaRow * (Qs + 1);
        Zo.i = 0;
        for (; Zo.i <= Qs; Zo.i++) {
          this.seaDepth[Zo.genIndex + Zo.i] = this.lookupHeight(Zo.i / Qs * this.size, this.seaRow / Qs * this.size);
        }
        this.seaRow++;
        return false;
      }
      this.readyTrees();
      this.geo.attributes.treeMask.needsUpdate = true;
      if (Hs) {
        this.sea.geometry.attributes.depth.needsUpdate = true;
      }
      wo[this.originCoords.x][this.originCoords.z] = this.treeMask;
      if (this.mesh.visible) {
        this.display();
      }
      this.ready = true;
      return true;
    }
    lookupTreemapDensity(e, t) {
      if (e < 0 || e > this.size || t < 0 || t > this.size) {
        return 0;
      } else {
        Zo.cx = Math.max(e / 10, 0);
        Zo.cz = Math.max(t / 10, 0);
        Zo.ix = Math.min(this.size - 1, Math.floor(Zo.cx));
        Zo.iz = Math.min(this.size - 1, Math.floor(Zo.cz));
        Zo.index = this.res1 * Zo.ix + Zo.iz;
        return this.treeMask[Zo.index];
      }
    }
    addWallTree(e, t, i) {
      Wo.position.set(e, t - 1, i);
      Wo.rotation.y = Fo.next();
      Wo.scale.set(0.75, 0.75, 0.75);
      Wo.updateMatrix();
      this.trees.setMatrixAt(this.treeInstanceIndex, Wo.matrix);
      this.trees.instanceVariant.array[this.treeInstanceIndex] = 0;
      if (Wo.rotation.y > 2.1) {
        if (Wo.rotation.y > 4.2) {
          this.trees.instanceVariant.array[this.treeInstanceIndex] = 2;
        } else {
          this.trees.instanceVariant.array[this.treeInstanceIndex] = 3;
        }
      }
      this.treeInstanceIndex++;
      if (this.treeInstanceIndex >= this.maxTreeCount) {
        this.getNewTreeInstance();
      }
    }
    readyTrees() {
      this.trees.instanceMatrix.needsUpdate = true;
      this.trees.instanceVariant.needsUpdate = true;
      this.trees.count = Math.min(this.maxTreeCount, Math.max(0, this.treeInstanceIndex));
    }
    getNewTreeInstance() {
      this.readyTrees();
      this.currentTreeInstance++;
      if (this.treeInstances.length <= this.currentTreeInstance) {
        let e = ao.getFarTreeInstance(this.maxTreeCount);
        this.mesh.add(e);
        this.treeInstances.push(e);
      }
      this.trees = this.treeInstances[this.currentTreeInstance];
      this.trees.count = 0;
      this.trees.visible = true;
      this.treeInstanceIndex = 0;
    }
    computeTreeRow(e) {
      for (Zo.i = 0; Zo.i < this.res; Zo.i++) {
        if (this.treeInstanceIndex >= this.maxTreeCount) {
          this.getNewTreeInstance();
        }
        Zo.index = e * this.res1 * 3 + Zo.i * 3;
        Zo.index3 = e * this.res1 + Zo.i;
        Zo.tm = this.treeMap[Zo.index3];
        if (Zo.tm != 0 && WR_decoC() && WR_clearAt(this.originPos.x + e * 10 + 5, this.originPos.z + Zo.i * 10 + 5)) {
          Zo.tm = 0;
        }
        if (Zo.tm != 0 && (Zo.doContinue = false, this.heights[Zo.index3] < 0 && (this.treeMask[Zo.index3] = 0, Zo.doContinue = true), this.heights[Zo.index3 + 1] < 0 && (this.treeMask[Zo.index3 + 1] = 0, Zo.doContinue = true), this.heights[Zo.index3 + this.res1] < 0 && (this.treeMask[Zo.index3 + this.res1] = 0, Zo.doContinue = true), this.heights[Zo.index3 + 1 + this.res1] < 0 && (this.treeMask[Zo.index3 + 1 + this.res1] = 0, Zo.doContinue = true), !Zo.doContinue)) {
          if (this.grads[Zo.index] > 0.2) {
            this.treeMask[Zo.index3] = 0;
            this.treeMask[Zo.index3 + 1] = 0;
            this.treeMask[Zo.index3 + this.res1] = 0;
            this.treeMask[Zo.index3 + 1 + this.res1] = 0;
          } else {
            Zo.tx = e;
            Zo.tz = Zo.i;
            Zo.jInit = 0;
            if (this.overlapTile && Zo.tx + 1 in this.overlapTile && Zo.tz + 1 in this.overlapTile[Zo.tx + 1]) {
              Zo.jInit = 100;
            }
            Zo.treePositions = ao.getTreeMap(Zo.tm);
            for (Zo.j = Zo.jInit; Zo.j < Zo.treePositions.length; Zo.j += 2) {
              Zo.ox = Zo.treePositions[Zo.j];
              Zo.oz = Zo.treePositions[Zo.j + 1];
              Zo.ha = Zo.ox * this.heightOffsets[Zo.index3 + this.res1] + (1 - Zo.ox) * this.heightOffsets[Zo.index3];
              Zo.hb = Zo.ox * this.heightOffsets[Zo.index3 + 1 + this.res1] + (1 - Zo.ox) * this.heightOffsets[Zo.index3 + 1];
              Wo.position.set(Zo.ox * 10 + Zo.tx * 10, Zo.oz * Zo.hb + (1 - Zo.oz) * Zo.ha, Zo.oz * 10 + Zo.tz * 10);
              Wo.rotation.y = Fo.next();
              Zo.tms = (Zo.tm - 1) * 0.15 + 1;
              Zo.hb = Zo.tms + (Eo.next() - 0.2) * Zo.tms;
              Wo.scale.set(Zo.hb, Zo.hb, Zo.hb);
              Wo.updateMatrix();
              this.trees.setMatrixAt(this.treeInstanceIndex, Wo.matrix);
              this.trees.instanceVariant.array[this.treeInstanceIndex] = 0;
              if (Wo.rotation.y > 2.1) {
                if (Wo.rotation.y > 4.2) {
                  this.trees.instanceVariant.array[this.treeInstanceIndex] = 2;
                } else {
                  this.trees.instanceVariant.array[this.treeInstanceIndex] = 3;
                }
              }
              this.treeInstanceIndex++;
              if (this.treeInstanceIndex >= this.maxTreeCount) {
                this.getNewTreeInstance();
              }
            }
            Zo.hb = Zo.tm / 3;
            this.treeMask[Zo.index3] = Math.max(Zo.hb, this.treeMask[Zo.index3]);
            this.treeMask[Zo.index3 + 1] = Math.max(Zo.hb, this.treeMask[Zo.index3 + 1]);
            this.treeMask[Zo.index3 + this.res1] = Math.max(Zo.hb, this.treeMask[Zo.index3 + this.res1]);
            this.treeMask[Zo.index3 + 1 + this.res1] = Math.max(Zo.hb, this.treeMask[Zo.index3 + 1 + this.res1]);
          }
        }
      }
    }
    display(e = false) {
      super.display(e);
      for (let t of this.treeInstances) {
        if (t.visible) {
          t.geometry.boundingSphere = this.geo.boundingSphere.clone();
        }
      }
      this.farWallRenderer.geo.boundingSphere = this.geo.boundingSphere.clone();
      if (this.sea) {
        this.sea.geometry.boundingSphere = {
          center: {
            x: 0,
            y: 0,
            z: 0
          },
          radius: this.geo.boundingSphere.radius
        };
      }
    }
    retire() {
      super.retire();
      this.resetTrees();
      delete wo[this.originCoords.x][this.originCoords.z];
      if (!Object.keys(wo[this.originCoords.x]).length) {
        delete wo[this.originCoords.x];
      }
    }
    resetTrees() {
      while (this.treeInstances.length > 1) {
        ao.returnFarTreeInstance(this.treeInstances.pop());
      }
      this.treeInstances[0].visible = false;
    }
  };
  class Qo extends pi {
    constructor(e) {
      super();
      this.nearGridCell = Co;
      this.farGridCell = Ho;
      this.groundMaterial = Cs;
      this.skinList = Object.keys(Vs.skins);
      this.skinIndex = 0;
      this.weatherList = Object.keys(Vs.weathers);
      this.curWeatherIndex = 0;
      this.skinWeatherList = [];
      this.weatherOverride = false;
      this.cycleWeathers = false;
      this.weatherCycles = [];
      this.weatherCycleIndex = 0;
      this.weatherCycleCurrentIndex = 0;
      this.weatherCycleInterval = 0;
      this.weatherCycleCounter = 0;
      this.colorsA = {
        col: new r.i(),
        hemTop: new r.i(),
        hemGround: new r.i(),
        water: new r.i(),
        waterSkyReflection: new r.i(),
        underwater: new r.i(),
        skyCol: new r.i(),
        skyColFar: new r.i()
      };
      this.colorsB = {
        col: new r.i(),
        hemTop: new r.i(),
        hemGround: new r.i(),
        water: new r.i(),
        waterSkyReflection: new r.i(),
        underwater: new r.i(),
        skyCol: new r.i(),
        skyColFar: new r.i()
      };
      this.weatherBlend = {
        amb: 0,
        dir: 0,
        hem: 0,
        fogNear: 0,
        fogFar: 0,
        col: new r.i(),
        hemTop: new r.i(),
        hemGround: new r.i(),
        water: new r.i(),
        waterSkyReflection: new r.i(),
        underwater: new r.i(),
        skyCol: new r.i(),
        skyColFar: new r.i()
      };
      this.topoList = Object.keys(Vs.topography);
      this.topoIndex = 0;
      this.ambiantAudio = null;
      this.windAudio = null;
      this.cachedTextures = {
        default: {}
      };
      this.onWeatherCycleChangedBound = this.onWeatherCycleChanged.bind(this);
      this.loadState = {
        init: false,
        walls: false,
        reset: true,
        progress: 0
      };
      this.lastVehicleIndex = 0;
      this.seaDepth = null;
      this.fogHeight = 0;
      this.dynamicFog = false;
      this.fogUpdate = false;
      this.inWater = false;
      this.lerpOffset = 0;
      this.lerpCounter = 0;
      this.timeInterval = 1;
      this.weatherType = 0;
      this.curWeatherIndex = 0;
      this.audioLerp = 0;
      this.tCol = new r.i();
      this.onToggleBarriersBound = this.onToggleBarriers.bind(this);
      this.getHeightAt = e;
      this.container = new r.G();
      this.config = Vs;
      ta.initialise(e);
      this.container.add(ta.container);
      this.wallController = new Wa(this.getHeightAt);
      this.container.add(this.wallController.container);
      this.signController = new Ea();
      this.bridgeController = new Ya(this.getHeightAt);
      this.catsEyesController = new Ja();
      this.container.add(this.catsEyesController.container);
      this.weatherController = new _a();
      this.container.add(this.weatherController.container);
      this.container.add(uo.container);
      if (jh.value.detailLodIndex > 0) {
        this.container.add(mo.container);
        this.container.add(vo.container);
      }
      ao.buildMap(Vs.treemap);
      uo.reset();
      mo.reset();
      vo.reset();
      Ae.addListener(fe, this.onHeadlightsChanged.bind(this));
      ie.addListener("Barriers", this.onToggleBarriersBound);
      this.onToggleBarriers(ie.Barriers);
      Ks.addListener(this.onWeatherCycleChangedBound);
      this.onWeatherCycleChanged();
    }
    onWeatherCycleChanged(e) {
      if (Ks.cycleLength == 0 || !this.skin?.cycles) {
        this.cycleWeathers = false;
        this.weatherController.onWeatherCycleChanged(false);
        return;
      }
      if (!this.cycleWeathers) {
        this.weatherCycleIndex = 0;
      }
      this.cycleWeathers = true;
      this.weatherController.onWeatherCycleChanged(true);
      this.weatherCycles = this.skin.cycles;
      this.weatherCycleIndex = 0;
      for (; this.weatherCycleIndex < this.weatherCycles.length && (this.weatherCycleCurrentList = this.weatherCycles[this.weatherCycleIndex], this.weatherCycleCurrentIndex = this.weatherCycleCurrentList.indexOf(this.skinWeatherList[this.curWeatherIndex]), !(this.weatherCycleCurrentIndex >= 0)); this.weatherCycleIndex++);
      if (this.weatherCycleCurrentIndex < 0) {
        this.weatherCycleCurrentIndex = 0;
      }
      this.weatherCycleInterval = Ks.cycleLength / this.weatherCycleCurrentList.length;
      this.weatherCycleCounter = 0;
      this.prepWeatherBlend();
    }
    updateConfig(e, t) {
      Ds(e, t);
    }
    sanitiseConfig(e, t = false) {
      if (!!t || !this.skinList.includes(e.value.skin)) {
        e.set("skin", "default", true);
        e.set("weatherIndex", 1, true);
      }
    }
    destroy() {
      ie.removeListener("Barriers", this.onToggleBarriersBound);
      ta.destroy();
      this.weatherController.destroy();
      this.ambientAudio.stop();
      this.windAudio.stop();
      this.container.traverse(e => {
        if (e.geometry) {
          e.geometry.dispose();
        }
      });
      this.container.clear();
      for (let e in this.cachedTextures) {
        for (let t in this.cachedTextures[e]) {
          if (this.cachedTextures[e][t].isTexture) {
            this.cachedTextures[e][t].dispose();
          } else {
            for (let i in this.cachedTextures[e][t]) {
              if (this.cachedTextures[e][t][i].isTexture) {
                this.cachedTextures[e][t][i].dispose();
              }
            }
          }
        }
      }
      delete this.cachedTextures;
      uo.destroy();
      mo.destroy();
      vo.destroy();
    }
    loader() {
      return 1;
    }
    initialise(e, t, i) {
      this.seed = e;
      let s = t.topography;
      this.topoIndex = this.topoList.indexOf(s);
      delete this.heightmap;
      const wrTerrain = WR_terrain(Vs.topography[s]);
      this.heightmap = new wi(e, wrTerrain.heightmap);
      bt(wrTerrain.smoothWindow);
      Vt(wrTerrain.roadWidth);
      if (!Hs) {
        this.initSea();
      }
      i();
    }
    onMidlineReady() {
      this.lastVehicleIndex = si.vehicleIndex;
      this.signController.initialise();
      this.bridgeController.initialise();
      this.catsEyesController.initialise();
      uo.revert(zs, Ls);
      mo.revert(Ws, Ts);
      vo.revert(Fs, Ts);
      if (this.sea) {
        this.sea.position.x = si.vehicleNode.p.x;
        this.sea.position.z = si.vehicleNode.p.z;
      }
    }
    onGridReady() {
      this.wallController.initialise();
      vo.initialiseVisible();
      mo.initialiseVisible();
      uo.initialiseVisible();
    }
    handleMidlineReset() {
      this.wallController.handleMidlineReset();
    }
    initSea() {
      let e = Nt * 2;
      let t = new r.J(e, e, Qs, Qs);
      this.sea = new r.B(t, Zs);
      this.sea.rotation.x = -Math.PI / 2;
      this.sea.frustumCulled = false;
      this.container.add(this.sea);
    }
    destroySea() {
      if (this.sea) {
        this.sea.geometry.dispose();
        this.container.remove(this.sea);
        this.sea = null;
      }
    }
    update(e) {
      this.weatherController.update();
      if (this.lastVehicleIndex < si.vehicleIndex) {
        this.lastVehicleIndex++;
        this.wallController.update();
        this.signController.update();
        this.bridgeController.update();
        ta.update();
        mo.updateVisible();
        vo.updateVisible();
        uo.updateVisible();
        if (this.sea) {
          this.sea.position.x = si.vehicleNode.p.x;
          this.sea.position.z = si.vehicleNode.p.z;
        }
      }
      this.catsEyesController.update();
      this.wallController.updateStaged();
      if (Xs.parent?.position) {
        Zs.userData.camPos.value.copy(Xs.parent.position);
        _t.userData.camPos.value.copy(Xs.parent.position);
      } else {
        Zs.userData.camPos.value.copy(Xs.position);
        _t.userData.camPos.value.copy(Xs.position);
      }
      Zs.userData.time.value = oe.appTime * 2;
      Zs.uniformsNeedUpdate = true;
      if (this.cycleWeathers) {
        this.updateWeather(e);
      } else if (this.dynamicFog && this.fogUpdate) {
        this.dynamicFogNear = 1 - Math.min(1, Ae.position.y / 200);
        this.dynamicFogFar = 0.2 + this.dynamicFogNear * 0.8;
        ut(this.weather.col, kt * this.weather.fogNear * this.dynamicFogNear, Math.max(50, kt * this.weather.fogFar * this.dynamicFogFar));
      }
      this.fogUpdate = !this.fogUpdate;
      if (Xs.position.y < 0) {
        this.inWater = true;
        this.underwaterCol = this.weather.underwater;
        if (this.cycleWeathers) {
          this.underwaterCol = this.weatherBlend.underwater.getHex();
        }
        St.setHex(this.underwaterCol);
        this.fogVis = Math.max(0, 8 + Xs.position.y) * 2;
        ut(this.underwaterCol, -30 + this.fogVis, 10 + this.fogVis);
      } else if (this.inWater) {
        this.inWater = false;
        if (!this.cycleWeathers) {
          St.setHex(this.weather.col);
          if (this.cycleWeathers) {
            this.updateWeather(e);
          } else if (this.dynamicFog && this.fogUpdate) {
            this.dynamicFogNear = 1 - Math.min(1, Ae.position.y / 200);
            this.dynamicFogFar = 0.2 + this.dynamicFogNear * 0.8;
            ut(this.weather.col, kt * this.weather.fogNear * this.dynamicFogNear, Math.max(50, kt * this.weather.fogFar * this.dynamicFogFar));
          } else {
            ut(this.weather.col, kt * this.weather.fogNear, kt * this.weather.fogFar);
          }
        }
      }
    }
    smoothLerp(e) {
      return (3 - e * 2) * -1 * e * e + 1;
    }
    smootherLerp(e) {
      return (e * (e * 6 - 15) + 10) * e * e * e * -1 + 1;
    }
    prepWeatherBlend() {
      if (this.weatherCycleCurrentIndex >= this.weatherCycleCurrentList.length) {
        this.weatherCycleIndex = (this.weatherCycleIndex + 1) % this.weatherCycles.length;
        this.weatherCycleCurrentList = this.weatherCycles[this.weatherCycleIndex];
        this.weatherCycleCurrentIndex = 0;
      }
      this.wA = Vs.weathers[this.weatherCycleCurrentList[this.weatherCycleCurrentIndex]];
      if (this.weatherCycleCurrentIndex == this.weatherCycleCurrentList.length - 1) {
        this.wB = Vs.weathers[this.weatherCycles[(this.weatherCycleIndex + 1) % this.weatherCycles.length][0]];
      } else {
        this.wB = Vs.weathers[this.weatherCycleCurrentList[this.weatherCycleCurrentIndex + 1]];
      }
      this.colorsA.col.setHex(this.wA.col);
      this.colorsA.hemTop.setHex(this.wA.hemTop);
      this.colorsA.hemGround.setHex(this.wA.hemGround);
      this.colorsA.water.setHex(this.wA.water);
      this.colorsA.waterSkyReflection.setHex(this.wA.waterSkyReflection);
      this.colorsA.underwater.setHex(this.wA.underwater);
      this.colorsA.skyCol.setHex(this.wA.skyCol);
      this.colorsA.skyColFar.setHex(this.wA.skyColFar);
      this.colorsB.col.setHex(this.wB.col);
      this.colorsB.hemTop.setHex(this.wB.hemTop);
      this.colorsB.hemGround.setHex(this.wB.hemGround);
      this.colorsB.water.setHex(this.wB.water);
      this.colorsB.waterSkyReflection.setHex(this.wB.waterSkyReflection);
      this.colorsB.underwater.setHex(this.wB.underwater);
      this.colorsB.skyCol.setHex(this.wB.skyCol);
      this.colorsB.skyColFar.setHex(this.wB.skyColFar);
    }
    updateWeather(e) {
      this.weatherCycleCounter += e;
      if (this.weatherCycleCounter > this.weatherCycleInterval) {
        this.weatherCycleCounter -= this.weatherCycleInterval;
        this.weatherCycleCurrentIndex++;
        this.prepWeatherBlend(this.wA, this.wB);
      }
      let t = this.weatherCycleCounter / this.weatherCycleInterval;
      t = this.smoothLerp(1 - t);
      let i = 1 - t;
      this.weatherBlend.amb = this.wA.amb * i + this.wB.amb * t;
      this.weatherBlend.dir = this.wA.dir * i + this.wB.dir * t;
      this.weatherBlend.hem = this.wA.hem * i + this.wB.hem * t;
      this.weatherBlend.fogNear = this.wA.fogNear * i + this.wB.fogNear * t;
      this.weatherBlend.fogFar = this.wA.fogFar * i + this.wB.fogFar * t;
      this.weatherBlend.col.copy(this.colorsA.col).lerp(this.colorsB.col, t);
      this.weatherBlend.hemTop.copy(this.colorsA.hemTop).lerp(this.colorsB.hemTop, t);
      this.weatherBlend.hemGround.copy(this.colorsA.hemGround).lerp(this.colorsB.hemGround, t);
      this.weatherBlend.water.copy(this.colorsA.water).lerp(this.colorsB.water, t);
      this.weatherBlend.waterSkyReflection.copy(this.colorsA.waterSkyReflection).lerp(this.colorsB.waterSkyReflection, t);
      this.weatherBlend.underwater.copy(this.colorsA.underwater).lerp(this.colorsB.underwater, t);
      this.weatherBlend.skyCol.copy(this.colorsA.skyCol).lerp(this.colorsB.skyCol, t);
      this.weatherBlend.skyColFar.copy(this.colorsA.skyColFar).lerp(this.colorsB.skyColFar, t);
      At.intensity = this.weatherBlend.amb;
      At.color.copy(this.weatherBlend.col);
      To.emissive.copy(At.color);
      yt.intensity = this.weatherBlend.hem;
      yt.color.copy(this.weatherBlend.hemTop);
      yt.groundColor.copy(this.weatherBlend.hemGround);
      It.intensity = this.weatherBlend.dir;
      It.color.copy(this.weatherBlend.col);
      It.sunOffset.fromArray([0, 100, 0]);
      St.copy(this.weatherBlend.col);
      if (!Ae.headlightsManual) {
        if (this.wA.headlights && !this.wB.headlights) {
          Ae.setHeadlights(t < 0.5);
        } else if (!this.wA.headlights && this.wB.headlights) {
          Ae.setHeadlights(t > 0.5);
        }
      }
      if (Ae.headlights) {
        this.updateHeadlightIntensity();
      }
      if (this.wA.dynamicFog || this.wB.dynamicFog) {
        this.vehicleFogLerp = Math.min(1, Ae.position.y / 200);
        if (this.wA.dynamicFog && !this.wB.dynamicFog) {
          this.dynamicFogNear = 1 - this.vehicleFogLerp * i;
        } else if (this.wB.dynamicFog && !this.wA.dynamicFog) {
          this.dynamicFogNear = 1 - this.vehicleFogLerp * t;
        } else {
          this.dynamicFogNear = 1 - this.vehicleFogLerp;
        }
        this.dynamicFogFar = 0.2 + this.dynamicFogNear * 0.8;
        ut(this.weatherBlend.col.getHex(), kt * this.weatherBlend.fogNear * this.dynamicFogNear, Math.max(50, kt * this.weatherBlend.fogFar * this.dynamicFogFar));
      } else {
        ut(this.weatherBlend.col.getHex(), kt * this.weatherBlend.fogNear, kt * this.weatherBlend.fogFar);
      }
      _t.userData.hasClouds.value = false;
      _t.userData.nearCol.value.copy(this.weatherBlend.skyCol);
      _t.userData.farCol.value.copy(this.weatherBlend.skyColFar);
      _t.uniformsNeedUpdate = true;
      Zs.color.copy(this.weatherBlend.water);
      Zs.userData.sunCol.value = this.hexToArray(this.weatherBlend.col.getHex());
      Zs.userData.skyCol.value = this.hexToArray(this.weatherBlend.waterSkyReflection.getHex());
      Zs.uniformsNeedUpdate = true;
    }
    updateHeadlightIntensity() {
      Ae.setHeadlightIntensity(Math.max(0.25, 3.25 - (It.intensity + yt.intensity) * 2.5));
    }
    onHeadlightsChanged() {
      this.catsEyesController.container.visible = Ae.headlights;
    }
    nextSkin() {
      this.setSkin(this.skinList[++this.skinIndex % this.skinList.length]);
      this.onWeatherCycleChanged(Ks.value);
    }
    setTopography(e) {
      window.localStorage.setItem("config-scene-topography", e);
    }
    nextTopography() {
      this.setTopography(this.topoList[++this.topoIndex % this.topoList.length]);
    }
    loadGroundMaterialSkin(e, t, i, s, n = 4) {
      if (this.skin[e]) {
        i[e] ||= nt(this.skin[e], n);
        Cs.userData[t].value = i[e];
      } else {
        s[e] ||= nt(Vs.skins.default[e], n);
        Cs.userData[t].value = s[e];
      }
    }
    getSkinName(e) {
      return Vs.skins[e]?.name || e;
    }
    setScene(e) {
      this.setSkin(e.skin);
      this.setWeatherIndex(e.weatherIndex % this.skinWeatherList.length);
      this.onWeatherCycleChanged(Ks.value);
    }
    setSkin(e) {
      this.skinName = e;
      let t = Vs.skins.default;
      this.skin = Vs.skins[e];
      this.cachedTextures[e] ||= {};
      let i = this.cachedTextures[e];
      let s = this.cachedTextures.default;
      this.loadGroundMaterialSkin("grass", "grassMap", i, s, 2);
      this.loadGroundMaterialSkin("forest", "forestMap", i, s);
      this.loadGroundMaterialSkin("heather", "heatherMap", i, s);
      this.loadGroundMaterialSkin("gravel", "gravelMap", i, s);
      this.loadGroundMaterialSkin("rock", "rockMap", i, s);
      this.loadGroundMaterialSkin("sand", "sandMap", i, s);
      this.loadGroundMaterialSkin("roadBase", "roadBaseMap", i, s);
      if (this.skin.road) {
        i.road ||= nt(this.skin.road, 8);
        Xt.map = i.road;
      } else {
        s.road ||= nt(t.road, 8);
        Xt.map = s.road;
      }
      Cs.userData.colouration.value = t.foliage.grassColouration;
      Es[0].userData.colouration.value = t.foliage.grassColouration;
      Es[1].userData.colouration.value = t.foliage.grassColouration;
      Gs[0].userData.colouration.value = t.foliage.treeColouration;
      Gs[1].userData.colouration.value = t.foliage.treeColouration;
      if (this.skin.foliage) {
        if (this.skin.foliage.trees) {
          i.foliage ||= {};
          i.foliage.trees ||= [nt(this.skin.foliage.trees[0], 4), nt(this.skin.foliage.trees[1], 4)];
          Gs[0].map = i.foliage.trees[0];
          Gs[1].map = i.foliage.trees[1];
          if (this.skin.foliage.treesb && jh.value.detailLodIndex > 0) {
            i.foliage.treesb ||= [nt(this.skin.foliage.treesb[0], 4), nt(this.skin.foliage.treesb[1], 4)];
            Gs[0].userData.mapb.value = i.foliage.treesb[0];
            Gs[1].userData.mapb.value = i.foliage.treesb[1];
            Gs[0].userData.highDef.value = true;
            Gs[1].userData.highDef.value = true;
          } else {
            Gs[0].userData.mapb.value = null;
            Gs[1].userData.mapb.value = null;
            Gs[0].userData.highDef.value = false;
            Gs[1].userData.highDef.value = false;
          }
        } else {
          s.foliage ||= {};
          s.foliage.trees ||= [nt(t.foliage.trees[0], 4), nt(t.foliage.trees[1], 4)];
          Gs[0].map = s.foliage.trees[0];
          Gs[1].map = s.foliage.trees[1];
        }
        if ("grass" in this.skin.foliage) {
          i.foliage ||= {};
          i.foliage.grass ||= nt(this.skin.foliage.grass, 4);
          Es[0].map = i.foliage.grass;
        } else {
          s.foliage ||= {};
          s.foliage.grass ||= nt(t.foliage.grass, 4);
          Es[0].map = s.foliage.grass;
        }
        if ("bush" in this.skin.foliage) {
          i.foliage ||= {};
          i.foliage.bush ||= nt(this.skin.foliage.bush, 4);
          Es[1].map = i.foliage.bush;
        } else {
          s.foliage ||= {};
          s.foliage.bush ||= nt(t.foliage.bush, 4);
          Es[1].map = s.foliage.bush;
        }
        if (this.skin.foliage.grassColouration) {
          Cs.userData.colouration.value = this.skin.foliage.grassColouration;
          Es[0].userData.colouration.value = this.skin.foliage.grassColouration;
          Es[1].userData.colouration.value = this.skin.foliage.grassColouration;
        }
        if (this.skin.foliage.treeColouration) {
          Gs[0].userData.colouration.value = this.skin.foliage.treeColouration;
          Gs[1].userData.colouration.value = this.skin.foliage.treeColouration;
        }
      }
      Cs.uniformsNeedUpdate = true;
      Es[0].uniformsNeedUpdate = true;
      Es[1].uniformsNeedUpdate = true;
      Gs[0].uniformsNeedUpdate = true;
      Gs[1].uniformsNeedUpdate = true;
      if (this.skin.walls) {
        i.walls ||= {};
        s.walls ||= {};
        Ra.visible = true;
        if ("sea" in this.skin.walls) {
          if (this.skin.walls.sea == null) {
            Ra.visible = false;
          }
          i.walls.sea ||= nt(this.skin.walls.sea, 4);
          Ra.map = i.walls.sea;
        } else {
          s.walls.sea ||= nt(t.walls.sea, 4);
          Ra.map = s.walls.sea;
        }
        ja.visible = true;
        if (this.skin.walls.sea) {
          i.walls.sea ||= nt(this.skin.walls.sea, 4);
          ja.map = i.walls.sea;
        } else {
          s.walls.sea ||= nt(t.walls.sea, 4);
          ja.map = s.walls.sea;
        }
        Jn.visible = true;
        if ("drystone" in this.skin.walls) {
          if (this.skin.walls.drystone == null) {
            Jn.visible = false;
          }
          i.walls.drystone ||= nt(this.skin.walls.drystone, 4);
          Jn.map = i.walls.drystone;
        } else {
          s.walls.drystone ||= nt(t.walls.drystone, 4);
          Jn.map = s.walls.drystone;
        }
        if ("fence" in this.skin.walls) {
          i.walls.fence ||= nt(this.skin.walls.fence, 4);
          Ia.map = i.walls.fence;
        } else {
          if (!s.walls.fence) {
            s.walls.drystone = nt(t.walls.fence, 4);
          }
          Ia.map = s.walls.fence;
        }
      } else {
        s.walls ||= {};
        s.walls.drystone ||= nt(t.walls.drystone, 4);
        Jn.map = s.walls.drystone;
        s.walls.fence ||= nt(t.walls.fence, 4);
        Ia.map = s.walls.fence;
        s.walls.sea ||= nt(t.walls.sea, 4);
        Ra.map = s.walls.sea;
        ja.map = s.walls.sea;
      }
      To.map = Jn.map;
      if (this.skin.friction) {
        Ft(this.skin.friction.road);
        Zt(this.skin.friction.side);
        Qt(this.skin.friction.grass);
      } else {
        Ft(1.4);
        Zt(0.95);
        Qt(0.85);
      }
      this.weatherOverride = false;
      if (this.skin.weathers) {
        this.weatherOverride = true;
        this.skinWeatherList = this.skin.weathers;
        this.setWeather(this.skinWeatherList[this.curWeatherIndex % this.skinWeatherList.length]);
      } else {
        this.setWeather(this.weatherList[this.curWeatherIndex % this.weatherList.length]);
      }
      this.onWeatherCycleChanged(Ks.value);
    }
    setWeatherIndex(e) {
      this.curWeatherIndex = e;
      if (this.weatherOverride) {
        this.setWeather(this.skinWeatherList[e]);
      } else {
        this.setWeather(this.weatherList[e]);
      }
    }
    nextWeather() {
      if (this.weatherOverride) {
        this.setWeather(this.skinWeatherList[++this.curWeatherIndex % this.skinWeatherList.length]);
      } else {
        this.setWeather(this.weatherList[++this.curWeatherIndex % this.weatherList.length]);
      }
    }
    updateAudio() {
      var e;
      var t;
      this.t = Math.min(1, Xs.speed / 30);
      this.t *= this.t;
      this.t *= en.wind;
      this.interiorVol = Js.value ? 0.33 : 1;
      this.audioLerp = this.audioLerp * 0.9 + this.t * 0.1;
      if ((e = this.ambientAudio) !== null && e !== undefined) {
        e.setVolume((1 - this.audioLerp) * this.interiorVol * en.ambient);
      }
      if ((t = this.windAudio) !== null && t !== undefined) {
        t.setVolume(this.audioLerp * 0.75 * this.interiorVol * en.wind);
      }
    }
    hexToArray(e) {
      return this.tCol.setHex(e).toArray().concat(1);
    }
    setWeather(e) {
      var t;
      var i;
      var s;
      var n;
      this.weather = Vs.weathers[e];
      this.weatherB = Vs.weathers.sunset;
      let a = Vs.weathers.default;
      let o = ((t = this.weather) === null || t === undefined || (i = t.audio) === null || i === undefined ? undefined : i.ambiance) || a.audio.ambiance;
      xe.getAudio(o.src, e => {
        if (this.ambientAudio) {
          this.ambientAudio.stop();
        }
        e.setLoop(true);
        e.setLoopStart(o.ls);
        e.setLoopEnd(e.buffer.duration - o.le);
        this.ambientAudio = e;
        e.setVolume(0);
        e.play();
      });
      let r = ((s = this.weather) === null || s === undefined || (n = s.audio) === null || n === undefined ? undefined : n.wind) || a.audio.wind;
      xe.getAudio(r.src, e => {
        if (this.windAudio) {
          this.windAudio.stop();
        }
        e.setLoop(true);
        e.setLoopStart(r.ls);
        e.setLoopEnd(e.buffer.duration - r.le);
        this.windAudio = e;
        e.setVolume(0);
        e.play();
      });
      At.intensity = this.weather.amb;
      At.color.setHex(this.weather.col);
      To.emissive.copy(At.color);
      yt.intensity = this.weather.hem;
      yt.color.setHex(this.weather.hemTop || this.weather.col);
      yt.groundColor.setHex(this.weather.hemGround || this.weather.col);
      It.intensity = this.weather.dir;
      It.color.setHex(this.weather.col);
      It.sunOffset.fromArray(this.weather.sunPos || [0, 100, 0]);
      St.setHex(this.weather.col);
      Ae.setHeadlightColour(16777215);
      ut(this.weather.col, kt * this.weather.fogNear, kt * this.weather.fogFar);
      this.dynamicFog = !!this.weather.dynamicFog;
      this.cachedTextures[e] ||= {};
      let h = this.cachedTextures[e];
      let l = this.cachedTextures.default;
      _t.userData.hasClouds.value = true;
      if ("skyMap" in this.weather) {
        if (this.weather.skyMap == null) {
          _t.userData.hasClouds.value = false;
        } else {
          h.skyMap ||= nt(this.weather.skyMap, 2);
          _t.map = h.skyMap;
        }
      } else {
        l.skyMap ||= nt(a.skyMap, 2);
        _t.map = l.skyMap;
      }
      if (this.weather.skyCol) {
        _t.userData.nearCol.value.setHex(this.weather.skyCol);
        _t.userData.farCol.value.setHex(this.weather.skyColFar);
      } else {
        _t.userData.nearCol.value.setHex(a.skyCol);
        _t.userData.farCol.value.setHex(a.skyColFar);
      }
      _t.uniformsNeedUpdate = true;
      Zs.visible = true;
      if ("water" in this.weather) {
        if (this.weather.water == null) {
          Zs.visible = false;
        }
        Zs.color.setHex(this.weather.water);
        Zs.userData.sunCol.value = this.hexToArray(this.weather.col);
        Zs.userData.skyCol.value = this.hexToArray(this.weather.waterSkyReflection || a.waterSkyReflection);
        Zs.uniformsNeedUpdate = true;
      } else {
        Zs.color.setHex(a.water);
      }
      Ae.setHeadlights(!!this.weather.headlights);
      this.weatherController.setWeather(this.weather.particles);
      this.onWeatherCycleChanged(Ks.value);
    }
    onToggleBarriers(e) {
      if (e) {
        this.wallController.enable();
      } else {
        this.wallController.disable();
      }
    }
  }
  Qo.config = Vs;
  Qo.sceneName = "Peaks";
  var Yo = Qo;
  const Vo = {};
  const Uo = Math.PI * 2;
  var Xo = class extends ui {
    constructor(...e) {
      super(...e);
      this.gradients = [];
      this.scale = 4000;
      this.heightOffset = 150;
      this.heightInitial = 1;
      this.resolution = 2;
      this.depth = 3;
      this.upscale = 5;
      this.cache = {};
      this.cacheAccess = {};
      this.cacheCount = 0;
      this.maxCached = 15;
      this.craterLayers = 3;
      this.craterDepth = 2;
      this.craterCache = {};
      this.cellScaleMetres = 1500;
      this.cellScaleWorld = 1000;
      this.squared = false;
      this.compound = false;
      this.useQuick = false;
      let t = e[1] || {};
      this.seed = e[0] || Ze;
      this.heightScale = t.heightScale || 1;
      this.heightInitial = t.heightInitial || 1;
      this.resolution = t.resolution || 5;
      this.depth = t.depth || 3;
      this.upscale = t.upscale || 3;
      this.heightOffset = t.heightOffset || 0;
      this.upscaleFactor = t.upscaleFactor || 2;
      this.craterLayers = t.craterLayers == null ? 2 : t.craterLayers;
      this.craterProb = t.craterProb || 0.33;
      this.craterDepth = t.craterDepth || 2;
      this.squared = t.squared || false;
      this.squareLayers = t.squareLayers || this.depth;
      this.compound = t.compound || false;
      this.cellScaleWorld = this.cellScaleMetres;
    }
    clearCache() {
      if (this.cacheCount <= this.maxCached) {
        return;
      }
      let e;
      let t;
      for (e in this.cache) {
        for (t in this.cache[e]) {
          if (this.cacheAccess[e][t]) {
            this.cacheAccess[e][t] = false;
          } else {
            delete this.cache[e][t];
            delete this.cacheAccess[e][t];
            if (e in this.craterCache) {
              delete this.craterCache[e][t];
            }
            this.cacheCount--;
            if (this.cacheCount <= this.maxCached) {
              break;
            }
          }
        }
        if (this.cacheCount <= this.maxCached) {
          break;
        }
      }
      hn["heightmap-cache"] = this.cacheCount;
    }
    checkCellCrater(e, t, i, s, n) {
      if (!this.craterCache[e] || !this.craterCache[e][t]) {
        this.cacheCellCraters(e, t);
      }
      return this.craterCache[e][t][n][Math.floor(i * ((n + 1) * 2))]?.[Math.floor(s * ((n + 1) * 2))];
    }
    cacheCellCraters(e, t) {
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      let h;
      let l;
      let d;
      let c;
      let p;
      let u;
      let g = [];
      let m = 0;
      let x = new window.alea("" + this.seed + e + t);
      for (let v = 0; v < this.craterLayers; v++) {
        i = {};
        s = (v + 1) * 2;
        n = 1 / (s * 2);
        r = 1 / s / 2;
        h = r / 2;
        o = r - h;
        m = this.craterProb * s * s;
        a = 0;
        for (; a < m; a++) {
          c = h + x() * o;
          l = r - c;
          d = -l / 2;
          p = Math.floor(x() * s);
          u = Math.floor(x() * s);
          i[p] ||= {};
          i[p][u] = {
            x: p / s + n + (x() * l + d),
            y: -(1 + x()) * this.craterDepth,
            z: u / s + n + (x() * l + d),
            r: c,
            r2: c * c,
            r3: c * c * c * 0.512
          };
        }
        g.push(i);
      }
      this.craterCache[e] ||= {};
      this.craterCache[e][t] = g;
      return g;
    }
    generateCell(e, t) {
      let i;
      let s;
      let n;
      let a;
      let o = new window.alea(this.seed + e + t);
      let r = this.resolution;
      let h = [];
      let l = [];
      for (i = 0; i < this.depth; i++) {
        l = [];
        s = 0;
        for (; s < r; s++) {
          l.push([]);
          n = 0;
          for (; n < r; n++) {
            a = o() * Uo;
            l[s].push({
              x: Math.cos(a),
              y: Math.sin(a)
            });
          }
        }
        h.push(l);
        r = this.getNextDepthResolution(r, i);
      }
      return h;
    }
    getNextDepthResolution(e, t) {
      return Math.round(e * this.upscaleFactor);
    }
    dotGridGradient(e, t, i, s, n) {
      this.grad = e[t][i];
      return (s - t) * this.grad.x + (n - i) * this.grad.y;
    }
    sharpLerp(e, t, i) {
      return (t - e) * i + e;
    }
    smoothLerp(e, t, i) {
      return (t - e) * (3 - i * 2) * i * i + e;
    }
    smootherLerp(e, t, i) {
      return (i * (i * 6 - 15) + 10) * i * i * i * (t - e) + e;
    }
    getXZ(e, t, i) {
      Vo.d = 0;
      Vo.h = 0;
      Vo.sq = this.resolution;
      Vo.sqb = Vo.sq - 1;
      Vo.wx = e / this.cellScaleWorld;
      Vo.wz = t / this.cellScaleWorld;
      Vo.ox = Math.floor(Vo.wx);
      Vo.oz = Math.floor(Vo.wz);
      Vo.px = Vo.wx - Vo.ox;
      Vo.pz = Vo.wz - Vo.oz;
      Vo.cell = this.getCell(Vo.ox, Vo.oz);
      i = i || this.depth;
      Vo.depth = 0;
      Vo.h = this.heightInitial;
      Vo.heightFactor = 1;
      Vo.ch = 0;
      for (Vo.layer of Vo.cell) {
        if (Vo.depth == i) {
          break;
        }
        Vo.sx = Vo.px * Vo.sq;
        Vo.sz = Vo.pz * Vo.sq;
        Vo.ix = Math.floor(Vo.sx);
        Vo.ix1 = Vo.ix + 1;
        Vo.iz = Math.floor(Vo.sz);
        Vo.iz1 = Vo.iz + 1;
        Vo.qx = Vo.sx - Vo.ix;
        Vo.qz = Vo.sz - Vo.iz;
        Vo.n0 = this.dotGridGradient(Vo.layer, Vo.ix, Vo.iz, Vo.sx, Vo.sz);
        if (Vo.ix1 < Vo.sq) {
          Vo.n1 = this.dotGridGradient(Vo.layer, Vo.ix1, Vo.iz, Vo.sx, Vo.sz);
        } else {
          Vo.n1 = this.dotGridGradient(this.getCell(Vo.ox + 1, Vo.oz)[Vo.depth], 0, Vo.iz, Vo.sx - Vo.sq, Vo.sz);
        }
        Vo.int0 = this.smootherLerp(Vo.n0, Vo.n1, Vo.qx);
        if (Vo.iz1 < Vo.sq) {
          Vo.n0 = this.dotGridGradient(Vo.layer, Vo.ix, Vo.iz1, Vo.sx, Vo.sz);
          if (Vo.ix1 < Vo.sq) {
            Vo.n1 = this.dotGridGradient(Vo.layer, Vo.ix1, Vo.iz1, Vo.sx, Vo.sz);
          } else {
            Vo.n1 = this.dotGridGradient(this.getCell(Vo.ox + 1, Vo.oz)[Vo.depth], 0, Vo.iz1, Vo.sx - Vo.sq, Vo.sz);
          }
        } else {
          Vo.n0 = this.dotGridGradient(this.getCell(Vo.ox, Vo.oz + 1)[Vo.depth], Vo.ix, 0, Vo.sx, Vo.sz - Vo.sq);
          if (Vo.ix1 < Vo.sq) {
            Vo.n1 = this.dotGridGradient(this.getCell(Vo.ox, Vo.oz + 1)[Vo.depth], Vo.ix1, 0, Vo.sx, Vo.sz - Vo.sq);
          } else {
            Vo.n1 = this.dotGridGradient(this.getCell(Vo.ox + 1, Vo.oz + 1)[Vo.depth], 0, 0, Vo.sx - Vo.sq, Vo.sz - Vo.sq);
          }
        }
        Vo.int1 = this.smootherLerp(Vo.n0, Vo.n1, Vo.qx);
        Vo.heightFactor = this.resolution / Vo.sq;
        if (this.compound) {
          Vo.heightFactor *= Vo.h;
        }
        Vo.cl = 1;
        if (Vo.depth < this.craterLayers) {
          Vo.craterFactor = 1 / ((Vo.depth + 1) * 2);
          Vo.c = this.checkCellCrater(Vo.ox, Vo.oz, Vo.px, Vo.pz, Vo.depth);
          if (Vo.c) {
            Vo.d = (Vo.c.x - Vo.px) * (Vo.c.x - Vo.px) + (Vo.c.z - Vo.pz) * (Vo.c.z - Vo.pz);
            if (Vo.d < Vo.c.r2) {
              Vo.ch -= Vo.c.y * (1 - this.smoothLerpW(1 - Vo.d / Vo.c.r2)) * Vo.craterFactor * 0.5 * Vo.cl;
              Vo.d *= Math.sqrt(Vo.d);
              if (Vo.d < Vo.c.r3) {
                Vo.d = Vo.d / Vo.c.r3;
                Vo.ch += Vo.c.y * (1 - this.smootherLerpW(1 - Vo.d)) * Vo.craterFactor * Vo.cl;
                Vo.cl = Math.min(Vo.cl, Vo.d);
              }
            }
          }
        }
        Vo.h += this.smootherLerp(Vo.int0, Vo.int1, Vo.qz) * Vo.heightFactor * Vo.cl;
        Vo.sq = this.getNextDepthResolution(Vo.sq, Vo.depth);
        Vo.depth++;
      }
      if (this.squared) {
        Vo.h *= Vo.h;
      }
      Vo.h += Vo.ch;
      return Vo.h * this.heightScale + this.heightOffset;
    }
    getXZLayer(e, t, i) {
      Vo.d = 0;
      Vo.h = 0;
      Vo.sq = this.resolution;
      Vo.sqb = Vo.sq - 1;
      Vo.wx = e / this.cellScaleWorld;
      Vo.wz = t / this.cellScaleWorld;
      Vo.ox = Math.floor(Vo.wx);
      Vo.oz = Math.floor(Vo.wz);
      Vo.px = Vo.wx - Vo.ox;
      Vo.pz = Vo.wz - Vo.oz;
      Vo.cell = this.getCell(Vo.ox, Vo.oz);
      Vo.depth = 0;
      Vo.h = this.heightInitial;
      Vo.heightFactor = 1;
      Vo.ch = 0;
      for (Vo.layer of Vo.cell) {
        if (Vo.depth < i) {
          Vo.sq = this.getNextDepthResolution(Vo.sq, Vo.depth);
          Vo.depth++;
        } else {
          if (Vo.depth == this.depth || Vo.depth > i) {
            break;
          }
          Vo.sx = Vo.px * Vo.sq;
          Vo.sz = Vo.pz * Vo.sq;
          Vo.ix = Math.floor(Vo.sx);
          Vo.ix1 = Vo.ix + 1;
          Vo.iz = Math.floor(Vo.sz);
          Vo.iz1 = Vo.iz + 1;
          Vo.qx = Vo.sx - Vo.ix;
          Vo.qz = Vo.sz - Vo.iz;
          Vo.n0 = this.dotGridGradient(Vo.layer, Vo.ix, Vo.iz, Vo.sx, Vo.sz);
          if (Vo.ix1 < Vo.sq) {
            Vo.n1 = this.dotGridGradient(Vo.layer, Vo.ix1, Vo.iz, Vo.sx, Vo.sz);
          } else {
            Vo.n1 = this.dotGridGradient(this.getCell(Vo.ox + 1, Vo.oz)[Vo.depth], 0, Vo.iz, Vo.sx - Vo.sq, Vo.sz);
          }
          Vo.int0 = this.smootherLerp(Vo.n0, Vo.n1, Vo.qx);
          if (Vo.iz1 < Vo.sq) {
            Vo.n0 = this.dotGridGradient(Vo.layer, Vo.ix, Vo.iz1, Vo.sx, Vo.sz);
            if (Vo.ix1 < Vo.sq) {
              Vo.n1 = this.dotGridGradient(Vo.layer, Vo.ix1, Vo.iz1, Vo.sx, Vo.sz);
            } else {
              Vo.n1 = this.dotGridGradient(this.getCell(Vo.ox + 1, Vo.oz)[Vo.depth], 0, Vo.iz1, Vo.sx - Vo.sq, Vo.sz);
            }
          } else {
            Vo.n0 = this.dotGridGradient(this.getCell(Vo.ox, Vo.oz + 1)[Vo.depth], Vo.ix, 0, Vo.sx, Vo.sz - Vo.sq);
            if (Vo.ix1 < Vo.sq) {
              Vo.n1 = this.dotGridGradient(this.getCell(Vo.ox, Vo.oz + 1)[Vo.depth], Vo.ix1, 0, Vo.sx, Vo.sz - Vo.sq);
            } else {
              Vo.n1 = this.dotGridGradient(this.getCell(Vo.ox + 1, Vo.oz + 1)[Vo.depth], 0, 0, Vo.sx - Vo.sq, Vo.sz - Vo.sq);
            }
          }
          Vo.int1 = this.smootherLerp(Vo.n0, Vo.n1, Vo.qx);
          Vo.heightFactor = this.resolution / Vo.sq;
          if (this.compound) {
            Vo.heightFactor *= Vo.h;
          }
          Vo.cl = 1;
          if (Vo.depth < this.craterLayers) {
            Vo.craterFactor = 1 / ((Vo.depth + 1) * 2);
            Vo.c = this.checkCellCrater(Vo.ox, Vo.oz, Vo.px, Vo.pz, Vo.depth);
            if (Vo.c) {
              Vo.d = (Vo.c.x - Vo.px) * (Vo.c.x - Vo.px) + (Vo.c.z - Vo.pz) * (Vo.c.z - Vo.pz);
              if (Vo.d < Vo.c.r2) {
                Vo.ch -= Vo.c.y * (1 - this.smoothLerpW(1 - Vo.d / Vo.c.r2)) * Vo.craterFactor * 0.5 * Vo.cl;
                Vo.d *= Math.sqrt(Vo.d);
                if (Vo.d < Vo.c.r3) {
                  Vo.d = Vo.d / Vo.c.r3;
                  Vo.ch += Vo.c.y * (1 - this.smootherLerpW(1 - Vo.d)) * Vo.craterFactor * Vo.cl;
                  Vo.cl = Math.min(Vo.cl, Vo.d);
                }
              }
            }
          }
          Vo.h += this.smootherLerp(Vo.int0, Vo.int1, Vo.qz) * Vo.heightFactor * Vo.cl;
          Vo.sq = this.getNextDepthResolution(Vo.sq, Vo.depth);
          Vo.depth++;
        }
      }
      if (this.squared) {
        Vo.h *= Vo.h;
      }
      Vo.h += Vo.ch;
      return Vo.h * this.heightScale + this.heightOffset;
    }
    smootherLerpW(e) {
      return (e * (e * 6 - 15) + 10) * e * e * e * -1 + 1;
    }
    sharpLerpW(e) {
      return 1 - e;
    }
    smoothLerpW(e) {
      return (3 - e * 2) * -1 * e * e + 1;
    }
  };
  var Jo = i.p + "static/media/road_offworld.235fa320.webp";
  var qo = i.p + "static/media/mars_road_base.4b28c294.webp";
  var Ko = i.p + "static/media/mars_surface.4083a724.webp";
  var _o = i.p + "static/media/mars_subsurface.d95fa5d1.webp";
  var $o = i.p + "static/media/mars_surface_bump.65340168.webp";
  var er = i.p + "static/media/mars_cliff_bump.8e6fa674.webp";
  var tr = i.p + "static/media/mars_shale.9fd99ef9.webp";
  var ir = i.p + "static/media/mars_shale_bump.c92f843f.webp";
  var sr = i.p + "static/media/mars_rubble.c8241124.webp";
  var nr = i.p + "static/media/mars_rubble_bump.80ebc535.webp";
  var ar = i.p + "static/media/mars_rock.75c6c859.webp";
  var or = i.p + "static/media/mars_rock_bump.15322551.webp";
  var rr = i.p + "static/media/mars_cliff.3ae2933c.webp";
  var hr = i.p + "static/media/mars_barrier_wide.d7dc8819.webp";
  var lr = i.p + "static/media/venus_road_base.20746f01.webp";
  var dr = i.p + "static/media/venus_surface.38f0fb31.webp";
  var cr = i.p + "static/media/venus_shale.bafde95f.webp";
  var pr = i.p + "static/media/venus_rubble.1f56f6fb.webp";
  var ur = i.p + "static/media/venus_rock.c3115f27.webp";
  var gr = i.p + "static/media/venus_cliff.fbb8e3df.webp";
  var mr = i.p + "static/media/road_venus.61168361.webp";
  var xr = i.p + "static/media/venus_barrier_wide.1b943c45.webp";
  var vr = i.p + "static/media/moon_surface.f0a08f87.webp";
  var wr = i.p + "static/media/moon_rock.47e45865.webp";
  var fr = i.p + "static/media/moon_gravel.b53b019d.webp";
  var br = i.p + "static/media/moon_shale.07a93da8.webp";
  var Ar = i.p + "static/media/moon_cliff.4bb9ff9d.webp";
  var yr = i.p + "static/media/road_moon.c594cb0f.webp";
  var Ir = i.p + "static/media/clouds_01.e03e365b.webp";
  var Sr = i.p + "static/media/clouds_02.840643a8.webp";
  var Mr = i.p + "static/media/ambiance_offworld.41a010f6.mp3";
  var Dr = i.p + "static/media/wind_offworld_02.64ee03d4.mp3";
  var Cr = i.p + "static/media/crossfade_fine.0d1ec73b.webp";
  var kr = i.p + "static/media/crossfade_finest.da758a11.webp";
  const Nr = {
    topography: {
      normal: {
        heightmap: {
          heightScale: 50,
          heightOffset: 500,
          heightInitial: 1.1,
          resolution: 1,
          craterLayers: 2,
          craterDepth: 0.75,
          upscaleFactor: 2.5,
          depth: 4,
          midlineDepth: 5,
          squared: true,
          compound: true
        },
        roadWidth: 3,
        smoothWindow: 7
      },
      hard: {
        heightmap: {
          heightScale: 40,
          heightOffset: 500,
          heightInitial: 1,
          resolution: 2,
          craterLayers: 3,
          craterDepth: 1.5,
          upscaleFactor: 2,
          depth: 5,
          midlineDepth: 5,
          squared: true,
          compound: false
        },
        roadWidth: 2.8,
        smoothWindow: 5
      },
      easy: {
        heightmap: {
          heightScale: 45,
          heightOffset: 500,
          heightInitial: 1.5,
          resolution: 2,
          craterLayers: 2,
          craterDepth: 0.75,
          upscaleFactor: 2,
          depth: 3,
          midlineDepth: 5,
          squared: false,
          compound: true
        },
        roadWidth: 3.2,
        smoothWindow: 7
      },
      casual: {
        heightmap: {
          heightScale: 60,
          heightOffset: 500,
          heightInitial: 1.5,
          resolution: 2,
          craterLayers: 1,
          craterDepth: 0.5,
          upscaleFactor: 2,
          depth: 2,
          midlineDepth: 5,
          squared: false,
          compound: true
        },
        roadWidth: 3.2,
        smoothWindow: 7
      },
      straight: {
        heightmap: {
          heightScale: 45,
          heightOffset: 500,
          heightInitial: 1.5,
          resolution: 2,
          craterLayers: 2,
          craterDepth: 0.5,
          upscaleFactor: 2,
          depth: 3,
          midlineDepth: 5,
          squared: false,
          compound: true
        },
        roadWidth: 3.2,
        smoothWindow: 7
      },
      flat: {
        heightmap: {
          heightScale: 0,
          heightOffset: 50,
          resolution: 1,
          depth: 1,
          upscale: 1
        },
        roadWidth: 20,
        smoothWindow: 7
      }
    },
    weathers: {
      default: {
        audio: {
          ambiance: {
            src: Mr,
            ls: 0.1,
            le: 0.1
          },
          wind: {
            src: Dr,
            ls: 0.07,
            le: 0.07
          }
        },
        water: 11378325,
        col: 16121855,
        hemTop: 6710886,
        hemGround: 16777215,
        skyCol: 5197130,
        skyColFar: 15904116,
        skyMap: Ir,
        amb: 0.2,
        hem: 0.3,
        dir: 0.5,
        fogNear: 0,
        fogFar: 1,
        sunPos: [0, 100, 0]
      },
      mars: {
        audio: {
          ambiance: {
            src: Mr,
            ls: 0.1,
            le: 0.1
          },
          wind: {
            src: Dr,
            ls: 0.07,
            le: 0.07
          }
        },
        col: 16758891,
        skyCol: 11378567,
        skyColFar: 16761989,
        skyMap: null,
        hemTop: 16769727,
        hemGround: 0,
        water: 11378325,
        amb: 0.4,
        hem: 0.2,
        dir: 0.5,
        fogNear: -0.05,
        fogFar: 1,
        sunPos: [0, 100, -75]
      },
      marsRise: {
        col: 5338516,
        skyCol: 2368806,
        skyColFar: 5338516,
        skyMap: null,
        amb: 0,
        hem: 0.25,
        dir: 0.25,
        headlights: true,
        headlightColour: 9694965,
        fogNear: -0.1,
        fogFar: 1,
        sunPos: [0, 100, 200]
      },
      marsNight: {
        col: 1579803,
        skyCol: 1183766,
        skyColFar: 1579803,
        skyMap: null,
        amb: 0.7,
        hem: 0.5,
        dir: 0.2,
        headlights: true,
        headlightColour: 9694965
      },
      venus: {
        audio: {
          ambiance: {
            src: Mr,
            ls: 0.1,
            le: 0.1
          },
          wind: {
            src: Dr,
            ls: 0.1,
            le: 0.1
          }
        },
        col: 14729798,
        skyCol: 12624422,
        skyColFar: 12624422,
        skyMap: Sr,
        water: null,
        amb: 0,
        hem: 0.5,
        dir: 0.5,
        fogNear: -0.1,
        fogFar: 0.5
      },
      venusSet: {
        col: 6049571,
        skyCol: 2366739,
        skyColFar: 6049571,
        skyMap: Sr,
        water: null,
        amb: 0.2,
        hem: 0.6,
        dir: 0.2,
        fogNear: -0.2,
        fogFar: 0.5,
        headlights: true,
        headlightColour: 16773557
      },
      moon: {
        audio: {
          ambiance: {
            src: null,
            ls: 0.1,
            le: 0.1
          },
          wind: {
            src: null,
            ls: 0.07,
            le: 0.07
          }
        },
        col: 1118480,
        skyCol: 1118480,
        skyColFar: 1118480,
        skyMap: null,
        hemTop: 16777215,
        hemGround: 0,
        water: null,
        amb: 2,
        hem: 0,
        dir: 15,
        fogNear: 0.25,
        fogFar: 1,
        sunPos: [-25, 100, 75]
      }
    },
    skins: {
      default: {
        name: "mars",
        weathers: ["mars", "marsRise"],
        surface: Ko,
        subSurface: _o,
        gravel: qo,
        gravelBump: er,
        rock: ar,
        cliff: rr,
        shale: tr,
        shaleBump: ir,
        rubble: sr,
        rubbleBump: nr,
        road: Jo,
        roadBase: qo,
        friction: {
          road: 0.99,
          side: 0.95,
          grass: 0.9
        },
        walls: {
          barrier: hr
        }
      },
      venus: {
        name: "venus",
        weathers: ["venus", "venusSet"],
        surface: lr,
        subSurface: dr,
        gravel: dr,
        cliff: gr,
        rock: ur,
        shale: cr,
        rubble: pr,
        road: mr,
        roadBase: dr,
        water: null,
        friction: {
          road: 0.99,
          side: 0.95,
          grass: 0.9
        },
        walls: {
          barrier: xr
        }
      },
      moon: {
        name: "moon",
        weathers: ["moon"],
        surface: vr,
        subSurface: wr,
        gravel: fr,
        cliff: Ar,
        rock: wr,
        shale: br,
        rubble: null,
        road: yr,
        roadBase: fr,
        water: null,
        friction: {
          road: 0.99,
          side: 0.9,
          grass: 0.8
        },
        walls: {
          barrier: xr
        }
      }
    }
  };
  let jr = new r.F({
    map: nt(Ko, 0)
  });
  jr.userData.surfaceMap = {
    value: null
  };
  jr.userData.surfaceBump = {
    value: nt($o, 0)
  };
  jr.userData.subSurfaceMap = {
    value: null
  };
  jr.userData.shaleMap = {
    value: null
  };
  jr.userData.shaleBump = {
    value: nt(ir, 4)
  };
  jr.userData.rockMap = {
    value: null
  };
  jr.userData.rockBump = {
    value: nt(or, 0)
  };
  jr.userData.cliffMap = {
    value: null
  };
  jr.userData.cliffBump = {
    value: nt(er, 0)
  };
  jr.userData.gravelMap = {
    value: null
  };
  jr.userData.roadBaseMap = {
    value: null
  };
  jr.userData.fadeRockMap = {
    value: nt(Cr, 4)
  };
  jr.userData.fadeFiner = {
    value: nt(kr, 4)
  };
  jr.onBeforeCompile = e => {
    e.uniforms.surfaceMap = zr.userData.surfaceMap;
    e.uniforms.surfaceBump = zr.userData.surfaceBump;
    e.uniforms.subSurfaceMap = zr.userData.subSurfaceMap;
    e.uniforms.shaleMap = zr.userData.shaleMap;
    e.uniforms.shaleBump = zr.userData.shaleBump;
    e.uniforms.rockMap = zr.userData.rockMap;
    e.uniforms.rockBump = zr.userData.rockBump;
    e.uniforms.cliffMap = zr.userData.cliffMap;
    e.uniforms.cliffBump = zr.userData.cliffBump;
    e.uniforms.gravelMap = zr.userData.gravelMap;
    e.uniforms.roadBaseMap = zr.userData.roadBaseMap;
    e.uniforms.fadeRockMap = zr.userData.fadeRockMap;
    e.uniforms.fadeFiner = zr.userData.fadeFiner;
    e.vertexShader = e.vertexShader.replace("#include <displacementmap_pars_vertex>", "\n\nattribute float heightOffset;\nattribute float roadProximity;\nattribute float curvature;\nattribute vec2 wuv;\n\nvarying float height;\nvarying float steepness;\nvarying float roadProx;\nvarying float vCurvature;\nvarying vec2 vWv;\nvarying vec2 vWWv;\n\nuniform sampler2D displacementMap;\nuniform sampler2D fadeFiner;\n\nfloat wuvSize = 150.0;\n\nfloat map(float value, float min1, float max1, float min2, float max2) {\n  return min2 + (value - min1) * (max2 - min2) / (max1 - min1);\n}\n\nvec3 upvec = vec3(0.0,1.0,0.0);\n\n");
    e.vertexShader = e.vertexShader.replace("#include <displacementmap_vertex>", "\n\n  vec4 wPos = modelMatrix * vec4( position, 1.0 );\n  height = wPos.y + heightOffset;\n\n  vUv.x = wPos.x / 10.0;\n  vUv.y = wPos.z / 10.0;\n\n\n  // 0 is perfectly flat, 1 is 90 degrees\n  steepness = 1.0 - dot(normal, upvec);\n  steepness = clamp(steepness * 4.0, 0.0, 1.0);\n\n  // Anything up to 0.8 is 1\n  // 0.8 down to 0.6\n  // 0.6 and under is 0\n\n  // steepness = 1.0 - clamp((steepness - 0.6) / 0.2, 0.0, 1.0);\n  // steepness = 1.0 - map(steepness, 0.2, 0.7, 0.0, 1.0);\n\n  // steepness = 1.0 - steepness;//clamp((steepness * 2.0), 0.0, 1.0);\n  // steepness = map(steepness, 0.0, 1.0, 0.3, 0.7);\n\n  if(roadProximity < 0.0) {\n    roadProx = -roadProximity * 2.0;\n    steepness = 0.0;\n  } else {\n    roadProx = 0.0;\n  }\n  // roadProx = roadProximity;\n\n  // if(roadProx > -1.0) {\n  //   transformed.y += texture2D( fadeFiner, vUv ).r * 0.1;\n  // }\n\n  // MAGIC NUMBERS TO BE TWEAKED BASED ON HEIGHT PARAMETERS\n  if(curvature > 0.0) {\n    vCurvature = min(1.0, curvature * 5.0);\n  } else {\n    vCurvature = max(-1.0, curvature * 5.0);\n  }\n\n  // TODO PASS IN SCALE AS UNIFORM\n  vWv.x = wPos.x / wuvSize;\n  vWv.y = wPos.z / wuvSize;\n\n  vWWv.x = vWv.x / 10.0;\n  vWWv.y = vWv.y / 10.0;\n\n  transformed += vec3(0.0, heightOffset, 0.0);\n\n  // Experimenting with displacement map\n  if(steepness > 0.3) {\n    transformed += normalize( objectNormal ) * ( texture2D( fadeFiner, vUv ).x * (steepness-0.3) * 0.5 );\n  }\n\n");
    e.fragmentShader = e.fragmentShader.replace("#include <map_pars_fragment>", "\n\n  varying float height;\n  varying float steepness;\n  varying float roadProx;\n  varying float vCurvature;\n  varying vec2 vWv;\n  varying vec2 vWWv;\n\n  uniform sampler2D surfaceMap;\n  uniform sampler2D subSurfaceMap;\n  uniform sampler2D surfaceBump;\n  uniform sampler2D shaleMap;\n  uniform sampler2D shaleBump;\n  uniform sampler2D rockMap;\n  uniform sampler2D rockBump;\n  uniform sampler2D cliffMap;\n  uniform sampler2D cliffBump;\n  uniform sampler2D gravelMap;\n  uniform sampler2D gravelBump;\n  uniform sampler2D roadBaseMap;\n  uniform sampler2D fadeRockMap;\n  uniform sampler2D fadeFiner;\n\n\n  vec4 terrainBlend(vec4 tx1, float w1, vec4 tx2, float w2, float depth) {\n    // Perform the blending\n    float ma = max(tx1.a + w1, tx2.a + w2) - depth;\n    float b1 = max(tx1.a + w1 - ma, 0.0);\n    float b2 = max(tx2.a + w2 - ma, 0.0);\n\n    return ((tx1 * b1) + (tx2 * b2)) / (b1 + b2);\n  }\n\n");
    e.fragmentShader = e.fragmentShader.replace("#include <map_fragment>", "\n\n  vec4 texelColor = texture2D( surfaceMap, vUv );\n\n  // Prep textures ahead of blending\n  vec4 surfaceTex = texture2D(surfaceMap, vUv); //vec4(0.7,0.7,0.0,1.0);\n  vec4 subSurfaceTex = texture2D(subSurfaceMap, vUv); //vec4(0.5,0.5,0.0,1.0);\n  vec4 shaleTex = texture2D(shaleMap, vUv);\n\n  vec4 rockTex = texture2D(rockMap, vUv); //vec4(0.3,0.3,0.1,1.0);\n\n  vec4 gravelTex = texture2D(gravelMap, vUv);\n  vec4 cliffTex = texture2D(cliffMap, vUv); //vec4(0.15,0.15,0.0,1.0);\n\n  // Get our fades at different scales\n  float fade0 = texture2D( fadeRockMap, vUv ).r;\n  float fade1 = texture2D( fadeRockMap, vWv ).r;\n  float fade2 = texture2D( fadeRockMap, vWWv ).r;\n\n  // Set alphas from maps etc.\n  float rockFade = texture2D(rockBump, vWv).r;\n  rockTex.a = texture2D(rockBump, vUv).r;\n  gravelTex.a = texture2D(gravelBump, vUv).r;\n  cliffTex.a = texture2D(cliffBump, vUv).r;\n  surfaceTex.a = texture2D(surfaceBump, vUv).r;\n  shaleTex.a = texture2D(shaleBump, vUv).r;\n\n  subSurfaceTex.a = fade1;\n\n  float roadProx2 = 1.0 - max(0.0, min(1.0, roadProx*0.25));\n\n  float w;\n\n  //// SAND/SURFACE\n\n  texelColor = mix(surfaceTex, subSurfaceTex, max(0.0,vCurvature-0.5)*fade2);\n\n  //// SHALE\n\n  if(vCurvature >= fade2) {\n    w = (vCurvature - fade2 * fade1) * roadProx2;\n\n    if(fade1 > 0.5) {\n      w *= 1.0 - (fade1 - 0.5) * 2.0;\n    }\n\n    w = min(0.6, w);\n    texelColor.a = 0.5;\n    texelColor = terrainBlend(texelColor, 1.0 - w, shaleTex, w, 0.1);\n  } else if(fade2 > 0.25) {\n    w = (fade2 - 0.25) * roadProx2;\n    texelColor = terrainBlend(texelColor, 1.0 - w, shaleTex, w, 0.1);\n  }\n\n  //// ROCK OUTCROPS\n\n  w = max(-0.8, ((vCurvature - fade2) * max(0.5, fade1))) * roadProx2;\n  rockTex.a -= rockFade;\n\n  if(w < 0.0) {\n    texelColor.a = 0.25 + fade2; //max(0.75, fade1);\n    texelColor = terrainBlend(texelColor, 1.0+w, rockTex, -w, 0.2);\n  } else if(fade1 > 0.5) {\n    texelColor.a = 0.25 + fade2;\n    w = (fade1 - 0.5) * 2.0;\n    texelColor = terrainBlend(texelColor, 1.0-w, rockTex, w, 0.2);\n  }\n\n  //// CLIFFS\n\n  if(steepness > 0.2) {\n    w = (steepness-0.2) + fade1 * 0.2;\n    texelColor = terrainBlend(texelColor, 1.0-w, cliffTex, w, 0.2);\n  }\n\n  //// ROAD PROXIMITY\n\n  if(roadProx > 0.0) {\n    w = min(1.0, (roadProx/2.5) - fade1*fade0);\n    texelColor = terrainBlend(texelColor, 1.0-w, gravelTex, w, 0.5);\n  }\n\n  texelColor.a = 1.0;\n\n  diffuseColor *= texelColor;\n\n");
    return e;
  };
  const zr = jr;
  const Or = (e, t) => {
    Pr = Tr[Math.floor((e + t) / 2)];
    Rr = Lr[e];
    Gr = Ot;
    Wr();
  };
  const Lr = [5, 10, 15, 20];
  let Rr = 10;
  const Tr = [500, 1000, 2000, 3000];
  let Pr = 1000;
  let Gr = 32;
  const Br = [];
  const Wr = () => {
    Br.length = 0;
    let e;
    let t = new window.alea("bump");
    for (let i = 0; i < Gr; i++) {
      e = [];
      for (let i = 0; i < Gr; i++) {
        e.push(t() * 0.1);
      }
      e.push(e[0]);
      Br.push(e);
    }
    Br.push(Br[0]);
  };
  Or(rt, ht);
  Wr();
  var Fr = Nr;
  var Er = {
    rock: {
      src: i(42),
      obj: null
    }
  };
  var Zr = class {
    constructor(e, t) {
      this.loader = new ln.a();
      this.assetCount = Object.keys(e).length;
      this.loadCount = 0;
      this.onComplete = t;
      this.loadedAssets = {};
      for (let i in e) {
        this.loader.load(e[i].src.default, e => {
          this.loadedAssets[i] = e;
          this.onLoaded(i);
        });
      }
    }
    onLoaded(e) {
      if (++this.loadCount >= this.assetCount) {
        this.onComplete(this.loadedAssets);
      }
    }
  };
  var Hr = i.p + "static/media/marsmarker.6a313c62.obj";
  const Qr = {
    black: new r.D({
      color: 5588019
    }),
    reflect: new r.D({
      color: 2293725,
      emissive: 2293725,
      emissiveIntensity: 0.2
    })
  };
  var Yr = class extends cn {
    constructor(...e) {
      super(...e);
      this.geoSource = Hr;
      this.objectType = "VergeMarker";
      this.materials = Qr;
    }
  };
  var Vr = i.p + "static/media/marsbarrier.c460e93d.obj";
  const Ur = {
    black: new r.D({
      color: 5588019
    }),
    reflect: new r.D({
      color: 2293725,
      emissive: 2293725,
      emissiveIntensity: 0.75
    })
  };
  const Xr = {
    VergeMarker: {
      class: Yr,
      geo: null
    },
    BarrierMarker: {
      class: class extends cn {
        constructor(...e) {
          super(...e);
          this.geoSource = Vr;
          this.objectType = "BarrierMarker";
          this.materials = Ur;
        }
      },
      geo: null
    }
  };
  const Jr = "BarrierMarker";
  var qr = new class {
    constructor() {
      this.lastRepositionIndex = 0;
      this.pools = {};
      this.active = [];
      this.loadingQueue = [];
      this.getHeightAt = () => {};
      this.loadCounter = 0;
      this.didLoadBound = this.didLoad.bind(this);
      this.addObjectBound = this.addObject.bind(this);
      this.container = new r.G();
      this.container.matrixAutoUpdate = false;
      this.loadingQueue = [];
    }
    destroy() {
      this.loadingQueue.length = 0;
      for (let t in this.pools) {
        var e;
        for (let e of this.pools[t]) {
          e.destroy();
        }
        if ((e = Xr[t].geo) !== null && e !== undefined) {
          e.destroy();
        }
      }
      for (let t of this.active) {
        t.destroy();
      }
      this.active.length = 0;
      this.pools = {};
      while (this.container.children.length) {
        this.container.remove(this.container.children[0]);
      }
    }
    initialise(e) {
      this.getHeightAt = e;
      this.initLibrary();
    }
    reset(e) {
      this.getHeightAt = e;
    }
    initLibrary() {
      for (let e in Xr) {
        this.loadObject(e);
        this.pools[e] = [];
      }
    }
    loadObject(e) {
      let t = Xr[e];
      let i = new t.class();
      i.initialiseGeometry(() => {
        t.geo = i;
        this.didLoad();
      });
    }
    didLoad() {
      this.loadCounter++;
      if (this.loadCounter >= Object.keys(Xr).length) {
        while (this.loadingQueue.length) {
          let e = this.loadingQueue.pop();
          this.addObject(...e);
        }
      }
    }
    addCustom(e, t, i, s, n = null) {
      n ||= 5;
      if (si.vehicleIndex > s + n) {
        return;
      }
      let a;
      e.keyName = null;
      e.worldPosition = t.clone();
      e.position.subVectors(e.worldPosition, this.container.position);
      e.rotation.y = i;
      e.visible = true;
      e.retireIndex = s + n;
      this.container.add(e);
      a = 0;
      for (; a < this.active.length && !(this.active[a].retireIndex > e.retireIndex); a++);
      this.active.splice(a, 0, e);
    }
    addObject(e, t, i, s, n = null) {
      if (!(e in Xr)) {
        console.error("Unrecognised roadside object type ", e);
        return;
      }
      if (!Xr[e].geo) {
        this.loadingQueue.push([e, t, i, s, n]);
        return;
      }
      let a;
      let o;
      if (this.pools[e].length) {
        a = this.pools[e].pop();
      } else {
        a = Xr[e].geo.clone();
        this.container.add(a);
        hn["roadside-objects"]++;
      }
      a.keyName = e;
      a.worldPosition.copy(t);
      a.position.subVectors(a.worldPosition, this.container.position);
      a.rotation.y = i;
      a.visible = true;
      a.retireIndex = s + 5;
      if (n !== null) {
        a.setVariant(n);
      }
      o = 0;
      for (; o < this.active.length && !(this.active[o].retireIndex > a.retireIndex); o++);
      this.active.splice(o, 0, a);
      return a;
    }
    update() {
      if (this.active.length && si.vehicleIndex >= this.active[0].retireIndex) {
        let e = this.active.shift();
        e.visible = false;
        if (e.keyName) {
          this.pools[e.keyName].push(e);
        } else {
          this.container.remove(e);
        }
      }
      if (si.vehicleIndex - this.lastRepositionIndex > 100) {
        this.container.position.x = si.vehicleNode.p.x;
        this.container.position.z = si.vehicleNode.p.z;
        this.container.updateMatrix();
        for (let e of this.container.children) {
          e.position.subVectors(e.worldPosition, this.container.position);
        }
        this.lastRepositionIndex = si.vehicleIndex;
      }
    }
  }();
  const Kr = 0.8;
  const _r = 151;
  const $r = 0.65;
  const eh = ((e, t = 0.75, i = 0, s = null, n = null, a = false) => {
    let o = new r.F({
      map: $e(e, i, r.O),
      alphaTest: t,
      side: r.k,
      depthTest: true,
      roughness: 1,
      flatShading: true
    });
    if (s) {
      o.normalMap = $e(s, i);
    }
    o.onBeforeCompile = tt;
    return o;
  })(null, 0.75, 8, null, null, true);
  const th = {};
  class ih extends Ln {
    constructor(e = null) {
      super();
      this.p = new r.W();
      this.ni = 0;
      this.mapSource = null;
      this.normSource = null;
      this.material = eh;
      this.mesh = new r.B(ih.getGeo(), this.material);
      this.mesh.matrixAutoUpdate = false;
      this.mesh.geometry.setDrawRange(0, 0);
      this.posAttribute = this.mesh.geometry.attributes.position;
      this.posArr = this.posAttribute.array;
      this.uvAttribute = this.mesh.geometry.attributes.uv;
      this.uvArr = this.uvAttribute.array;
      if (e) {
        this.drawSegment(e);
      }
      this.applyMaterial();
    }
    applyMaterial() {
      if (this.mapSource) {
        this.material.map = nt(this.mapSource, 4);
      }
      if (this.normSource) {
        this.material.normalMap = nt(this.normSource, 4);
      }
    }
    setMap(e) {
      this.material.map = e;
    }
    drawSegment(e) {
      this.seg = e;
      this.drawNode = this.seg.startNode;
      this.pi = 0;
      this.ui = 0;
      this.ni = 0;
      this.ox = this.seg.startNode.p.x;
      this.oz = this.seg.startNode.p.z;
      this.uvDist = 0;
      this.side = Math.sign(e.distance);
      return this.drawNextNode();
    }
    drawNextNode() {
      th.dnp = this.drawNode.p;
      if (this.ni > 0) {
        this.bounds.maxX = Math.max(this.bounds.maxX, th.dnp.x - this.ox);
        this.bounds.minX = Math.min(this.bounds.minX, th.dnp.x - this.ox);
        this.bounds.maxY = Math.max(this.bounds.maxY, th.dnp.y);
        this.bounds.minY = Math.min(this.bounds.minY, th.dnp.y);
        this.bounds.maxZ = Math.max(this.bounds.maxZ, th.dnp.z - this.oz);
        this.bounds.minZ = Math.min(this.bounds.minZ, th.dnp.z - this.oz);
      } else {
        this.bounds.maxX = th.dnp.x - this.ox;
        this.bounds.minX = th.dnp.x - this.ox;
        this.bounds.maxY = th.dnp.y;
        this.bounds.minY = th.dnp.y;
        this.bounds.maxZ = th.dnp.z - this.oz;
        this.bounds.minZ = th.dnp.z - this.oz;
      }
      th.j = 0;
      for (; th.j < this.drawNode.ps.length; th.j += 2) {
        th.pj = this.drawNode.ps[th.j];
        th.nj = this.drawNode.ns[th.j];
        th.x = th.pj.x + th.nj.x * this.seg.distance;
        th.x1 = th.x + th.nj.x * 0.1 * this.side;
        th.z = th.pj.z + th.nj.z * this.seg.distance;
        th.z1 = th.z + th.nj.z * 0.1 * this.side;
        this.posArr[this.pi++] = th.x1 - this.ox;
        this.posArr[this.pi++] = th.pj.y;
        this.posArr[this.pi++] = th.z1 - this.oz;
        this.posArr[this.pi++] = th.x - this.ox;
        this.posArr[this.pi++] = th.pj.y + 0.52;
        this.posArr[this.pi++] = th.z - this.oz;
        this.posArr[this.pi++] = th.x - this.ox;
        this.posArr[this.pi++] = th.pj.y + 0.7200000000000001;
        this.posArr[this.pi++] = th.z - this.oz;
        this.posArr[this.pi++] = th.x1 - this.ox;
        this.posArr[this.pi++] = th.pj.y + Kr;
        this.posArr[this.pi++] = th.z1 - this.oz;
      }
      this.ni++;
      this.drawNode = this.drawNode.next;
      return !(this.drawNode.i < this.seg.endNode.i) && (th.pj = this.drawNode.p, th.nj = this.drawNode.n, th.x = th.pj.x + th.nj.x * this.seg.distance, th.z = th.pj.z + th.nj.z * this.seg.distance, th.x1 = th.x + th.nj.x * 0.1 * this.side, th.z1 = th.z + th.nj.z * 0.1 * this.side, this.posArr[this.pi++] = th.x1 - this.ox, this.posArr[this.pi++] = th.pj.y, this.posArr[this.pi++] = th.z1 - this.oz, this.posArr[this.pi++] = th.x - this.ox, this.posArr[this.pi++] = th.pj.y + 0.52, this.posArr[this.pi++] = th.z - this.oz, this.posArr[this.pi++] = th.x - this.ox, this.posArr[this.pi++] = th.pj.y + 0.7200000000000001, this.posArr[this.pi++] = th.z - this.oz, this.posArr[this.pi++] = th.x1 - this.ox, this.posArr[this.pi++] = th.pj.y + Kr, this.posArr[this.pi++] = th.z1 - this.oz, this.mesh.geometry.setDrawRange(0, this.seg.length * 5 * 6 * 3), this.computeBoundingSphere(), this.mesh.geometry.boundingSphere = this.boundingSphere, this.mesh.position.set(this.ox, -0.1, this.oz), this.posAttribute.needsUpdate = true, this.mesh.visible = true, this.mesh.updateMatrix(), this.seg.contiguousStart || (this.p.x = this.posArr[0] + this.mesh.position.x, this.p.y = this.posArr[1], this.p.z = this.posArr[2] + this.mesh.position.z, qr.addObject(Jr, this.p, Math.PI + Math.PI / 2 * this.side - this.seg.startNode.a, this.seg.startNode.i)), true);
    }
    retire() {
      this.mesh.visible = false;
    }
    computeBoundingSphere() {
      th.minX = this.bounds.minX;
      th.maxX = this.bounds.maxX;
      th.minY = this.bounds.minY;
      th.maxY = this.bounds.maxY;
      th.minZ = this.bounds.minZ;
      th.maxZ = this.bounds.maxZ;
      this.boundingSphere.center.x = (th.minX + th.maxX) / 2;
      this.boundingSphere.center.y = (th.minY + th.maxY) / 2;
      this.boundingSphere.center.z = (th.minZ + th.maxZ) / 2;
      this.boundingSphere.radius = Math.sqrt((th.maxX - th.minX) * (th.maxX - th.minX) + (th.maxY - th.minY) * (th.maxY - th.minY) + (th.maxZ - th.minZ) * (th.maxZ - th.minZ)) / 2 + 10;
    }
    static getNorms() {
      let e = [];
      for (let t = 0; t < _r; t++) {
        e.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      }
      return e;
    }
    static getUV() {
      let e = [];
      let t = 0;
      for (let i = 0; i < _r; i++) {
        t = i * 0.4;
        e.push(t, 0, t, $r, t, 0.9, t, 1);
      }
      return e;
    }
    static getGeo() {
      let e = new r.g();
      e.setIndex(ih.getIndex());
      e.setAttribute("position", new r.o(new Float32Array(1812), 3));
      e.attributes.position.setUsage(r.l);
      e.setAttribute("uv", new r.o(new Float32Array(ih.getUV()), 2));
      let t = new Float32Array(ih.getNorms());
      e.setAttribute("normal", new r.o(t, 3));
      return e;
    }
    static getIndex() {
      let e;
      let t;
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      let h = [];
      for (let l = 0; l < _r; l++) {
        e = l * 4;
        t = e + 1;
        i = e + 2;
        s = e + 3;
        n = (l + 1) * 4;
        a = n + 1;
        o = n + 2;
        r = n + 3;
        h.push(e, t, n, t, a, n, t, i, a, i, o, a, i, s, o, s, r, o);
      }
      return h;
    }
  }
  class sh extends Zn {
    generate(e) {
      let t = e.prev;
      for (e = e.next; this.test(t) && t.prev && t.i > this.prev.endNode.i;) {
        t = t.prev;
      }
      for (t.i - this.prev.endNode.i < 4 && (t = this.prev.endNode); this.test(e) && e.i - t.i < Kt;) {
        e = e.next;
      }
      let i = new En(t, e, this.typeID, (t.w + Ut) * this.side);
      if (this.prev.endNode.i == t.i && this.prev.type == i.type) {
        this.prev.contiguousEnd = true;
        i.contiguousStart = true;
        i.distance = this.prev.distance;
      }
      return i;
    }
    testGenLeft(e) {
      return !e.bridge && e.lWallDist == null && e.i >= this.prevLeft.endNode.i && (e.g < -1.25 || e.g < 0 && e.da > 0.25 && e.h < 0.6);
    }
    testGenRight(e) {
      return !e.bridge && e.rWallDist == null && e.i >= this.prevRight.endNode.i && (e.g > 1.25 || e.g > 0 && e.da < -0.25 && e.h < 0.6);
    }
    testLeft(e) {
      return !e.bridge && e.p.y > 3 && (e.g < -0.75 || e.g < 0.1 && e.da < -0.05 && e.h < 0.6);
    }
    testRight(e) {
      return !e.bridge && e.p.y > 3 && (e.g > 0.75 || e.g > -0.1 && e.da > 0.05 && e.h < 0.6);
    }
  }
  const nh = {
    Barrier: 0
  };
  const ah = [ih];
  var oh = class {
    constructor(e) {
      this.stagedSegments = [];
      this.activeSegments = [];
      this.count = 0;
      this.prevWasContiguous = false;
      this.getHeightAt = e;
      this.container = new r.G();
      this.segments = [];
      this.initPools();
    }
    initialise() {
      this.renderIndex = si.vehicleIndex;
      this.genNode = si.vehicleNode;
      this.genIndex = si.vehicleIndex;
      this.genNodeLeft = si.vehicleNode;
      this.genNodeRight = si.vehicleNode;
      this.barrierGenerator = new sh(si.vehicleNode, nh.Barrier);
      this.segments.length = 0;
      do {
        this.updateGeneration();
      } while (this.genIndex < si.vehicleIndex + Jt);
      while (this.segments.length > 0 && si.vehicleIndex + qt >= this.segments[0].startNode.i) {
        this.drawNextSegment();
      }
      do {
        this.updateStaged();
      } while (this.stagedSegments.length);
    }
    reset(e) {
      this.getHeightAt = e;
      this.resetPools();
      this.initialise();
    }
    initPools() {
      this.pools = [];
      let e;
      let t;
      let i = Object.keys(nh).length;
      for (e = 0; e < i; e++) {
        t = new ah[e](null, this.getHeightAt);
        this.container.add(t.mesh);
        this.pools.push([t]);
      }
    }
    resetPools() {
      while (this.activeSegments.length) {
        this.retireSegment(this.activeSegments.shift());
      }
    }
    setSkin(e) {}
    handleMidlineReset() {
      if (si.tail.i < this.genNodeLeft.i || si.tail.i < this.genNodeRight.i) {
        console.error("Wall controller must handle reset gracefully");
        this.genNodeLeft = si.tail;
        this.genNodeRight = si.tail;
        this.renderIndex = si.tail.i;
      }
    }
    updateGeneration() {
      this.genIndex++;
      if (this.genNodeLeft.i < this.genIndex) {
        this.genNodeLeft = this.genNodeLeft.next;
        this.checkGenerateLeftSegment();
      }
      if (this.genNodeRight.i < this.genIndex) {
        this.genNodeRight = this.genNodeRight.next;
        this.checkGenerateRightSegment();
      }
    }
    update() {
      for (this.updateGeneration(); this.segments.length > 0 && si.vehicleIndex + qt >= this.segments[0].startNode.i;) {
        this.drawNextSegment();
      }
      if (this.activeSegments.length) {
        while (si.vehicleIndex > this.activeSegments[0].endNode.i + 10 && (this.retireSegment(this.activeSegments.shift()), this.activeSegments.length != 0));
      }
    }
    updateStaged() {
      if (this.stagedSegments.length && this.stagedSegments[0].drawNextNode()) {
        this.stagedSegments.shift();
        hn.walls = this.activeSegments.length + " (" + this.stagedSegments.length + ")";
      }
    }
    checkGenerateLeftSegment() {
      this.addLeftSegment(this.barrierGenerator.generateLeft(this.genNodeLeft));
    }
    checkGenerateRightSegment() {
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
    }
    getSegmentObject(e) {
      let t;
      if (this.pools[e].length) {
        t = this.pools[e].pop();
      } else {
        t = new (0, ah[e])(null, this.getHeightAt);
        this.container.add(t.mesh);
      }
      return t;
    }
    drawNextSegment() {
      let e = this.segments.shift();
      let t = this.getSegmentObject(e.type);
      if (!t.drawSegment(e)) {
        this.stagedSegments.push(t);
      }
      e.obj = t;
      this.activeSegments.push(e);
      hn.walls = this.activeSegments.length + " (" + this.stagedSegments.length + ")";
    }
    retireSegment(e) {
      e.obj.retire();
      this.pools[e.type].push(e.obj);
      hn.walls = this.activeSegments.length + " (" + this.stagedSegments.length + ")";
    }
    disable() {
      this.container.visible = false;
    }
    enable() {
      this.container.visible = true;
    }
  };
  const rh = new r.F({
    map: null
  });
  const hh = new class {
    constructor() {
      this.loader = new ln.a();
      this.meshes = [];
      this.template = null;
      let e = nt(nr);
      rh.map = e;
      rh.bumpMap = e;
      rh.bumpScale = 0.02;
    }
    getInstancedMesh(e) {
      let t = new r.u(Er.rock.geo.clone(), rh, e);
      t.matrixAutoUpdate = false;
      t.instanceMatrix.setUsage(r.l);
      if (!this.template) {
        this.meshes.push();
      }
      return t;
    }
  }();
  class lh extends ro {
    constructor() {
      super();
      this.index = 0;
      this.mesh = hh.getInstancedMesh(Pr);
      this.mesh.receiveShadow = true;
      this.retireNodeIndex = -1;
      this.showNodeIndex = 0;
    }
  }
  lh.typeName = "rubble";
  lh.rubbleController = hh;
  var dh = new ho(lh, Pr, Rr);
  const ch = new r.G();
  const ph = new Hn(119);
  const uh = new Hn(47, 6.28);
  const gh = new Hn(119, 0.7, -0.1);
  const mh = {};
  const xh = (e, t, i, s) => {
    mh.x = Math.round((e - i.x) / Tt * Gr);
    mh.z = Math.round((t - i.z) / Tt * Gr);
    if (mh.x < 0) {
      mh.x += Gr;
    } else if (mh.x >= Gr) {
      mh.x -= Gr;
    }
    if (mh.z < 0) {
      mh.z += Gr;
    } else if (mh.z >= Gr) {
      mh.z -= Gr;
    }
    return Br[mh.x][mh.z];
  };
  class vh extends ri {
    constructor(...e) {
      super(...e);
      this.rubbleProb = 0.05;
      this.rubbleProb = 100 / (this.res1 * this.res1);
    }
    lerpHeight(e, t, i) {
      i.ga = Math.abs(i.g);
      i.w += Ut + i.ga * 0.25;
      let s = 0;
      let n = (1 - Math.max(0.25, Math.min(0.5, i.ga * 0.25))) * 16;
      if (i.d < i.w + n) {
        if (i.d < i.w) {
          s = i.y;
          if (i.d < i.w - 1) {
            s += xh(e, t, this.originPos, this.res) * 0.15;
          } else {
            s += xh(e, t, this.originPos, this.res) * (1 - (i.w - i.d));
          }
        } else {
          let a = Math.max(0, Math.min(1, (i.d - i.w) / n));
          a = vh.hockeyLerp(a);
          s = this.heightmap.getXZ(e, t);
          s = s * a + i.y * (1 - a) + xh(e, t, this.originPos, this.res) * Math.max(0, Math.min(1, 1 - (i.d - i.w) / n));
        }
      } else {
        s = this.heightmap.getXZ(e, t);
      }
      return s;
    }
    postProcessRow(e) {
      if (dh.active) {
        this.placeRubbleRow(e);
      }
    }
    placeRubbleRow(e) {
      let t;
      let i;
      let s;
      let n;
      let a;
      let o;
      for (let r = 0; r < this.res; r++) {
        t = e * this.res1 + r;
        s = this.heights[t];
        i = this.signedRoadProx[t];
        n = [this.norms[t * 3], this.norms[t * 3 + 1], this.norms[t * 3 + 2]];
        a = i > 0.2 && i < 20 ? this.grads[t] < 0.1 ? 1 : 0.1 - this.grads[t] : 0;
        o = gh.next();
        a *= Math.abs(this.curves[t]);
        if (a * this.rubbleProb > ph.next()) {
          s -= i < Ut ? Ut - i : i / 20 * 0.2;
          s -= o * 0.1;
          ch.position.set((this.coords.x + e / this.res) * Tt + (ph.next() - 0.5), s - this.grads[t] / 2, (this.coords.z + r / this.res) * Tt + (ph.next() - 0.5));
          ch.scale.set(o, o, o);
          ch.rotation.y = uh.next();
          ch.rotation.x = uh.next();
          ch.updateMatrix();
          dh.addInstance(this.lod, ch.matrix, 0, this.originIndex, ch.position, n);
        }
      }
    }
    postProcessCell() {}
    display() {
      super.display();
      if (this.lod == 1 && this.tileset.mesh.visible) {
        dh.updateCurrentInstance(1);
      }
    }
  }
  vh.paved = false;
  var wh = vh;
  var fh = class extends ci {};
  var bh = i.p + "static/media/earthrise.c3eff6a4.webp";
  class Ah extends pi {
    constructor(e) {
      super();
      this.groundMaterial = zr;
      this.nearGridCell = wh;
      this.farGridCell = fh;
      this.skinList = Object.keys(Fr.skins);
      this.skinIndex = 0;
      this.weatherList = Object.keys(Fr.weathers);
      this.weatherIndex = 0;
      this.skinWeatherList = [];
      this.weatherOverride = false;
      this.topoList = Object.keys(Fr.topography);
      this.topoIndex = 0;
      this.ambiantAudio = null;
      this.windAudio = null;
      this.cachedTextures = {
        default: {}
      };
      this.hasRubble = true;
      this.lastVehicleIndex = 0;
      this.loadState = {
        init: false,
        assets: false,
        walls: false,
        reset: true,
        progress: 0
      };
      this.p = new r.W();
      this.curWeatherIndex = 0;
      this.audioLerp = 0;
      this.onToggleBarriersBound = this.onToggleBarriers.bind(this);
      this.getHeightAt = e;
      this.container = new r.G();
      this.config = Fr;
    }
    updateConfig(e, t) {
      Or(e, t);
      dh.revert(Pr, Rr);
    }
    destroy() {
      var e;
      var t;
      ie.removeListener("Barriers", this.onToggleBarriersBound);
      qr.destroy();
      if ((e = this.ambientAudio) !== null && e !== undefined) {
        e.stop();
      }
      if ((t = this.windAudio) !== null && t !== undefined) {
        t.stop();
      }
      this.container.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
        }
      });
      this.container.clear();
      for (let i in this.cachedTextures) {
        for (let e in this.cachedTextures[i]) {
          if (this.cachedTextures[i][e].isTexture) {
            this.cachedTextures[i][e].dispose();
          } else {
            for (let t in this.cachedTextures[i][e]) {
              if (this.cachedTextures[i][e][t].isTexture) {
                this.cachedTextures[i][e][t].dispose();
              }
            }
          }
        }
      }
      delete this.cachedTextures;
      this.destroyAssets();
      dh.destroy();
    }
    initialise(e, t, i) {
      var s;
      this.seed = e;
      let n = t.topography;
      this.topoIndex = this.topoList.indexOf(n);
      if ((s = this.heightmap) !== null && s !== undefined) {
        s.destroy();
      }
      this.heightmap = new Xo(e, Fr.topography[n].heightmap);
      this.loadState.init = false;
      this.loadState.progress = 0;
      bt(Fr.topography[n].smoothWindow);
      Vt(Fr.topography[n].roadWidth);
      this.hasRubble = jh.value.detailLodIndex > 0;
      if (!this.loadState.assets) {
        new Zr(Er, this.onAssetsLoaded.bind(this));
      }
      i();
    }
    onGridReady() {
      dh.updateVisible();
    }
    reset(e, t, i) {
      this.loadState.reset = false;
      this.initialise(e, t, () => {
        this.loadState.init = true;
        i();
      });
    }
    destroyAssets() {
      for (let e in Er) {
        Er[e].geo.dispose();
      }
    }
    onAssetsLoaded(e) {
      for (let t in Er) {
        Er[t].geo = e[t].children[0].geometry;
      }
      dh.revert(Pr, Rr);
      this.loadState.assets = true;
    }
    loader() {
      if (this.loadState.init) {
        if (this.loadState.assets) {
          if (this.loadState.walls) {
            if (!this.loadState.reset) {
              this.lastVehicleIndex = si.vehicleIndex;
              this.wallController.reset(this.getHeightAt);
              qr.reset(this.getHeightAt);
              this.loadState.reset = true;
            }
            dh.revert(Pr, Rr);
            return 1;
          } else {
            this.wallController = new oh(this.getHeightAt);
            this.wallController.initialise();
            this.container.add(this.wallController.container);
            this.loadState.walls = true;
            ie.addListener("Barriers", this.onToggleBarriersBound);
            this.onToggleBarriers(ie.Barriers);
            return 0.9;
          }
        } else {
          this.loadState.walls = false;
          return 0.7;
        }
      } else {
        this.lastVehicleIndex = si.vehicleIndex;
        if (!this.earthrise) {
          this.earthrise = new r.B(new r.J(10, 10), new r.C({
            map: nt(bh),
            fog: false,
            depthTest: false,
            alphaTest: 0.5,
            side: r.k
          }));
          this.earthrise.renderOrder = -1;
          this.earthrise.rotation.y = -Math.PI / 2;
          this.container.add(this.earthrise);
        }
        qr.initialise(this.getHeightAt);
        this.container.add(qr.container);
        if (this.hasRubble) {
          this.container.add(dh.container);
        }
        dh.active = this.hasRubble;
        this.loadState.init = true;
        return 0.3;
      }
    }
    handleMidlineReset() {
      this.wallController.handleMidlineReset();
    }
    update() {
      if (this.earthrise.visible) {
        this.earthrise.position.x = Xs.position.x + 100;
        this.earthrise.position.y = Xs.position.y + 15;
        this.earthrise.position.z = Xs.position.z;
      }
      if (si.vehicleIndexDidChange) {
        do {
          this.lastVehicleIndex++;
          this.wallController.update();
          qr.update();
          if (this.hasRubble) {
            dh.updateVisible();
          }
        } while (this.lastVehicleIndex < si.vehicleIndex);
      }
      this.wallController.updateStaged();
    }
    nextSkin() {
      this.setSkin(this.skinList[++this.skinIndex % this.skinList.length]);
    }
    setTopography(e) {
      window.localStorage.setItem("config-scene-topography", e);
    }
    nextTopography() {
      this.setTopography(this.topoList[++this.topoIndex % this.topoList.length]);
    }
    loadGroundMaterialSkin(e, t, i, s, n = 4) {
      if (this.skin[e]) {
        i[e] ||= nt(this.skin[e], n);
        zr.userData[t].value = i[e];
      } else {
        s[e] ||= nt(Fr.skins.default[e], n);
        zr.userData[t].value = s[e];
      }
    }
    getSkinName(e) {
      return Fr.skins[e]?.name || e;
    }
    setScene(e) {
      this.setSkin(e.skin);
      this.setWeatherIndex(e.weatherIndex % this.skinWeatherList.length);
    }
    sanitiseConfig(e) {
      super.sanitiseConfig(e);
      e.set("weatherIndex", 0, true);
    }
    setSkin(e) {
      this.skinName = e;
      this.earthrise.visible = e == "moon";
      let t = Fr.skins.default;
      this.skin = Fr.skins[e];
      this.cachedTextures[e] ||= {};
      let i = this.cachedTextures[e];
      let s = this.cachedTextures.default;
      this.loadGroundMaterialSkin("surface", "surfaceMap", i, s);
      this.loadGroundMaterialSkin("subSurface", "subSurfaceMap", i, s);
      this.loadGroundMaterialSkin("shale", "shaleMap", i, s, 8);
      this.loadGroundMaterialSkin("gravel", "gravelMap", i, s);
      this.loadGroundMaterialSkin("rock", "rockMap", i, s);
      this.loadGroundMaterialSkin("cliff", "cliffMap", i, s);
      this.loadGroundMaterialSkin("roadBase", "roadBaseMap", i, s);
      zr.uniformsNeedUpdate = true;
      if (this.skin.road) {
        i.road ||= nt(this.skin.road, 8);
        Xt.map = i.road;
      } else {
        s.road ||= nt(t.road, 8);
        Xt.map = s.road;
      }
      if (this.skin.rubble) {
        i.rubble ||= nt(this.skin.rubble, 2);
        dh.container.visible = true;
        rh.map = i.rubble;
      } else {
        dh.container.visible = false;
      }
      if (this.skin.walls) {
        i.walls ||= {};
        s.walls ||= {};
        eh.visible = true;
        if ("barrier" in this.skin.walls) {
          if (this.skin.walls.barrier == null) {
            eh.visible = false;
          }
          i.walls.barrier ||= nt(this.skin.walls.barrier, 4);
          eh.map = i.walls.barrier;
        } else {
          if (!s.walls.barrer) {
            s.walls.barrier = nt(t.walls.barrier, 4);
          }
          eh.map = s.walls.barrier;
        }
      } else {
        s.walls ||= {};
        s.walls.barrier ||= nt(t.walls.barrier, 4);
        eh.map = s.walls.barrier;
      }
      if (this.skin.friction) {
        Ft(this.skin.friction.road);
        Zt(this.skin.friction.side);
        Qt(this.skin.friction.grass);
      } else {
        Ft(1.4);
        Zt(0.95);
        Qt(0.85);
      }
      this.weatherOverride = false;
      if (this.skin.weathers) {
        this.weatherOverride = true;
        this.skinWeatherList = this.skin.weathers;
        this.setWeather(this.skinWeatherList[this.curWeatherIndex % this.skinWeatherList.length]);
      } else {
        this.setWeather(this.weatherList[this.curWeatherIndex % this.weatherList.length]);
      }
    }
    setWeatherIndex(e) {
      this.curWeatherIndex = e;
      if (this.weatherOverride) {
        this.setWeather(this.skinWeatherList[e]);
      } else {
        this.setWeather(this.weatherList[e]);
      }
    }
    nextWeather() {
      if (this.weatherOverride) {
        this.setWeather(this.skinWeatherList[++this.weatherIndex % this.skinWeatherList.length]);
      } else {
        this.setWeather(this.weatherList[++this.weatherIndex % this.weatherList.length]);
      }
    }
    updateAudio() {
      var e;
      var t;
      this.t = Math.min(1, Xs.speed / 35);
      this.t *= this.t;
      this.t *= en.wind;
      this.interiorVol = Js.value ? 0.33 : 1;
      this.audioLerp = this.audioLerp * 0.9 + this.t * 0.1;
      if ((e = this.ambientAudio) !== null && e !== undefined) {
        e.setVolume((1 - this.audioLerp) * this.interiorVol * en.ambient);
      }
      if ((t = this.windAudio) !== null && t !== undefined) {
        t.setVolume(this.audioLerp * 0.8 * this.interiorVol * en.wind);
      }
    }
    setWeather(e) {
      var t;
      var i;
      var s;
      var n;
      this.weather = Fr.weathers[e];
      let a = Fr.weathers.default;
      if (this.ambientAudio) {
        this.ambientAudio.stop();
      }
      let o = ((t = this.weather) === null || t === undefined || (i = t.audio) === null || i === undefined ? undefined : i.ambiance) || a.audio.ambiance;
      if (o.src !== null) {
        xe.getAudio(o.src, e => {
          if (this.ambientAudio) {
            this.ambientAudio.stop();
          }
          e.setLoop(true);
          e.setLoopStart(o.ls);
          e.setLoopEnd(e.buffer.duration - o.le);
          this.ambientAudio = e;
          e.setVolume(0);
          e.play();
        });
      }
      if (this.windAudio) {
        this.windAudio.stop();
      }
      let r = ((s = this.weather) === null || s === undefined || (n = s.audio) === null || n === undefined ? undefined : n.wind) || a.audio.wind;
      if (r.src !== null) {
        xe.getAudio(r.src, e => {
          e.setLoop(true);
          e.setLoopStart(r.ls);
          e.setLoopEnd(e.buffer.duration - r.le);
          this.windAudio = e;
          e.setVolume(0);
          e.play();
        });
      }
      At.intensity = this.weather.amb;
      At.color.setHex(this.weather.col);
      yt.intensity = this.weather.hem;
      yt.color.setHex(this.weather.hemTop || this.weather.col);
      yt.groundColor.setHex(this.weather.hemGround || this.weather.col);
      It.intensity = this.weather.dir;
      It.color.setHex(this.weather.col);
      It.sunOffset.fromArray(this.weather.sunPos || [0, 100, 0]);
      Ae.setHeadlightColour(this.weather.headlightColour || 16777215);
      St.setHex(this.weather.col);
      ut(this.weather.col, kt * this.weather.fogNear, kt * this.weather.fogFar);
      this.cachedTextures[e] ||= {};
      let h = this.cachedTextures[e];
      let l = this.cachedTextures.default;
      _t.userData.hasClouds.value = true;
      if ("skyMap" in this.weather) {
        if (this.weather.skyMap == null) {
          _t.userData.hasClouds.value = false;
        } else {
          h.skyMap ||= nt(this.weather.skyMap, 2);
          _t.map = h.skyMap;
        }
      } else {
        l.skyMap ||= nt(a.skyMap, 2);
        _t.map = l.skyMap;
      }
      if (this.weather.skyCol) {
        _t.userData.nearCol.value.setHex(this.weather.skyCol);
        _t.userData.farCol.value.setHex(this.weather.skyColFar);
      } else {
        _t.userData.nearCol.value.setHex(a.skyCol);
        _t.userData.farCol.value.setHex(a.skyColFar);
      }
      Ae.setHeadlights(!!this.weather.headlights);
    }
    onToggleBarriers(e) {
      if (e) {
        this.wallController.enable();
      } else {
        this.wallController.disable();
      }
    }
  }
  Ah.config = Fr;
  Ah.sceneName = "Planet";
  Ah.hasTrees = false;
  Ah.hasGrass = false;
  const yh = {
    Hills: Yo,
    Planet: Ah
  };
  const Ih = ["Hills", "Planet"];
  const Sh = ["straight", "casual", "easy", "normal", "hard"];
  const Mh = [0.5, 0.75, 1, 1.5, 2];
  const Dh = {
    seed: "seed",
    sceneName: "config-scene-name",
    topography: "config-scene-topography",
    skin: "config-scene-skin",
    weatherIndex: "config-scene-weather-index",
    viewLodIndex: "config-view-lod-index",
    detailLodIndex: "config-detail-lod-index",
    antialias: "config-antialias",
    renderScale: "config-render-scale",
    verticalFov: "config-vertical-fov"
  };
  const Ch = {
    seed: Ze,
    sceneName: "Hills",
    topography: "normal",
    skin: "default",
    weatherIndex: 4,
    viewLodIndex: 2,
    detailLodIndex: 1,
    antialias: true,
    renderScale: 2,
    verticalFov: 68
  };
  const kh = {
    viewLodIndex: {
      readable: "View Distance",
      type: u.Enum,
      labels: ["Low", "Medium", "High", "Ultra", "Ultra+"],
      onSet: e => Nh.set("viewLodIndex", e)
    },
    detailLodIndex: {
      readable: "Environment Detail",
      type: u.Enum,
      labels: ["Low", "Medium", "High", "Ultra"],
      onSet: e => Nh.set("detailLodIndex", e)
    },
    renderScale: {
      readable: "Render Scale",
      type: u.Enum,
      labels: ["50%", "75%", "100%", "150%", "200%"],
      onSet: e => Nh.set("renderScale", e)
    },
    verticalFov: {
      readable: "Vertical FOV",
      type: u.FloatRange,
      default: 68,
      min: 40,
      max: 80,
      precision: 0,
      onSet: e => Nh.set("verticalFov", e)
    }
  };
  const Nh = new class extends p {
    constructor() {
      super();
      this.value = {
        ...Ch
      };
      this.initialValue = {
        ...Ch
      };
      this.initialNode = 0;
      this.accumulatedProgress = 0;
      this.sceneMeta = {};
      this.buildSceneMeta();
      this.loadConfig();
      this.loadProgress();
      let e = window.location.search.substring(1).split("&");
      for (let t of e) {
        let e = t.split("=");
        if (e[0] == "node") {
          try {
            let t = parseInt(e[1]);
            if (!isNaN(t) && t > 0) {
              this.initialNode = t;
              console.log("Overwriting initial node from QS: ", e[1]);
            }
          } catch (Cu) {
            console.error("Failed to load initial node from QS:", e[1]);
          }
        } else if (e[0] == "topo") {
          if (Sh.includes(e[1]) || e[1] === "flat") {
            this.set("topography", e[1], true);
            console.log("Overwriting topography from QS: ", e[1]);
          } else {
            console.warn("Invalid topo parameter; reverting to 'normal'");
            this.set("topography", "normal", true);
          }
        }
      }
    }
    resetMemory() {
      console.log("Resetting config to defaults");
      for (let e in this.value) {
        window.localStorage.setItem(Dh[e], Ch[e]);
      }
    }
    buildSceneMeta() {
      let e;
      let t = {
        current: Ch.sceneName,
        hasCycles: false,
        scenes: {}
      };
      for (let i in yh) {
        e = yh[i].config;
        t.scenes[i] = {
          topography: Object.keys(e.topography),
          skins: Object.keys(e.skins)
        };
        let s = {};
        let n = {};
        for (let a in e.skins) {
          s[a] = e.skins[a].weathers.slice();
          n[a] = e.skins[a].name;
          t.scenes[i].hasCycles = t.hasCycles || e.skins[a].cycles !== undefined;
        }
        t.scenes[i].skinWeathers = s;
        t.scenes[i].skinNames = n;
      }
      this.sceneMeta = t;
      return this.sceneMeta;
    }
    set(e, t, i = false) {
      if (e == "sceneName" && t === "Planet") {
        console.warn("SceneConfig: the Off-world (Planet) scene is unavailable (its assets are not shipped); staying on " + this.value.sceneName);
        return;
      }
      if (i || !d.value) {
        if (e == "verticalFov") {
          Ct = t;
          Nt = kt / Math.cos(Ct * (Math.PI / 180) / 2 * (window.screen.availWidth / window.screen.availHeight));
          Nt = kt / Math.cos(Ct * (Math.PI / 180) / 2 * (window.screen.availWidth / window.screen.availHeight));
        }
        super.set(e, t, i);
        window.localStorage.setItem(Dh[e], t);
      } else {
        console.warn("Preventing config update to " + e + " during load");
      }
    }
    loadConfig() {
      let e;
      let t;
      for (t in this.value) {
        e = window.localStorage.getItem(Dh[t]) || Ch[t];
        if (t == "sceneName") {
          if (e === "Planet") {
            console.warn("SceneConfig: the Off-world (Planet) scene is unavailable (its assets are not shipped); loading Hills");
            e = Ch.sceneName;
          } else if (!(e in yh)) {
            console.warn("Loaded unrecognsied scene name " + e + ", restoring default");
            e = Ch.sceneName;
          }
          this.sceneMeta.current = e;
        } else {
          try {
            e = JSON.parse(e);
          } catch (Cu) {}
        }
        console.log("SceneConfig: Load ", t, e);
        this.set(t, e, true);
        this.initialValue[t] = e;
      }
    }
    revertProgress() {
      this.saveProgress(0, 0);
      this.saveProgress = () => {};
    }
    saveProgress(e = 0, t = null) {
      let i = this.getConfigKey();
      window.localStorage.setItem(i + "_node", Math.max(0, e - 5));
      if (t !== null) {
        window.localStorage.setItem(i + "_progress", t);
      }
    }
    loadProgress() {
      this.convertLegacyProgress();
      this.initialNode = 0;
      this.accumulatedProgress = 0;
      let e = this.getConfigKey();
      let t = e + "_node";
      if (localStorage.getItem(t)) {
        let e = parseInt(localStorage.getItem(t));
        if (e) {
          this.initialNode = e;
        }
      }
      let i = e + "_progress";
      if (localStorage.getItem(i)) {
        let e = parseInt(localStorage.getItem(i));
        if (e) {
          this.accumulatedProgress = e;
        }
      }
      if (localStorage.getItem("restore-progress")) {
        let e = 0;
        try {
          e = parseInt(localStorage.getItem("restore-progress"));
          if (e > 0) {
            this.accumulatedProgress += e;
            localStorage.setItem(i, this.accumulatedProgress);
            console.log("Storing accumulated progress ", e, this.accumulatedProgress);
          }
        } catch (Cu) {}
        localStorage.removeItem("restore-progress");
      }
      console.log("Loaded node and progress " + this.initialNode + ", " + this.accumulatedProgress + " for confKey " + e);
    }
    convertLegacyProgress() {
      try {
        let e;
        let t;
        let i;
        let s;
        let n = JSON.parse(localStorage.getItem("analytics_seeds"));
        let a = ["easy", "normal", "hard"];
        for (t of n) {
          if (t) {
            e = t.toString();
            for (i of a) {
              s = e + "?" + i;
              if (localStorage.getItem(s)) {
                console.log("Converting legacy progress for seed ", e, i);
                localStorage.setItem(e + "_Hills_" + i + "_node", localStorage.getItem(s));
                localStorage.removeItem(s);
              }
            }
          }
        }
      } catch (Cu) {}
    }
    getConfigKey() {
      return this.value.seed + "_" + this.value.sceneName + "_" + this.value.topography + WR_suffix();
    }
  }();
  var jh = Nh;
  const zh = 0.3;
  const Oh = window.localStorage.getItem("settings-camera-mode") || 0;
  var Lh = i(15);
  const Rh = "analytics_returningPlayer";
  const Th = "analytics_lastActive";
  const Ph = {
    newUser: localStorage.getItem(Rh) == null,
    lastActiveTime: localStorage.getItem(Th)
  };
  var Gh = Ph;
  var Bh = new class {
    constructor() {
      this.speed = 0;
      this.dist = 0;
    }
    cosntructor() {
      this.reset();
    }
    reset() {
      this.speed = 0;
      this.dist = 0;
    }
  }();
  var Wh = new class extends l {}();
  var Fh = new l(null);
  const Eh = "https://34.250.221.219:443";
  const Zh = "initialise";
  const Hh = "feedback";
  const Qh = "analytics_returningPlayer";
  const Yh = "analytics_totalTime";
  const Vh = "analytics_totalDist";
  const Uh = "analytics_seeds";
  const Xh = "analytics_disable";
  const Jh = "analytics_lastVisit";
  const qh = "analytics_lastActive";
  const Kh = "analytics_revisits";
  const _h = "analytics_sessions";
  const $h = "analytics_stickySteer";
  var el = new class {
    constructor() {
      this.socket = null;
      this.connected = false;
      this.playerProfile = {};
      this.midlineLoadTime = 0;
      this.envLoadTime = 0;
      this.startTime = Date.now();
      this.onTickerStateChangedBound = this.onTickerStateChanged.bind(this);
      this.doInitialiseAnalytics = false;
      this.analyticsInitialised = false;
    }
    onTickerStateChanged(e) {
      if (this.connected) {
        this.sendUpdate("paused", e);
      }
    }
    checkLocation(e) {
      var t = new XMLHttpRequest();
      t.open("GET", "https://ipapi.co/json");
      t.setRequestHeader("Content-Type", "application/json");
      t.timeout = 3000;
      t.send(null);
      t.onreadystatechange = function () {
        if (t.readyState === 4 && t.status === 200) {
          try {
            var i = JSON.parse(t.response);
            console.log("Analytics: Got location of ", i.country_name);
            e({
              country: i.country,
              city: i.city,
              region: i.region
            });
          } catch (Cu) {
            e({
              country: "unknown",
              city: "unknown",
              region: "unknown"
            });
          }
        }
      };
    }
    initialiseConnection() {}
    initialiseAnalytics() {
      if (this.getStorage(Xh)) {
        return;
      }
      if (this.analyticsInitialised) {
        return;
      }
      window.onbeforeunload = () => this.savePlayerProfile();
      if (!this.connected) {
        this.doInitialiseAnalytics = true;
        return;
      }
      let e = {
        sceneConfig: {
          seed: Ze,
          ...jh.value,
          initNode: jh.initialNode,
          accumProg: jh.accumulatedProgress
        },
        vehConfig: Fe.value,
        playerProfile: this.playerProfile
      };
      if (jh.value.skin == "default") {
        if (jh.value.sceneName == "Planet") {
          e.sceneConfig.skin = "mars";
        } else {
          e.sceneConfig.skin = "summer";
        }
      }
      if (window.localStorage.getItem("analytics-nowrite")) {
        e.playerProfile.noWriteAnalytics = true;
      }
      this.socket.emit(Zh, e);
      this.sendCachedFeedback();
      this.analyticsInitialised = true;
    }
    loadPlayerProfile() {
      let e = {
        totalTime: 0,
        totalDist: 0,
        seeds: [],
        browser: this.checkBrowser(),
        resolution: {
          w: window.screen.width,
          h: window.screen.height
        },
        midlineLoadTime: this.midlineLoadTime,
        envLoadTime: this.envLoadTime,
        visitTime: Date.now(),
        revisitCount: 0,
        isRevisit: false,
        lastVisit: null,
        cameraMode: "Chase",
        isMobile: U(),
        version: rn,
        sessionCount: 1,
        stickySteerCount: 0,
        pixelRatio: window.devicePixelRatio
      };
      e.returningPlayer = !Gh.newUser;
      e.totalTime = 0;
      if (e.returningPlayer) {
        e.totalTime = this.getStorage(Yh, parseInt) || 0;
        e.totalDist = this.getStorage(Vh, parseInt) || 0;
        e.seeds = this.getStorage(Uh) || [];
        e.lastVisit = this.getStorage(Jh, parseInt) || null;
        e.lastActive = this.getStorage(qh, parseInt) || null;
        e.revisitCount = this.getStorage(Kh, parseInt) || 0;
        e.sessionCount = this.getStorage(_h, parseInt) || 1;
        e.stickySteerCount = this.getStorage($h, parseInt) || 0;
        e.sessionCount++;
        if (e.lastActive) {
          if (Date.now() - e.lastActive > 30000) {
            e.revisitCount++;
            e.isRevisit = true;
          }
        } else {
          e.revisitCount++;
          e.isRevisit = true;
        }
      }
      this.playerProfile = e;
      this.recordSeed(Ze);
      return this.playerProfile;
    }
    recordSeed(e) {
      const pdSeeds = this.playerProfile && this.playerProfile.seeds;
      if (Array.isArray(pdSeeds) && !pdSeeds.includes(e)) {
        pdSeeds.push(e);
      }
    }
    savePlayerProfile() {
      if (this.playerProfile) {
        this.playerProfile.totalDist += Bh.dist;
        this.setStorage(Qh, true);
        this.setStorage(Yh, Math.floor(this.playerProfile.totalTime + oe.playTime * 1000));
        this.setStorage(Vh, this.playerProfile.totalDist);
        this.setStorage(Uh, this.playerProfile.seeds);
        this.setStorage(Jh, this.playerProfile.visitTime);
        this.setStorage(qh, Date.now());
        this.setStorage(Kh, this.playerProfile.revisitCount);
        this.setStorage(_h, this.playerProfile.sessionCount);
        this.setStorage($h, this.playerProfile.stickySteerCount);
      }
    }
    sendFeedback(e) {
      if (this.connected) {
        this.sendUpdate(Hh, e);
      } else {
        let t = [];
        if (window.localStorage.getItem("unsent-feedback")) {
          try {
            t = JSON.parse(window.localStorage.getItem("unsent-feedback"));
          } catch (Cu) {
            t = [];
          }
        }
        t.push(e);
        window.localStorage.setItem("unsent-feedback", JSON.stringify(t));
      }
    }
    sendCachedFeedback() {
      let e = [];
      if (window.localStorage.getItem("unsent-feedback")) {
        try {
          e = JSON.parse(window.localStorage.getItem("unsent-feedback"));
          for (let t of e) {
            this.sendUpdate(Hh, t);
          }
        } catch (Cu) {
          console.error("Could not write unsent feedback from prior session");
        }
      }
      window.localStorage.removeItem("unsent-feedback");
    }
    sendUpdate(e, t) {
      var i;
      try {
        if (typeof window !== "undefined" && window.PromptDriveBridge) {
          window.PromptDriveBridge.emit(e, t);
        }
      } catch (_pdEmitErr) {}
      if ((i = this.socket) !== null && i !== undefined) {
        i.emit(e, t);
      }
    }
    getStorage(e, t = null) {
      let i = null;
      try {
        i = JSON.parse(window.localStorage.getItem(e));
        if (typeof t === "function") {
          i = t(i);
        }
      } catch (Cu) {
        console.warn("Could not parse analytics item ", e);
        console.log(window.localStorage.getItem(e));
        console.log(Cu);
        window.localStorage.removeItem(e);
      }
      return i;
    }
    setStorage(e, t) {
      if (t !== undefined) {
        if (typeof t === "number" && isNaN(t)) {
          console.warn("Attempting to store NaN value ", e);
        } else {
          window.localStorage.setItem(e, JSON.stringify(t));
        }
      }
    }
    checkBrowser() {
      if ((navigator.userAgent.indexOf("Opera") || navigator.userAgent.indexOf("OPR")) != -1) {
        return "Opera";
      } else if (navigator.userAgent.indexOf("Edg") != -1) {
        return "Edge";
      } else if (navigator.userAgent.indexOf("Chrome") != -1) {
        return "Chrome";
      } else if (navigator.userAgent.indexOf("Safari") != -1) {
        return "Safari";
      } else if (navigator.userAgent.indexOf("Firefox") != -1) {
        return "Firefox";
      } else if (navigator.userAgent.indexOf("MSIE") != -1 || !!document.documentMode == 1) {
        return "IE";
      } else {
        return "unknown";
      }
    }
    logStickySteer() {
      this.playerProfile.stickySteerCount++;
      this.sendUpdate("stickySteer", this.playerProfile.stickySteerCount);
    }
  }();
  var tl = new r.P();
  const il = new r.C({
    color: 110832,
    fog: false,
    depthTest: false
  });
  r.G;
  class sl extends r.G {
    constructor(e) {
      super();
      let t = new r.S(0.5, 8, 8);
      this.mesh = new r.B(t, il.clone());
      if (e?.scale) {
        this.scale.set(e.scale, e.scale, e.scale);
      }
      if (e?.color) {
        this.mesh.material.color.setHex(e.color);
      }
      this.add(this.mesh);
      tl.add(this);
    }
  }
  const nl = Math.floor(ft / 2);
  let al = false;
  const ol = 10;
  jh.value.topography;
  const rl = 0.463;
  const hl = 10;
  const ll = 2;
  const dl = 0.18;
  const cl = {};
  const pl = {
    vecA: new r.W(),
    vecB: new r.W()
  };
  var ul = class {
    constructor(e = false) {
      this.lineMat = new r.w({
        color: 16724787
      });
      this.lineIndex = 0;
      this.head = null;
      this.tail = null;
      this.discretisedTail = null;
      this.origin = new r.W();
      this.prevOriginSide = 0;
      this.originOverflow = 0;
      this.antiTarget = new r.W();
      this.antiTargetRevert = 40;
      this.antiTargetRange = 0;
      this.antiTargetDebug = al ? new sl({
        color: 16711935,
        scale: 10
      }) : null;
      this.antiTargetTrigger = 0;
      this.antiTargetTriggerPoint = new r.W();
      this.antiTargetTriggerCount = 0;
      this.antiWeight = 0;
      this.antiResetIndex = 0;
      this.maxRetractIndex = 0;
      this.bridging = false;
      this.antiBridgePoint = new r.W();
      this.bridge = {
        landing: new r.W(),
        distance: 0,
        spawnNode: null
      };
      this.turnTrackers = [{
        i: 0,
        m: 15,
        r: 15,
        n: null,
        a: 3.3,
        da: 0,
        o: 0
      }, {
        i: 1,
        m: 30,
        r: 10,
        n: null,
        a: 3.3,
        da: 0,
        o: 0.5
      }, {
        i: 2,
        m: 60,
        r: 15,
        n: null,
        a: 3.4,
        da: 0,
        o: 0.75
      }, {
        i: 3,
        m: 120,
        r: 20,
        n: null,
        a: 3.6,
        da: 0,
        o: 0.8
      }];
      this.trackIndex = null;
      this.vehicleDebug = al ? new sl({
        color: 16711680,
        scale: 0.5
      }) : null;
      this.antiDir = new r.W();
      this.originDir = new r.W(0, 0, 1);
      this.midlineDir = new r.W();
      this.midlineOrth = new r.W();
      this.isStraight = false;
      this.hasInitGeneration = false;
      this.generationResets = 0;
      this.hasInitSmoothing = false;
      this.hasInitDiscretisation = false;
      this.loaderIteration = 0;
      this.tVec = new r.W();
      this.h1 = 0;
      this.h2 = 0;
      this.feelDir = new r.W(1, 0, 0.5);
      this.feelLeft = al ? new sl({
        color: 255,
        scale: 1
      }) : null;
      this.feelRight = al ? new sl({
        color: 16711680,
        scale: 1
      }) : null;
      this.prevT = 0;
      this.byWater = false;
      this.waterFactor = 0;
      this.closestApproach = 0;
      this.trackRevertCount = 0;
      this.allowEmergencyBridge = false;
      this.landing = new r.W();
      this.smoothWindowHead = null;
      this.doUpdate = 0;
      this.didExtend = false;
      this.lineOrigin = new r.W();
      this.container = new r.G();
      al = false;
      if (al) {
        this.lineArr = new Float32Array(150000);
        this.lineGeo = new r.g();
        this.lineGeo.setAttribute("position", new r.f(this.lineArr, 3));
        this.lineGeo.attributes.position.updateRange.count = 0;
        this.line = new r.v(this.lineGeo, this.lineMat);
        this.container.add(this.line);
      }
      this.isStraight = jh.value.topography == "straight";
    }
    initialise(e, t, i) {
      this.heightmap = t;
      this.hasInitGeneration = false;
      this.generationResets = 0;
      this.hasInitSmoothing = false;
      this.hasInitDiscretisation = false;
      this.loaderIteration = 0;
      this.maxResets = jh.initialNode / 30 + 50;
      si.vehicleIndex = 0;
      si.vehicleIndexDidChange = true;
      return this.reset(e, i);
    }
    loader() {
      if (!this.hasInitGeneration) {
        if (si.tail.i < jh.initialNode + mt) {
          if (!this.extendMidline()) {
            this.generationResets++;
          }
          if (this.antiTargetRevert == 320 || this.generationResets > this.maxResets || si.tail.prev == null) {
            this.generationResets = 0;
            this.antiTargetRevert = 15;
            console.error("Bad seed ", si.head.a);
            delete si.head.next;
            si.head.next = null;
            si.head.a += this.rand();
            if (si.head.a > 6.28) {
              console.error("Too many angle attempts; abandoning");
              return -1;
            }
            this.originDir.set(Math.cos(si.head.a), 0, Math.sin(si.head.a));
            si.tail = si.head;
            this.smoothWindowHead = si.head;
            for (cl.tracker of this.turnTrackers) {
              cl.tracker.n = si.head;
              cl.tracker.da = 0;
            }
            this.resetBridgeState();
            this.bridging = false;
            this.trackRevertCount = 0;
            this.antiTargetRevert = 0;
          }
        } else {
          this.hasInitGeneration = true;
          cl.n = si.head;
          cl.i = 0;
          for (; cl.i <= nl; cl.i++) {
            cl.h = {
              i: 0 - (cl.i + 1),
              p: si.head.p.clone(),
              c: si.head.c.clone(),
              h: 0,
              next: cl.n,
              prev: null
            };
            cl.n.prev = cl.h;
            cl.n = cl.n.prev;
          }
          this.smoothWindowHead = cl.n;
        }
        if (si.tail.i - si.head.i > mt) {
          si.head = si.head.next;
          si.head.prev.next = null;
          delete si.head.prev;
          si.head.prev = null;
          si.vehicleNode = si.head;
        }
        return si.tail.i / (jh.initialNode + mt) * 0.8;
      }
      if (this.hasInitSmoothing) {
        if (this.hasInitDiscretisation) {
          return undefined;
        } else if (si.discretisedTail.i < si.vehicleIndex + wt) {
          this.discretiseNext();
          return 0.9 + si.discretisedTail.i / (si.vehicleIndex + wt) * 0.0999;
        } else {
          this.hasInitDiscretisation = true;
          return 1;
        }
      } else {
        if (this.smoothWindowHead.i < si.tail.i - ft) {
          this.smoothHeight();
        } else {
          this.hasInitSmoothing = true;
          si.head.prev.next = null;
          delete si.head.prev;
          this.resetDiscretised();
        }
        return 0.8 + this.smoothWindowHead.i / (si.tail.i - ft) * 0.1;
      }
    }
    finalise() {
      si.vehicleNode = si.head;
      cl.i = 0;
      for (; cl.i < 5; cl.i++) {
        si.vehicleNode = si.vehicleNode.next;
      }
      si.vehicleIndex = si.vehicleNode.i;
      si.vehicleIndexDidChange = true;
    }
    destroy() {
      this.revert();
      if (al) {
        this.lineGeo.dispose();
      }
    }
    revert() {
      delete si.head;
      delete si.discretisedTail;
      delete si.tail;
      delete si.vehicleNode;
      for (cl.t of this.turnTrackers) {
        cl.t.n = null;
      }
    }
    reset(e, t) {
      this.revert();
      laneSync();
      this.rand = new window.alea(e);
      WR_begin(e, jh.initialNode);
      si.head = {
        i: 0,
        p: new r.W(t.x, this.heightmap.getXZ(t.x, t.z, this.heightmap.midlineDepth), t.z),
        n: {
          x: 1,
          z: 0
        },
        a: WR_pose0() ? WR_pose0().a : Math.PI / 2,
        da: 0,
        t: 0,
        c: new r.W(),
        w: Yt,
        g: 0,
        gfa: 0,
        h: 0,
        ps: null,
        ns: null,
        next: null,
        prev: null
      };
      laneStampNode(si.head);
      WR_stamp(si.head);
      si.tail = si.head;
      si.vehicleNode = si.head;
      si.vehicleIndex = si.head.i;
      si.vehicleIndexDidChange = true;
      this.originDir.set(Math.cos(si.head.a), 0, Math.sin(si.head.a));
      this.origin.copy(si.head.p);
      if (al) {
        this.lineOrigin.copy(this.origin);
        this.line.position.copy(this.lineOrigin);
        this.line.position.y = 0;
      }
      this.smoothWindowHead = si.head;
      for (cl.tracker of this.turnTrackers) {
        cl.tracker.n = si.head;
        cl.tracker.da = 0;
      }
    }
    processCurve(e, t, i, s, n = false) {
      cl.ps = [];
      cl.ns = [];
      cl.i = 0;
      for (; cl.i < s; cl.i++) {
        cl.t = cl.i / s;
        cl.ti = 1 - cl.t;
        cl.x = cl.ti * cl.ti * e.p.x + cl.ti * 2 * cl.t * t.x + cl.t * cl.t * i.p.x;
        cl.z = cl.ti * cl.ti * e.p.z + cl.ti * 2 * cl.t * t.z + cl.t * cl.t * i.p.z;
        cl.ps.push({
          x: cl.x,
          y: cl.ti * cl.ti * e.p.y + cl.ti * 2 * cl.t * t.y + cl.t * cl.t * i.p.y,
          z: cl.z
        });
        if (n && cl.i > 0) {
          cl.dx = cl.x - cl.ps[cl.i - 1].x;
          cl.dz = cl.z - cl.ps[cl.i - 1].z;
          cl.dxz = Math.sqrt(cl.dx * cl.dx + cl.dz * cl.dz);
          cl.ns.push({
            x: -cl.dz / cl.dxz,
            z: cl.dx / cl.dxz
          });
        }
      }
      if (n) {
        cl.dx = i.x - cl.ps[s - 1].x;
        cl.dz = i.z - cl.ps[s - 1].z;
        cl.dxz = Math.sqrt(cl.dx * cl.dx + cl.dz * cl.dz);
        cl.ns.push({
          x: -cl.dz / cl.dxz,
          z: cl.dx / cl.dxz
        });
      }
      return {
        ps: cl.ps,
        ns: cl.ns
      };
    }
    stitchNormals(e, t) {
      let i;
      let s;
      let n;
      let a = e.ps[e.ps.length - 2];
      i = t.ps[0].x - a.x;
      s = t.ps[0].z - a.z;
      n = Math.sqrt(i * i + s * s);
      e.ns[e.ps.length - 1] = {
        x: -s / n,
        z: i / n
      };
      a = e.ps[e.ps.length - 1];
      i = t.ps[1].x - a.x;
      s = t.ps[1].z - a.z;
      n = Math.sqrt(i * i + s * s);
      t.ns[0] = {
        x: -s / n,
        z: i / n
      };
      for (let o = 1; o < t.ps.length - 1; o++) {
        i = t.ps[o + 1].x - t.ps[o - 1].x;
        s = t.ps[o + 1].z - t.ps[o - 1].z;
        n = Math.sqrt(i * i + s * s);
        t.ns[o] = {
          x: -s / n,
          z: i / n
        };
      }
    }
    resetDiscretised() {
      si.discretisedTail = si.head;
      si.vehicleIndex = si.head.i;
      si.vehicleNode = si.head;
      cl.head = si.head;
      cl.pc = this.processCurve(cl.head, cl.head.c, cl.head.next, 10, true);
      si.head.ps = cl.pc.ps;
      si.head.ns = cl.pc.ns;
      si.vehicleNode = si.head;
    }
    discretiseNext() {
      cl.nextTail = si.discretisedTail.next;
      cl.pc = this.processCurve(cl.nextTail, cl.nextTail.c, cl.nextTail.next, 10);
      this.stitchNormals(si.discretisedTail, cl.pc);
      cl.nextTail.ps = cl.pc.ps;
      cl.nextTail.ns = cl.pc.ns;
      si.discretisedTail = cl.nextTail;
    }
    drawFeelers(e) {
      this.feelLeft.position.copy(si.tail.p);
      this.feelRight.position.copy(si.tail.p);
      let t = Math.cos(si.tail.a - rl) * e + si.tail.p.x;
      let i = Math.sin(si.tail.a - rl) * e + si.tail.p.z;
      this.feelLeft.position.set(t, this.heightmap.getXZ(t, i, this.heightmap.midlineDepth), i);
      t = Math.cos(si.tail.a + rl) * e + si.tail.p.x;
      i = Math.sin(si.tail.a + rl) * e + si.tail.p.z;
      this.feelRight.position.set(t, this.heightmap.getXZ(t, i, this.heightmap.midlineDepth), i);
    }
    extendMidline() {
      this.didExtend = true;
      if (al && this.lineIndex >= 150000) {
        return;
      }
      if (si.tail.i > mt && si.tail.i - si.vehicleIndex < xt && !this.allowEmergencyBridge && !this.bridging) {
        console.warn("Midline stuck; safe horizon no longer safe. Allowing emergency bridge");
        this.allowEmergencyBridge = true;
      }
      cl.feelDist = ol * (1 + this.waterFactor);
      cl.feelL = this.heightmap.getXZ(Math.cos(si.tail.a - rl) * cl.feelDist + si.tail.p.x, Math.sin(si.tail.a - rl) * cl.feelDist + si.tail.p.z, this.heightmap.midlineDepth);
      cl.feelR = this.heightmap.getXZ(Math.cos(si.tail.a + rl) * cl.feelDist + si.tail.p.x, Math.sin(si.tail.a + rl) * cl.feelDist + si.tail.p.z, this.heightmap.midlineDepth);
      cl.feelA = this.heightmap.getXZ(si.tail.p.x, si.tail.p.z, this.heightmap.midlineDepth);
      cl.feelA = Math.max(cl.feelA, ll);
      this.waterFactor = 0;
      this.byWater = false;
      if (cl.feelR < ll * 2 || cl.feelL < ll * 2) {
        this.byWater = true;
      }
      cl.feelAvg = (cl.feelR + cl.feelL) / 2;
      if (cl.feelAvg < ll * 3) {
        if (cl.feelAvg > ll) {
          this.waterFactor = 1 - (cl.feelAvg - ll) / (ll * 2);
        } else {
          this.waterFactor = 1;
        }
      }
      cl.feelDif = (cl.feelR - cl.feelL) / 2;
      cl.gradLat = (cl.feelL - cl.feelR) / cl.feelDist;
      cl.gradLat /= dl;
      cl.gradLon = (cl.feelAvg - cl.feelA) / cl.feelDist;
      cl.gradLon /= dl;
      cl.bT = 0;
      if (!WR_on()) {
      if (cl.feelDif !== 0) {
        cl.bT = (cl.feelAvg - cl.feelA) / cl.feelDif;
      }
      cl.bT = Math.max(Math.min(cl.bT, 1), -1);
      this.midlineDir.set(Math.cos(si.tail.a), 0, Math.sin(si.tail.a));
      this.midlineOrth.set(-this.midlineDir.z, 0, this.midlineDir.x);
      pl.originDot = Math.max(Math.min(1, this.midlineDir.dot(this.originDir)), -1);
      pl.originSide = this.midlineOrth.dot(this.originDir) * -1;
      if (pl.originSide != 0) {
        pl.originSide /= Math.abs(pl.originSide);
      }
      if (pl.originSide == this.prevOriginSide && this.originOverflow > 1.5) {
        if (pl.originSide == 1) {
          pl.originSide = -2;
        } else {
          pl.originSide = 2;
        }
      }
      if (pl.originSide !== this.prevOriginSide) {
        if (pl.originSide > this.prevOriginSide) {
          if (this.prevT < 0) {
            this.originOverflow += this.prevT;
            if (this.originOverflow > 0) {
              pl.originSide = this.prevOriginSide;
              pl.originDot = -1;
            } else {
              this.originOverflow = 0;
            }
          } else if (this.prevT > 0) {
            this.originOverflow += this.prevT;
            pl.originSide = this.prevOriginSide;
            pl.originDot = -1;
          }
        } else if (this.prevT > 0) {
          this.originOverflow -= this.prevT;
          if (this.originOverflow > 0) {
            pl.originSide = this.prevOriginSide;
            pl.originDot = -1;
          } else {
            this.originOverflow = 0;
          }
        } else if (this.prevT < 0) {
          this.originOverflow -= this.prevT;
          pl.originSide = this.prevOriginSide;
          pl.originDot = -1;
        }
      } else {
        this.originOverflow = 0;
      }
      this.prevOriginSide = pl.originSide;
      pl.originAng = Math.acos(pl.originDot);
      cl.gradLeft = (cl.feelL - cl.feelA) / cl.feelDist / dl;
      cl.gradRight = (cl.feelR - cl.feelA) / cl.feelDist / dl;
      cl.maxT = 1;
      cl.minT = -1;
      cl.gradLeftAbs = Math.abs(cl.gradLeft);
      cl.gradRightAbs = Math.abs(cl.gradRight);
      if (cl.gradLeftAbs > 1 || cl.gradRightAbs > 1) {
        cl.gradDif = (cl.gradLeft - cl.gradRight) / 2;
        cl.gradAvg = (cl.gradLeft + cl.gradRight) / 2;
        if (cl.gradLeft > 1 && cl.gradRight > 1 || cl.gradLeft < -1 && cl.gradRight < -1) {
          if (cl.gradLeftAbs < cl.gradRightAbs) {
            cl.maxT = 1;
            cl.minT = 1;
          } else {
            cl.maxT = -1;
            cl.minT = -1;
          }
        } else {
          if (cl.gradLeftAbs > 1) {
            if (cl.gradLeft < 0) {
              cl.maxT = (1 + cl.gradAvg) / Math.abs(cl.gradDif);
            } else {
              cl.maxT = (1 - cl.gradAvg) / Math.abs(cl.gradDif);
            }
          }
          if (cl.gradRightAbs > 1) {
            if (cl.gradRight < 0) {
              cl.minT = (1 + cl.gradAvg) / Math.abs(cl.gradDif);
            } else {
              cl.minT = (1 - cl.gradAvg) / Math.abs(cl.gradDif);
            }
            cl.minT *= -1;
          }
        }
      }
      cl.gradAvg = (Math.abs(cl.gradLat) + Math.abs(cl.gradLon)) / 2;
      cl.maxDif = 0.5 + Math.abs(cl.gradAvg) * 0.5;
      cl.maxT *= 1.5;
      cl.minT *= 1.5;
      if (cl.maxT > 0) {
        cl.maxT = Math.min(cl.maxT, this.prevT + cl.maxDif);
      }
      if (cl.minT < 0) {
        cl.minT = Math.max(cl.minT, this.prevT - cl.maxDif);
      }
      if (this.byWater) {
        if (cl.gradLat < 0) {
          if (cl.maxT > 0) {
            cl.maxT *= 1 - this.waterFactor;
          }
        } else if (cl.minT < 0) {
          cl.minT *= 1 - this.waterFactor;
        }
      }
      cl.bT = Math.max(Math.min(cl.maxT, cl.bT), cl.minT);
      if (!this.bridging && this.byWater && (pl.originSide < 0 && cl.gradLat > 0 || pl.originSide > 0 && cl.gradLat < 0)) {
        this.tVec.set(0, 0, 0);
        if (this.originOverflow == 0 && this.allowEmergencyBridge || cl.gradLon < -0.3 && Math.abs(cl.gradLat) < 1) {
          this.tVec.x = this.midlineDir.x;
          this.tVec.z = this.midlineDir.z;
          this.tVec.normalize();
          this.testForBridge(si.tail.prev, 1, this.tVec);
        }
        this.tVec.x = si.tail.prev.n.x * -pl.originSide;
        this.tVec.z = si.tail.prev.n.z * -pl.originSide;
        this.tVec.normalize();
        this.testForBridge(si.tail.prev, 1, this.tVec);
        if (this.allowEmergencyBridge) {
          this.tVec.x += this.midlineDir.x;
          this.tVec.z += this.midlineDir.z;
          this.tVec.normalize();
          this.testForBridge(si.tail.prev, 1, this.tVec);
        }
      }
      cl.gradLon2 = cl.gradLon * cl.gradLon;
      if (cl.gradLon2 <= 1) {
        if (!this.byWater || cl.gradLon > 0) {
          cl.bT *= Math.abs(cl.gradLon2);
        }
      } else if (cl.bT < 0) {
        cl.bT = cl.minT;
      } else {
        cl.bT = cl.maxT;
      }
      cl.bT = Math.max(Math.min(cl.maxT, cl.bT), cl.minT);
      this.antiWeight = 0;
      if (this.antiTargetRange > 0) {
        pl.d = si.tail.p.x - this.antiTarget.x;
        pl.d = pl.d * pl.d + (si.tail.p.z - this.antiTarget.z) * (si.tail.p.z - this.antiTarget.z);
        this.antiDir.set(this.antiTarget.x - si.tail.p.x, 0, this.antiTarget.z - si.tail.p.z);
        this.antiDir.normalize();
        pl.antiDot = this.midlineDir.dot(this.antiDir);
        if (pl.d < this.antiTargetRange) {
          this.antiWeight = 1 - pl.d / this.antiTargetRange;
          pl.antiSide = this.midlineOrth.dot(this.antiDir);
          pl.antiRedirect = rl * 2 * pl.antiSide;
          pl.antiAdjust = (pl.antiDot + 1) / 2;
          this.antiWeight *= pl.antiAdjust;
          pl.antiRedirect = Math.max(Math.min(cl.maxT, pl.antiRedirect), cl.minT);
          cl.bT = this.antiWeight * pl.antiRedirect + (1 - this.antiWeight) * cl.bT;
        } else if (pl.antiDot < -0.707) {
          this.antiTargetRange = 0;
          this.trackIndex = null;
          this.trackRevertCount = 0;
        }
      }
      pl.originAdjust = (1 - (pl.originDot + 1) / 2) * (1 - this.waterFactor * this.waterFactor);
      pl.originAdjust *= 1 - this.antiWeight;
      pl.originRedirect = pl.originAng * pl.originSide / rl;
      pl.originRedirect = Math.max(Math.min(cl.maxT, pl.originRedirect), cl.minT);
      cl.bT = pl.originAdjust * pl.originRedirect + (1 - pl.originAdjust) * cl.bT;
      pl.shouldBridge = !this.bridging && this.byWater && this.bridge.spawnNode && si.tail.i - this.bridge.spawnNode.i < 150 && (this.originOverflow > 0 || this.allowEmergencyBridge);
      for (pl.tracker of this.turnTrackers) {
        pl.tracker.da += si.tail.da;
        if (pl.tracker.n.i <= si.tail.i - pl.tracker.m) {
          pl.tracker.da -= pl.tracker.n.da;
          pl.tracker.n = pl.tracker.n.next;
        }
        if (Math.abs(pl.tracker.da) > pl.tracker.a && (this.byWater || pl.originDot < pl.tracker.o) || pl.shouldBridge) {
          if (this.bridging) {
            pl.shouldBridge = false;
            this.bridging = false;
            this.bridge.spawnNode = null;
          }
          if (!pl.shouldBridge) {
            this.trackRevertCount++;
          }
          if (pl.shouldBridge || this.trackRevertCount > 5 && this.bridge.spawnNode && si.tail.i - this.bridge.spawnNode.i < this.antiTargetRevert) {
            this.bridging = true;
            this.improveBridgeStartNode();
            this.bridge.landing.y = (this.bridge.spawnNode.p.y + this.bridge.landing.y) / 2;
            this.bridge.height = this.bridge.landing.y;
          }
          this.didExtend = false;
          pl.revertDistance = 0;
          if (this.bridging) {
            this.trackIndex = null;
            this.antiTargetRange = 0;
            this.antiTargetTrigger = si.tail.i;
            pl.revertDistance = si.tail.i - this.bridge.spawnNode.i;
          } else if (Math.abs(this.antiResetIndex - si.tail.i) < pl.tracker.m * 2 || this.trackIndex == pl.tracker.i && this.antiWeight > 0) {
            this.antiTargetTriggerCount++;
            this.antiTargetRevert += this.antiTargetTriggerCount * pl.tracker.r;
            if (si.tail.i - this.antiTargetRevert < this.maxRetractIndex) {
              this.antiTarget.copy(si.tail.p);
              this.antiTargetRevert = si.tail.i - this.maxRetractIndex;
              console.warn("Max revert; allowing emergency bridge");
              this.allowEmergencyBridge = true;
            }
            pl.revertDistance = this.antiTargetRevert;
          } else {
            this.trackIndex = pl.tracker.i;
            this.antiTarget.copy(si.tail.p);
            this.antiTargetRevert = pl.tracker.m;
            this.antiTargetTrigger = si.tail.i;
            this.antiTargetTriggerPoint.copy(this.antiTarget);
            this.antiTargetTriggerCount = 0;
            pl.revertDistance = this.antiTargetRevert;
          }
          pl.resetIndex = si.tail.i - pl.revertDistance;
          while (si.tail.i > pl.resetIndex) {
            if (!si.tail.bridge && si.tail.prev?.bridge) {
              for (pl.bn = si.tail.prev; pl.bn?.bridge;) {
                pl.bn = pl.bn.prev;
              }
              if (pl.bn.i < pl.resetIndex) {
                break;
              }
              this.antiBridgePoint.copy(si.tail.p);
            }
            if (si.tail.prev == null || si.tail.i - si.head.i < ft) {
              break;
            }
            si.tail = si.tail.prev;
            delete si.tail.next;
            si.tail.next = null;
          }
          if (this.smoothWindowHead.i > si.tail.i - ft) {
            pl.startI = 0;
            if (this.smoothWindowHead.i <= si.tail.i) {
              pl.startI = Math.max(0, si.tail.i - this.smoothWindowHead.i);
            } else {
              this.smoothWindowHead = si.tail;
              this.smoothWindowHead.p.y += this.smoothWindowHead.h;
            }
            pl.i = pl.startI;
            for (; pl.i <= ft; pl.i++) {
              if (this.smoothWindowHead.prev) {
                this.smoothWindowHead = this.smoothWindowHead.prev;
                this.smoothWindowHead.p.y += this.smoothWindowHead.h;
              }
            }
          }
          if (!this.bridging) {
            this.antiTargetRange = this.antiTarget.distanceToSquared(si.tail.p) * 4;
            this.antiResetIndex = si.tail.i;
          }
          if (!this.bridging && this.bridge.spawnNode && this.bridge.spawnNode.i > si.tail.i) {
            this.resetBridgeState();
          }
          if (si.vehicleIndex > si.tail.i) {
            si.vehicleIndex = si.tail.i;
            si.vehicleNode = si.tail;
          }
          if (this.hasInitGeneration && si.tail.i - xt + 100 < si.vehicleIndex) {
            console.error("Midline reset violation");
            console.log(si.vehicleIndex, si.tail.i);
          }
          for (pl.tracker2 of this.turnTrackers) {
            pl.tracker2.n = si.tail;
            pl.tracker2.da = si.tail.da;
            pl.i = 0;
            for (; pl.i < pl.tracker2.m && pl.tracker2.n.prev; pl.i++) {
              pl.tracker2.n = pl.tracker2.n.prev;
              pl.tracker2.da += pl.tracker2.n.da;
            }
          }
          this.prevT = si.tail.t;
          this.waterFactor = Math.max(Math.min(1, 1 - (si.tail.p.y - ll) / (ll * 2)), 0);
          if ("o" in si.tail) {
            if (si.tail.o < 0) {
              this.prevOriginSide = -1;
              this.originOverflow = -si.tail.o;
            } else {
              this.prevOriginSide = 1;
              this.originOverflow = si.tail.o;
            }
          } else {
            this.midlineDir.set(Math.cos(si.tail.a), 0, Math.sin(si.tail.a));
            this.midlineOrth.set(-this.midlineDir.z, 0, this.midlineDir.x);
            pl.originDot = this.midlineDir.dot(this.originDir);
            pl.originSide = this.midlineOrth.dot(this.originDir) * -1;
            if (pl.originSide != 0) {
              pl.originSide /= Math.abs(pl.originSide);
            }
            this.prevOriginSide = pl.originSide;
            this.originOverflow = 0;
          }
          return false;
        }
      }
      if (this.bridging) {
        pl.vecA.set(this.bridge.landing.x - si.tail.p.x, 0, this.bridge.landing.z - si.tail.p.z).normalize();
        pl.vecB.set(si.tail.p.x - si.tail.prev.p.x, 0, si.tail.p.z - si.tail.prev.p.z).normalize();
        if (si.tail.p.distanceTo(this.bridge.landing) < 10) {
          this.bridging = false;
          this.allowEmergencyBridge = false;
          this.resetBridgeState();
        }
        cl.dot = Math.min(pl.vecA.dot(pl.vecB), 1);
        cl.side = (this.bridge.landing.x - si.tail.p.x) * pl.vecB.z - (this.bridge.landing.z - si.tail.p.z) * pl.vecB.x;
        cl.side = cl.side < 0 ? -1 : 1;
        cl.bT = Math.min(Math.max(Math.acos(cl.dot), -1.5), 1.5) * cl.side;
      }
      if (this.isStraight) {
        cl.bT = 0;
      }
      } else {
        cl.bT = WR_steer(si.tail.i);
      }
      this.prevT = cl.bT;
      cl.bDir = si.tail.a - cl.bT * rl;
      if (cl.bDir < -Math.PI) {
        cl.bDir += Math.PI * 2;
      } else if (cl.bDir > Math.PI) {
        cl.bDir -= Math.PI * 2;
      }
      pl.cDist = hl * 0.5;
      pl.x = Math.cos(si.tail.a) * pl.cDist + si.tail.p.x;
      pl.z = Math.sin(si.tail.a) * pl.cDist + si.tail.p.z;
      pl.roadSinkFactor = (1 - this.waterFactor) * 0.1;
      si.tail.c.x = pl.x;
      si.tail.c.y = si.tail.p.y;
      si.tail.c.z = pl.z;
      pl.nx = pl.x - si.tail.p.x;
      pl.nz = pl.z - si.tail.p.z;
      pl.nxz = Math.sqrt(pl.nx * pl.nx + pl.nz * pl.nz);
      si.tail.n = {
        x: -pl.nz / pl.nxz,
        z: pl.nx / pl.nxz
      };
      pl.x = Math.cos(cl.bDir) * pl.cDist + pl.x;
      pl.z = Math.sin(cl.bDir) * pl.cDist + pl.z;
      let i = {
        i: si.tail.i + 1,
        p: new r.W(pl.x, (this.bridging ? this.bridge.height : Math.max(this.heightmap.getXZ(pl.x, pl.z, this.heightmap.midlineDepth), ll)) - pl.roadSinkFactor, pl.z),
        a: cl.bDir,
        da: cl.bT * rl,
        h: 0,
        c: new r.W(),
        t: cl.bT,
        n: {
          x: 0,
          z: 1
        },
        w: laneNextWidth(si.tail.w),
        g: cl.gradLat,
        gfa: Math.abs(cl.gradLon),
        next: null,
        prev: si.tail
      };
      laneStampNode(i);
      WR_stamp(i);
      if (this.bridging || this.isStraight && i.p.y <= 2) {
        i.bridge = true;
      }
      si.tail.c.y = (si.tail.c.y + i.p.y) / 2;
      if (this.originOverflow > 0) {
        i.o = this.originOverflow * pl.originSide;
      }
      si.tail.next = i;
      if (isNaN(pl.x)) {
        console.log("NAN x AT INDEX " + i.i);
        console.log("bT ", cl.bT);
        console.log("bDir ", cl.bDir);
        console.log("E.originDot ", pl.originDot);
        console.log("originAdjust ", pl.originAdjust);
        console.log("OriginRedirect ", pl.originRedirect);
        console.log("OriginSide ", pl.originSide);
        console.log("originAng ", pl.originAng);
        console.log("Origindir ", this.originDir);
        console.log("Min max ", cl.minT, cl.maxT);
        console.log("Gradlat, lon ", cl.gradLat, cl.gradLon);
        console.log("gradAVg ", cl.gradAvg);
        console.log("antiWeight ", this.antiWeight);
        console.log("feelL, feelR ", cl.feelL, cl.feelR);
        console.log("feelAvg ", cl.feelAvg);
        console.log("feelDif ", cl.feelDif);
        console.log("waterFactor ", this.waterFactor);
        console.log("maxDif ", cl.maxDif);
        return false;
      } else {
        if (al) {
          this.drawPoints(si.tail);
        }
        si.tail = i;
        this.maxRetractIndex = Math.max(this.maxRetractIndex, si.tail.i - vt);
        if (si.tail.i > 1640) {
          si.tail.i;
        }
        return true;
      }
    }
    resetBridgeState() {
      this.bridge.spawnNode = null;
      this.bridge.distance = 0;
      this.bridge.landing.set(0, 0, 0);
    }
    improveBridgeStartNode() {
      let e;
      let t;
      let i = this.bridge.spawnNode.prev;
      let s = this.bridge.spawnNode.p.distanceToSquared(this.bridge.landing);
      let n = new r.V();
      let a = new r.V();
      a.x = i.p.x - i.prev.p.x;
      a.y = i.p.z - i.prev.p.z;
      a.normalize();
      n.set(this.bridge.landing.x - i.p.x, this.bridge.landing.z - i.p.z).normalize();
      t = a.dot(n);
      let o = a.dot(n);
      for (let r = 0; r < 20 && i.prev && !(Math.abs(i.p.y - this.bridge.landing.y) > 2); r++) {
        e = i.p.distanceToSquared(this.bridge.landing);
        a.x = i.p.x - i.prev.p.x;
        a.y = i.p.z - i.prev.p.z;
        a.normalize();
        n.set(this.bridge.landing.x - i.p.x, this.bridge.landing.z - i.p.z).normalize();
        t = a.dot(n);
        if ((e < s || s < 0) && t > -0.1) {
          s = e;
          this.bridge.spawnNode = i;
        }
        if (t > o && e < s * 1.2) {
          o = t;
          this.bridge.spawnNode = i;
        }
        i = i.prev;
      }
    }
    testForBridge(e, t, i) {
      this.landing = new r.W();
      let s = 0;
      let n = 250;
      let a = 5;
      let o = n / 2;
      if (this.allowEmergencyBridge) {
        do {
          this.landing.x = e.p.x + i.x * n * t;
          this.landing.z = e.p.z + i.z * n * t;
          this.landing.y = this.heightmap.getXZ(this.landing.x, this.landing.z, this.heightmap.midlineDepth);
          n += 250;
          a += 1;
        } while (this.landing.y < 2);
      } else {
        this.landing.x = e.p.x + i.x * n * t;
        this.landing.z = e.p.z + i.z * n * t;
        this.landing.y = this.heightmap.getXZ(this.landing.x, this.landing.z, this.heightmap.midlineDepth);
        if (this.landing.y < 2) {
          this.landing.y = 0;
          return null;
        }
      }
      for (let r = 0; r < a; r++) {
        this.landing.x = e.p.x + i.x * o * t;
        this.landing.z = e.p.z + i.z * o * t;
        this.landing.y = this.heightmap.getXZ(this.landing.x, this.landing.z, this.heightmap.midlineDepth);
        if (this.landing.y < 2) {
          s = o;
          o = s * 0.5 + n * 0.5;
        } else {
          n = o;
          o = s * 0.5 + n * 0.5;
        }
      }
      if (o < 40 || this.landing.distanceTo(this.antiBridgePoint) < 100) {
        return null;
      } else if ((!this.bridge.spawnNode || e.i - this.bridge.spawnNode.i > 20 || o < this.bridge.distance) && this.checkBridgeQuality(e.p, this.landing)) {
        this.bridge.spawnNode = e;
        this.bridge.distance = o;
        this.bridge.landing.copy(this.landing);
        return this.landing;
      } else {
        return null;
      }
    }
    checkBridgeQuality(e, t) {
      let i = e.clone().add(t).multiplyScalar(0.5);
      if (this.heightmap.getXZ(i.x, i.z, this.heightmap.midlineDepth) > -2) {
        return false;
      }
      let s = t.clone().sub(e);
      s.y = 0;
      s.normalize();
      if (this.originOverflow == 0 && s.dot(this.originDir) < 0) {
        return false;
      }
      s.y = s.x;
      s.x = -s.z;
      s.z = s.y;
      let n = e.distanceTo(i) / 2;
      let a = s.clone().multiplyScalar(n).add(i);
      return !(this.heightmap.getXZ(a.x, a.z, this.heightmap.midlineDepth) > 0) && (a = s.multiplyScalar(-n).add(i), !(this.heightmap.getXZ(a.x, a.z, this.heightmap.midlineDepth) > 0));
    }
    smoothHeight() {
      pl.avg = 0;
      pl.n = this.smoothWindowHead;
      pl.i = 0;
      for (; pl.i < ft; pl.i++) {
        pl.avg += pl.n.p.y;
        pl.n = pl.n.next;
        if (pl.i <= nl) {
          pl.s = pl.n;
        }
      }
      pl.avg /= ft;
      pl.r = pl.s.prev;
      pl.q = pl.r.prev;
      pl.s.h = pl.s.p.y - pl.avg;
      pl.hAngle = (pl.avg - (pl.q.p.y - pl.q.h)) / 20;
      pl.r.c.y = pl.r.p.y - pl.r.h + pl.hAngle * 5;
      this.smoothWindowHead.p.y -= this.smoothWindowHead.h;
      this.smoothWindowHead = this.smoothWindowHead.next;
    }
    update() {
      if (si.tail.i < si.vehicleIndex + mt) {
        this.extendMidline();
        this.smoothHeight();
      } else if (si.tail.i - si.head.i > mt) {
        cl.n = si.head.next;
        delete si.head;
        si.head = cl.n;
        si.head.prev = null;
      }
      if (si.discretisedTail.i < si.vehicleIndex + wt) {
        this.discretiseNext();
      } else if (si.discretisedTail.i - si.head.i > wt) {
        cl.n = si.head.next;
        delete si.head;
        si.head = cl.n;
        si.head.prev = null;
      }
      return this.didExtend;
    }
    drawFine(e) {
      let t;
      while (e.next?.ps) {
        for (t of e.ps) {
          this.lineArr[this.lineIndex++] = t.x;
          this.lineArr[this.lineIndex++] = t.y + 1;
          this.lineArr[this.lineIndex++] = t.z;
        }
        e = e.next;
      }
      this.lineGeo.setDrawRange(0, this.lineIndex / 3);
      this.lineGeo.attributes.position.needsUpdate = true;
      this.lineGeo.computeBoundingSphere();
    }
    drawPoints(e) {
      let t;
      let i;
      let s;
      let n;
      let a;
      while (e.next) {
        t = new r.N(e.p, e.c, e.next.p);
        i = t.getPoints(1);
        for (s of i) {
          n = s.x - this.line.position.x;
          a = s.z - this.line.position.z;
          this.lineArr[this.lineIndex++] = n;
          this.lineArr[this.lineIndex++] = Math.max(2, this.heightmap.getXZ(s.x, s.z, this.heightmap.midlineDepth)) + 1;
          this.lineArr[this.lineIndex++] = a;
        }
        e = e.next;
      }
      this.lineGeo.setDrawRange(0, this.lineIndex / 3);
      this.lineGeo.attributes.position.needsUpdate = true;
      this.lineGeo.computeBoundingSphere();
    }
  };
  class gl {
    static getUVs(e) {
      let t = [];
      let i = Math.floor(100 / (Yt * 2));
      i = 16;
      for (let s = 0; s <= e; s++) {
        t.push(1, s / e * 16);
        t.push(0, s / e * 16);
      }
      return t;
    }
    constructor(e, t = false) {
      this.genNode = null;
      this.genIndex = 0;
      this.nodeIndex = 0;
      this.originPos = new r.W();
      this.numPoints = 10;
      this.isCoarse = false;
      this.p = new r.W();
      this.numPoints = e;
      this.isCoarse = t;
      this.geo = new r.g();
      this.geo.setIndex(gl.getIndex(e + 1));
      this.geo.setAttribute("position", new r.o(new Float32Array((e + 1) * 2 * 3), 3));
      this.verts = this.geo.attributes.position.array;
      this.geo.attributes.position.setUsage(r.l);
      // Per-vertex lane structure (localHalfWidth, laneCount, dividerRatio) so the
      // road-surface shader draws the correct markings for whatever lane layout
      // was active when each stretch of road was generated.
      this.geo.setAttribute("laneParam", new r.o(new Float32Array((e + 1) * 2 * 3), 3));
      this.laneParamArr = this.geo.attributes.laneParam.array;
      this.geo.attributes.laneParam.setUsage(r.l);
      let i = gl.getUVs(e);
      this.geo.setAttribute("uv", new r.o(new Float32Array(i), 2));
      this.mesh = new r.B(this.geo, Xt);
      this.mesh.matrixAutoUpdate = false;
      this.mesh.receiveShadow = true;
      this.mesh.visible = false;
    }
    initialise(e) {
      for (this.initGeneration(e); !this.generate(););
      this.display();
    }
    initGeneration(e, t = 0) {
      this.midlineNode = e;
      this.genNode = e;
      this.originPos.copy(e.p);
      this.mesh.position.copy(this.originPos);
      this.genIndex = 0;
      this.nodeIndex = 0;
    }
    generate() {
      let e;
      let t;
      if (this.isCoarse) {
        this.p.copy(this.genNode.p).sub(this.originPos);
        e = this.genNode.n;
        t = this.genNode.w;
      } else {
        if (this.nodeIndex >= this.genNode.ps.length) {
          this.nodeIndex = 0;
          this.genNode = this.genNode.next;
        }
        this.p.copy(this.genNode.ps[this.nodeIndex]).sub(this.originPos);
        e = this.genNode.ns[this.nodeIndex];
        t = this.genNode.w;
      }
      let i = this.genIndex * 6;
      this.verts[i] = this.p.x + e.x * t;
      this.verts[i + 1] = this.p.y + 0.01;
      this.verts[i + 2] = this.p.z + e.z * t;
      this.verts[i + 3] = this.p.x - e.x * t;
      this.verts[i + 4] = this.p.y + 0.01;
      this.verts[i + 5] = this.p.z - e.z * t;
      let lt = this.genNode.laneTotal || 2;
      let ld = this.genNode.laneDivRatio || 0;
      this.laneParamArr[i] = t;
      this.laneParamArr[i + 1] = lt;
      this.laneParamArr[i + 2] = ld;
      this.laneParamArr[i + 3] = t;
      this.laneParamArr[i + 4] = lt;
      this.laneParamArr[i + 5] = ld;
      this.genIndex++;
      if (this.isCoarse) {
        if (this.genIndex <= this.numPoints) {
          this.genNode = this.genNode.next;
        }
      } else {
        this.nodeIndex += 1;
      }
      return this.genIndex == this.numPoints + 1;
    }
    display() {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.laneParam.needsUpdate = true;
      this.geo.computeVertexNormals();
      this.geo.computeBoundingSphere();
      this.mesh.updateMatrix();
      this.show();
    }
    show() {
      this.mesh.visible = true;
    }
    hide() {
      this.mesh.visible = false;
    }
    retire() {
      this.hide();
    }
    static getIndex(e) {
      let t;
      let i;
      let s;
      let n;
      let a = [];
      for (let o = 0; o < e - 1; o++) {
        t = o * 2;
        i = t + 1;
        s = (o + 1) * 2;
        n = s + 1;
        a.push(t, s, i);
        a.push(i, s, n);
      }
      return a;
    }
  }
  gl.mat = new r.D({
    color: 8947848
  });
  var ml = class {
    constructor() {
      this.nearSegs = [];
      this.farSegs = [];
      this.seenIndex = 0;
      this.nearIndex = 0;
      this.nearCheck = 15;
      this.nextNearReady = false;
      this.farIndex = 0;
      this.farCheck = 45;
      this.nextFarReady = false;
      this.container = new r.G();
      this.initSegs();
      this.nearIndex = 0;
      this.farIndex = 0;
    }
    destroy() {
      for (this.container.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
        }
      }); this.container.children.length;) {
        this.container.remove(this.container.children[0]);
      }
    }
    handleMidlineReset() {
      if (si.tail.i < this.farIndex) {
        console.error("Road controller cannot handle reset gracefully");
      }
    }
    initSegs() {
      let e;
      for (e = 0; e < 10; e++) {
        let e = new gl(10, true);
        this.container.add(e.mesh);
        this.farSegs.push(e);
      }
      this.farSegs[1].initialise(si.head);
      this.farSegs[0].initialise(this.farSegs[1].genNode);
      this.farSegs[0].hide();
      this.farSegs[1].hide();
      this.farSegs[9].initGeneration(this.farSegs[0].genNode);
      e = 0;
      for (; e < 4; e++) {
        let e = new gl(100);
        this.container.add(e.mesh);
        this.nearSegs.push(e);
      }
      this.nearSegs[1].initialise(si.head);
      this.nearSegs[0].initialise(this.nearSegs[1].genNode);
      this.nearSegs[3].initGeneration(this.nearSegs[0].genNode);
    }
    update() {
      this.nextNearReady ||= this.nearSegs[3].generate();
      if (this.nearIndex - si.vehicleIndex < this.nearCheck) {
        while (!this.nextNearReady) {
          this.nextNearReady = this.nearSegs[3].generate();
        }
        this.nearSegs.unshift(this.nearSegs.pop());
        this.nearSegs[0].display();
        this.nearIndex = this.nearSegs[0].genNode.i;
        this.nearSegs[3].retire();
        this.nearSegs[3].initGeneration(this.nearSegs[0].genNode);
        this.nextNearReady = false;
      }
      if (this.nextFarReady) {
        if (this.farIndex - si.vehicleIndex < this.farCheck) {
          this.farSegs.unshift(this.farSegs.pop());
          this.farSegs[0].display();
          this.farIndex = this.farSegs[0].genNode.i;
          this.farSegs[9].retire();
          this.farSegs[9].initGeneration(this.farSegs[0].genNode);
          this.nextFarReady = false;
          let e = Math.floor(4.5) - 1;
          this.farSegs[e].hide();
          this.farSegs[e + 3].show();
        }
      } else {
        this.nextFarReady = this.farSegs[9].generate();
      }
    }
  };
  var xl = window;
  var vl = "promptdrive.local";
  class wl extends r.g {
    updateHeights() {
      this.attributes.heightOffset.needsUpdate = true;
    }
    drawCount(e) {
      this.setDrawRange(0, e * this.res * this.res * 6);
      this.attributes.position.needsUpdate = true;
      this.attributes.normal.needsUpdate = true;
      this.attributes.heightOffset.needsUpdate = true;
      this.attributes.roadProximity.needsUpdate = true;
      this.attributes.treeMask.needsUpdate = true;
      this.attributes.curvature.needsUpdate = true;
    }
    constructor(e, t, i) {
      super();
      this.tileIndexSize = 0;
      this.centroid = new r.W();
      let s = t + 1;
      this.res = t;
      let n;
      let a;
      let o;
      let h;
      let l = s * s * i;
      let d = [];
      let c = [];
      let p = [];
      let u = 0;
      for (let r = 0; r < i; r++) {
        for (let e = 0; e <= t; e++) {
          for (let i = 0; i <= t; i++) {
            d.push(i / t, e / t);
            c.push(i / t / 10, e / t / 10);
            if (e < t && i < t) {
              n = e * s + i + u;
              a = e * s + (i + 1) + u;
              o = (e + 1) * s + i + u;
              h = (e + 1) * s + (i + 1) + u;
              p.push(n, a, o);
              p.push(a, h, o);
            }
          }
        }
        u += s * s;
      }
      this.setIndex(p);
      this.setAttribute("position", new r.o(new Float32Array(l * 3), 3));
      this.attributes.position.setUsage(r.l);
      this.setAttribute("normal", new r.o(new Float32Array(l * 3), 3));
      this.attributes.normal.setUsage(r.l);
      this.setAttribute("heightOffset", new r.o(new Float32Array(l), 1));
      this.attributes.heightOffset.setUsage(r.l);
      this.setAttribute("roadProximity", new r.o(new Float32Array(l), 1));
      this.attributes.roadProximity.setUsage(r.l);
      this.setAttribute("treeMask", new r.o(new Float32Array(l), 1));
      this.attributes.treeMask.setUsage(r.l);
      this.setAttribute("curvature", new r.o(new Float32Array(l), 1));
      this.attributes.curvature.setUsage(r.l);
      this.setAttribute("uv", new r.o(new Float32Array(d), 2));
      this.setAttribute("wuv", new r.o(new Float32Array(c), 2));
    }
    computeBoundingSphere(e = null) {
      if (this.boundingSphere == null) {
        this.boundingSphere = new r.R(new r.W(), 0);
      }
      if (e == null) {
        return;
      }
      let t;
      this.boundingSphere.center.set(0, 0, 0);
      for (t of e) {
        if (t) {
          this.boundingSphere.center.add(t);
        }
      }
      this.boundingSphere.center.multiplyScalar(1 / e.length);
      let i;
      let s = 0;
      for (t of e) {
        i = t.distanceToSquared(this.boundingSphere.center);
        if (i > s) {
          s = i;
        }
      }
      this.boundingSphere.radius = Math.sqrt(s) + 10;
    }
  }
  var fl = class {
    constructor(e, t, i, s, n) {
      this.indexCallbacks = [];
      this.redrawTilesets = {};
      this.redrawCells = [];
      this.centroids = [];
      this.centroid = new r.W();
      this.origin = new r.W();
      this.lod = e;
      this.res = t;
      this.id = s;
      if (this.lod == 0) {
        this.tileCount = i * i * 4;
      } else {
        this.tileCount = i * i * 1;
      }
      this.vertexCount = (t + 1) * (t + 1);
      this.nextTileIndex = 0;
      this.maxTileIndex = this.tileCount - 1;
      this.readyCount = 0;
      this.drawCount = 0;
      this.retireIndex = Rt;
      this.geo = new wl(e, t, this.tileCount);
      this.mesh = new r.B(this.geo, n);
      this.showHeight = new Float32Array((t + 1) * (t + 1));
      this.hideHeight = new Float32Array((t + 1) * (t + 1));
      for (let a = 0; a < this.hideHeight.length; a++) {
        this.hideHeight[a] = -5;
        this.showHeight[a] = 0;
      }
      this.mesh.visible = false;
      this.mesh.receiveShadow = true;
      this.mesh.matrixAutoUpdate = false;
      this.posArr = this.geo.attributes.position.array;
      this.normArr = this.geo.attributes.normal.array;
      this.curveArr = this.geo.attributes.curvature.array;
      this.heightOffsetArr = this.geo.attributes.heightOffset.array;
      this.roadProxArr = this.geo.attributes.roadProximity.array;
      this.treeMaskArr = this.geo.attributes.treeMask.array;
      this.vec3Count = this.vertexCount * 3;
      this.floatCount = this.vertexCount;
    }
    reset() {
      this.nextTileIndex = 0;
      this.retireIndex = Rt;
      this.readyCount = 0;
      this.drawCount = 0;
      this.indexCallbacks.length = 0;
      this.mesh.visible = false;
      this.redrawTilesets = {};
      this.redrawCells.length = 0;
      this.centroids.length = 0;
      this.geo.drawCount(this.nextTileIndex);
    }
    registerCallback(e, t) {
      this.indexCallbacks[e] = t;
    }
    setOrigin(e) {
      this.origin.copy(e);
      this.mesh.position.copy(this.origin);
    }
    setRetireIndex(e) {
      this.retireIndex = Math.max(this.retireIndex, e + Rt);
    }
    tileReady(e, t, i, s, n, a, o, r) {
      this.posArr.set(t, e * t.length);
      this.normArr.set(i, e * i.length);
      this.curveArr.set(s, e * s.length);
      this.heightOffsetArr.set(this.showHeight, e * this.showHeight.length);
      this.roadProxArr.set(n, e * n.length);
      this.treeMaskArr.set(a, e * a.length);
      this.centroids[e] = o;
      this.readyCount++;
      this.drawCount++;
      if (this.readyCount == this.tileCount || r) {
        this.draw();
      }
    }
    registerRedrawCell(e) {
      this.redrawCells.push(e);
    }
    registerRedraw(e) {
      if (!(e.id in this.redrawTilesets)) {
        this.redrawTilesets[e.id] = e;
      }
    }
    hideTile(e) {
      this.heightOffsetArr.set(this.hideHeight, e * this.floatCount);
    }
    draw() {
      if (this.redrawCells.length) {
        let e;
        for (e of this.redrawCells) {
          e.retire();
          this.registerRedraw(e.tileset);
        }
        for (e in this.redrawTilesets) {
          this.redrawTilesets[e].update();
        }
      }
      this.mesh.visible = true;
      this.geo.drawCount(this.drawCount);
      this.geo.computeBoundingSphere(this.centroids);
      this.mesh.updateMatrix();
    }
    update() {
      this.geo.updateHeights();
    }
  };
  var bl = i.p + "static/media/road-despawns.677d3840.webp";
  const Al = {};
  var yl = class {
    constructor(e, t, i) {
      this.cells = [[], []];
      this.lods = [{
        res: Ot,
        node: null,
        horizon: Lt,
        tileSize: 5,
        tiles: Math.floor(2.5),
        prevCheck: {
          x: 0,
          z: 0
        }
      }, {
        res: Pt,
        node: null,
        horizon: Gt,
        tileSize: 3,
        tiles: Math.floor(1.5),
        prevCheck: {
          x: 0,
          z: 0
        }
      }];
      this.tilesets = [[], []];
      this.stagedCells = [];
      this.loadedCells = {};
      this.activeCells = {};
      this.counts = [0, 0];
      this.nearNode = null;
      this.medIndex = 0;
      this.medNode = null;
      this.seenIndex = -1;
      this.rearNode = null;
      this.prevCheckCell = {
        x: 0,
        z: 0
      };
      this.heightmap = e;
      this.container = new r.G();
      this.container.matrixAutoUpdate = false;
      this.despawnBarrier = new r.B(new r.J(4, 1), new r.C({
        map: nt(bl, 16),
        alphaTest: 0.5
      }));
      this.container.add(this.despawnBarrier);
      this.groundMaterial = t;
      this.resetLodConfig();
      this.cellClass = i;
      this.cellClass.initialise(() => {
        this.initialise();
      });
      if (!(xl.location.host.indexOf(vl) < 0)) {
        xl.location.host.length;
      }
      this.seenIndex = si.head.i;
    }
    preInit() {
      let e = xl.location.host.indexOf(vl);
      if (!(e < 0)) {
        xl.location.host.length;
      }
    }
    destroy() {
      for (this.container.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
        }
      }); this.container.children.length;) {
        this.container.remove(this.container.children[0]);
      }
    }
    loader() {
      if (this.progressNodes(true, 1)) {
        return (this.lods[1].node.i - this.seenIndex) / this.lods[1].horizon * 0.5;
      } else if (this.progressNodes(true, 0, 0)) {
        return 0.5 + (this.lods[0].node.i - this.seenIndex) / this.lods[0].horizon * 0.5;
      } else {
        return 1;
      }
    }
    resetLodConfig() {
      this.lods = [{
        res: Ot,
        node: null,
        horizon: Lt,
        tileSize: 5,
        tiles: Math.floor(2.5),
        prevCheck: {
          x: 0,
          z: 0
        }
      }, {
        res: Pt,
        node: null,
        horizon: Gt,
        tileSize: 3,
        tiles: Math.floor(1.5),
        prevCheck: {
          x: 0,
          z: 0
        }
      }];
    }
    reset(e) {
      this.heightmap = e;
      this.nearNode = si.head;
      this.seenIndex = si.head.i;
      this.resetLodConfig();
      for (let t of this.cells) {
        for (let e of t) {
          e.retire();
        }
      }
      for (let t of this.stagedCells) {
        t.retire();
        this.cells[t.lod].push(t);
      }
      this.stagedCells.length = 0;
      delete this.activeCells;
      this.activeCells = {};
      delete this.loadedCells;
      this.loadedCells = {};
      for (let t of this.tilesets) {
        for (let e of t) {
          e.reset();
        }
      }
      this.initialise();
    }
    handleMidlineReset() {
      if (si.tail.i < this.lods[0].node.i) {
        console.error("Near grid cannot reset gracefully");
      }
    }
    testGround(e, t, i) {
      let s = Math.floor(e / Tt);
      let n = Math.floor(t / Tt);
      if (i == null) {
        i = {
          n: [0, 1, 0]
        };
      }
      i.f = Ht;
      i.r = false;
      i.w = false;
      if (this.activeCells[s] && this.activeCells[s][n]) {
        i.n = this.activeCells[s][n].getNormal(e, t);
        let a = ii(e, t, this.activeCells[s][n].originNode, true);
        if (a.n.lWallDist && a.s == 1) {
          i.w = true;
          i.wi = Math.floor(a.n.lWallDist * 100);
          if (i.insideWall === true) {
            i.wd = a.d - (a.n.lWallDist - 0.2);
          } else if (i.insideWall === false) {
            i.wd = a.d - (a.n.lWallDist + 0.2);
          } else {
            i.wd = a.d - a.n.lWallDist;
          }
          i.ws = a.s;
          i.wn = a.n.n;
        }
        if (a.n.rWallDist && a.s == -1) {
          i.w = true;
          i.wi = Math.floor(a.n.rWallDist * 100) * -1;
          if (i.insideWall === true) {
            i.wd = a.d - (a.n.rWallDist - 0.2);
          } else if (i.insideWall === false) {
            i.wd = a.d - (a.n.rWallDist + 0.2);
          } else {
            i.wd = a.d - a.n.rWallDist;
          }
          i.wn = a.n.n;
          i.ws = a.s;
        }
        if (a.d < a.w) {
          if (this.cellClass.paved) {
            i.h = a.y;
          } else {
            i.h = this.activeCells[s][n].lookupHeight(e, t);
          }
          i.f = Wt;
          i.r = true;
        } else {
          if (a.d < a.w + Ut) {
            i.f = Et;
          }
          i.h = this.activeCells[s][n].lookupHeight(e, t);
        }
        return i;
      }
      i.h = this.heightmap.getXZ(e, t);
      i.n.length = 0;
      i.n.push(0, 1, 0);
      if (WR_openC()) WR_openGround(e, t, i);
      return i;
    }
    testHeight(e, t) {
      let i = Math.floor(e / Tt);
      let s = Math.floor(t / Tt);
      if (this.loadedCells[i] && this.loadedCells[i][s]) {
        let n = ii(e, t, this.loadedCells[i][s].originNode, true);
        if (n.d < n.w) {
          return n.y;
        } else {
          return this.loadedCells[i][s].lerpHeight(e, t, n);
        }
      }
      return this.heightmap.getXZ(e, t);
    }
    getCoords(e) {
      return {
        x: Math.floor(e.x / Tt),
        y: 0,
        z: Math.floor(e.z / Tt)
      };
    }
    getOrigin(e) {
      return {
        x: Math.floor(e.x / Tt) * Tt,
        y: 0,
        z: Math.floor(e.z / Tt) * Tt
      };
    }
    getCell(e, t) {
      let i = this.cells[e];
      if (i.length && (i[i.length - 1].retired || this.seenIndex - i[i.length - 1].originIndex > Bt)) {
        let e = i.pop();
        if (this.loadedCells[e.coords.x]?.[e.coords.z] && this.loadedCells[e.coords.x][e.coords.z].lod == e.lod) {
          delete this.loadedCells[e.coords.x][e.coords.z];
          if (t != e.coords.x && Object.keys(this.loadedCells[e.coords.x]).length == 0) {
            delete this.loadedCells[e.coords.x];
          }
        }
        if (this.activeCells[e.coords.x]?.[e.coords.z] && this.activeCells[e.coords.x][e.coords.z].lod == e.lod) {
          if (!this.rearNode || e.originNode.i > this.rearNode.i) {
            this.rearNode = e.originNode;
            this.despawnBarrier.position.copy(this.rearNode.next.p);
            this.despawnBarrier.position.y += 1;
            this.despawnBarrier.rotation.y = Math.PI * 0.5 - this.rearNode.next.a;
          }
          delete this.activeCells[e.coords.x][e.coords.z];
          if (t !== e.coords.x && Object.keys(this.activeCells[e.coords.x]).length == 0) {
            delete this.activeCells[e.coords.x];
          }
        }
        return e;
      }
      {
        let t = new this.cellClass(e, this.lods[e].res, this.heightmap);
        this.counts[e]++;
        return t;
      }
    }
    getTileset(e) {
      let t;
      let i = this.tilesets[e];
      if (i.length) {
        t = i[0];
        if (t.nextTileIndex <= t.maxTileIndex) {
          return t;
        }
        if (i.length > 1 && (t = i[i.length - 1], this.seenIndex >= t.retireIndex)) {
          i.unshift(i.pop());
          i[0].reset();
          return i[0];
        }
      }
      t = new fl(e, this.lods[e].res, this.lods[e].tileSize, i.length, this.groundMaterial);
      this.container.add(t.mesh);
      i.unshift(t);
      hn["nearcell-" + e] = i.length;
      return i[0];
    }
    initialise() {
      let e;
      let t;
      this.despawnBarrier.position.copy(si.head.p);
      this.despawnBarrier.position.y += 1;
      this.despawnBarrier.rotation.y = Math.PI * 0.5 - si.head.a;
      e = 1;
      for (; e >= 0; e--) {
        let i;
        let s;
        let n;
        let a;
        let o;
        let r;
        t = this.lods[e];
        t.node = si.head;
        i = this.getCoords(t.node.p);
        let h = t.tiles;
        for (s = -h; s <= h; s++) {
          a = i.x + s;
          n = -h;
          for (; n <= h; n++) {
            o = i.z + n;
            if (!(a in this.loadedCells)) {
              this.loadedCells[a] = {};
            }
            if (o in this.loadedCells[a]) {
              this.loadedCells[a][o].lod;
            }
            r = this.getCell(e);
            r.initGeneration(t.node, {
              x: a,
              z: o
            }, this.getTileset(e), true, this.heightmap);
            this.cells[e].unshift(r);
            this.loadedCells[a][o] = r;
            if (!(a in this.activeCells)) {
              this.activeCells[a] = {};
            }
            this.activeCells[a][o] = r;
          }
        }
        t.prevCheck.x = i.x;
        t.prevCheck.z = i.z;
      }
    }
    progressNodes(e = false, t = 0, i = 1) {
      let s;
      let n;
      Al.finished = 0;
      Al.l = i;
      for (; Al.l >= t; Al.l--) {
        Al.lod = this.lods[Al.l];
        if (Al.lod.node.i >= this.seenIndex + Al.lod.horizon) {
          Al.finished++;
        } else {
          Al.lod.node = Al.lod.node.next;
          Al.cs = this.getCoords(Al.lod.node.p);
          if (Al.cs.x != Al.lod.prevCheck.x || Al.cs.z != Al.lod.prevCheck.z) {
            Al.dx = Al.cs.x - Al.lod.prevCheck.x;
            Al.dz = Al.cs.z - Al.lod.prevCheck.z;
            Al.tf = Al.lod.tiles;
            Al.i = -Al.tf;
            for (; Al.i <= Al.tf; Al.i++) {
              if (Al.dx !== 0) {
                s = Al.cs.x + Al.dx * Al.tf;
                n = Al.cs.z + Al.i;
                if (!(s in this.loadedCells)) {
                  this.loadedCells[s] = {};
                }
                if (!(n in this.loadedCells[s]) || this.loadedCells[s][n].lod < Al.l) {
                  Al.c = this.getCell(Al.l, s);
                  Al.c.initGeneration(Al.lod.node, {
                    x: s,
                    z: n
                  }, this.getTileset(Al.l), e, this.heightmap);
                  this.hadLoadedLod = false;
                  if (this.loadedCells[s][n] && this.loadedCells[s][n].lod < Al.l) {
                    this.hadLoadedLod = true;
                  }
                  this.loadedCells[s][n] = Al.c;
                  if (e) {
                    this.hadLoadedLod;
                    this.cells[Al.l].unshift(Al.c);
                    if (s in this.activeCells) {
                      if (this.activeCells[s][n]) {
                        Al.c.tileset.registerRedrawCell(this.activeCells[s][n]);
                      }
                    } else {
                      this.activeCells[s] = {};
                    }
                    this.activeCells[s][n] = Al.c;
                  } else {
                    this.stagedCells.unshift(Al.c);
                  }
                }
              }
              if (Al.dz !== 0) {
                s = Al.cs.x + Al.i;
                n = Al.cs.z + Al.dz * Al.tf;
                if (!(s in this.loadedCells)) {
                  this.loadedCells[s] = {};
                }
                if (!(n in this.loadedCells[s]) || this.loadedCells[s][n].lod < Al.l) {
                  Al.c = this.getCell(Al.l, s);
                  Al.c.initGeneration(Al.lod.node, {
                    x: s,
                    z: n
                  }, this.getTileset(Al.l), e, this.heightmap);
                  this.hadLoadedLod = false;
                  if (this.loadedCells[s][n] && this.loadedCells[s][n].lod < Al.l) {
                    this.hadLoadedLod = true;
                  }
                  this.loadedCells[s][n] = Al.c;
                  if (e) {
                    this.hadLoadedLod;
                    this.cells[Al.l].unshift(Al.c);
                    if (s in this.activeCells) {
                      if (this.activeCells[s][n]) {
                        Al.c.tileset.registerRedrawCell(this.activeCells[s][n]);
                      }
                    } else {
                      this.activeCells[s] = {};
                    }
                    this.activeCells[s][n] = Al.c;
                  } else {
                    this.stagedCells.unshift(Al.c);
                  }
                }
              }
            }
            Al.lod.prevCheck.x = Al.cs.x;
            Al.lod.prevCheck.z = Al.cs.z;
          }
        }
      }
      return Al.finished < 2 - t;
    }
    update() {
      if (this.seenIndex < si.vehicleIndex) {
        this.seenIndex++;
        this.progressNodes();
      } else if (this.stagedCells.length) {
        Al.canPop = true;
        Al.max = this.stagedCells.length / 2 + 3;
        Al.s = this.stagedCells.length - 1;
        for (; Al.s >= 0 && !(--Al.max <= 0); Al.s--) {
          if (this.stagedCells[Al.s].generate() && Al.canPop) {
            Al.c = this.stagedCells.pop();
            this.cells[Al.c.lod].unshift(Al.c);
            if (this.activeCells[Al.c.coords.x]) {
              if (this.activeCells[Al.c.coords.x][Al.c.coords.z]) {
                if (!(this.activeCells[Al.c.coords.x][Al.c.coords.z].lod < Al.c.lod)) {
                  Al.c.retire();
                  continue;
                }
                Al.c.tileset.registerRedrawCell(this.activeCells[Al.c.coords.x][Al.c.coords.z]);
              }
            } else {
              this.activeCells[Al.c.coords.x] = {};
            }
            Al.c.display();
            this.activeCells[Al.c.coords.x][Al.c.coords.z] = Al.c;
          } else {
            Al.canPop = false;
          }
        }
      }
      hn["nearcell-staged"] = this.stagedCells.length;
    }
  };
  let Il = 250;
  let Sl = 50;
  const Ml = Math.floor(2);
  const Dl = {};
  const Cl = {};
  const kl = {};
  const Nl = {};
  class jl {
    constructor(e, t, i) {
      this.retiredCells = [];
      this.loadedCells = {};
      this.seenCells = {};
      this.tf = Math.floor(2.5);
      this.prevTile = {
        x: -99999,
        z: -99999
      };
      this.overlapCheckTile = {
        x: 0,
        z: 0
      };
      this.overlapPrevCheck = {
        x: -99999,
        z: -99999
      };
      this.overlapRedrawTiles = [];
      this.stagedTilesets = [];
      this.stagingCells = [];
      this.preStagedCells = [];
      this.upcomingTilesets = [];
      this.loadState = {
        init: false,
        overlap: false,
        tileset: false
      };
      this.preStagedCellMap = {};
      this.cellCount = 0;
      this.heightmap = e;
      this.groundMaterial = t;
      this.container = new r.G();
      this.cellClass = i;
      this.container.matrixAutoUpdate = false;
      this.seenIndex = si.vehicleIndex - 1;
      this.initialise();
    }
    destroy() {
      this.container.traverse(e => {
        if (e.isMesh) {
          e.geometry.dispose();
        }
      });
      this.container.clear();
    }
    reset(e) {
      this.heightmap = e;
      this.seenIndex = si.head.i;
      let t = Object.keys(Dl);
      for (let s of t) {
        delete Dl[s];
      }
      this.upcomingTilesets.length = 0;
      this.stagedTilesets.length = 0;
      this.prevTile.x = -9999;
      this.prevTile.z = -9999;
      let i = Object.keys(this.loadedCells);
      for (let s of i) {
        let e = Object.keys(this.loadedCells[s]);
        for (let t of e) {
          this.retireCell(s, t);
        }
      }
      this.stagingCells.length = 0;
      this.initialise();
    }
    loader() {
      if (this.stagingCells.length) {
        if (this.stagingCells[0].generate()) {
          this.stagingCells.shift();
        }
        return (this.stageInitCount - this.stagingCells.length) / this.stageInitCount;
      } else {
        return 1;
      }
    }
    initialise() {
      Il = Math.min(Mt / 10 * 2.5, 990);
      Sl = Math.max(10, Il / 4);
      let e = Object.keys(Dl);
      for (let i of e) {
        delete Dl[i];
      }
      let t = Object.keys(Cl);
      for (let i of t) {
        delete Cl[i];
        delete kl[i];
      }
      this.checkNode = si.vehicleNode;
      this.checkIndex = this.checkNode.i;
      this.seenIndex = si.vehicleIndex - 1;
      this.initialiseOverlapMap();
      this.checkInitialTileset(this.checkNode);
      this.checkStageTileset();
      while (this.preStagedCells.length) {
        Nl.psc = this.preStagedCells.shift();
        delete this.preStagedCellMap[this.getCellKey(Nl.psc[0], Nl.psc[1])];
        this.stageCell(Nl.psc);
      }
      this.stageInitCount = this.stagingCells.length;
      this.checkDrawTileset();
    }
    handleMidlineReset() {
      if (this.checkIndex > si.tail.i) {
        console.error("Midline reset will affect fargrid lookahead");
        this.checkNode = si.vehicleNode;
        this.checkIndex = si.vehicleIndex;
        throw new Error("Midline stuck at node " + si.tail.i);
      }
      if (this.overlapCheckNode.i >= si.tail.i) {
        let e = Object.keys(Cl);
        for (let t of e) {
          let e = Object.keys(Cl[t]);
          for (let i of e) {
            if (Cl[t][i].i > si.tail.i) {
              delete Cl[t][i];
              delete kl[t][i];
            }
          }
        }
        this.overlapCheckNode = si.tail;
      }
      this.seenIndex = Math.min(si.vehicleIndex, this.seenIndex);
    }
    retireCell(e, t) {
      if (this.seenCells[e]) {
        delete this.seenCells[e][t];
        if (Object.keys(this.seenCells[e]).length == 0) {
          delete this.seenCells[e];
        }
      }
      if (this.loadedCells[e]?.[t]) {
        let i = this.loadedCells[e][t];
        delete this.loadedCells[e][t];
        if (Object.keys(this.loadedCells[e]).length == 0) {
          delete this.loadedCells[e];
        }
        i.retire();
        this.retiredCells.push(i);
      }
    }
    checkActiveCell(e, t) {
      var i;
      var s;
      let n = Math.floor(e / Mt);
      let a = Math.floor(t / Mt);
      return !!((i = this.loadedCells[n]) === null || i === undefined || (s = i[a]) === null || s === undefined ? undefined : s.mesh.visible);
    }
    addOverlap(e, t, i, s, n = null, a = 1) {
      Dl[e] ||= {};
      Dl[e][t] ||= {};
      Dl[e][t][i] ||= {};
      if (!Dl[e][t][i][s] || Dl[e][t][i][s] < a) {
        Dl[e][t][i][s] = a;
      }
      if (n !== null && (!Dl[e][t][i][n] || Dl[e][t][i][n] < a)) {
        Dl[e][t][i][n] = a;
      }
      if (!Cl[e]) {
        Cl[e] = {};
        kl[e] = {};
      }
      Cl[e][t] ||= this.overlapCheckNode;
      kl[e][t] = this.overlapCheckNode;
    }
    applyTileOverlap(e, t, i, s, n) {
      let a = i + 1;
      let o = s + 1;
      this.addOverlap(e, t, i, s, o, n);
      this.addOverlap(e, t, a, s, o, n);
      if (i == 0) {
        this.addOverlap(e - 1, t, Dt, s, s + 1, n);
        if (s == 0) {
          this.addOverlap(e - 1, t - 1, Dt, Dt, null, n);
        } else if (o == Dt) {
          this.addOverlap(e - 1, t + 1, Dt, 0, null, n);
        }
      } else if (a == Dt) {
        this.addOverlap(e + 1, t, 0, s, s + 1, n);
        if (s == 0) {
          this.addOverlap(e + 1, t - 1, 0, Dt, null, n);
        } else if (o == Dt) {
          this.addOverlap(e + 1, t + 1, 0, 0, null, n);
        }
      }
      if (s == 0) {
        this.addOverlap(e, t - 1, i, Dt, null, n);
        this.addOverlap(e, t - 1, i + 1, Dt, null, n);
      } else if (o == Dt) {
        this.addOverlap(e, t + 1, i, 0, null, n);
        this.addOverlap(e, t + 1, i + 1, 0, null, n);
      }
    }
    initialiseOverlapMap() {
      this.overlapCheckNode = si.head;
      let e = Math.floor(this.overlapCheckNode.p.x / zt);
      let t = Math.floor(this.overlapCheckNode.p.z / zt);
      this.overlapPrevCheck.x = e;
      this.overlapPrevCheck.z = t;
      let i;
      let s;
      let n;
      let a;
      let o;
      let r;
      let h = Math.floor(2);
      for (let l = -h; l <= h; l++) {
        for (let d = -h; d <= h; d++) {
          i = (e + l) * zt / Mt;
          s = (t + d) * zt / Mt;
          n = Math.floor(i);
          a = Math.floor(s);
          o = (e + l) % Dt;
          r = (t + d) % Dt;
          if (o < 0) {
            o += Dt;
          }
          if (r < 0) {
            r += Dt;
          }
          if (l == -h || l == h || d == -h || d == h) {
            this.applyTileOverlap(n, a, o, r, -1);
          } else {
            this.applyTileOverlap(n, a, o, r, Math.abs(this.overlapCheckNode.g));
          }
        }
      }
      for (this.overlapCheckNode = this.overlapCheckNode.next; this.overlapCheckNode.i < si.vehicleIndex + 1000;) {
        this.updateOverlapMap();
      }
    }
    updateOverlapRedraw() {
      Nl.fz2 = Mt / 2;
      Nl.oci = this.overlapRedrawTiles.length - 1;
      for (; Nl.oci >= 0; Nl.oci--) {
        var s;
        var n;
        Nl.ocx = this.overlapRedrawTiles[Nl.oci][0];
        Nl.ocz = this.overlapRedrawTiles[Nl.oci][1];
        Nl.cx = kl[Nl.ocx][Nl.ocz].p.x;
        Nl.cz = kl[Nl.ocx][Nl.ocz].p.z;
        if ((Nl.cx - this.overlapCheckNode.p.x) * (Nl.cx - this.overlapCheckNode.p.x) + (Nl.cz - this.overlapCheckNode.p.z) * (Nl.cz - this.overlapCheckNode.p.z) > 40000) {
          this.overlapRedrawTiles.splice(Nl.oci, 1);
          if (this.loadedCells[Nl.ocx]?.[Nl.ocz]) {
            this.loadedCells[Nl.ocx][Nl.ocz].resetOverlapMap(kl[Nl.ocx]?.[Nl.ocz], Dl[Nl.ocx]?.[Nl.ocz]);
            if (this.loadedCells[Nl.ocx][Nl.ocz].ready) {
              this.stagingCells.push(this.loadedCells[Nl.ocx][Nl.ocz]);
            } else {
              let e = this.loadedCells[Nl.ocx][Nl.ocz];
              console.log(e.genRow, e.overlapIndex, e.treeGenIndex, e.farWallRenderer.ready);
            }
          } else {
            console.log((s = this.loadedCells[Nl.ocx]) === null || s === undefined || (n = s[Nl.ocz]) === null || n === undefined ? undefined : n.ready);
          }
        }
      }
    }
    updateOverlapMap() {
      Nl.nx = Math.floor(this.overlapCheckNode.p.x / zt);
      Nl.nz = Math.floor(this.overlapCheckNode.p.z / zt);
      if (Nl.nx == this.overlapPrevCheck.x && Nl.nz == this.overlapPrevCheck.z && this.overlapCheckNode.next) {
        this.overlapCheckNode = this.overlapCheckNode.next;
        return;
      }
      let e;
      let t;
      let i;
      let s;
      if (this.overlapRedrawTiles.length) {
        this.updateOverlapRedraw();
      }
      Nl.dx = Nl.nx - this.overlapPrevCheck.x;
      Nl.dz = Nl.nz - this.overlapPrevCheck.z;
      this.overlapPrevCheck.x = Nl.nx;
      this.overlapPrevCheck.z = Nl.nz;
      let n;
      let a;
      let o;
      let r = Ml;
      for (o = 1 - r; o <= r; o++) {
        if (Nl.dx != 0) {
          n = this.overlapCheckNode.p.x + Nl.dx * r * zt;
          a = this.overlapCheckNode.p.z + o * zt;
          e = Math.floor(n / Mt);
          t = Math.floor(a / Mt);
          if (!(e in this.seenCells)) {
            this.seenCells[e] = {};
          }
          this.seenCells[e][t] = this.overlapCheckNode.i;
          if (this.loadedCells[e]?.[t] && !this.loadedCells[e][t].needsOverlapRedraw) {
            this.loadedCells[e][t].needsOverlapRedraw = true;
            this.overlapRedrawTiles.push([e, t]);
          }
          i = Math.floor((n - e * Mt) / zt);
          s = Math.floor((a - t * Mt) / zt);
          this.applyTileOverlap(e, t, i, s, -1);
        }
        if (Nl.dz !== 0) {
          n = this.overlapCheckNode.p.x + o * zt;
          a = this.overlapCheckNode.p.z + Nl.dz * r * zt;
          e = Math.floor(n / Mt);
          t = Math.floor(a / Mt);
          if (!(e in this.seenCells)) {
            this.seenCells[e] = {};
          }
          this.seenCells[e][t] = this.overlapCheckNode.i;
          if (this.loadedCells[e]?.[t] && !this.loadedCells[e][t].needsOverlapRedraw) {
            this.loadedCells[e][t].needsOverlapRedraw = true;
            this.overlapRedrawTiles.push([e, t]);
          }
          i = Math.floor((n - e * Mt) / zt);
          s = Math.floor((a - t * Mt) / zt);
          this.applyTileOverlap(e, t, i, s, -1);
        }
      }
      r -= 1;
      o = -r;
      for (; o <= r; o++) {
        if (Nl.dx != 0) {
          n = this.overlapCheckNode.p.x + Nl.dx * r * zt;
          a = this.overlapCheckNode.p.z + o * zt;
          e = Math.floor(n / Mt);
          t = Math.floor(a / Mt);
          if (!(e in this.seenCells)) {
            this.seenCells[e] = {};
          }
          this.seenCells[e][t] = this.overlapCheckNode.i;
          i = Math.floor((n - e * Mt) / zt);
          s = Math.floor((a - t * Mt) / zt);
          this.applyTileOverlap(e, t, i, s, Math.abs(this.overlapCheckNode.g));
        }
        if (Nl.dz !== 0) {
          n = this.overlapCheckNode.p.x + o * zt;
          a = this.overlapCheckNode.p.z + Nl.dz * r * zt;
          e = Math.floor(n / Mt);
          t = Math.floor(a / Mt);
          if (!(e in this.seenCells)) {
            this.seenCells[e] = {};
          }
          this.seenCells[e][t] = this.overlapCheckNode.i;
          i = Math.floor((n - e * Mt) / zt);
          s = Math.floor((a - t * Mt) / zt);
          this.applyTileOverlap(e, t, i, s, Math.abs(this.overlapCheckNode.g));
        }
      }
      if (this.overlapCheckNode.next) {
        this.overlapCheckNode = this.overlapCheckNode.next;
      }
    }
    checkInitialTileset(e) {
      let t;
      let i;
      let s;
      let n;
      let a = this.getCoords(e.p);
      let o = a.x;
      let r = a.z;
      let h = {
        node: e,
        originIndex: e.i,
        newTiles: [],
        deadTiles: []
      };
      for (t = -this.tf; t <= this.tf; t++) {
        s = t + o;
        i = -this.tf;
        for (; i <= this.tf; i++) {
          n = i + r;
          h.newTiles.push([s, n]);
          if (!(s in this.seenCells)) {
            this.seenCells[s] = {};
          }
          if (!(n in this.seenCells) || e.i > this.seenCells[s][n]) {
            this.seenCells[s][n] = e.i;
          }
        }
      }
      this.upcomingTilesets.push(h);
      this.prevTile.x = o;
      this.prevTile.z = r;
    }
    checkTilesetForNode(e) {
      let t = this.getCoords(e.p);
      let i = t.x;
      let s = t.z;
      if (i === this.prevTile.x && s === this.prevTile.z) {
        return;
      }
      let n;
      let a;
      let o;
      let r;
      let h;
      let l;
      let d;
      let c;
      let p = i - this.prevTile.x;
      let u = s - this.prevTile.z;
      let g = {
        node: e,
        originIndex: this.checkIndex,
        newTiles: [],
        deadTiles: []
      };
      if (p !== 0) {
        h = this.prevTile.x + p * (this.tf + 1);
        l = this.prevTile.x - p * this.tf;
      }
      if (u !== 0) {
        d = this.prevTile.z + u * (this.tf + 1);
        c = this.prevTile.z - u * this.tf;
      }
      n = -this.tf;
      for (; n <= this.tf; n++) {
        o = n + i;
        a = -this.tf;
        for (; a <= this.tf; a++) {
          r = a + s;
          if (p !== 0) {
            if (o == h) {
              g.newTiles.push([h, r]);
            }
            if (o - p == l) {
              g.deadTiles.push([l, r - u]);
            }
          }
          if (u !== 0) {
            if (r == d) {
              g.newTiles.push([o, d]);
            }
            if (r - u == c) {
              if (l === undefined || o - p !== l) {
                g.deadTiles.push([o - p, c]);
              }
            }
          }
          if (!(o in this.seenCells)) {
            this.seenCells[o] = {};
          }
          if (!(r in this.seenCells[o]) || this.checkIndex > this.seenCells[o][r]) {
            this.seenCells[o][r] = this.checkIndex;
          }
        }
      }
      this.upcomingTilesets.push(g);
      this.prevTile.x = i;
      this.prevTile.z = s;
    }
    getCellKey(e, t) {
      return e + ":" + t;
    }
    checkStageTileset() {
      if (this.upcomingTilesets[0].originIndex < si.vehicleIndex + Sl) {
        let e;
        let t;
        let i;
        let s;
        let n = this.upcomingTilesets.shift();
        for (i of n.newTiles) {
          e = i[0];
          t = i[1];
          s = this.getCellKey(e, t);
          if ((!(e in this.loadedCells) || !(t in this.loadedCells[e])) && !(s in this.preStagedCellMap)) {
            this.preStagedCellMap[s] = true;
            this.preStagedCells.push([e, t]);
          }
        }
        this.stagedTilesets.push(n);
      }
    }
    stageCell(e) {
      Nl.c = this.getCell();
      Nl.x = e[0];
      Nl.z = e[1];
      if (!(Nl.x in this.loadedCells)) {
        this.loadedCells[Nl.x] = {};
      }
      Nl.redraw = !!this.loadedCells[Nl.x][Nl.z]?.needsOverlapRedraw;
      Nl.c.initGeneration(Nl.x, Nl.z, Cl[Nl.x]?.[Nl.z], kl[Nl.x]?.[Nl.z], Dl[Nl.x]?.[Nl.z], this.heightmap, Nl.redraw);
      this.loadedCells[Nl.x][Nl.z] = Nl.c;
      this.stagingCells.push(Nl.c);
    }
    checkDrawTileset() {
      if (si.vehicleIndex >= this.stagedTilesets[0].originIndex) {
        let s;
        let n = this.stagedTilesets[0];
        for (s of n.newTiles) {
          var e;
          var t;
          if (!((e = this.loadedCells[s[0]]) === null || e === undefined || (t = e[s[1]]) === null || t === undefined ? undefined : t.ready)) {
            return;
          }
          this.loadedCells[s[0]][s[1]].display();
        }
        for (s of n.deadTiles) {
          let e = s[0];
          let t = s[1];
          if (e in this.seenCells && this.seenCells[e][t] < n.originIndex) {
            this.retireCell(e, t);
            if (Dl[e]) {
              delete Dl[e][t];
              if (Object.keys(Dl[e]).length == 0) {
                delete Dl[e];
              }
            }
            if (Cl[e]) {
              delete Cl[e][t];
              delete kl[e][t];
              if (Object.keys(Cl[e]).length == 0) {
                delete Cl[e];
                delete kl[e];
              }
            }
          } else if (this.loadedCells[e]?.[t]) {
            this.loadedCells[e][t].hide();
          }
        }
        this.stagedTilesets.shift();
      }
    }
    update() {
      if (this.checkIndex < si.vehicleIndex + Il && this.checkNode.next) {
        this.checkNode = this.checkNode.next;
        this.checkIndex = this.checkNode.i;
        this.checkTilesetForNode(this.checkNode);
      } else if (this.overlapCheckNode.i < si.vehicleIndex + 1000) {
        this.updateOverlapMap();
      } else if (this.preStagedCells.length) {
        Nl.psc = this.preStagedCells.shift();
        delete this.preStagedCellMap[this.getCellKey(Nl.psc[0], Nl.psc[1])];
        this.stageCell(Nl.psc);
      } else if (this.stagingCells.length) {
        Nl.max = this.stagingCells.length / 2 + 2;
        Nl.c = 0;
        for (; Nl.c < this.stagingCells.length && !(--Nl.max <= 0); Nl.c++) {
          if (this.stagingCells[Nl.c].generate()) {
            this.stagingCells.splice(Nl.c, 1);
            Nl.c--;
          }
        }
        hn["farcells-staged"] = this.stagingCells.length;
      }
      if (this.seenIndex < si.vehicleIndex) {
        if (this.upcomingTilesets.length) {
          this.checkStageTileset();
        }
        if (this.stagedTilesets.length) {
          this.checkDrawTileset();
        }
        this.seenIndex++;
      }
    }
    getCoords(e) {
      return {
        x: Math.floor(e.x / Mt),
        y: 0,
        z: Math.floor(e.z / Mt)
      };
    }
    getOrigin(e) {
      return {
        x: Math.floor(e.x / Mt) * Mt,
        y: 0,
        z: Math.floor(e.z / Mt) * Mt
      };
    }
    getCell() {
      if (this.retiredCells.length) {
        return this.retiredCells.pop();
      }
      this.cellCount++;
      let e = new this.cellClass(this.heightmap, this.groundMaterial);
      hn.farcells = this.cellCount;
      this.container.add(e.mesh);
      return e;
    }
  }
  var zl = new class {
    constructor() {
      this.arng = new window.alea(Ze);
      this.container = new r.G();
      this.scene = null;
      this.envLayer = new r.G();
      this.vehicleOrigin = new r.W();
      this.loadProg = 0;
      this.sceneReady = false;
      this.checkPerformance = false;
      this.topographyLoaderInit = this._topographyLoaderInit.bind(this);
      this.topographyReset = this._topographyReset.bind(this);
      this.topographyLoader = this._topographyLoader.bind(this);
      this.sceneReset = this._sceneReset.bind(this);
      this.sceneLoaderInit = this._sceneLoaderInit.bind(this);
      this.sceneLoader = this._sceneLoader.bind(this);
      this.updateConfig = this._updateConfig.bind(this);
      this.farGridLoaderInit = this._farGridLoaderInit.bind(this);
      this.farGridReset = this._farGridReset.bind(this);
      this.farGridLoader = this._farGridLoader.bind(this);
      this.nearGridReset = this._nearGridReset.bind(this);
      this.nearGridLoaderInit = this._nearGridLoaderInit.bind(this);
      this.nearGridLoader = this._nearGridLoader.bind(this);
      this.postGridLoader = this._postGridLoader.bind(this);
      this.setSceneTopographyBound = this.setSceneToplogy.bind(this);
      this.setSceneSkinBound = this.setSceneSkin.bind(this);
      this.setSceneWeatherIndexBound = this.setSceneWeatherIndex.bind(this);
      this.sunOffset = new r.W();
      this.checkTimer = 0.2;
      this.lastCheckTime = -1;
      this.skySpeed = 5;
      this.skyOffset = 225;
      jh.addListener("topography", this.setSceneTopographyBound);
      jh.addListener("skin", this.setSceneSkinBound);
      jh.addListener("weatherIndex", this.setSceneWeatherIndexBound);
      this.container.add(this.envLayer);
      ct(jh.value.viewLodIndex);
      pt(jh.value.detailLodIndex);
    }
    nextSkin() {
      let e = jh.value.sceneName;
      let t = jh.value.skin;
      let i = jh.value.weatherIndex;
      let s = jh.sceneMeta.scenes[e];
      i++;
      if (s.skinWeathers[t].length > i) {
        jh.set("weatherIndex", i);
      } else {
        let e = s.skins.indexOf(t);
        jh.set("weatherIndex", 0);
        jh.set("skin", s.skins[(e + 1) % s.skins.length]);
      }
    }
    prevSkin() {
      let e = jh.value.sceneName;
      let t = jh.value.skin;
      let i = jh.value.weatherIndex;
      let s = jh.sceneMeta.scenes[e];
      let n = s.skinWeathers[t];
      i--;
      if (i >= 0) {
        jh.set("weatherIndex", i);
      } else {
        let e = s.skins.indexOf(t) - 1;
        if (e < 0) {
          e = s.skins.length - 1;
        }
        jh.set("weatherIndex", n.length - 1);
        jh.set("skin", s.skins[e]);
      }
    }
    initScene(e) {
      let t = e;
      if (this.scene) {
        this.envLayer.remove(this.scene.container);
        this.scene.destroy();
        delete this.scene;
      }
      this.scene = new t(this.getNearGridHeightAt.bind(this));
      this.envLayer.add(this.scene.container);
      this.scene.sanitiseConfig(jh);
      this.scene.initialise(Ze, jh.value, () => this.onSceneReady());
    }
    onSceneReady() {
      this.loadProg = 0;
      this.sceneReady = true;
      this.heightmap = this.scene.heightmap;
      if (this.midline) {
        this.container.remove(this.midline.container);
        this.midline.destroy();
      }
      this.midline = new ul();
      this.getOriginPose();
      this.midline.initialise(Ze, this.heightmap, this.vehicleOrigin);
      this.midlineAttempts = 0;
      (function () {
        let e = window;
        let t = "promptdrive.local";
        if (!(e.location.host.indexOf(t) < 0)) {
          e.location.host.length;
          t.length;
        }
      })();
      el.sendUpdate("skinChange", this.scene.getSkinName(jh.value.skin));
    }
    _topographyLoaderInit() {
      this.sceneReady = false;
      this.loadProg = 0;
      this.loadTime = Date.now();
      if (window.localStorage.getItem("seed_failed")) {
        console.log("BAD SEED");
        window.localStorage.removeItem("seed_failed");
      }
      this.checkPerformance = false;
      if (!window.localStorage.getItem("analytics_returningPlayer")) {
        console.log("Env: Analysing performance for dynamic config");
        this.checkPerformance = true;
      }
      this.initScene(yh[jh.value.sceneName]);
    }
    _topographyReset() {
      this.sceneReady = false;
      this.scene.reset(Ze, jh.value, () => this.onSceneReady);
    }
    _topographyLoader() {
      if (this.sceneReady) {
        return this.buildMidline();
      } else {
        return 0;
      }
    }
    _sceneReset() {}
    _sceneLoaderInit() {
      console.log(" - Topography initialised in", Date.now() - this.loadTime);
      el.midlineLoadTime = Date.now() - this.loadTime;
      if (el.playerProfile) {
        el.playerProfile.midlineLoadTime = el.midlineLoadTime;
      }
    }
    _sceneLoader() {
      this.loadProg = this.scene.loader();
      if (this.loadProg >= 1) {
        this.scene.setScene(jh.value);
        this.initSky();
        this.initRoad();
      }
      return this.loadProg;
    }
    _updateConfig() {
      ct(jh.value.viewLodIndex);
      pt(jh.value.detailLodIndex);
      this.scene.updateConfig(jh.value.viewLodIndex, jh.value.detailLodIndex);
      this.scene.setScene(jh.value);
      let e = Nt * 2;
      this.sky.scale.set(e, e, e);
      if (jh.value.detailLodIndex * jh.value.viewLodIndex == 0) {
        this.sky.visible = false;
      } else {
        this.sky.visible = true;
      }
      Xs.far = Nt;
      Xs.updateProjectionMatrix();
    }
    _farGridLoaderInit() {
      this.loadTime = Date.now();
      if (this.farGrid) {
        this.farGrid.destroy();
        this.envLayer.remove(this.farGrid.container);
        delete this.farGrid;
      }
      this.farGrid = new jl(this.heightmap, this.scene.groundMaterial, this.scene.farGridCell);
      this.envLayer.add(this.farGrid.container);
    }
    _farGridReset() {
      this.farGrid.reset(this.heightmap);
    }
    _farGridLoader() {
      this.loadProg = this.farGrid.loader();
      return this.loadProg;
    }
    _nearGridReset() {
      this.nearGrid.reset(this.heightmap);
    }
    _nearGridLoaderInit() {
      console.log(" - Far grid initialised in", Date.now() - this.loadTime);
      if (this.nearGrid) {
        this.nearGrid.destroy();
        this.envLayer.remove(this.nearGrid.container);
        delete this.nearGrid;
      }
      this.nearGrid = new yl(this.heightmap, this.scene.groundMaterial, this.scene.nearGridCell);
      this.envLayer.add(this.nearGrid.container);
    }
    _nearGridLoader() {
      this.loadProg = this.nearGrid.loader();
      if (this.loadProg == 1) {
        console.log(" - Both grids initialised in", Date.now() - this.loadTime);
        el.envLoadTime = Date.now() - this.loadTime;
        if (el.playerProfile) {
          el.playerProfile.envLoadTime = el.envLoadTime;
        }
        el.sendUpdate("loadTimes", {
          midline: el.midlineLoadTime,
          env: el.envLoadTime
        });
      }
      return this.loadProg;
    }
    _postGridLoader() {
      this.scene.onGridReady();
      return 1;
    }
    buildMidline() {
      this.loadProg = this.midline.loader();
      if (this.loadProg < 1) {
        if (this.loadProg < 0) {
          this.midlineAttempts++;
          if (this.midlineAttempts >= 25 || jh.initialNode == 0 && this.midlineAttempts >= 4) {
            console.log("Too many failed - reloading");
            Ve(null, true);
            return;
          } else {
            this.getOriginPose(this.midlineAttempts);
            if (this.vehicleOrigin.x + this.vehicleOrigin.z > 1000000) {
              Ve(Date.now(), true);
              return;
            } else {
              this.midline.initialise(Ze, this.heightmap, this.vehicleOrigin);
              return 0;
            }
          }
        } else {
          return this.loadProg;
        }
      } else {
        this.midline.finalise();
        this.scene.onMidlineReady();
        this.loadProg = 0;
        return 1;
      }
    }
    setSceneToplogy(e) {
      this.scene.setTopography(e);
    }
    setSceneSkin(e) {
      this.scene.setSkin(e);
      el.sendUpdate("skinChange", this.scene.getSkinName(e));
    }
    setSceneWeatherIndex(e) {
      this.scene.setWeatherIndex(e);
      el.sendUpdate("weatherChange", e);
    }
    initSky() {
      if (this.sky) {
        return;
      }
      let e = Nt * 2;
      this.sky = new r.B(new r.J(1, 1, 10, 10), _t);
      this.sky.rotation.x = Math.PI / 2;
      this.sky.position.y = 200;
      this.sky.renderOrder = -100;
      this.sky.scale.set(e, e, e);
      this.sky.frustumCulled = false;
      this.envLayer.add(this.sky);
    }
    initRoad() {
      if (this.roadController) {
        this.roadController.destroy();
        this.container.remove(this.roadController.container);
        delete this.roadController;
      }
      this.roadController = new ml();
      this.container.add(this.roadController.container);
    }
    getHeightAt(e, t, i) {
      return this.heightmap.getXZ(e, t, i);
    }
    getNearGridHeightAt(e, t) {
      return this.nearGrid.testHeight(e, t);
    }
    testGround(e, t) {
      return this.nearGrid.testGround(e.x, e.z, t);
    }
    testFarGrid(e, t) {
      return this.farGrid.checkActiveCell(e, t);
    }
    getHeight(e, t, i) {
      let s = this.nearGrid.testHeight(e.x, e.z);
      return s || this.heightmap.getXZ(e.x, e.z, i);
    }
    getOriginPose(e = 0) {
      const wrPose = WR_pose0();
      if (wrPose) {
        this.vehicleOrigin.set(wrPose.x, this.getHeightAt(wrPose.x, wrPose.z), wrPose.z);
        return this.vehicleOrigin;
      }
      let t = new window.alea(Ze);
      let i = 0 + e * 500;
      let s = e * 500;
      let n = this.getHeightAt(i, s);
      let a = this.getHeightAt(i + 1, s + 1);
      let o = Math.abs((a - n) / 1.414);
      while (n < 20 || o > 0.5) {
        i += Math.abs(t()) * 100;
        s += Math.abs(t()) * 100;
        n = this.getHeightAt(i, s);
        a = this.getHeightAt(i + 1, s + 1);
        o = Math.abs((a - n) / 1.414);
      }
      n = this.getHeightAt(i, s);
      this.vehicleOrigin.set(i, n, s);
      return this.vehicleOrigin;
    }
    update(e, t) {
      if (this.midline.update()) {
        try {
          this.roadController.update();
        } catch (Cu) {
          Cu.cause = "roadController";
          throw Cu;
        }
        try {
          this.scene.update(e, t);
        } catch (Cu) {
          Cu.cause = "sceneController";
          throw Cu;
        }
        try {
          this.nearGrid.update();
        } catch (Cu) {
          Cu.cause = "nearGrid";
          throw Cu;
        }
        try {
          this.farGrid.update();
        } catch (Cu) {
          Cu.cause = "farGrid";
          throw Cu;
        }
      } else {
        this.roadController.handleMidlineReset();
        this.scene.handleMidlineReset();
        this.nearGrid.handleMidlineReset();
        this.farGrid.handleMidlineReset();
      }
      this.scene.updateAudio();
      this.updateSky(e, t);
    }
    updateSky(e, t) {
      It.position.x = Ae.position.x + It.sunOffset.x;
      It.position.y = Ae.position.y + It.sunOffset.y;
      It.position.z = Ae.position.z + It.sunOffset.z;
      this.sky.position.x = Ae.position.x;
      this.sky.position.y = Ae.position.y + this.skyOffset;
      this.sky.position.z = Ae.position.z;
      _t.userData.time.value = t * this.skySpeed;
      _t.uniformsNeedUpdate = true;
    }
  }();
  const Ol = {
    Chase: {
      name: "Near Chase",
      i: 0,
      pitch: {
        near: 0.3,
        far: 0.2
      },
      yOffset: {
        near: 0.8,
        far: 1
      },
      posOffset: new r.W(0, 0, 1.4),
      range: {
        near: 3.5,
        far: 4.5
      },
      farSpeed: 45,
      smoothFactor: 1.5
    },
    ChaseFar: {
      name: "Far Chase",
      i: 1,
      pitch: {
        near: 0.25,
        far: 0.15
      },
      yOffset: {
        near: 1,
        far: 2
      },
      posOffset: new r.W(0, 0, 0),
      range: {
        near: 7,
        far: 10
      },
      farSpeed: 45,
      smoothFactor: 1.25
    },
    FirstPerson: {
      name: "First Person",
      i: 2,
      pitch: {
        near: 0.05,
        far: 0.05
      },
      yOffset: {
        near: 0.7,
        far: 0.7
      },
      posOffset: new r.W(0, 0.6, 1.4),
      smoothFactor: 0.33,
      range: {
        near: 0.75,
        far: 0.75
      },
      farSpeed: 45,
      rollFactor: -0.75
    },
    Hood: {
      name: "Hood",
      i: 5,
      pitch: {
        near: 0.05,
        far: 0.05
      },
      yOffset: {
        near: 0.7,
        far: 0.7
      },
      posOffset: new r.W(0, 0.45, 3.2),
      range: {
        near: 0.75,
        far: 0.75
      },
      farSpeed: 45,
      smoothFactor: 0.3,
      rollFactor: -0.75
    },
    Bonnet: {
      name: "Bonnet",
      i: 3,
      posOffset: new r.W(),
      rollFactor: -0.75
    },
    Debug: {
      name: "Debug",
      i: 4,
      pitch: {
        near: 0.5,
        far: 0.5
      },
      yOffset: {
        near: 10,
        far: 20
      },
      posOffset: new r.W(0, 0, 0),
      smoothFactor: 1.5,
      range: {
        near: 40,
        far: 40
      },
      farSpeed: 45
    }
  };
  let Ll = ["Chase", "ChaseFar", "FirstPerson"];
  const Rl = "config-camera-mode";
  var Tl = class {
    smoothLerp(e) {
      return (3 - (e = Math.min(1, e)) * 2) * -1 * e * e + 1;
    }
    smootherLerp(e) {
      return ((e = Math.min(1, e)) * (e * 6 - 15) + 10) * e * e * e * -1 + 1;
    }
    constructor(e) {
      this.onViewChange = () => {};
      this.mode = Ol[Ll[Oh]];
      this.modeIndex = 0;
      this.boosting = false;
      this.targetFOV = 0;
      this.curFOV = Ct;
      this.boostFOV = Ct + 3;
      this.onFovBound = this.onFov.bind(this);
      this.posOffsetX = 1;
      this.setVehicleSideBound = this.setVehicleSide.bind(this);
      this.setSeatBound = this.setSeat.bind(this);
      this.orientation = new r.m(0, 0, 0, "YXZ");
      this.targets = {
        y: 0,
        x: 0
      };
      this.vCenter = new r.W();
      this.camFwd = new r.W();
      this.uLerpA = 0;
      this.uLerpB = 0;
      this.uDist = 0;
      this.uSmoothA = 0;
      this.uSmoothB = 0;
      this.uH = 0;
      this.uCollisionCheck = 1;
      this.randFrame = false;
      this.onViewChange = e;
      this.camera = Xs;
      this.camera.zoom = 1;
      this.camera.updateProjectionMatrix();
      this.camera.add(xe.listener);
      Ae.addListener(ve, this.reset.bind(this));
      Ae.addListener(we, this.initVehicleAngles.bind(this));
      Fe.addListener("side", this.setVehicleSideBound);
      Fe.addListener("seat", this.setSeatBound);
      this.setVehicleSide(Fe.value.side);
      this.setSeat(Fe.value.seat);
      jh.addListener("verticalFov", this.onFovBound);
      if (window.localStorage.getItem(Rl)) {
        try {
          this.modeIndex = JSON.parse(window.localStorage.getItem(Rl));
        } catch {
          console.log("Camera: Failed to load mode from memory");
        }
      }
      this.initVehicleAngles(true);
    }
    onFov() {
      this.camera.fov = Ct;
      this.camera.updateProjectionMatrix();
    }
    setVehicleSide(e) {
      if (Fe.seat == 0) {
        this.posOffsetX = e == 0 ? -1 : 1;
      } else {
        this.posOffsetX = e == 1 ? -1 : 1;
      }
    }
    setSeat(e) {
      if (Fe.side == 0) {
        this.posOffsetX = e == 0 ? -1 : 1;
      } else {
        this.posOffsetX = e == 1 ? -1 : 1;
      }
    }
    initVehicleAngles(e = false) {
      if (!Ae.cameras) {
        return;
      }
      Ll = Object.keys(Ae.cameras);
      let t = Ae.cameras;
      for (let i in t) {
        let e = Ol[i];
        let s = t[i];
        e.isFirstPerson = !!s.isFirstPerson;
        e.nearPlane = s.nearPlane || 0.35;
        e.pitch = s.pitch;
        e.yOffset = s.yOffset;
        e.posOffset.fromArray(s.posOffset);
        e.range = s.range;
        e.farSpeed = s.farSpeed;
        e.smoothFactor = s.smoothFactor;
        e.hideVehicle = s.hideVehicle;
      }
      this.modeIndex %= Ll.length;
      this.mode = Ol[Ll[this.modeIndex]];
      if (!e) {
        window.localStorage.setItem(Rl, this.modeIndex);
      }
      this.reset();
    }
    updateViewDist() {
      this.camera.far = kt;
      this.camera.updateProjectionMatrix();
    }
    reset() {
      let e = 0;
      if (!isNaN(this.orientation.y + this.targets.y)) {
        e = this.targets.y - this.orientation.y;
      }
      e %= Math.PI * 2;
      this.uLerpA = this.smoothLerp(Ae.speed / this.mode.farSpeed);
      this.uLerpB = 1 - this.uLerpA;
      this.targets.x = this.mode.pitch.near * this.uLerpA + this.mode.pitch.far * this.uLerpB + Ae.pitch;
      this.targets.x *= -1;
      this.targets.y = Ae.heading - Math.PI;
      this.targets.z = 0;
      if (this.mode.rollFactor) {
        this.targets.z = Ae.roll * this.mode.rollFactor;
      }
      this.orientation.x = this.targets.x;
      this.orientation.y = this.targets.y - e;
      this.orientation.z = this.targets.z;
      Ae.geo.visible = !this.mode.hideVehicle;
      this.camera.near = this.mode.nearPlane || 0.35;
      this.camera.fov = Ct;
      if (this.mode.isFirstPerson) {
        Js.set(true);
        this.camera.fov *= 0.95;
      } else {
        Js.set(false);
      }
      this.camera.updateProjectionMatrix();
    }
    setSize(e, t) {
      this.camera.aspect = e / t;
      this.camera.updateProjectionMatrix();
      this.onViewChange();
    }
    updateFirstPerson(e) {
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
      }
      if (w.mouseAxis.y > 0 && D.value != 1 && ie.value.MouseLook) {
        if (Math.sign(this.posOffsetX) == Math.sign(w.mouseScreen.x)) {
          t -= w.mouseScreen.x * 0.8;
        } else {
          t -= w.mouseScreen.x * 1;
        }
      }
      if (this.targets.y < -2 && t > 2) {
        this.orientation.y += Math.PI * 2;
      } else if (this.targets.y > 2 && t < -2) {
        this.orientation.y -= Math.PI * 2;
      }
      this.targets.y = t;
      this.orientation.y = this.orientation.y * 0.8 + this.targets.y * 0.2;
      this.orientation.x = this.orientation.x * 0.9 + -Ae.pitch * 0.8 * 0.1;
      this.orientation.z = this.orientation.z * 0.9 + -Ae.roll * 0.5 * 0.1;
      this.updateCamState();
    }
    update(e) {
      if (Y.signal.CameraMode) {
        this.modeIndex = (this.modeIndex + 1) % Ll.length;
        this.mode = Ol[Ll[this.modeIndex]];
        window.localStorage.setItem(Rl, this.modeIndex);
        this.reset();
        el.sendUpdate("cameraChange", Ll[this.modeIndex]);
      }
      if (this.mode.isFirstPerson) {
        return this.updateFirstPerson(e);
      }
      this.uLerpA = this.smoothLerp(Ae.speed / this.mode.farSpeed);
      this.uLerpB = 1 - this.uLerpA;
      this.uSmoothA = Math.min(e / (zh * this.mode.smoothFactor), 1);
      this.uSmoothC = this.uSmoothA / 2;
      this.uSmoothB = 1 - this.uSmoothA;
      this.uSmoothD = 1 - this.uSmoothC;
      this.vCenter.set(this.mode.posOffset.x * this.posOffsetX, this.mode.posOffset.y, this.mode.posOffset.z).applyQuaternion(Ae.quaternion).add(Ae.position);
      this.vCenter.y += this.mode.yOffset.near * this.uLerpA + this.mode.yOffset.far * this.uLerpB;
      this.camera.position.copy(this.vCenter);
      let t = Ae.heading - Math.PI;
      if (this.targets.y < -2 && t > 2) {
        this.orientation.y += Math.PI * 2;
      } else if (this.targets.y > 2 && t < -2) {
        this.orientation.y -= Math.PI * 2;
      }
      this.targets.y = t;
      if (this.mode.rollFactor) {
        this.targets.x = this.mode.pitch.near * this.uLerpA + this.mode.pitch.far * this.uLerpB + Ae.pitch;
        this.targets.z = Ae.roll * this.mode.rollFactor;
        this.orientation.z = this.targets.z * this.uSmoothA + this.orientation.z * this.uSmoothB;
      } else {
        this.targets.x = this.mode.pitch.near * this.uLerpA + this.mode.pitch.far * this.uLerpB + Ae.pitch;
        this.targets.x = Math.max(-0.2, this.targets.x);
      }
      this.targets.x *= -1;
      this.orientation.x = this.targets.x * this.uSmoothC + this.orientation.x * this.uSmoothD;
      this.orientation.y = this.targets.y * this.uSmoothA + this.orientation.y * this.uSmoothB;
      this.updateCamState();
      this.uDist = this.mode.range.near * this.uLerpA + this.mode.range.far * this.uLerpB;
      this.camera.position.add(this.camFwd.multiplyScalar(-this.uDist));
      this.uCollisionCheck -= e;
      if (this.mode.i < 2 && this.uCollisionCheck < 0) {
        this.uH = zl.getHeight(this.camera.position) + 1.5;
        if (this.uH > this.camera.position.y) {
          this.camera.position.y = this.uH;
          this.camera.lookAt(this.vCenter);
        } else if (this.uH < this.camera.position.y + 2) {
          this.uCollisionCheck = (this.uH - this.camera.position.y) / 2;
        } else {
          this.collisionCheck = 1;
        }
      }
    }
    updateCamState() {
      this.camera.setRotationFromEuler(this.orientation);
      this.camera.getWorldDirection(this.camFwd);
      Xs.fwd.copy(this.camFwd).normalize().multiplyScalar(-1);
      this.camera.speed = Ae.speed;
    }
    updateConfig() {}
    destroy() {
      if (this.camera) {
        this.camera.clear();
      }
      if (Ae.geo) {
        Ae.geo.visible = true;
      }
      Fe.removeListener("side", this.setVehicleSideBound);
      jh.removeListener("verticalFov", this.onFovBound);
    }
  };
  const Pl = 75;
  const Gl = 0.001;
  const Bl = 2.5;
  var Wl = class {
    smoothLerp(e) {
      return (3 - (e = Math.min(1, e)) * 2) * -1 * e * e + 1;
    }
    smootherLerp(e) {
      return ((e = Math.min(1, e)) * (e * 6 - 15) + 10) * e * e * e * -1 + 1;
    }
    pass() {}
    constructor(e, t) {
      this.onViewChange = () => {};
      this.modeIndex = 0;
      this.onSettingsChangedBound = this.onSettingsChanged.bind(this);
      this.lockChangeAlertBound = this.lockChangeAlert.bind(this);
      this.onMouseMoveBound = this.onMouseMove.bind(this);
      this.orientation = new r.m(0, 0, 0, "YXZ");
      this.targets = {
        y: 0,
        x: 0
      };
      this.vCenter = new r.W();
      this.camFwd = new r.W();
      this.uLerpA = 0;
      this.uLerpB = 0;
      this.uDist = 0;
      this.uSmoothA = 0;
      this.uSmoothB = 0;
      this.uH = 0;
      this.uCollisionCheck = 1;
      this.randFrame = false;
      this.dir = new r.W();
      this.leftVec = new r.W(0, 0, 1);
      this.upVec = new r.W(0, 1, 0);
      this.camUp = new r.W();
      this.camLeft = new r.W();
      this.trackPosition = new r.W();
      this.targetPosition = new r.W();
      this.targetSmoothing = 0.025;
      this.posVec = new r.W();
      this.sX = 0;
      this.sZ = 1;
      this.targetSpeed = 0;
      this.speed = 0;
      this.baseSpeed = 75;
      this.targetElevSpeed = 0;
      this.elevSpeed = 0;
      this.baseElevSpeed = 25;
      this.targetRotSpeed = 0;
      this.rotSpeed = 0;
      this.baseRotSpeed = 1;
      this.targetRotX = 0;
      this.targetRotY = 0;
      this.mouseSense = 0.001;
      this.targetZoom = 1;
      this.curZoom = 1;
      this.maxZoom = Math.sqrt(8);
      this.minZoom = Math.sqrt(0.75);
      this.zoomSpeed = 2.5;
      this.xSmooth = 0.003;
      this.rotSmooth = 0.02;
      this.scrollInput = 0;
      this.matchSpeed = false;
      this.track = false;
      this.camPrevPos = new r.W();
      this.onViewChange = e;
      this.camera = Xs;
      this.camContainer = new r.G();
      this.camContainer.add(this.camera);
      this.camContainer.rotation.order = "ZYX";
      this.camera.rotation.set(0, 0, 0);
      this.camera.rotation.y = Math.PI;
      this.camera.fov = 68;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(0, 0, 0);
      this.camera.speed = 0;
      this.canvas = t;
      this.canvas.requestPointerLock = t.requestPointerLock || t.mozRequestPointerLock;
      document.exitPointerLock = document.exitPointerLock || document.mozExitPointerLock || this.pass;
      this.canvas.onclick = () => {
        this.canvas.requestPointerLock();
      };
      document.addEventListener("pointerlockchange", this.lockChangeAlertBound, false);
      xe.listener.frustumCulled = false;
      w.lockScroll("cinecam");
      k.addListener("any", this.onSettingsChangedBound);
      this.onSettingsChanged();
      this.camera.add(xe.listener);
      if (J) {
        this.debug = new r.B(new r.S(2, 32, 16), new r.C({
          color: 110832
        }));
        tl.add(this.debug);
      }
      this.reset();
    }
    onSettingsChanged() {
      this.baseSpeed = Pl * k.value.baseSpeed;
      this.baseElevSpeed = Pl * k.value.elevationSpeed;
      this.mouseSense = Gl * k.value.mouseSense;
      this.zoomSpeed = Bl * k.value.zoomSpeed;
      if (k.value.smoothing == 0) {
        this.rotSmooth = 0;
      } else {
        this.rotSmooth = 0.84 + Math.cbrt(k.value.smoothing) * 0.15;
      }
      this.boostFactor = k.value.boostFactor;
    }
    lockChangeAlert() {
      if (document.pointerLockElement === this.canvas || document.mozPointerLockElement === this.canvas) {
        document.addEventListener("mousemove", this.onMouseMoveBound, false);
      } else {
        document.removeEventListener("mousemove", this.onMouseMoveBound, false);
      }
    }
    onMouseMove(e) {
      this.targetRotY -= e.movementX * this.mouseSense / this.curZoom;
      this.targetRotX += e.movementY * this.mouseSense * this.camera.aspect / this.curZoom;
    }
    updateViewDist() {
      this.camera.far = kt;
      this.camera.updateProjectionMatrix();
    }
    reset() {
      this.camContainer.position.copy(Ae.position);
      this.camContainer.position.y += 5;
      this.camContainer.rotation.y = Ae.heading;
      this.camContainer.rotation.x = 0.2;
      this.curZoom = 1;
      this.targetZoom = 1;
      this.sX = Math.sin(this.camContainer.rotation.y + Math.PI);
      this.sZ = Math.cos(this.camContainer.rotation.y + Math.PI);
      this.targetPosition.copy(this.camContainer.position);
      this.targetRotX = this.camContainer.rotation.x;
      this.targetRotY = this.camContainer.rotation.y;
    }
    setSize(e, t) {
      this.camera.aspect = e / t;
      this.camera.updateProjectionMatrix();
      this.onViewChange();
    }
    update(e) {
      if (w.key[V.CameraMatchSpeed]) {
        w.key[V.CameraMatchSpeed] = false;
        this.matchSpeed = !this.matchSpeed;
      }
      if (J && w.key[V.NodeDebug]) {
        let e = ti(this.camContainer.position.x, this.camContainer.position.z, si.vehicleNode, true).n;
        let t = ii(this.camContainer.position.x, this.camContainer.position.z, e);
        console.log("Near node is " + t.n.i + " at dist " + t.d);
        this.debug.position.copy(t.n.p);
        w.key[V.NodeDebug] = false;
      }
      if (this.matchSpeed) {
        this.targetSpeed = Math.max(1, Ae.speed);
      } else {
        this.speed = this.speed * 0.9;
        this.targetSpeed = 0;
      }
      this.targetElevSpeed = 0;
      this.posVec.set(0, 0, 0);
      this.dir.x = 0;
      this.hadInput = false;
      if (w.key[V.Forward]) {
        this.hadInput = true;
        this.posVec.x -= e * this.speed * this.sX;
        this.posVec.z -= e * this.speed * this.sZ;
      }
      if (w.key[V.Backward]) {
        this.hadInput = true;
        this.posVec.x += e * this.speed * this.sX;
        this.posVec.z += e * this.speed * this.sZ;
      }
      this.dir.z = 0;
      if (w.key[V.Left]) {
        this.hadInput = true;
        this.posVec.x -= e * this.speed * this.sZ;
        this.posVec.z += e * this.speed * this.sX;
      }
      if (w.key[V.Right]) {
        this.hadInput = true;
        this.posVec.x += e * this.speed * this.sZ;
        this.posVec.z -= e * this.speed * this.sX;
      }
      this.hadElev = false;
      if (w.click.right) {
        this.hadElev = true;
        this.posVec.y -= e * this.elevSpeed;
      } else if (w.click.left) {
        this.hadElev = true;
        this.posVec.y += e * this.elevSpeed;
      }
      if (this.hadInput && !this.matchSpeed) {
        this.targetSpeed = this.baseSpeed;
      }
      if (this.hadElev) {
        this.targetElevSpeed = this.baseElevSpeed;
      }
      this.speedMult = 1;
      if (w.key[V.BoostAccel]) {
        this.speedMult = this.boostFactor;
        this.targetSpeed *= this.boostFactor;
      }
      this.speed = this.speed * 0.9 + this.targetSpeed * 0.1;
      this.elevSpeed = this.elevSpeed * 0.95 + this.targetElevSpeed * 0.05;
      this.hadRot = false;
      this.targetRotSpeed = 0;
      if (w.key[V.LeftArrow]) {
        this.hadRot = true;
        this.targetRotY += e * this.rotSpeed;
      } else if (w.key[V.RightArrow]) {
        this.hadRot = true;
        this.targetRotY -= e * this.rotSpeed;
      }
      if (w.key[V.UpArrow]) {
        this.hadRot = true;
        this.targetRotX -= e * this.rotSpeed * 0.5;
      } else if (w.key[V.DownArrow]) {
        this.hadRot = true;
        this.targetRotX += e * this.rotSpeed * 0.5;
      }
      if (this.hadRot) {
        this.targetRotSpeed = this.baseRotSpeed * 1 / this.curZoom;
      }
      this.rotSpeed = this.rotSpeed * 0.98 + this.targetRotSpeed * 0.02;
      this.camContainer.rotation.x = this.camContainer.rotation.x * this.rotSmooth + this.targetRotX * (1 - this.rotSmooth);
      this.camContainer.rotation.y = this.camContainer.rotation.y * this.rotSmooth + this.targetRotY * (1 - this.rotSmooth);
      this.sX = Math.sin(this.camContainer.rotation.y + Math.PI);
      this.sZ = Math.cos(this.camContainer.rotation.y + Math.PI);
      this.scrollInput = this.scrollInput * 0.9 + w.scrollDelta * 0.1;
      if (this.scrollInput != 0) {
        this.targetZoom -= this.scrollInput * e * this.zoomSpeed * this.speedMult;
        this.targetZoom = Math.max(Math.min(this.maxZoom, this.targetZoom), this.minZoom);
        w.scrollDelta = 0;
      }
      this.curZoom = this.curZoom * 0.95 + this.targetZoom * 0.05;
      if (this.curZoom != this.camera.zoom) {
        this.camera.zoom = this.curZoom * this.curZoom;
        this.camera.updateProjectionMatrix();
      }
      if (this.track) {
        this.trackPosition.copy(Ae.frontAxlePosition);
        this.trackPosition.y += 0.5;
        this.camContainer.lookAt(this.trackPosition);
      }
      if (w.key[V.ResetCamera]) {
        this.reset();
        w.key[V.ResetCamera] = false;
      }
      this.camera.getWorldDirection(this.camFwd);
      this.targetPosition.add(this.posVec);
      this.camContainer.position.lerp(this.targetPosition, this.targetSmoothing);
      this.camPrevPos.copy(this.camContainer.position);
      this.uCollisionCheck -= e;
      if (this.uCollisionCheck < 0) {
        this.uH = zl.getHeight(this.targetPosition) + 0.5;
        if (this.uH > this.targetPosition.y) {
          this.targetPosition.y = this.uH;
        } else if (this.uH < this.targetPosition.y + 2) {
          this.uCollisionCheck = (this.uH - this.targetPosition.y) / 2;
        } else {
          this.collisionCheck = 1;
        }
      }
    }
    updateConfig() {}
    destroyCinecam() {
      if (this.camContainer) {
        this.camContainer.clear();
      }
      if (this.camera) {
        this.camera.clear();
      }
      document.removeEventListener("mousemove", this.onMouseMoveBound, false);
      if (document.exitPointerLock) {
        document.exitPointerLock();
      }
      if (this.canvas) {
        this.canvas.onclick = () => {};
      }
      tl.remove(this.debug);
      k.removeListener(this.onSettingsChangedBound);
      w.unlockScroll("cinecam");
    }
    destroy() {
      this.destroyCinecam();
    }
  };
  function Fl(e, t) {
    if (t == 0) {
      if (e > 0) {
        return Math.PI / 2;
      } else {
        return Math.PI * 3 / 2;
      }
    } else if (e == 0) {
      if (t > 0) {
        return 0;
      } else {
        return Math.PI;
      }
    } else if (e > 0) {
      if (t > 0) {
        return Math.atan(e / t);
      } else {
        return Math.PI + Math.atan(e / t);
      }
    } else if (t < 0) {
      return Math.PI + Math.atan(e / t);
    } else {
      return Math.PI * 2 + Math.atan(e / t);
    }
  }
  var El = new class extends l {
    constructor(...e) {
      super(...e);
      this.default = -9.81;
      this.value = -9.81;
    }
  }();
  const Zl = [0.44704, 0.277778];
  const Hl = [Zl[0] * 60, Zl[1] * 100];
  const Ql = 0;
  const Yl = 1;
  var Vl = new class extends p {
    getConversion(e) {
      this.conversion = Zl[e];
      this.default.speed = Hl[e];
      if (this.value.speed != null) {
        this.set("speed", Math.round(this.value.speed / this.conversion / 5) * 5 * this.conversion);
      }
    }
    toggleMode() {
      this.set("control", (this.value.control + 1) % 2);
    }
    constructor() {
      super();
      this.default = {
        enabled: false,
        speed: Hl[0],
        control: Ql
      };
      this.value = {
        enabled: false,
        speed: Hl[0],
        control: Ql
      };
      this.conversion = Zl[ie.Units];
      this.getConversionBound = this.getConversion.bind(this);
      this.vehicleTypeChangedBound = this.vehicleTypeChanged.bind(this);
      try {
        if (window.localStorage.getItem("speed-control_enabled") !== null) {
          this.value.enabled = !!JSON.parse(window.localStorage.getItem("speed-control_enabled"));
        }
        if (window.localStorage.getItem("speed-control_speed") !== null) {
          this.value.speed = JSON.parse(window.localStorage.getItem("speed-control_speed"));
        }
        if (window.localStorage.getItem("speed-control_control") !== null) {
          this.value.control = JSON.parse(window.localStorage.getItem("speed-control_control"));
        }
      } catch (Cu) {
        console.warn("Failed to load speed control settings");
      }
      if (le.cruisecontrol && !isNaN(le.cruisecontrol)) {
        this.value.speed = le.cruisecontrol / 3.6;
        this.value.enabled = true;
        this.value.control = Ql;
      }
      ie.addListener(q.Units, this.getConversionBound);
      Y.addListener("IncSpeedControl", this.inc5.bind(this));
      Y.addListener("DecSpeedControl", this.dec5.bind(this));
      Fe.addListener("type", this.vehicleTypeChangedBound);
    }
    vehicleTypeChanged(e) {
      this.default.speed = Math.min(Hl[ie.Units], je[e].metrics.topSpeed);
      this.set("speed", Math.min(je[e].metrics.topSpeed, this.value.speed));
    }
    reset() {
      this.setMany({
        enabled: true,
        speed: Hl[ie.Units]
      });
    }
    set(e, t, i = false) {
      if (e in this.value && this.value[e] !== t) {
        if (e == "speed") {
          if (Ae.metrics && t > Ae.metrics.topSpeed * Fe.speedFactor) {
            t = Ae.metrics.topSpeed * Fe.speedFactor;
          } else if (t <= 0) {
            return;
          }
          if (t != null) {
            t = Math.max(Math.min(Ae.metrics.topSpeed * Fe.speedFactor, t), 0);
            t = Math.round(t / this.conversion / 5) * 5 * this.conversion;
          }
          window.localStorage.setItem("speed-control_speed", t);
        } else if (e == "control") {
          window.localStorage.setItem("speed-control_control", t);
        } else if (e == "enabled") {
          window.localStorage.setItem("speed-control_enabled", t);
        }
        this.value[e] = t;
        if (!i) {
          this.onChanged(e, this.value[e]);
        }
      }
    }
    inc5() {
      this.set("speed", this.value.speed + this.conversion * 5);
    }
    dec5() {
      this.set("speed", this.value.speed - this.conversion * 5);
    }
  }();
  var Ul = i.p + "static/media/achievement.97104f4a.mp3";
  const Xl = {
    edge: false
  };
  const Jl = {
    edge: "achievement-edge"
  };
  var ql = new class extends p {
    constructor(...e) {
      super(...e);
      this.value = Xl;
      this.hasLoaded = false;
      this.sound = null;
      this.loadAchievements();
      this.hasLoaded = true;
      if (xe.hasInit) {
        this.onAudioInit();
      } else {
        xe.addInitListener(this.onAudioInit.bind(this));
      }
    }
    onAudioInit() {
      xe.getAudio(Ul, e => {
        this.sound = e;
      });
    }
    set(e, t) {
      var i;
      if (e in this.value && !this.value[e] && t == 1) {
        if ((i = this.sound) !== null && i !== undefined) {
          i.play();
        }
        window.localStorage.setItem(Jl[e], t);
      }
      super.set(e, t);
    }
    loadAchievements() {
      let e;
      let t;
      for (t in this.value) {
        e = JSON.parse(window.localStorage.getItem(Jl[t]) || Xl[t]);
        this.value[t] = e;
      }
    }
  }();
  const Kl = new p({
    steerSpeedFactor: 0.75
  }, "controls_global_settings");
  const _l = {
    steerSpeedFactor: {
      readable: "Top speed steer limiter",
      desc: "Narrows the maximum steer angle as speed increases",
      type: u.FloatRange,
      default: 0.75,
      min: 0,
      max: 0.9,
      precision: 2
    }
  };
  var $l = Kl;
  const ed = Object.keys(je);
  const td = () => ({
    personal: id(),
    global: {
      daily: id(),
      allTime: id()
    }
  });
  const id = () => {
    let e = {};
    for (let t of Sh) {
      e[t] = {};
      for (let i of ed) {
        e[t][i] = -1;
      }
    }
    return e;
  };
  const sd = td();
  var nd = new class extends p {}({
    ...sd,
    key: "fastestMile",
    seconds: -1,
    live: {
      value: -1,
      progress: 0,
      prev: 0
    },
    liveInterval: {
      startTime: 0,
      startNode: 0,
      endNode: 160
    }
  });
  const ad = [{
    key: "fastestMile",
    label: "Fastest Any Mile",
    unit: "seconds",
    state: nd,
    stateKey: "seconds"
  }, {
    key: "fastestFirstFive",
    label: "Fastest First Five Miles",
    unit: "seconds"
  }, {
    key: "furthestJourney",
    label: "Furthest Single Journey",
    unit: "meters"
  }, {
    key: "furthestOnRoad",
    label: "Furthest On-Road",
    unit: "meters"
  }];
  var od = new class extends p {
    constructor(e) {
      super(e);
      this.updateView();
      this.loadRecords();
      this.listenRecords();
      Fe.addListener("type", this.onVehicleChanged.bind(this));
    }
    switchBoard() {
      if (this.view.board == "global") {
        this.set("view", {
          ...this.view,
          board: "personal"
        });
      } else {
        this.set("view", {
          ...this.view,
          board: "global"
        });
      }
    }
    switchTime() {
      if (this.view.time == "daily") {
        this.set("view", {
          ...this.view,
          time: "allTime"
        });
      } else {
        this.set("view", {
          ...this.view,
          time: "daily"
        });
      }
    }
    loadRecords() {
      for (let e of ad) {
        if (e.state) {
          e.state.set("personal", this.getRecords("records_" + e.key));
        }
      }
    }
    updateView() {
      this.set("view", {
        ...this.view,
        topography: jh.initialValue.topography,
        vehicle: Fe.value.type
      });
    }
    onVehicleChanged(e) {
      this.updateView();
    }
    listenRecords() {}
    getRecords(e) {
      let t = null;
      try {
        t = JSON.parse(window.localStorage.getItem(e));
      } catch (Cu) {
        console.warn("Could not load record " + e + " from local storage");
      }
      if (t == null) {
        t = td().personal;
      }
      return t;
    }
    storeRecords(e, t) {
      window.localStorage.setItem("records_" + e, JSON.stringify(t));
    }
    getStorage(e) {
      let t = null;
      try {
        t = JSON.parse(window.localStorage.getItem(e));
      } catch (Cu) {
        console.warn("Could not load record " + e + " from local storage");
      }
      return t;
    }
    encodeKey(e) {
      return "records_" + jh.initialValue.topography + "_" + Fe.value.type + "_" + e;
    }
    store(e, t) {
      if (isNaN(t)) {
        console.warn("Avoiding record of NaN value ", t);
      } else if (t < 0) {
        console.warn("Avoiding record of default value ", t);
      } else {
        window.localStorage.setItem(this.encodeKey(e), t);
      }
    }
  }({
    view: {
      topography: "normal",
      vehicle: "Roadster",
      time: "daily",
      board: "personal"
    },
    global: null
  });
  var rd = new class extends l {
    constructor(...e) {
      super(...e);
      this.default = false;
      this.value = false;
    }
  }();
  var hd = new class {
    constructor() {
      this.onDisplayBound = this.onDisplay.bind(this);
      this.onSocketBound = this.onSocket.bind(this);
      this.hasInit = false;
      this.updateViewBound = this.updateView.bind(this);
      this.seenIndex = 0;
      this.updateBound = this.update.bind(this);
      this.endNodeOffset = 0;
      this.endNodeTracker = 0;
      if (Wh.value !== null) {
        this.onSocket(Wh.value);
      } else {
        Wh.addListener(this.onSocketBound);
      }
      od.addListener("view", this.updateViewBound);
      rd.addListener(this.onDisplayBound);
    }
    onDisplay(e) {
      if (e) {
        this.resetFastestMile();
        oe.addSlowListener(this.updateBound);
      } else {
        oe.addSlowListener(this.updateBound);
      }
    }
    onSocket(e) {
      e.on("leaderboard", this.onNewLeaderboard.bind(this));
      e.on("partialLeaderboard", this.onPartialLeaderboard.bind(this));
      e.on("newRecord", this.onNewRecord.bind(this));
      e.emit("requestLeaderboard");
    }
    onNewLeaderboard(e) {
      od.set("global", e);
    }
    onPartialLeaderboard(e) {}
    onNewRecord(e) {
      console.log("Got a new record!");
    }
    submitRecord(e, t, i, s, n = "Anonymous") {
      if (Wh.value && !WR_on()) {
        Wh.value.emit("challengeRecord", {
          key: i,
          topography: e,
          vehicle: t,
          value: s,
          name: n
        });
      }
    }
    updateView(e) {
      this.resetFastestMile();
    }
    pause() {
      this.paused = true;
    }
    resume() {
      this.paused = false;
      if (!this.hasInit) {
        this.resetFastestMile();
      }
      this.hasInit = true;
    }
    init() {
      od.updateView();
      this.resetFastestMile();
      this.paused = true;
      this.hasInit = false;
    }
    resetFastestMile() {
      nd.set("liveInterval", {
        startTime: oe.playTime,
        startNode: si.vehicleIndex,
        endNode: si.vehicleIndex + 160
      });
      nd.set("live", {
        value: 0,
        prev: nd.live.prev,
        progress: 0
      });
    }
    nodeDidChange() {
      jh.saveProgress(si.vehicleIndex);
    }
    update(e) {
      if (!this.paused) {
        this.updateFastestMile(e);
        this.seenIndex = si.vehicleIndex;
      }
    }
    checkRecordBreak(e, t, i) {
      return !WR_on() && !(e < 1) && (this.tr = t.personal[od.view.topography][od.view.vehicle], (e < this.tr || this.tr < 0) && (t.personal[od.view.topography][od.view.vehicle] = e, true));
    }
    updateFastestMile(e) {
      nd.live.value += e * 1000 / 1000;
      if (this.seenIndex !== si.vehicleIndex) {
        nd.live.progress = (si.vehicleIndex - nd.liveInterval.startNode) / 160;
        if (nd.liveInterval.endNode <= si.vehicleIndex) {
          if (this.checkRecordBreak(nd.live.value, nd)) {
            nd.onChanged("personal", nd.personal);
            od.storeRecords(nd.key, nd.personal);
          }
          this.submitRecord(od.view.topography, od.view.vehicle, nd.key, nd.live.value);
          nd.set("liveInterval", {
            startTime: oe.playTime,
            startNode: si.vehicleIndex,
            endNode: si.vehicleIndex + 160
          });
          nd.live.prev = nd.live.value;
          nd.live.value = 0;
          nd.live.progress = 0;
        }
      }
      nd.onChanged("live", nd.live);
    }
  }();
  const ld = {
    None: 0,
    Basic: 1,
    Reset: 2,
    Boost: 3,
    UTurn: 4,
    Reverse: 5
  };
  const dd = {
    Reset: "seen-reset",
    Boost: "seen-boost"
  };
  const cd = {
    Basic: Gh.newUser,
    Reset: localStorage.getItem(dd.Reset) == null,
    Boost: localStorage.getItem(dd.Boost) == null
  };
  const pd = e => {
    if (e in cd) {
      cd[e] = false;
      localStorage.setItem(dd[e], true);
      if (ud.value == ld[e]) {
        ud.set(ld.None);
      }
    }
  };
  const ud = new l(Gh.newUser ? ld.Basic : ld.None);
  var gd = ud;
  var md = i.p + "static/media/tyres_01_m.2ec57852.mp3";
  var xd = i.p + "static/media/tyres_01_m_int.5d27166a.mp3";
  var vd = i.p + "static/media/sus_01.7d5083fe.mp3";
  var wd = i.p + "static/media/veh_brake_02.4c95eb2a.mp3";
  var fd = i.p + "static/media/rolling_offroad_04.2c2c84b8.mp3";
  var bd = i.p + "static/media/rolling_offroad_04_int.83dac2e0.mp3";
  var Ad = i.p + "static/media/rolling_06_int.d04bedc2.mp3";
  var yd = i.p + "static/media/veh_scrape_01.3499a87a.mp3";
  var Id = i.p + "static/media/hit_01.377ae224.mp3";
  var Sd = i.p + "static/media/hit_02.6113c161.mp3";
  var Md = i.p + "static/media/hit_03.44417d70.mp3";
  var Dd = i.p + "static/media/veh_scrape_01_int.2d544904.mp3";
  var Cd = i.p + "static/media/hit_01_int.5eb83eb2.mp3";
  var kd = i.p + "static/media/hit_02_int.f90043d1.mp3";
  var Nd = i.p + "static/media/hit_03_int.b6faf4a8.mp3";
  const jd = "roll";
  const zd = "engine";
  const Od = "engine2";
  const Ld = "brake";
  const Rd = "boost";
  const Td = 0.8;
  let Pd = 0.8;
  const Gd = {
    brake: wd,
    boost: Ie,
    engine2: wd
  };
  const Bd = {
    sus: vd,
    tyre: md,
    tyreInt: xd,
    roll: null,
    rollInt: Ad,
    offroad: fd,
    offroadInt: bd
  };
  const Wd = {
    hits: [Id, Sd, Md],
    hitsInt: [Cd, kd, Nd],
    scrape: yd,
    scrapeInt: Dd
  };
  var Fd = class {
    constructor(e) {
      this.sounds = {
        tyres: [],
        tyresExt: [],
        tyresInt: [],
        sus: [],
        rolls: [],
        rollsExt: [],
        rollsInt: [],
        offroads: [],
        offroadsExt: [],
        offroadsInt: []
      };
      this.worldSounds = {
        hits: [],
        hitsInt: [],
        hitsExt: [],
        scrape: null,
        scapeInt: null,
        scrapeExt: null
      };
      this.audioReady = false;
      this.paved = true;
      this.interior = false;
      this.updateNull = () => {};
      this.vol = 0;
      this.decel = false;
      this.lerpTarget = 2;
      this.speedTarget = 0;
      this.accelPower = 0;
      this.boostT = 0;
      this.brakeT = 0;
      this.tls = [0, 0, 0, 0];
      this.coll = false;
      this.hitIndex = 0;
      this.vc = e;
      this.update = this.updateNull;
      if (jh.sceneName == "Planet") {
        this.paved = false;
      }
      jh.addListener("sceneName", e => this.paved = e !== "Planet");
      Js.addListener(this.onInteriorChanged.bind(this));
    }
    onInteriorChanged(e) {
      if (this.audioReady) {
        if (e) {
          for (let e of this.worldSounds.hits) {
            e.setVolume(0);
          }
          this.worldSounds.hits = this.worldSounds.hitsInt;
          this.worldSounds.scrape.setVolume(0);
          this.worldSounds.scrape.stop();
          this.worldSounds.scrape = this.worldSounds.scrapeInt;
          for (let e of this.sounds.offroadsExt) {
            e.setVolume(0);
          }
          this.sounds.offroads = this.sounds.offroadsInt;
          for (let e of this.sounds.rollsExt) {
            e.setVolume(0);
          }
          this.sounds.rolls = this.sounds.rollsInt;
        } else {
          for (let e of this.worldSounds.hits) {
            e.setVolume(0);
          }
          this.worldSounds.hits = this.worldSounds.hitsExt;
          this.worldSounds.scrape.setVolume(0);
          this.worldSounds.scrape.stop();
          this.worldSounds.scrape = this.worldSounds.scrapeExt;
          for (let e of this.sounds.offroadsInt) {
            e.setVolume(0);
          }
          this.sounds.offroads = this.sounds.offroadsExt;
          for (let e of this.sounds.rollsInt) {
            e.setVolume(0);
          }
          this.sounds.rolls = this.sounds.rollsExt;
        }
      }
    }
    suspend() {
      var e;
      for (let i in this.sounds) {
        var t;
        if (Array.isArray(this.sounds[i])) {
          for (let e of this.sounds[i]) {
            e.setVolume(0);
          }
        } else if ((t = this.sounds[i]) !== null && t !== undefined) {
          t.setVolume(0);
        }
      }
      for (let i of this.worldSounds.hits) {
        i.setVolume(0);
      }
      if ((e = this.worldSounds.scrape) !== null && e !== undefined) {
        e.setVolume(0);
      }
    }
    initForVehicle(e, t, i) {
      this.update = this.updateNull;
      this.inputs = t;
      this.wheels = i;
      this.soundCount = 0;
      this.soundLoaded = 0;
      this.soundsHaveInit = false;
      for (let o in e.audio) {
        this.loadSound(o, e.audio[o]);
      }
      for (let o in Gd) {
        if (!e.audio[o]) {
          this.loadSound(o, Gd[o]);
        }
      }
      Bd.roll = e.audio.roll;
      this.loadWorldSounds();
      for (let o in this.sounds) {
        var s;
        var n;
        for (let e = 0; e < this.sounds[o].length; e++) {
          this.sounds[o][e].stop();
        }
        if ((s = (n = this.sounds[o]).stop) !== null && s !== undefined) {
          s.call(n);
        }
      }
      let a = [];
      if (e.bike) {
        Pd = 0.8;
        a.push({
          x: 0,
          z: e.wheels.length
        }, {
          x: 0,
          z: 0
        });
      } else {
        Pd = 0.64;
        a.push({
          x: e.wheels.width / 2,
          z: e.wheels.length
        }, {
          x: -e.wheels.width / 2,
          z: e.wheels.length
        }, {
          x: e.wheels.width / 2,
          z: 0
        }, {
          x: -e.wheels.width / 2,
          z: 0
        });
      }
      for (let o = 0; o < a.length; o++) {
        this.loadTyre(o, a[o]);
      }
      this.lerpTarget = 0;
      this.speedTarget = 0;
      this.soundsHaveInit = true;
    }
    soundDidLoad() {
      this.soundLoaded++;
      if (this.soundsHaveInit && this.soundLoaded >= this.soundCount) {
        this.audioReady = true;
        if (Js.value) {
          this.worldSounds.scrape = this.worldSounds.scrapeInt;
          this.sounds.rolls = this.sounds.rollsInt;
        } else {
          this.worldSounds.scrape = this.worldSounds.scrapeExt;
          this.sounds.rolls = this.sounds.rollsExt;
        }
        this.update = this.updateLive;
      }
    }
    loadHit(e) {
      this.soundCount++;
      xe.getPositionalAudio(Wd.hits[e], t => {
        this.worldSounds.hitsExt[e] = t;
        t.setRefDistance(5);
        t.setRolloffFactor(Td * 3);
        t.setVolumeStoppable(0);
        Ae.add(t);
        t.onEnded = () => {
          t.stop();
        };
        this.soundDidLoad();
      }, this.worldSounds.hitsExt[e]);
      this.soundCount++;
      xe.getPositionalAudio(Wd.hitsInt[e], t => {
        this.worldSounds.hitsInt[e] = t;
        t.setRefDistance(5);
        t.setRolloffFactor(Td * 3);
        t.setVolumeStoppable(0);
        Ae.add(t);
        t.onEnded = () => {
          t.stop();
        };
        this.soundDidLoad();
      }, this.worldSounds.hitsInt[e]);
    }
    loadWorldSounds() {
      for (let e = 0; e < Wd.hits.length; e++) {
        this.loadHit(e);
      }
      this.worldSounds.hits = Js.value ? this.worldSounds.hitsInt : this.worldSounds.hitsExt;
      this.soundCount++;
      xe.getPositionalAudio(Wd.scrape, e => {
        if (this.worldSounds.scrapeExt) {
          this.worldSounds.scrapeExt.stop();
          Ae.remove(this.worldSounds.scrapeExt);
        }
        this.worldSounds.scrapeExt = e;
        e.setLoop(true);
        e.setLoopStart(0.1);
        e.setLoopEnd(e.buffer.duration - 0.1);
        e.setVolumeStoppable(0);
        e.setRefDistance(8);
        e.setRolloffFactor(Td);
        e.position.set(0, 0.5, Ae.wheels.length / 2);
        Ae.add(this.worldSounds.scrapeExt);
        this.soundDidLoad();
      });
      this.soundCount++;
      xe.getPositionalAudio(Wd.scrapeInt, e => {
        if (this.worldSounds.scrapeInt) {
          this.worldSounds.scrapeInt.stop();
          Ae.remove(this.worldSounds.scrapeInt);
        }
        this.worldSounds.scrapeInt = e;
        e.setLoop(true);
        e.setLoopStart(0.1);
        e.setLoopEnd(e.buffer.duration - 0.1);
        e.setVolumeStoppable(0);
        e.setRefDistance(8);
        e.setRolloffFactor(Td);
        e.position.set(0, 0.5, Ae.wheels.length / 2);
        Ae.add(this.worldSounds.scrapeInt);
        this.soundDidLoad();
      });
    }
    loadTyre(e, t) {
      let i = Math.random() * 0.1 + e * 0.25;
      this.soundCount++;
      xe.getPositionalAudio(Bd.tyre, s => {
        if (this.sounds.tyres[e]) {
          this.sounds.tyres[e].stop();
          this.sounds.tyres[e].removeFromParent();
          delete this.sounds.tyres[e];
        }
        this.sounds.tyres[e] = s;
        s.setLoop(true);
        s.setLoopStart(0.1);
        s.setLoopEnd(s.buffer.duration - 0.1);
        s.setRefDistance(Ae.wheels.length * 2);
        s.setRolloffFactor(4);
        s.setVolumeStoppable(0);
        s.offset = i * s.buffer.duration;
        s.detune = Math.random() * -400;
        s.position.x = t.x;
        s.position.z = t.z;
        Ae.add(s);
        this.soundDidLoad();
      }, this.sounds.tyres[e]);
      this.soundCount++;
      xe.getPositionalAudio(Bd.tyreInt, s => {
        if (this.sounds.tyresInt[e]) {
          this.sounds.tyresInt[e].stop();
          this.sounds.tyresInt[e].removeFromParent();
          delete this.sounds.tyresInt[e];
        }
        this.sounds.tyresInt[e] = s;
        s.setLoop(true);
        s.setLoopStart(0.1);
        s.setLoopEnd(s.buffer.duration - 0.1);
        s.setRefDistance(Ae.wheels.length * 2);
        s.setRolloffFactor(4);
        s.setVolumeStoppable(0);
        s.offset = i * s.buffer.duration;
        s.detune = Math.random() * -400;
        s.position.x = t.x;
        s.position.z = t.z;
        Ae.add(s);
        this.soundDidLoad();
      }, this.sounds.tyresInt[e]);
      this.soundCount++;
      xe.getPositionalAudio(Bd.roll, s => {
        if (this.sounds.rollsExt[e]) {
          this.sounds.rollsExt[e].stop();
          this.sounds.rollsExt[e].removeFromParent();
          delete this.sounds.rollsExt[e];
        }
        this.sounds.rollsExt[e] = s;
        s.setLoop(true);
        s.setLoopStart(0.1);
        s.setLoopEnd(s.buffer.duration - 0.1);
        s.setVolumeStoppable(0);
        s.setRefDistance(Ae.wheels.length * 2);
        s.setRolloffFactor(Td * 3);
        s.offset = i * s.buffer.duration;
        s.position.x = t.x;
        s.position.z = t.z;
        Ae.add(s);
        this.soundDidLoad();
      }, this.sounds.rollsExt[e]);
      this.soundCount++;
      xe.getPositionalAudio(Bd.rollInt, s => {
        if (this.sounds.rollsInt[e]) {
          this.sounds.rollsInt[e].stop();
          this.sounds.rollsInt[e].removeFromParent();
          delete this.sounds.rollsInt[e];
        }
        this.sounds.rollsInt[e] = s;
        s.setLoop(true);
        s.setLoopStart(0.1);
        s.setLoopEnd(s.buffer.duration - 0.1);
        s.setVolumeStoppable(0);
        s.setRefDistance(Ae.wheels.length * 2);
        s.setRolloffFactor(Td * 3);
        s.offset = i * s.buffer.duration;
        s.position.x = t.x;
        s.position.z = t.z;
        Ae.add(s);
        this.soundDidLoad();
      }, this.sounds.rollsInt[e]);
      this.soundCount++;
      xe.getPositionalAudio(Bd.offroad, s => {
        if (this.sounds.offroadsExt[e]) {
          this.sounds.offroadsExt[e].stop();
          this.sounds.offroadsExt[e].removeFromParent();
          delete this.sounds.offroadsExt[e];
        }
        this.sounds.offroadsExt[e] = s;
        s.setLoop(true);
        s.setLoopStart(0.1);
        s.setLoopEnd(s.buffer.duration - 0.1);
        s.setVolumeStoppable(0);
        s.setRefDistance(Ae.wheels.length * 2);
        s.setRolloffFactor(Td * 3);
        s.offset = i * s.buffer.duration;
        s.detune = Math.random() * 800;
        s.position.x = t.x;
        s.position.z = t.z;
        if (e < 2) {
          s.position.z = Ae.wheels.length;
        }
        Ae.add(s);
        this.soundDidLoad();
      }, this.sounds.offroadsExt[e]);
      this.soundCount++;
      xe.getPositionalAudio(Bd.offroadInt, s => {
        if (this.sounds.offroadsInt[e]) {
          this.sounds.offroadsInt[e].stop();
          this.sounds.offroadsInt[e].removeFromParent();
          delete this.sounds.offroadsInt[e];
        }
        this.sounds.offroadsInt[e] = s;
        s.setLoop(true);
        s.setLoopStart(0.1);
        s.setLoopEnd(s.buffer.duration - 0.1);
        s.setVolumeStoppable(0);
        s.setRefDistance(Ae.wheels.length * 2);
        s.setRolloffFactor(Td * 3);
        s.offset = i * s.buffer.duration;
        s.detune = Math.random() * 800;
        s.position.x = t.x;
        s.position.z = t.z;
        if (e < 2) {
          s.position.z = Ae.wheels.length;
        }
        Ae.add(s);
        this.soundDidLoad();
      }, this.sounds.offroadsInt[e]);
      this.sounds.offroads = Js.value ? this.sounds.offroadsInt : this.sounds.offroadsExt;
      this.soundCount++;
      xe.getPositionalAudio(Bd.sus, s => {
        if (this.sounds.sus[e]) {
          this.sounds.sus[e].stop();
          this.sounds.sus[e].removeFromParent();
          delete this.sounds.sus[e];
        }
        this.sounds.sus[e] = s;
        s.setLoop(true);
        s.setLoopStart(0.1);
        s.setLoopEnd(s.buffer.duration - 0.1);
        s.setRefDistance(Ae.wheels.width * 0.64);
        s.setRolloffFactor(Td);
        s.setVolumeStoppable(0);
        s.offset = i * s.buffer.duration;
        s.detune = Math.random() * -400;
        s.position.x = t.x;
        s.position.z = t.z;
        Ae.add(s);
        this.soundDidLoad();
      }, this.sounds.sus[e]);
    }
    loadSound(e, t) {
      this.soundCount++;
      xe.getPositionalAudio(t, t => {
        if (this.sounds[e]) {
          this.sounds[e].stop();
          this.sounds[e].removeFromParent();
          delete this.sounds[e];
        }
        this.sounds[e] = t;
        if (e == jd) {
          t.setLoop(true);
          t.setLoopStart(0.1);
          t.setLoopEnd(t.buffer.duration - 0.1);
          t.setVolumeStoppable(0);
          t.setRefDistance(Ae.wheels.length * 2);
          t.setRolloffFactor(Td);
          t.position.set(0, 0.5, Ae.wheels.length / 2);
        }
        if (e == zd || e == Od) {
          t.setLoop(true);
          t.setLoopStart(0.1);
          t.setLoopEnd(t.buffer.duration - 0.1);
          t.setRefDistance(Ae.wheels.length * 2);
          t.setRolloffFactor(Td);
          t.position.set(0, 0.5, Ae.wheels.length);
          t.setVolume(0);
          t.play();
        }
        if (e == Ld || e == Rd) {
          t.setLoop(true);
          t.setLoopStart(0.1);
          t.setLoopEnd(t.buffer.duration - 0.1);
          t.setRefDistance(Ae.wheels.length * 2);
          t.setRolloffFactor(Td);
          t.position.set(0, 0.5, Ae.wheels.length / 2);
          t.setVolumeStoppable(0);
        }
        Ae.add(this.sounds[e]);
        this.soundDidLoad();
      }, this.sounds[e]);
    }
    updateLive(e, t, i) {
      this.interiorVol = Js.value ? 0.5 : 1;
      this.updateEngine(e, this.inputs);
      this.updateBoost();
      this.updateBrakes();
      this.updateTyres(e, this.wheels);
      this.updateCollisions();
    }
    reset() {
      this.vol = 0;
      this.lerpTarget = 2;
    }
    updateEngine(e, t) {
      let i = this.sounds.engine;
      let s = this.sounds.engine2;
      let n = Ae.powerLerp * 0.8;
      n = n < 0.5 ? n * n * 2 : (1 - n) * 2;
      if (this.vc.inputs.accel < 0 && Ae.direction > 0) {
        n = 0;
      }
      this.accelPower = 0.4 + Math.abs(this.vc.inputs.accel) / Ae.metrics.accel * 0.6;
      if (t.accel != 0) {
        if (this.decel) {
          this.vol += 0.2;
          this.decel = false;
        }
        this.vol += e * 2;
        this.vol = Math.min(1, this.vol, this.accelPower);
        this.speedTarget = Math.min(Ae.speed, Ae.metrics.topSpeed + 10) / 15 + 2;
        this.lerpTarget = this.lerpTarget * 0.95 + this.speedTarget * 0.05;
        i.setPlaybackRate(this.lerpTarget * 4);
        s.setPlaybackRate(0.06 + this.lerpTarget / 16);
        this.t1 = (1 - this.smoothstep(this.vol)) * 0.6;
        i.setVolume(this.t1 * this.interiorVol * en.engine);
        s.setVolume(this.t1 * n * this.interiorVol * en.engine);
      } else if (this.vol > 0) {
        if (this.decel == 0) {
          this.lerpTarget -= 0.05;
        }
        this.decel = true;
        this.vol -= e;
        this.vol = Math.max(0, this.vol);
        this.t1 = this.vol * 0.6;
        i.setVolume(this.t1 * this.interiorVol * en.engine);
        s.setVolume(this.t1 * n * this.interiorVol * en.engine);
      } else {
        i.setVolume(0);
        s.setVolume(0);
      }
    }
    updateBoost() {
      if (this.sounds.boost) {
        this.boostV = 0;
        if (this.vc.hasAccel && this.vc.hasBoost) {
          let e = 1 - Ae.powerLerp;
          this.boostV = 0.5 + Ae.powerLerp / 2;
          this.boostT = this.boostT * 0.9 + e * 0.1;
          e = 1 + (1 - e) / 2;
          this.sounds.boost.setPlaybackRate(1 + e * 5);
        } else {
          this.boostT *= 0.95;
        }
        this.sounds.boost.setVolumeStoppable(this.boostV * 0.75 * this.accelPower * this.interiorVol * en.engine);
      }
    }
    updateBrakes() {
      if (Ae.braking) {
        this.brakeT = this.brakeT * 0.9 + Math.min(1, Math.max(0, (Ae.speed - 10) / 20)) * 0.1;
        this.sounds.brake.setPlaybackRate(1);
        this.sounds.brake.setVolumeStoppable(this.brakeT * 0.3 * Ae.brakeLerp * this.interiorVol * en.brakes);
      } else {
        this.sounds.brake.setVolumeStoppable(0);
      }
    }
    updateTyres(e, t) {
      let i = Math.max(0, Math.min(1, Ae.speedLerp - 0.01)) * Pd * en.tyres;
      for (let n of t) {
        if (n.i >= this.sounds.tyres.length) {
          break;
        }
        var s;
        this.maxAud = Math.max(0, Math.min(1, ((Math.abs(n.latDirDot) - 0.05) * n.speed - 2) / 4));
        if (Ae.handbrake && n.i > 1) {
          this.maxAud = Math.max(this.maxAud, Math.min(1, (Math.abs(n.lonDirDot * n.speed) - 2) / 4));
        }
        if (Ae.braking && n.speed > 40) {
          this.maxAud = Math.max(this.maxAud, Math.abs(n.lonDirDot) * 0.5);
        }
        this.tl = this.tls[n.i];
        if (this.maxAud > 0) {
          this.tl = this.tl * 0.95 + this.maxAud * 0.05;
        } else {
          this.tl = this.tl * 0.8;
        }
        if (n.shockPos < 0.25) {
          this.tl *= n.shockPos * 4;
        }
        if (n.onRoad && this.paved) {
          if (Js.value) {
            this.sounds.tyresInt[n.i].setVolumeStoppable(this.tl * en.skidding);
            this.sounds.tyres[n.i].stop();
          } else {
            this.sounds.tyresInt[n.i].stop();
            this.sounds.tyres[n.i].setVolumeStoppable(this.tl * en.skidding);
          }
          if ((s = this.sounds.offroads[n.i]) !== null && s !== undefined) {
            s.setVolumeStoppable(0);
          }
          this.sounds.rolls[n.i].setVolumeStoppable(i);
          this.sounds.rolls[n.i].setPlaybackRate(0.6 + Ae.speedLerp * 0.4);
        } else {
          this.sounds.tyres[n.i].setVolumeStoppable(0);
          this.sounds.tyresInt[n.i].setVolumeStoppable(0);
          this.sounds.rolls[n.i].setVolumeStoppable(0);
          if (n.shockPos < 0.25) {
            this.sounds.offroads[n.i].setVolumeStoppable(Math.max(i * n.shockPos * 4, this.tl * en.skidding));
          } else {
            this.sounds.offroads[n.i].setVolumeStoppable(Math.max(i, this.tl * en.skidding));
          }
          this.sounds.offroads[n.i].setPlaybackRate(0.5 + Ae.speedLerp);
        }
        this.tls[n.i] = this.tl;
        this.tl = Math.max(Math.min(1, Math.abs(n.dShockPos * 40)), 0);
        this.tl *= n.shockPos < 0.5 ? 0 : n.shockPos * 2 - 1;
        this.sounds.sus[n.i].setVolumeStoppable(this.tl * 0.6 * this.interiorVol * en.tyres);
      }
    }
    updateCollisions() {
      if (this.vc.didCollide && !this.vc.collisionsDisabled) {
        if (this.coll) {
          this.worldSounds.scrape.position.copy(this.vc.collisionPos);
          if (Ae.speed > 1) {
            this.worldSounds.scrape.setVolumeStoppable(Math.min(1, this.vc.collisionStrength * 2) * en.collisions);
          } else {
            this.worldSounds.scrape.setVolumeStoppable(Math.min(1, this.vc.collisionStrength * 2 * Ae.speed) * en.collisions);
          }
          if (!this.worldSounds.scrape.isPlaying) {
            this.worldSounds.scrape.play();
          }
        } else {
          this.coll = true;
          this.hitSound = this.worldSounds.hits[this.hitIndex];
          if (!this.hitSound.isPlaying) {
            this.hitSound.position.copy(this.vc.collisionPos);
            this.hitSound.detune = Math.random() * -1200 + 600;
            this.hitSound.setVolume(Math.min(1, this.vc.collisionStrength * 0.6) * en.collisions);
            this.hitSound.play();
          }
          this.hitIndex = (this.hitIndex + 1) % 2;
        }
      } else if (this.coll) {
        this.coll = false;
        this.worldSounds.scrape.setVolumeStoppable(0);
      }
    }
    smoothstep(e) {
      return (3 - e * 2) * -1 * e * e + 1;
    }
  };
  const Ed = Math.PI * 2;
  const Zd = Math.PI * 2.5;
  const Hd = {
    straight: 0.6,
    casual: 0.6,
    easy: 0.6,
    normal: 0.75,
    hard: 0.6
  };
  const Qd = {
    straight: 0.55,
    casual: 0.55,
    easy: 0.55,
    normal: 0.55,
    hard: 0.4
  };
  const Yd = {};
  var Vd = class {
    constructor(e) {
      this.inputs = {
        accel: 0,
        steer: 0,
        brake: 0
      };
      this.targetNode = null;
      this.targetFineIndex = 0;
      this.targetPos = new r.W();
      this.targetSpeed = 0;
      this.targetRoadHeading = 0;
      this.targetDist = 10;
      this.dH = 0;
      this.angleDif = 0;
      this.angleDifAbs = 0;
      this.lookahead = 20;
      this.bendiness = 0;
      this.bendyAngles = [];
      this.bendyLookahead = 4;
      this.bendyFactor = 1;
      this.bendinessVal = 0;
      this.lateralOffsetFactor = 2;
      this.debugShape = null;
      this.doNotResetIfOffroad = false;
      this.updateIndex = 0;
      this.vehicleIndex = 0;
      this.vehicleAccel = 0;
      this.pVehicleSpeed = 0;
      this.vehicleFrontAxel = new r.W();
      this.pRoadEdgeProximity = 0;
      this.dRoadEdgeProximity = 0;
      this.pSteer = 0;
      this.lerpIndex = 0;
      this.resetVehicle = e || (() => {});
      this.debugShape = new r.B(new r.S(0.5, 32, 16), new r.C({
        color: 16711935
      }));
      this.bendinessShape = new r.B(new r.S(0.5, 32, 16), new r.C({
        color: 65535
      }));
      this.targetShape = new r.B(new r.S(0.3, 32, 16), new r.C({
        color: 16776960
      }));
      jh.addListener("topography", () => this.onTopographyChanged());
      jh.addListener("sceneName", () => this.onTopographyChanged());
      this.onTopographyChanged();
    }
    onTopographyChanged() {
      if (jh.value.sceneName == "Planet") {
        this.bendyFactor = Qd[jh.value.topography];
      } else {
        this.bendyFactor = Hd[jh.value.topography];
      }
    }
    initialise() {
      this.doNotResetIfOffroad = !Ae.onRoad;
      this.vehicleIndex = si.vehicleIndex;
      this.targetNode = si.vehicleNode;
      this.bendyAngles.length = 0;
      this.bendyRoot = si.vehicleNode.next.next;
      this.bendyTail = si.vehicleNode.next.next;
      this.bendiness = this.targetNode.da;
      this.bendyAngles.push(this.targetNode.da);
      this.bendinessMax = 0;
      for (let e = 0; e < this.bendyLookahead; e++) {
        this.bendyTail = this.bendyTail.next;
        this.bendiness += this.bendyTail.da;
        this.bendyAngles.push(Math.abs(this.bendyTail.da));
      }
    }
    reset() {
      this.pDeltaSteer = 0;
      this.pSteer = 0;
      this.steerSpeed = 0;
    }
    update(e) {
      this.vehicleAccel = (Ae.speed - this.pVehicleSpeed) / e;
      this.pVehicleSpeed = Ae.speed;
      Yd.m = ii(Ae.frontAxlePosition.x, Ae.frontAxlePosition.z, si.vehicleNode, true);
      // Multi-lane: keep the autodrive line in the ego lane using the LOCAL node's
      // lane structure, so the target tracks the road as a lane change tapers in
      // under the car. Default 1+1 reproduces the original midline-centred line.
      // Use the LOCAL node's lane structure only (no global fallback), so the
      // autodrive transitions exactly where the rendered road transitions — not
      // the instant the config changes.
      let _ln = Yd.m.n;
      let _total = (_ln && _ln.laneTotal) ? _ln.laneTotal : 2;
      let _isDef = _ln ? (_ln.laneIsDefault !== false) : true;
      let _egoRatio = (_ln && _ln.laneEgoRatio != null) ? _ln.laneEgoRatio : 0;
      let _hw = Yd.m.w;
      let _laneW = (_ln && _ln.laneWidth) ? _ln.laneWidth : (_hw * 2 / _total);
      let _laneHalf = (_isDef ? _hw : _laneW / 2) - Ae.wheels.width / 2;
      if (!(_laneHalf > 0.2)) _laneHalf = Math.max(0.2, _hw - Ae.wheels.width / 2);
      // ego-lane centre derived from the local node geometry; egoRatio ramps with
      // the road so the line slides into the new lane exactly where the road does.
      let _egoTarget = _hw * _egoRatio * WR_hand();
      this.roadEdgeProximity = (Yd.m.d * Yd.m.s - _egoTarget) / _laneHalf;
      if (this.roadEdgeProximity < 0) {
        this.roadEdgeProximity = Math.max(-1, Math.min(0, (this.roadEdgeProximity + 0.5) * 2));
      } else {
        this.roadEdgeProximity = Math.min(1, Math.max(0, (this.roadEdgeProximity - 0.5) * 2));
      }
      this.roadEdgeProximityAbs = Math.abs(this.roadEdgeProximity);
      this.dRoadEdgeProximity = this.roadEdgeProximityAbs - this.pRoadEdgeProximity;
      this.pRoadEdgeProximity = this.roadEdgeProximityAbs;
      this.bendyMargin = Math.floor(Ae.speed / 10);
      while (this.bendyRoot.i < si.vehicleIndex + this.bendyMargin) {
        this.bendiness -= this.bendyRoot.da;
        this.bendyAngles.shift();
        this.bendyRoot = this.bendyRoot.next;
        this.bendyTail = this.bendyTail.next;
        this.bendiness += this.bendyTail.da;
        this.bendyAngles.push(Math.abs(this.bendyTail.da));
        this.bendinessShape.position.copy(this.bendyTail.p);
        this.targetShape.position.copy(this.bendyRoot.p);
      }
      if (Ae.onRoad) {
        if (this.offRoadTime != null) {
          this.offRoadTime = null;
        }
        this.doNotResetIfOffroad = false;
      } else if (!this.doNotResetIfOffroad) {
        if (this.offRoadTime == null) {
          this.offRoadTime = Date.now();
          this.offRoadMidlineDist = Yd.m.d;
        } else if (Date.now() - this.offRoadTime > 5000) {
          if (Yd.m.d > this.offRoadMidlineDist - 5) {
            this.resetVehicle();
            return;
          }
          this.offRoadTime = Date.now();
        }
      }
      if (Ae.speed < 1) {
        if (this.stuckTime == null) {
          this.stuckTime = Date.now();
        } else if (Date.now() - this.stuckTime > 3000) {
          console.log("Autodrive stuck; forcing a reset");
          this.stuckTime = null;
          this.resetVehicle();
          return;
        }
      } else if (this.stuckTime !== null) {
        this.stuckTime = null;
      }
      this.updateTarget();
      Yd.dist = this.targetPos.distanceTo(Ae.position);
      Yd.steerRadius = Yd.dist / 2 / Math.sin(this.angleDifAbs);
      this.inputs.steer = Math.atan(Ae.wheels.length / Yd.steerRadius);
      if (this.angleDif > 0) {
        this.inputs.steer *= -1;
      }
      Yd.angleOfArrival = this.angleDif * -2 + Ae.heading;
      Yd.vnHeading = Ae.heading - (Zd - si.vehicleNode.a) % Ed;
      if (Yd.vnHeading > 3) {
        Yd.vnHeading -= Ed;
      } else if (Yd.vnHeading < -3) {
        Yd.vnHeading += Ed;
      }
      Yd.vnHeading = Math.abs(Yd.vnHeading);
      Yd.targetArrivalDif = this.targetRoadHeading - Yd.angleOfArrival;
      if (Yd.targetArrivalDif > 3) {
        Yd.targetArrivalDif -= Ed;
      } else if (Yd.targetArrivalDif < -3) {
        Yd.targetArrivalDif += Ed;
      }
      Yd.targetArrivalDif = Math.abs(Yd.targetArrivalDif);
      Yd.beelineAssessment = Yd.targetArrivalDif * 1.5;
      Yd.beelineAssessment += Math.abs(Ae.slip) * 4;
      Yd.beelineAssessment += Yd.vnHeading;
      this.beelineFactor = 1 - Math.max(0, Math.min(1, Math.cos(Yd.beelineAssessment)));
      if (Fe.value.autodriveSide != 0) {
        this.beelineFactor = 0.5 + this.beelineFactor * 0.5;
      }
      if (this.dRoadEdgeProximity > 0 && Math.sign(this.roadEdgeProximity) != Math.sign(this.inputs.steer)) {
        this.beelineFactor += this.roadEdgeProximityAbs / 4;
        this.beelineFactor = Math.max(0, Math.min(1, this.beelineFactor));
      }
      this.beelineSteer = -this.angleDif;
      this.inputs.steer = this.inputs.steer * (1 - this.beelineFactor) + this.beelineSteer * this.beelineFactor;
      if (this.roadEdgeProximityAbs > 0 && (this.inputs.steer < 0 && this.roadEdgeProximity < 0 && si.vehicleNode.rWallDist || this.inputs.steer > 0 && this.roadEdgeProximity > 0 && si.vehicleNode.lWallDist)) {
        this.inputs.steer /= 1 + this.roadEdgeProximityAbs * this.roadEdgeProximityAbs * this.roadEdgeProximityAbs;
      }
      this.inputs.steer = Math.max(Math.min(Ae.metrics.maxSteer, this.inputs.steer), -Ae.metrics.maxSteer);
      this.targetSpeed = this.lookahead;
      const wrVmax = WR_vmaxAhead(si.vehicleNode, Ae.position.x, Ae.position.z);
      const wrVmaxBound = wrVmax < this.targetSpeed;
      if (wrVmaxBound) this.targetSpeed = wrVmax;
      if (Ae.speed > this.targetSpeed) {
        this.targetDecel = (this.targetSpeed * this.targetSpeed - Ae.speed * Ae.speed) / (Yd.dist * 2);
        this.inputs.accel = 0;
        if (this.inputs.brake > 0) {
          this.brakeThreshold = Math.max(1, 1.5 - this.bendinessMax * Ae.metrics.brake / 4);
        } else {
          this.brakeThreshold = Math.max(1.05, 1.5 - this.bendinessMax * Ae.metrics.brake / 4);
        }
        if (wrVmaxBound) this.brakeThreshold = Math.min(this.brakeThreshold, 1.01);
        this.brakeFactor = 1 + this.bendinessMax * 3;
        this.brakeFactor *= 1 - (Ae.slip * 5 + Math.abs(this.inputs.steer) * 3);
        if (Ae.speed / this.targetSpeed > this.brakeThreshold) {
          this.inputs.brake = Ae.speed / this.targetSpeed - 1;
          this.inputs.brake *= this.brakeFactor;
          if (wrVmaxBound) this.inputs.brake = Math.max(this.inputs.brake, (Ae.speed / this.targetSpeed - 1) * WR_VMAX_BRAKE);
          this.inputs.brake = Math.min(1, this.inputs.brake);
        } else {
          this.inputs.brake = 0;
        }
      } else if (this.inputs.accel == 0 && Ae.speed > this.targetSpeed * 0.95) {
        this.inputs.accel = 0;
        this.inputs.brake = 0;
      } else {
        if (Ae.speed > this.targetSpeed * 0.8) {
          this.inputs.accel = Ae.metrics.accel * (1 - Math.max(0.1, (Ae.speed - this.targetSpeed * 0.8) / (this.targetSpeed * 0.2)));
          if (wrVmaxBound) this.inputs.accel = Ae.metrics.accel * Math.min(1, Math.max(0.1, (this.targetSpeed - Ae.speed) / (this.targetSpeed * WR_VMAX_HOLD)));
        } else {
          this.inputs.accel = Ae.metrics.accel;
        }
        this.inputs.brake = 0;
      }
      this.updateIndex++;
      if (this.updateIndex >= 7) {
        this.updateIndex = 0;
      }
      if (Ae.bike) {
        this.steerLerp = e * 7;
      } else {
        this.steerLerp = 0.5;
      }
      this.inputs.steer = this.pSteer * (1 - this.steerLerp) + this.inputs.steer * this.steerLerp;
      this.pSteer = this.inputs.steer;
    }
    updateTarget() {
      const pdBend = Ae.metrics.bendSpeed || 15;
      if (Fe.value.autodriveSide == 0) {
        this.lookahead = pdBend + this.bendinessVal * (WR_cruiseTop(Ae.metrics.topSpeed * 0.8, si.vehicleNode, Ae.metrics.topSpeed) - pdBend);
        this.maxTargetDist = 10 + Math.max(0, Math.min(this.lookahead, Ae.speed) - 10);
      } else {
        this.lookahead = pdBend + this.bendinessVal * (WR_cruiseTop(Ae.metrics.topSpeed * 0.6, si.vehicleNode, Ae.metrics.topSpeed) - pdBend);
        this.maxTargetDist = Ae.wheels.length + 2 + Ae.speed / 4;
      }
      if (this.targetPos.distanceTo(Ae.position) < this.maxTargetDist) {
        this.lerpIndex++;
      }
      if (this.targetNode.i < si.vehicleIndex || this.lerpIndex >= 10) {
        this.targetNode = this.targetNode.next;
        this.lerpIndex = 0;
        this.dH = this.targetNode.p.y - si.vehicleNode.p.y;
        this.bendinessVal = Math.abs(this.bendiness / this.bendyLookahead);
        this.bendinessMax = Math.max(...this.bendyAngles);
        this.bendinessLerp = Math.min(1, (this.bendinessMax - this.bendinessVal) / 0.75);
        this.bendinessVal = this.bendinessVal * (1 - this.bendinessLerp) + this.bendinessMax * this.bendinessLerp;
        this.bendinessVal -= 0.025;
        this.bendinessVal = Math.min(1, Math.max(0, this.bendyFactor - this.bendinessVal) / this.bendyFactor);
        this.bendinessVal *= this.bendinessVal;
        this.bendinessVal *= this.bendinessVal;
      }
      // The driving-line offset from the midline. Originally Yt/2 (half the
      // road half-width) — correct for the default single carriageway, but on
      // multi-lane roads that is the boundary between the two forward lanes,
      // not a lane centre, while the markings and the metrics both use the
      // per-node ego-lane centre (laneEgoRatio · w). Use the target node's own
      // lane stamp so the autopilot tracks the EGO LANE and transitions ramp
      // exactly where the road does (traffic-vehicles-plan.md; the taper is
      // baked into laneEgoRatio per node by laneRestampAhead).
      const adNode = this.targetNode.next;
      // Offsets are applied along the node normal n; the forward/ego side is
      // the −n side (autodriveSide −1, the default "Left"). With traffic
      // enabled the side setting is overridden to the forward lane — "None"
      // (road centre) and "Right" (oncoming lane) would drive the autopilot
      // head-on into traffic.
      // Right-hand traffic: the ego's side is +n (WR_hand() -1).
      const adSide = WR_hand() * (trafficLaneCentred() ? -1 : Fe.value.autodriveSide);
      const adOffset =
        (adNode.laneIsDefault === false && adNode.laneEgoRatio != null
          ? adNode.laneEgoRatio * adNode.w
          : Yt / 2) * adSide;
      if (this.lerpIndex < 10) {
        this.targetPos.copy(this.targetNode.ps[this.lerpIndex]);
        let e = this.targetNode.a - this.targetNode.next.a;
        e = e > 3 ? this.targetNode.next.a + Ed : e < -3 ? this.targetNode.next.a - Ed : this.targetNode.next.a;
        let t = 1 - this.lerpIndex / 10;
        this.targetRoadHeading = this.targetNode.a * t + e * (1 - t);
        let i = this.targetNode.next.n;
        this.targetPos.x += i.x * adOffset;
        this.targetPos.z += i.z * adOffset;
      } else {
        this.targetPos.copy(this.targetNode.next.p);
        let e = this.targetNode.next.n;
        this.targetPos.x += e.x * adOffset;
        this.targetPos.z += e.z * adOffset;
        this.targetRoadHeading = this.targetNode.next.a;
      }
      this.targetRoadHeading = (Zd - this.targetRoadHeading) % Ed;
      let e = Fl(this.targetPos.x - Ae.position.x, this.targetPos.z - Ae.position.z);
      this.angleDif = Ae.heading - e;
      if (this.angleDif > Math.PI) {
        this.angleDif -= Ed;
      } else if (this.angleDif < -Math.PI) {
        this.angleDif += Ed;
      }
      this.angleDifAbs = Math.abs(this.angleDif);
      this.debugShape.position.copy(this.targetPos);
    }
  };
  const Ud = [2.23694, 3.59999];
  const Xd = [1 / 1604, 0.001];
  const Jd = new r.W(0, 1, 0);
  const qd = Math.PI * 2;
  const Kd = Math.PI / 180;
  const _d = {
    default: new r.E({
      color: 8947848
    }),
    grey: new r.D({
      color: 6710886
    }),
    wheel: new r.D({
      color: 4473924
    }),
    white: new r.D({
      color: 15658734
    }),
    black: new r.D({
      color: 3355443
    }),
    tire: new r.D({
      color: 2236962
    }),
    body: new r.F({
      color: 16316664,
      roughness: 0.5
    }),
    map: new r.F({
      color: 16777215,
      roughness: 0.5,
      map: nt(null)
    }),
    metal: new r.D({
      color: 16777215
    }),
    redlight: new r.F({
      color: 6702148,
      emissive: 16711680,
      roughness: 0.5
    }),
    rearlight: new r.F({
      color: 6702148,
      emissive: 16711680,
      roughness: 0.5,
      emissiveIntensity: 0
    }),
    reverselight: new r.F({
      color: 6710852,
      emissive: 16777096
    }),
    headlight: new r.F({
      color: 6710886,
      emissive: 16777181
    }),
    window: new r.E({
      color: 6712183,
      specular: 2236962
    }),
    shadow: new r.C({
      color: 0,
      colorWrite: false,
      depthWrite: false,
      side: r.k
    }),
    null: new r.D({
      color: 16711935
    })
  };
  const $d = {
    turnSpeed: 0,
    turnAccel: 0,
    pTurnSpeed: 0
  };
  var ec = class {
    constructor() {
      this.inputs = {
        accel: 0,
        steer: 0,
        controllerSteer: 0,
        brake: 0,
        handbrake: 0,
        stiffSteer: 0
      };
      this.sounds = {};
      this.inputDisabled = false;
      this.orientation = new r.m(0, 0, 0, "YXZ");
      this.steerOrientation = new r.m(0, 0, 0, "YXZ");
      this.vehicleDef = null;
      this.selectedVehicleIndex = 0;
      this.driveModeIndex = 0;
      this.driveForceFactor = 1;
      this.insideWall = true;
      this.wasInsideWall = true;
      this.tiltX = 0;
      this.tiltZ = 0;
      this.body = null;
      this.wheels = new r.G();
      this.dashboard = null;
      this.wheelEulers = [];
      this.tV = new r.W();
      this.tVec = new r.W();
      this.wheelHeights = [];
      this.groundHeights = [];
      this.wheelFwd = new r.W(0, 0, 1);
      this.wheelVelDir = new r.W();
      this.wheelVelMag = 0;
      this.targetHeading = 0;
      this.pOrientation = 0;
      this.motionDir = new r.W();
      this.pPos = new r.W();
      this.analytics = {
        resetCount: 0,
        rawDS: 0
      };
      this.promptResetTimer = null;
      this.update = () => {};
      this.dom = {};
      this.hasInit = false;
      this.canCancelAutodrive = false;
      this.canEnableAutodrive = true;
      this.hasCruiseTarget = false;
      this.hasSpeedLimit = false;
      this.onSpeedControlChangedBound = this.onSpeedControlChanged.bind(this);
      this.changeVehicleBound = this.changeVehicle.bind(this);
      this.changeModeBound = this.changeMode.bind(this);
      this.changeSideBound = this.changeSide.bind(this);
      this.changeGripBound = this.changeGrip.bind(this);
      this.changeShowWheelBound = this.changeShowWheel.bind(this);
      this.wasUsingCruise = false;
      this.headlights = {
        left: {},
        right: {}
      };
      this.pdT = 0.1;
      this.holdHandbrake = false;
      this.uiTimer = 0;
      this.throttleDisplay = 0;
      this.instrumentCluster = null;
      this.clusterMesh = null;
      this.drivingMetrics = null;
      this.centerConsole = null;
      this.speedFactor = 1;
      this.distFactor = 1;
      this.onUnitsChangedBound = this.onUnitsChanged.bind(this);
      this.onControllerChangedBound = this.onControllerChanged.bind(this);
      this.groundAngleLat = 0;
      this.groundAngleLon = 0;
      this.wheelDown = new r.W();
      this.didCollide = false;
      this.collisionSide = 0;
      this.collisionPos = new r.W();
      this.printDebug = false;
      this.v1 = new r.W();
      this.v2 = new r.W();
      this.v3 = new r.W();
      this.v4 = new r.W();
      this.v5 = new r.W();
      this.didCrash = false;
      this.curWallIndex = null;
      this.collisionStrength = 0;
      this.wrongWay = false;
      this.nodeCheckFrame = 60;
      this.targetVehicleNodeIndex = 0;
      this.nextUpdateDistance = 25;
      this.nextUpdateIncrement = 25;
      this.maxUpdateIncrement = 250;
      this.nextAnalyticsUpdate = {};
      this.steerSpeed = 0;
      this.steerMode = 1;
      this.lastAccel = 0;
      this.hasBoost = false;
      this.hasAccel = false;
      this.boostFromTap = false;
      this.useMouse = true;
      this.maxSteerSpeed = 4;
      this.prevSteer = 0;
      this.scrollSteer = false;
      this.scrollAccel = false;
      this.mouse = {
        x: 0,
        y: 0
      };
      this.prevMouse = {
        x: 0,
        y: 0
      };
      this.mouseDist = 0;
      this.mouseCruiseSpeed = Vl.default.speed;
      this.autodrive = ce.value;
      this.limitBrake = false;
      this.softStiff = false;
      this.softTurnInterval = 0.75;
      this.softInterval = 1;
      this.softTimer = 0;
      this.softLerp = 0;
      this.softTurning = false;
      this.softTurningDir = 0;
      this.softStartPoint = 0;
      this.softSteerFactor = 1;
      this.softSteerTimeFactor = 1;
      this.softMaxSteer = 1;
      this.softSlip = 1;
      this.softSlipB = 1;
      this.stickyTurning = false;
      this.stickyTimer = 0;
      this.initialise();
    }
    initialise() {
      this.autoDriver = new Vd(() => {
        this.resetToNode(si.vehicleNode);
      });
      Vl.addListener("enabled", this.onSpeedControlChangedBound);
      Vl.addListener("control", this.onSpeedControlChangedBound);
      this.onSpeedControlChanged();
      this.dom.speed = document.getElementById("ui-speed-val");
      this.dom.dist = document.getElementById("ui-dist-val");
      this.dom.mainStats = document.getElementById("main-stats");
      this.initialisePosition();
      this.audio = new Fd(this);
      Fe.addListener("type", this.changeVehicleBound);
      Fe.addListener("mode", this.changeModeBound);
      Fe.addListener("side", this.changeSideBound);
      Fe.addListener("gripFactor", this.changeGripBound);
      Fe.addListener("slipFactor", this.changeGripBound);
      Fe.addListener("showWheel", this.changeShowWheelBound);
      ie.addListener("Units", this.onUnitsChangedBound);
      this.onUnitsChanged(ie.Units);
      D.addListener(this.onControllerChangedBound);
      this.onControllerChanged(D.value, true);
      if (typeof InstrumentCluster !== "undefined" && !this.instrumentCluster) {
        try {
          this.instrumentCluster = new InstrumentCluster(r);
        } catch (clusterErr) {
          console.error("InstrumentCluster init failed", clusterErr);
        }
      }
      if (typeof CenterConsole !== "undefined" && !this.centerConsole) {
        try {
          this.centerConsole = new CenterConsole(r);
        } catch (consoleErr) {
          console.error("CenterConsole init failed", consoleErr);
        }
      }
      if (typeof DrivingMetrics !== "undefined" && !this.drivingMetrics) {
        try {
          this.drivingMetrics = new DrivingMetrics(r);
        } catch (metricsErr) {
          console.error("DrivingMetrics init failed", metricsErr);
        }
      }
      this.initVehicle(je[Fe.value.type]);
      this.changeGrip();
      this.dom.mouseMarker = document.getElementById("ui-mouse-bar-marker");
      this.dom.mousePrompt = document.getElementById("ui-mouse-prompt");
      Ae.addListener(fe, this.onHeadlightsChanged.bind(this));
      this.onHeadlightsChanged();
      Bh.dist = (si.vehicleNode.i - si.initIndex + jh.accumulatedProgress) * 10;
      jh.addListener("weatherIndex", () => this.updateHeadlights());
      ce.addListener(() => {
        this.onAutodrive();
      });
      this.onAutodrive();
      this.headlights = Ae.headlights;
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
            camera: Xs,
            roadState: si,
            project: ii,
            closestNode: ti,
            firstPerson: Js,
            audioManager: xe,
            drivingMetrics: this.drivingMetrics,
            centerConsole: this.centerConsole
          });
        }
      } catch (_pdAttachErr) {
        console.error("PromptDrive bridge attach failed", _pdAttachErr);
      }
    }
    onSpeedControlChanged() {
      this.hasCruiseTarget = Vl.value.enabled && Vl.value.control == Ql;
      this.hasSpeedLimit = Vl.value.enabled && Vl.value.control == Yl;
    }
    onAutodrive() {
      this.autodrive = ce.value;
      Ae.handbrake = false;
      this.holdHandbrake = false;
      if (this.autodrive) {
        this.canCancelAutodrive = false;
        this.autoDriver.initialise();
      }
    }
    initialisePosition() {
      si.initIndex = si.vehicleNode.i - jh.initialNode;
      let e = si.vehicleNode.a - si.vehicleNode.next.da / 2;
      this.setPose(si.vehicleNode.p.x, si.vehicleNode.p.y, si.vehicleNode.p.z, Math.PI / 2 - e, true);
      this.autoDriver.initialise();
    }
    detatch() {
      Fe.removeListener("type", this.changeVehicleBound);
      Fe.removeListener("mode", this.changeVehicleBound);
      Fe.removeListener("side", this.changeSideBound);
      ie.removeListener("Units", this.onUnitsChangedBound);
      Ae.removeListener(fe, this.onHeadlightsChanged.bind(this));
    }
    setDriveMode(e) {
      this.driveModeFactor = 0.5;
      this.wheels.children[0].hasDrive = true;
      this.wheels.children[1].hasDrive = true;
      this.driveMode = e;
      if (Ae.bike) {
        switch (e) {
          case Le:
            this.driveModeFactor = 1;
            this.wheels.children[0].hasDrive = true;
            this.wheels.children[1].hasDrive = false;
            break;
          case Re:
            this.driveModeFactor = 1;
            this.wheels.children[0].hasDrive = false;
            this.wheels.children[1].hasDrive = true;
        }
      } else {
        this.wheels.children[2].hasDrive = true;
        this.wheels.children[3].hasDrive = true;
        switch (e) {
          case Le:
            this.driveModeFactor = 1;
            this.wheels.children[2].hasDrive = false;
            this.wheels.children[3].hasDrive = false;
            break;
          case Re:
            this.driveModeFactor = 1;
            this.wheels.children[0].hasDrive = false;
            this.wheels.children[1].hasDrive = false;
        }
      }
    }
    setDriveSide(e) {
      if (Ae.steeringWheel) {
        if (e == 1) {
          Ae.steeringWheel.position.x = Ae.metrics.steeringPos.x;
          Ae.dashboard.position.x = Ae.metrics.steeringPos.x;
        } else {
          Ae.steeringWheel.position.x = -Ae.metrics.steeringPos.x;
          Ae.dashboard.position.x = -Ae.metrics.steeringPos.x;
        }
      }
    }
    onHeadlightsChanged() {
      this.setLights(Ae.headlights);
    }
    changeVehicle(e) {
      this.initVehicle(je[e] || je.Roadster);
      this.changeGrip();
      el.sendUpdate("vehicleChange", e);
    }
    changeMode(e) {
      this.setDriveMode(e);
      el.sendUpdate("driveModeChange", e);
    }
    changeSide(e) {
      this.setDriveSide(e);
    }
    changeGrip() {
      $d.slipBase = Ae.metrics.slipBase * Fe.gripFactor;
      $d.slipMod = Ae.metrics.slipMod * Fe.gripFactor;
    }
    changeShowWheel(e) {
      if (Ae.steeringWheel) {
        Ae.steeringWheel.visible = e;
      }
    }
    setLights(e) {
      if (e) {
        _d.rearlight.emissiveIntensity = 0.5;
        _d.headlight.emissiveIntensity = 0.5;
      } else {
        _d.rearlight.emissiveIntensity = 0;
        _d.headlight.emissiveIntensity = 0;
      }
    }
    updateHeadlights() {
      let e = 3.25 - (It.intensity + yt.intensity) * 2.5;
      let t = Math.max(0.25, e);
      Ae.setHeadlightIntensity(t);
    }
    setBrake(e, t = 0) {
      if (e) {
        if (!Ae.braking) {
          Ae.brakeLerp = 0;
        }
        Ae.braking = true;
        _d.redlight.emissiveIntensity = 0.5;
      } else {
        Ae.braking = false;
        _d.redlight.emissiveIntensity = 0;
      }
      this.inputs.brake = t;
    }
    positionHeadlights() {}
    initVehicle(e) {
      if (this.vehicleDef?.name == e.name) {
        if (this.instrumentCluster) {
          this.clusterMesh = this.instrumentCluster.applyToObject(Ae.geo, Js.value) || this.clusterMesh;
        }
        return;
      }
      this.clusterMesh = null;
      if (this.instrumentCluster) {
        this.instrumentCluster.applyToObject(Ae.geo, false);
      }
      if (this.centerConsole) {
        try {
          this.centerConsole.resetForVehicleChange();
        } catch (consoleResetErr) {}
      }
      for (this.update = this.updatePass; Ae.geo.children.length;) {
        Ae.geo.remove(Ae.geo.children[Ae.geo.children.length - 1]);
      }
      this.vehicleDef = e;
      this.softSteerTimeFactor = 1;
      Ae.setModel(e);
      if (e.map) {
        _d.map.map = nt(e.map);
      }
      let i = e.bodyObj;
      let s = e.wheelObj;
      let n = e.steerObj;
      let a = e.dashObj;
      const o = new ln.a();
      let skinPalette = _d;
      if (e.skins) {
        let t = Object.keys(e.skins)[0];
        for (let i in e.skins[t]) {
          skinPalette[i].color.setHex(e.skins[t][i]);
        }
      }
      o.load(i.default, e => {
        e.traverse(e => {
          if (e.isMesh) {
            let t = _d.default;
            let i = e.name.split("_")[1];
            if (i in _d) {
              t = _d[i];
            }
            if (i == "dash") {
              this.dashboard = e;
            }
            e.material = t;
            if (i == "shadow") {
              e.castShadow = true;
            }
          }
        });
        this.positionHeadlights();
        this.updateHeadlights();
        e.rotation.y = -Math.PI / 2;
        Ae.geo.add(e);
        if (this.instrumentCluster) {
          this.clusterMesh = this.instrumentCluster.applyToObject(Ae.geo, Js.value) || this.clusterMesh;
        }
      });
      o.load(s.default, t => {
        t.traverse(e => {
          if (e.isMesh) {
            let t = _d.wheel;
            let i = e.name.split("_")[1];
            if (i in _d) {
              t = _d[i];
            }
            e.material = t;
            if (i == "shadow") {
              e.castShadow = true;
            }
            e.position.z -= Ae.wheels.tyreWidth;
          }
        });
        this.initWheels(t, Ae.bike);
        this.setDriveMode(Fe.value.mode);
        this.audio.initForVehicle(e, this.inputs, this.wheels.children);
        this.resetToNode(si.vehicleNode);
        this.update = this.updateStationed;
        hd.pause();
        if (e.driverless && !ce.value) {
          try {
            ce.set(true);
          } catch (pdAutoErr) {}
        }
      });
      if (n) {
        o.load(n.default, e => {
          e.traverse(e => {
            if (e.isMesh) {
              let t = _d.default;
              let i = e.name.split("_")[1];
              if (i in _d) {
                t = _d[i];
              }
              e.material = t;
            }
          });
          e.rotation.order = "YZX";
          e.rotation.y = -Math.PI / 2;
          e.rotation.z = -Ae.metrics.steeringAngle;
          e.position.copy(Ae.metrics.steeringPos);
          if (Fe.value.side == 0) {
            e.position.x *= -1;
          }
          Ae.steeringWheel = e;
          Ae.steeringWheel.visible = Fe.value.showWheel;
          e.traverse(child => {
            if (child.isMesh) child.renderOrder = 3;
          });
          Ae.geo.add(e);
        });
      } else if (Ae.steeringWheel) {
        var h;
        if ((h = Ae.steeringWheel.geometry) !== null && h !== undefined) {
          h.dispose();
        }
        Ae.steeringWheel = null;
      }
      if (a) {
        o.load(a.default, e => {
          e.traverse(e => {
            if (e.isMesh) {
              let t = _d.default;
              let i = e.name.split("_")[1];
              if (i in _d) {
                t = _d[i];
              }
              e.material = t;
            }
          });
          e.rotation.y = -Math.PI / 2;
          e.position.copy(Ae.metrics.steeringPos);
          if (Fe.value.side == 0) {
            e.position.x *= -1;
          }
          Ae.dashboard = e;
          e.traverse(child => {
            if (child.isMesh) child.renderOrder = 2;
          });
          Ae.geo.add(e);
          if (this.instrumentCluster) {
            this.clusterMesh = this.instrumentCluster.applyToObject(Ae.geo, Js.value) || this.clusterMesh;
          }
        });
      } else if (Ae.dashboard) {
        var l;
        if ((l = Ae.dashboard.geometry) !== null && l !== undefined) {
          l.dispose();
        }
        Ae.dashboard = null;
      }
    }
    initLights() {
      Ae.setHeadlightColour(Ae.headlightColour);
    }
    setPose(e, t, i, s, n = false) {
      if (WR_openC()) {
        const wrPose = WR_openPose(Ae.position.x, Ae.position.z, Ae.heading);
        if (wrPose) {
          e = wrPose.x;
          i = wrPose.z;
          s = wrPose.h;
          t = zl.getHeightAt(e, i);
        }
      }
      for (; s < 0;) {
        s += Math.PI * 2;
      }
      let o = 0;
      if (n && Ae.wheels?.length) {
        let n = new r.W(e + Math.sin(s) * Ae.wheels.length, t, i + Math.cos(s) * Ae.wheels.length);
        let a = zl.getHeight(n);
        o = -Math.tan((a - t) / Ae.wheels.length);
        t += Ae.wheels.travel / 2;
      }
      Ae.position.set(e, t, i);
      this.orientation.x = o;
      this.orientation.z = 0;
      this.orientation.y = s;
      Ae.heading = this.orientation.y;
      Ae.motionHeading = Ae.heading;
      Ae.setRotationFromEuler(this.orientation);
      Ae.updateMatrix();
      Ae.updateMatrixWorld();
      this.updateVehicleNode();
      si.vehicleIndexDidChange = true;
    }
    initWheels(e, t = false) {
      let i;
      let s = this.vehicleDef.wheels;
      while (this.wheels.children.length) {
        this.wheels.remove(this.wheels.children[this.wheels.children.length - 1]);
      }
      this.wheelEulers.length = 0;
      i = e.clone();
      this.prepWheelState(i, s);
      i.i = 0;
      i.name = "fl";
      i.front = true;
      i.relPos = new r.W(t ? 0 : s.width / 2, s.radius, s.length);
      i.hasDrive = true;
      i.position.copy(i.relPos);
      i.rotation.y = Math.PI / 2;
      this.wheelEulers.push(new r.m(0, Math.PI / 2, 0, "YXZ"));
      this.wheels.add(i);
      this.updateWheelWorldPos(i);
      i.pPos.copy(i.worldPos);
      i = e.clone();
      this.prepWheelState(i, s);
      i.i = 1;
      i.front = !t;
      i.name = "fr";
      i.relPos = new r.W(t ? 0 : -s.width / 2, s.radius, t ? 0 : s.length);
      i.hasDrive = true;
      i.position.copy(i.relPos);
      i.rotation.y = -Math.PI / 2;
      this.wheelEulers.push(new r.m(0, -Math.PI / 2, 0, "YXZ"));
      this.wheels.add(i);
      this.updateWheelWorldPos(i);
      i.pPos.copy(i.worldPos);
      if (!t) {
        i = e.clone();
        this.prepWheelState(i, s);
        i.i = 2;
        i.front = false;
        i.name = "rl";
        i.relPos = new r.W(s.width / 2, s.radius, 0);
        i.hasDrive = false;
        i.position.copy(i.relPos);
        i.rotation.y = Math.PI / 2;
        this.wheels.add(i);
        this.updateWheelWorldPos(i);
        i.pPos.copy(i.worldPos);
        i = e.clone();
        this.prepWheelState(i, s);
        i.i = 3;
        i.front = false;
        i.name = "rr";
        i.relPos = new r.W(-s.width / 2, s.radius, 0);
        i.hasDrive = false;
        i.position.copy(i.relPos);
        i.rotation.y = -Math.PI / 2;
        this.wheels.add(i);
        this.updateWheelWorldPos(i);
        i.pPos.copy(i.worldPos);
      }
      Ae.geo.add(this.wheels);
    }
    prepWheelState(e, t) {
      e.shockPos = 0.5;
      e.dShockPos = 0;
      e.shockFactor = 0.5;
      e.shockExcess = 0;
      e.groundHeight = 0;
      e.pHeight = 0;
      e.worldPos = new r.W();
      e.tPos = new r.W();
      e.tVel = new r.W();
      e.pVel = new r.W();
      e.pPos = new r.W();
      e.height = 0;
      e.pSus = 0;
      e.vel = new r.W();
      e.velDir = new r.W();
      e.acc = new r.W();
      e.groundCollide = 0;
      e.groundNorm = new r.W();
      e.groundState = {
        n: [0, 1, 0]
      };
      e.speed = 0;
      e.lonDirDot = 0;
      e.latDirDot = 0;
      e.friction = 1;
      e.wd = 0;
      e.collisionFactor = 0;
      e.radius = t.radius;
      e.travel = t.travel;
    }
    updateWheelWorldPos(e) {
      e.worldPos.copy(e.relPos);
      e.worldPos.applyMatrix4(Ae.matrixWorld);
    }
    destroy() {}
    suspend() {
      this.audio.suspend();
      this.update = this.updateStationed;
      hd.pause();
    }
    reload() {
      this.initialisePosition();
      this.resetToNode(si.vehicleNode);
    }
    updateStationed(e) {
      si.vehicleIndexDidChange = false;
      Ae.pPosition.copy(Ae.position);
      Y.signal.Handbrake = 1;
      this.handleInput(e);
      Ae.handbrake = true;
      if (this.useMouse && Y.controllerSignal.Forward > 0 || Y.signal.Backward + Y.signal.Forward > 0 || !this.useMouse && this.hasCruiseTarget || this.autodrive) {
        Ae.handbrake = false;
        this.holdHandbrake = !this.hasCruiseTarget;
        this.update = this.updateLive;
        hd.resume();
        this.dom.mousePrompt.style.display = "none";
        return;
      }
      this.inputs.accel = 0;
      this.updateWheelMotion(e);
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
    updatePass(e, t) {}
    updateLive(e, t) {
      Ae.pPosition.copy(Ae.position);
      this.handleInput(e);
      this.updateWheelMotion(e);
      this.updateChassisMotion(e);
      this.updateWheelState(e);
      if (this.didCollide && !this.collisionsDisabled) {
        this.updateChassisMotion(e);
        this.updateWheelState(e);
        this.didCollide = true;
      }
      this.updateVehicleState(e);
      this.uiTimer += e;
      if (this.uiTimer > 0.033) {
        this.uiTimer -= 0.033;
        this.updateUI();
      }
      this.pdT = e;
      si.vehicleIndexDidChange = false;
      this.updateVehicleNode();
      try {
        this.audio.update(e);
      } catch (Cu) {
        this.handleCrash();
        if (this.didCrash) {
          Cu.cause = "vehicle_matrix";
          Cu.data = this.wheels.children[0];
          throw Cu;
        }
      }
    }
    updateVehicleState(e) {
      var t;
      var i;
      var s;
      var n;
      this.dS = (t = Ae.pPosition.x, i = Ae.pPosition.z, s = Ae.position.x, n = Ae.position.z, Math.sqrt((s - t) * (s - t) + (n - i) * (n - i)));
      this.analytics.rawDS += this.dS;
      Ae.vel.subVectors(Ae.pPosition, Ae.position).multiplyScalar(1 / e);
      Ae.speed = this.dS / e;
      Ae.speedLerp = Math.min(1, Ae.speed / Ae.metrics.topSpeed);
      Ae.powerLerp = Math.min(1, Ae.speed / (Ae.metrics.topSpeed * Fe.speedFactor));
      Bh.speed = Ae.speed;
      Ae.accel.set(0, 0, 0);
      for ($d.w of this.wheels.children) {
        Ae.accel.add($d.w.acc.multiplyScalar(1 / e));
      }
      Ae.accel.multiplyScalar(0.25);
      Ae.accel.applyAxisAngle(Jd, -this.orientation.y);
      Ae.pVel.copy(Ae.vel);
      if (this.drivingMetrics) {
        try {
          // ii() = engine's precise road projection: { d: perpendicular dist,
          // s: sign, w: interpolated road width, ... } (see deobfuscated ~3209).
          let _moff = NaN;
          let _mhalf = null;
          if (WR_openC()) {
            // Open world (WP20): the street under the car, from the facade.
            const _ol = WR_openLane();
            if (_ol) {
              _moff = _ol.off;
              _mhalf = _ol.half;
            }
          } else if (si.vehicleNode) {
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
      if (!isFinite(Ae.speed)) {
        let e = {
          wheelHeights: this.wheelHeights,
          tiltX: this.tiltX,
          tiltZ: this.tiltZ,
          dS: this.dS,
          speed: Ae.speed,
          pos: Ae.position,
          pPos: Ae.pPosition,
          nodeIndex: si.vehicleIndex,
          onRoad: Ae.onRoad
        };
        throw new Error(JSON.stringify(e));
      }
    }
    onUnitsChanged(e) {
      this.speedFactor = Ud[e];
      this.distFactor = Xd[e];
    }
    onControllerChanged(e, t = false) {
      this.controller = M[e];
      this.useMouse = e == 1;
      if (this.useMouse) {
        if (this.hasCruiseTarget || t) {
          if (!t) {
            this.wasUsingCruise = true;
          }
        } else {
          Vl.reset();
          this.resetToNode(si.vehicleNode);
        }
      } else if (this.wasUsingCruise || t) {
        this.wasUsingCruise = false;
      } else {
        Vl.set("enabled", false);
      }
      if (!t) {
        ce.set(false);
      }
      el.sendUpdate("inputModeChange", e);
    }
    updateUI() {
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
      if (this.centerConsole) {
        try {
          this.centerConsole.frame(Ae.geo, Js.value);
        } catch (consoleFrameErr) {}
      }
    }
    updateBasic(e) {
      Ae.speed += this.inputs.accel * e;
      Ae.steer += this.inputs.steer * e;
      Ae.steer = Math.max(Math.min(Ae.metrics.maxSteer, Ae.steer), -Ae.metrics.maxSteer);
      Ae.position.x += Math.cos(Ae.rotation.y) * Ae.speed * e;
      Ae.position.z -= Math.sin(Ae.rotation.y) * Ae.speed * e;
      Ae.rotation.y += Ae.steer * e;
    }
    updateWheelMotion(e) {
      let t;
      this.printDebug = !this.printDebug;
      this.wheelDown.set(0, -Ae.wheels.radius, 0).applyEuler(this.orientation);
      Ae.rockLonTarget = Ae.accel.z + this.sinTiltX * El.value;
      if (Ae.rockLonTarget > 0) {
        Ae.rockLonTarget /= Math.max(Ae.rockLonTarget, 14);
      } else {
        Ae.rockLonTarget /= Math.min(Ae.rockLonTarget, -14) * -1;
      }
      Ae.rockLonTarget *= Ae.metrics.rockFactor;
      $d.l = Math.min(1, e * 15);
      Ae.rockLon = Ae.rockLon * (1 - $d.l) + Ae.rockLonTarget * $d.l;
      if (!this.vehicleDef.bike) {
        Ae.rockLatTarget = Ae.accel.x - this.sinTiltZ * El.value;
        if (Ae.rockLatTarget > 0) {
          Ae.rockLatTarget /= Math.max(Ae.rockLatTarget, 20);
        } else {
          Ae.rockLatTarget /= Math.min(Ae.rockLatTarget, -20) * -1;
        }
        Ae.rockLatTarget *= Ae.metrics.rockFactor;
        Ae.rockLat = Ae.rockLat * (1 - $d.l) + Ae.rockLatTarget * $d.l;
      }
      for (t of this.wheels.children) {
        if (t.front) {
          this.steerOrientation.copy(this.orientation);
          if (Ae.bike) {
            this.steerOrientation.y += Ae.steer;
          } else if (t.i == 0) {
            this.steerOrientation.y += Ae.steerL;
          } else {
            this.steerOrientation.y += Ae.steerR;
          }
        }
        t.vel.subVectors(t.worldPos, t.pPos);
        t.tVel.subVectors(t.tPos, t.pPos);
        $d.steepness = 0;
        if (t.shockPos > 0 && t.dH > 0) {
          $d.steepness = t.dH / t.vel.length();
        }
        t.dXZ = Math.sqrt(t.vel.x * t.vel.x + t.vel.z * t.vel.z);
        t.dH = t.groundHeight - t.pHeight;
        t.collisionFactor = 0;
        t.pdH = (t.vel.y - t.tVel.y) / t.dXZ;
        if (!t.onRoad && t.dH > 0 && t.pdH > 0 && t.pdH < 1) {
          $d.m = 1 - t.pdH * 2;
          if ($d.m < 1) {
            t.vel.x *= $d.m;
            t.vel.z *= $d.m;
          }
        }
        t.velDir.copy(t.vel).normalize();
        if (t.shockPos == 0) {
          t.dS = t.dS * 0.98;
        } else {
          t.dS = t.vel.length();
        }
        t.vel.divideScalar(this.pdT);
        t.speed = t.vel.length();
        t.pPos.copy(t.worldPos);
        if (t.front) {
          this.tV.set(0, 0, 1).applyEuler(this.steerOrientation);
          t.lonDirDot = t.velDir.dot(this.tV);
          t.direction = t.lonDirDot < 0 ? -1 : 1;
          this.tV.set(1, 0, 0).applyEuler(this.steerOrientation);
          t.latDirDot = t.velDir.dot(this.tV);
        } else {
          this.tV.set(0, 0, 1).applyEuler(this.orientation);
          t.lonDirDot = t.velDir.dot(this.tV);
          t.direction = t.lonDirDot < 0 ? -1 : 1;
          this.tV.set(1, 0, 0).applyEuler(this.orientation);
          t.latDirDot = t.velDir.dot(this.tV);
        }
        if (t.dXZ > 0.001) {
          t.groundAngle = -Math.atan(t.dH / t.dXZ) || 0;
        } else {
          t.groundAngle = this.tiltX * t.lonDirDot + this.tiltZ * t.latDirDot;
        }
        t.acc.set(0, 0, 0);
        if (Ae.braking) {
          Ae.brakeLerp += e / 0.25;
          if (Ae.brakeLerp > 1) {
            Ae.brakeLerp = 1;
          }
          Ae.brakeForce = Ae.brakeLerp * Ae.metrics.brake * this.inputs.brake;
          if (this.autodrive) {
            Ae.brakeForce = this.autoDriver.inputs.brake * Ae.metrics.brake;
          }
          $d.maxDecel = t.speed * t.lonDirDot / e * -1;
          if ($d.maxDecel < 0) {
            t.acc.z = Math.max($d.maxDecel, -Ae.brakeForce);
          } else {
            t.acc.z = Math.min($d.maxDecel, Ae.brakeForce);
          }
          if (t.speed < 0.1) {
            Ae.braking = false;
          }
        } else if (t.hasDrive) {
          t.acc.z = Ae.drive * this.driveModeFactor;
          if (Ae.bike) {
            if (t.front) {
              t.acc.z *= Ae.frSteerDifferential;
            } else {
              t.acc.z /= Ae.frSteerDifferential;
            }
          } else if (t.i == 0) {
            t.acc.z *= Ae.steerDifferential;
          } else if (t.i == 1) {
            t.acc.z /= Ae.steerDifferential;
          } else if (t.i == 2) {
            t.acc.z *= Ae.rearSteerDifferential;
          } else {
            t.acc.z /= Ae.rearSteerDifferential;
          }
        }
        if (t.friction < 1) {
          t.acc.z *= t.friction;
        }
        if (Ae.bike) {
          t.friction *= 2;
        }
        if (!t.front && Ae.handbrake) {
          t.acc.z = 0;
        }
        $d.wheelWeight = t.shockFactor * 2;
        $d.frictionMultiplier = this.hasBoost && !this.autodrive ? Math.max(0.75, Math.abs(t.lonDirDot)) : 1;
        $d.latNorm = $d.wheelWeight * Math.cos(t.groundAngle * Math.abs(t.latDirDot)) * -El.value * t.friction * $d.frictionMultiplier;
        if (this.useMouse || this.autodrive) {
          if (Ae.bike || this.autodrive) {
            $d.maxLat = t.speed * t.latDirDot / e * -1 - El.value * this.sinTiltZ;
          } else {
            $d.maxLat = t.speed * t.latDirDot / e * -0.5 - El.value * this.sinTiltZ;
          }
        } else {
          $d.maxLat = t.speed / e * -t.latDirDot;
          if (t.hasDrive && this.hasBoost) {
            if (Fe.mode == Oe) {
              $d.maxLat *= $d.slipBase - $d.slipMod * 1.25 * (Ae.speedLerp * Ae.speedLerp);
            }
            if (Fe.mode == Le || Fe.mode == Re) {
              $d.maxLat *= $d.slipBase - $d.slipMod * (Ae.speedLerp * Ae.speedLerp);
            }
          } else if (t.speed > 1) {
            $d.maxLat *= $d.slipBase - $d.slipMod * (Ae.speedLerp * Ae.speedLerp);
          }
          $d.maxLat -= El.value * this.sinTiltZ;
        }
        t.slip = 0;
        if ($d.maxLat < 0) {
          if ($d.maxLat < -$d.latNorm) {
            t.spin = t.acc.z > 0 && t.latDirDot > 0.3;
            t.slip = t.latDirDot;
            t.acc.x += -$d.latNorm;
          } else {
            t.spin = false;
            t.acc.x += $d.maxLat;
          }
        } else if ($d.maxLat > $d.latNorm) {
          t.spin = t.acc.z > 0 && t.latDirDot < -0.3;
          t.slip = -t.latDirDot;
          t.acc.x += $d.latNorm;
        } else {
          t.spin = false;
          t.acc.x += $d.maxLat;
        }
        if (!t.front && Ae.handbrake) {
          $d.lonNorm = $d.wheelWeight * Math.cos(t.groundAngle * t.lonDirDot) * -El.value * t.friction * $d.frictionMultiplier;
          $d.maxLon = t.speed * t.lonDirDot / e * -1 + El.value * this.sinTiltX * 2;
          t.acc.z += Math.max(Math.min($d.maxLon, $d.lonNorm), -$d.lonNorm);
        }
        if (t.onRoad || t.groundNorm.y == 1) {
          t.acc.x += $d.wheelWeight * El.value * this.sinTiltZ;
          t.acc.z -= $d.wheelWeight * El.value * this.sinTiltX;
        }
        $d.rawSpeed = t.speed * t.lonDirDot;
        if ((!(t.i > 1) || !Ae.handbrake) && Math.abs($d.rawSpeed) > 0) {
          $d.rollResistance = $d.rawSpeed * Ae.metrics.rollResistance;
          if ($d.rawSpeed < 0) {
            $d.rollResistance += Math.max(-0.1, $d.rawSpeed / e);
          } else {
            $d.rollResistance += Math.min(0.1, $d.rawSpeed / e);
          }
          t.acc.z -= $d.rollResistance;
        }
        t.acc.y += Ae.downforce * El.value;
        t.acc.z *= Math.min(1, t.shockFactor * 3);
        if (t.front) {
          t.acc.applyEuler(this.steerOrientation);
        } else {
          t.acc.applyEuler(this.orientation);
        }
        t.acc.y += El.value;
        if (!t.onRoad && t.groundNorm.y != 1) {
          t.acc.x -= $d.wheelWeight * El.value * t.groundNorm.x * 1.5;
          t.acc.z -= $d.wheelWeight * El.value * t.groundNorm.z * 1.5;
        }
        if (t.shockPos > 0) {
          if (t.front) {
            t.acc.y += Ae.rockLon;
          } else {
            t.acc.y -= Ae.rockLon;
          }
          if (!Ae.bike) {
            if (t.i % 2 == 0) {
              t.acc.y += Ae.rockLat;
            } else {
              t.acc.y -= Ae.rockLat;
            }
          }
        }
        t.acc.y -= $d.wheelWeight * El.value;
        t.dSus = (t.pSus - t.acc.y) / e;
        t.pSus = t.acc.y;
        if (t.dSus < 0) {
          t.dSus *= Ae.metrics.dampening;
        } else if (Ae.bike) {
          t.dSus *= Ae.metrics.dampening * 0.5;
        } else {
          t.dSus *= Ae.metrics.dampening * 1.5;
        }
        t.acc.y -= t.dSus;
        t.vel.add(t.acc.multiplyScalar(e));
        t.tPos.addVectors(t.worldPos, t.vel.multiplyScalar(e));
        t.pVel.copy(t.vel);
        this.wheelHeights[t.i] = t.tPos.y;
        this.groundHeights[t.i] = t.groundHeight;
        if (t.shockPos > 0) {
          if (t.hasDrive && t.spin) {
            t.dS *= 1 + Ae.slip;
          } else {
            t.dS *= Math.abs(t.lonDirDot);
          }
        }
      }
    }
    updateChassisMotion(e) {
      $d.wheelWidth = this.vehicleDef.wheels.width;
      $d.wheelLength = this.vehicleDef.wheels.length;
      $d.axleFPos = this.v1;
      $d.axleFDir = this.v2;
      $d.axleRPos = this.v3;
      $d.axleRDir = this.v4;
      $d.chassisDir = this.v5;
      if (Ae.bike) {
        $d.axleFPos.copy(this.wheels.children[0].tPos);
        $d.axleRPos.copy(this.wheels.children[1].tPos);
        $d.shockF = this.wheels.children[0].collisionFactor + this.wheels.children[0].shockPos;
        $d.shockR = this.wheels.children[1].collisionFactor + this.wheels.children[1].shockPos;
        $d.shockSum = $d.shockF + $d.shockR;
        $d.shockRatio = $d.shockSum == 0 ? 0.5 : $d.shockR / $d.shockSum;
      } else {
        $d.wL = this.wheels.children[0];
        $d.wR = this.wheels.children[1];
        $d.d = $d.wL.tPos.distanceTo($d.wR.tPos);
        $d.wL.collisionFactor += $d.wL.shockPos + 0.25;
        $d.wR.collisionFactor += $d.wR.shockPos + 0.25;
        $d.shockSum = $d.wL.collisionFactor + $d.wR.collisionFactor;
        $d.shockRatio = $d.shockSum == 0 ? 0.5 : $d.wL.collisionFactor / $d.shockSum;
        $d.discrepency = $d.d - $d.wheelWidth;
        $d.leftOffset = $d.discrepency * (1 - $d.shockRatio);
        $d.axleFDir.subVectors($d.wR.tPos, $d.wL.tPos).normalize();
        $d.axleFPos.copy($d.axleFDir);
        $d.axleFPos.multiplyScalar($d.wheelWidth / 2 + $d.leftOffset);
        $d.axleFPos.add($d.wL.tPos);
        $d.wL = this.wheels.children[2];
        $d.wR = this.wheels.children[3];
        if ($d.wL === undefined) {
          throw new Error("Missing third wheel, count is " + this.wheels.children.length);
        }
        $d.d = $d.wL.tPos.distanceTo($d.wR.tPos);
        $d.wL.collisionFactor += $d.wL.shockPos + 0.25;
        $d.wR.collisionFactor += $d.wR.shockPos + 0.25;
        $d.shockSum = $d.wL.collisionFactor + $d.wR.collisionFactor;
        $d.shockRatio = $d.shockSum == 0 ? 0.5 : $d.wL.collisionFactor / $d.shockSum;
        $d.discrepency = $d.d - $d.wheelWidth;
        $d.leftOffset = $d.discrepency * (1 - $d.shockRatio);
        $d.axleRDir.subVectors($d.wR.tPos, $d.wL.tPos).normalize();
        $d.axleRPos.copy($d.axleRDir);
        $d.axleRPos.multiplyScalar($d.wheelWidth / 2 + $d.leftOffset);
        $d.axleRPos.add($d.wL.tPos);
        $d.shockF = this.wheels.children[0].collisionFactor + this.wheels.children[1].collisionFactor;
        $d.shockR = this.wheels.children[2].collisionFactor + this.wheels.children[3].collisionFactor;
        $d.shockSum = $d.shockF + $d.shockR;
        $d.shockRatio = $d.shockSum == 0 ? 0.5 : $d.shockR / $d.shockSum;
      }
      $d.d = $d.axleFPos.distanceTo($d.axleRPos);
      $d.discrepency = $d.d - $d.wheelLength;
      $d.leftOffset = $d.discrepency * (1 - $d.shockRatio);
      $d.chassisDir.subVectors($d.axleFPos, $d.axleRPos).normalize();
      Ae.position.copy($d.chassisDir);
      Ae.position.multiplyScalar($d.leftOffset);
      Ae.position.add($d.axleRPos);
      Ae.frontAxlePosition.copy($d.axleFPos);
      this.pOrientation = Ae.heading;
      this.orientation.y = Fl($d.chassisDir.x, $d.chassisDir.z);
      $d.deltaHeading = this.orientation.y - Ae.heading;
      if ($d.deltaHeading > 3) {
        Ae.heading += qd;
      } else if ($d.deltaHeading < -3) {
        Ae.heading -= qd;
      }
      $d.deltaHeading = this.orientation.y - Ae.heading;
      Ae.speedLerp = Math.min(1, Ae.speed / Ae.metrics.topSpeed);
      Ae.powerLerp = Math.min(1, Ae.speed / (Ae.metrics.topSpeed * Fe.speedFactor));
      $d.turnSpeed = (this.orientation.y - Ae.heading) / e;
      $d.turnAccel = ($d.turnSpeed - $d.pTurnSpeed) / e;
      $d.maxTurnAccel = 5 - Ae.speedLerp * 2;
      if (!this.didCollide) {
        if ($d.turnAccel < -$d.maxTurnAccel) {
          $d.turnSpeed = $d.pTurnSpeed - $d.maxTurnAccel * e;
        } else if ($d.turnAccel > $d.maxTurnAccel) {
          $d.turnSpeed = $d.pTurnSpeed + $d.maxTurnAccel * e;
        }
      }
      this.orientation.y = Ae.heading + $d.turnSpeed * e;
      $d.pTurnSpeed = $d.turnSpeed;
      if (this.orientation.y > qd) {
        this.orientation.y -= qd;
      } else if (this.orientation.y < -qd) {
        this.orientation.y += qd;
      }
      Ae.heading = this.orientation.y;
      Ae.fwd.set(Math.sin(Ae.heading), -Ae.pitch, Math.cos(Ae.heading)).normalize();
      if (Ae.position.y > 0) {
        this.tVec.subVectors(Ae.pPosition, Ae.position).normalize().multiplyScalar(Ae.metrics.drag * Ae.speed * Ae.speed * e * e);
      } else {
        this.tVec.subVectors(Ae.pPosition, Ae.position).normalize().multiplyScalar(Ae.speed * 0.25 * Ae.speed * e * e);
      }
      Ae.position.add(this.tVec);
      if (Ae.bike) {
        $d.d1 = this.wheels.children[0].tPos.distanceTo(this.wheels.children[1].tPos);
        $d.r1 = Math.asin((this.wheelHeights[0] - this.wheelHeights[1]) / $d.d1);
        this.tiltX = -$d.r1 || 0;
        this.tiltX = Math.max(Math.min(1.2, this.tiltX), -1.2);
        this.sinTiltX = Math.sin(this.tiltX);
        Ae.pitch = this.tiltX;
        this.orientation.x = this.tiltX;
        $d.r1 = Math.asin((this.groundHeights[0] - this.groundHeights[1]) / $d.d1);
        this.gradientX = -$d.r1 || 0;
        $d.vs = Ae.steer / (Ae.metrics.maxSteer * this.softSteerFactor) * Ae.speedLerp;
        this.tiltZ = -$d.vs * 1.3;
        Ae.slip = this.wheels.children[1].slip;
      } else {
        $d.d1 = this.wheels.children[0].tPos.distanceTo(this.wheels.children[2].tPos);
        $d.d2 = this.wheels.children[1].tPos.distanceTo(this.wheels.children[3].tPos);
        $d.r1 = Math.asin((this.wheelHeights[0] - this.wheelHeights[2]) / $d.d1);
        $d.r2 = Math.asin((this.wheelHeights[1] - this.wheelHeights[3]) / $d.d2);
        $d.tiltX = -($d.r1 + $d.r2) / 2 || this.tiltX;
        $d.tiltLerp = (1 + Ae.speedLerp) * 3;
        if (Math.abs($d.tiltX - this.tiltX) / e < $d.tiltLerp) {
          this.tiltX = $d.tiltX;
        } else if ($d.tiltX < this.tiltX) {
          this.tiltX -= $d.tiltLerp * e;
        } else {
          this.tiltX += $d.tiltLerp * e;
        }
        this.tiltX = Math.max(Math.min(1.3, this.tiltX), -1.3);
        this.sinTiltX = Math.sin(this.tiltX);
        Ae.pitch = this.tiltX;
        this.orientation.x = this.tiltX;
        $d.r1 = Math.asin((this.groundHeights[0] - this.groundHeights[2]) / $d.d1);
        $d.r2 = Math.asin((this.groundHeights[1] - this.groundHeights[3]) / $d.d2);
        this.gradientX = -($d.r1 + $d.r2) / 2 || 0;
        $d.d2 = $d.wheelWidth * Math.cos(this.tiltX);
        $d.d1 = this.wheelHeights[1] - this.wheelHeights[0];
        $d.r1 = Math.asin($d.d1 / $d.d2);
        $d.d1 = this.wheelHeights[3] - this.wheelHeights[2];
        $d.r2 = Math.asin($d.d1 / $d.d2);
        $d.shockF = this.wheels.children[0].shockPos + this.wheels.children[1].shockPos;
        $d.shockR = this.wheels.children[2].shockPos + this.wheels.children[3].shockPos;
        $d.shockSum = $d.shockF + $d.shockR;
        $d.shockRatio = $d.shockSum == 0 ? 0.5 : $d.shockF / $d.shockSum;
        $d.tiltZ = -($d.r1 * $d.shockRatio + $d.r2 * (1 - $d.shockRatio)) || this.tiltZ;
        if (Math.abs($d.tiltZ - this.tiltZ) / e < $d.tiltLerp) {
          this.tiltZ = $d.tiltZ;
        } else if ($d.tiltZ < this.tiltZ) {
          this.tiltZ -= $d.tiltLerp * e;
        } else {
          this.tiltZ += $d.tiltLerp * e;
        }
        Ae.slip = (this.wheels.children[0].slip + this.wheels.children[1].slip + this.wheels.children[2].slip + this.wheels.children[3].slip) / 4;
      }
      Ae.gradient = this.gradientX;
      this.tiltZ = Math.max(Math.min(1.3, this.tiltZ), -1.3);
      this.orientation.z = this.tiltZ;
      Ae.roll = this.tiltZ;
      this.sinTiltZ = Math.sin(this.tiltZ);
      this.tVec.set(0, -Ae.wheels.radius, 0).applyEuler(this.orientation);
      Ae.position.add(this.tVec);
      this.motionDir.copy(Ae.position).sub(this.pPos).normalize();
      if (!this.didCollide && Ae.direction > 0) {
        $d.trueHeading = Fl(this.motionDir.x, this.motionDir.z);
        if ($d.trueHeading - Ae.motionHeading > 3) {
          Ae.motionHeading += qd;
        } else if ($d.trueHeading - Ae.motionHeading < -3) {
          Ae.motionHeading -= qd;
        }
        Ae.motionHeading = Ae.motionHeading * 0 + Fl(this.motionDir.x, this.motionDir.z) * 1;
        if (Ae.speed < 5) {
          Ae.motionHeading = Ae.motionHeading * (Ae.speed / 5) + Ae.heading * (1 - Ae.speed / 5);
        }
      } else {
        Ae.motionHeading = Ae.heading;
      }
      this.pPos.copy(Ae.position);
      Ae.setRotationFromEuler(this.orientation);
      try {
        Ae.updateMatrix();
        Ae.updateMatrixWorld();
        this.didCrash = false;
      } catch (Cu) {
        this.handleCrash();
        if (this.didCrash) {
          Cu.cause = "vehicle_matrix";
          throw Cu;
        }
        this.didCrash = true;
      }
    }
    handleCrash() {
      this.resetToNode(si.vehicleNode);
    }
    updateWheelState(e) {
      let t;
      $d.wheelCirc = this.vehicleDef.wheels.circumference;
      Ae.downforce = Ae.speedLerp;
      Ae.downforce *= Ae.downforce * Ae.metrics.aeroFactor;
      if (Ae.bike) {
        $d.r = 0;
        $d.r = this.wheels.children[0].dS / $d.wheelCirc * 6.28 * this.wheels.children[0].direction;
        this.wheelEulers[0].z += $d.r;
        this.wheelEulers[0].y = Ae.steer * (1 - Math.sin(Math.abs(this.tiltZ))) + 1.57;
        this.wheels.children[0].setRotationFromEuler(this.wheelEulers[0]);
        if (!Ae.handbrake) {
          $d.r = this.wheels.children[1].dS / $d.wheelCirc * 6.28 * this.wheels.children[1].direction;
          this.wheels.children[1].rotation.x = this.wheels.children[1].rotation.x + $d.r;
        }
      } else {
        $d.r = 0;
        $d.r = this.wheels.children[0].dS / $d.wheelCirc * 6.28 * this.wheels.children[0].direction;
        this.wheelEulers[0].z += $d.r;
        this.wheelEulers[0].y = Ae.steerL + 1.57;
        this.wheels.children[0].setRotationFromEuler(this.wheelEulers[0]);
        $d.r = this.wheels.children[1].dS / $d.wheelCirc * 6.28 * this.wheels.children[1].direction;
        this.wheelEulers[1].z -= $d.r;
        this.wheelEulers[1].y = Ae.steerR - 1.57;
        this.wheels.children[1].setRotationFromEuler(this.wheelEulers[1]);
        if (!Ae.handbrake) {
          $d.r = this.wheels.children[2].dS / $d.wheelCirc * 6.28 * this.wheels.children[2].direction;
          this.wheels.children[2].rotation.x = this.wheels.children[2].rotation.x + $d.r;
          $d.r = this.wheels.children[3].dS / $d.wheelCirc * 6.28 * this.wheels.children[3].direction;
          this.wheels.children[3].rotation.x = this.wheels.children[3].rotation.x + $d.r;
        }
      }
      $d.d = Ae.wheels.radius;
      $d.airborne = false;
      $d.grounded = false;
      if (!this.didCollide) {
        this.collisionStrength = 0;
        this.collisionsDisabled = false;
      }
      this.didCollide = false;
      Ae.onRoad = false;
      this.wheelsInside = {};
      for (t of this.wheels.children) {
        this.updateWheelWorldPos(t);
        t.pHeight = t.groundHeight;
        this.tVec.copy(t.worldPos).add(this.wheelDown);
        t.groundState.insideWall = t.insideWall;
        t.groundState.debug = t.i == 1;
        $d.ground = zl.testGround(this.tVec, t.groundState);
        t.groundNorm.set($d.ground.n[0], $d.ground.n[1], $d.ground.n[2]);
        t.groundHeight = $d.ground.h;
        t.friction = $d.ground.f;
        t.onRoad = $d.ground.r;
        Ae.onRoad = Ae.onRoad || t.onRoad;
        $d.airborne = $d.airborne || t.groundHeight < t.worldPos.y - 1;
        $d.grounded = $d.grounded || t.onRoad && t.worldPos.y < t.groundHeight + 0.1;
        if ($d.ground.w && ie.Barriers) {
          t.wd = $d.ground.wd;
          t.wn = $d.ground.wn;
          t.ws = $d.ground.ws;
          if (t.wi == null || t.wi != $d.ground.wi) {
            t.wi = $d.ground.wi;
            t.insideWall = t.wd < 0;
            t.mayCollide = true;
            if (this.wheelsInside[$d.ground.wi] == null) {
              this.wheelsInside[$d.ground.wi] = t.insideWall;
            }
            if (this.wheelsInside[t.wi] !== t.insideWall) {
              this.collideWallEnd(t);
              this.didCollide = true;
              this.collisionSide = t.front ? 0 : 2;
              this.collisionPos.set(0, t.relPos.y, t.relPos.z);
            }
          } else {
            if (this.wheelsInside[$d.ground.wi] == null) {
              this.wheelsInside[$d.ground.wi] = this.collisionsDisabled ? t.wd < 0 : t.insideWall;
            }
            if (this.wheelsInside[t.wi] !== t.insideWall) {
              this.collideWallEnd(t);
              this.didCollide = true;
              this.collisionSide = t.front ? 0 : 2;
              this.collisionPos.set(0, t.relPos.y, t.relPos.z);
            }
            if (this.collisionsDisabled) {
              if (this.wheelsInside[t.wi] !== t.wd < 0) {
                this.didCollide = true;
                this.collisionSide = $d.ground.ws > 0 ? 3 : 1;
                this.collisionPos.copy(t.relPos);
              } else {
                t.insideWall = t.wd < 0;
              }
            } else if (t.insideWall !== t.wd < 0) {
              this.collideWallEdge(t);
              this.didCollide = true;
              this.collisionSide = $d.ground.ws > 0 ? 3 : 1;
              this.collisionPos.copy(t.relPos);
            } else {
              t.insideWall = t.wd < 0;
            }
          }
        } else {
          t.wi = null;
          t.insideWall = null;
        }
        $d.shockDist = -(t.worldPos.y - t.groundHeight - $d.d) + t.travel;
        t.shockFactor = Math.max($d.shockDist / (t.travel * 2), 0);
        t.prevShockPos = t.shockPos;
        t.shockPos = t.shockFactor;
        t.shockExcess = 0;
        if (t.shockPos > 1) {
          t.shockExcess = t.shockPos - 1;
          t.shockExcess = Math.min(1, t.shockExcess);
          t.worldPos.y += t.shockExcess * t.travel * 2;
          t.shockPos = 1;
        }
        t.dShockPos = t.shockPos - t.prevShockPos;
        t.position.y = t.radius + t.shockPos * t.travel * 2 - t.travel;
      }
      if (!cd.Reset || Ae.onRoad || this.promptResetTimer) {
        if (this.promptResetTimer && Ae.onRoad) {
          if (gd.value == ld.Reset) {
            gd.set(ld.None);
          }
          clearTimeout(this.promptResetTimer);
          this.promptResetTimer = null;
        }
      } else {
        this.promptResetTimer = setTimeout(() => {
          gd.set(ld.Reset);
          setTimeout(() => {
            if (gd.value == ld.Reset) {
              gd.set(ld.None);
            }
          }, 15000);
        }, 5000);
      }
      if (!this.autodrive && cd.Boost && gd.value == ld.None && Ae.onRoad && Ae.speed > 5 && this.tiltX < -0.11) {
        gd.set(ld.Boost);
        setTimeout(() => {
          pd("Boost");
        }, [3000]);
      }
      if ($d.airborne && !$d.grounded) {
        this.collisionsDisabled = true;
      }
      if (Ae.bike) {
        Ae.direction = this.wheels.children[1].direction;
      } else {
        Ae.direction = Math.min(this.wheels.children[2].direction, this.wheels.children[3].direction);
      }
      if (t.speed < 0.5) {
        Ae.direction = 0;
      }
      if (Ae.steeringWheel) {
        if (this.autodrive) {
          Ae.steeringWheel.rotation.x = Ae.steeringWheel.rotation.x * 0.95 + Fe.value.steerRotation * Kd * (-Ae.steer / Ae.metrics.maxSteer) * 0.05;
        } else {
          Ae.steeringWheel.rotation.x = Fe.value.steerRotation * Kd * (-Ae.steer / Ae.metrics.maxSteer);
        }
      }
    }
    collideTerrain(e, t) {
      Ae.bike;
      e.collisionFactor = 10;
      this.wheelHeights[e.i] = e.tPos.y;
      this.collisionStrength = 0;
    }
    collideWallEnd(e) {
      if (!this.collisionsDisabled) {
        this.tVec.copy(e.tPos);
        e.tPos.copy(e.pPos);
        e.pPos.copy(this.tVec);
        if (!Ae.bike) {
          this.tVec.copy(e.vel);
          this.tVec.y = 0;
          e.tPos.add(this.tVec.multiplyScalar(-0.8));
        }
        e.collisionFactor = 10;
        this.wheelHeights[e.i] = e.tPos.y;
        this.collisionStrength = Ae.speed / 10;
      }
    }
    collideWallEdge(e, t = 1) {
      if (!this.collisionsDisabled) {
        this.tVec.set(e.wn.x, 0.01, e.wn.z);
        e.tPos.add(this.tVec.multiplyScalar(e.wd * e.ws));
        this.collTemp = (e.velDir.x * -e.wn.z + e.velDir.z * e.wn.x) * Math.abs(e.wd) * 0.75;
        this.tVec.set(-e.wn.z, 0, e.wn.x).multiplyScalar(this.collTemp);
        e.tPos.sub(this.tVec);
        e.collisionFactor = 10;
        this.collisionStrength = Math.max(this.collisionStrength, Math.abs(this.collTemp / this.pdT));
        this.wheelHeights[e.i] = e.tPos.y;
      }
    }
    updateVehicleNode() {
      lanePublishApplied();
      if (si.vehicleNode.next) {
        if (si.vehicleNode.i < this.targetVehicleNodeIndex) {
          Ae.wrongWay = false;
          if (gd.value == ld.UTurn) {
            gd.set(ld.None);
          }
          si.vehicleNode = si.vehicleNode.next;
          si.vehicleIndex = si.vehicleNode.i;
          si.vehicleIndexDidChange = true;
          hd.nodeDidChange();
          return;
        }
        $d.d1 = Ae.position.distanceToSquared(si.vehicleNode.p);
        $d.d2 = Ae.position.distanceToSquared(si.vehicleNode.next.next.p);
        if ($d.d2 > 14400) {
          this.nodeCheckFrame--;
          if (this.nodeCheckFrame <= 0) {
            this.nodeCheckFrame = 60;
            $d.closest = ti(Ae.position.x, Ae.position.z, si.vehicleNode, true);
            if ($d.closest.n.i > si.vehicleNode.i) {
              this.targetVehicleNodeIndex = $d.closest.n.i;
            }
            if (!WR_openC() && !ql.value.edge && !zl.testFarGrid(Ae.position.x, Ae.position.z)) {
              ql.set("edge", true);
              el.sendUpdate("achievment", "edge");
            }
          }
        } else if ($d.d2 < $d.d1) {
          Ae.wrongWay = false;
          if (gd.value == ld.UTurn || gd.value == ld.Reverse) {
            gd.set(ld.None);
          }
          si.vehicleNode = si.vehicleNode.next;
          si.vehicleIndex = si.vehicleNode.i;
          si.vehicleIndexDidChange = true;
          hd.nodeDidChange();
        } else if ($d.d1 > 400 && Ae.onRoad) {
          if (!Ae.wrongWay) {
            $d.transformedNodeAngle = (Math.PI * 2.5 - si.vehicleNode.a) % (Math.PI * 2);
            $d.angleDif = Math.abs(Ae.heading - $d.transformedNodeAngle);
            if ($d.angleDif > 2 && $d.angleDif < 4.3) {
              el.sendUpdate("wrongWay");
              Ae.wrongWay = true;
              gd.set(ld.UTurn);
            }
          }
          if (!Ae.wrongWay && Ae.direction < 0) {
            Ae.reversingTooFar = true;
            gd.set(ld.Reverse);
          }
        } else if (Ae.wrongWay) {
          $d.transformedNodeAngle = (Math.PI * 2.5 - si.vehicleNode.a) % (Math.PI * 2);
          $d.angleDif = Math.abs(Ae.heading - $d.transformedNodeAngle);
          if ($d.angleDif < 1.4 || $d.angleDif > 4.9) {
            Ae.wrongWay = false;
            if (gd.value == ld.UTurn) {
              gd.set(ld.None);
            }
          }
        } else if (Ae.reversingTooFar) {
          Ae.reversingTooFar = false;
          if (gd.value == ld.Reverse) {
            gd.set(ld.None);
          }
        }
        Bh.dist = (si.vehicleNode.i - si.initIndex + jh.accumulatedProgress) * 10;
        if (this.analytics.rawDS > this.nextUpdateDistance) {
          this.nextUpdateDistance = this.analytics.rawDS + this.nextUpdateIncrement;
          if (this.nextUpdateIncrement < this.maxUpdateIncrement) {
            this.nextUpdateIncrement = Math.min(this.maxUpdateIncrement, this.nextUpdateIncrement * 2);
          }
          this.nextAnalyticsUpdate.distance = Bh.dist;
          this.nextAnalyticsUpdate.rawDistance = this.analytics.rawDS;
          this.nextAnalyticsUpdate.speed = Bh.speed;
          el.sendUpdate("vehicleController", this.nextAnalyticsUpdate);
          this.nextAnalyticsUpdate = {};
        }
      }
    }
    handleInput(e) {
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
      this.inputs.drive = 0;
      if (Y.signal.Autodrive) {
        ce.set(!this.autodrive);
      }
      if (Y.signal.Headlights) {
        Ae.setHeadlights(!Ae.headlights, true);
      }
      if (Y.signal.ToggleSpeedControl) {
        Vl.set("enabled", !Vl.value.enabled);
      }
      if (Y.signal.Reset) {
        this.resetToNode(si.vehicleNode);
        if (cd.Reset) {
          pd("Reset");
        }
        this.analytics.resetCount++;
        el.sendUpdate("resetCount", this.analytics.resetCount);
        this.holdHandbrake = !this.hasCruiseTarget;
      }
      if (this.autodrive) {
        this.autoDriver.update(e);
        this.inputs.accel = this.autoDriver.inputs.accel;
        this.inputs.steer = this.autoDriver.inputs.steer;
        if (this.hasCruiseTarget || this.hasSpeedLimit) {
          if (Ae.speed > Vl.value.speed) {
            this.inputs.accel = 0;
            if (Ae.speed > Vl.value.speed + 1) {
              this.autoDriver.inputs.brake = Math.max(this.autoDriver.inputs.brake, Ae.speed / Vl.value.speed - 1);
            }
          }
          this.inputs.accel = Math.min(Ae.metrics.accel, (Vl.value.speed - Ae.speed) / e);
          if (Vl.value.speed == 0) {
            this.inputs.accel = 0;
            this.autoDriver.inputs.brake = 1;
          } else {
            Ae.handbrake &&= false;
          }
        }
        if (this.autoDriver.inputs.brake > 0) {
          if (!Ae.braking) {
            Ae.brakeLerp = 0;
          }
          Ae.braking = true;
          _d.redlight.emissiveIntensity = 0.5;
        } else {
          Ae.braking = false;
          _d.redlight.emissiveIntensity = 0;
        }
        if (Y.controllerSignal.Forward || Y.controllerSignal.Backward || Y.signal.Forward || Y.signal.Backward || Y.signal.Left || Y.signal.Right) {
          if (this.canCancelAutodrive) {
            ce.set(false);
          }
        } else {
          this.canCancelAutodrive = true;
        }
        Ae.steer = this.inputs.steer;
      } else {
        this.hasBoost = false;
        this.isDriven = false;
        if (Y.signal.Forward) {
          this.hasBoost = !!Y.signal.Boost;
          this.isDriven = true;
          if (this.useMouse && !this.hasCruiseTarget) {
            this.hasBoost = false;
          }
          if (cd.Boost && this.hasBoost) {
            pd("Boost");
          }
          this.hasAccel = true;
          this.lastAccel = oe.appTime;
          if (!this.hasBoost && Ae.direction < 0) {
            this.setBrake(true, Y.signal.Forward);
          } else {
            this.setBrake(false);
            this.inputs.accel = Y.signal.Forward * Ae.metrics.accel;
          }
          this.holdHandbrake = false;
        }
        if (Y.signal.Backward) {
          this.hasAccel = false;
          this.isDriven = true;
          if (Ae.direction > 0) {
            this.setBrake(true, Y.signal.Backward);
          } else {
            this.setBrake(false);
            this.inputs.accel = Y.signal.Backward * -Ae.metrics.accel;
          }
          this.holdHandbrake = false;
        }
        if (!this.isDriven) {
          this.hasAccel = false;
          this.setBrake(false);
        }
        this.inputs.stickySteer = Y.signal.StickySteer > 0 ? 1 : 0;
        if (this.inputs.stickySteer && Y.signal.Handbrake && !this.inputs.handbrake) {
          this.holdHandbrake = true;
        }
        this.inputs.handbrake = Y.signal.Handbrake > 0;
        Ae.handbrake = this.inputs.handbrake || this.holdHandbrake;
        if (!!this.hasCruiseTarget && !this.autodrive && !Ae.braking && !Ae.handbrake && (this.inputs.accel == 0 || !!this.useMouse)) {
          this.inputs.accel = Math.min(Ae.metrics.accel, Math.max(-Ae.metrics.reverse, (Vl.value.speed - Ae.direction * Ae.speed) / e));
          if (this.useMouse && this.hasBoost) {
            this.inputs.accel = Ae.metrics.accel;
          }
        }
        if (this.hasSpeedLimit) {
          this.hasAccel = this.inputs.accel > 0;
          this.inputs.accel = Math.max(-Ae.metrics.accel, Math.min(this.inputs.accel, (Vl.value.speed - Ae.speed) / e));
        }
        if (this.hasBoost) {
          this.inputs.accel += Ae.metrics.accel * Math.max(0, 1 - Ae.speedLerp);
        } else if (this.inputs.accel > 0 && Ae.speedLerp < 0.5) {
          this.inputs.accel += Ae.metrics.accel * Math.max(0, (1 - Ae.speedLerp * 2) * 0.5);
        }
        if (J) {
          if (w.key[V.PageUp] && si.vehicleNode.next) {
            this.resetToNode(si.vehicleNode.next);
            this.holdHandbrake = true;
            w.key[V.PageUp] = false;
          } else if (w.key[V.PageDown] && si.vehicleNode.prev) {
            this.resetToNode(si.vehicleNode.prev);
            this.holdHandbrake = true;
            w.key[V.PageDown] = false;
          }
        }
        if (D.value == 0) {
          if (A.softSteer) {
            this.smoothKeySteerSoft(e);
          } else {
            this.smoothKeySteerQuick(e);
          }
          Ae.steer = this.inputs.steer;
        } else {
          this.smoothKeySteerQuick(e);
          this.smoothControllerSteer(e);
          Ae.steer = Math.max(Math.min($d.maxSteer, this.inputs.steer + this.inputs.controllerSteer), -$d.maxSteer);
        }
        this.inputs.accel *= Fe.speedFactor;
      }
      Ae.updateSteer();
      this.getDriveState(e);
      Ae.hasBoost = this.hasBoost;
      if (w.scrollDelta != 0 && Vl.value.enabled && w.scrollLock == null) {
        if (w.scrollDelta < 0) {
          Vl.inc5();
        } else {
          Vl.dec5();
        }
      }
      if (!this.inputDisabled) {
        w.scrollDelta = 0;
      }
    }
    checkAutodriveProgress() {}
    resetToNode(e) {
      let t = e.a - e.next.da / 2;
      // Same ego-lane offset as the autodrive target (see updateTarget): on
      // multi-lane roads reset into the ego lane centre, not Yt/2 (which is a
      // lane boundary there), and with traffic enabled always the forward
      // side.
      const rnOffset =
        (e.laneIsDefault === false && e.laneEgoRatio != null ? e.laneEgoRatio * e.w : Yt / 2) *
        WR_hand() * (trafficLaneCentred() ? -1 : Fe.value.autodriveSide);
      if (this.autodrive) {
        this.setPose(e.p.x + e.n.x * rnOffset, e.p.y, e.p.z + e.n.z * rnOffset, Math.PI / 2 - t, true);
      } else {
        this.setPose(e.p.x, e.p.y, e.p.z, Math.PI / 2 - t, true);
      }
      this.inputs.accel = 0;
      this.inputs.steer = 0;
      this.inputs.brake = 0;
      this.inputs.handbrake = 0;
      this.inputs.stickySteer = 0;
      this.hasBoost = false;
      let i = 0;
      for (let s of this.wheels.children) {
        s.shockPos = 0.5;
        s.groundHeight = 0;
        s.vel.set(0, 0, 0);
        s.velDir.set(0, 0, 0);
        s.acc.set(0, 0, 0);
        s.dSus = 0;
        s.pSus = 0;
        s.dS = 0;
        s.tPos.set(0, 0, 0);
        s.prevShockPos = 0.5;
        s.insideWall = true;
        if (s.i % 2 == 0) {
          s.rotation.set(0, Math.PI / 2, 0);
        } else {
          s.rotation.set(0, -Math.PI / 2, 0);
        }
        s.collisionFactor = 0;
        s.wd = 0;
        this.wheelHeights[i] = 0;
        i++;
        this.updateWheelWorldPos(s);
        s.pPos.copy(s.worldPos);
      }
      i = 0;
      for (let s of this.wheelEulers) {
        if (i % 2 == 0) {
          s.set(0, Math.PI / 2, 0);
        } else {
          s.set(0, -Math.PI / 2, 0);
        }
      }
      this.pPos.copy(Ae.position);
      Ae.pitch = this.orientation.x;
      Ae.reset();
      if (gd.value == ld.UTurn) {
        gd.set(ld.None);
      }
      Bh.speed = Ae.speed;
      $d.turnSpeed = 0;
      $d.pTurnSpeed = 0;
      this.targetHeading = 0;
      this.update = this.updateStationed;
      hd.pause();
      this.tiltX = this.orientation.x;
      this.sinTiltX = Math.sin(this.tiltX);
      this.tiltZ = this.orientation.z;
      this.sinTiltZ = Math.sin(this.tiltZ);
      this.dS = 0;
      this.didCollide = false;
      this.collisionSide = 0;
      this.collisionsDisabled = false;
      if (this.hasInit) {
        this.updateUI();
      }
      si.vehicleNode = e;
      si.vehicleIndex = e.i;
      si.vehicleIndexDidChange = true;
      this.targetVehicleNodeIndex = si.vehicleIndex;
      this.motionDir.set(0, 0, 1);
      this.steerOrientation.copy(this.orientation);
      this.autoDriver.reset();
      if (this.useMouse) {
        this.dom.mousePrompt.style.display = "block";
      }
      this.audio.reset();
    }
    getDriveState(e) {
      if (this.inputs.accel > 0) {
        if (Ae.drive < this.inputs.accel) {
          Ae.drive += Ae.metrics.jerk * e;
          if (Ae.drive > this.inputs.accel) {
            Ae.drive = this.inputs.accel;
          }
        } else {
          Ae.drive = this.inputs.accel;
        }
      } else if (Ae.drive > this.inputs.accel) {
        Ae.drive -= Ae.metrics.jerk * e;
        if (Ae.drive < this.inputs.accel) {
          Ae.drive = this.inputs.accel;
        }
      } else {
        Ae.drive = this.inputs.accel;
      }
    }
    smootherLerp(e) {
      return (e * (e * 6 - 15) + 10) * e * e * e;
    }
    smoothLerp(e) {
      return (3 - e * 2) * e * e;
    }
    halfLerp(e) {
      return ((3 - (e = e / 2 + 0.5) * 2) * e * e - 0.5) * 2;
    }
    smoothKeySteerSoft(e) {
      $d.maxSteer = Ae.metrics.maxSteer;
      this.softSteerFactor = 1 - Ae.speedLerp * $l.steerSpeedFactor;
      if (Ae.bike) {
        this.softTurnInterval = Ae.metrics.steerInterval;
        this.softSteerTimeFactor = 1 + Ae.speedLerp * Ae.speedLerp;
      } else {
        this.softTurnInterval = Ae.metrics.steerInterval;
        this.softSteerTimeFactor = 1 + Ae.speedLerp * 0.5;
        if (Ae.slip > 0 && !Y.signal.StickySteer) {
          this.softSlip = 1 - Ae.slip;
          this.softSlip *= this.softSlip;
          this.softSlipB = Math.max(0.5, this.softSlip);
          this.softSteerTimeFactor *= this.softSlipB;
          this.softSteerFactor = 1 - Ae.speedLerp * $l.steerSpeedFactor * this.softSlipB;
        }
      }
      $d.maxSteer *= this.softSteerFactor;
      $d.steerInput = Y.signal.Left - Y.signal.Right;
      $d.steerDir = $d.steerInput < 0 ? -1 : 1;
      $d.steerTarget = $d.steerInput * $d.maxSteer;
      if (Y.signal.StickySteer) {
        this.softStiff ||= true;
        if ($d.steerInput == 0) {
          Y.signal.Left = 0;
          Y.signal.Right = 0;
          this.softTurning = false;
          return;
        } else {
          $d.stickySpeed = 0;
          if (this.softTurning) {
            if (this.softTimer < 0.15) {
              this.softTimer += e;
              if (this.softTimer > 0.15) {
                this.softTimer = 0.15;
              }
            }
          } else {
            this.softTimer = e;
            this.softTurning = true;
          }
          $d.stickySpeed = this.softTimer * (A.lockedSteerSpeed / 0.15);
          if (Ae.bike) {
            this.inputs.steer += $d.steerInput * e * this.softSteerFactor * $d.stickySpeed * 0.5;
          } else {
            this.inputs.steer += $d.steerInput * e * this.softSteerFactor * $d.stickySpeed;
          }
          if (this.inputs.steer > 0) {
            this.inputs.steer = Math.min($d.maxSteer, this.inputs.steer);
          } else {
            this.inputs.steer = Math.max(-$d.maxSteer, this.inputs.steer);
          }
          return;
        }
      }
      if (this.softStiff) {
        this.softStiff = false;
        this.softTimer = 0;
        this.softStartPoint = Ae.steer;
      }
      if ($d.steerInput != 0) {
        if (!this.softTurning || this.softTurningDir != $d.steerInput) {
          this.softTimer = 0;
          this.softStartPoint = Ae.steer;
          this.softInterval = this.softTurnInterval / (Math.abs($d.steerTarget - Ae.steer) / $d.maxSteer) / A.steerSpeed;
          if (Ae.bike && Math.abs($d.steerTarget - Ae.steer) > $d.maxSteer) {
            this.softInterval *= 1 - Ae.speedLerp / 2;
          }
          this.softTurning = true;
          this.softTurningDir = $d.steerInput < 0 ? -1 : 1;
        }
      } else if (this.softTurning) {
        this.softTurning = false;
        if (Ae.bike) {
          this.softInterval = this.softTurnInterval * Math.abs(Ae.steer / ($d.maxSteer * A.recenterSpeed));
        } else {
          this.softInterval = this.softSlipB * this.softTurnInterval * Math.abs(Ae.steer / ($d.maxSteer * A.recenterSpeed));
        }
        this.softTimer = 0;
        this.softStartPoint = Ae.steer;
        this.softTurningDir = 0;
      }
      this.softTimer += e / this.softSteerTimeFactor;
      this.softLerp = Math.min(1, this.softTimer / this.softInterval);
      this.softLerp = this.halfLerp(this.softLerp);
      this.softSteerOutput = this.softStartPoint * (1 - this.softLerp) + $d.steerTarget * this.softLerp;
      this.inputs.steer = this.softSteerOutput;
    }
    smoothControllerSteer(e) {
      $d.contSteer = Y.controllerSignal.Left - Y.controllerSignal.Right;
      $d.steerLimiter = 1 - Ae.speedLerp * $l.steerSpeedFactor * $d.slipFactor;
      if (D.value == 1) {
        $d.maxSteer = Ae.metrics.maxSteer * $d.steerLimiter * m.steerRange;
        $d.contSmoothing = 1 - m.steerSmoothing;
        $d.a = 0.02 + $d.contSmoothing * $d.contSmoothing * $d.contSmoothing * 0.98;
        let e = $d.contSteer * m.linearity + $d.contSteer * $d.contSteer * (1 - m.linearity);
        if ($d.contSteer < 0) {
          e = $d.contSteer * m.linearity - $d.contSteer * $d.contSteer * (1 - m.linearity);
        }
        $d.contSteer = e * $d.maxSteer;
      } else {
        $d.maxSteer = Ae.metrics.maxSteer * $d.steerLimiter * P.steerRange;
        $d.contSmoothing = 1 - P.steerSmoothing;
        $d.a = 0.02 + $d.contSmoothing * $d.contSmoothing * $d.contSmoothing * 0.98;
        let e = $d.contSteer * P.linearity + $d.contSteer * $d.contSteer * (1 - P.linearity);
        if ($d.contSteer < 0) {
          e = $d.contSteer * P.linearity - $d.contSteer * $d.contSteer * (1 - P.linearity);
        }
        $d.contSteer = e * $d.maxSteer;
      }
      $d.a = Math.min(1, $d.a);
      $d.nextSteer = this.inputs.controllerSteer * (1 - $d.a) + $d.contSteer * $d.a;
      this.inputs.controllerSteer = $d.nextSteer;
    }
    smoothKeySteerQuick(e) {
      $d.slipFactor = 1;
      if (Ae.slip > 0 && !Y.signal.StickySteer) {
        $d.slipFactor = Math.max(0.5, (1 - Ae.slip) * (1 - Ae.slip));
      }
      $d.steerLimiter = 1 - Ae.speedLerp * $l.steerSpeedFactor * $d.slipFactor;
      $d.maxSteer = Ae.metrics.maxSteer * $d.steerLimiter;
      if (Y.signal.StickySteer) {
        $d.steerInput = Y.signal.Left - Y.signal.Right;
        if ($d.steerInput == 0) {
          Y.signal.Left = 0;
          Y.signal.Right = 0;
          this.stickyTurning = false;
          return;
        } else {
          $d.stickySpeed = 0;
          if (this.stickyTurning) {
            if (this.stickyTimer < 0.15) {
              this.stickyTimer += e;
              if (this.stickyTimer > 0.15) {
                this.stickyTimer = 0.15;
              }
            }
          } else {
            this.stickyTimer = e;
            this.stickyTurning = true;
          }
          $d.stickySpeed = this.stickyTimer * (A.lockedSteerSpeed / 0.15);
          if (Ae.bike) {
            this.inputs.steer += $d.steerInput * e * this.softSteerFactor * $d.stickySpeed * 0.5;
          } else {
            this.inputs.steer += $d.steerInput * e * this.softSteerFactor * $d.stickySpeed;
          }
          if (this.inputs.steer > 0) {
            this.inputs.steer = Math.min($d.maxSteer, this.inputs.steer);
          } else {
            this.inputs.steer = Math.max(-$d.maxSteer, this.inputs.steer);
          }
          return;
        }
      }
      $d.steerInput = Y.signal.Left - Y.signal.Right;
      $d.steerDir = $d.steerInput < 0 ? -1 : 1;
      $d.steerTarget = $d.steerInput * $d.maxSteer;
      $d.steerTemper = Math.max(Ae.slip, $d.maxSteer - Math.abs(this.inputs.steer) / $d.maxSteer);
      if ($d.steerDir < 0 && this.inputs.steer > 0 || $d.steerDir > 0 && this.inputs.steer < 0) {
        $d.steerTemper = 1;
      }
      $d.a = e * 10 / Ae.metrics.steerInterval / $d.slipFactor * A.steerSpeed * $d.steerTemper;
      if ($d.steerInput == 0) {
        $d.a = e * 10 / Ae.metrics.steerInterval / $d.slipFactor * A.recenterSpeed;
      }
      $d.a = Math.min(1, $d.a);
      this.inputs.steer = this.inputs.steer * (1 - $d.a) + $d.steerTarget * $d.a;
    }
  };
  const tc = {};
  const ic = (e, t) => {
    if (isNaN(t)) {
      console.warn("Attempting to set nan config value for ", e);
    } else {
      window.localStorage.setItem(nc[e], t);
      ac[e] = t;
      for (let i of tc[e] || []) {
        i(t);
      }
    }
  };
  const sc = {
    UseAckermann: true,
    AudioLevel: 1,
    Units: 0
  };
  const nc = {};
  const ac = {
    UseAckermann: sc.UseAckermann,
    AudioLevel: sc.AudioLevel,
    Units: sc.Units
  };
  for (let ku in ac) {
    let e;
    nc[ku] = "config-" + ku;
    try {
      e = JSON.parse(window.localStorage.getItem(nc[ku]));
    } catch (Cu) {
      console.warn("JSON Parsing exception");
      console.warn(Cu);
      ic(ku, sc[ku]);
      e = sc[ku];
    }
    ac[ku] = e === null ? sc[ku] : e;
  }
  var oc = ac;
  new class {
    constructor() {
      this.setBound = this.set.bind(this);
      this.ls = window.localStorage;
      this.loadConfig();
    }
    loadConfig() {
      let e;
      for (let t in oc) {
        e = this.get(t);
        oc[t] = e == null ? sc[t] : e;
      }
    }
    get(e) {
      return JSON.parse(this.ls.getItem("config-" + e));
    }
    set(e, t) {
      console.log("Set config '" + e + "' to " + t);
      oc[e] = t;
      window.localStorage.setItem("config-" + e, t);
    }
  }();
  const rc = "no_prompt_fps";
  var hc = new class extends l {
    constructor(...e) {
      super(...e);
      this.default = false;
      this.value = false;
      this.disabled = window.localStorage.getItem(rc) != null || window.localStorage.getItem("analytics_didChangeQuality") != null || jh.value.viewLodIndex * jh.value.detailLodIndex == 0;
    }
    disable() {
      this.disabled = true;
      window.localStorage.setItem(rc, true);
    }
  }();
  var lc = new class {
    constructor() {
      this.domStats = {};
      this.active = false;
      this.initialised = false;
      this.showCamPos = false;
      this.updateBound = this.update.bind(this);
      w.addListener(V.Debug, this.toggleActive.bind(this));
      w.addListener(V.Debug2, () => {
        this.showCamPos = !this.showCamPos;
      });
    }
    setStats(e) {
      this.stats = e;
      document.body.appendChild(this.stats.dom);
      this.stats.dom.style.display = "none";
    }
    init() {
      this.dom = document.getElementById("ui-debug");
      this.domPos = document.getElementById("ui-debug-position");
      this.domFarCoords = document.getElementById("ui-debug-far-coords");
      this.domNode = document.getElementById("ui-debug-node");
      this.domTail = document.getElementById("ui-debug-midline-tail");
      for (let e in hn) {
        let t = document.createElement("div");
        t.className = "ui-debug-row";
        let i = document.createElement("div");
        i.className = "ui-debug-label";
        i.innerHTML = e + ":";
        t.appendChild(i);
        let s = document.createElement("div");
        s.className = "ui-debug-value";
        s.innerHTML = hn[e];
        t.appendChild(s);
        this.dom.appendChild(t);
        this.domStats[e] = s;
      }
      this.initialised = true;
    }
    toggleActive() {
      if (!this.initialised) {
        this.init();
      }
      if (this.stats) {
        this.active = !this.active;
        if (this.active) {
          oe.addListener(this.updateBound);
          this.dom.style.display = "flex";
          this.stats.dom.style.display = "block";
        } else {
          oe.removeListener(this.updateBound);
          this.dom.style.display = "none";
          this.stats.dom.style.display = "none";
        }
      }
    }
    update() {
      let e;
      let t;
      let i;
      if (this.showCamPos) {
        if (Xs.parent) {
          e = Xs.parent.position.x;
          t = Xs.parent.position.y;
          i = Xs.parent.position.z;
        } else {
          e = Xs.position.x;
          t = Xs.position.y;
          i = Xs.position.z;
        }
      } else {
        e = Ae.position.x;
        t = Ae.position.y;
        i = Ae.position.z;
      }
      this.domPos.innerHTML = Math.floor(e) + "x " + Math.floor(t) + "y " + Math.floor(i) + "z";
      let s;
      let n;
      let a = e / Mt;
      let o = i / Mt;
      s = Math.floor((a - Math.floor(a)) * Dt);
      n = Math.floor((o - Math.floor(o)) * Dt);
      a = Math.floor(a);
      o = Math.floor(o);
      this.domFarCoords.innerHTML = s + ", " + n + " @ " + a + ", " + o;
      this.domNode.innerHTML = si.vehicleNode.i;
      this.domTail.innerHTML = si.tail.i;
      for (let r in this.domStats) {
        this.domStats[r].innerHTML = hn[r];
      }
    }
  }();
  var dc = class {
    constructor(e, t, i, s) {
      this.screenSize = new r.V();
      this.renderScale = 1;
      this.onError = () => {};
      this.onLoadProgress = () => {};
      this.loadStages = [];
      this.isCineCam = false;
      this.loadLoopBound = this.loadLoop.bind(this);
      this.maxLoadLoops = 1000;
      this.loadLoopCount = 0;
      this.loadInactivityTimer = 0;
      this.prevLoadProg = 0;
      this.fineLoadProgress = 0;
      this.initialised = false;
      this.midlineDidReset = true;
      this.onLoadedBound = this.onLoaded.bind(this);
      this.firstFrame = true;
      this.basicPromptInterval = null;
      this.onAudioInitBound = this.onAudioInit.bind(this);
      this.onTickerStateBound = this.onTickerState.bind(this);
      this.lights = {};
      this.fpsTracker = 0;
      this.statsTimer = 0;
      this.updateBound = this.update.bind(this);
      this.physDT = 0;
      this.maxPhysDT = 0.02;
      this.minPhysDT = 0.001;
      this.checkNoGPU = 0;
      this.lowFPSWaiter = 0;
      this.canvas = e;
      this.onError = i;
      this.onLoadProgress = s;
      this.stats = new h.a();
      this.stats.dom.style.left = "";
      this.stats.dom.style.right = "0";
      this.pauseDom = document.getElementById("game-paused");
      this.initScene(e);
      oe.addStateListener(this.onTickerStateBound);
      w.init(t, e);
      w.addListener(V.NodeDebug, () => console.log(si.vehicleNode));
      Y.addListener("Mute", () => {
        xe.toggleMute();
      });
      Y.addListener("ToggleCinecam", () => this.toggleCamera());
      Y.addListener("NextScene", () => {
        zl.nextSkin();
      });
      Y.addListener("PrevScene", () => {
        zl.prevSkin();
      });
      jh.addListener("seed", () => {
        el.recordSeed(jh.value.seed);
        this.regenerateAll();
      });
      jh.addListener("sceneName", () => {
        this.regenerateAll();
      });
      jh.addListener("topography", () => {
        this.regenerateTopography();
      });
      jh.addListener("viewLodIndex", () => {
        this.regenerateViewDist();
      });
      jh.addListener("detailLodIndex", this.regenerateDetail.bind(this));
      jh.addListener("renderScale", e => {
        this.renderScale = Mh[e];
        el.sendUpdate("renderScale", e);
        this.setSize(this.screenSize.x, this.screenSize.y);
      });
      this.renderScale = Mh[jh.value.renderScale];
      w.lockKeys();
      Ae.addListener(we, this.onVehicleChanged.bind(this));
      this.generate();
    }
    pregenerate() {
      d.set(true);
      WR_reset();
      el.sendUpdate("sceneConfigChange", {
        ...jh.value,
        initNode: jh.initialNode,
        accumProg: jh.accumulatedProgress
      });
      jh.loadProgress();
      w.lockKeys();
      this.vehicleController.suspend();
      oe.removeListener(this.updateBound);
      this.midlineDidReset = true;
      this.loadProgress = 0;
      this.loadStages.length = 0;
      this.onLoadProgress(0);
    }
    regenerateAll() {
      this.pregenerate();
      this.scene.fog = gt();
      this.generate();
    }
    regenerateSeed() {}
    regenerateTopography() {
      this.pregenerate();
      this.loadStages.push({
        name: "topography",
        setup: zl.topographyLoaderInit,
        loader: zl.topographyLoader,
        portion: 0.25,
        frameIterations: 50
      });
      this.loadStages.push({
        name: "scene",
        setup: zl.sceneLoaderInit,
        loader: zl.sceneLoader,
        portion: 0.1,
        frameIterations: 1
      });
      this.loadStages.push({
        name: "farGrid",
        setup: zl.farGridReset,
        loader: zl.farGridLoader,
        portion: 0.35,
        frameIterations: 10
      });
      this.loadStages.push({
        name: "nearGrid",
        setup: zl.nearGridReset,
        loader: zl.nearGridLoader,
        portion: 0.28,
        frameIterations: 10
      });
      this.loadStages.push({
        name: "finalise",
        setup: () => {},
        loader: zl.postGridLoader,
        portion: 0.02,
        frameIterations: 10
      });
      this.loadStage = this.loadStages[0];
      this.loadStage.setup();
      oe.addListener(this.loadLoopBound);
    }
    regenerateViewDist() {
      zl.updateConfig();
      this.camController.updateViewDist();
      this.regenerateAll();
    }
    regenerateDetail() {
      zl.updateConfig();
      this.regenerateAll();
      let e = (jh.value.detailLodIndex + 1) * 512;
      It.shadow.mapSize.width = e;
      It.shadow.mapSize.height = e;
      It.shadow.map.dispose();
      It.shadow.map = null;
    }
    generate() {
      if (WR_defer(() => this.generate())) return;
      this.loadProgress = 0;
      this.midlineDidReset = true;
      this.loadStages.push({
        name: "topography",
        setup: zl.topographyLoaderInit,
        loader: zl.topographyLoader,
        portion: 0.25,
        frameIterations: 50
      });
      this.loadStages.push({
        name: "scene",
        setup: zl.sceneLoaderInit,
        loader: zl.sceneLoader,
        portion: 0.1,
        frameIterations: 1
      });
      this.loadStages.push({
        name: "farGrid",
        setup: zl.farGridLoaderInit,
        loader: zl.farGridLoader,
        portion: 0.35,
        frameIterations: 10
      });
      this.loadStages.push({
        name: "nearGrid",
        setup: zl.nearGridLoaderInit,
        loader: zl.nearGridLoader,
        portion: 0.28,
        frameIterations: 10
      });
      this.loadStages.push({
        name: "finalise",
        setup: () => {},
        loader: zl.postGridLoader,
        portion: 0.02,
        frameIterations: 10
      });
      this.loadStage = this.loadStages[0];
      this.loadStage.setup();
      oe.addListener(this.loadLoopBound);
    }
    loadLoop(e) {
      try {
        let t;
        let i = e * 1000;
        let s = Date.now() + i;
        this.fineLoadProgress = 0;
        t = 0;
        for (; t < this.maxLoadLoops && (this.fineLoadProgress = this.loadStage.loader(), !(this.fineLoadProgress >= 1) && !(Date.now() >= s)); t++);
        if (this.fineLoadProgress >= 1) {
          let e = this.loadStages.shift();
          this.loadProgress += e.portion;
          console.log("Loaded " + e.name + "...");
          if (this.loadStages.length == 0) {
            console.log("Loading complete");
            oe.removeListener(this.loadLoopBound);
            this.onLoaded();
            return;
          }
          this.loadStage = this.loadStages[0];
          this.loadStage.setup();
          this.fineLoadProgress = this.loadProgress;
          this.onLoadProgress(this.loadProgress);
        } else {
          this.fineLoadProgress = this.loadProgress + this.loadStages[0].portion * this.fineLoadProgress;
          this.onLoadProgress(this.fineLoadProgress);
        }
        if (this.prevLoadProg >= this.fineLoadProgress) {
          this.loadInactivityTimer += e;
          if (this.loadInactivityTimer > 3) {
            el.sendFeedback("LOAD ERROR: Stuck at progress " + this.loadStage.name + ", " + this.fineLoadProgress);
            if (!Gh.NewPlayer) {
              this.onError("LOAD ERROR: Stuck at progress " + this.loadStage.name + ", " + this.fineLoadProgress);
              oe.retire();
              return;
            }
            Ve(null, true);
          }
        } else {
          this.loadInactivityTimer = 0;
        }
        this.prevLoadProg = this.fineLoadProgress;
        this.loadLoopCount = 0;
        this.render();
        this.stats.update();
      } catch (Cu) {
        console.error(Cu);
        this.onError(Cu.stack.toString());
        el.sendFeedback("LOAD ERROR: " + Cu.stack.toString());
        oe.retire();
        return;
      }
    }
    onLoaded() {
      if (this.initialised) {
        this.vehicleController.reload(this.midlineDidReset);
        w.unlockKeys();
      } else {
        this.initVehicle();
        window.addEventListener("keydown", this.onAudioInitBound);
        window.addEventListener("mousedown", this.onAudioInitBound);
        lc.setStats(this.stats);
        hd.init();
        Y.initialise();
        this.initialised = true;
      }
      this.camController.updateViewDist();
      d.set(false);
      this.onLoadProgress(1);
      this.beginRender();
    }
    awaitVehicleMotion() {
      if (Ae.speed > 1) {
        gd.set(ld.None);
        clearInterval(this.basicPromptInterval);
      }
    }
    beginGame() {
      var e;
      var t;
      e = Rh;
      t = true;
      localStorage.setItem(e, t);
      if (gd.value !== ld.None) {
        this.basicPromptInterval = setInterval(this.awaitVehicleMotion.bind(this), 3000);
      }
      w.unlockKeys();
      this.canvas.focus();
      el.initialiseAnalytics();
    }
    resetVehicle() {
      this.vehicleController.resetToNode(si.vehicleNode);
    }
    onAudioInit() {
      xe.init();
      window.removeEventListener("keydown", this.onAudioInitBound);
      window.removeEventListener("mousedown", this.onAudioInitBound);
    }
    onTickerState(e) {
      this.pauseDom.style.display = e ? "block" : "none";
    }
    initRenderer(e = true, t = true) {
      this.renderer = new r.X({
        canvas: this.canvas,
        antialias: e,
        powerPreference: "high-performance",
        stencil: false,
        logarithmicDepthBuffer: t
      });
      console.log("Device pixel ratio: ", window.devicePixelRatio);
      this.renderer.setPixelRatio(Math.min(1, window.devicePixelRatio));
      this.renderer.setClearColor(16777215, 1);
      console.log("Antialias, logdepth ", e, t);
      this.renderer.shadowMap.enabled = true;
    }
    initScene(e) {
      this.scene = tl;
      this.scene.background = St;
      this.scene.fog = gt();
      this.renderer = new r.X({
        canvas: this.canvas,
        antialias: jh.value.antialias,
        powerPreference: "high-performance",
        stencil: false,
        logarithmicDepthBuffer: false
      });
      console.log("Device pixel ratio: ", window.devicePixelRatio);
      this.renderer.setPixelRatio(Math.min(1, window.devicePixelRatio));
      this.renderer.setClearColor(16777215, 1);
      this.renderer.shadowMap.enabled = true;
      this.lights.ambient = At;
      this.scene.add(this.lights.ambient);
      let t = yt;
      t.position.set(0, 1, 0);
      this.lights.hemi = t;
      this.scene.add(this.lights.hemi);
      let i = It;
      i.position.set(0, 10, 0);
      i.castShadow = true;
      i.shadow.radius = 2;
      i.shadow.camera.left = -4;
      i.shadow.camera.right = 4;
      i.shadow.camera.top = 4;
      i.shadow.camera.bottom = -4;
      i.shadow.camera.updateProjectionMatrix();
      let s = (jh.value.detailLodIndex + 1) * 512;
      i.shadow.mapSize.width = s;
      i.shadow.mapSize.height = s;
      i.shadow.camera.near = 0.5;
      i.shadow.camera.far = 300;
      i.target = Ae;
      this.lights.dir = i;
      this.scene.add(this.lights.dir);
      this.toggleCamera();
      this.scene.add(zl.container);
      this.scene.add(Ae);
      this.setSize(e.offsetWidth, e.offsetHeight);
      this.render();
    }
    toggleCamera() {
      if (this.camController) {
        this.camController.destroy();
        if (this.camController.camContainer) {
          this.scene.remove(this.camController.camContainer);
        }
        this.isCineCam = !this.isCineCam;
        this.vehicleController.inputDisabled = this.isCineCam;
      }
      if (this.isCineCam) {
        this.camController = new Wl(this.onViewChange.bind(this), this.canvas);
        this.scene.add(this.camController.camContainer);
      } else {
        this.camController = new Tl(this.onViewChange.bind(this));
      }
    }
    initVehicle() {
      this.vehicleController = new ec();
      this.onVehicleChanged();
    }
    onVehicleChanged() {
      let e = this.lights.dir.shadow.camera;
      let t = Ae.metrics.shadowMapSize;
      e.left = -t;
      e.right = t;
      e.top = t;
      e.bottom = -t;
      e.updateProjectionMatrix();
    }
    destroy() {
      this.camController.destroy();
      this.vehicleController.destroy();
      this.bikeController.destroy();
      oe.removeListener(this.updateBound);
      while (this.scene.children.length) {
        console.log("Removing scene children");
        this.scene.remove(this.scene.children[0]);
      }
      while (this.canvas.lastChild) {
        this.canvas.removeChild(this.canvas.lastChild);
      }
      this.renderer.clear();
    }
    render() {
      this.renderer.render(this.scene, this.camController.camera);
    }
    beginRender() {
      if (!Ae.headlights) {
        Ae.setHeadlights(true);
        Ae.lightsContainer.position.y -= 100;
        this.update(oe.dT, oe.appTime);
        Ae.setHeadlights(false);
        Ae.lightsContainer.position.y += 100;
      }
      oe.addListener(this.updateBound);
    }
    update(e, t) {
      if (!ne.disabled) {
        if (t < 20 && e > 0.07) {
          this.checkNoGPU += 1;
          if (this.checkNoGPU > 10) {
            ne.disable();
          }
        } else if (this.checkNoGPU > 0) {
          this.checkNoGPU -= 1;
        }
      }
      try {
        this.physDT += e;
        Y.update(e);
        if (this.physDT > this.maxPhysDT) {
          this.vehicleController.update(this.maxPhysDT, t);
          this.physDT -= this.maxPhysDT;
          while (this.physDT > this.maxPhysDT) {
            this.vehicleController.update(this.maxPhysDT, t);
            this.physDT -= this.maxPhysDT;
          }
        }
        if (this.physDT > this.minPhysDT) {
          this.vehicleController.update(this.physDT);
          this.physDT = 0;
        }
        this.camController.update(e);
        zl.update(e, t);
        trafficTick(e, this.vehicleController);
        WR_tick(e);
      } catch (Cu) {
        console.error(Cu);
        this.onError(Cu.stack.toString());
        el.sendFeedback("UPDATE ERROR IN " + Cu.cause + ": " + Cu.stack.toString());
        oe.retire();
        return;
      }
      this.render();
      this.stats.update();
      hn["draw-calls"] = this.renderer.info.render.calls;
      this.fpsTracker++;
      this.statsTimer += e;
      if (this.statsTimer >= 5) {
        this.updateStats();
      }
    }
    updateStats() {
      this.curFPS = this.fpsTracker / this.statsTimer;
      this.fpsTracker = 0;
      this.statsTimer = 0;
      if (this.lowFPSWaiter > 3 && this.curFPS < 45 && this.curFPS > 15 && !hc.disabled) {
        hc.set(true);
        hc.disable();
      }
      this.lowFPSWaiter++;
      el.sendUpdate("stats", {
        fps: this.curFPS,
        drawCalls: this.renderer.info.render.calls,
        playTime: oe.playTime * 1000
      });
    }
    onViewChange() {}
    setSize(e, t) {
      this.screenSize.set(e, t);
      this.renderer.setSize(e * this.renderScale, t * this.renderScale);
      this.camController.setSize(e, t);
      w.setSize(e, t);
      this.render();
    }
  };
  i(17);
  var cc = i.p + "static/media/warning.2f7f711f.svg";
  var pc = i.p + "static/media/u_turn.38a08a9e.svg";
  var uc = i.p + "static/media/arrow_up.fdd3dd06.svg";
  i(48);
  var gc = i.p + "static/media/no_mobile_1.959d982f.svg";
  i.p;
  var vc = i(0);
  const Ic = ({
    loadProgress: e,
    gameHasBegun: t,
    onBegin: i
  }) => Object(vc.jsx)("div", {
    id: "splash-loader",
    className: "splash-ready",
    onClick: e => {
      e.preventDefault();
      i();
    },
    children: t ? "return" : "begin"
  });
  const Sc = () => Object(vc.jsxs)("div", {
    className: "splash-notsupported",
    children: [Object(vc.jsx)("img", {
      className: "splash-notsupported-icon",
      src: gc,
      alt: ""
    }), Object(vc.jsx)("br", {}), "Apologies, this project is not yet properly supported on mobile devices. Mobile support is planned for a future release.", Object(vc.jsx)("br", {}), Object(vc.jsx)("br", {}), "If you're not on a mobile device, please disregard this message and click below to force a reload.", Object(vc.jsx)("br", {}), Object(vc.jsx)("br", {}), Object(vc.jsx)("div", {
      className: "splash-reload",
      onMouseDown: () => {
        window.localStorage.setItem("force-allow-mobile", true);
        window.location.reload();
      },
      children: "I have a keyboard"
    })]
  });
  var Mc = ({
    onClose: e,
    supported: t,
    gameHasBegun: i,
    loadProgress: n
  }) => Object(vc.jsxs)("div", {
    id: "splash-container",
    children: [Object(vc.jsx)("div", {
      id: "home-bg"
    }), Object(vc.jsxs)("div", {
      id: "home",
      children: [t && Object(vc.jsxs)("div", {
        id: "splash-license",
        children: ["This work is licensed under a ", Object(vc.jsx)("a", {
          rel: "license",
          className: "splash-link",
          href: "http://creativecommons.org/licenses/by-nc-nd/4.0/",
          children: "CC BY-NC-ND 4.0 International License"
        }), Object(vc.jsx)("br", {}), "Map data \u00a9 ", Object(vc.jsx)("a", {
          className: "splash-link",
          href: "https://www.openstreetmap.org/copyright",
          target: "_blank",
          rel: "noopener noreferrer",
          children: "OpenStreetMap contributors"
        }), " (ODbL)"]
      }), t ? Object(vc.jsx)(Ic, {
        loadProgress: n,
        gameHasBegun: i,
        onBegin: e
      }) : Object(vc.jsx)(Sc, {})]
    }), Object(vc.jsxs)("div", {
      id: "about",
      children: [Object(vc.jsxs)("div", {
        id: "about-wrapper",
        children: [Object(vc.jsx)("div", {
          className: "about-content",
          style: {
            marginBottom: "80px"
          },
          children: Object(vc.jsxs)("div", {
            className: "splash-about",
            children: "Prompt Drive is a web driving simulator for in-cabin AI agents research"
          })
        }), Object(vc.jsx)("div", {
          className: "splash-topo-divider",
          children: Object(vc.jsx)("div", {
            className: "splash-topo-header",
            children: "Attributions"
          })
        }), Object(vc.jsx)("div", {
          className: "about-content",
          children: Object(vc.jsxs)("div", {
            className: "splash-about-text",
            children: ["Driving Engine - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "#",
              children: "Prompt Drive"
            }), Object(vc.jsx)("br", {}), "Rendering library - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://threejs.org/",
              children: "three.js"
            }), Object(vc.jsx)("br", {}), "Map data - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://www.openstreetmap.org/copyright",
              target: "_blank",
              rel: "noopener noreferrer",
              children: "\u00a9 OpenStreetMap contributors (ODbL)"
            }), Object(vc.jsx)("br", {}), "Off-world textures - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://mars.nasa.gov/mars2020/multimedia/raw-images/",
              children: "Nasa Perseverance"
            }), Object(vc.jsx)("br", {}), "Brake audio - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/Hencocor/sounds/407406/",
              children: "Hencocor on freesound.org"
            }), Object(vc.jsx)("br", {}), "Ambient audio - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/InspectorJ/sounds/401543/",
              children: "InspectorJ on freesound.org"
            }), Object(vc.jsx)("br", {}), "Tyre audio - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/fractanimal/sounds/614627/",
              children: "fractanimal on freesound.org"
            }), Object(vc.jsx)("br", {}), "Gravel audio - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/seth-m/sounds/341069/",
              children: "seth-m on freesound.org"
            }), Object(vc.jsx)("br", {}), "Boost audio - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/YleArkisto/sounds/342892/",
              children: "YleArkisto on freesound.org"
            }), Object(vc.jsx)("br", {}), "Suspension audio - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/ingudios/sounds/119468/",
              children: "ingudios on freesound.org"
            }), Object(vc.jsx)("br", {}), "Collision sounds - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/jakobthiesen/sounds/174836/",
              children: "jakobthiesen on freesound.org"
            }), Object(vc.jsx)("br", {}), "Collision sounds - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/jakobthiesen/sounds/174837/",
              children: "jakobthiesen on freesound.org"
            }), Object(vc.jsx)("br", {}), "Collision sounds - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/SubwaySandwitch420/sounds/538947/",
              children: "SubwaySandwitch420 on freesound.org"
            }), Object(vc.jsx)("br", {}), "Barrier scrape sound - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/eyenorth/sounds/464846/",
              children: "eyenorth on freesound.org"
            }), Object(vc.jsx)("br", {}), "Misc sound effects - ", Object(vc.jsx)("a", {
              className: "about-link",
              href: "https://freesound.org/people/HECKFRICKER/sounds/625312/",
              children: "HECKFRICKER on freesound.org"
            }), Object(vc.jsx)("br", {})]
          })
        })]
      })]
    })]
  });
  i(50);
  var Dc = i.p + "static/media/lock_open.2037b97e.svg";
  var Cc = i.p + "static/media/lock_closed.2c30efba.svg";
  var kc = i.p + "static/media/refresh.56c65653.svg";
  var Nc = i.p + "static/media/handbrake.9ce9ad46.svg";
  const jc = ["mph", "kmph"];
  const zc = ["miles", "km"];
  const Oc = [0.44704, 0.277778];
  const Lc = [Oc[0] * 60, Oc[1] * 100];
  const Rc = ({
    conversion: e,
    cruiseDefault: t
  }) => {
    const [i, n] = Object(s.useState)(Vl.value.enabled);
    const [a, o] = Object(s.useState)(Vl.value.speed);
    const [r, h] = Object(s.useState)(Vl.value.control);
    const [l, d] = Object(s.useState)(false);
    const [c, p] = Object(s.useState)(false);
    Object(s.useEffect)(() => {
      Vl.addListener("control", h);
      Vl.addListener("enabled", n);
      Vl.addListener("speed", o);
      return () => {
        Vl.removeListener("control", h);
        Vl.removeListener("enabled", n);
        Vl.removeListener("speed", h);
      };
    }, [h, n, o]);
    return Object(vc.jsxs)("div", {
      id: "ui-cruise-controls",
      onMouseEnter: () => d(true),
      onMouseLeave: () => d(false),
      children: [Object(vc.jsx)("img", {
        id: "ui-cruise-toggle",
        title: "Toggle speed control",
        alt: "",
        src: i ? Cc : Dc,
        onMouseDown: () => {
          Vl.set("enabled", !i);
        },
        onMouseEnter: () => p(true),
        onMouseLeave: () => p(false)
      }), i && Object(vc.jsxs)("div", {
        id: "ui-cruise-select",
        children: [Object(vc.jsx)("div", {
          className: "ui-cruise-arrow",
          onMouseDown: () => {
            Vl.inc5();
          },
          children: "▴"
        }), Object(vc.jsx)("div", {
          id: "ui-cruise-value",
          children: Math.round(a / e)
        }), Object(vc.jsx)("div", {
          className: "ui-cruise-arrow",
          onMouseDown: () => {
            Vl.dec5();
          },
          children: "▾"
        })]
      }), i && l && Object(vc.jsxs)("div", {
        style: {
          marginLeft: "2vh"
        },
        id: "ui-cruise-select",
        children: [Object(vc.jsx)("div", {
          className: "ui-cruise-arrow",
          onMouseDown: () => {
            Vl.toggleMode();
          },
          children: "▴"
        }), Object(vc.jsx)("div", {
          id: "ui-cruise-style",
          title: r == Ql ? "automatically maintains a cruise speed" : "limits your max speed",
          children: r == Ql ? "cruise" : "limit"
        }), Object(vc.jsx)("div", {
          className: "ui-cruise-arrow",
          onMouseDown: () => {
            Vl.toggleMode();
          },
          children: "▾"
        })]
      }), a == null && c && Object(vc.jsx)("div", {
        id: "ui-cruise-label",
        children: "speed control"
      })]
    });
  };
  var Tc = () => {
    const [e, t] = Object(s.useState)(ie.Units);
    const [i, n] = Object(s.useState)(false);
    const [a, o] = Object(s.useState)(false);
    const [r, h] = Object(s.useState)(false);
    Object(s.useEffect)(() => {
      ie.addListener(q.Units, t);
      return () => {
        ie.removeListener(q.Units, t);
      };
    }, [t]);
    Object(s.useEffect)(() => {
      Y.addListener("ToggleHandbrake", h);
      return () => {
        Y.removeListener("ToggleHandbrake", h);
      };
    }, [h]);
    return Object(vc.jsxs)("div", {
      id: "main-stats",
      children: [r && Object(vc.jsx)("img", {
        id: "ui-handbrake",
        src: Nc,
        alt: "",
        title: "Handbrake Engaged"
      }), Object(vc.jsxs)("div", {
        id: "ui-dist",
        className: "ui-stat",
        children: [Object(vc.jsx)("span", {
          id: "ui-dist-val",
          className: "ui-stat-val",
          children: "0"
        }), Object(vc.jsx)("div", {
          className: "ui-stat-unit",
          onMouseDown: () => ie.set(q.Units, (e + 1) % 2),
          children: zc[e]
        }), Object(vc.jsxs)("div", {
          id: "ui-dist-reset",
          children: [Object(vc.jsx)("img", {
            id: "ui-dist-reset-icon",
            alt: "",
            src: kc,
            onMouseEnter: () => n(true),
            onMouseLeave: () => {
              n(false);
              o(false);
            },
            onClick: () => {
              if (a) {
                jh.revertProgress();
                window.localStorage.setItem("reloading", true);
                window.location.reload();
              } else {
                o(true);
              }
            }
          }), a && Object(vc.jsx)("div", {
            id: "ui-dist-reset-warning",
            children: "Click again to confirm..."
          }), i && !a && Object(vc.jsx)("div", {
            id: "ui-dist-reset-warning",
            children: "Reset distance (page will reload)"
          })]
        })]
      }), Object(vc.jsx)("div", {
        className: "ui-stat-spacer"
      }), Object(vc.jsxs)("div", {
        id: "ui-speed",
        className: "ui-stat",
        children: [Object(vc.jsx)("span", {
          id: "ui-speed-val",
          className: "ui-stat-val",
          children: "0"
        }), Object(vc.jsx)("div", {
          className: "ui-stat-unit",
          onMouseDown: () => ie.set(q.Units, (e + 1) % 2),
          children: jc[e]
        }), Object(vc.jsx)(Rc, {
          conversion: Oc[e],
          cruiseDefault: Lc[e]
        })]
      })]
    });
  };
  i(22);
  i(18);
  var Pc = i.p + "static/media/controls.0048d852.svg";
  var Gc = i.p + "static/media/controls_mouse_icon.0ab0135a.svg";
  var Bc = i.p + "static/media/controls_controller.54e3c07e.svg";
  var Wc = i.p + "static/media/controls_camera.82fac4d7.svg";
  const Fc = ({
    value: e,
    meta: t,
    onSet: i
  }) => {
    return Object(vc.jsxs)("div", {
      className: "settings-input-bool",
      children: [Object(vc.jsx)("div", {
        className: e ? "settings-input-bool_option bool_selected" : "settings-input-bool_option",
        onMouseDown: () => i(true),
        children: t.labels?.[1] || "on"
      }), Object(vc.jsx)("div", {
        className: e ? "settings-input-bool_option" : "settings-input-bool_option bool_selected",
        onMouseDown: () => i(false),
        children: t.labels?.[0] || "off"
      })]
    });
  };
  const Ec = ({
    container: e,
    prop: t,
    meta: i,
    onSetProportion: n,
    dragging: a,
    setDragging: o
  }) => {
    const r = Object(s.useCallback)(t => {
      if (e.current) {
        let i = e.current.getBoundingClientRect();
        n(Math.min(Math.max(0, (t.clientX - i.left) / i.width), 1));
      }
      t.stopPropagation();
    }, [e, n]);
    const h = Object(s.useCallback)(() => {
      o(false);
    }, [o]);
    Object(s.useEffect)(() => {
      if (a) {
        window.addEventListener("mousemove", r);
        window.addEventListener("mouseup", h);
      } else {
        window.removeEventListener("mousemove", r);
        window.removeEventListener("mouseup", h);
      }
      return () => {
        window.removeEventListener("mousemove", r);
        window.removeEventListener("mouseup", h);
      };
    }, [r, h, a]);
    return Object(vc.jsx)("div", {
      className: "settings-input-range_handle",
      style: {
        left: t * 100 + "%"
      },
      onMouseDown: e => {
        r(e);
        o(true);
        e.stopPropagation();
      }
    });
  };
  const Zc = [Fc, ({
    value: e,
    meta: t,
    onSet: i
  }) => {
    const [n, a] = Object(s.useState)(false);
    return Object(vc.jsxs)("div", {
      className: "settings-input-enum",
      onMouseEnter: () => a(true),
      onMouseLeave: () => a(false),
      children: [t.labels[e], Object(vc.jsx)("div", {
        className: "settings-input-enum_arrow",
        children: "▾"
      }), n && Object(vc.jsx)("div", {
        className: "settings-input-enum_options",
        children: t.labels.map((e, t) => Object(vc.jsx)("div", {
          className: "settings-input-enum_option",
          onMouseDown: () => i(t),
          children: e
        }, e + t))
      })]
    });
  }, Fc, Fc, Fc, ({
    value: e,
    meta: t,
    onSet: i
  }) => {
    const [n, a] = Object(s.useState)(false);
    const o = Object(s.useRef)(null);
    const r = Object(s.useCallback)(e => {
      i(t.min + e * (t.max - t.min));
    }, [t, i]);
    let h = (e - t.min) / (t.max - t.min);
    return Object(vc.jsxs)("div", {
      className: "settings-input-range",
      children: [Object(vc.jsx)("div", {
        className: "settings-input-range_value",
        children: t.precision == 0 ? Math.round(e) : e.toFixed(t.precision || 1)
      }), Object(vc.jsx)("div", {
        ref: o,
        className: "settings-input-range_bar",
        onMouseDown: e => {
          let t = e.target.getBoundingClientRect();
          r((e.clientX - t.left) / t.width);
          a(true);
          e.stopPropagation();
          e.preventDefault();
        },
        children: Object(vc.jsx)(Ec, {
          container: o,
          prop: h,
          meta: t,
          onSetProportion: r,
          dragging: n,
          setDragging: a
        })
      })]
    });
  }];
  const Hc = ["Left Click", "Middle Click", "Right Click"];
  const Qc = {
    StickySteer: "Steer lock (hold)",
    NextScene: "Next scene",
    PrevScene: "Previous scene",
    CameraMode: "Change camera view",
    ToggleHandbrake: "Toggle handbrake",
    ToggleUI: "Toggle UI",
    ToggleCinecam: "Toggle free cam",
    ToggleDebug: "Toggle debug overlay",
    DoubleSpeed: "Double Speed (hold)",
    ResetCamera: "Reset Camera to Vehicle",
    MatchSpeed: "Lock to vehicle speed (toggle)",
    ToggleSpeedControl: "Toggle cruise control",
    IncSpeedControl: "Increase cruise speed",
    DecSpeedControl: "Decrease cruise speed"
  };
  const Yc = ({
    ico: e,
    selected: t,
    onMouseDown: i
  }) => Object(vc.jsx)("div", {
    className: t ? "settings-sidebar_option option-selected" : "settings-sidebar_option",
    onMouseDown: i,
    children: Object(vc.jsx)("img", {
      className: "settings-sidebar_option-icon",
      src: e,
      alt: ""
    })
  });
  const Vc = ({
    settings: e,
    meta: t,
    isCinecam: i
  }) => {
    let s = Object.keys(e.value);
    let n = Object.keys($l.value);
    return Object(vc.jsxs)("div", {
      className: "settings-input-list",
      children: [s.map(i => Object(vc.jsx)(Uc, {
        settings: e,
        label: i,
        meta: t[i],
        onSet: t => e.set(i, t)
      }, "setting_" + i)), !i && Object(vc.jsxs)(vc.Fragment, {
        children: [Object(vc.jsx)("div", {
          className: "settings-input-row settings-input-list_section",
          children: "global settings"
        }), n.map(e => Object(vc.jsx)(Uc, {
          settings: $l,
          label: e,
          meta: _l[e],
          onSet: t => $l.set(e, t)
        }, "setting_" + e))]
      })]
    });
  };
  const Uc = ({
    settings: e,
    label: t,
    meta: i,
    onSet: n
  }) => {
    const [a, o] = Object(s.useState)(e.value[t]);
    Object(s.useEffect)(() => {
      e.addListener(t, o);
      return () => {
        e.removeListener(t, o);
      };
    }, [e, t, o]);
    const r = Zc[i.type];
    return Object(vc.jsxs)("div", {
      className: "settings-input-row",
      children: [Object(vc.jsx)("div", {
        className: i.desc ? "settings-input-label help" : "settings-input-label",
        title: i.desc || "",
        children: i.readable || t
      }), Object(vc.jsx)(r, {
        value: a,
        meta: i,
        onSet: n
      })]
    });
  };
  const Xc = ({
    map: e
  }) => {
    const t = e.value;
    const [i, n] = Object(s.useState)([]);
    Object(s.useEffect)(() => {
      let e;
      let i = [];
      for (let n in t) {
        var s;
        e = t[n];
        if (D.value == 0) {
          if (((s = e) === null || s === undefined ? undefined : s.indexOf("Key")) == 0) {
            e = e.slice(3);
          }
        } else if (D.value == 1) {
          e = e > 2 ? "Mouse btn " + e : Hc[e];
        }
        i.push([n, e]);
      }
      n(i);
    }, [t, n]);
    return Object(vc.jsxs)("div", {
      className: "settings-input-list",
      children: [i.map(e => Object(vc.jsx)(Jc, {
        label: [e[0]],
        signal: e[1],
        onRequestReset: () => {}
      }, e[0] + "_" + e[1])), Object(vc.jsx)("br", {}), Object(vc.jsx)("div", {
        className: "settings-input-list_section",
        children: "Other key bindings are as set in your Keyboard controls. Exit free cam to modify them."
      })]
    });
  };
  const Jc = ({
    label: e,
    signal: t,
    awaitingReset: i,
    onRequestReset: s,
    onClearInput: n,
    tickTime: a = null
  }) => {
    let o = a == null ? 0 : Y.controllerSignal[e] || 0;
    return Object(vc.jsxs)("div", {
      className: "settings-input-row",
      children: [Object(vc.jsx)("div", {
        className: "settings-input-label",
        children: Qc[e] || e
      }), n && Object(vc.jsx)("div", {
        className: "settings-input-signal-clear",
        onMouseDown: t => {
          t.stopPropagation();
          t.preventDefault();
          if (i) {
            s(false);
          } else {
            n(e);
          }
        },
        children: "x"
      }), i ? Object(vc.jsx)("div", {
        className: "settings-input-signal settings-input-signal-reset",
        onClick: e => {
          s(null);
        },
        children: D.value == 0 ? "press a key..." : D.value == 1 ? "click a button..." : "press a control..."
      }) : Object(vc.jsxs)("div", {
        className: "settings-input-signal",
        onClick: () => {
          s(e);
        },
        title: "Click to remap",
        children: [t, a !== null && Object(vc.jsx)("div", {
          className: "settings-input-signal-val",
          style: {
            width: o * 100 + "%"
          }
        })]
      })]
    });
  };
  const qc = [{
    map: b,
    settings: A,
    settingsMeta: y,
    mapPanel: ({
      map: e
    }) => {
      const [t, i] = Object(s.useState)(e.value);
      const [n, a] = Object(s.useState)([]);
      const [o, r] = Object(s.useState)(null);
      const h = Object(s.useCallback)(t => {
        e.set({
          ...e.value,
          [t]: null
        });
      }, [e]);
      const l = Object(s.useCallback)(t => {
        if (o != null) {
          for (let i in e.value) {
            if (e.value[i] == t.code) {
              e.value[i] = null;
            }
          }
          e.set({
            ...e.value,
            [o]: t.code
          });
          r(null);
        }
      }, [o, r, e]);
      Object(s.useEffect)(() => {
        i(e.value);
        e.addListener(i);
        return () => {
          e.removeListener(i);
        };
      }, [e, i]);
      Object(s.useEffect)(() => {
        if (o != null) {
          w.lockKeys();
          window.addEventListener("keydown", l);
        } else {
          w.unlockKeys();
          window.removeEventListener("keydown", l);
        }
        return () => {
          w.unlockKeys();
          window.removeEventListener("keydown", l);
        };
      }, [o, l]);
      Object(s.useEffect)(() => {
        let e;
        let i = [];
        for (let n in t) {
          var s;
          e = t[n];
          if (D.value == 0) {
            if (((s = e) === null || s === undefined ? undefined : s.indexOf("Key")) == 0) {
              e = e.slice(3);
            }
          } else if (D.value == 1) {
            e = e > 2 ? "Mouse btn " + e : Hc[e];
          }
          i.push([n, e]);
        }
        a(i);
      }, [t, a]);
      return Object(vc.jsx)("div", {
        className: "settings-input-list",
        children: n.map(e => Object(vc.jsx)(Jc, {
          label: [e[0]],
          signal: e[1],
          awaitingReset: e[0] == o,
          onRequestReset: e => {
            r(e);
          },
          onClearInput: h
        }, e[0] + "_" + e[1]))
      });
    }
  }, {
    map: g,
    settings: m,
    settingsMeta: x,
    mapPanel: ({
      map: e
    }) => {
      const [t, i] = Object(s.useState)(e.value);
      const [n, a] = Object(s.useState)([]);
      const [o, r] = Object(s.useState)(null);
      const h = Object(s.useCallback)(t => {
        e.set({
          ...e.value,
          [t]: null
        });
      }, [e]);
      const l = Object(s.useCallback)(t => {
        if (o != null) {
          e.set({
            ...e.value,
            [o]: t.button
          });
          r(null);
          t.preventDefault();
          t.stopPropagation();
        }
      }, [o, r, e]);
      Object(s.useEffect)(() => {
        i(e.value);
        e.addListener(i);
        return () => {
          e.removeListener(i);
        };
      }, [e, i]);
      Object(s.useEffect)(() => {
        if (o != null) {
          w.lockKeys();
          window.addEventListener("mousedown", l);
        } else {
          w.unlockKeys();
          window.removeEventListener("mousedown", l);
        }
        return () => {
          w.unlockKeys();
          window.removeEventListener("mousedown", l);
        };
      }, [o, l]);
      Object(s.useEffect)(() => {
        let e;
        let i = [];
        for (let s in t) {
          e = t[s];
          e = e > 2 ? "Mouse btn " + e : Hc[e];
          i.push([s, e]);
        }
        a(i);
      }, [t, a]);
      return Object(vc.jsx)("div", {
        className: "settings-input-list",
        children: n.map(e => Object(vc.jsx)(Jc, {
          label: [e[0]],
          signal: e[1],
          awaitingReset: e[0] == o,
          onRequestReset: e => {
            if (e !== null) {
              if (e == 0) {
                e = null;
              }
              r(e);
            }
          },
          onClearInput: h
        }, e[0] + "_" + e[1]))
      });
    }
  }, {
    map: T,
    settings: P,
    settingsMeta: G,
    mapPanel: ({
      map: e
    }) => {
      const [t, i] = Object(s.useState)(e.value);
      const [n, a] = Object(s.useState)([]);
      const [o, r] = Object(s.useState)(null);
      const [h, l] = Object(s.useState)(false);
      const [d, c] = Object(s.useState)(navigator.getGamepads()[0] != null);
      const [p, u] = Object(s.useState)(0);
      const g = Object(s.useCallback)(t => {
        e.set({
          ...e.value,
          [t]: null
        });
      }, [e]);
      const m = Object(s.useCallback)(() => {
        c(true);
      }, [c]);
      const x = Object(s.useCallback)(() => {
        c(false);
      }, [c]);
      Object(s.useEffect)(() => {
        window.addEventListener("gamepadconnected", m);
        window.addEventListener("gamepaddisconnected", x);
        return () => {
          window.removeEventListener("gamepadconnected", m);
          window.removeEventListener("gamepaddisconnected", x);
        };
      }, [m, x, c]);
      Object(s.useEffect)(() => {
        oe.addSlowListener(u);
        return () => {
          oe.removeSlowListener(u);
        };
      }, [u]);
      Object(s.useEffect)(() => {
        i(e.value);
        e.addListener(i);
        return () => {
          e.removeListener(i);
        };
      }, [e, i]);
      Object(s.useEffect)(() => {
        if (o != null) {
          Y.initGamepadRemap(() => r(null), o);
        } else {
          Y.cancelGamepadRemap();
        }
      }, [o, r]);
      Object(s.useEffect)(() => {
        let e;
        let i = [];
        for (let s in t) {
          e = "";
          if (t[s]) {
            if (t[s].type == z) {
              e = "Btn " + t[s].index;
            } else {
              e = "Axis " + t[s].index;
              if (t[s].sign > 0) {
                e += " (+)";
              } else {
                e += " (-)";
              }
            }
          }
          i.push([s, e]);
        }
        a(i);
      }, [t, a]);
      if (d) {
        return Object(vc.jsx)("div", {
          className: "settings-input-list",
          children: n.map(e => Object(vc.jsx)(Jc, {
            label: [e[0]],
            signal: e[1],
            awaitingReset: e[0] == o,
            onRequestReset: e => {
              r(e);
            },
            onClearInput: g,
            tickTime: p
          }, e[0] + "_" + e[1]))
        });
      } else {
        return Object(vc.jsxs)("div", {
          className: "settings-input-missing",
          children: ["No gamepad detected - check the connection then click below to re-attempt", Object(vc.jsx)("br", {}), Object(vc.jsx)("div", {
            className: "settings-input-missing-check",
            onClick: () => {
              l(false);
              if (navigator.getGamepads()[0] !== null) {
                c(true);
              } else {
                setTimeout(() => l(true), 150);
              }
            },
            children: "Try Again"
          }), h && Object(vc.jsx)("div", {
            className: "settings-input-missing-check-fail",
            children: "No gamepad found"
          })]
        });
      }
    }
  }];
  var Kc = ({
    onMouseEnter: e,
    onMouseLeave: t,
    onMouseDown: i
  }) => {
    const [n, a] = Object(s.useState)(D.value);
    const [o, r] = Object(s.useState)(j.value);
    const [h, l] = Object(s.useState)(0);
    const [d, c] = Object(s.useState)(false);
    Object(s.useEffect)(() => {
      j.addListener(r);
      return () => {
        j.removeListener(r);
      };
    }, [r]);
    Object(s.useEffect)(() => {
      D.addListener(a);
      return () => {
        D.removeListener(a);
      };
    }, [a]);
    let p = o ? Xc : qc[n].mapPanel;
    return Object(vc.jsxs)("div", {
      className: "settings-sidebar",
      onMouseEnter: e,
      onMouseLeave: t,
      onMouseDown: i,
      children: [o ? Object(vc.jsx)("div", {
        className: "settings-sidebar_options",
        children: Object(vc.jsx)(Yc, {
          ico: Wc,
          selected: n == 0,
          onMouseDown: () => {}
        })
      }) : Object(vc.jsxs)("div", {
        className: "settings-sidebar_options",
        children: [Object(vc.jsx)(Yc, {
          ico: Pc,
          selected: n == 0,
          onMouseDown: () => D.set(0)
        }), Object(vc.jsx)(Yc, {
          ico: Gc,
          selected: n == 1,
          onMouseDown: () => D.set(1)
        }), Object(vc.jsx)(Yc, {
          ico: Bc,
          selected: n == 2,
          onMouseDown: () => D.set(2)
        })]
      }), Object(vc.jsxs)("div", {
        className: "settings-sidebar_tabs",
        children: [Object(vc.jsx)("div", {
          className: "settings-sidebar_tab " + (h == 0 ? "option-selected" : ""),
          onMouseDown: () => l(0),
          children: "controls"
        }), Object(vc.jsx)("div", {
          className: "settings-sidebar_tab " + (h == 1 ? "option-selected" : ""),
          onMouseDown: () => l(1),
          children: "settings"
        })]
      }), Object(vc.jsx)("div", {
        className: "settings-sidebar_content",
        children: h == 0 ? Object(vc.jsx)(p, {
          map: o ? C : qc[n].map,
          isCinecam: o
        }) : Object(vc.jsx)(Vc, {
          settings: o ? k : qc[n].settings,
          meta: o ? N : qc[n].settingsMeta,
          isCinecam: o
        })
      }), o == 0 && Object(vc.jsx)("div", {
        className: "settings-sidebar_tab option-selected",
        style: {
          borderTop: "3px solid #111",
          borderBottom: "3px solid #111",
          color: "#888",
          fontWeight: d ? "1000" : ""
        },
        onClick: () => {
          if (d) {
            if (h == 0) {
              qc[n].map.reset();
            } else {
              qc[n].settings.reset();
            }
            c(false);
          } else {
            c(true);
          }
        },
        children: d ? "click again to confirm reset" : "reset all to default"
      })]
    });
  };
  const _c = {
    General: {
      state: ie,
      meta: ee,
      collapsed: false
    },
    Graphics: {
      state: jh,
      meta: kh,
      collapsed: false
    },
    Vehicle: {
      state: Fe,
      meta: Be,
      collapsed: false
    },
    Audio: {
      state: en,
      meta: _s,
      collapsed: true
    }
  };
  const $c = ({
    label: e,
    section: t,
    startCollapsed: i = false
  }) => {
    const [n, a] = Object(s.useState)(t.collapsed);
    let o = Object.keys(t.meta);
    return Object(vc.jsxs)(vc.Fragment, {
      children: [Object(vc.jsxs)("div", {
        className: "settings-input-row settings-input-list_section collapsible",
        onMouseDown: () => {
          t.collapsed = !n;
          a(!n);
        },
        children: [Object(vc.jsx)("div", {
          className: "collapsible-title",
          children: e
        }), Object(vc.jsx)("div", {
          className: "collapsible-cross",
          children: t.collapsed ? "+" : "-"
        })]
      }), !n && o.map((i, s) => Object(vc.jsx)(ep, {
        settings: t.state,
        label: i,
        meta: t.meta[i]
      }, e + "_" + s))]
    });
  };
  const ep = ({
    settings: e,
    label: t,
    meta: i
  }) => {
    const [n, a] = Object(s.useState)(e.value[t]);
    Object(s.useEffect)(() => {
      e.addListener(t, a);
      return () => {
        e.removeListener(t, a);
      };
    }, [e, t, a]);
    const o = Zc[i.type];
    return Object(vc.jsxs)("div", {
      className: "settings-input-row",
      children: [Object(vc.jsx)("div", {
        className: i.desc ? "settings-input-label help" : "settings-input-label",
        title: i.desc || "",
        children: i.readable || t
      }), Object(vc.jsx)(o, {
        value: n,
        meta: i,
        onSet: i.onSet
      })]
    });
  };
  var tp = ({
    onMouseEnter: e,
    onMouseLeave: t,
    onMouseDown: i
  }) => Object(vc.jsx)("div", {
    className: "settings-sidebar",
    onMouseEnter: e,
    onMouseLeave: t,
    onMouseDown: i,
    children: Object(vc.jsx)("div", {
      className: "settings-sidebar_content",
      children: Object(vc.jsxs)("div", {
        className: "settings-input-list",
        children: [Object(vc.jsx)($c, {
          label: "general",
          section: _c.General
        }), Object(vc.jsx)($c, {
          label: "graphics",
          section: _c.Graphics
        }), Object(vc.jsx)($c, {
          label: "vehicle",
          section: _c.Vehicle
        }), Object(vc.jsx)($c, {
          label: "audio",
          section: _c.Audio
        })]
      })
    })
  });
  var ip = i.p + "static/media/globe.0021026f.svg";
  var sp = i.p + "static/media/config.fa1e0797.svg";
  var np = i.p + "static/media/v_config_1.45a9fb9a.svg";
  var ap = i.p + "static/media/w_clear.e325f7bb.svg";
  var op = i.p + "static/media/w_sunset.6daecb38.svg";
  var rp = i.p + "static/media/w_sunrise.d42cfd8c.svg";
  var hp = i.p + "static/media/w_cloud.126a5129.svg";
  var lp = i.p + "static/media/w_night.c1e24675.svg";
  var dp = i.p + "static/media/cycle_timer.e67c5684.svg";
  var cp = i.p + "static/media/s_winter.a14698ea.svg";
  var pp = i.p + "static/media/s_spring.9771ab1e.svg";
  var up = i.p + "static/media/s_summer.eea0686a.svg";
  var gp = i.p + "static/media/s_autumn.76993205.svg";
  var mp = i.p + "static/media/mars.4b77b21a.svg";
  var xp = i.p + "static/media/s_moon.ef286549.svg";
  var vp = i.p + "static/media/venus.7fd51f92.svg";
  var wp = i.p + "static/media/panorama.568dc952.svg";
  i.p;
  var fp = i.p + "static/media/favicon_circle_white.eb1953e3.svg";
  i.p;
  i.p;
  i.p;
  var Ap = i.p + "static/media/loc_hills_lines.39f0c4cc.png";
  var yp = i.p + "static/media/loc_offworld.5e298b5e.png";
  i(51);
  var Ip = i.p + "static/media/vol_high.30de055e.svg";
  var Sp = i.p + "static/media/vol_off.11497865.svg";
  const Mp = ({
    container: e,
    level: t,
    setLevel: i,
    dragging: n,
    setDragging: a
  }) => {
    const o = Object(s.useCallback)(t => {
      if (e.current) {
        let s = e.current.getBoundingClientRect();
        i(Math.min(Math.max(0, (s.bottom - t.clientY) / s.height), 1));
      }
      t.stopPropagation();
    }, [e, i]);
    const r = Object(s.useCallback)(() => {
      a(false);
    }, [a]);
    Object(s.useEffect)(() => {
      if (n) {
        window.addEventListener("mousemove", o);
        window.addEventListener("mouseup", r);
      } else {
        window.removeEventListener("mousemove", o);
        window.removeEventListener("mouseup", r);
      }
      return () => {
        window.removeEventListener("mousemove", o);
        window.removeEventListener("mouseup", r);
      };
    }, [o, r, n]);
    return Object(vc.jsx)("div", {
      id: "slider-handle",
      style: {
        top: (1 - t) * 100 + "%"
      },
      onMouseDown: e => {
        o(e);
        a(true);
        e.stopPropagation();
      }
    });
  };
  var Dp = ({
    requestFocus: e
  }) => {
    const [t, i] = Object(s.useState)(ie.AudioLevel);
    const [n, a] = Object(s.useState)(t > 0);
    const [o, r] = Object(s.useState)(0.5);
    const [h, l] = Object(s.useState)(false);
    const d = Object(s.useRef)(null);
    Object(s.useEffect)(() => {
      a(t <= 0);
    }, [a, t]);
    Object(s.useEffect)(() => {
      ie.set(q.AudioLevel, t);
    }, [t]);
    Object(s.useEffect)(() => {
      ie.addListener(q.AudioLevel, i);
      return () => {
        ie.removeListener(q.AudioLevel, i);
      };
    }, [i]);
    return Object(vc.jsx)(Vp, {
      icon: n ? Sp : Ip,
      expanded: !!h,
      onMouseDown: e => {
        if (n) {
          i(o == 0 ? 0.5 : o);
        } else {
          r(t);
          i(0);
        }
        e.stopPropagation();
      },
      onExpanded: t => {
        if (t) {
          e();
        }
      },
      children: Object(vc.jsx)("div", {
        id: "slider-container",
        ref: d,
        children: Object(vc.jsx)("div", {
          id: "slider-line",
          onMouseDown: e => {
            let t = e.target.getBoundingClientRect();
            i((t.bottom - e.clientY) / t.height);
            l(true);
            e.stopPropagation();
          },
          children: Object(vc.jsx)(Mp, {
            level: t,
            setLevel: i,
            dragging: h,
            setDragging: l,
            container: d
          })
        })
      })
    });
  };
  const Cp = [Pc, Gc, Bc];
  const kp = {
    clearSnow: ap,
    clearSpring: ap,
    clearAutumn: ap,
    sunset: op,
    twilight: op,
    autumnSunset: op,
    winterSunset: op,
    autumnSunrise: rp,
    winterSunrise: rp,
    springSunrise: rp,
    sunrise: rp,
    clear: ap,
    rain: hp,
    autumnRain: hp,
    springRain: hp,
    snow: hp,
    mars: ap,
    venus: hp,
    night: lp,
    nightSnow: lp,
    marsRise: op,
    venusSet: op,
    moon: ap
  };
  const Np = {
    spring: pp,
    summer: up,
    autumn: gp,
    winter: cp,
    mars: mp,
    venus: vp,
    moon: xp
  };
  const jp = n.a.memo(({
    toggleSplash: e
  }) => Object(vc.jsx)(vc.Fragment, {
    children: Object(vc.jsxs)("div", {
      id: "menu-bar",
      onMouseEnter: () => {
        w.setMouseEnabled(false);
      },
      onMouseLeave: () => {
        w.setMouseEnabled(true);
      },
      children: [Object(vc.jsx)(zp, {}), Object(vc.jsx)(Fp, {
        toggleSplash: e
      })]
    })
  }));
  const zp = () => Object(vc.jsxs)("div", {
    id: "menu-bar-left",
    children: [Object(vc.jsx)(Op, {}), Object(vc.jsx)("div", {
      className: "menu-bar-vertical-divider"
    }), Object(vc.jsx)(Bp, {}), Object(vc.jsx)(Wp, {})]
  });
  const Op = () => {
    const [e, t] = Object(s.useState)(false);
    const [i, n] = Object(s.useState)(Ze);
    const [a, o] = Object(s.useState)(jh.value.sceneName);
    const [r, h] = Object(s.useState)(jh.value.topography);
    const [l, d] = Object(s.useState)(false);
    const [c, p] = Object(s.useState)(false);
    const [u, g] = Object(s.useState)(false);
    const [m, x] = Object(s.useState)(Ze);
    const [v, w] = Object(s.useState)(jh.value.sceneName);
    const [f, b] = Object(s.useState)(jh.value.topography);
    const [A, y] = Object(s.useState)(false);
    Object(s.useEffect)(() => {
      t(l || c || u);
    }, [t, l, c, u]);
    Object(s.useEffect)(() => {
      d(m !== i);
    }, [d, m, i]);
    Object(s.useEffect)(() => {
      p(v !== a);
    }, [p, v, a]);
    Object(s.useEffect)(() => {
      g(f !== r);
    }, [g, f, r]);
    return Object(vc.jsx)(vc.Fragment, {
      children: Object(vc.jsxs)("div", {
        className: "menu-item",
        tabIndex: -1,
        onMouseEnter: () => {
          y(true);
        },
        onMouseLeave: () => {
          y(false);
        },
        children: [Object(vc.jsx)(Tp, {
          src: ip
        }), A && Object(vc.jsxs)("div", {
          className: "menu-panel",
          children: [Object(vc.jsx)("div", {
            className: "menu-panel-row menu-panel-title",
            style: {
              color: c ? "#fff" : "",
              textShadow: c ? "0px 0px 5px #fff" : ""
            },
            children: "scene"
          }), Object(vc.jsx)(Rp, {
            options: ["HILLS"],
            bgs: [Ap],
            selectedIndex: Ih.indexOf(v),
            onSelectIndex: e => {
              if (e < 2) {
                w(Ih[e]);
              }
            }
          }), Object(vc.jsx)("div", {
            className: "menu-panel-row menu-panel-title",
            style: {
              color: u ? "#fff" : "",
              textShadow: u ? "0px 0px 5px #fff" : ""
            },
            children: "road complexity"
          }), Object(vc.jsx)(Rp, {
            options: ["STRAIGHT", "CASUAL", "EASY", "NORMAL", "HARD"],
            bgs: ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARgAAAA8CAYAAAC9xKUYAAAACXBIWXMAAAsTAAALEwEAmpwYAAAGkGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgOS4wLWMwMDAgNzkuMTcxYzI3ZiwgMjAyMi8wOC8xNi0xODowMjo0MyAgICAgICAgIj4gPHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj4gPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9IiIgeG1sbnM6eG1wPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvIiB4bWxuczp4bXBNTT0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL21tLyIgeG1sbnM6c3RFdnQ9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC9zVHlwZS9SZXNvdXJjZUV2ZW50IyIgeG1sbnM6ZGM9Imh0dHA6Ly9wdXJsLm9yZy9kYy9lbGVtZW50cy8xLjEvIiB4bWxuczpwaG90b3Nob3A9Imh0dHA6Ly9ucy5hZG9iZS5jb20vcGhvdG9zaG9wLzEuMC8iIHhtcDpDcmVhdG9yVG9vbD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIiB4bXA6Q3JlYXRlRGF0ZT0iMjAyMi0wNy0yMFQxODoyNjo1MCswMTowMCIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0xMi0xOVQxNzo0Mjo0MVoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTEyLTE5VDE3OjQyOjQxWiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDpjMWZkNWU2My03NDI2LWI3NGMtYTNjYy1mNDk2MDg2NGYxNGYiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDpkN2ZkMWIzMS1kMDBmLTBhNGUtYjBmMS01ZTFiNzU3MWNmYzYiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDpkN2RiZGM1Zi02OTcwLWYyNGQtOGVjYi1kY2U0NDQ1NWNmMTgiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIiBwaG90b3Nob3A6Q29sb3JNb2RlPSIzIj4gPHhtcE1NOkhpc3Rvcnk+IDxyZGY6U2VxPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0iY3JlYXRlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDpkN2RiZGM1Zi02OTcwLWYyNGQtOGVjYi1kY2U0NDQ1NWNmMTgiIHN0RXZ0OndoZW49IjIwMjItMDctMjBUMTg6MjY6NTArMDE6MDAiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6NWJlMDMwNDYtMmI1OS1kNzQ1LTkxNTItNGEyMzJjYjFiMjQ3IiBzdEV2dDp3aGVuPSIyMDIyLTA3LTIwVDE4OjI2OjUwKzAxOjAwIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPHJkZjpsaSBzdEV2dDphY3Rpb249InNhdmVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOmMxZmQ1ZTYzLTc0MjYtYjc0Yy1hM2NjLWY0OTYwODY0ZjE0ZiIgc3RFdnQ6d2hlbj0iMjAyMi0xMi0xOVQxNzo0Mjo0MVoiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCAyNC4wIChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8L3JkZjpTZXE+IDwveG1wTU06SGlzdG9yeT4gPC9yZGY6RGVzY3JpcHRpb24+IDwvcmRmOlJERj4gPC94OnhtcG1ldGE+IDw/eHBhY2tldCBlbmQ9InIiPz7yvX13AAAAwUlEQVR42u3asQ3AIAxEUZepqAn773lMYRSUV7wFztKvXEkKoIMRAIEBBAZAYACBAQQGQGAAgQEEBkBgAIEBBAZAYACBAQQGQGAAgQEEBkBgAIEBBAZAYACBAQQGQGCAKwIzADpUkgXQQWAAgQEEBkBggDOBmVzptYF7fl0leQA6eAYCfPICAgMgMIDAAAIDIDCAwAACAyAwgMAAAgMgMIDAAAIDIDCAwAACAyAwgMAAAgMgMIDAAAIDIDCAwAD/tQGalucfXEH8mwAAAABJRU5ErkJggg==", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARgAAAA8CAYAAAC9xKUYAAAACXBIWXMAAAsTAAALEwEAmpwYAAAGkGlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgOS4wLWMwMDAgNzkuMTcxYzI3ZiwgMjAyMi8wOC8xNi0xODowMjo0MyAgICAgICAgIj4gPHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj4gPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9IiIgeG1sbnM6eG1wPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvIiB4bWxuczp4bXBNTT0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL21tLyIgeG1sbnM6c3RFdnQ9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC9zVHlwZS9SZXNvdXJjZUV2ZW50IyIgeG1sbnM6ZGM9Imh0dHA6Ly9wdXJsLm9yZy9kYy9lbGVtZW50cy8xLjEvIiB4bWxuczpwaG90b3Nob3A9Imh0dHA6Ly9ucy5hZG9iZS5jb20vcGhvdG9zaG9wLzEuMC8iIHhtcDpDcmVhdG9yVG9vbD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIiB4bXA6Q3JlYXRlRGF0ZT0iMjAyMi0wNy0yMFQxODoyNjo1MCswMTowMCIgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyMi0xMi0xOVQxNzo0MjoyNFoiIHhtcDpNb2RpZnlEYXRlPSIyMDIyLTEyLTE5VDE3OjQyOjI0WiIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDozYWRjY2Y0OS1kNWYyLTBlNDYtOWM4NS02MDU4ZDJmM2Q3YTIiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDo3MjIyMDVhZS0wNmM4LTdlNGItYjBiNS02OTIyNmQ3YWM0NGEiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDpkN2RiZGM1Zi02OTcwLWYyNGQtOGVjYi1kY2U0NDQ1NWNmMTgiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIiBwaG90b3Nob3A6Q29sb3JNb2RlPSIzIj4gPHhtcE1NOkhpc3Rvcnk+IDxyZGY6U2VxPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0iY3JlYXRlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDpkN2RiZGM1Zi02OTcwLWYyNGQtOGVjYi1kY2U0NDQ1NWNmMTgiIHN0RXZ0OndoZW49IjIwMjItMDctMjBUMTg6MjY6NTArMDE6MDAiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6NWJlMDMwNDYtMmI1OS1kNzQ1LTkxNTItNGEyMzJjYjFiMjQ3IiBzdEV2dDp3aGVuPSIyMDIyLTA3LTIwVDE4OjI2OjUwKzAxOjAwIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPHJkZjpsaSBzdEV2dDphY3Rpb249InNhdmVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOjNhZGNjZjQ5LWQ1ZjItMGU0Ni05Yzg1LTYwNThkMmYzZDdhMiIgc3RFdnQ6d2hlbj0iMjAyMi0xMi0xOVQxNzo0MjoyNFoiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCAyNC4wIChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8L3JkZjpTZXE+IDwveG1wTU06SGlzdG9yeT4gPC9yZGY6RGVzY3JpcHRpb24+IDwvcmRmOlJERj4gPC94OnhtcG1ldGE+IDw/eHBhY2tldCBlbmQ9InIiPz59L7euAAAH30lEQVR42u2dyZqqMBCF9bazyKCA0O//nnU3J59pBCEhDIlnUasWaZPKn5pS2YjIJmD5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", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARgAAAA8CAYAAAC9xKUYAAAACXBIWXMAAAsTAAALEwEAmpwYAAAGymlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTA3LTIwVDE4OjI2OjUwKzAxOjAwIiB4bXA6TWV0YWRhdGFEYXRlPSIyMDIyLTA3LTIwVDIyOjI1OjI3KzAxOjAwIiB4bXA6TW9kaWZ5RGF0ZT0iMjAyMi0wNy0yMFQyMjoyNToyNyswMTowMCIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDpiMDMwZWJhNi0zM2ExLTczNGEtOWVmYS1mNWNiZTYxOGUwNmUiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDo1NWZiMTAyYi03OTQxLWIxNGQtYWMzYi1hOGQwN2QzNjRhOTkiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDpkN2RiZGM1Zi02OTcwLWYyNGQtOGVjYi1kY2U0NDQ1NWNmMTgiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIiBwaG90b3Nob3A6Q29sb3JNb2RlPSIzIiBwaG90b3Nob3A6SUNDUHJvZmlsZT0ic1JHQiBJRUM2MTk2Ni0yLjEiPiA8eG1wTU06SGlzdG9yeT4gPHJkZjpTZXE+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJjcmVhdGVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOmQ3ZGJkYzVmLTY5NzAtZjI0ZC04ZWNiLWRjZTQ0NDU1Y2YxOCIgc3RFdnQ6d2hlbj0iMjAyMi0wNy0yMFQxODoyNjo1MCswMTowMCIgc3RFdnQ6c29mdHdhcmVBZ2VudD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIi8+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJzYXZlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDo1YmUwMzA0Ni0yYjU5LWQ3NDUtOTE1Mi00YTIzMmNiMWIyNDciIHN0RXZ0OndoZW49IjIwMjItMDctMjBUMTg6MjY6NTArMDE6MDAiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6YjAzMGViYTYtMzNhMS03MzRhLTllZmEtZjVjYmU2MThlMDZlIiBzdEV2dDp3aGVuPSIyMDIyLTA3LTIwVDIyOjI1OjI3KzAxOjAwIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPC9yZGY6U2VxPiA8L3htcE1NOkhpc3Rvcnk+IDwvcmRmOkRlc2NyaXB0aW9uPiA8L3JkZjpSREY+IDwveDp4bXBtZXRhPiA8P3hwYWNrZXQgZW5kPSJyIj8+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", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARgAAAA8CAYAAAC9xKUYAAAACXBIWXMAAAsTAAALEwEAmpwYAAAGymlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTA3LTIwVDE4OjI2OjUwKzAxOjAwIiB4bXA6TWV0YWRhdGFEYXRlPSIyMDIyLTA3LTIwVDIyOjI0OjE5KzAxOjAwIiB4bXA6TW9kaWZ5RGF0ZT0iMjAyMi0wNy0yMFQyMjoyNDoxOSswMTowMCIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDpkOGQzZTNhOC1lZTRkLWRmNDYtOTc0MS00YThkOGZmNDVmYjYiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDo2MDk3Y2Y0Zi01MzRhLTA5NGMtYjg1MS03NDAzODQ1NjM5YjciIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDpkN2RiZGM1Zi02OTcwLWYyNGQtOGVjYi1kY2U0NDQ1NWNmMTgiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIiBwaG90b3Nob3A6Q29sb3JNb2RlPSIzIiBwaG90b3Nob3A6SUNDUHJvZmlsZT0ic1JHQiBJRUM2MTk2Ni0yLjEiPiA8eG1wTU06SGlzdG9yeT4gPHJkZjpTZXE+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJjcmVhdGVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOmQ3ZGJkYzVmLTY5NzAtZjI0ZC04ZWNiLWRjZTQ0NDU1Y2YxOCIgc3RFdnQ6d2hlbj0iMjAyMi0wNy0yMFQxODoyNjo1MCswMTowMCIgc3RFdnQ6c29mdHdhcmVBZ2VudD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIi8+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJzYXZlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDo1YmUwMzA0Ni0yYjU5LWQ3NDUtOTE1Mi00YTIzMmNiMWIyNDciIHN0RXZ0OndoZW49IjIwMjItMDctMjBUMTg6MjY6NTArMDE6MDAiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6ZDhkM2UzYTgtZWU0ZC1kZjQ2LTk3NDEtNGE4ZDhmZjQ1ZmI2IiBzdEV2dDp3aGVuPSIyMDIyLTA3LTIwVDIyOjI0OjE5KzAxOjAwIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPC9yZGY6U2VxPiA8L3htcE1NOkhpc3Rvcnk+IDwvcmRmOkRlc2NyaXB0aW9uPiA8L3JkZjpSREY+IDwveDp4bXBtZXRhPiA8P3hwYWNrZXQgZW5kPSJyIj8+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", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARgAAAA8CAYAAAC9xKUYAAAACXBIWXMAAAsTAAALEwEAmpwYAAAGymlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIiB4bWxuczpzdEV2dD0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL3NUeXBlL1Jlc291cmNlRXZlbnQjIiB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iIHhtbG5zOnBob3Rvc2hvcD0iaHR0cDovL25zLmFkb2JlLmNvbS9waG90b3Nob3AvMS4wLyIgeG1wOkNyZWF0b3JUb29sPSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHhtcDpDcmVhdGVEYXRlPSIyMDIyLTA3LTIwVDE4OjI2OjUwKzAxOjAwIiB4bXA6TWV0YWRhdGFEYXRlPSIyMDIyLTA3LTIwVDIyOjIzOjI2KzAxOjAwIiB4bXA6TW9kaWZ5RGF0ZT0iMjAyMi0wNy0yMFQyMjoyMzoyNiswMTowMCIgeG1wTU06SW5zdGFuY2VJRD0ieG1wLmlpZDpmMjI5ZmVhYS1kM2Q5LTI3NDktOTMxYy1hOTcxZmNiNGUwMzkiIHhtcE1NOkRvY3VtZW50SUQ9ImFkb2JlOmRvY2lkOnBob3Rvc2hvcDowMWQxODExZC1hNjczLTc5NDctOGU1ZS0yYTc5OWE4MjVlMzUiIHhtcE1NOk9yaWdpbmFsRG9jdW1lbnRJRD0ieG1wLmRpZDpkN2RiZGM1Zi02OTcwLWYyNGQtOGVjYi1kY2U0NDQ1NWNmMTgiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIiBwaG90b3Nob3A6Q29sb3JNb2RlPSIzIiBwaG90b3Nob3A6SUNDUHJvZmlsZT0ic1JHQiBJRUM2MTk2Ni0yLjEiPiA8eG1wTU06SGlzdG9yeT4gPHJkZjpTZXE+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJjcmVhdGVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOmQ3ZGJkYzVmLTY5NzAtZjI0ZC04ZWNiLWRjZTQ0NDU1Y2YxOCIgc3RFdnQ6d2hlbj0iMjAyMi0wNy0yMFQxODoyNjo1MCswMTowMCIgc3RFdnQ6c29mdHdhcmVBZ2VudD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIi8+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJzYXZlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDo1YmUwMzA0Ni0yYjU5LWQ3NDUtOTE1Mi00YTIzMmNiMWIyNDciIHN0RXZ0OndoZW49IjIwMjItMDctMjBUMTg6MjY6NTArMDE6MDAiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0ic2F2ZWQiIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6ZjIyOWZlYWEtZDNkOS0yNzQ5LTkzMWMtYTk3MWZjYjRlMDM5IiBzdEV2dDp3aGVuPSIyMDIyLTA3LTIwVDIyOjIzOjI2KzAxOjAwIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPC9yZGY6U2VxPiA8L3htcE1NOkhpc3Rvcnk+IDwvcmRmOkRlc2NyaXB0aW9uPiA8L3JkZjpSREY+IDwveDp4bXBtZXRhPiA8P3hwYWNrZXQgZW5kPSJyIj8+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"],
            selectedIndex: Sh.indexOf(f),
            onSelectIndex: e => b(Sh[e])
          }), Object(vc.jsx)("div", {
            className: "menu-panel-row menu-panel-title",
            style: {
              color: l ? "#fff" : "",
              textShadow: l ? "0px 0px 5px #fff" : ""
            },
            children: "generation seed"
          }), Object(vc.jsx)(Lp, {
            curValue: m,
            onChanged: x
          }), Object(vc.jsx)("div", {
            className: "menu-panel-row menu-panel-title",
            children: e && Object(vc.jsx)("div", {
              className: "menu-apply-arrows arrows-down",
              children: "▾ ▾ ▾"
            })
          }), Object(vc.jsx)("div", {
            className: "menu-panel-row menu-apply-row",
            children: Object(vc.jsx)("div", {
              id: "menu-apply",
              className: e ? "menu-panel-button" : "menu-panel-button-inactive",
              onMouseDown: () => {
                if (e) {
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
                  }
                  n(Ze);
                  h(f);
                  o(v);
                }
              },
              children: "apply changes"
            })
          }), Object(vc.jsx)("div", {
            className: "menu-panel-row menu-panel-title",
            children: e && Object(vc.jsx)("div", {
              className: "menu-apply-arrows arrows-up",
              children: "▴ ▴ ▴"
            })
          })]
        })]
      })
    });
  };
  const Lp = ({
    curValue: e,
    onChanged: t
  }) => {
    const [i, n] = Object(s.useState)(e);
    const [a, o] = Object(s.useState)(false);
    Object(s.useEffect)(() => {
      o(!Ue(i));
    }, [o, i]);
    Object(s.useEffect)(() => {
      if (a) {
        t(i);
      }
    }, [a, t, i]);
    Object(s.useEffect)(() => () => {
      let e = document.getElementById("game-main");
      if (e) {
        e.focus();
      }
      w.unlockKeys();
    }, []);
    return Object(vc.jsx)("div", {
      className: "menu-panel-row",
      children: Object(vc.jsx)("input", {
        className: a || i.length == 0 ? "seed-input" : "seed-input seed-invalid",
        tabIndex: 1,
        placeholder: "seed",
        value: i,
        maxLength: 32,
        onChange: e => n(e.target.value),
        onKeyDown: e => {
          if (e.which == 13) {
            e.target.blur();
          }
        },
        onFocus: () => {
          w.lockKeys();
        },
        onBlur: () => {
          if (!a) {
            n(Ze);
          }
          w.unlockKeys();
        }
      })
    });
  };
  const Rp = ({
    options: e,
    bgs: t,
    selectedIndex: i,
    onSelectIndex: n
  }) => {
    const [a, o] = Object(s.useState)(false);
    return Object(vc.jsxs)("div", {
      className: "menu-panel-row",
      style: t ? {
        backgroundImage: "url(" + t[i] + ")"
      } : {},
      onMouseEnter: () => o(true),
      onMouseLeave: () => o(false),
      children: [Object(vc.jsxs)("div", {
        className: "",
        children: [e[i], Object(vc.jsx)("div", {
          className: "menu-panel-row-expand",
          style: {
            opacity: a ? 1 : 0.75
          },
          children: "▸"
        })]
      }), a && Object(vc.jsxs)("div", {
        className: "menu-panel-option-list",
        style: {
          transform: "translateY(-" + (e.length * 31 - 31) + "px)"
        },
        children: [e.map((e, i) => Object(vc.jsx)("div", {
          className: "menu-panel-option-list-row",
          style: t ? {
            backgroundImage: "url(" + t[i] + ")"
          } : {},
          onClick: () => n(i),
          children: e
        }, "option-" + e)), Object(vc.jsx)("div", {
          className: "panel-expander"
        })]
      })]
    });
  };
  const Tp = ({
    src: e,
    text: t,
    onMouseDown: i,
    highlight: s
  }) => t ? Object(vc.jsx)("div", {
    className: s ? "menu-icon-text highlight" : "menu-icon-text",
    onMouseDown: i,
    children: t
  }) : Object(vc.jsx)("img", {
    className: s ? "menu-icon highlight" : "menu-icon",
    src: e,
    alt: "",
    width: "50%",
    onMouseDown: i
  });
  const Pp = () => {
    const [e, t] = Object(s.useState)(Ks.value);
    Object(s.useEffect)(() => {
      Ks.addListener(t);
      return () => {
        Ks.removeListener(t);
      };
    }, [t]);
    return Object(vc.jsx)("div", {
      style: {
        borderTop: "1px solid #fff4"
      },
      children: Object(vc.jsxs)(Xp, {
        selected: false,
        icon: dp,
        label: "cycle timer",
        children: [Object(vc.jsx)(qp, {
          selected: e == 0,
          text: "off",
          onMouseDown: () => Ks.set(0)
        }), Object(vc.jsx)(qp, {
          selected: e == 1,
          text: "3m",
          onMouseDown: () => Ks.set(1)
        }), Object(vc.jsx)(qp, {
          selected: e == 2,
          text: "8m",
          onMouseDown: () => Ks.set(2)
        }), Object(vc.jsx)(qp, {
          selected: e == 3,
          text: "15m",
          onMouseDown: () => Ks.set(3)
        })]
      })
    });
  };
  const Gp = ({
    canSelect: e,
    configKey: t,
    configVal: i,
    icon: n,
    onMouseDown: a
  }) => {
    const [o, r] = Object(s.useState)(jh.value[t]);
    Object(s.useEffect)(() => {
      jh.addListener(t, r);
      return () => {
        jh.removeListener(t, r);
      };
    }, [t]);
    return Object(vc.jsx)(qp, {
      selected: o == i && e,
      icon: n,
      onMouseDown: a
    });
  };
  var pdIconMorning = i.p + "static/media/td_morning.svg";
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
  };
  const Wp = () => {
    const [e, t] = Object(s.useState)(Fe.value.type);
    Object(s.useEffect)(() => {
      Fe.addListener("type", t);
      return () => {
        Fe.removeListener("type", t);
      };
    }, []);
    return Object(vc.jsxs)(Vp, {
      icon: np,
      children: [ze.map(t => Object(vc.jsx)(Xp, {
        selected: t == e,
        icon: je[t].icon,
        label: t.toLowerCase(),
        onMouseDown: () => Fe.set("type", t)
      }, "veh-type-" + t)), Object(vc.jsx)("div", {
        className: "stack-back",
        style: {
          width: "200px"
        }
      })]
    });
  };
  const Fp = ({
    toggleSplash: e
  }) => {
    const [t, i] = Object(s.useState)(null);
    return Object(vc.jsxs)("div", {
      id: "menu-bar-right",
      children: [Object(vc.jsx)(Dp, {
        requestFocus: () => i(1)
      }), Object(vc.jsx)(Hp, {
        canPin: t == 2,
        requestFocus: () => i(2)
      }), Object(vc.jsx)(Zp, {
        canPin: t == 3,
        requestFocus: () => i(3)
      }), Object(vc.jsx)("div", {
        className: "menu-bar-vertical-divider"
      }), Object(vc.jsx)(Yp, {
        toggleSplash: e
      })]
    });
  };
  const Zp = ({
    canPin: e,
    requestFocus: t
  }) => {
    const [i, n] = Object(s.useState)(false);
    const [a, o] = Object(s.useState)(false);
    const [r, h] = Object(s.useState)(hc.value);
    Object(s.useEffect)(() => {
      hc.addListener(h);
      return () => {
        hc.removeListener(h);
      };
    }, [h]);
    Object(s.useEffect)(() => {
      if (i) {
        hc.disable();
        h(false);
        w.setMouseEnabled(false);
      } else {
        w.setMouseEnabled(true);
      }
    }, [i]);
    Object(s.useEffect)(() => {
      o(a && e);
    }, [o, a, e]);
    let l = i && e;
    return Object(vc.jsxs)(vc.Fragment, {
      children: [l && Object(vc.jsxs)(vc.Fragment, {
        children: [Object(vc.jsx)(tp, {
          onMouseEnter: e => {
            n(true);
          },
          onMouseLeave: e => {
            n(a);
          },
          onMouseDown: e => {
            o(true);
          }
        }), Object(vc.jsx)(Qp, {
          onMouseDown: e => {
            o(false);
            n(false);
          }
        })]
      }), Object(vc.jsx)("div", {
        className: l ? "menu-item item-selected" : "menu-item",
        style: {
          padding: "0px 12px",
          width: "auto",
          textAlign: "right",
          display: "flex"
        },
        onMouseDown: e => {
          o(!a);
          t();
        },
        onMouseEnter: e => {
          n(true);
          t();
        },
        onMouseLeave: e => {
          n(a);
        },
        children: Object(vc.jsx)("img", {
          alt: "",
          style: {
            height: "50%",
            marginTop: "25px",
            marginRight: "4px",
            transform: "translateY(-50%)"
          },
          src: sp
        })
      }), r && Object(vc.jsxs)("div", {
        id: "fps-prompt",
        children: [Object(vc.jsx)("span", {
          style: {
            fontSize: "18px",
            fontWeight: 1000
          },
          children: "Low FPS?"
        }), Object(vc.jsx)("br", {}), "Try lowering the quality settings", Object(vc.jsx)("br", {}), " or enabling hardware acceleration", Object(vc.jsx)("br", {}), Object(vc.jsx)("span", {
          style: {
            paddingLeft: "calc(100% - 50px)"
          },
          children: "↓"
        })]
      })]
    });
  };
  const Hp = ({
    canPin: e,
    requestFocus: t
  }) => {
    const [i, n] = Object(s.useState)(false);
    const [a, o] = Object(s.useState)(false);
    const [r, h] = Object(s.useState)(D.value);
    Object(s.useEffect)(() => {
      D.addListener(h);
      return () => {
        D.removeListener(h);
      };
    }, [h]);
    Object(s.useEffect)(() => {
      if (i || a) {
        w.setMouseEnabled(false);
      } else {
        w.setMouseEnabled(true);
      }
    }, [i, a]);
    Object(s.useEffect)(() => {
      o(a && e);
    }, [o, a, e]);
    let l = i && e;
    return Object(vc.jsxs)(vc.Fragment, {
      children: [l && Object(vc.jsxs)(vc.Fragment, {
        children: [Object(vc.jsx)(Kc, {
          onMouseEnter: e => {
            n(true);
          },
          onMouseLeave: e => {
            n(a);
          },
          onMouseDown: e => {
            o(true);
          }
        }), Object(vc.jsx)(Qp, {
          onMouseDown: e => {
            o(false);
            n(false);
          }
        })]
      }), Object(vc.jsx)("div", {
        className: l ? "menu-item item-selected" : "menu-item",
        style: {
          padding: "0px 12px",
          width: "auto",
          textAlign: "right",
          display: "flex"
        },
        onMouseDown: e => {
          o(!a);
          t();
        },
        onMouseEnter: e => {
          n(true);
          t();
        },
        onMouseLeave: e => {
          n(a);
        },
        children: Object(vc.jsx)("img", {
          alt: "",
          style: {
            height: "50%",
            marginTop: "25px",
            marginRight: "4px",
            transform: "translateY(-50%)"
          },
          src: Cp[r]
        })
      })]
    });
  };
  const Qp = ({
    onMouseDown: e
  }) => Object(vc.jsx)("div", {
    id: "input-blocker",
    onMouseDown: t => {
      e(t);
      t.preventDefault();
    }
  });
  const Yp = ({
    toggleSplash: e
  }) => Object(vc.jsx)(vc.Fragment, {
    children: Object(vc.jsx)("div", {
      className: "menu-item",
      onMouseDown: () => e(),
      children: Object(vc.jsx)(Tp, {
        src: fp
      })
    })
  });
  const Vp = e => {
    const [t, i] = Object(s.useState)(e.expanded);
    return Object(vc.jsxs)("div", {
      className: e.highlight ? "menu-item highlight" : "menu-item",
      tabIndex: -1,
      onMouseEnter: () => {
        var t;
        i(true);
        if ((t = e.onExpanded) !== null && t !== undefined) {
          t.call(e, true);
        }
      },
      onMouseLeave: () => {
        var t;
        i(false);
        if ((t = e.onExpanded) !== null && t !== undefined) {
          t.call(e, false);
        }
      },
      children: [Object(vc.jsx)(Tp, {
        src: e.icon,
        onMouseDown: e.onMouseDown,
        highlight: e.highlight
      }), (t || e.expanded) && Object(vc.jsx)(Up, {
        children: e.children
      })]
    });
  };
  const Up = e => Object(vc.jsx)("div", {
    className: "menu-stack",
    children: e.children
  });
  const Xp = e => {
    const [t, i] = Object(s.useState)(e.expanded || e.pinned);
    Object(s.useEffect)(() => {
      i(e.pinned);
    }, [e.pinned]);
    return Object(vc.jsxs)("div", {
      className: e.selected ? "menu-item item-selected" : "menu-item",
      onMouseEnter: () => {
        var t;
        i(true);
        if ((t = e.onMouseEnter) !== null && t !== undefined) {
          t.call(e);
        }
      },
      onMouseLeave: () => {
        var t;
        i(e.pinned);
        if ((t = e.onMouseLeave) !== null && t !== undefined) {
          t.call(e);
        }
      },
      children: [Object(vc.jsx)("img", {
        className: "menu-icon",
        src: e.icon,
        alt: "",
        onMouseDown: () => {
          var t;
          if ((t = e.onMouseDown) === null || t === undefined) {
            return undefined;
          } else {
            return t.call(e);
          }
        }
      }), t && e.children ? Object(vc.jsx)(Jp, {
        children: e.children
      }) : Object(vc.jsx)("div", {
        className: "stack-label",
        style: e.selected ? {
          color: "#fff"
        } : {},
        onMouseEnter: () => i(true),
        onMouseLeave: () => i(false),
        children: e.label
      })]
    });
  };
  const Jp = e => Object(vc.jsx)("div", {
    className: "stack-row",
    children: e.children
  });
  const qp = e => Object(vc.jsx)("div", {
    className: e.selected ? "stack-row-item item-selected" : "stack-row-item",
    onMouseDown: () => {
      var t;
      if ((t = e.onMouseDown) === null || t === undefined) {
        return undefined;
      } else {
        return t.call(e);
      }
    },
    children: Object(vc.jsx)(Tp, {
      src: e.icon,
      text: e.text
    })
  });
  var Kp = jp;
  i(52);
  const _p = 16;
  const $p = 0.0625;
  class eu {
    constructor(e, t, i, s) {
      this.origin = {
        x: 0,
        z: 0
      };
      this.seenIndex = 0;
      this.loadedNode = null;
      this.subNode = 0;
      this.angles = [];
      this.pos = {
        x: 0,
        y: 0
      };
      this.onLoadStateBound = this.onLoadState.bind(this);
      this.onTickBound = this.onTick.bind(this);
      this.progressCounter = 0;
      this.tickTimer = 0;
      this.svg = e;
      this.lineDOM = t;
      this.points = this.lineDOM.points;
      this.underlineDOM = i;
      this.uPoints = this.underlineDOM.points;
      this.circleDOM = s;
      this.loadedNode = si.vehicleNode;
      this.seenIndex = si.vehicleNode.i;
      this.baseA = si.vehicleNode.a;
      this.angles.push(this.baseA);
      this.pA = this.baseA;
      this.pos.x = this.loadedNode.p.x;
      this.pos.y = this.loadedNode.p.z;
      d.addListener(this.onLoadStateBound);
      this.onLoadState(d.value);
    }
    onLoadState(e) {
      if (e) {
        oe.removeSlowListener(this.onTickBound);
      } else {
        oe.addSlowListener(this.onTickBound);
      }
    }
    makePoint(e, t) {
      let i = this.svg.createSVGPoint();
      i.x = e;
      i.y = t;
      return i;
    }
    destroy() {
      oe.removeSlowListener(this.onTickBound);
      d.removeListener(this.onLoadStateBound);
    }
    onTick(e) {
      this.lerp = Math.floor(((e, t, i) => {
        let s;
        let n;
        let a;
        let o;
        let r;
        let h;
        a = i.p.x;
        o = i.p.z;
        r = i.next.p.x;
        h = i.next.p.z;
        s = (r - a) * (r - a) + (h - o) * (h - o);
        n = ((e - a) * (r - a) + (t - o) * (h - o)) / s;
        if (isNaN(n)) {
          return 0;
        } else {
          return Math.max(Math.min(n, 1), 0);
        }
      })(Ae.position.x, Ae.position.z, si.vehicleNode) * _p);
      if (this.loadedNode.i != si.vehicleNode.i + 16 || !(this.lerp <= this.subNode)) {
        while (this.loadedNode.i < si.vehicleNode.i + 16) {
          for (this.i = this.subNode; this.i < _p; this.i++) {
            this.l = this.i / _p;
            this.l1 = 1 - this.l;
            this.p = this.makePoint(this.loadedNode.p.x * this.l1 + this.loadedNode.next.p.x * this.l, this.loadedNode.p.z * this.l1 + this.loadedNode.next.p.z * this.l);
            this.points.appendItem(this.p);
            this.uPoints.appendItem(this.p);
            this.baseA -= this.loadedNode.next.da * $p;
            this.angles.push(this.baseA);
          }
          this.loadedNode = this.loadedNode.next;
          this.progressCounter++;
          if (this.progressCounter > 100 && Math.abs(this.loadedNode.a - this.baseA) < 0.1) {
            this.baseA = this.loadedNode.a;
            this.progressCounter = 0;
          }
          this.subNode = 0;
        }
        for (this.i = this.subNode; this.i < this.lerp; this.i++) {
          this.l = this.i / _p;
          this.l1 = 1 - this.l;
          this.p = this.makePoint(this.loadedNode.p.x * this.l1 + this.loadedNode.next.p.x * this.l, this.loadedNode.p.z * this.l1 + this.loadedNode.next.p.z * this.l);
          this.points.appendItem(this.p);
          this.uPoints.appendItem(this.p);
          this.baseA -= this.loadedNode.next.da * $p;
          this.angles.push(this.baseA);
        }
        for (this.subNode = this.lerp; this.points.length > 256;) {
          this.points.removeItem(0);
          this.uPoints.removeItem(0);
          this.angles.shift();
          this.pos = this.points.getItem(0);
        }
      }
      this.pA = this.pA * 0.95 + this.angles[0] * 0.05;
      this.transform = "rotate(" + (90 - this.pA * 180 / Math.PI) + ")";
      this.transform += " translate(" + this.pos.x * -1 + " " + this.pos.y * -1 + ")";
      this.lineDOM.setAttribute("transform", this.transform);
      this.underlineDOM.setAttribute("transform", this.transform);
      this.circleDOM.setAttribute("cx", this.pos.x);
      this.circleDOM.setAttribute("cy", this.pos.y);
      this.circleDOM.setAttribute("transform", this.transform);
    }
  }
  var tu = n.a.memo(() => {
    const e = Object(s.useRef)(null);
    const t = Object(s.useRef)(null);
    const i = Object(s.useRef)(null);
    const n = Object(s.useRef)(null);
    const a = Object(s.useRef)(null);
    const [o, r] = Object(s.useState)(ce.value);
    const [h, l] = Object(s.useState)(ie.value.ShowWorm);
    Object(s.useEffect)(() => {
      if (e.current !== null && t.current !== null && i.current !== null && n.current !== null) {
        a.current ||= new eu(e.current, t.current, i.current, n.current);
        return () => {
          if (a.current) {
            a.current.destroy();
          }
        };
      }
    }, [e, t, i, n, a]);
    Object(s.useEffect)(() => {
      ce.addListener(r);
      return () => {
        ce.removeListener(r);
      };
    }, [r]);
    Object(s.useEffect)(() => {
      ie.addListener("ShowWorm", l);
      return () => {
        ie.removeListener("ShowWorm", l);
      };
    }, [r]);
    let d = h == K || h == _ && !o;
    return Object(vc.jsx)("div", {
      id: "upcoming-container",
      style: {
        opacity: d ? "1" : "0"
      },
      children: Object(vc.jsx)("svg", {
        ref: e,
        viewBox: "0 0 160 120",
        width: "100%",
        height: "100%",
        children: Object(vc.jsxs)("g", {
          transform: "translate(80 96) scale(-0.5 -0.5)",
          children: [Object(vc.jsx)("polyline", {
            ref: i,
            points: "",
            transform: "translate(0 0)",
            stroke: "#2224",
            strokeWidth: "24",
            strokeLinecap: "round",
            fill: "none"
          }), Object(vc.jsx)("polyline", {
            ref: t,
            points: "",
            transform: "translate(0 0)",
            stroke: "#fff9",
            strokeWidth: "12",
            strokeLinecap: "round",
            fill: "none"
          }), Object(vc.jsx)("circle", {
            ref: n,
            fill: "#444",
            r: "3"
          })]
        })
      })
    });
  });
  i(53);
  const iu = {
    edge: {
      title: "The Edge",
      body: "\"No, it's not a bug! Stay on the road!\""
    }
  };
  var su = () => {
    const [e, t] = Object(s.useState)(null);
    const [i, n] = Object(s.useState)(null);
    Object(s.useEffect)(() => {
      ql.addListener("any", t);
      return () => {
        ql.removeListener("any", t);
      };
    }, [t]);
    Object(s.useEffect)(() => {
      if (e) {
        n(iu[e]);
      }
    }, [e, n]);
    if (e !== null) {
      setTimeout(() => {
        t(null);
      }, 5000);
    }
    return Object(vc.jsx)("div", {
      id: "achievement",
      className: e !== null ? "achievement-active" : "",
      children: i != null && Object(vc.jsxs)(vc.Fragment, {
        children: [Object(vc.jsx)("div", {
          id: "achievement-title",
          children: i.title
        }), Object(vc.jsx)("div", {
          id: "achievement-body",
          children: i.body
        }), Object(vc.jsx)("div", {
          id: "achievement-unlocked",
          children: "achievement unlocked"
        })]
      })
    });
  };
  i(54);
  const nu = e => {
    if (typeof e !== "number") {
      e = parseFloat(e);
    }
    if (e < 60) {
      return e.toFixed(3);
    }
    let t = Math.floor(e / 60);
    if ((e = (e - t * 60).toFixed(3)) < 10) {
      e = "0" + e;
    }
    if (t < 10) {
      t = "0" + t;
    }
    return t + ":" + e;
  };
  const au = ({
    view: e
  }) => Object(vc.jsxs)("div", {
    id: "ui-records-leaderboard",
    children: [Object(vc.jsxs)("div", {
      className: "ui-records-title",
      children: [Object(vc.jsx)("div", {
        children: "Records"
      }), Object(vc.jsxs)("div", {
        className: "ui-records-board-switch",
        children: [Object(vc.jsx)("div", {
          className: "ui-records-board-switch-arrow",
          onMouseDown: () => od.switchBoard(),
          children: "◂"
        }), Object(vc.jsx)("div", {
          className: "ui-records-board-switch-value",
          children: e.board
        }), Object(vc.jsx)("div", {
          className: "ui-records-board-switch-arrow",
          onMouseDown: () => od.switchBoard(),
          children: "▸"
        })]
      }), e.board == "global" && Object(vc.jsxs)("div", {
        className: "ui-records-board-switch",
        children: [Object(vc.jsx)("div", {
          className: "ui-records-board-switch-arrow",
          onMouseDown: () => od.switchTime(),
          children: "◂"
        }), Object(vc.jsx)("div", {
          className: "ui-records-board-switch-value",
          children: e.time == "allTime" ? "all time" : "daily"
        }), Object(vc.jsx)("div", {
          className: "ui-records-board-switch-arrow",
          onMouseDown: () => od.switchTime(),
          children: "▸"
        })]
      })]
    }), e.board == "personal" ? Object(vc.jsx)(ou, {
      topography: e.topography,
      vehicle: e.vehicle
    }) : Object(vc.jsx)(ru, {
      time: e.time,
      topography: e.topography,
      vehicle: e.vehicle
    })]
  });
  const ou = ({
    topography: e,
    vehicle: t
  }) => {
    const [i, n] = Object(s.useState)(nd.personal);
    const a = Object(s.useCallback)(e => {
      n({
        ...e
      });
    }, [n]);
    Object(s.useEffect)(() => {
      nd.addListener("personal", a);
      return () => {
        nd.removeListener("personal", a);
      };
    }, [a]);
    const o = i[e][t];
    return Object(vc.jsxs)("div", {
      className: "ui-records-row",
      children: [Object(vc.jsx)("div", {
        className: "ui-records-record",
        children: "Fastest Mile:"
      }), Object(vc.jsx)("div", {
        className: "ui-records-value",
        children: o < 0 ? "-" : nu(o)
      })]
    });
  };
  const ru = ({
    time: e,
    topography: t,
    vehicle: i
  }) => {
    var n;
    var a;
    const [o, r] = Object(s.useState)(od.global);
    Object(s.useEffect)(() => {
      od.addListener("global", r);
      return () => {
        od.removeListener("global", r);
      };
    }, [r]);
    let h = null;
    if (o) {
      h = o[e][t][i];
    }
    if (h) {
      return Object(vc.jsxs)("div", {
        className: "ui-records-row",
        children: [Object(vc.jsx)("div", {
          className: "ui-records-record",
          children: "Fastest Mile:"
        }), Object(vc.jsx)("div", {
          className: "ui-records-value",
          children: ((n = h) === null || n === undefined || (a = n.fastestMile) === null || a === undefined ? undefined : a.value) > 0 ? nu(h.fastestMile.value) : "-"
        }), Object(vc.jsx)("div", {
          className: "ui-records-addendum",
          children: h.fastestMile.name
        })]
      });
    } else {
      return Object(vc.jsx)("div", {
        className: "ui-records-row",
        style: {
          fontStyle: "italic"
        },
        children: "Could not connect"
      });
    }
  };
  const hu = e => {
    const [t, i] = Object(s.useState)(nd.live);
    const n = Object(s.useCallback)(e => {
      i({
        ...e
      });
    }, [i]);
    Object(s.useEffect)(() => {
      nd.addListener("live", n);
      return () => {
        nd.removeListener("live", n);
      };
    }, [n]);
    return Object(vc.jsxs)("div", {
      id: "ui-records-current",
      children: [Object(vc.jsx)("div", {
        className: "ui-records-title",
        children: "Current"
      }), Object(vc.jsxs)("div", {
        className: "ui-records-row",
        children: [Object(vc.jsx)("div", {
          className: "ui-records-record",
          children: "Fastest Mile:"
        }), Object(vc.jsx)("div", {
          className: "ui-records-value",
          children: t.value < 0 ? "-" : nu(t.value.toFixed(3))
        }), Object(vc.jsxs)("div", {
          className: "ui-records-addendum",
          children: [Object(vc.jsx)("div", {
            className: "ui-records-progress",
            children: Object(vc.jsx)("div", {
              className: "ui-records-progress-fill",
              style: {
                width: t.progress * 100 + "%"
              }
            })
          }), Object(vc.jsx)("img", {
            alt: "",
            src: kc,
            className: "ui-records-reset",
            onMouseDown: () => {
              hd.resetFastestMile();
            }
          })]
        })]
      }), Object(vc.jsxs)("div", {
        className: "ui-records-row",
        children: [Object(vc.jsx)("div", {
          className: "ui-records-record",
          style: {
            fontSize: "14px",
            fontStyle: "italic"
          },
          children: "previous:"
        }), Object(vc.jsx)("div", {
          className: "ui-records-value",
          style: {
            fontSize: "12px"
          },
          children: t.prev <= 0 ? "-" : nu(t.prev)
        }), Object(vc.jsx)("div", {
          className: "ui-records-addendum",
          style: {
            fontSize: "10px"
          }
        })]
      })]
    });
  };
  var lu = e => {
    var t;
    const [i, n] = Object(s.useState)(rd.value);
    const [a, o] = Object(s.useState)(od.view);
    Object(s.useEffect)(() => {
      rd.addListener(n);
      return () => {
        rd.removeListener(n);
      };
    }, []);
    Object(s.useEffect)(() => {
      od.addListener("view", o);
      return () => {
        od.removeListener("view", o);
      };
    }, [o]);
    if (i) {
      return Object(vc.jsxs)("div", {
        id: "ui-records-main",
        children: [Object(vc.jsxs)("div", {
          id: "ui-records-header",
          children: [Object(vc.jsx)("div", {
            id: "ui-records-title",
            children: "STATS"
          }), Object(vc.jsx)("div", {
            id: "ui-records-category",
            children: a.topography + " / " + ((t = a.vehicle) === null || t === undefined ? undefined : t.toLowerCase())
          })]
        }), Object(vc.jsx)(au, {
          view: a
        }), Object(vc.jsx)("br", {}), Object(vc.jsx)(hu, {})]
      });
    } else {
      return Object(vc.jsx)(vc.Fragment, {
        children: " "
      });
    }
  };
  const du = "reloading";
  let cu = false;
  if (!Gh.newUser) {
    try {
      let e = JSON.parse(Gh.lastActiveTime);
      cu = Date.now() - e < 30000;
    } catch (Cu) {}
  }
  const pu = !(window.location.href.indexOf("?") > 0) && !cu && window.localStorage.getItem(du) === null;
  window.localStorage.removeItem(du);
  const uu = n.a.memo(() => {
    const e = Object(s.useRef)(null);
    const t = Object(s.useRef)(null);
    const i = Object(s.useRef)(null);
    const [n, a] = Object(s.useState)(pu);
    const [o, r] = Object(s.useState)(true);
    const [h, l] = Object(s.useState)(0);
    const [d, c] = Object(s.useState)(null);
    const [p, u] = Object(s.useState)(!pu);
    const [g, m] = Object(s.useState)(false);
    const x = Object(s.useCallback)(() => {
      if (n) {
        oe.resume(true);
      } else {
        oe.pause(true);
      }
      if (!p && n) {
        u(true);
      }
      a(!n);
    }, [a, n, u, p]);
    const v = Object(s.useCallback)(() => {
      e.current.focus();
      r(!o);
    }, [r, o]);
    Object(s.useEffect)(() => {
      w.addListener(V.Esc, x);
      return () => {
        w.removeListener(V.Esc, x);
      };
    }, [x]);
    Object(s.useEffect)(() => {
      Y.addListener("ToggleUI", v);
      return () => {
        Y.removeListener("ToggleUI", v);
      };
    }, [v]);
    Object(s.useEffect)(() => {
      ne.addListener(m);
      return () => {
        ne.removeListener(m);
      };
    }, [m]);
    Object(s.useEffect)(() => {
      if (e.current === null || t.current === null) {
        return;
      }
      new ResizeObserver(t => {
        if (i.current && e.current) {
          i.current.setSize(e.current.offsetWidth, e.current.offsetHeight);
        }
      }).observe(e.current);
      if (!i.current && p) {
        if (X) {
          return;
        }
        i.current = new dc(t.current, e.current, c, l);
        console.log("Making new sceneController and beginning");
        i.current.beginGame();
      }
      return () => {
        i.current;
      };
    }, [p]);
    const f = h < 1;
    return Object(vc.jsxs)("div", {
      id: "game-main",
      ref: e,
      tabIndex: 1,
      className: "render-panel",
      children: [n && Object(vc.jsx)(Mc, {
        supported: !X,
        loadProgress: h,
        gameHasBegun: p,
        onClose: () => {
          var e;
          x();
          if ((e = i.current) !== null && e !== undefined) {
            e.beginGame();
          }
        }
      }), d !== null && Object(vc.jsx)(wu, {
        msg: d
      }), Object(vc.jsxs)("div", {
        id: "update-alert",
        onMouseDown: e => {
          e.target.style.display = "none";
        },
        children: [Object(vc.jsx)("div", {
          className: "update-alert-title",
          children: "New version available!"
        }), "Update with a hard refresh", Object(vc.jsx)("br", {}), "(CTRL + F5)"]
      }), p && Object(vc.jsxs)("div", {
        id: "game-ui",
        style: {
          display: n || !o ? "none" : "block"
        },
        onContextMenu: e => {
          e.preventDefault();
        },
        children: [Object(vc.jsx)(xu, {}), Object(vc.jsx)(su, {}), Object(vc.jsx)(vu, {
          sceneController: i
        }), Object(vc.jsx)("div", {
          id: "game-paused",
          onClick: () => {
            if (g) {
              ne.disable();
            } else {
              oe.resume(true);
            }
          },
          children: g == 1 ? Object(vc.jsxs)("div", {
            className: "game-paused-ha",
            children: ["Critically low FPS detected - check you have hardware acceleration enabled for your browser.", Object(vc.jsx)("br", {}), Object(vc.jsx)("br", {}), "You may have to check your browser settings, GPU control panel, or OS settings for your browser application.", Object(vc.jsx)("br", {}), Object(vc.jsx)("br", {}), "Refresh the page to dismiss this message.", Object(vc.jsx)("br", {})]
          }) : Object(vc.jsx)("div", {
            className: "game-paused-main",
            children: "PAUSED"
          })
        }), Object(vc.jsx)(lu, {}), Object(vc.jsx)(mu, {}), Object(vc.jsx)(Kp, {
          toggleSplash: x
        }), Object(vc.jsx)(Tc, {}), f ? Object(vc.jsx)(gu, {
          loadProgress: h
        }) : Object(vc.jsx)(tu, {}), Object(vc.jsx)("div", {
          id: "game-ui-backing"
        })]
      }), Object(vc.jsxs)("div", {
        id: "ui-debug",
        children: [Object(vc.jsxs)("div", {
          className: "ui-debug-row",
          children: [Object(vc.jsx)("div", {
            className: "ui-debug-label",
            children: "Position:"
          }), Object(vc.jsx)("div", {
            id: "ui-debug-position",
            children: "1, 2, 3"
          })]
        }), Object(vc.jsxs)("div", {
          className: "ui-debug-row",
          children: [Object(vc.jsx)("div", {
            className: "ui-debug-label",
            children: "Far Coords:"
          }), Object(vc.jsx)("div", {
            id: "ui-debug-far-coords",
            children: "1, 2, 3"
          })]
        }), Object(vc.jsxs)("div", {
          className: "ui-debug-row",
          children: [Object(vc.jsx)("div", {
            className: "ui-debug-label",
            children: "Vehicle Node:"
          }), Object(vc.jsx)("div", {
            id: "ui-debug-node",
            children: "1"
          })]
        }), Object(vc.jsxs)("div", {
          className: "ui-debug-row",
          children: [Object(vc.jsx)("div", {
            className: "ui-debug-label",
            children: "Midline Tail:"
          }), Object(vc.jsx)("div", {
            id: "ui-debug-midline-tail",
            children: "123"
          })]
        }), Object(vc.jsx)("hr", {})]
      }), Object(vc.jsx)("canvas", {
        ref: t,
        id: "render-canvas",
        tabIndex: -1,
        onContextMenu: e => {
          e.preventDefault();
        }
      })]
    });
  });
  const gu = ({
    loadProgress: e
  }) => Object(vc.jsx)("div", {
    id: "live-loader-bg",
    children: Object(vc.jsxs)("div", {
      id: "live-loader",
      children: [Object(vc.jsx)("div", {
        className: "live-load-text",
        children: Math.round(e * 100) + "%"
      }), Object(vc.jsx)("div", {
        className: "live-load-bar",
        style: {
          width: e * 100 + "%"
        }
      }), Object(vc.jsx)("div", {
        className: "live-load-title",
        children: "generating..."
      })]
    })
  });
  const mu = () => {
    const [e, t] = Object(s.useState)(ce.value);
    Object(s.useEffect)(() => {
      ce.addListener(t);
      return () => {
        ce.removeListener(t);
      };
    }, [t]);
    return Object(vc.jsxs)("div", {
      id: "autodrive",
      className: e ? "autodrive-active" : "",
      onMouseDown: () => ce.set(!e),
      children: [Object(vc.jsx)("div", {
        className: e ? "autodrive-bar autodrive-bar-left autodrive-bar-active" : "autodrive-bar autodrive-bar-left"
      }), Object(vc.jsxs)("div", {
        id: "autodrive-button",
        children: ["autodrive ", e ? "on" : "off"]
      }), Object(vc.jsx)("div", {
        className: e ? "autodrive-bar autodrive-bar-right autodrive-bar-active" : "autodrive-bar autodrive-bar-right"
      })]
    });
  };
  const xu = () => {
    const [e, t] = Object(s.useState)(gd.value);
    const [i, n] = Object(s.useState)(gd.value);
    Object(s.useEffect)(() => {
      gd.addListener(t);
      return () => {
        gd.removeListener(t);
      };
    }, [t]);
    Object(s.useEffect)(() => {
      if (e !== ld.None) {
        n(e);
      }
    }, [e, n]);
    return Object(vc.jsxs)("div", {
      id: "control-prompt",
      style: {
        opacity: gd.value
      },
      children: [i == ld.Basic && Object(vc.jsxs)(vc.Fragment, {
        children: [Object(vc.jsxs)("div", {
          children: [Object(vc.jsx)("div", {
            className: "control-key-row",
            children: Object(vc.jsx)("div", {
              className: "control-key",
              children: "W"
            })
          }), Object(vc.jsxs)("div", {
            className: "control-key-row",
            children: [Object(vc.jsx)("div", {
              className: "control-key",
              children: "A"
            }), Object(vc.jsx)("div", {
              className: "control-key",
              children: "S"
            }), Object(vc.jsx)("div", {
              className: "control-key",
              children: "D"
            })]
          }), Object(vc.jsx)("div", {
            className: "control-label",
            children: "drive"
          })]
        }), Object(vc.jsxs)("div", {
          style: {
            width: "18vh"
          },
          children: [Object(vc.jsxs)("div", {
            className: "control-key-row",
            style: {
              marginTop: "5.8vh"
            },
            children: [Object(vc.jsx)("div", {
              className: "control-key",
              children: "Q"
            }), Object(vc.jsx)("div", {
              className: "control-key",
              children: "E"
            })]
          }), Object(vc.jsx)("div", {
            className: "control-label",
            children: "change setting"
          })]
        }), Object(vc.jsxs)("div", {
          style: {
            width: "18vh"
          },
          children: [Object(vc.jsx)("div", {
            className: "control-key-row",
            style: {
              marginTop: "5.8vh"
            },
            children: Object(vc.jsx)("div", {
              className: "control-key",
              children: "C"
            })
          }), Object(vc.jsx)("div", {
            className: "control-label",
            children: "change camera"
          })]
        }), Object(vc.jsxs)("div", {
          style: {
            width: "18vh"
          },
          children: [Object(vc.jsx)("div", {
            className: "control-key-row",
            style: {
              marginTop: "5.8vh"
            },
            children: Object(vc.jsx)("div", {
              className: "control-key",
              children: "F"
            })
          }), Object(vc.jsx)("div", {
            className: "control-label",
            children: "toggle autodrive"
          })]
        })]
      }), i == ld.Reset && Object(vc.jsxs)("div", {
        style: {
          width: "18vh"
        },
        children: [Object(vc.jsx)("div", {
          className: "control-key-row",
          style: {
            marginTop: "6.5vh"
          },
          children: Object(vc.jsx)("div", {
            className: "control-key",
            children: "R"
          })
        }), Object(vc.jsx)("div", {
          className: "control-label",
          children: "stay on the road"
        })]
      }), i == ld.Boost && Object(vc.jsxs)("div", {
        style: {
          width: "18vh"
        },
        children: [Object(vc.jsx)("div", {
          className: "control-key-row",
          style: {
            marginTop: "6.5vh"
          },
          children: Object(vc.jsx)("div", {
            className: "control-key",
            style: {
              width: "8vh"
            },
            children: "shift"
          })
        }), Object(vc.jsx)("div", {
          className: "control-label",
          children: "hold to boost acceleration"
        })]
      }), i == ld.UTurn && Object(vc.jsxs)("div", {
        style: {
          width: "18vh"
        },
        children: [Object(vc.jsx)("div", {
          className: "control-key-row",
          style: {
            marginTop: "6.5vh"
          },
          children: Object(vc.jsx)("img", {
            id: "wrong-way-icon",
            src: pc,
            alt: ""
          })
        }), Object(vc.jsx)("div", {
          className: "control-label",
          children: "wrong way"
        })]
      }), i == ld.Reverse && Object(vc.jsxs)("div", {
        style: {
          width: "18vh"
        },
        children: [Object(vc.jsx)("div", {
          className: "control-key-row",
          style: {
            marginTop: "6.5vh"
          },
          children: Object(vc.jsx)("img", {
            id: "wrong-way-icon",
            src: uc,
            alt: ""
          })
        }), Object(vc.jsx)("div", {
          className: "control-label",
          children: "keep moving forward"
        })]
      })]
    });
  };
  const vu = ({
    sceneController: e
  }) => {
    const [t, i] = Object(s.useState)(D.value);
    const [n, a] = Object(s.useState)(m.axisWidth);
    Object(s.useEffect)(() => {
      D.addListener(i);
      return () => D.removeListener(i);
    }, [i]);
    const o = t == 1;
    Object(s.useEffect)(() => {
      m.addListener("axisWidth", a);
      return () => m.removeListener("axisWidth", a);
    }, [a]);
    return Object(vc.jsxs)("div", {
      id: "ui-mouse",
      style: {
        bottom: "calc(" + c.mouseWidgetHeight + "vh + 25px)",
        display: o ? "block" : "none"
      },
      children: [Object(vc.jsx)("div", {
        id: "ui-mouse-prompt",
        children: "[ click to begin ]"
      }), Object(vc.jsxs)("div", {
        id: "ui-mouse-input",
        style: {
          width: "max(320px, " + n * 100 + "vw)"
        },
        children: [Object(vc.jsxs)("div", {
          className: "ui-mouse-bar",
          children: [Object(vc.jsx)("div", {
            className: "ui-mouse-bar-line"
          }), Object(vc.jsx)("div", {
            className: "ui-mouse-bar-midline"
          })]
        }), Object(vc.jsx)("div", {
          id: "ui-mouse-bar-marker",
          children: Object(vc.jsx)("div", {
            className: "ui-mouse-bar-marker-tick"
          })
        })]
      }), Object(vc.jsx)("div", {
        className: "ui-mouse-bar-boundary"
      }), Object(vc.jsx)("div", {
        className: "ui-mouse-reset",
        onMouseDown: t => {
          var i;
          if ((i = e.current) !== null && i !== undefined) {
            i.resetVehicle();
          }
          t.preventDefault();
          t.stopPropagation();
        },
        children: "reset"
      })]
    });
  };
  const wu = ({
    msg: e
  }) => Object(vc.jsxs)("div", {
    id: "game-error",
    children: [Object(vc.jsx)("img", {
      id: "game-error-icon",
      src: cc,
      alt: ""
    }), Object(vc.jsx)("br", {}), Object(vc.jsx)("br", {}), Object(vc.jsx)("div", {
      id: "game-error-title",
      children: "Critical Error"
    }), Object(vc.jsx)("br", {}), Object(vc.jsxs)("div", {
      id: "game-error-message",
      children: ["Apologies - please click below to continue with a different generation seed. Your distance progress will carry over.", Object(vc.jsx)("br", {}), Object(vc.jsx)("br", {}), "This error has been recorded for investigation."]
    }), Object(vc.jsx)("br", {}), Object(vc.jsx)("br", {}), Object(vc.jsx)("div", {
      id: "game-error-reload",
      onMouseDown: () => {
        window.localStorage.setItem("restore-progress", si.vehicleIndex - si.initIndex + jh.accumulatedProgress);
        Ve(null, true);
      },
      children: "reload"
    })]
  });
  var fu = uu;
  const bu = () => Object(vc.jsx)("div", {
    className: "App",
    children: Object(vc.jsx)(fu, {})
  });
  function Au() {
    return Object(vc.jsx)(bu, {});
  }
  i(28);
  i(3);
  i(55);
  vc.Fragment;
  vc.Fragment;
  vc.Fragment;
  i(56);
  const yu = {
    sessionCount: 0,
    pastSessionCount: 0,
    averages: {
      duration: 0,
      distance: 0,
      resetCount: 0,
      skins: {},
      difficultyResets: {
        easy: 0,
        normal: 0,
        hard: 0
      },
      skinChanges: 0,
      weatherChanges: 0,
      vehicleChanges: 0,
      driveModeChanges: 0,
      cruiseControlSpeed: 0,
      fps: 0,
      autodriveTime: 0
    },
    maxes: {
      duration: 0,
      distance: 0
    },
    cumulatives: {
      difficulty: {
        easy: 0,
        normal: 0,
        hard: 0
      },
      totalVisits: 0,
      viewDistance: [],
      detailLevel: [],
      returningPlayers: 0,
      revisits: 0,
      skinTimes: {},
      driveModeTimes: {},
      stickySteer: 0,
      cruiseControlUses: 0,
      browser: {},
      hourlyVisits: [],
      lowFPS: 0,
      lowFPSBrowser: {},
      lowFPSResolution: {},
      lowFPSView: [0, 0, 0, 0],
      lowFPSDetail: [0, 0, 0, 0],
      location: {}
    },
    poorPerformance: [],
    activeSessions: {},
    feedback: [],
    quarterlyActiveSessions: [],
    quarterlyCumulativeSessions: [],
    pastSessions: [],
    upTime: 0
  };
  new class {
    constructor() {
      this.connected = false;
      this.sessionCount = 0;
      this.pastSessionCount = 0;
      this.averages = {
        duration: 0,
        distance: 0,
        resetCount: 0,
        skins: {},
        difficultyResets: {
          easy: 0,
          normal: 0,
          hard: 0
        },
        skinChanges: 0,
        weatherChanges: 0,
        vehicleChanges: 0,
        driveModeChanges: 0,
        autodriveTime: 0
      };
      this.maxes = {
        duration: 0,
        distance: 0
      };
      this.cumulatives = {
        totalVisits: 0,
        revisits: 0,
        mobileVisits: 0,
        returningPlayers: 0,
        difficulty: {
          easy: 0,
          normal: 0,
          hard: 0
        },
        viewDistance: [],
        detailLevel: [],
        skinTimes: {},
        driveModeTimes: {},
        hourlyVisits: [],
        browser: {}
      };
      this.activeSessions = {};
      this.feedback = [];
      this.quarterlyActiveSessions = [];
      this.quarterlyCumulativeSessions = [];
      this.poorPerformance = [];
      this.pastSessions = [];
      this.upTime = 0;
      this.callbacks = {};
      this.setConnected = () => {};
      for (let e in yu) {
        this.callbacks[e] = () => {};
      }
    }
    initialise() {
      if (!this.connected) {
        console.log("yada yada");
        this.socket = Object(Lh.a)(Eh);
        this.socket.on("connect", () => {
          console.log("Got connect");
          this.socket.emit("request-dash", window.location.hash.slice(1));
        });
        this.socket.on("connect_error", () => {
          this.setConnected(false);
        });
        this.socket.on("disconnect", () => {
          this.setConnected(false);
        });
        this.socket.on("authenticated", e => {
          console.log("Authenticated");
          console.log(e);
          this.connected = true;
          this.setConnected(true);
          this.parseData(e);
        });
        this.socket.on("dash-update", e => {
          this.parseData(e);
        });
      }
    }
    parseData(e) {
      for (let t in e) {
        if (t !== "dashSessionCount" && t !== "dashSessions") {
          this[t] = e[t];
          if (t == "averages") {
            e.averages.autodriveTime = Iu(e.averages.autodriveTime);
            e.averages.duration = Iu(e.averages.duration);
          }
          this.callbacks[t](this[t]);
        }
      }
    }
    addCallback(e, t) {
      this.callbacks[e] = t;
    }
  }();
  function Iu(e) {
    let t = e / 1000;
    let i = t / 60;
    t %= 60;
    let s = i / 60;
    i %= 60;
    return Su(Math.floor(s)) + ":" + Su(Math.floor(i)) + ":" + Su(Math.floor(t));
  }
  function Su(e) {
    if (e < 10) {
      return "0" + e;
    } else {
      return "" + e;
    }
  }
  Math.PI;
  const Mu = {
    layer: 0,
    d: 0,
    h: 0,
    sq: 0,
    sqb: 0,
    wx: 0,
    wz: 0,
    ox: 0,
    oz: 0,
    px: 0,
    pz: 0,
    cell: null,
    ix: 0,
    iz: 0,
    depth: 0
  };
  new r.D({
    vertexColors: true
  });
  new r.Q({
    uniforms: {
      groundCol: {
        value: new r.i(4473924)
      }
    },
    vertexShader: "\n  attribute float gradient;\n\n  varying vec4 col;\n\n  varying float height;\n  varying float vGradient;\n\n  void main() {\n    vec4 wPos = modelMatrix * vec4( position, 1.0 );\n\n    // col.x = 0.5;\n    // col.y = wPos.y / 1000.0; // Height range between black and white // doesn't get used\n    // col.z = 0.5;\n    // col.w = 1.0;\n\n    height = wPos.y / 200.0; // clamp between 0 and 1 if possible? choose something matched to scene, 200m max range\n\n    vGradient = gradient;\n\n    gl_Position = projectionMatrix * modelViewMatrix * vec4( position.x, 0.0, position.z, 1.0 );\n  }\n",
    fragmentShader: "\n\nvarying vec4 col;\nvarying float height;\nvarying float vGradient;\n\nvoid main() {\n\n  float hh = mod(height * 200.0, 5.0); // mod is spacing between lines, height converted back to metres\n\n  // swap - and pos tan for whack art\n  // Use atan for more accurate version\n\n  float boundA = 0.1 + vGradient * 0.25;// + tan(vGradient);//*vGradient*0.25;\n\n  float addB = 0.1 + vGradient * 0.25;\n  float boundB = 5.0 - addB;\n\n  if(hh < boundA) {\n    if(hh < boundA * 0.6) {\n      hh = 0.0;\n    } else {\n      hh = (hh - boundA * 0.6) / (boundA * 0.4);\n    }\n  } else if(hh > boundB) {\n    if(hh > 5.0 - (addB * 0.4)) {\n      hh = 1.0 - (hh - (addB * 0.4)) / (addB * 0.6);\n    } else {\n      hh = 1.0;\n    }\n  } else {\n    hh = 1.0;\n  }\n\n  vec3 base = vec3(0.0, 0.0, 0.0);\n  // vec3 base = vec3(height);\n  vec3 topo = vec3(hh, hh, hh);\n\n  gl_FragColor = vec4(mix(base, topo, 1.0), 1.0);\n}\n\n"
  });
  new r.a(16777215, 0.1);
  new r.s(16777215, 16777215, 0.2);
  new r.j(16777215, 0.6);
  var Du = e => {
    if (e && e instanceof Function) {
      i.e(3).then(i.bind(null, 58)).then(({
        getCLS: t,
        getFID: i,
        getFCP: s,
        getLCP: n,
        getTTFB: a
      }) => {
        t(e);
        i(e);
        s(e);
        n(e);
        a(e);
      });
    }
  };
  o.a.render(Object(vc.jsx)(n.a.StrictMode, {
    children: Object(vc.jsx)(Au, {})
  }), document.getElementById("root"));
  Du();
}], [[57, 1, 2]]]);