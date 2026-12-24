/* Paddle Boss improvements, applied to the existing arcade and boss game. */
(() => {
  "use strict";
  const board = document.getElementById("gameCanvas");
  const container = document.getElementById("container");
  if (!board || !container || typeof GameState === "undefined") return;
  const css = document.createElement("style");
  css.textContent = `
    html,body{min-height:100%;height:auto;overflow:auto;background:#080d1c;color:#effaff;font-family:system-ui,sans-serif}
    #container{box-sizing:border-box;min-height:100svh;height:auto;padding:84px 16px 76px;display:flex;flex-direction:column;justify-content:center;gap:18px;background:radial-gradient(ellipse at 50% 35%,#172c4b,#080d1c 70%)}
    #gameCanvas{box-sizing:border-box;width:min(100%,900px);height:auto;aspect-ratio:3/2;touch-action:none;border-radius:16px;border:2px solid #267c9e;box-shadow:0 18px 65px #0009,0 0 32px #00d4ff30;background:#0d0d1a}
    #hud{top:23px;font-size:clamp(12px,2.3vw,16px);width:max-content;max-width:80vw;text-align:center;letter-spacing:.02em;border-color:#37657f;background:#0b1829;color:#e7f7ff;box-shadow:0 7px 20px #0005;padding:9px 16px}
    #pbbar{position:absolute;top:20px;left:16px;right:16px;display:flex;justify-content:space-between;pointer-events:none;z-index:10}
    #pbbar a,#pbbar button{pointer-events:auto;border:1px solid #3f6684;border-radius:10px;color:#effaff;background:#102038;padding:9px 13px;font:700 14px system-ui;text-decoration:none;cursor:pointer}
    #pbbar button:hover,#pbbar a:hover{background:#1c3856}
    #pbtips{position:absolute;bottom:18px;text-align:center;color:#a4bad1;font-size:13px;padding:0 12px}
    #pboverlay{position:absolute;inset:0;z-index:18;display:grid;place-items:center;padding:20px;box-sizing:border-box;background:#050b17d9;backdrop-filter:blur(5px)}
    #pboverlay[hidden]{display:none}
    #pbpanel{max-width:480px;width:min(100%,480px);box-sizing:border-box;text-align:center;border:1px solid #376b87;border-radius:22px;background:linear-gradient(145deg,#162943,#0a1323);padding:clamp(22px,5vw,42px);box-shadow:0 18px 60px #0009}
    #pbpanel .eyebrow{font-size:12px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;color:#69dfff}
    #pbpanel h2{font-size:clamp(30px,8vw,48px);line-height:1.05;margin:12px 0;color:#fff}
    #pbpanel p{color:#bfd1e4;line-height:1.5;margin:12px 0}
    #pbpanel button{border:0;border-radius:12px;background:#65e4fa;color:#071a2a;font:800 16px system-ui;padding:13px 24px;cursor:pointer;margin-top:12px;min-width:170px}
    #pbpanel small{display:block;margin-top:16px;color:#8faac0}
    #endScreen{position:fixed} #restartBtn{z-index:12}
    .game-info{padding:20px;max-width:900px;margin:auto}
    @media(max-width:600px){#container{padding:80px 10px 72px;min-height:100svh}#pbbar{top:12px;left:10px;right:10px}#pbbar a,#pbbar button{padding:8px;font-size:12px}#hud{top:57px;padding:6px 10px;font-size:12px}#pbtips{font-size:12px;bottom:14px}}
    @media(prefers-reduced-motion:reduce){#endScreen h2{animation:none}}
  `;
  document.head.appendChild(css);
  const bar = document.createElement("nav");
  bar.id = "pbbar";
  bar.setAttribute("aria-label", "Game controls");
  bar.innerHTML = `<a href="/">Home</a><button type="button" id="pbpause" aria-label="Pause game">Pause</button>`;
  container.appendChild(bar);
  const tips = document.createElement("div");
  tips.id = "pbtips";
  tips.textContent = "Move: mouse, touch, A / D or arrow keys  •  P: pause";
  container.appendChild(tips);
  const overlay = document.createElement("div");
  overlay.id = "pboverlay";
  overlay.innerHTML = `<div id="pbpanel"><div class="eyebrow">GamingNest arcade</div><h2 id="pbtitle">Paddle Boss</h2><p id="pbdescription">Break through ten levels and take on two bosses. Catch falling boosts to stay in the fight.</p><button id="pbstart" type="button">Start game</button><small id="pbhelp">Move with your mouse, finger, A / D or arrow keys. Press P to pause.</small></div>`;
  container.appendChild(overlay);
  const title = document.getElementById("pbtitle");
  const description = document.getElementById("pbdescription");
  const start = document.getElementById("pbstart");
  const pause = document.getElementById("pbpause");
  let paused = true, started = false, elapsed = 0, destroyed = 0, wideUntil = 0, drops = [];
  let best = 0;
  try { best = Number(localStorage.getItem("paddleboss_best_v1")) || 0; } catch (_) {}
  GameState.level = 1;
  GameState.brickRows = 2;
  GameState.brickCols = 6;
  GameState.gameOver = false;
  const originalInit = initBricks;
  initBricks = function(rows, cols) {
    originalInit(rows, cols);
    if (GameState.level > 1) {
      for (let c = 0; c < GameState.brickCols; c++) for (let r = 0; r < GameState.brickRows; r++) {
        if (GameState.level % 3 === 0 && r > 0 && (c + r) % 4 === 0) GameState.bricks[c][r].status = 0;
        else if (GameState.level % 3 === 1 && r > 0 && (c * 2 + r) % 5 === 0) GameState.bricks[c][r].status = 0;
      }
    }
  };
  initBricks(GameState.brickRows, GameState.brickCols);
  resetBall();
  drawHUD();
  let bossTransition = false;
  const originalDefeat = defeatBoss;
  defeatBoss = function() {
    const finalBoss = GameState.boss && GameState.boss.isLevel10;
    bossTransition = true;
    originalDefeat();
    if (!finalBoss) setTimeout(() => { bossTransition = false; }, 2100);
  };
  const originalCheck = checkBricks;
  checkBricks = function() {
    if (bossTransition) return;
    const active = [];
    for (const col of GameState.bricks) for (const brick of col) if (brick && brick.status === 1) active.push(brick);
    originalCheck();
    for (const brick of active) if (brick.status !== 1) {
      destroyed++;
      if (destroyed % 6 === 0 && !GameState.bossFight) drops.push({x:brick.x + GameState.brickW / 2, y:brick.y, kind:destroyed % 18 === 0 ? "life" : "wide"});
    }
  };
  const originalUpdate = update;
  update = function(dt) {
    if (paused) return;
    elapsed += Math.min(Math.max(dt || 16, 0), 50);
    let steps = Math.min(3, Math.floor(elapsed / (1000 / 60)));
    if (!steps) return;
    elapsed -= steps * (1000 / 60);
    while (steps-- > 0 && !GameState.gameOver) {
      originalUpdate(1000 / 60);
      for (const drop of drops) drop.y += 2.1;
      drops = drops.filter(drop => {
        if (drop.y > HEIGHT + 20) return false;
        if (drop.y >= HEIGHT - 55 && drop.y <= HEIGHT - 20 && drop.x >= GameState.paddle.x && drop.x <= GameState.paddle.x + GameState.paddle.w) {
          if (drop.kind === "life") { GameState.lives = Math.min(6, GameState.lives + 1); popupShow("Extra life!", 1200); }
          else { GameState.paddle.w = 175; wideUntil = performance.now() + 12000; popupShow("Wide paddle!", 1200); }
          return false;
        }
        return true;
      });
      if (wideUntil && performance.now() > wideUntil) { GameState.paddle.w = 120; wideUntil = 0; }
    }
    if (GameState.score > best) {
      best = GameState.score;
      try { localStorage.setItem("paddleboss_best_v1", String(best)); } catch (_) {}
    }
  };
  const originalDraw = draw;
  draw = function() {
    originalDraw();
    ctx.save();
    ctx.font = "bold 16px system-ui";
    ctx.textAlign = "center";
    for (const drop of drops) {
      ctx.fillStyle = drop.kind === "life" ? "#f67891" : "#72dfff";
      ctx.beginPath(); ctx.roundRect(drop.x - 16, drop.y - 12, 32, 24, 7); ctx.fill();
      ctx.fillStyle = "#071827"; ctx.fillText(drop.kind === "life" ? "+" : "W", drop.x, drop.y + 6);
    }
    ctx.restore();
    HUD.textContent = `Lives ${GameState.lives}  •  Level ${GameState.level}/10  •  Score ${GameState.score}  •  Best ${best}`;
  };
  function showPause() {
    if (GameState.gameOver) return;
    paused = true; GameState.left = false; GameState.right = false;
    title.textContent = started ? "Paused" : "Paddle Boss";
    description.textContent = started ? "Take a breather. Your game is waiting." : "Break through ten levels and take on two bosses. Catch falling boosts to stay in the fight.";
    start.textContent = started ? "Resume" : "Start game";
    overlay.hidden = false;
    pause.textContent = "Resume";
  }
  function resume() { if (GameState.gameOver) { location.reload(); return; } started = true; paused = false; elapsed = 0; overlay.hidden = true; pause.textContent = "Pause"; }
  start.addEventListener("click", resume);
  pause.addEventListener("click", () => paused ? resume() : showPause());
  document.addEventListener("keydown", e => {
    if (["ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    if (e.key.toLowerCase() === "p" && !e.repeat) paused ? resume() : showPause();
  });
  window.addEventListener("blur", () => { if (started && !paused && !GameState.gameOver) showPause(); });
  function movePointer(e) {
    const rect = board.getBoundingClientRect();
    const x = (e.clientX - rect.left) * WIDTH / rect.width;
    GameState.paddle.x = Math.max(6, Math.min(WIDTH - GameState.paddle.w - 6, x - GameState.paddle.w / 2));
    GameState.left = false; GameState.right = false;
  }
  board.addEventListener("pointerdown", e => { if (!paused) { board.setPointerCapture(e.pointerId); movePointer(e); } });
  board.addEventListener("pointermove", e => { if (!paused && (e.pointerType === "mouse" || e.buttons)) movePointer(e); });
  for (const type of ["touchstart", "touchmove", "touchend"]) board.addEventListener(type, e => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); }, {capture:true, passive:false});
  const oldEnd = endGame;
  endGame = function() {
    oldEnd();
    paused = true;
    restartBtn.style.display = "none";
    title.textContent = "Game over";
    description.textContent = `You reached level ${GameState.level} and scored ${GameState.score}. Best: ${Math.max(best, GameState.score)}.`;
    start.textContent = "Play again";
    overlay.hidden = false;
  };
})();
