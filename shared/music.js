/* Background music for a game: it loops while the game screen (#game) is showing, and a 🎵 button in the top bar turns it off.
   The choice is remembered. Used by the Hungry Caterpillar and Word Express. */
(function(){
  const game = document.getElementById("game"); if (!game) return;
  const src = document.currentScript.src.replace(/music\.js(\?.*)?$/, "sunny-classroom.mp3");
  const KEY = "og-music-off", VOL = .3;
  let off = false; try { off = localStorage.getItem(KEY) === "1"; } catch (e) {}
  const audio = new Audio(src); audio.loop = true; audio.volume = VOL; audio.preload = "auto";
  const shown = () => !game.classList.contains("hidden");
  function sync(){
    if (shown() && !off) { const p = audio.play(); if (p && p.catch) p.catch(() => {}); }   // blocked? it starts on the next click
    else audio.pause();
  }
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "btn btn-plain"; btn.id = "musicBtn";
  const paint = () => { btn.textContent = off ? "🔇" : "🎵"; btn.title = off ? "Music is off" : "Music is on"; };
  btn.onclick = () => { off = !off; try { localStorage.setItem(KEY, off ? "1" : "0"); } catch (e) {} paint(); sync(); };
  paint();
  const bar = game.querySelector(".topbar .actions"), end = document.getElementById("endBtn");
  if (bar) bar.insertBefore(btn, end && end.parentNode === bar ? end : null);
  new MutationObserver(sync).observe(game, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("pointerdown", () => { if (shown() && !off && audio.paused) sync(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) audio.pause(); else sync(); });
  sync();
})();
