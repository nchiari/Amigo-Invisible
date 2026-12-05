/* Panel del organizador */
(function () {
  const $ = id => document.getElementById(id);
  const STORE = 'amigo-invisible-v1';
  const EMOJIS = ['🎁', '🎄', '🎅', '🤶', '⛄', '❄️', '✨', '🎉', '🥳', '🤫', '😉', '😂', '❤️', '💝', '🌟', '🔔', '🦌', '🍪', '☕', '🍷', '🙌', '👀'];

  const defaults = {
    event: { name: '', budget: '', date: '' },
    participants: [],
    subject: '🎁 ¡Ya tenemos amigo invisible!',
    message: 'Este año jugamos al amigo invisible 🎄✨\nTocá el botón para descubrir a quién le vas a regalar. ¡Shhh, es secreto! 🤫',
    forced: [],  // «tiene que regalarle a»
    blocked: [], // «no puede regalarle a»
    avoidPairs: true,
    ejs: { key: '', service: '', template: '' },
    fromName: '',
    testMode: false,
    testEmail: '',
    draw: null, // [{ id, to, link, status }]
    drawId: null,
    sentDraw: null, // copia del último sorteo enviado de verdad: { id, at, pairs: [{ g, r }] }
    drafts: {}, // lo que está a medio escribir
    open: {}    // secciones desplegadas
  };

  let state = load();

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (!saved) return structuredClone(defaults);
      delete saved.excluded; // formato viejo de las exclusiones: no se reutiliza
      // Un envío cortado por un F5 queda para reintentar
      (saved.draw || []).forEach(e => { if (e.status === 'sending') { e.status = 'error'; e.error = 'Se interrumpió al recargar'; } });
      return { ...structuredClone(defaults), ...saved };
    } catch { return structuredClone(defaults); }
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* sin almacenamiento */ }
  }

  const uid = () => Math.random().toString(36).slice(2, 9);
  const byId = id => state.participants.find(p => p.id === id);
  const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

  function toast(msg, ms = 2600) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), ms);
  }

  /* ---------- Formulario: evento y mensaje ---------- */
  function bindInput(id, get, set) {
    const el = $(id);
    el[el.type === 'checkbox' ? 'checked' : 'value'] = get();
    el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
      set(el.type === 'checkbox' ? el.checked : el.value.trim());
      save();
      // Un sorteo hecho en modo prueba nunca pasa al envío real (ni al revés): al cambiar, se descarta
      if (id === 'testMode') { renderTestMode(); invalidateDraw(); save(); }
      if (id.startsWith('ejs')) renderConfigStatus();
    });
  }

  bindInput('eventName', () => state.event.name, v => state.event.name = v);
  bindInput('eventBudget', () => state.event.budget, v => state.event.budget = v);
  // Fecha en DD/MM/AAAA: las barras se ponen solas mientras se escribe
  state.event.date = AI.formatDate(state.event.date) || state.event.date;
  $('eventDate').addEventListener('input', ev => {
    const el = $('eventDate');
    if (!ev.inputType || !ev.inputType.startsWith('delete')) {
      const digits = el.value.replace(/\D/g, '').slice(0, 8);
      el.value = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
    }
    el.classList.toggle('invalid', !!el.value && el.value.length === 10 && !AI.isValidDate(el.value));
  });
  bindInput('eventDate', () => state.event.date, v => state.event.date = v);
  bindInput('mailSubject', () => state.subject, v => state.subject = v);
  bindInput('mailMessage', () => state.message, v => state.message = v);
  bindInput('avoidPairs', () => state.avoidPairs, v => state.avoidPairs = v);
  bindInput('ejsKey', () => state.ejs.key, v => state.ejs.key = v);
  bindInput('ejsService', () => state.ejs.service, v => state.ejs.service = v);
  bindInput('ejsTemplate', () => state.ejs.template, v => state.ejs.template = v);
  bindInput('fromName', () => state.fromName, v => state.fromName = v);
  bindInput('testMode', () => state.testMode, v => state.testMode = v);
  bindInput('testEmail', () => state.testEmail, v => state.testEmail = v);

  /* ---------- Que F5 no borre nada ---------- */
  ['pName', 'pEmail', 'pNotes', 'bulkInput'].forEach(id => {
    const el = $(id);
    if (state.drafts[id]) el.value = state.drafts[id];
    el.addEventListener('input', () => { state.drafts[id] = el.value; save(); });
  });
  ['bulk', 'advanced', 'mailConfig'].forEach(id => {
    const el = $(id);
    if (state.open[id]) el.open = true;
    el.addEventListener('toggle', () => { state.open[id] = el.open; save(); });
  });
  ['ruleMutual'].forEach(id => {
    const el = $(id);
    if (id in state.drafts) el.checked = state.drafts[id];
    el.addEventListener('change', () => { state.drafts[id] = el.checked; save(); });
  });
  $('ruleMutual').addEventListener('change', () => renderBuilder());
  const clearDrafts = (...ids) => { ids.forEach(id => delete state.drafts[id]); save(); };

  function renderTestMode() {
    $('testEmailWrap').classList.toggle('hidden', !state.testMode);
  }
  function ejsReady() {
    return state.ejs.key && state.ejs.service && state.ejs.template;
  }
  function renderConfigStatus() {
    const s = $('configStatus');
    s.textContent = ejsReady() ? 'listo ✓' : 'sin configurar';
    s.classList.toggle('pill--ok', !!ejsReady());
  }

  /* ---------- Emojis ---------- */
  EMOJIS.forEach(e => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = e;
    b.addEventListener('mousedown', ev => ev.preventDefault()); // mantiene el foco en el textarea
    b.addEventListener('click', () => insertEmoji(e));
    $('emojiBar').appendChild(b);
  });
  let lastField = $('mailMessage');
  ['mailMessage', 'mailSubject'].forEach(id => $(id).addEventListener('focus', () => { lastField = $(id); }));

  function insertEmoji(e) {
    const el = lastField;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, start) + e + el.value.slice(end);
    el.selectionStart = el.selectionEnd = start + e.length;
    el.dispatchEvent(new Event('input'));
  }

  /* ---------- Participantes ---------- */
  function addParticipant(name, email, notes = '') {
    name = name.trim(); email = email.trim().toLowerCase(); notes = notes.trim().slice(0, 300);
    if (!name || !isEmail(email)) return 'invalid';
    if (state.participants.some(p => p.email === email)) return 'dup';
    state.participants.push({ id: uid(), name, email, notes });
    return 'ok';
  }

  $('addForm').addEventListener('submit', ev => {
    ev.preventDefault();
    const r = addParticipant($('pName').value, $('pEmail').value, $('pNotes').value);
    if (r === 'dup') return toast('Ese correo ya está en la lista 🤔');
    if (r === 'invalid') return toast('Revisá el nombre y el correo ✍️');
    $('pName').value = ''; $('pEmail').value = ''; $('pNotes').value = '';
    clearDrafts('pName', 'pEmail', 'pNotes');
    $('pName').focus();
    invalidateDraw();
    save(); renderAll();
  });

  $('bulkAdd').addEventListener('click', () => {
    const lines = $('bulkInput').value.split('\n').map(l => l.trim()).filter(Boolean);
    let ok = 0, bad = 0;
    lines.forEach(l => {
      // Nombre, correo y, opcional, comentarios después del correo
      const m = l.match(/^(.+?)[,;\t<]\s*([^\s,;<>]+@[^\s,;<>]+)>?\s*(?:[,;\t]\s*(.*))?$/);
      if (m && addParticipant(m[1].replace(/["']/g, ''), m[2], m[3] || '') === 'ok') ok++; else bad++;
    });
    $('bulkInput').value = '';
    clearDrafts('bulkInput');
    if (ok) invalidateDraw();
    save(); renderAll();
    toast(`✅ ${ok} añadidos${bad ? ` · ⚠️ ${bad} con problemas` : ''}`);
  });

  function removeParticipant(id) {
    state.participants = state.participants.filter(p => p.id !== id);
    state.forced = state.forced.filter(r => r.from !== id && r.to !== id);
    state.blocked = state.blocked.filter(r => r.from !== id && r.to !== id);
    invalidateDraw();
    save(); renderAll();
  }

  function setNotes(id, notes) {
    const p = byId(id);
    if (!p) return;
    p.notes = notes.trim().slice(0, 300);
    refreshLinks();
    save(); renderParticipants();
  }

  function renderParticipants() {
    const list = $('participantList');
    list.innerHTML = '';
    state.participants.forEach((p, i) => {
      const li = document.createElement('li');
      const name = AI.escapeHtml(p.name);
      li.innerHTML = `
        <span class="avatar" style="--h:${(i * 57) % 360}">${AI.escapeHtml(p.name.charAt(0).toUpperCase())}</span>
        <span class="plist__info"><b>${name}</b><small>${AI.escapeHtml(p.email)}</small></span>
        <button class="icon-btn" data-act="notes" type="button" title="${p.notes ? 'Editar comentarios' : 'Añadir comentarios'}" aria-label="Comentarios de ${name}">${p.notes ? '✏️' : '📝'}</button>
        <button class="icon-btn" data-act="del" type="button" aria-label="Quitar a ${name}">✕</button>
        <p class="plist__notes">${p.notes ? '💡 ' + AI.escapeHtml(p.notes) : ''}</p>`;
      li.querySelector('[data-act=del]').addEventListener('click', () => removeParticipant(p.id));
      li.querySelector('[data-act=notes]').addEventListener('click', () => {
        if (li.querySelector('.plist__edit')) return;
        li.querySelector('.plist__notes').classList.add('hidden');
        const box = document.createElement('div');
        box.className = 'plist__edit';
        box.innerHTML = `<textarea maxlength="300" placeholder="Gustos, talles, qué no le regalarías…" aria-label="Comentarios de ${name}"></textarea>
          <div><button class="btn btn--ghost btn--sm" data-act="cancel" type="button">Cancelar</button>
          <button class="btn btn--primary btn--sm" data-act="save" type="button">Guardar</button></div>`;
        const ta = box.querySelector('textarea');
        ta.value = p.notes || '';
        box.querySelector('[data-act=cancel]').addEventListener('click', renderParticipants);
        box.querySelector('[data-act=save]').addEventListener('click', () => {
          setNotes(p.id, ta.value);
          toast('💡 Comentarios guardados');
        });
        li.appendChild(box);
        ta.focus();
      });
      list.appendChild(li);
    });
    $('countBadge').textContent = state.participants.length;
    $('emptyList').classList.toggle('hidden', state.participants.length > 0);
  }

  /* ---------- Reglas secretas ---------- */
  function fillSelect(sel) {
    const prev = sel.value;
    sel.innerHTML = '<option value="">Elegí…</option>' + state.participants.map(p => `<option value="${p.id}">${AI.escapeHtml(p.name)}</option>`).join('');
    if (byId(prev)) sel.value = prev;
  }

  /* Constructor de reglas: «A [tiene que / no puede] regalarle a B» */
  const nameOf = id => byId(id)?.name || '¿?';
  let ruleType = state.drafts.ruleType === 'block' ? 'block' : 'force';

  document.querySelectorAll('.seg__opt').forEach(b => b.addEventListener('click', () => {
    ruleType = b.dataset.type;
    state.drafts.ruleType = ruleType; save();
    renderBuilder();
  }));
  ['ruleFrom', 'ruleTo'].forEach(id => $(id).addEventListener('change', renderBuilder));

  // Frase que explica la regla antes de añadirla
  function ruleSentence(type, a, b, both) {
    const A = `<b>${AI.escapeHtml(nameOf(a))}</b>`, B = `<b>${AI.escapeHtml(nameOf(b))}</b>`;
    if (type === 'force') return both ? `${A} y ${B} se regalan entre sí.` : `${A} tiene que regalarle a ${B}.`;
    return both ? `${A} y ${B} no pueden regalarse entre sí.` : `${A} no puede regalarle a ${B}.`;
  }

  function renderBuilder() {
    document.querySelectorAll('.seg__opt').forEach(b => {
      const on = b.dataset.type === ruleType;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on);
    });
    $('advanced').dataset.rule = ruleType;
    const a = $('ruleFrom').value, b = $('ruleTo').value;
    $('ruleMutualLabel').textContent = a && b && a !== b
      ? `Y también ${nameOf(b)} → ${nameOf(a)}`
      : 'Y también al revés';
    const ready = a && b && a !== b;
    $('rulePreview').innerHTML = ready ? ruleSentence(ruleType, a, b, $('ruleMutual').checked) : '';
    $('rulePreview').classList.toggle('hidden', !ready);
  }

  const same = (r, from, to) => r.from === from && r.to === to;

  $('addRule').addEventListener('click', () => {
    const from = $('ruleFrom').value, to = $('ruleTo').value;
    if (!from || !to) return toast('Elegí las dos personas 👆');
    if (from === to) return toast('Nadie se regala a sí mismo 😅');
    const pairs = [{ from, to }];
    if ($('ruleMutual').checked) pairs.push({ from: to, to: from });

    let forced = state.forced, blocked = state.blocked;
    if (ruleType === 'force') {
      for (const p of pairs) {
        if (blocked.some(r => same(r, p.from, p.to))) return toast(`Ya hay una regla de que ${nameOf(p.from)} no puede regalarle a ${nameOf(p.to)}. Quitala primero.`, 4500);
      }
      // Cada persona tiene una sola regla «tiene que»: la nueva reemplaza a la vieja
      const givers = pairs.map(p => p.from);
      const others = forced.filter(r => !givers.includes(r.from));
      for (const p of pairs) {
        const taken = others.find(r => r.to === p.to);
        if (taken) return toast(`A ${nameOf(p.to)} ya tiene que regalarle ${nameOf(taken.from)}.`, 4500);
      }
      forced = others.concat(pairs);
    } else {
      for (const p of pairs) {
        if (forced.some(r => same(r, p.from, p.to))) return toast(`Ya está fijado que ${nameOf(p.from)} le regala a ${nameOf(p.to)}. Quitá esa regla primero.`, 4500);
      }
      blocked = blocked.concat(pairs.filter(p => !blocked.some(r => same(r, p.from, p.to))));
    }

    // Antes de guardarla, se comprueba que el sorteo siga siendo posible
    if (state.participants.length >= 3 && !solve(false, forced, blocked)) {
      return toast('😵 Con esa regla nadie podría completar el sorteo. Probá con otra.', 4500);
    }
    state.forced = forced; state.blocked = blocked;
    invalidateDraw(); save(); renderRules(true);
    toast('✅ Regla añadida');
  });

  // Una línea por regla; si va en los dos sentidos, se muestra una sola vez
  function ruleItems() {
    const items = [];
    [['force', 'forced'], ['block', 'blocked']].forEach(([type, key]) => {
      const rules = state[key], shown = new Set();
      rules.forEach(r => {
        if (shown.has(r)) return;
        const back = rules.find(o => same(o, r.to, r.from));
        const group = back ? [r, back] : [r];
        group.forEach(g => shown.add(g));
        items.push({ type, key, group, text: ruleSentence(type, r.from, r.to, !!back) });
      });
    });
    return items;
  }

  function renderRules(reset) {
    ['ruleFrom', 'ruleTo'].forEach(id => {
      if (reset) $(id).value = '';
      fillSelect($(id));
    });
    renderBuilder();

    const ul = $('ruleList');
    ul.innerHTML = '';
    const items = ruleItems();
    items.forEach(it => {
      const li = document.createElement('li');
      li.className = 'rule rule--' + it.type;
      li.innerHTML = `<span class="rule__icon">${it.type === 'force' ? '✅' : '🚫'}</span><span class="rule__text">${it.text}</span><button class="icon-btn" type="button" aria-label="Quitar regla">✕</button>`;
      li.querySelector('button').addEventListener('click', () => {
        state[it.key] = state[it.key].filter(x => !it.group.includes(x));
        invalidateDraw(); save(); renderRules();
      });
      ul.appendChild(li);
    });

    // Aviso en vivo: si al quitar gente las reglas dejan de cerrar, se ve acá
    const st = $('ruleStatus');
    const check = items.length && state.participants.length >= 3;
    const ok = check && !!solve(false);
    st.classList.toggle('hidden', !check);
    st.classList.toggle('rule-status--bad', check && !ok);
    st.textContent = ok
      ? `👌 ${items.length === 1 ? 'Con esta regla' : `Con estas ${items.length} reglas`} el sorteo funciona.`
      : '⚠️ Con estas reglas el sorteo no se puede hacer. Quitá alguna.';
  }

  /* ---------- Sorteo ---------- */
  function shuffle(a) {
    const arr = a.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /* Backtracking aleatorio: respeta las parejas fijas,
     y el resto sale al azar de verdad. */
  function solve(avoidPairs, forcedRules = state.forced, blockedRules = state.blocked) {
    const ids = state.participants.map(p => p.id);
    const forced = Object.fromEntries(forcedRules.map(r => [r.from, r.to]));
    const forcedTargets = new Set(Object.values(forced));
    const isBlocked = (g, r) => blockedRules.some(b => b.from === g && b.to === r);

    const options = g => {
      if (forced[g]) return [forced[g]];
      return shuffle(ids.filter(r => r !== g && !forcedTargets.has(r) && !isBlocked(g, r)));
    };
    // Primero los más restringidos, para cortar ramas rápido
    const givers = shuffle(ids).sort((a, b) => options(a).length - options(b).length);

    const assign = {}, taken = new Set();
    let steps = 0;
    function bt(i) {
      if (++steps > 200000) return false;
      if (i === givers.length) return true;
      const g = givers[i];
      for (const r of options(g)) {
        if (taken.has(r)) continue;
        const mutual = assign[r] === g;
        if (avoidPairs && mutual && !(forced[g] === r && forced[r] === g)) continue;
        assign[g] = r; taken.add(r);
        if (bt(i + 1)) return true;
        delete assign[g]; taken.delete(r);
      }
      return false;
    }
    return bt(0) ? assign : null;
  }

  /* Control final: si algo no cuadra, no se manda nada */
  function checkRules(assign) {
    const ids = state.participants.map(p => p.id);
    if (ids.some(g => !assign[g])) return 'alguien quedó sin asignar.';
    if (ids.some(g => assign[g] === g)) return 'a alguien le tocó sí mismo.';
    if (new Set(ids.map(g => assign[g])).size !== ids.length) return 'alguien recibe dos regalos.';
    const f = state.forced.find(r => assign[r.from] !== r.to);
    if (f) return `no se respetó que ${byId(f.from).name} le regale a ${byId(f.to).name}.`;
    const b = state.blocked.find(r => assign[r.from] === r.to);
    if (b) return `a ${byId(b.from).name} le tocó ${byId(b.to).name} y no podía.`;
    return null;
  }

  const decodeDraw = draw => draw.map(e => AI.decodeToken(new URL(e.link).searchParams.get('t')));

  // Guarda aparte el sorteo enviado: si después cambia la lista o se sortea de nuevo, no se pierde
  function archiveSent() {
    if (state.testMode || !state.draw || !state.draw.some(e => e.status === 'ok')) return;
    state.sentDraw = { id: state.drawId, at: Date.now(), pairs: decodeDraw(state.draw).map(({ g, r }) => ({ g, r })) };
    save(); renderResults();
  }

  function renderSent() {
    const s = state.sentDraw;
    const isCurrent = s && state.draw && state.drawId === s.id;
    $('sentBtn').classList.toggle('hidden', !s || isCurrent);
    if (s) {
      const d = new Date(s.at);
      const when = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      $('sentBtn').textContent = `🔒 Ver el último sorteo enviado (${when})`;
      $('sentBtn').dataset.when = when;
    }
  }

  function invalidateDraw() {
    if (state.draw) { state.draw = null; renderResults(); }
  }

  function buildLink(giver, receiver, drawId) {
    const token = AI.encodeToken({
      i: drawId, // identifica el sorteo: los enlaces de pruebas viejas no lo tienen
      ...(state.testMode ? { p: 1 } : {}), // enlace de un sorteo de prueba
      g: giver.name, r: receiver.name,
      e: state.event.name, b: state.event.budget, d: state.event.date,
      ...(receiver.notes ? { n: receiver.notes } : {}) // comentarios de quien recibe
    });
    const url = new URL('ver.html', location.href);
    url.search = '?t=' + token;
    url.hash = '';
    return url.toString();
  }

  // Si se editan comentarios después de sortear, los enlaces se rehacen con la misma asignación
  function refreshLinks() {
    if (!state.draw) return;
    const pairs = decodeDraw(state.draw);
    state.draw.forEach((e, i) => {
      const giver = byId(e.id);
      const receiver = byId(e.to) || state.participants.find(p => p.name === pairs[i].r);
      if (giver && receiver) { e.to = receiver.id; e.link = buildLink(giver, receiver, state.drawId); }
    });
    renderResults();
  }

  function personalize(text, p) {
    return text.replace(/\{nombre\}/gi, p.name);
  }

  function emailFor(p, link) {
    // Solo se avisa que hay pistas; el contenido se ve recién al abrir el regalo
    let hasNotes = false;
    try { hasNotes = !!AI.decodeToken(new URL(link).searchParams.get('t')).n; } catch { /* vista previa */ }
    if (new URL(link).searchParams.has('demo')) hasNotes = state.participants.some(x => x.notes);
    return AI.buildEmailHtml({
      hasNotes,
      name: p.name,
      message: personalize(state.message, p),
      link,
      eventName: state.event.name,
      budget: state.event.budget,
      date: state.event.date,
      fromName: state.fromName
    });
  }

  async function sendOne(entry) {
    const p = byId(entry.id);
    const to = state.testMode ? state.testEmail : p.email;
    const subject = personalize(state.subject || 'Amigo Invisible 🎁', p) + (state.testMode ? ` [prueba → ${p.name}]` : '');
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: state.ejs.service,
        template_id: state.ejs.template,
        user_id: state.ejs.key,
        template_params: {
          to_email: to,
          to_name: p.name,
          subject,
          from_name: state.fromName || 'Amigo Invisible',
          html_body: emailFor(p, entry.link),
          link: entry.link
        }
      })
    });
    if (!res.ok) throw new Error((await res.text()) || res.status);
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let sending = false;

  async function sendAll(onlyFailed) {
    if (sending) return;
    // Doble control: un sorteo de prueba no se envía de verdad
    if (!!state.drawTest !== !!state.testMode) {
      invalidateDraw(); save();
      return toast('Ese sorteo era de prueba. Tocá «Sortear» para hacer uno nuevo y enviarlo de verdad.', 5000);
    }
    sending = true;
    $('drawBtn').disabled = $('retryBtn').disabled = $('secretBtn').disabled = true;
    for (const entry of state.draw) {
      if (onlyFailed && entry.status === 'ok') continue;
      entry.status = 'sending'; renderResults();
      try {
        await sendOne(entry);
        entry.status = 'ok';
      } catch (err) {
        entry.status = 'error';
        entry.error = String(err.message || err).slice(0, 140);
      }
      save(); renderResults();
      await sleep(1100); // EmailJS limita la frecuencia de envíos
    }
    sending = false;
    $('drawBtn').disabled = $('retryBtn').disabled = $('secretBtn').disabled = false;
    archiveSent();
    const fails = state.draw.filter(e => e.status === 'error').length;
    toast(fails ? `⚠️ ${fails} correos fallaron` : '🎉 ¡Correos enviados!', 4000);
  }

  function validate() {
    if (state.participants.length < 3) return 'Necesitás al menos 3 participantes 🧑‍🤝‍🧑';
    if (!state.message.trim()) return 'Escribí un mensaje para el correo ✍️';
    if (state.event.date && !AI.isValidDate(state.event.date)) return 'La fecha tiene que ser DD/MM/AAAA, por ejemplo 24/12/2026 📅';
    if (state.testMode && !isEmail(state.testEmail)) return 'Poné tu correo para el modo prueba 🧪';
    return null;
  }

  function runDraw() {
    const err = validate();
    if (err) { toast(err); return false; }

    let assign = solve(state.avoidPairs);
    if (!assign && state.avoidPairs) assign = solve(false);
    if (!assign) { toast('😵 Con esas reglas no hay sorteo posible. Revisalas en Opciones avanzadas.', 4500); return false; }
    const broken = checkRules(assign);
    if (broken) { alert('⛔ Sorteo descartado: ' + broken); return false; }

    const drawId = uid();
    state.drawId = drawId;
    state.drawTest = !!state.testMode;
    state.draw = state.participants.map(p => ({
      id: p.id,
      to: assign[p.id],
      link: buildLink(p, byId(assign[p.id]), drawId),
      status: 'pending'
    }));
    save(); renderResults();
    return true;
  }

  // Si ya salieron correos reales, sortear de nuevo deja esos enlaces desactualizados
  function canRedraw() {
    return !(state.draw && state.draw.some(e => e.status === 'ok') && !state.testMode) ||
      confirm('Ya enviaste correos de este sorteo. Si sorteás de nuevo, esos enlaces quedan desactualizados. ¿Seguir?');
  }

  /* Antes de sortear se elige: revisar el resultado o enviarlo sin que nadie lo vea */
  function askMode() {
    const err = validate();
    if (err) return toast(err);
    if (!canRedraw()) return;
    $('modeChoose').classList.remove('hidden');
    $('modeBlind').classList.add('hidden');
    $('modeDialog').showModal();
  }
  $('drawBtn').addEventListener('click', askMode);
  $('redrawBtn').addEventListener('click', askMode);

  $('modeReview').addEventListener('click', () => {
    $('modeDialog').close();
    if (runDraw()) openReview();
  });
  $('modeBlindBtn').addEventListener('click', () => {
    const n = state.participants.length;
    $('blindInfo').innerHTML = state.testMode
      ? `🧪 <b>Modo prueba activado:</b> los ${n} correos te llegan a vos, así que al abrirlos vas a ver el resultado. Para no verlo, desactivá el modo prueba.`
      : `Se va a hacer el sorteo y se van a enviar <b>${n} correos</b> a los participantes de verdad. Nadie ve el resultado en esta pantalla, ni siquiera vos.`;
    $('modeChoose').classList.add('hidden');
    $('modeBlind').classList.remove('hidden');
  });
  $('blindBack').addEventListener('click', () => {
    $('modeBlind').classList.add('hidden');
    $('modeChoose').classList.remove('hidden');
  });
  $('blindSend').addEventListener('click', () => {
    if (!ejsReady()) {
      $('modeDialog').close();
      $('mailConfig').open = true;
      $('mailConfig').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return toast('Primero configurá EmailJS ✉️', 4500);
    }
    $('modeDialog').close();
    if (!runDraw()) return; // las reglas se controlan igual: si algo falla, no sale nada
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    sendAll(true);
  });
  $('modeDialog').addEventListener('click', ev => {
    if (ev.target.matches('[data-close]') || ev.target === $('modeDialog')) $('modeDialog').close();
  });
  $('retryBtn').addEventListener('click', () => {
    if (!ejsReady()) { $('mailConfig').open = true; return toast('Primero configurá EmailJS ✉️'); }
    sendAll(true);
  });

  /* ---------- Resultados ---------- */
  const STATUS = {
    pending: ['⏳', 'Sorteado, falta enviar'],
    sending: ['📤', 'Enviando…'],
    ok: ['✅', 'Enviado'],
    error: ['⚠️', 'Falló']
  };

  function renderResults() {
    renderSent();
    const box = $('results');
    if (!state.draw) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    const ul = $('sendList');
    ul.innerHTML = '';
    state.draw.forEach(entry => {
      const p = byId(entry.id);
      if (!p) return;
      const [icon, label] = STATUS[entry.status] || STATUS.pending;
      const li = document.createElement('li');
      li.className = 'send--' + entry.status;
      li.innerHTML = `
        <span class="send__status" title="${label}">${icon}</span>
        <span class="plist__info"><b>${AI.escapeHtml(p.name)}</b><small>${entry.status === 'error' ? AI.escapeHtml(entry.error || label) : label}</small></span>
        <span class="send__btns">
          <button class="icon-btn" data-act="copy" type="button" title="Copiar enlace">🔗</button>
          <a class="icon-btn" data-act="mail" title="Enviar desde mi correo">✉️</a>
        </span>`;
      li.querySelector('[data-act=copy]').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(entry.link); toast(`🔗 Enlace de ${p.name} copiado`); }
        catch { prompt('Copiá este enlace:', entry.link); }
      });
      const body = `${personalize(state.message, p)}\n\n👉 Descubrí a quién le regalás: ${entry.link}`;
      li.querySelector('[data-act=mail]').href =
        `mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(personalize(state.subject, p))}&body=${encodeURIComponent(body)}`;
      ul.appendChild(li);
    });
    $('retryBtn').classList.toggle('hidden', !state.draw.some(e => e.status === 'error'));
    const unsent = state.draw.some(e => e.status === 'pending');
    $('secretBtn').textContent = unsent ? '🔒 Revisar y enviar' : '🔒 Ver quién le tocó a quién';
    $('secretBtn').className = 'btn ' + (unsent ? 'btn--primary btn--big' : 'btn--ghost');
  }

  /* ---------- Resultados con código ---------- */
  // Hash SHA-256 del código, para que no figure en texto plano en el código fuente
  const CODE_HASH = '56a3a46a3ba4fb713fd3e4cfa51a5748abf2c2662fefb0b5a863fdef34572255';

  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function resetSecret() {
    $('codeInput').value = '';
    $('codeForm').classList.remove('hidden');
    $('codeError').classList.add('hidden');
    $('secretList').classList.add('hidden');
    $('secretList').innerHTML = '';
    $('secretActions').classList.add('hidden');
    $('secretNote').classList.add('hidden');
  }

  let reviewMode = 'current'; // 'current' = sorteo actual, 'sent' = último enviado

  function openReview(mode) {
    reviewMode = mode === 'sent' ? 'sent' : 'current';
    resetSecret();
    $('secretDialog').showModal();
    $('codeInput').focus();
  }
  $('secretBtn').addEventListener('click', () => openReview('current'));
  $('sentBtn').addEventListener('click', () => openReview('sent'));

  function showPairs() {
    const archived = reviewMode === 'sent';
    const pairs = archived ? state.sentDraw.pairs : decodeDraw(state.draw || []);
    $('secretNote').textContent = archived ? `📬 Sorteo enviado el ${$('sentBtn').dataset.when}` : '';
    $('secretNote').classList.toggle('hidden', !archived);
    const to = Object.fromEntries(pairs.map(p => [p.g, p.r]));
    $('secretList').innerHTML = pairs.map(p => `
      <li><b>${AI.escapeHtml(p.g)}</b><span>🎁 →</span><b>${AI.escapeHtml(p.r)}</b>${to[p.r] === p.g ? '<i title="Se regalan entre sí">⇄</i>' : ''}</li>`).join('');
    $('secretList').classList.remove('hidden');

    // Envío desde la revisión: solo los que todavía no salieron
    const toSend = archived ? 0 : (state.draw || []).filter(e => e.status !== 'ok').length;
    $('secretActions').classList.toggle('hidden', !toSend);
    $('sendBtn').textContent = `📨 Está bien, enviar ${toSend} correo${toSend === 1 ? '' : 's'}`;
    $('sendInfo').textContent = state.testMode
      ? `🧪 Modo prueba: todos los correos van a ${state.testEmail}.`
      : '⚠️ Los correos van a los participantes de verdad.';
  }

  $('codeForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    if (await sha256($('codeInput').value.trim()) !== CODE_HASH) {
      $('codeError').classList.remove('hidden');
      $('codeInput').value = '';
      $('codeForm').classList.remove('shake'); void $('codeForm').offsetWidth; $('codeForm').classList.add('shake');
      return;
    }
    $('codeForm').classList.add('hidden');
    $('codeError').classList.add('hidden');
    showPairs();
  });

  $('sendBtn').addEventListener('click', () => {
    if (!ejsReady()) {
      $('secretDialog').close();
      $('mailConfig').open = true;
      $('mailConfig').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return toast('Primero configurá EmailJS ✉️ (o copiá los enlaces a mano)', 4500);
    }
    $('secretDialog').close();
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    sendAll(true);
  });

  $('redrawInBtn').addEventListener('click', () => {
    if (canRedraw() && runDraw()) showPairs(); // sigue desbloqueado: muestra el nuevo resultado
  });

  // Al cerrar se borra todo, así no queda nada a la vista
  $('secretDialog').addEventListener('click', ev => {
    if (ev.target.matches('[data-close]') || ev.target === $('secretDialog')) $('secretDialog').close();
  });
  $('secretDialog').addEventListener('close', resetSecret);

  /* ---------- Sorteos de prueba: no tocan el sorteo real ni envían nada ---------- */
  let sim = { runs: 0, ok: 0, seen: new Set() };

  function simRun() {
    if (state.participants.length < 3) { $('simDialog').close(); return toast('Necesitás al menos 3 participantes 🧑‍🤝‍🧑'); }
    let assign = solve(state.avoidPairs);
    if (!assign && state.avoidPairs) assign = solve(false);
    if (!assign) { $('simDialog').close(); return toast('😵 Con estas reglas no hay sorteo posible.', 4500); }

    // Cada regla se comprueba contra este sorteo, una por una
    const checks = ruleItems().map(it => ({
      text: it.text,
      ok: it.group.every(r => it.type === 'force' ? assign[r.from] === r.to : assign[r.from] !== r.to)
    }));
    const allOk = !checkRules(assign) && checks.every(c => c.ok);
    sim.runs++; if (allOk) sim.ok++;
    sim.seen.add(state.participants.map(p => assign[p.id]).join(','));
    const varied = sim.seen.size;

    $('simCount').innerHTML = `Prueba nº ${sim.runs} · ${allOk ? '✅' : '⚠️'} Reglas cumplidas en ${sim.ok} de ${sim.runs}`
      + `<small>${varied === 1 ? 'Hasta ahora salió siempre la misma combinación' : `Salieron ${varied} combinaciones distintas`}`
      + `${sim.runs >= 5 && varied === 1 ? '. Las reglas dejan muy poco lugar al azar: el resultado ya está casi definido.' : '.'}</small>`;
    $('simCount').classList.toggle('sim-count--bad', sim.ok !== sim.runs);
    $('simList').innerHTML = state.participants.map(p => {
      const r = byId(assign[p.id]);
      return `<li><b>${AI.escapeHtml(p.name)}</b><span>🎁 →</span><b>${AI.escapeHtml(r.name)}</b>${assign[r.id] === p.id ? '<i title="Se regalan entre sí">⇄</i>' : ''}</li>`;
    }).join('');
    $('simRules').innerHTML = checks.length
      ? checks.map(c => `<li class="${c.ok ? '' : 'is-bad'}"><span>${c.ok ? '✅' : '❌'}</span><span>${c.text}</span></li>`).join('')
      : '<li><span>ℹ️</span><span>No hay reglas cargadas: el sorteo es libre.</span></li>';
  }

  $('simBtn').addEventListener('click', () => {
    sim = { runs: 0, ok: 0, seen: new Set() };
    $('simDialog').showModal();
    simRun();
  });
  $('simAgain').addEventListener('click', simRun);
  $('simDialog').addEventListener('click', ev => {
    if (ev.target.matches('[data-close]') || ev.target === $('simDialog')) $('simDialog').close();
  });

  /* ---------- Vista previa ---------- */
  $('previewBtn').addEventListener('click', () => {
    const sample = state.participants[0] || { name: 'Nancy' };
    $('previewFrame').srcdoc = emailFor(sample, new URL('ver.html?demo=1', location.href).toString());
    $('previewDialog').showModal();
  });
  $('previewDialog').addEventListener('click', ev => {
    if (ev.target.matches('[data-close]') || ev.target === $('previewDialog')) $('previewDialog').close();
  });

  /* ---------- Copos de nieve ---------- */
  const snow = document.querySelector('.snow');
  for (let i = 0; i < 18; i++) {
    const f = document.createElement('i');
    f.textContent = i % 3 ? '❄' : '✦';
    f.style.left = Math.random() * 100 + '%';
    f.style.animationDuration = 8 + Math.random() * 10 + 's';
    f.style.animationDelay = -Math.random() * 15 + 's';
    f.style.fontSize = 8 + Math.random() * 12 + 'px';
    snow.appendChild(f);
  }

  function renderAll() {
    renderParticipants();
    renderRules();
    renderResults();
  }

  renderTestMode();
  renderConfigStatus();
  renderAll();
})();
