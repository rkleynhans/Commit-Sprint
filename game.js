(() => {
  "use strict";

  // =======================
  // Game State
  // =======================
  const STORAGE_KEYS = {
    highScore: "commitSprint.highScore",
    bestRunTime: "commitSprint.bestRunTime",
  };

  const OBSTACLE_TYPES = [
    { label: "merge conflict", minW: 30, maxW: 42, minH: 30, maxH: 54 },
    { label: "null", minW: 22, maxW: 30, minH: 22, maxH: 44 },
    { label: "prod bug", minW: 28, maxW: 40, minH: 34, maxH: 62 },
    { label: "lint", minW: 20, maxW: 28, minH: 20, maxH: 38 },
    { label: "breaking change", minW: 34, maxW: 48, minH: 28, maxH: 52 },
  ];

  const POWER_UP_LABELS = ["hotfix", "coffee"];
  const STATUS_LINES = [
    "tests passing",
    "build queued",
    "cache hit",
    "deployed",
    "review requested",
    "artifact uploaded",
    "ci green",
    "branch synced",
  ];

  const JUMP_KEYS = new Set(["Space", "ArrowUp"]);

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return;
  }

  const scoreValueEl = document.getElementById("scoreValue");
  const bestValueEl = document.getElementById("bestValue");
  const statusLineEl = document.getElementById("statusLine");
  const shieldBadgeEl = document.getElementById("shieldBadge");
  const overlayEl = document.getElementById("overlay");
  const overlayMessageEl = document.getElementById("overlayMessage");
  const overlayBestEl = document.getElementById("overlayBest");
  const overlayRunTimeEl = document.getElementById("overlayRunTime");
  const resetBestBtn = document.getElementById("resetBestBtn");

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let prefersReducedMotion = motionQuery.matches;

  const state = {
    phase: "ready", // ready | running | crashed | gameover
    runTime: 0,
    distance: 0,
    speed: 0,
    highScore: 0,
    bestRunTime: 0,
    lastRunScore: 0,
    lastRunTime: 0,
    freezeTimer: 0,
    flashTimer: 0,
    newBestTimer: 0,
    newBestShown: false,
    spawnTimer: 0,
    powerSpawnTimer: 0,
    statusTimer: 0,
    statusText: STATUS_LINES[0],
    groundY: 0,
    viewport: { w: 0, h: 0, dpr: 1 },
    player: {
      x: 0,
      y: 0,
      w: 12,
      h: 30,
      vy: 0,
      onGround: true,
    },
    obstacles: [],
    powerUps: [],
    shieldHits: 0,
    input: {
      downKey: false,
      downTouch: false,
      touchDropTimer: null,
    },
  };

  loadPersistentStats();
  resizeCanvas();
  resetRun(true);
  showOverlay("Press Space / Tap to start");
  updateHud();

  const onMotionChange = (event) => {
    prefersReducedMotion = event.matches;
  };

  if ("addEventListener" in motionQuery) {
    motionQuery.addEventListener("change", onMotionChange);
  } else if ("addListener" in motionQuery) {
    motionQuery.addListener(onMotionChange);
  }

  // =======================
  // Input
  // =======================
  window.addEventListener("keydown", onKeyDown, { passive: false });
  window.addEventListener("keyup", onKeyUp, { passive: false });
  window.addEventListener("resize", resizeCanvas);

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointerup", onPointerRelease);
  canvas.addEventListener("pointercancel", onPointerRelease);
  canvas.addEventListener("pointerleave", onPointerLeave);

  resetBestBtn.addEventListener("click", () => {
    confirmResetBest();
  });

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
    hideOverlay();
  }

  // =======================
  // Physics
  // =======================
  function jump() {
    if (!state.player.onGround) {
      return;
    }
    const jumpVelocity = prefersReducedMotion ? -760 : -840;
    state.player.vy = jumpVelocity;
    state.player.onGround = false;
  }

  function updatePlayer(dt) {
    const gravity = prefersReducedMotion ? 2000 : 2350;
    const fastDrop = state.input.downKey || state.input.downTouch;
    const gravityScale = fastDrop && !state.player.onGround ? 1.8 : 1;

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
    const rampWindow = prefersReducedMotion ? 135 : 95;
    const difficulty = clamp(state.runTime / rampWindow, 0, 1);
    const minDelay = lerp(1.24, 0.7, difficulty);
    const maxDelay = lerp(1.9, 1.02, difficulty);
    return rand(minDelay, maxDelay);
  }

  function nextPowerDelay() {
    const min = prefersReducedMotion ? 15 : 12;
    const max = prefersReducedMotion ? 22 : 18;
    return rand(min, max);
  }

  function spawnObstacle() {
    const type = OBSTACLE_TYPES[Math.floor(Math.random() * OBSTACLE_TYPES.length)];
    const width = Math.round(rand(type.minW, type.maxW));
    const height = Math.round(rand(type.minH, type.maxH));

    state.obstacles.push({
      x: state.viewport.w + rand(20, 72),
      width,
      height,
      label: type.label,
      showLabel: Math.random() < 0.58,
    });
  }

  function spawnPowerUp() {
    if (state.shieldHits > 0 || Math.random() < 0.4) {
      return;
    }

    state.powerUps.push({
      x: state.viewport.w + rand(42, 130),
      y: state.groundY - rand(54, 132),
      r: 9,
      label: POWER_UP_LABELS[Math.floor(Math.random() * POWER_UP_LABELS.length)],
    });
  }

  function updateSpawner(dt) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnObstacle();
      state.spawnTimer = nextObstacleDelay();
    }

    state.powerSpawnTimer -= dt;
    if (state.powerSpawnTimer <= 0) {
      spawnPowerUp();
      state.powerSpawnTimer = nextPowerDelay();
    }
  }

  // =======================
  // Render
  // =======================
  function render() {
    ctx.clearRect(0, 0, state.viewport.w, state.viewport.h);
    drawBackground();
    drawGround();
    drawPowerUps();
    drawObstacles();
    drawPlayer();
    drawMicroFeedback();
  }

  function drawBackground() {
    const w = state.viewport.w;
    const h = state.viewport.h;

    ctx.fillStyle = "#101112";
    ctx.fillRect(0, 0, w, h);

    const showGrid = state.phase !== "running" || Math.floor(state.runTime / 6) % 2 === 0;
    if (!showGrid) {
      return;
    }

    const gridSize = 46;
    const offset = state.phase === "running" && !prefersReducedMotion
      ? (state.distance * 2.8) % gridSize
      : 0;

    ctx.strokeStyle = "rgba(236, 236, 236, 0.06)";
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = -gridSize + offset; x < w + gridSize; x += gridSize) {
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, h);
    }

    for (let y = 20; y < h; y += gridSize) {
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(w, Math.round(y) + 0.5);
    }

    ctx.stroke();
  }

  function drawGround() {
    const w = state.viewport.w;
    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    ctx.fillRect(0, state.groundY, w, state.viewport.h - state.groundY);

    ctx.strokeStyle = "#e3e3e3";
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

    // Caret-like cursor block.
    ctx.fillStyle = "#f1f1f1";
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w, y + 5);
    ctx.lineTo(x + w - 4, y);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();

    if (state.shieldHits > 0) {
      ctx.strokeStyle = "rgba(236, 236, 236, 0.78)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 3.5, y - 3.5, w + 7, h + 7);
    }
  }

  function drawObstacles() {
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.font = "10px Menlo, Monaco, Consolas, monospace";

    for (const obstacle of state.obstacles) {
      const x = Math.round(obstacle.x);
      const y = state.groundY - obstacle.height;

      ctx.fillStyle = "#d9d9d9";
      ctx.fillRect(x, y, obstacle.width, obstacle.height);

      if (obstacle.showLabel) {
        ctx.fillStyle = "rgba(236, 236, 236, 0.56)";
        ctx.fillText(obstacle.label, x + obstacle.width / 2, y - 5);
      }
    }
  }

  function drawPowerUps() {
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.font = "9px Menlo, Monaco, Consolas, monospace";

    for (const item of state.powerUps) {
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(236, 236, 236, 0.2)";
      ctx.fill();
      ctx.strokeStyle = "rgba(236, 236, 236, 0.88)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "rgba(236, 236, 236, 0.64)";
      ctx.fillText(item.label, item.x, item.y - item.r - 3);
    }
  }

  function drawMicroFeedback() {
    const w = state.viewport.w;
    const h = state.viewport.h;

    if (state.newBestTimer > 0 && state.phase === "running") {
      const pulse = 0.45 + Math.sin(state.newBestTimer * 28) * 0.2;
      ctx.fillStyle = `rgba(236, 236, 236, ${clamp(pulse, 0.25, 0.8)})`;
      ctx.font = "700 12px Menlo, Monaco, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText("NEW BEST", w / 2, 14);
    }

    if (state.flashTimer > 0) {
      const alpha = clamp(state.flashTimer / 0.18, 0, 1) * 0.2;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.fillRect(0, 0, w, h);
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
      // Ignore storage write issues.
    }
  }

  function confirmResetBest() {
    const shouldReset = window.confirm("Reset high score and best run time?");
    if (!shouldReset) {
      return;
    }

    state.highScore = 0;
    state.bestRunTime = 0;
    state.newBestShown = false;
    savePersistentStats();
    updateHud();
  }

  // =======================
  // Core Loop
  // =======================
  let lastFrame = performance.now();

  function frame(now) {
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  function update(dt) {
    state.flashTimer = Math.max(0, state.flashTimer - dt);
    state.newBestTimer = Math.max(0, state.newBestTimer - dt);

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
    state.speed = currentSpeed();
    state.distance += state.speed * dt * 0.1;

    const score = Math.floor(state.distance);
    if (score > state.highScore) {
      state.highScore = score;
      savePersistentStats();
      if (!state.newBestShown) {
        state.newBestShown = true;
        state.newBestTimer = 1;
      }
    }

    updateStatusLine(dt);
    updatePlayer(dt);
    updateSpawner(dt);
    moveObstacles(dt);
    movePowerUps(dt);
    resolvePowerUpPickup();
    resolveObstacleHit();
  }

  function currentSpeed() {
    const base = prefersReducedMotion ? 215 : 250;
    const accel = prefersReducedMotion ? 3.2 : 5.8;
    const max = prefersReducedMotion ? 360 : 520;
    return clamp(base + state.runTime * accel, base, max);
  }

  function updateStatusLine(dt) {
    state.statusTimer -= dt;
    if (state.statusTimer > 0) {
      return;
    }

    const next = STATUS_LINES[Math.floor(Math.random() * STATUS_LINES.length)];
    state.statusText = next;
    state.statusTimer = rand(8.8, 11.8);
  }

  function moveObstacles(dt) {
    for (let i = state.obstacles.length - 1; i >= 0; i -= 1) {
      const obstacle = state.obstacles[i];
      obstacle.x -= state.speed * dt;
      if (obstacle.x + obstacle.width < -2) {
        state.obstacles.splice(i, 1);
      }
    }
  }

  function movePowerUps(dt) {
    for (let i = state.powerUps.length - 1; i >= 0; i -= 1) {
      const item = state.powerUps[i];
      item.x -= state.speed * dt;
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

      if (!hit) {
        continue;
      }

      if (state.shieldHits > 0) {
        state.shieldHits = 0;
        state.obstacles.splice(i, 1);
        state.flashTimer = Math.max(state.flashTimer, 0.09);
        state.statusText = "hotfix applied";
        state.statusTimer = rand(8.8, 11.8);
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
      const picked = circleRectIntersect(
        item.x,
        item.y,
        item.r,
        p.x,
        p.y,
        p.w,
        p.h
      );

      if (!picked) {
        continue;
      }

      state.shieldHits = 1;
      state.powerUps.splice(i, 1);
      state.flashTimer = Math.max(state.flashTimer, 0.07);
      state.statusText = `${item.label} ready`;
      state.statusTimer = rand(8.8, 11.8);
      return;
    }
  }

  function triggerCrash() {
    state.phase = "crashed";
    state.freezeTimer = 0.1;
    state.flashTimer = Math.max(state.flashTimer, 0.18);
  }

  function finishCrash() {
    state.phase = "gameover";
    state.lastRunScore = Math.floor(state.distance);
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
    state.speed = 0;
    state.freezeTimer = 0;
    state.flashTimer = 0;
    state.newBestTimer = 0;
    state.newBestShown = false;
    state.spawnTimer = nextObstacleDelay();
    state.powerSpawnTimer = nextPowerDelay();
    state.statusTimer = rand(8.8, 11.8);
    state.statusText = "tests passing";
    state.obstacles = [];
    state.powerUps = [];
    state.shieldHits = 0;
    state.input.downKey = false;
    state.input.downTouch = false;
    clearTouchDropTimer();

    state.player.vy = 0;
    state.player.onGround = true;
    state.player.y = state.groundY - state.player.h;

    if (isBoot) {
      state.phase = "ready";
    }
  }

  function showOverlay(message) {
    overlayMessageEl.textContent = message;
    overlayEl.classList.remove("hidden");
  }

  function hideOverlay() {
    overlayEl.classList.add("hidden");
  }

  function updateHud() {
    const score = Math.floor(state.distance);
    scoreValueEl.textContent = String(score);
    bestValueEl.textContent = String(state.highScore);
    overlayBestEl.textContent = String(state.highScore);
    statusLineEl.textContent = state.statusText;
    shieldBadgeEl.hidden = state.shieldHits < 1;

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
