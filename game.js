(() => {
  "use strict";

  // =======================
  // Game State
  // =======================
  const STORAGE_KEYS = {
    highScore: "commitSprint.highScore",
    bestRunTime: "commitSprint.bestRunTime",
  };

  const THEME = {
    bgTop: "#090c10",
    bgMid: "#11161d",
    bgBottom: "#171d26",
    grid: "rgba(197, 212, 228, 0.06)",
    graph: "rgba(197, 212, 228, 0.12)",
    graphNode: "rgba(223, 233, 244, 0.5)",
    ground: "#1a212b",
    groundLine: "#d6e1ec",
    groundLane: "rgba(214, 225, 236, 0.18)",
    player: "#f2f7fd",
    playerCut: "rgba(14, 18, 23, 0.75)",
    obstacleFill: "#1a232d",
    obstacleStroke: "#d4dfeb",
    obstacleHeader: "#273340",
    obstacleCode: "rgba(214, 225, 236, 0.68)",
    obstacleSubtle: "rgba(214, 225, 236, 0.35)",
    chipFill: "rgba(9, 12, 16, 0.74)",
    chipText: "rgba(236, 244, 252, 0.78)",
    glow: "rgba(236, 244, 252, 0.1)",
  };

  const OBSTACLE_TYPES = [
    {
      label: "merge conflict",
      style: "conflict",
      chip: "<<<<<<<",
      minW: 46,
      maxW: 64,
      minH: 40,
      maxH: 62,
      weight: 1.2,
    },
    {
      label: "null ref",
      style: "terminal",
      chip: "TypeError",
      minW: 42,
      maxW: 62,
      minH: 38,
      maxH: 58,
      weight: 1.1,
    },
    {
      label: "lint wall",
      style: "lint",
      chip: "eslint",
      minW: 26,
      maxW: 36,
      minH: 30,
      maxH: 50,
      weight: 0.95,
    },
    {
      label: "failing ci",
      style: "pipeline",
      chip: "check 1/4",
      minW: 46,
      maxW: 68,
      minH: 34,
      maxH: 54,
      weight: 1.0,
    },
    {
      label: "breaking api",
      style: "brace",
      chip: "major",
      minW: 44,
      maxW: 62,
      minH: 38,
      maxH: 58,
      weight: 0.9,
    },
    {
      label: "flaky test",
      style: "stack",
      chip: "rerun x4",
      minW: 42,
      maxW: 60,
      minH: 34,
      maxH: 52,
      weight: 0.95,
    },
  ];

  const POWER_UP_TYPES = [
    { id: "hotfix", label: "hotfix", effect: "shield" },
    { id: "coffee", label: "coffee", effect: "slow" },
  ];

  const STATUS_LINES = [
    "tests passing",
    "build queued",
    "cache hit",
    "deployed to staging",
    "review requested",
    "rebase in progress",
    "shipit received",
    "works on my machine",
    "npm install... still",
    "lgtm from future you",
    "artifact uploaded",
    "rollback not required",
  ];

  const JUMP_KEYS = new Set(["Space", "ArrowUp"]);

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const scoreValueEl = document.getElementById("scoreValue");
  const bestValueEl = document.getElementById("bestValue");
  const statusLineEl = document.getElementById("statusLine");
  const shieldBadgeEl = document.getElementById("shieldBadge");
  const eventBadgeEl = document.getElementById("eventBadge");
  const overlayEl = document.getElementById("overlay");
  const overlayMessageEl = document.getElementById("overlayMessage");
  const overlayBestEl = document.getElementById("overlayBest");
  const overlayRunTimeEl = document.getElementById("overlayRunTime");
  const resetBestBtn = document.getElementById("resetBestBtn");

  const gsapRef = window.gsap || null;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let prefersReducedMotion = motionQuery.matches;

  const state = {
    phase: "ready", // ready | running | crashed | gameover
    time: 0,
    runTime: 0,
    distance: 0,
    score: 0,
    speed: 0,
    difficulty: 0,
    highScore: 0,
    bestRunTime: 0,
    lastRunScore: 0,
    lastRunTime: 0,
    freezeTimer: 0,
    flashTimer: 0,
    cameraShake: 0,
    slowMoTimer: 0,
    statusTimer: 0,
    statusText: STATUS_LINES[0],
    newBestAnnounced: false,
    spawnObstacleTimer: 0,
    spawnPowerTimer: 0,
    groundY: 0,
    viewport: { w: 0, h: 0, dpr: 1 },
    player: {
      x: 0,
      y: 0,
      w: 14,
      h: 30,
      vy: 0,
      onGround: true,
    },
    obstacles: [],
    powerUps: [],
    shield: 0,
    input: {
      downKey: false,
      downTouch: false,
      touchDropTimer: null,
    },
  };

  let badgeTimeout = null;
  let lastFrame = performance.now();

  loadPersistentStats();
  resizeCanvas();
  resetRun(true);
  showOverlay("Press Space / Tap to start");
  updateHud();
  bindEvents();

  requestAnimationFrame(frame);

  // =======================
  // Input
  // =======================
  function bindEvents() {
    const onMotionChange = (event) => {
      prefersReducedMotion = event.matches;
    };

    if ("addEventListener" in motionQuery) {
      motionQuery.addEventListener("change", onMotionChange);
    } else if ("addListener" in motionQuery) {
      motionQuery.addListener(onMotionChange);
    }

    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp, { passive: false });
    window.addEventListener("resize", resizeCanvas);

    canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
    canvas.addEventListener("pointerup", onPointerRelease);
    canvas.addEventListener("pointercancel", onPointerRelease);
    canvas.addEventListener("pointerleave", onPointerLeave);

    resetBestBtn.addEventListener("click", confirmResetBest);
  }

  function onKeyDown(event) {
    if (JUMP_KEYS.has(event.code)) {
      event.preventDefault();
      if (!event.repeat) {
        handlePrimaryAction();
      }
      return;
    }

    if (event.code === "ArrowDown") {
      event.preventDefault();
      state.input.downKey = true;
      return;
    }

    if (event.code === "KeyR") {
      event.preventDefault();
      if (!event.repeat) {
        restartRun();
      }
      return;
    }

    if (event.code === "KeyH") {
      event.preventDefault();
      if (!event.repeat) {
        confirmResetBest();
      }
    }
  }

  function onKeyUp(event) {
    if (event.code === "ArrowDown") {
      event.preventDefault();
      state.input.downKey = false;
    }
  }

  function onPointerDown(event) {
    if (event.pointerType === "touch") {
      event.preventDefault();
    }

    handlePrimaryAction();

    if (event.pointerType === "touch") {
      clearTouchDropTimer();
      state.input.touchDropTimer = window.setTimeout(() => {
        state.input.downTouch = true;
      }, 220);
    }
  }

  function onPointerRelease() {
    clearTouchDropTimer();
    state.input.downTouch = false;
  }

  function onPointerLeave(event) {
    if (event.pointerType === "touch") {
      onPointerRelease();
    }
  }

  function clearTouchDropTimer() {
    if (state.input.touchDropTimer) {
      clearTimeout(state.input.touchDropTimer);
      state.input.touchDropTimer = null;
    }
  }

  function handlePrimaryAction() {
    if (state.phase === "ready" || state.phase === "gameover" || state.phase === "crashed") {
      startRun();
      jump();
      return;
    }

    if (state.phase === "running" && state.player.onGround) {
      jump();
    }
  }

  function restartRun() {
    startRun();
  }

  function startRun() {
    resetRun(false);
    state.phase = "running";
    setStatus("sprint started");
    hideOverlay();
  }

  // =======================
  // Physics
  // =======================
  function jump() {
    if (!state.player.onGround) return;

    state.player.vy = prefersReducedMotion ? -760 : -860;
    state.player.onGround = false;
  }

  function updatePlayer(dt) {
    const gravity = prefersReducedMotion ? 2050 : 2450;
    const fastDrop = state.input.downKey || state.input.downTouch;
    const gravityScale = fastDrop && !state.player.onGround ? 2 : 1;

    state.player.vy += gravity * gravityScale * dt;
    state.player.y += state.player.vy * dt;

    const floorY = state.groundY - state.player.h;
    if (state.player.y >= floorY) {
      state.player.y = floorY;
      state.player.vy = 0;
      state.player.onGround = true;
      state.input.downTouch = false;
    }
  }

  // =======================
  // Spawner
  // =======================
  function nextObstacleDelay() {
    const minDelay = lerp(1.25, 0.58, state.difficulty);
    const maxDelay = lerp(1.95, 1.08, state.difficulty);
    return rand(minDelay, maxDelay);
  }

  function nextPowerDelay() {
    const minDelay = prefersReducedMotion ? 16 : 12;
    const maxDelay = prefersReducedMotion ? 24 : 19;
    return rand(minDelay, maxDelay);
  }

  function spawnObstacle() {
    const type = weightedPick(OBSTACLE_TYPES);
    const width = Math.round(rand(type.minW, type.maxW));
    const height = Math.round(rand(type.minH, type.maxH));

    state.obstacles.push({
      x: state.viewport.w + rand(24, 100),
      width,
      height,
      style: type.style,
      label: type.label,
      chip: type.chip,
      variant: Math.floor(rand(0, 3)),
      showChip: Math.random() < 0.84,
    });
  }

  function spawnPowerUp() {
    if (state.shield > 0 && Math.random() < 0.7) {
      return;
    }

    const type = POWER_UP_TYPES[Math.floor(Math.random() * POWER_UP_TYPES.length)];
    state.powerUps.push({
      x: state.viewport.w + rand(90, 220),
      y: state.groundY - rand(70, 148),
      r: 9,
      type,
    });
  }

  function updateSpawner(dt) {
    state.spawnObstacleTimer -= dt;
    if (state.spawnObstacleTimer <= 0) {
      spawnObstacle();
      state.spawnObstacleTimer = nextObstacleDelay();
    }

    state.spawnPowerTimer -= dt;
    if (state.spawnPowerTimer <= 0) {
      spawnPowerUp();
      state.spawnPowerTimer = nextPowerDelay();
    }
  }

  // =======================
  // Render
  // =======================
  function render() {
    ctx.save();

    if (!prefersReducedMotion && state.cameraShake > 0) {
      const strength = state.cameraShake * 18;
      ctx.translate(
        (Math.random() * 2 - 1) * strength,
        (Math.random() * 2 - 1) * strength * 0.42
      );
    }

    drawBackground();
    drawGround();
    drawPowerUps();
    drawObstacles();
    drawPlayer();
    drawFeedback();

    ctx.restore();
  }

  function drawBackground() {
    const w = state.viewport.w;
    const h = state.viewport.h;
    const horizonY = state.groundY - 88;

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, THEME.bgTop);
    sky.addColorStop(0.55, THEME.bgMid);
    sky.addColorStop(1, THEME.bgBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const gridVisible = state.phase !== "running" || Math.floor(state.runTime / 7) % 2 === 0;
    if (gridVisible) {
      const gridSize = 52;
      const offset = state.phase === "running" && !prefersReducedMotion
        ? (state.distance * 2.4) % gridSize
        : 0;

      ctx.strokeStyle = THEME.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();

      for (let x = -gridSize + offset; x < w + gridSize; x += gridSize) {
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, horizonY + 30);
      }

      for (let y = 20; y < horizonY + 30; y += gridSize) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(w, Math.round(y) + 0.5);
      }

      ctx.stroke();
    }

    const graphStep = 84;
    const graphOffset = state.phase === "running" && !prefersReducedMotion
      ? (state.distance * 2.9) % graphStep
      : 0;

    ctx.strokeStyle = THEME.graph;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = -graphStep + graphOffset; x < w + graphStep; x += graphStep) {
      const leftLane = Math.floor(x / graphStep);
      const y1 = horizonY + (leftLane % 2 === 0 ? -12 : 6);
      const y2 = horizonY + ((leftLane + 1) % 2 === 0 ? -12 : 6);
      ctx.moveTo(x, y1);
      ctx.lineTo(x + graphStep, y2);
    }

    ctx.stroke();

    ctx.fillStyle = THEME.graphNode;
    for (let x = -graphStep + graphOffset; x < w + graphStep; x += graphStep) {
      const lane = Math.floor(x / graphStep);
      const y = horizonY + (lane % 2 === 0 ? -12 : 6);
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = "rgba(214, 225, 236, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 20.5);
    ctx.lineTo(w, horizonY + 20.5);
    ctx.stroke();
  }

  function drawGround() {
    const w = state.viewport.w;
    const h = state.viewport.h;

    ctx.fillStyle = THEME.ground;
    ctx.fillRect(0, state.groundY, w, h - state.groundY);

    const laneOffset = state.phase === "running" && !prefersReducedMotion
      ? (state.distance * 6.3) % 64
      : 0;

    ctx.fillStyle = THEME.groundLane;
    for (let x = -64 + laneOffset; x < w + 64; x += 64) {
      ctx.fillRect(Math.round(x), state.groundY + 16, 30, 2);
      ctx.fillRect(Math.round(x + 40), state.groundY + 16, 8, 2);
    }

    ctx.fillStyle = "rgba(214, 225, 236, 0.3)";
    ctx.font = "9px Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    for (let x = -96 + laneOffset; x < w + 96; x += 128) {
      ctx.fillText("{}", Math.round(x), state.groundY + 24);
    }

    ctx.strokeStyle = THEME.groundLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, state.groundY + 0.5);
    ctx.lineTo(w, state.groundY + 0.5);
    ctx.stroke();
  }

  function drawPlayer() {
    const p = state.player;
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const w = p.w;
    const h = p.h;

    ctx.fillStyle = "rgba(4, 6, 8, 0.3)";
    ctx.fillRect(x - 2, state.groundY + 2, w + 8, 4);

    ctx.fillStyle = THEME.player;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w, y + 5);
    ctx.lineTo(x + w - 4, y);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();

    const blink = state.phase !== "running" || Math.floor(state.time * 3.2) % 2 === 0;
    if (blink) {
      ctx.fillStyle = THEME.playerCut;
      ctx.fillRect(x + w - 2, y + 4, 1, h - 8);
    }

    if (state.shield > 0) {
      ctx.strokeStyle = "rgba(201, 226, 255, 0.9)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 3.5, y - 3.5, w + 7, h + 7);
    }
  }

  function drawObstacles() {
    for (const obstacle of state.obstacles) {
      const x = Math.round(obstacle.x);
      const y = state.groundY - obstacle.height;
      const w = obstacle.width;
      const h = obstacle.height;

      ctx.fillStyle = "rgba(0, 0, 0, 0.26)";
      ctx.fillRect(x + 2, state.groundY + 2, w - 3, 3);

      if (obstacle.style === "stack") {
        drawCardShell(x + 3, y + 3, w, h, 3, "rgba(120, 136, 154, 0.35)");
      }

      drawCardShell(x, y, w, h, 3, THEME.obstacleFill);

      switch (obstacle.style) {
        case "terminal":
          drawTerminalFace(x, y, w, h, obstacle);
          break;
        case "conflict":
          drawConflictFace(x, y, w, h, obstacle);
          break;
        case "lint":
          drawLintFace(x, y, w, h, obstacle);
          break;
        case "pipeline":
          drawPipelineFace(x, y, w, h, obstacle);
          break;
        case "brace":
          drawBraceFace(x, y, w, h, obstacle);
          break;
        default:
          drawTerminalFace(x, y, w, h, obstacle);
      }

      if (obstacle.showChip && w >= 36) {
        drawChip(x + 6, y + 6, w - 12, obstacle.chip);
      }
    }
  }

  function drawTerminalFace(x, y, w, h, obstacle) {
    drawHeaderBar(x, y, w);

    const lines = 3 + (obstacle.variant % 2);
    const startY = y + 14;
    for (let i = 0; i < lines; i += 1) {
      const lineY = startY + i * 8;
      if (lineY > y + h - 6) break;
      const lineW = Math.max(8, w - 14 - i * 6);
      ctx.fillStyle = i === 1 ? THEME.obstacleSubtle : THEME.obstacleCode;
      ctx.fillRect(x + 7, lineY, lineW, 2);
    }
  }

  function drawConflictFace(x, y, w, h, obstacle) {
    drawHeaderBar(x, y, w);

    ctx.strokeStyle = THEME.obstacleCode;
    ctx.lineWidth = 1;

    const centerX = x + w * 0.5;
    ctx.beginPath();
    ctx.moveTo(centerX, y + 10);
    ctx.lineTo(centerX, y + h - 5);
    ctx.stroke();

    ctx.font = "9px Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = THEME.obstacleCode;
    ctx.fillText("<<<<", x + 8, y + h * 0.56);
    ctx.fillText(">>>>", x + w * 0.5 + 4, y + h * 0.56);

    ctx.strokeStyle = THEME.obstacleSubtle;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + h - 10);
    ctx.lineTo(x + w - 8, y + h - 10);
    ctx.stroke();
  }

  function drawLintFace(x, y, w, h) {
    drawHeaderBar(x, y, w);

    const bars = Math.max(3, Math.floor(h / 8));
    ctx.fillStyle = THEME.obstacleCode;
    for (let i = 0; i < bars; i += 1) {
      const rowY = y + 12 + i * 7;
      if (rowY > y + h - 4) break;
      const rowW = i % 2 === 0 ? w - 12 : w - 18;
      ctx.fillRect(x + 6, rowY, rowW, 2);
    }

    ctx.fillStyle = "rgba(214, 225, 236, 0.82)";
    ctx.fillRect(x + w - 10, y + h - 12, 4, 4);
  }

  function drawPipelineFace(x, y, w, h) {
    drawHeaderBar(x, y, w);

    const barX = x + 8;
    const barW = w - 16;
    const rowY = y + 14;

    ctx.fillStyle = "rgba(214, 225, 236, 0.28)";
    ctx.fillRect(barX, rowY, barW, 4);
    ctx.fillRect(barX, rowY + 9, barW, 4);
    ctx.fillRect(barX, rowY + 18, barW, 4);

    ctx.fillStyle = "rgba(214, 225, 236, 0.7)";
    ctx.fillRect(barX, rowY, barW * 0.92, 4);
    ctx.fillRect(barX, rowY + 9, barW * 0.48, 4);

    ctx.fillStyle = "rgba(214, 225, 236, 0.9)";
    ctx.fillRect(barX + barW * 0.5 - 2, rowY + 18, 4, 4);
  }

  function drawBraceFace(x, y, w, h) {
    drawHeaderBar(x, y, w);

    ctx.font = "700 20px Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(214, 225, 236, 0.8)";

    const midY = y + h * 0.58;
    ctx.fillText("{", x + w * 0.32, midY);
    ctx.fillText("}", x + w * 0.68, midY);

    ctx.strokeStyle = THEME.obstacleSubtle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + h - 8);
    ctx.lineTo(x + w - 8, y + h - 8);
    ctx.stroke();
  }

  function drawHeaderBar(x, y, w) {
    ctx.fillStyle = THEME.obstacleHeader;
    roundRectPath(x + 1, y + 1, w - 2, 9, 2);
    ctx.fill();

    ctx.fillStyle = "rgba(236, 244, 252, 0.7)";
    ctx.beginPath();
    ctx.arc(x + 6, y + 5, 1.1, 0, Math.PI * 2);
    ctx.arc(x + 10, y + 5, 1.1, 0, Math.PI * 2);
    ctx.arc(x + 14, y + 5, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCardShell(x, y, w, h, radius, fillStyle) {
    ctx.fillStyle = fillStyle;
    roundRectPath(x, y, w, h, radius);
    ctx.fill();

    ctx.strokeStyle = THEME.obstacleStroke;
    ctx.lineWidth = 1;
    roundRectPath(x + 0.5, y + 0.5, w - 1, h - 1, radius);
    ctx.stroke();
  }

  function drawChip(x, y, maxW, text) {
    const chipText = String(text).slice(0, 18);
    const chipW = Math.min(maxW, Math.max(28, chipText.length * 5.2 + 8));

    ctx.fillStyle = THEME.chipFill;
    roundRectPath(x, y, chipW, 10, 2);
    ctx.fill();

    ctx.font = "8px Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = THEME.chipText;
    ctx.fillText(chipText, x + chipW * 0.5, y + 5.5);
  }

  function drawPowerUps() {
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.font = "9px Menlo, Monaco, Consolas, monospace";

    for (const item of state.powerUps) {
      const wobble = prefersReducedMotion ? 0 : Math.sin(state.time * 5 + item.x * 0.05) * 0.9;
      const radius = item.r + wobble;

      ctx.beginPath();
      ctx.arc(item.x, item.y, radius + 3, 0, Math.PI * 2);
      ctx.fillStyle = THEME.glow;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(214, 225, 236, 0.2)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(214, 225, 236, 0.95)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "rgba(214, 225, 236, 0.72)";
      ctx.fillText(item.type.label, item.x, item.y - radius - 4);
    }
  }

  function drawFeedback() {
    if (state.flashTimer > 0) {
      const alpha = clamp(state.flashTimer / 0.22, 0, 1) * 0.22;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.fillRect(0, 0, state.viewport.w, state.viewport.h);
    }

    if (state.slowMoTimer > 0 && state.phase === "running") {
      const alpha = 0.04 + Math.sin(state.time * 8) * 0.02;
      ctx.strokeStyle = `rgba(214, 225, 236, ${clamp(alpha, 0.02, 0.08)})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, state.viewport.w - 2, state.viewport.h - 2);
    }
  }

  // =======================
  // Persistence
  // =======================
  function loadPersistentStats() {
    try {
      const savedHigh = Number(localStorage.getItem(STORAGE_KEYS.highScore));
      const savedBestRun = Number(localStorage.getItem(STORAGE_KEYS.bestRunTime));

      state.highScore = Number.isFinite(savedHigh) && savedHigh > 0 ? Math.floor(savedHigh) : 0;
      state.bestRunTime = Number.isFinite(savedBestRun) && savedBestRun > 0 ? savedBestRun : 0;
    } catch (_error) {
      state.highScore = 0;
      state.bestRunTime = 0;
    }
  }

  function savePersistentStats() {
    try {
      localStorage.setItem(STORAGE_KEYS.highScore, String(state.highScore));
      localStorage.setItem(STORAGE_KEYS.bestRunTime, String(state.bestRunTime));
    } catch (_error) {
      // Ignore storage failures.
    }
  }

  function confirmResetBest() {
    const shouldReset = window.confirm("Reset high score and best run time?");
    if (!shouldReset) return;

    state.highScore = 0;
    state.bestRunTime = 0;
    savePersistentStats();
    updateHud();
    showEventBadge("BEST RESET", 0.9);
  }

  // =======================
  // Core Loop
  // =======================
  function frame(now) {
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  function update(dt) {
    state.time += dt;
    state.flashTimer = Math.max(0, state.flashTimer - dt);
    state.cameraShake = Math.max(0, state.cameraShake - dt);

    if (state.phase === "running") {
      updateRunning(dt);
    } else if (state.phase === "crashed") {
      state.freezeTimer -= dt;
      if (state.freezeTimer <= 0) {
        finishCrash();
      }
    }

    updateHud();
  }

  function updateRunning(dt) {
    state.runTime += dt;
    state.difficulty = clamp(state.runTime / (prefersReducedMotion ? 140 : 95), 0, 1);
    state.speed = currentSpeed();

    let worldSpeed = state.speed;
    if (state.slowMoTimer > 0) {
      state.slowMoTimer = Math.max(0, state.slowMoTimer - dt);
      worldSpeed *= 0.82;
    }

    state.distance += worldSpeed * dt * 0.1;
    state.score = Math.floor(state.distance);

    if (state.score > state.highScore) {
      state.highScore = state.score;
      savePersistentStats();
      if (!state.newBestAnnounced) {
        state.newBestAnnounced = true;
        showEventBadge("NEW BEST", 1);
      }
    }

    updateStatusLine(dt);
    updatePlayer(dt);
    updateSpawner(dt);
    moveObstacles(dt, worldSpeed);
    movePowerUps(dt, worldSpeed);
    resolvePowerUpPickup();
    resolveObstacleHit();
  }

  function currentSpeed() {
    const base = prefersReducedMotion ? 205 : 238;
    const accel = prefersReducedMotion ? 3.6 : 5.9;
    const max = prefersReducedMotion ? 360 : 520;
    return clamp(base + state.runTime * accel, base, max);
  }

  function updateStatusLine(dt) {
    state.statusTimer -= dt;
    if (state.statusTimer > 0) return;

    const next = STATUS_LINES[Math.floor(Math.random() * STATUS_LINES.length)];
    setStatus(next);
    state.statusTimer = rand(8.8, 11.8);
  }

  function setStatus(text) {
    state.statusText = text;
    statusLineEl.textContent = text;

    if (gsapRef && !prefersReducedMotion) {
      gsapRef.killTweensOf(statusLineEl);
      gsapRef.fromTo(
        statusLineEl,
        { opacity: 0.45 },
        { opacity: 0.95, duration: 0.14, yoyo: true, repeat: 1, ease: "sine.out" }
      );
    }
  }

  function moveObstacles(dt, worldSpeed) {
    for (let i = state.obstacles.length - 1; i >= 0; i -= 1) {
      const obstacle = state.obstacles[i];
      obstacle.x -= worldSpeed * dt;
      if (obstacle.x + obstacle.width < -4) {
        state.obstacles.splice(i, 1);
      }
    }
  }

  function movePowerUps(dt, worldSpeed) {
    for (let i = state.powerUps.length - 1; i >= 0; i -= 1) {
      const item = state.powerUps[i];
      item.x -= worldSpeed * dt * 0.96;
      if (item.x + item.r < -4) {
        state.powerUps.splice(i, 1);
      }
    }
  }

  function resolveObstacleHit() {
    const p = state.player;

    for (let i = 0; i < state.obstacles.length; i += 1) {
      const obstacle = state.obstacles[i];
      const obstacleTop = state.groundY - obstacle.height;
      const hit = rectIntersect(
        p.x,
        p.y,
        p.w,
        p.h,
        obstacle.x,
        obstacleTop,
        obstacle.width,
        obstacle.height
      );

      if (!hit) continue;

      if (state.shield > 0) {
        state.shield = 0;
        state.obstacles.splice(i, 1);
        state.flashTimer = Math.max(state.flashTimer, 0.09);
        setStatus("hotfix absorbed impact");
        showEventBadge("PATCHED", 0.8);
        return;
      }

      triggerCrash();
      return;
    }
  }

  function resolvePowerUpPickup() {
    const p = state.player;

    for (let i = 0; i < state.powerUps.length; i += 1) {
      const item = state.powerUps[i];
      const picked = circleRectIntersect(item.x, item.y, item.r, p.x, p.y, p.w, p.h);
      if (!picked) continue;

      if (item.type.effect === "shield") {
        state.shield = 1;
        showEventBadge("HOTFIX +1", 0.9);
        setStatus("hotfix staged");
      } else {
        state.slowMoTimer = 3;
        showEventBadge("COFFEE MODE", 0.9);
        setStatus("focus mode enabled");
      }

      state.flashTimer = Math.max(state.flashTimer, 0.08);
      state.powerUps.splice(i, 1);
      return;
    }
  }

  function triggerCrash() {
    state.phase = "crashed";
    state.freezeTimer = 0.1;
    state.flashTimer = Math.max(state.flashTimer, 0.22);
    state.cameraShake = prefersReducedMotion ? 0 : 0.16;
    setStatus("pipeline failed");
  }

  function finishCrash() {
    state.phase = "gameover";
    state.lastRunScore = state.score;
    state.lastRunTime = state.runTime;

    let changed = false;

    if (state.lastRunScore > state.highScore) {
      state.highScore = state.lastRunScore;
      changed = true;
    }

    if (state.lastRunTime > state.bestRunTime) {
      state.bestRunTime = state.lastRunTime;
      changed = true;
    }

    if (changed) {
      savePersistentStats();
    }

    showOverlay("Press Space / Tap to restart");
  }

  function resetRun(isBoot) {
    state.runTime = 0;
    state.distance = 0;
    state.score = 0;
    state.speed = 0;
    state.difficulty = 0;
    state.freezeTimer = 0;
    state.flashTimer = 0;
    state.cameraShake = 0;
    state.slowMoTimer = 0;
    state.statusTimer = rand(8.8, 11.8);
    state.newBestAnnounced = false;
    state.spawnObstacleTimer = nextObstacleDelay();
    state.spawnPowerTimer = nextPowerDelay();
    state.obstacles = [];
    state.powerUps = [];
    state.shield = 0;
    state.input.downKey = false;
    state.input.downTouch = false;
    clearTouchDropTimer();

    state.player.vy = 0;
    state.player.onGround = true;
    state.player.y = state.groundY - state.player.h;

    setStatus("tests passing");

    if (isBoot) {
      state.phase = "ready";
    }
  }

  function showOverlay(message) {
    overlayMessageEl.textContent = message;
    overlayEl.classList.remove("hidden");

    if (gsapRef && !prefersReducedMotion) {
      gsapRef.killTweensOf(overlayEl);
      gsapRef.fromTo(
        overlayEl,
        { opacity: 0 },
        { opacity: 1, duration: 0.16, ease: "power1.out" }
      );
    }
  }

  function hideOverlay() {
    if (gsapRef && !prefersReducedMotion) {
      gsapRef.killTweensOf(overlayEl);
      gsapRef.to(overlayEl, {
        opacity: 0,
        duration: 0.12,
        ease: "power1.in",
        onComplete: () => overlayEl.classList.add("hidden"),
      });
      return;
    }

    overlayEl.classList.add("hidden");
  }

  function showEventBadge(text, durationSec) {
    if (badgeTimeout) {
      clearTimeout(badgeTimeout);
      badgeTimeout = null;
    }

    eventBadgeEl.hidden = false;
    eventBadgeEl.textContent = text;

    if (gsapRef && !prefersReducedMotion) {
      gsapRef.killTweensOf(eventBadgeEl);
      gsapRef.fromTo(
        eventBadgeEl,
        { opacity: 0, y: 8, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.12, ease: "power1.out" }
      );

      gsapRef.to(eventBadgeEl, {
        opacity: 0,
        duration: 0.22,
        delay: durationSec,
        ease: "power1.in",
        onComplete: () => {
          eventBadgeEl.hidden = true;
        },
      });
      return;
    }

    eventBadgeEl.style.opacity = "1";
    badgeTimeout = window.setTimeout(() => {
      eventBadgeEl.hidden = true;
    }, (durationSec + 0.08) * 1000);
  }

  function updateHud() {
    scoreValueEl.textContent = String(state.score);
    bestValueEl.textContent = String(state.highScore);
    overlayBestEl.textContent = String(state.highScore);

    if (state.shield > 0) {
      shieldBadgeEl.hidden = false;
      shieldBadgeEl.textContent = "shield x1";
    } else if (state.slowMoTimer > 0) {
      shieldBadgeEl.hidden = false;
      shieldBadgeEl.textContent = `coffee ${state.slowMoTimer.toFixed(1)}s`;
    } else {
      shieldBadgeEl.hidden = true;
    }

    if (state.phase === "gameover") {
      overlayRunTimeEl.textContent = `Last run: ${state.lastRunScore} pts · ${state.lastRunTime.toFixed(1)}s`;
      return;
    }

    if (state.bestRunTime > 0) {
      overlayRunTimeEl.textContent = `Best run: ${state.bestRunTime.toFixed(1)}s`;
      return;
    }

    overlayRunTimeEl.textContent = "";
  }

  function resizeCanvas() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const previousGround = state.groundY || Math.floor(height * 0.78);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    state.viewport.w = width;
    state.viewport.h = height;
    state.viewport.dpr = dpr;

    state.groundY = Math.floor(height * 0.78);
    state.player.x = Math.floor(width * 0.16);

    const groundShift = state.groundY - previousGround;
    state.player.y += groundShift;

    const floorY = state.groundY - state.player.h;
    if (state.player.y > floorY) {
      state.player.y = floorY;
      state.player.vy = 0;
      state.player.onGround = true;
    }
  }

  // =======================
  // Utils
  // =======================
  function weightedPick(items) {
    let total = 0;
    for (const item of items) total += item.weight;

    let roll = Math.random() * total;
    for (const item of items) {
      roll -= item.weight;
      if (roll <= 0) return item;
    }

    return items[items.length - 1];
  }

  function roundRectPath(x, y, w, h, radius) {
    const r = Math.max(0, Math.min(radius, w * 0.5, h * 0.5));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function rectIntersect(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  function circleRectIntersect(cx, cy, r, rx, ry, rw, rh) {
    const nearestX = clamp(cx, rx, rx + rw);
    const nearestY = clamp(cy, ry, ry + rh);
    const dx = cx - nearestX;
    const dy = cy - nearestY;
    return dx * dx + dy * dy <= r * r;
  }

  function rand(min, max) {
    return Math.random() * (max - min) + min;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
})();
