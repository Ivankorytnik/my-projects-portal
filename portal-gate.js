// Email one-time-code sign-in (replaces the old client-side PIN gate). Server-side verification by Supabase Auth.
(() => {
  function unlock(gate) {
    document.body.classList.remove("portal-locked");
    gate?.remove();
    addSignOut();
  }

  function addSignOut() {
    if (document.getElementById("portalSignOut")) return;
    const b = document.createElement("button");
    b.id = "portalSignOut"; b.type = "button"; b.textContent = "Выйти";
    b.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:9000;padding:6px 12px;border-radius:999px;border:1px solid rgba(128,128,128,.4);background:rgba(255,255,255,.85);font:12px Arial,sans-serif;cursor:pointer";
    b.addEventListener("click", async () => { await HubAuth.signOut(); location.reload(); });
    document.body.appendChild(b);
  }

  function createGate() {
    document.body.classList.add("portal-locked");
    const gate = document.createElement("div");
    gate.className = "portal-gate";
    gate.innerHTML = `
      <form class="portal-gate-card" role="dialog" aria-modal="true" aria-labelledby="portalGateTitle" novalidate>
        <div class="portal-gate-mark">KH<span>.</span></div>
        <p class="portal-gate-kicker">KORYTNIK HUB</p>
        <h1 id="portalGateTitle">Вход в портал</h1>
        <p class="portal-gate-note" id="portalGateNote">Введите email. Мы отправим одноразовый код.</p>
        <label class="portal-gate-label" for="portalGateEmail">EMAIL</label>
        <input id="portalGateEmail" class="portal-gate-input" type="email" autocomplete="username" aria-label="Email" />
        <label class="portal-gate-label" for="portalGateCode" id="portalGateCodeLabel" style="display:none">КОД ИЗ ПИСЬМА</label>
        <input id="portalGateCode" class="portal-gate-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" aria-label="Код из письма" style="display:none" />
        <button type="submit" id="portalGateBtn" class="portal-gate-input">Получить код</button>
        <div id="portalGateError" class="portal-gate-error" role="status"></div>
      </form>`;
    document.body.appendChild(gate);

    const form = gate.querySelector("form");
    const email = gate.querySelector("#portalGateEmail");
    const code = gate.querySelector("#portalGateCode");
    const codeLabel = gate.querySelector("#portalGateCodeLabel");
    const btn = gate.querySelector("#portalGateBtn");
    const error = gate.querySelector("#portalGateError");
    const note = gate.querySelector("#portalGateNote");
    let step = 1, busy = false;

    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      if (busy) return;
      busy = true; btn.disabled = true; error.textContent = "";
      try {
        if (step === 1) {
          const r = await HubAuth.requestOtp(email.value);
          if (r.status === 429) error.textContent = "Слишком часто. Подождите минуту.";
          else if (!r.ok) error.textContent = "Не удалось отправить код. Попробуйте позже.";
          else {
            step = 2; email.readOnly = true; code.style.display = ""; codeLabel.style.display = ""; code.focus();
            btn.textContent = "Войти";
            note.textContent = "Если адрес разрешён, код отправлен. Введите его.";
          }
        } else {
          const r = await HubAuth.verifyOtp(email.value, code.value);
          code.value = "";
          if (r.ok) { location.reload(); return; }
          error.textContent = r.status === 429 ? "Слишком много попыток. Подождите." : "Неверный или просроченный код";
        }
      } finally { busy = false; btn.disabled = false; }
    });
    requestAnimationFrame(() => email.focus());
  }

  function start() {
    if (HubAuth.isSignedIn()) { unlock(null); }
    else createGate();
    window.addEventListener("hub-auth-required", () => {
      if (!HubAuth.isSignedIn() && !document.querySelector(".portal-gate")) createGate();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
