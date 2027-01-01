(function (global) {
  'use strict';

  // Logical coordinate system (16:9), rendered at full native HiDPI resolution for razor-sharp text & cards.
  const LW = 1280;
  const LH = 720;

  const UNO_HEX = { r: '#e03e4b', y: '#eab308', g: '#16a34a', b: '#2563eb', w: '#7c3aed' };
  const UNO_DARK = { r: '#991b27', y: '#a16207', g: '#166534', b: '#1e40af', w: '#4c1d95' };
  const SUIT_SYM = { C: '♣', S: '♠', H: '♥', D: '♦' };
  const SUIT_COL = { C: '#18181b', S: '#18181b', H: '#dc2626', D: '#dc2626', J: '#6d28d9' };

  const BOT_LOOKS = [
    null,
    { hair: '#3b2416', shirt: '#dc2626', skin: '#f3c6a5', hat: '#f59e0b', glasses: false },
    { hair: '#1e293b', shirt: '#2563eb', skin: '#d89b74', hat: null, glasses: true },
    { hair: '#b45309', shirt: '#16a34a', skin: '#f7d5bc', hat: '#7c3aed', glasses: false },
    { hair: '#312e81', shirt: '#db2777', skin: '#e8b490', hat: '#06b6d4', glasses: false },
    { hair: '#5c3a21', shirt: '#ca8a04', skin: '#f3c6a5', hat: null, glasses: true },
  ];

  function seatLayout(count) {
    const others = Math.max(0, count - 1);
    if (others === 0) return [];
    if (others === 1) return [{ seat: 1, x: 640, y: 245 }];
    if (others === 2) return [{ seat: 1, x: 280, y: 285 }, { seat: 2, x: 1000, y: 285 }];
    if (others === 3) return [{ seat: 1, x: 235, y: 295 }, { seat: 2, x: 640, y: 238 }, { seat: 3, x: 1045, y: 295 }];
    if (others === 4) return [{ seat: 1, x: 185, y: 300 }, { seat: 2, x: 470, y: 245 }, { seat: 3, x: 810, y: 245 }, { seat: 4, x: 1095, y: 300 }];
    return [
      { seat: 1, x: 160, y: 305 },
      { seat: 2, x: 390, y: 252 },
      { seat: 3, x: 640, y: 234 },
      { seat: 4, x: 890, y: 252 },
      { seat: 5, x: 1120, y: 305 },
    ];
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawRoom(ctx, theme, time) {
    // Wall gradient
    const wg = ctx.createLinearGradient(0, 0, 0, 320);
    wg.addColorStop(0, '#0f172a');
    wg.addColorStop(1, theme.wall);
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, LW, 330);

    // Subtle wood wainscot panel at back
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 210, LW, 120);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 208, LW, 3);

    // Overhead warm spotlight cone
    const sway = Math.sin(time * 0.8) * 6;
    const lg = ctx.createRadialGradient(640 + sway, 180, 30, 640 + sway, 320, 560);
    lg.addColorStop(0, 'rgba(255, 244, 214, 0.16)');
    lg.addColorStop(1, 'rgba(255, 244, 214, 0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, LW, LH);

    // Lamp fixture
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(638 + sway, 0, 4, 42);
    ctx.fillStyle = '#334155';
    roundRect(ctx, 594 + sway, 38, 92, 22, 10);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(606 + sway, 56, 68, 6);

    // Lower room floor
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 330, LW, LH - 330);
  }

  function drawTable(ctx, theme, activeColor, dir, time) {
    // Fast flat shadow under table rim (no expensive shadowBlur per frame)
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.moveTo(190, 304);
    ctx.lineTo(1090, 304);
    ctx.lineTo(1262, 628);
    ctx.lineTo(18, 628);
    ctx.closePath();
    ctx.fill();

    // 2.5D perspective mahogany wood table rim
    ctx.fillStyle = '#4a291b';
    ctx.beginPath();
    ctx.moveTo(190, 290);
    ctx.lineTo(1090, 290);
    ctx.lineTo(1250, 610);
    ctx.lineTo(30, 610);
    ctx.closePath();
    ctx.fill();

    // Inner bevel rim
    ctx.fillStyle = '#6b3d28';
    ctx.beginPath();
    ctx.moveTo(202, 296);
    ctx.lineTo(1078, 296);
    ctx.lineTo(1234, 598);
    ctx.lineTo(46, 598);
    ctx.closePath();
    ctx.fill();

    // Front wooden apron
    ctx.fillStyle = '#2d1810';
    ctx.fillRect(30, 610, 1220, 110);

    // Felt surface gradient
    const fg = ctx.createRadialGradient(640, 420, 60, 640, 440, 560);
    fg.addColorStop(0, theme.feltLight);
    fg.addColorStop(1, theme.felt);
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(232, 316);
    ctx.lineTo(1048, 316);
    ctx.lineTo(1188, 578);
    ctx.lineTo(92, 578);
    ctx.closePath();
    ctx.fill();

    // Center glowing ring (shows active color for Uno)
    const ringCol = activeColor ? (UNO_HEX[activeColor] || theme.accent) : theme.accent;
    ctx.save();
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.65 + Math.sin(time * 3) * 0.14;
    ctx.beginPath();
    ctx.ellipse(640, 425, 220, 82, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Subtle outer oval guide
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(640, 425, 240, 92, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Direction arrows for Uno
    if (dir) {
      ctx.fillStyle = ringCol;
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI * 2) / 4 + dir * time * 0.7;
        const ax = 640 + Math.cos(ang) * 240;
        const ay = 425 + Math.sin(ang) * 92;
        const tx = -Math.sin(ang) * dir;
        const ty = Math.cos(ang) * dir * 0.38;
        const len = Math.hypot(tx, ty) || 1;
        const nx = tx / len, ny = ty / len;
        ctx.beginPath();
        ctx.moveTo(ax + nx * 12, ay + ny * 12);
        ctx.lineTo(ax - nx * 8 - ny * 8, ay - ny * 8 + nx * 7);
        ctx.lineTo(ax - nx * 8 + ny * 8, ay - ny * 8 - nx * 7);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function isUnoCard(card) {
    return card.suit === 'r' || card.suit === 'y' || card.suit === 'g' || card.suit === 'b' || card.suit === 'w';
  }

  function drawCardFace(ctx, card, cx, cy, w, h, opts) {
    const o = opts || {};
    ctx.save();
    ctx.translate(cx, cy);
    if (o.rot) ctx.rotate(o.rot);
    if (o.dim) ctx.globalAlpha = 0.6;

    const hw = w / 2;
    const hh = h / 2;
    const rad = Math.max(6, w * 0.1);

    // Crisp fast offset drop shadow (zero shadowBlur overhead for locked 60fps)
    if (!o.noShadow) {
      ctx.fillStyle = o.selected ? 'rgba(251, 191, 36, 0.35)' : 'rgba(0, 0, 0, 0.34)';
      roundRect(ctx, -hw + (o.selected ? -3 : 3), -hh + (o.selected ? -3 : 5), w + (o.selected ? 6 : 0), h + (o.selected ? 6 : 0), rad);
      ctx.fill();
    }

    // Crisp white card body
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, -hw, -hh, w, h, rad);
    ctx.fill();

    // Selection border
    if (o.selected) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      roundRect(ctx, -hw, -hh, w, h, rad);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(15,23,42,0.18)';
      ctx.lineWidth = 1.5;
      roundRect(ctx, -hw, -hh, w, h, rad);
      ctx.stroke();
    }

    if (isUnoCard(card)) {
      const pad = Math.max(5, w * 0.07);
      if (card.suit === 'w') {
        // 4-color wild card
        ctx.save();
        roundRect(ctx, -hw + pad, -hh + pad, w - pad * 2, h - pad * 2, rad * 0.6);
        ctx.clip();
        ctx.fillStyle = UNO_HEX.r; ctx.fillRect(-hw, -hh, hw, hh);
        ctx.fillStyle = UNO_HEX.y; ctx.fillRect(0, -hh, hw, hh);
        ctx.fillStyle = UNO_HEX.g; ctx.fillRect(-hw, 0, hw, hh);
        ctx.fillStyle = UNO_HEX.b; ctx.fillRect(0, 0, hw, hh);
        ctx.restore();
      } else {
        ctx.fillStyle = UNO_HEX[card.suit] || '#7c3aed';
        roundRect(ctx, -hw + pad, -hh + pad, w - pad * 2, h - pad * 2, rad * 0.6);
        ctx.fill();
      }

      // White tilted oval center
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.34, h * 0.3, -0.35, 0, Math.PI * 2);
      ctx.fill();

      // Clear readable labels for Uno cards
      let sym = card.rank;
      let corner = card.rank;
      if (card.rank === 'freeze') { sym = 'SKIP'; corner = '⊘'; }
      else if (card.rank === 'uturn') { sym = 'REV'; corner = '⇄'; }
      else if (card.rank === 'ambush') { sym = '+2'; corner = '+2'; }
      else if (card.rank === 'prism') { sym = 'WILD'; corner = 'W'; }
      else if (card.rank === 'storm') { sym = '+4'; corner = '+4'; }

      const isWord = sym.length > 2;
      ctx.fillStyle = card.suit === 'w' ? '#1e293b' : UNO_DARK[card.suit];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(w * (isWord ? 0.2 : 0.36))}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillText(sym, 0, 1);

      // Top-left corner badge
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${Math.round(w * 0.19)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillText(corner, -hw + pad + 4, -hh + pad + 3);
    } else {
      // Standard crisp playing card
      const col = card.rank === 'RJ' ? '#dc2626' : (SUIT_COL[card.suit] || '#18181b');
      const suitSym = card.suit === 'J' ? '★' : (SUIT_SYM[card.suit] || '');
      const rankTxt = card.rank === 'BJ' ? 'JKR' : card.rank === 'RJ' ? 'JKR' : card.rank;

      ctx.fillStyle = col;
      // Top-left rank & mini suit
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${Math.round(w * (rankTxt.length > 2 ? 0.17 : 0.24))}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillText(rankTxt, -hw + 7, -hh + 6);
      ctx.font = `700 ${Math.round(w * 0.2)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillText(suitSym, -hw + 7, -hh + 6 + Math.round(w * 0.23));

      // Center bold suit emblem
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(w * 0.48)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillText(suitSym, 0, 8);
    }

    ctx.restore();
  }

  function drawCardBack(ctx, cx, cy, w, h, selected) {
    const hw = w / 2, hh = h / 2;
    const rad = Math.max(5, w * 0.1);
    ctx.fillStyle = selected ? 'rgba(251, 191, 36, 0.4)' : 'rgba(0,0,0,0.34)';
    roundRect(ctx, cx - hw + (selected ? -3 : 3), cy - hh + (selected ? -3 : 5), w + (selected ? 6 : 0), h + (selected ? 6 : 0), rad);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, cx - hw, cy - hh, w, h, rad);
    ctx.fill();
    ctx.fillStyle = '#1e3a8a';
    roundRect(ctx, cx - hw + 5, cy - hh + 5, w - 10, h - 10, rad * 0.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    roundRect(ctx, cx - hw + 9, cy - hh + 9, w - 18, h - 18, rad * 0.35);
    ctx.stroke();
    if (selected) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3.5;
      roundRect(ctx, cx - hw, cy - hh, w, h, rad);
      ctx.stroke();
    }
  }

  function drawOpponent(ctx, info, pv, isTurn, time) {
    const look = BOT_LOOKS[info.seat] || BOT_LOOKS[1];
    const bob = isTurn ? Math.sin(time * 5) * 3 : Math.sin(time * 1.8 + info.seat) * 1.5;
    const x = info.x;
    const y = info.y + bob;

    // Active spotlight & clear "PLAYING" badge
    if (isTurn) {
      ctx.save();
      ctx.fillStyle = `rgba(251, 191, 36, ${0.22 + Math.sin(time * 4) * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(info.x, info.y + 44, 68, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Shoulders
    ctx.fillStyle = look.shirt;
    roundRect(ctx, x - 34, y - 6, 68, 48, 18);
    ctx.fill();

    // Head
    ctx.fillStyle = look.skin;
    ctx.beginPath();
    ctx.arc(x, y - 34, 24, 0, Math.PI * 2);
    ctx.fill();

    // Hair
    ctx.fillStyle = look.hair;
    ctx.beginPath();
    ctx.arc(x, y - 40, 24, Math.PI, Math.PI * 2);
    ctx.fill();

    if (look.hat) {
      ctx.fillStyle = look.hat;
      roundRect(ctx, x - 26, y - 56, 52, 8, 4);
      ctx.fill();
      roundRect(ctx, x - 18, y - 70, 36, 18, 6);
      ctx.fill();
    }

    // Eyes
    const blink = (time + info.seat * 1.5) % 4 < 0.14;
    ctx.fillStyle = '#0f172a';
    if (blink) {
      ctx.fillRect(x - 12, y - 32, 7, 2);
      ctx.fillRect(x + 5, y - 32, 7, 2);
    } else {
      ctx.beginPath(); ctx.arc(x - 8, y - 32, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 8, y - 32, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    if (look.glasses) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 15, y - 38, 13, 12);
      ctx.strokeRect(x + 2, y - 38, 13, 12);
    }

    // Opponent cards (face-up for Blackjack / showdown)
    if (pv.cards && pv.cards.length) {
      const shown = pv.cards.slice(0, 6);
      const sp = 34;
      const sx = x - ((shown.length - 1) * sp) / 2;
      shown.forEach((c, i) => drawCardFace(ctx, c, sx + i * sp, info.y + 42, 48, 68, { noShadow: true }));
    } else {
      const shown = Math.min(7, pv.count);
      const sp = 11;
      const sx = x - ((shown - 1) * sp) / 2;
      for (let i = 0; i < shown; i++) drawCardBack(ctx, sx + i * sp, info.y + 38, 28, 40, false);
    }

    // Clean legible nameplate pill
    const label = `Bot ${info.seat}  •  ${pv.count}`;
    ctx.font = '700 14px system-ui, -apple-system, "Segoe UI", sans-serif';
    const tw = Math.max(96, ctx.measureText(label).width + 24);
    ctx.fillStyle = isTurn ? '#fbbf24' : 'rgba(15, 23, 42, 0.9)';
    roundRect(ctx, info.x - tw / 2, info.y - 102, tw, 28, 14);
    ctx.fill();
    ctx.strokeStyle = isTurn ? '#ffffff' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = isTurn ? '#0f172a' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, info.x, info.y - 88);

    if (isTurn) {
      const pulse = 0.8 + Math.sin(time * 5) * 0.2;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#fbbf24';
      roundRect(ctx, info.x - 36, info.y - 134, 72, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 11px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PLAYING', info.x, info.y - 124);
      ctx.restore();
    } else if (pv.info) {
      ctx.font = '700 13px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(pv.info, info.x, info.y - 114);
    }
    if (isTurn && pv.info) {
      ctx.font = '700 12px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(pv.info, info.x, info.y - 110);
    }
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    let cardHits = [];
    let pickHits = [];
    const popups = [];
    const particles = [];
    const flyAnims = [];
    const cardLift = new Map(); // Smooth spring lift per card id
    let pileBounce = 0;
    let shake = 0;
    let lastW = 0, lastH = 0;

    function seatPos(count, seat) {
      if (seat === 0) return { x: 640, y: 630 };
      const layout = seatLayout(count);
      const found = layout.find((l) => l.seat === seat);
      return found ? { x: found.x, y: found.y + 38 } : { x: 640, y: 245 };
    }

    function flyCard(from, to, card, hidden, dur, pileIdx) {
      flyAnims.push({ from, to, card: card || null, hidden: !!hidden, t: 0, dur: dur || 0.58, pileIdx: pileIdx === undefined ? -1 : pileIdx });
    }

    function animatePlay(count, fromSeat, card, pileIdx) {
      flyCard(seatPos(count, fromSeat), { x: 640, y: 420 }, card, !card, 0.58, pileIdx === undefined ? 0 : pileIdx);
    }

    function animateDraw(count, toSeat, hidden) {
      flyCard({ x: 590, y: 420 }, seatPos(count, toSeat), null, hidden !== false, 0.52, -1);
    }

    function isFlyingToPile(pileIdx) {
      return flyAnims.some((a) => !a.hidden && a.card && a.pileIdx === pileIdx);
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round((canvas.clientWidth || window.innerWidth) * dpr);
      const h = Math.round((canvas.clientHeight || window.innerHeight) * dpr);
      if (w !== lastW || h !== lastH) {
        lastW = w; lastH = h;
        canvas.width = w; canvas.height = h;
      }
    }

    function addPopup(text, x, y, color) {
      popups.push({ text, x: (x / 480) * LW, y: (y / 270) * LH, color: color || '#fde68a', t: 0, dur: 1.3 });
    }
    function addShake(n) { shake = Math.max(shake, n * 1.6); }
    function burstConfetti() {
      const cols = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#fde68a', '#ffffff'];
      for (let i = 0; i < 90; i++) {
        particles.push({ x: Math.random() * LW, y: -20 - Math.random() * 120, vx: (Math.random() - 0.5) * 140, vy: 120 + Math.random() * 200, color: cols[i % cols.length], size: 7 + (i % 5) });
      }
    }
    function clearParticles() { particles.length = 0; }

    function update(dt) {
      for (const a of flyAnims) a.t += dt;
      while (flyAnims.length && flyAnims[0].t >= flyAnims[0].dur) {
        flyAnims.shift();
        pileBounce = 1;
      }
      pileBounce = Math.max(0, pileBounce - dt * 4.5);
      for (const p of popups) { p.t += dt; p.y -= 36 * dt; }
      for (let i = popups.length - 1; i >= 0; i--) if (popups[i].t >= popups[i].dur) popups.splice(i, 1);
      for (const pt of particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; if (pt.y > LH + 20) pt.y = -20; }
      shake = Math.max(0, shake - dt * 60);
    }

    function render(game, view, time, ui) {
      resize();
      const cw = canvas.width;
      const ch = canvas.height;
      const sx = cw / LW;
      const sy = ch / LH;
      ctx.setTransform(sx, 0, 0, sy, 0, 0);
      ctx.imageSmoothingEnabled = true;

      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

      const theme = game ? game.theme : { felt: '#155e3c', feltLight: '#1c7a4e', accent: '#f59e0b', wall: '#1e293b' };
      drawRoom(ctx, theme, time);
      drawTable(ctx, theme, view ? view.activeColor : null, view ? view.dir : null, time);

      cardHits = [];
      pickHits = [];

      if (view) {
        const layout = seatLayout(view.players.length);
        for (const info of layout) {
          const pv = view.players[info.seat];
          if (pv) drawOpponent(ctx, info, pv, view.turn.includes(info.seat) && !view.result, time);
        }

        // Center Piles (or Old Maid face-down pick fan)
        if (view.pick && view.pick.count > 0) {
          const cnt = view.pick.count;
          const sp = Math.min(72, 560 / Math.max(1, cnt));
          const sx0 = 640 - ((cnt - 1) * sp) / 2;
          for (let i = 0; i < cnt; i++) {
            const cx = sx0 + i * sp;
            const cy = 420 - (ui.hoverPick === i ? 24 : 0);
            drawCardBack(ctx, cx, cy, 74, 106, ui.hoverPick === i);
            pickHits.push({ index: i, x: cx - 37, y: cy - 53, w: 74, h: 106 });
          }
          ctx.fillStyle = '#fde68a';
          ctx.font = '700 20px system-ui, -apple-system, "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`Pick a face-down card from Bot ${view.pick.seat}`, 640, 342);
        } else if (view.piles && view.piles.length) {
          const pileCount = view.piles.length;
          const spacing = pileCount === 1 ? 0 : 250;
          const startX = 640 - ((pileCount - 1) * spacing) / 2;
          view.piles.forEach((pile, idx) => {
            const px = startX + idx * spacing;
            const py = 420;
            if (pile.hidden) {
              const hx = px - (pile.cards.length ? 62 : 0);
              drawCardBack(ctx, hx, py, 74, 106, false);
              ctx.fillStyle = 'rgba(15,23,42,0.92)';
              roundRect(ctx, hx - 22, py + 58, 44, 24, 10);
              ctx.fill();
              ctx.fillStyle = '#fde68a';
              ctx.font = '700 14px system-ui, -apple-system, "Segoe UI", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(pile.hidden), hx, py + 70);
            }
            if (pile.cards.length) {
              const flying = isFlyingToPile(idx);
              const visible = flying && pile.cards.length > 1 ? pile.cards.slice(0, -1) : pile.cards;
              const show = visible.slice(-5);
              const sp = show.length > 1 ? 38 : 0;
              const cx0 = px + (pile.hidden ? 48 : 0) - ((show.length - 1) * sp) / 2;
              const sc = 1 + Math.sin(pileBounce * Math.PI) * 0.08;
              show.forEach((c, i) => drawCardFace(ctx, c, cx0 + i * sp, py, 82 * sc, 116 * sc, { rot: (i - (show.length - 1) / 2) * 0.04 }));
            }
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 16px system-ui, -apple-system, "Segoe UI", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pile.label, px, py - 74);
          });
        }

        // Player's crisp POV fanned hand at bottom (centered cleanly below the action bar)
        const hand = view.hand || [];
        if (hand.length) {
          const cardW = hand.length > 13 ? 72 : hand.length > 9 ? 88 : 100;
          const cardH = Math.round(cardW * 1.4);
          const maxW = 960;
          const step = hand.length > 1 ? Math.min(cardW - 10, maxW / (hand.length - 1)) : 0;
          const centerX = 640;
          const baseY = 644;

          for (let i = 0; i < hand.length; i++) {
            const card = hand[i];
            const norm = hand.length > 1 ? (i - (hand.length - 1) / 2) / ((hand.length - 1) / 2) : 0;
            const cx = centerX + (i - (hand.length - 1) / 2) * step;
            const arch = norm * norm * 18;
            const selected = ui.selectedIds.has(card.id);
            const hovered = i === ui.hoveredIdx;
            const targetLift = selected ? 44 : hovered ? 24 : 0;
            const prevLift = cardLift.get(card.id) || 0;
            const lift = prevLift + (targetLift - prevLift) * 0.28;
            cardLift.set(card.id, lift);
            const cy = baseY + arch - lift;
            drawCardFace(ctx, card, cx, cy, cardW, cardH, { rot: norm * 0.08, selected: selected || hovered });
            cardHits.push({ index: i, card, x: cx - cardW / 2, y: cy - cardH / 2, w: cardW, h: cardH });
          }
        }
      }

      // Flying card arc animations (smooth cubic ease-in-out)
      for (const a of flyAnims) {
        const p = Math.min(1, a.t / a.dur);
        const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        const x = a.from.x + (a.to.x - a.from.x) * ease;
        const y = a.from.y + (a.to.y - a.from.y) * ease - Math.sin(p * Math.PI) * 95;
        const rot = (1 - ease) * 0.22;
        const sc = 0.92 + Math.sin(p * Math.PI) * 0.2;
        if (a.hidden || !a.card) {
          drawCardBack(ctx, x, y, 74 * sc, 106 * sc, false);
        } else {
          drawCardFace(ctx, a.card, x, y, 80 * sc, 112 * sc, { rot, selected: true });
        }
      }

      // Floating status popups
      for (const pop of popups) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - pop.t / pop.dur);
        ctx.font = '800 32px system-ui, -apple-system, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(15,23,42,0.8)';
        ctx.fillText(pop.text, pop.x + 3, pop.y + 3);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }
      for (const pt of particles) {
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
      }
      ctx.restore();
    }

    function toVirtual(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      return { x: ((clientX - r.left) / r.width) * LW, y: ((clientY - r.top) / r.height) * LH };
    }
    function hitCard(vx, vy) {
      for (let i = cardHits.length - 1; i >= 0; i--) {
        const b = cardHits[i];
        if (vx >= b.x && vx <= b.x + b.w && vy >= b.y && vy <= b.y + b.h) return b;
      }
      return null;
    }
    function hitPick(vx, vy) {
      for (let i = pickHits.length - 1; i >= 0; i--) {
        const b = pickHits[i];
        if (vx >= b.x && vx <= b.x + b.w && vy >= b.y && vy <= b.y + b.h) return b.index;
      }
      return -1;
    }

    return { addPopup, addShake, burstConfetti, clearParticles, animatePlay, animateDraw, update, render, toVirtual, hitCard, hitPick };
  }

  global.BH = global.BH || {};
  global.BH.renderer = { createRenderer };
})(window);
