// ============================================================================
//  Lobby.ts — pantalla de entrada: crear sala / unirse por código / jugar solo
// ============================================================================
//  Se muestra al entrar SIN ?room y SIN ?solo. Crear y Unirse recargan la página
//  a ?room=CÓDIGO&name=NOMBRE, que es el camino online que ya funciona (main.ts
//  arranca NetClient cuando hay ?room). "Jugar solo" simplemente arranca el
//  juego sin conexión.
// ============================================================================

// Alfabeto sin caracteres confusos (sin O/0, I/1).
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function genCode(len = 4): string {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

function cleanCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function pickName(input: HTMLInputElement): string {
  const name = input.value.trim().slice(0, 16) || ('Racer' + Math.floor(100 + Math.random() * 900));
  try { localStorage.setItem('kp_name', name); } catch { /* ignore */ }
  return name;
}

function goToRoom(code: string, name: string) {
  const q = `?room=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}`;
  location.href = location.pathname + q;
}

/**
 * Muestra la pantalla de lobby si procede. Devuelve true si la mostró (en cuyo
 * caso main.ts NO debe arrancar el juego todavía; lo hará "Jugar solo" vía
 * `onSolo`, o la recarga a ?room).
 */
export function showLobbyLanding(onSolo: () => void): boolean {
  const params = new URLSearchParams(location.search);
  if (params.has('solo')) return false;
  const roomParam = cleanCode(params.get('room') || '');
  const nameParam = (params.get('name') || '').trim();
  // Ya tiene sala Y nombre: entra directo. Si tiene sala pero no nombre (enlace
  // de invitación), más abajo le pedimos solo el nombre.
  if (roomParam && nameParam) return false;

  const savedName = (() => { try { return localStorage.getItem('kp_name') || ''; } catch { return ''; } })();

  const style = document.createElement('style');
  style.textContent = `
    #kp-landing{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;
      background:radial-gradient(1200px 800px at 50% -10%,#1b2340 0%,#0a0e1c 60%,#070a14 100%);
      font-family:system-ui,Segoe UI,sans-serif;color:#eef;}
    #kp-landing .card{width:min(92vw,380px);background:rgba(16,22,40,.82);backdrop-filter:blur(8px);
      border:1px solid rgba(255,255,255,.1);border-radius:20px;padding:26px 24px;
      box-shadow:0 24px 60px rgba(0,0,0,.5);}
    #kp-landing h1{margin:0 0 2px;font-size:30px;font-weight:800;letter-spacing:.02em;
      background:linear-gradient(180deg,#fff,#ffd27a);-webkit-background-clip:text;background-clip:text;color:transparent;}
    #kp-landing .sub{margin:0 0 20px;font-size:12.5px;opacity:.6}
    #kp-landing label{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.06em;opacity:.65;margin:0 0 6px}
    #kp-landing input{width:100%;box-sizing:border-box;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.14);
      color:#fff;border-radius:11px;padding:11px 13px;font-size:15px;outline:none;transition:border-color .15s}
    #kp-landing input:focus{border-color:#ffd27a}
    #kp-landing #kp-code{letter-spacing:.3em;text-transform:uppercase;font-weight:700;text-align:center}
    #kp-landing button{width:100%;border:0;border-radius:12px;padding:13px;font-size:15px;font-weight:700;
      cursor:pointer;transition:transform .08s,filter .15s}
    #kp-landing button:active{transform:translateY(1px)}
    #kp-landing .primary{background:linear-gradient(180deg,#ffd27a,#f7a73a);color:#2a1a00;margin-top:16px}
    #kp-landing .primary:hover{filter:brightness(1.06)}
    #kp-landing .join-row{display:flex;gap:8px;margin-top:8px}
    #kp-landing .join-row input{flex:1}
    #kp-landing .ghost{width:auto;background:rgba(255,255,255,.1);color:#eef;border:1px solid rgba(255,255,255,.16);padding:11px 16px}
    #kp-landing .ghost:hover{background:rgba(255,255,255,.16)}
    #kp-landing .divider{display:flex;align-items:center;gap:10px;margin:18px 0 10px;opacity:.5;font-size:11px;letter-spacing:.08em}
    #kp-landing .divider:before,#kp-landing .divider:after{content:"";flex:1;height:1px;background:rgba(255,255,255,.14)}
    #kp-landing .solo{margin-top:16px;text-align:center}
    #kp-landing .solo a{color:#9fb0d6;font-size:12.5px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
    #kp-landing .solo a:hover{color:#eef}
    #kp-landing .err{color:#ff8a9a;font-size:12px;min-height:16px;margin-top:8px}
    #kp-landing .code-big{margin:14px 0 4px;text-align:center;font:800 42px ui-monospace,SFMono-Regular,monospace;
      letter-spacing:.22em;color:#ffd27a;background:rgba(0,0,0,.3);border:1px dashed rgba(255,210,122,.45);
      border-radius:14px;padding:18px 0}
    #kp-landing .code-hint{text-align:center;font-size:11.5px;opacity:.55;margin:0 0 16px}
    #kp-landing .ghost2{width:100%;background:rgba(255,255,255,.1);color:#eef;border:1px solid rgba(255,255,255,.16);margin-bottom:10px}
    #kp-landing .ghost2:hover{background:rgba(255,255,255,.16)}
  `;

  const el = document.createElement('div');
  el.id = 'kp-landing';
  el.innerHTML = `
    <div class="card">
      <h1>KART ROYALE</h1>
      <p class="sub">Carreras con amigos — crea una sala y pásales el código.</p>

      <label for="kp-name">Tu nombre</label>
      <input id="kp-name" maxlength="16" placeholder="Tu nombre" autocomplete="off" />

      <button class="primary" id="kp-create">Crear sala nueva</button>

      <div class="divider">O ÚNETE CON UN CÓDIGO</div>
      <div class="join-row">
        <input id="kp-code" maxlength="8" placeholder="CÓDIGO" autocomplete="off" />
        <button class="ghost" id="kp-join">Unirse</button>
      </div>
      <div class="err" id="kp-err"></div>

      <div class="solo"><a id="kp-solo">Jugar solo (sin conexión)</a></div>
    </div>
  `;

  document.head.appendChild(style);
  document.body.appendChild(el);

  const nameInput = el.querySelector<HTMLInputElement>('#kp-name')!;
  const codeInput = el.querySelector<HTMLInputElement>('#kp-code')!;
  const err = el.querySelector<HTMLDivElement>('#kp-err')!;
  nameInput.value = savedName;
  (savedName ? codeInput : nameInput).focus();

  const card = el.querySelector<HTMLDivElement>('.card')!;

  // Tras crear, muestra el código en grande para compartirlo antes de entrar.
  const showCreated = (code: string, name: string) => {
    const link = location.origin + location.pathname + '?room=' + encodeURIComponent(code);
    card.innerHTML = `
      <h1>KART ROYALE</h1>
      <p class="sub">¡Sala creada! Pásales el código (o el enlace) a tus amigos.</p>
      <div class="code-big">${code}</div>
      <p class="code-hint">Entran en “Unirse” y escriben este código</p>
      <button class="ghost2" id="kp-copy2">⧉ Copiar enlace de invitación</button>
      <button class="primary" id="kp-enter">Entrar a la sala</button>
      <div class="solo"><a id="kp-back">← Volver</a></div>
    `;
    card.querySelector('#kp-enter')!.addEventListener('click', () => goToRoom(code, name));
    card.querySelector('#kp-back')!.addEventListener('click', () => location.reload());
    const copy = card.querySelector<HTMLButtonElement>('#kp-copy2')!;
    copy.addEventListener('click', () => {
      const ok = () => { copy.textContent = '✓ ¡Enlace copiado!'; setTimeout(() => { copy.textContent = '⧉ Copiar enlace de invitación'; }, 1500); };
      navigator.clipboard?.writeText(link).then(ok).catch(() => {
        const t = document.createElement('input'); t.value = link; document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); ok(); } catch { copy.textContent = link; }
        t.remove();
      });
    });
  };

  // Entrada por enlace (?room sin nombre): pide solo el nombre y entra a esa sala.
  const showJoinName = (room: string) => {
    card.innerHTML = `
      <h1>KART ROYALE</h1>
      <p class="sub">Te uniste a la sala <b style="color:#ffd27a;letter-spacing:.14em">${room}</b></p>
      <label for="kp-jname">Tu nombre</label>
      <input id="kp-jname" maxlength="16" placeholder="Tu nombre" autocomplete="off" />
      <button class="primary" id="kp-jenter">Entrar</button>
    `;
    const jname = card.querySelector<HTMLInputElement>('#kp-jname')!;
    jname.value = savedName;
    jname.focus();
    const enter = () => goToRoom(room, pickName(jname));
    card.querySelector('#kp-jenter')!.addEventListener('click', enter);
    jname.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') enter(); });
  };

  const create = () => showCreated(genCode(), pickName(nameInput));
  const join = () => {
    const code = cleanCode(codeInput.value);
    if (!code) { err.textContent = 'Escribe el código de la sala.'; codeInput.focus(); return; }
    goToRoom(code, pickName(nameInput));
  };

  el.querySelector('#kp-create')!.addEventListener('click', create);
  el.querySelector('#kp-join')!.addEventListener('click', join);
  el.querySelector('#kp-solo')!.addEventListener('click', () => { el.remove(); style.remove(); onSolo(); });
  codeInput.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') join(); });
  nameInput.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') create(); });

  // Si llegó por enlace a una sala (sin nombre), muestra solo el campo de nombre.
  if (roomParam) showJoinName(roomParam);

  return true;
}
