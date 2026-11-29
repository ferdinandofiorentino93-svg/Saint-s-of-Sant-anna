import { SUPABASE_CONFIG } from "./config-v0.1.7.js";
import { DEFAULT_LINEUPS, defaultPlayerSetup } from "./game-config-v0.1.7.js";
import { CARD_BY_ID, canAutomateTactic, getAbilityRule } from "./catalog-v0.1.7.js";

const $ = selector => document.querySelector(selector);
let client = null;
let activeMatchId = null;
let activeRoomCode = null;
let pollHandle = null;
let currentUser = null;
let currentView = null;
let toastFn = () => {};
let escape = value => String(value ?? '');

function showFeedback(text) { $('#room-feedback').textContent = text; }
function setOnlineStatus(title, text, connected = false) {
  $('#online-status').innerHTML = `<span class="status-dot ${connected ? '' : 'status-dot-muted'}"></span><div><strong>${escape(title)}</strong><p>${escape(text)}</p></div>`;
}

async function ensureClient() {
  if (client) return client;
  if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.anonKey) throw new Error("Configura URL e chiave pubblica in config.js.");
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  client = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  client.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user ?? null;
    setOnlineStatus(currentUser ? `Accesso effettuato: ${currentUser.email}` : 'Nessun account collegato', currentUser ? 'Puoi creare una stanza o unirti a una partita.' : 'Accedi per utilizzare il multiplayer.', Boolean(currentUser));
  });
  const { data } = await client.auth.getSession();
  currentUser = data.session?.user ?? null;
  setOnlineStatus(currentUser ? `Accesso effettuato: ${currentUser.email}` : 'Supabase configurato · accesso richiesto', currentUser ? 'Puoi creare una stanza o unirti a una partita.' : 'Inserisci le credenziali per accedere.', Boolean(currentUser));
  return client;
}

async function invoke(name, body = {}) {
  const supabase = await ensureClient();
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

async function refreshMatch() {
  if (!activeMatchId) return;
  const data = await invoke('match-action', { matchId: activeMatchId, action: 'sync' });
  currentView = data.viewState;
  renderOnlineMatch(currentView);
}

function subscribeToMatch() {
  if (pollHandle) clearInterval(pollHandle);
  // Polling autenticato: il client non legge mai direttamente la riga con le mani nascoste.
  pollHandle = setInterval(() => refreshMatch().catch(error => showFeedback(error.message)), 1800);
  refreshMatch().catch(error => showFeedback(error.message));
}

function unitMarkup(unit) {
  const id = unit.legendaryOverlay?.cardId ?? unit.cardId;
  const card = CARD_BY_ID[id];
  const fatigue = unit.legendaryOverlay?.fatigue ?? unit.fatigue;
  const maxFatigue = unit.legendaryOverlay?.maxFatigue ?? unit.maxFatigue;
  return `<div class="unit-card"><h3>${escape(card?.name ?? unit.name)}</h3><small>${escape(card?.roleLabel ?? unit.role)}</small><div class="unit-meta"><span>FATICA ${fatigue}/${maxFatigue}</span><span>${escape(unit.status)}</span></div></div>`;
}

function renderOnlineMatch(viewState) {
  const container = $('#online-match-display');
  if (!viewState) { container.hidden = true; return; }
  container.hidden = false;
  const mine = viewState.players.find(p => p.id === currentUser?.id);
  const other = viewState.players.find(p => p.id !== currentUser?.id);
  const flow = viewState.actionFlow ?? {};
  const myWindow = flow.phase === 'attack' ? flow.attackerId === currentUser?.id : flow.phase === 'defense' ? flow.defenderId === currentUser?.id : flow.phase === 'showdown' || flow.phase === 'shot' || flow.phase === 'endTurn' ? flow.attackerId === currentUser?.id : false;
  const myAttack = flow.attackerId === currentUser?.id;
  const shooters = (mine?.field ?? []).filter(u => u.role !== 'goalkeeper');
  const hand = mine?.hand ?? [];
  const phaseLabels = { attack: 'FASE OFFENSIVA', defense: 'RISPOSTA DIFENSIVA', showdown: 'CONFERMA SHOWDOWN', shot: 'TIRO IN PORTA', endTurn: 'FINE TURNO' };
  const actionControls = flow.phase === 'showdown' && myAttack
    ? '<button class="button button-primary" data-online-action="showdown">Conferma Showdown</button>'
    : flow.phase === 'shot' && myAttack
      ? `<label class="shot-picker">Tiratore <select id="online-shooter">${shooters.map(u => `<option value="${escape(u.instanceId)}">${escape(u.name)}</option>`).join('')}</select></label><button class="button button-primary" data-online-action="shot">Conferma tiro</button>`
      : flow.phase === 'endTurn' && myAttack
        ? '<button class="button button-primary" data-online-action="endTurn">Concludi turno →</button>'
        : myWindow
          ? `<button class="button button-light" data-online-action="pass">${flow.phase === 'attack' ? 'Ho terminato le azioni' : 'Passa la risposta'}</button>`
          : '';
  const abilities = (mine?.field ?? []).map(unit => {
    const cardId = unit.legendaryOverlay?.cardId ?? unit.cardId;
    const card = CARD_BY_ID[cardId];
    return (card?.abilities ?? []).map((ability, index) => {
      const rule = getAbilityRule(cardId, index);
      if (!rule || ability.costFatigue == null) return '';
      const fatigue = unit.legendaryOverlay?.fatigue ?? unit.fatigue;
      const cost = ability.costFatigue;
      const allowed = myWindow && ((flow.phase === 'attack' && flow.attackAP >= 1 && flow.attackAbilities < 2) || (flow.phase === 'defense' && flow.defenseAP >= 1 && flow.defenseAbilities < 2) || (flow.phase === 'shot' && ['beforeShot','afterShowdownWin'].includes(rule.timing) && flow.attackAP >= 1 && flow.attackAbilities < 2)) && fatigue >= cost;
      const choiceControl = rule.choice?.length ? `<label class="shot-picker">Scelta <select data-ability-choice="${escape(unit.instanceId)}:${index}">${rule.choice.map(c => `<option value="${escape(c.value)}">${escape(c.label)}</option>`).join('')}</select></label>` : '';
      const targetPool = rule.target === 'enemy' ? (other?.field ?? []) : (mine?.field ?? []);
      const targetControl = ['ally','enemy','unit'].includes(rule.target) ? `<label class="shot-picker">Bersaglio <select data-ability-target="${escape(unit.instanceId)}:${index}">${targetPool.map(t => `<option value="${escape(t.instanceId)}">${escape(t.name)}</option>`).join('')}</select></label>` : '';
      const multiTargetControl = rule.multiTarget ? `<div class="ability-checks"><small>Seleziona fino a ${rule.maxTargets} giocatori</small>${(mine?.field ?? []).map(t => `<label><input type="checkbox" data-ability-multi="${escape(unit.instanceId)}:${index}" value="${escape(t.instanceId)}"> ${escape(t.name)}</label>`).join('')}</div>` : '';
      return `<article class="hand-card"><div class="hand-type">ABILITÀ · ${escape(card?.roleLabel ?? unit.role)}</div><h4>${escape(ability.name)}</h4><p>${escape(ability.text)}</p><small>Quando: ${escape(rule.timing)} · Costo: ${cost} Fatica · 1 PA${rule.die ? ` · D${rule.die}` : ''}</small>${choiceControl}${targetControl}${multiTargetControl}<button class="button button-light" data-online-action="ability" data-unit="${escape(unit.instanceId)}" data-ability="${index}" data-die="${rule.die ?? 20}" ${allowed ? '' : 'disabled'}>${allowed ? 'Attiva abilità' : 'Non disponibile ora'}</button></article>`;
    }).join('');
  }).join('');
  const handCards = hand.map(id => {
    const card = CARD_BY_ID[id]; if (!card) return '';
    if (card.type === 'tactic') {
      const allowed = myWindow && ['attack','defense'].includes(flow.phase) && canAutomateTactic(card) && (flow.phase === 'attack' ? flow.attackAP >= 1 : flow.defenseAP >= 1);
      return `<article class="hand-card"><div class="hand-type">TATTICA</div><h4>${escape(card.name)}</h4><p>${escape(card.effect ?? '')}</p><small>Quando: prima dello Showdown · Costo: 1 PA</small><button class="button button-light" data-online-action="playTactic" data-card="${escape(id)}" ${allowed ? '' : 'disabled'}>${allowed ? 'Gioca tattica' : 'Non disponibile ora'}</button></article>`;
    }
    if (card.type === 'player' && card.version === 'Leggendaria') {
      const base = mine?.field?.find(u => u.cardId === card.baseCardId && !u.legendaryOverlay);
      const allowed = Boolean(base && myWindow && flow.phase === 'attack' && flow.attackAP >= 2);
      return `<article class="hand-card"><div class="hand-type">RANK UP · LEGGENDARIA</div><h4>${escape(card.name)}</h4><p>${escape(card.epithet ?? '')}</p><small>Quando: fase offensiva · Costo: 2 PA e 2 sostituzioni</small><button class="button button-light" data-online-action="rankUp" data-card="${escape(id)}" data-unit="${escape(base?.instanceId ?? '')}" ${allowed ? '' : 'disabled'}>${allowed ? 'Esegui Rank Up' : 'Non disponibile ora'}</button></article>`;
    }
    return '';
  }).join('');
  const activeLabel = viewState.status === 'finished' ? 'Partita conclusa' : myWindow ? 'È la tua finestra d’azione.' : 'In attesa dell’avversario…';
  container.innerHTML = `
    <div class="online-match-head"><div><div class="eyebrow">STANZA ${escape(activeRoomCode ?? '')}</div><h2>Partita multiplayer</h2></div><div class="turn-chip">TURNO ${viewState.currentTurn} / 9</div></div>
    <div class="scoreboard"><div class="score-team"><span class="team-caption">LA TUA SQUADRA</span><strong>${mine?.goals ?? 0}</strong><small>${escape(mine?.name ?? 'Tu')}</small></div><div class="score-divider">VS</div><div class="score-team"><span class="team-caption">AVVERSARIO</span><strong>${other?.goals ?? 0}</strong><small>${escape(other?.name ?? 'Avversario')}</small></div></div>
    <div class="turn-status"><b>${escape(phaseLabels[flow.phase] ?? 'IN ATTESA')}</b> · ${escape(activeLabel)}</div>
    <div class="action-points-online"><div><small>PA ATTACCO</small><strong>${flow.attackAP ?? 3}/3</strong></div><div><small>PA DIFESA</small><strong>${flow.defenseAP ?? 3}/3</strong></div><div><small>ABILITÀ ATTACCO</small><strong>${flow.attackAbilities ?? 0}/2</strong></div><div><small>ABILITÀ DIFESA</small><strong>${flow.defenseAbilities ?? 0}/2</strong></div></div>
    ${viewState.activeEvent ? `<div class="event-strip"><div><div class="eyebrow">EVENTO CONDIVISO</div><strong>${escape(viewState.activeEvent.name)}</strong><p>${escape(viewState.activeEvent.sourceEffectText ?? '')}</p></div><span>EVENTO</span></div>` : ''}
    <div class="field-grid"><section class="team-board"><div class="board-head"><h2>La tua formazione</h2></div><div class="unit-grid">${(mine?.field ?? []).map(unitMarkup).join('')}</div><div class="bench-head"><strong>Panchina</strong><span>${mine?.bench?.length ?? 0} / 5</span></div><div class="bench-list">${(mine?.bench ?? []).map(u => `<span class="bench-chip">${escape(u.cardId)} · ${escape(u.role)}</span>`).join('') || 'Vuota'}</div></section><section class="team-board opponent-board"><div class="board-head"><h2>Avversario</h2></div><div class="unit-grid">${(other?.field ?? []).map(unitMarkup).join('')}</div><div class="bench-head"><strong>Panchina</strong><span>${other?.bench?.length ?? 0} / 5</span></div></section></div>
    <div class="action-panel"><div class="action-head"><div><div class="eyebrow">AZIONI E RISPOSTE ALTERNATE</div><h2>${escape(phaseLabels[flow.phase] ?? 'Partita')}</h2></div></div><div class="action-buttons">${actionControls}</div>
    <div class="hand-header"><h3>Le tue carte</h3><span>${hand.length} carte</span></div><div class="hand-grid">${handCards || '<span class="muted-note">Nessuna carta giocabile in mano.</span>'}</div>
    <div class="hand-header"><h3>Abilità in campo</h3><span>Effetti disponibili in questa finestra</span></div><div class="hand-grid">${abilities || '<span class="muted-note">Nessuna abilità manuale strutturata in campo.</span>'}</div></div>
    ${viewState.lastShowdown ? `<div class="resolution-panel"><h3>Showdown</h3><p>Attacco ${viewState.lastShowdown.attackTotal} · Difesa ${viewState.lastShowdown.defenseTotal} · Differenza ${viewState.lastShowdown.difference > 0 ? '+' : ''}${viewState.lastShowdown.difference}</p></div>` : ''}
    ${viewState.lastShot ? `<div class="resolution-panel"><h3>${viewState.lastShot.result === 'goal' ? 'GOL!' : 'PARATA!'}</h3><p>Tiro ${viewState.lastShot.shotTotal} · Parata ${viewState.lastShot.saveTotal}</p></div>` : ''}
  `;
}

async function runOnlineAction(action, payload = {}) {
  if (!activeMatchId) throw new Error('Nessuna partita online attiva.');
  const data = await invoke('match-action', { matchId: activeMatchId, action, ...payload });
  currentView = data.viewState;
  renderOnlineMatch(currentView);
}

export function setupOnline({ toast, escapeHtml }) {
  toastFn = toast ?? toastFn;
  escape = escapeHtml ?? escape;
  const hasConfig = Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
  if (!hasConfig) {
    setOnlineStatus('Connessione non configurata', 'Inserisci URL e chiave pubblica in config.js. Il multiplayer si abilita dopo la configurazione e il deploy delle Edge Functions.');
    ['online-login','online-signup','online-create-room','online-join-room','online-logout'].forEach(id => { $(`#${id}`).disabled = true; });
  }

  $('#online-login').addEventListener('click', async () => {
    try {
      const supabase = await ensureClient();
      const { error } = await supabase.auth.signInWithPassword({ email: $('#online-email').value.trim(), password: $('#online-password').value });
      if (error) throw error;
      toastFn('Accesso effettuato.');
    } catch (error) { showFeedback(error.message); }
  });
  $('#online-signup').addEventListener('click', async () => {
    try {
      const supabase = await ensureClient();
      const { error } = await supabase.auth.signUp({ email: $('#online-email').value.trim(), password: $('#online-password').value });
      if (error) throw error;
      showFeedback('Registrazione inviata. Se il progetto richiede conferma email, controlla la posta.');
    } catch (error) { showFeedback(error.message); }
  });
  $('#online-logout').addEventListener('click', async () => {
    try { const supabase = await ensureClient(); const { error } = await supabase.auth.signOut(); if (error) throw error; showFeedback('Sessione chiusa.'); }
    catch (error) { showFeedback(error.message); }
  });
  $('#online-create-room').addEventListener('click', async () => {
    try {
      if (!currentUser) throw new Error('Accedi prima di creare una stanza.');
      const setup = defaultPlayerSetup(currentUser.id, currentUser.email ?? 'Giocatore', DEFAULT_LINEUPS.human);
      const data = await invoke('create-room', { playerSetup: setup });
      activeMatchId = data.matchId; activeRoomCode = data.roomCode;
      showFeedback(`Stanza creata. Codice da condividere: ${data.roomCode}`);
      subscribeToMatch();
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(data.roomCode).catch(() => {});
    } catch (error) { showFeedback(error.message); }
  });
  $('#online-join-room').addEventListener('click', async () => {
    try {
      if (!currentUser) throw new Error('Accedi prima di entrare in una stanza.');
      const setup = defaultPlayerSetup(currentUser.id, currentUser.email ?? 'Giocatore', DEFAULT_LINEUPS.cpu);
      const data = await invoke('join-room', { roomCode: $('#online-room-code').value.trim().toUpperCase(), playerSetup: setup });
      activeMatchId = data.matchId; activeRoomCode = data.roomCode;
      currentView = data.viewState; renderOnlineMatch(currentView); subscribeToMatch();
      showFeedback(`Sei entrato nella stanza ${data.roomCode}.`);
    } catch (error) { showFeedback(error.message); }
  });
  $('#online-match-display').addEventListener('click', async event => {
    const button = event.target.closest('[data-online-action]');
    if (!button || button.disabled) return;
    try {
      const action = button.dataset.onlineAction;
      const payload = action === 'shot' ? { shooterUnitId: $('#online-shooter').value } : action === 'playTactic' || action === 'rankUp' ? { cardId: button.dataset.card, unitId: button.dataset.unit } : action === 'ability' ? { unitId: button.dataset.unit, abilityIndex: Number(button.dataset.ability), die: Number(button.dataset.die), params: (() => { const key = `${button.dataset.unit}:${button.dataset.ability}`; const choice = $('#online-match-display').querySelector(`[data-ability-choice=\"${key}\"]`)?.value; const targetUnitId = $('#online-match-display').querySelector(`[data-ability-target=\"${key}\"]`)?.value; const targetUnitIds = [...$('#online-match-display').querySelectorAll(`[data-ability-multi=\"${key}\"]:checked`)].map(x => x.value); return { ...(choice ? { choice } : {}), ...(targetUnitId ? { targetUnitId } : {}), ...(targetUnitIds.length ? { targetUnitIds } : {}) }; })() } : {};
      await runOnlineAction(action,payload);
    } catch (error) { showFeedback(error.message); }
  });
}
