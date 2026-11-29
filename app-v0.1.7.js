import { CARDS, CARD_BY_ID, canAutomateTactic, getAbilityRule } from "./catalog-v0.1.7.js";
import { abilityWindowLabel } from "./ability-rules-v0.1.7.js";
import { LocalMatch } from "./match-v0.1.7.js";
import { getActiveStats, getAbilityCost } from "./engine-v0.1.7.js";
import { DEFAULT_LINEUPS } from "./game-config-v0.1.7.js";
import { setupOnline } from "./online-v0.1.7.js";

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
let localMatch = null;
let selectedMode = "cpu";
let pendingReviewedAction = null;
let toastTimer = null;

const AUTOMATIC_ABILITY_NOTES = {
  'PG10-C:0': 'Quando San Zorro tira in porta, peschi automaticamente 1 carta.',
  'PG10-C:1': 'Quando San Zorro segna, peschi automaticamente 1 carta aggiuntiva.',
  'PG10-L:0': 'A ogni tiro: il motore applica il costo di 3 Fatica e pesca 1 carta se la riserva è sufficiente.',
  'PG10-L:1': 'Quando San Zorro Leggendario segna: costo 2 Fatica e pesca 1 carta, se la riserva è sufficiente.',
  'PG02-C:1': 'Quando il portiere para, recupera automaticamente 2 Fatica.',
  'PG02-C:0': 'Quando subisci un gol, il motore applica il costo di 1 Fatica e pesca 1 carta se la riserva è sufficiente.',
  'PG02-L:2': 'Quando subisci un gol, il motore applica il costo di 1 Fatica e pesca 1 carta se la riserva è sufficiente.',
  'PG08-C:1': 'Quando San Bardelle segna, pesca automaticamente 1 carta.',
  'PG08-L:3': 'Quando San Bardelle segna, pesca 1 carta e recupera 1 Fatica.',
  'PG06-L:0': 'Passiva continua: +1 Attacco a ogni alleato in campo; gli avversari subiscono −1 al tiro in porta.',
  'PG06-L:2': 'Quando un tuo giocatore segna, il motore applica il costo di 1 Fatica e pesca 1 carta se la riserva è sufficiente.',
  'PG09-L:0': 'Passiva continua: Manuel Zulfio Leggendario non perde Fatica durante il mantenimento.',
  'PG09-L:2': 'Passiva continua: le abilità avversarie costano +1 Fatica, fino a un massimo di 3.'
};

const REACTIVE_ABILITY_NOTES = {
  'PG03-C:0': 'Reazione ai danni su un tuo Difensore: la finestra di risposta ai danni non è ancora automatizzata.',
  'PG03-C:2': 'Reazione a un recupero Fatica: non ancora automatizzata.',
  'PG03-L:2': 'Reazione quando San Enrichetto subisce danni: non ancora automatizzata.',
  'PG04-L:1': 'Reazione quando un alleato perde Fatica per un effetto avversario: non ancora automatizzata.',
  'PG04-L:2': 'Effetto a inizio turno: scelta e lancio non sono ancora automatizzati.',
  'PG05-C:0': 'Rilancio reattivo di un dado per un effetto di una tua carta: non ancora automatizzato.',
  'PG05-L:1': 'Reazione quando San Zakaria viene scelto per un tiro: non ancora automatizzata.',
  'PG06-C:1': 'Reazione quando un alleato sta per entrare in Break Time: non ancora automatizzata.',
  'PG06-L:3': 'Abilità una volta per partita: gestione del prossimo costo abilità ancora da completare.',
  'PG07-C:0': 'Reazione a un’abilità avversaria: non ancora automatizzata.',
  'PG07-C:1': 'Riduzione della Fatica persa per effetto avversario: non ancora automatizzata.',
  'PG07-L:0': 'Reazione a un’abilità avversaria: non ancora automatizzata.',
  'PG07-L:1': 'Annullamento del prossimo effetto negativo: non ancora automatizzato.',
  'PG07-L:2': 'Bonus di squadra e riduzione della Fatica massima: non ancora automatizzati.',
  'PG07-L:3': 'Riduzione della Fatica persa per effetto avversario: non ancora automatizzata.',
  'PG08-L:2': 'Rilancio del D20 dopo il tiro: non ancora automatizzato.',
  'PG09-C:0': 'Effetto applicato quando Manuel Zulfio entra in campo: non ancora automatizzato.',
  'PG09-C:2': 'Reazione quando Manuel Zulfio dovrebbe andare in Break Time: non ancora automatizzata.',
  'PG09-C:3': 'Reazione quando uno dei due giocatori usa una Tattica: non ancora automatizzata.',
  'PG09-L:3': 'Reazione quando Manuel Zulfio dovrebbe essere eliminato: non ancora automatizzata.'
};

function showPanel(panelName) {
  $$('.panel').forEach(panel => panel.classList.toggle('active', panel.id === `panel-${panelName}`));
  $$('.nav-link[data-panel]').forEach(link => link.classList.toggle('active', link.dataset.panel === panelName));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toast(message) {
  const node = $('#toast');
  if (!node) return;
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2800);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
}

function getShownCard(unit) {
  return CARD_BY_ID[unit.legendaryOverlay?.cardId ?? unit.cardId] ?? CARD_BY_ID[unit.cardId];
}

function currentTeamTotal(team, stat) {
  const modifier = stat === 'attack' ? (team.teamModifiers?.attack ?? 0) : (team.teamModifiers?.defense ?? 0);
  let total = team.field.reduce((sum, unit) => sum + (getActiveStats(unit)[stat] ?? 0), modifier);
  if (stat === 'attack' && team.field.some(unit => (unit.legendaryOverlay?.cardId ?? unit.cardId) === 'PG06-L')) total += team.field.length;
  return total;
}

function currentMatchContext(match) {
  const attacker = match.active;
  const defender = match.state.players.find(player => player.id !== attacker?.id);
  if (!attacker || !defender) return null;
  return {
    attacker,
    defender,
    attack: currentTeamTotal(attacker, 'attack') + (attacker.nextShowdownBonus ?? 0),
    carriedBonus: attacker.nextShowdownBonus ?? 0,
    defense: currentTeamTotal(defender, 'defense')
  };
}

function abilityStatus(unit, card, ability, index, owner, match) {
  const key = `${card.id}:${index}`;
  if (AUTOMATIC_ABILITY_NOTES[key]) return { label: 'PASSIVA · AUTOMATICA', kind: 'passive', enabled: false, reason: AUTOMATIC_ABILITY_NOTES[key], timing: 'Si attiva da sola quando si verifica la condizione.' };
  if (REACTIVE_ABILITY_NOTES[key]) return { label: 'REAZIONE · NON AUTOMATIZZATA', kind: 'unconfigured', enabled: false, reason: REACTIVE_ABILITY_NOTES[key], timing: 'Finestra di risposta non ancora presente nel motore.' };
  const rule = getAbilityRule(card.id, index);
  if (ability.costFatigue == null || String(ability.kind).toLowerCase().includes('passiva')) {
    return { label: 'PASSIVA · AUTOMATICA', kind: 'passive', enabled: false, reason: 'Il testo della carta definisce la condizione; non richiede un comando Attiva.', timing: 'Automatica quando si verifica la condizione.' };
  }
  if (!rule) return { label: 'EFFETTO NON AUTOMATIZZATO', kind: 'unconfigured', enabled: false, reason: 'Il testo è visibile, ma questo effetto non è ancora gestito dal motore.', timing: 'Non attivabile in questa build.' };
  if (owner.id !== match.humanId || !match.isHumanTurn) return { label: abilityWindowLabel(rule), kind: 'waiting', enabled: false, reason: 'È necessario attendere il tuo turno.', timing: abilityWindowLabel(rule) };
  if ((match.actionPoints?.human ?? 3) < 1) return { label: 'PA ESAURITI', kind: 'waiting', enabled: false, reason: 'Hai esaurito i 3 Punti Azione del turno.', timing: abilityWindowLabel(rule) };
  if ((match.abilitiesUsed?.human ?? 0) >= 2) return { label: 'LIMITE ABILITÀ', kind: 'waiting', enabled: false, reason: 'Puoi attivare al massimo due abilità per turno.', timing: abilityWindowLabel(rule) };
  const fatigue = unit.legendaryOverlay?.fatigue ?? unit.fatigue;
  const effectiveCost = getAbilityCost(match.state, owner.id, card.id, index) ?? ability.costFatigue ?? 0;
  if (fatigue < effectiveCost) return { label: 'FATICA INSUFFICIENTE', kind: 'waiting', enabled: false, reason: `Servono ${effectiveCost} Fatica; disponibili ${fatigue}.`, timing: abilityWindowLabel(rule), effectiveCost };
  if (rule.oncePerTurn && unit.abilityUses?.[index] === match.state.currentTurn) return { label: 'GIÀ USATA', kind: 'waiting', enabled: false, reason: 'Limite: una volta per turno.', timing: abilityWindowLabel(rule), effectiveCost };
  const showdown = match.state.lastShowdown;
  if (rule.timing === 'preShowdown' && owner.turnFlags.showdownResolved) return { label: 'SHOWDOWN GIÀ RISOLTO', kind: 'waiting', enabled: false, reason: 'Questa abilità va usata prima dello Showdown.', timing: abilityWindowLabel(rule), effectiveCost };
  if (rule.timing === 'afterShowdownWin') {
    if (!showdown || showdown.turn !== match.state.currentTurn || showdown.attackerId !== owner.id || showdown.difference <= 0) return { label: 'DOPO SHOWDOWN VINTO', kind: 'waiting', enabled: false, reason: 'Prima devi vincere lo Showdown.', timing: abilityWindowLabel(rule), effectiveCost };
    if (rule.minDifference && showdown.difference < rule.minDifference) return { label: `SERVE +${rule.minDifference}`, kind: 'waiting', enabled: false, reason: `Il vantaggio attuale è ${showdown.difference}.`, timing: abilityWindowLabel(rule), effectiveCost };
    if (rule.requiresShowdownParticipation && !showdown.attackerUnits?.some(entry => entry.instanceId === unit.instanceId)) return { label: 'NON HA PARTECIPATO', kind: 'waiting', enabled: false, reason: 'Questo giocatore doveva essere in campo durante lo Showdown.', timing: abilityWindowLabel(rule), effectiveCost };
    if (owner.turnFlags.shotResolved) return { label: 'TIRO GIÀ EFFETTUATO', kind: 'waiting', enabled: false, reason: 'Questa abilità va attivata prima del tiro.', timing: abilityWindowLabel(rule), effectiveCost };
  }
  if (rule.timing === 'afterShowdownLoss' && (!showdown || showdown.turn !== match.state.currentTurn || showdown.attackerId !== owner.id || showdown.difference >= 0)) return { label: 'DOPO SHOWDOWN PERSO', kind: 'waiting', enabled: false, reason: 'Si attiva solo dopo aver perso lo Showdown.', timing: abilityWindowLabel(rule), effectiveCost };
  if (rule.timing === 'afterTactic' && owner.lastTacticTurn !== match.state.currentTurn) return { label: 'DOPO UNA TATTICA', kind: 'waiting', enabled: false, reason: 'Gioca prima una Carta Tattica in questo turno.', timing: abilityWindowLabel(rule), effectiveCost };
  if (rule.timing === 'beforeShot' && (!owner.turnFlags.showdownResolved || owner.turnFlags.shotResolved || (showdown?.difference ?? 0) <= 0)) return { label: 'PRIMA DEL TIRO', kind: 'waiting', enabled: false, reason: 'Serve uno Showdown vinto e il tiro deve essere ancora da effettuare.', timing: abilityWindowLabel(rule), effectiveCost };
  if (rule.requiredShooter && $('#shot-player')?.value !== unit.instanceId) return { label: 'SELEZIONALO COME TIRATORE', kind: 'waiting', enabled: false, reason: 'Scegli questo giocatore nel menu Tiratore.', timing: abilityWindowLabel(rule), effectiveCost };
  return { label: 'ATTIVABILE ORA', kind: 'available', enabled: true, reason: abilityWindowLabel(rule), timing: abilityWindowLabel(rule), effectiveCost };
}

function abilityValueBadge(cardId, ability, index) {
  const rule = getAbilityRule(cardId, index);
  const effect = rule?.effect ?? '';
  if (['auraProtettiva', 'muraFede'].includes(effect) || rule?.stat === 'defense' || ['PG07-C:0','PG07-L:0','PG07-C:1','PG07-L:3'].includes(`${cardId}:${index}`)) return 'VALORE DIFESA';
  if (['ispirazioneRegale','millenaria','shotBonus','flageCommon','flageLegendary'].includes(effect) || ['PG06-L:0'].includes(`${cardId}:${index}`)) return 'VALORE ATTACCO / TECNICA';
  if (['recoverAlly','protesta','manoFortunata','magoRabat','registaSacro','maestroSognatori'].includes(effect)) return 'PESCATA / FATICA';
  if (['maledizioneEterna','vorticeAbissi','ritualeMacumbe','prezzoAnima'].includes(effect)) return 'EFFETTO SULL’AVVERSARIO';
  return 'EFFETTO DI SQUADRA';
}

function playerStatsMarkup(card) {
  const stats = card.stats ?? {};
  const entries = [['ATT', stats.Attacco], ['DIF', stats.Difesa], [stats.Parata !== undefined ? 'PAR' : 'TEC', stats.Parata ?? stats.Tecnica], ['FAT', stats.Fatica]];
  return `<div class="catalog-card-stats">${entries.map(([label,value]) => `<div><b>${value ?? '—'}</b><small>${label}</small></div>`).join('')}</div>`;
}

function abilityDescriptionMarkup(card) {
  return (card.abilities ?? []).map((ability, index) => {
    const key = `${card.id}:${index}`;
    const automatic = AUTOMATIC_ABILITY_NOTES[key];
    const reactive = REACTIVE_ABILITY_NOTES[key];
    const rule = getAbilityRule(card.id, index);
    const usage = automatic ? automatic : reactive ? reactive : rule ? abilityWindowLabel(rule) : (ability.costFatigue == null ? 'Passiva: si attiva da sola secondo la condizione riportata.' : 'Effetto non ancora automatizzato.');
    const cost = ability.costFatigue == null ? 'Senza costo manuale' : `Costo: ${ability.costFatigue} Fatica`;
    return `<div class="dialog-ability"><div class="ability-entry-head"><strong>${escapeHtml(ability.name)}</strong><span class="ability-cost">${escapeHtml(cost)}</span></div><span class="ability-value-badge">${escapeHtml(abilityValueBadge(card.id, ability, index))}</span><p>${escapeHtml(ability.text)}</p><small class="muted-note"><b>QUANDO:</b> ${escapeHtml(usage)}</small></div>`;
  }).join('');
}

function openCardDialog(cardId) {
  const card = CARD_BY_ID[cardId];
  if (!card) return;
  let body = `<div class="dialog-kicker">${escapeHtml(card.id)} · ${escapeHtml(card.category ?? card.type ?? '')} ${card.version ? `· ${escapeHtml(card.version)}` : ''}</div>`;
  body += `<h2 class="dialog-title">${escapeHtml(card.name)}</h2>`;
  if (card.epithet) body += `<p class="muted-note">${escapeHtml(card.epithet)} · ${escapeHtml(card.roleLabel ?? '')}</p>`;
  if (card.type === 'player') body += playerStatsMarkup(card);
  if (card.abilities?.length) body += abilityDescriptionMarkup(card);
  else if (card.effect) body += `<div class="dialog-ability"><strong>Effetto</strong><p>${escapeHtml(card.effect)}</p></div>`;
  if (card.reviewNote) body += `<div class="archive-note">${escapeHtml(card.reviewNote)}</div>`;
  body += `<div class="dialog-source">Fonte: ${escapeHtml(card.source ?? 'Catalogo')}</div>`;
  $('#dialog-content').innerHTML = body;
  $('#card-dialog').showModal();
}

function renderCollection() {
  const query = ($('#card-search')?.value ?? '').trim().toLowerCase();
  const type = $('#card-filter')?.value ?? 'all';
  const rarity = $('#rarity-filter')?.value ?? 'all';
  const filtered = CARDS.filter(card => {
    const text = `${card.name} ${card.id} ${card.epithet ?? ''} ${card.effect ?? ''} ${(card.abilities ?? []).map(a => `${a.name} ${a.text}`).join(' ')}`.toLowerCase();
    return (type === 'all' || card.type === type) && (rarity === 'all' || card.version === rarity) && text.includes(query);
  });
  $('#collection-grid').innerHTML = filtered.map(card => {
    const typeLabel = card.type === 'player' ? card.roleLabel : card.type === 'tactic' ? card.subtype : 'Evento';
    const preview = card.abilities?.[0]?.text ?? card.effect ?? '';
    return `<article class="catalog-card" data-card-detail="${escapeHtml(card.id)}" tabindex="0" role="button" aria-label="Apri ${escapeHtml(card.name)}"><div class="catalog-card-top"><span>${escapeHtml(card.id)}</span><span class="rarity-tag">${escapeHtml(card.version ?? card.rarity ?? typeLabel)}</span></div><h3>${escapeHtml(card.name)}</h3><div class="epithet">${escapeHtml(card.epithet ?? typeLabel)}</div>${card.type === 'player' ? playerStatsMarkup(card) : ''}<div class="card-preview">${escapeHtml(preview)}</div></article>`;
  }).join('') || '<p class="muted-note">Nessuna carta trovata con questi filtri.</p>';
}

function renderUnit(unit, owner, match) {
  const card = getShownCard(unit);
  const stats = getActiveStats(unit);
  if (owner.field.some(ally => (ally.legendaryOverlay?.cardId ?? ally.cardId) === 'PG06-L')) stats.attack += 1;
  const fatigue = unit.legendaryOverlay?.fatigue ?? unit.fatigue;
  const maxFatigue = unit.legendaryOverlay?.maxFatigue ?? unit.maxFatigue;
  const isHuman = owner.id === match.humanId;
  const canSwap = isHuman && match.isHumanTurn && !unit.legendaryOverlay && owner.bench.some(b => b.role === unit.role);
  const fatigueRatio = maxFatigue ? fatigue / maxFatigue : 0;
  const fatigueClass = fatigueRatio <= .25 ? 'low' : fatigueRatio <= .55 ? 'mid' : 'high';
  const abilities = (card?.abilities ?? []).map((ability, index) => {
    const status = abilityStatus(unit, card, ability, index, owner, match);
    const rule = getAbilityRule(card.id, index);
    const cost = ability.costFatigue == null ? 'PASSIVA' : `${getAbilityCost(match.state, owner.id, card.id, index) ?? ability.costFatigue} FAT.`;
    const button = isHuman && rule && ability.costFatigue != null && status.enabled
      ? `<button class="ability-trigger" data-action="activate-ability" data-unit="${escapeHtml(unit.instanceId)}" data-ability="${index}">ATTIVA · 1 PA · ${status.effectiveCost ?? cost}</button>`
      : '';
    const reason = status.enabled === false && status.reason !== status.timing ? `<p class="ability-reason">${escapeHtml(status.reason)}</p>` : '';
    return `<div class="ability-entry"><div class="ability-entry-head"><strong>${escapeHtml(ability.name)}</strong><span class="ability-cost">${escapeHtml(cost)}</span></div><div class="ability-meta"><span class="ability-status ${status.kind}">${escapeHtml(status.label)}</span><span class="ability-value-badge">${escapeHtml(abilityValueBadge(card.id, ability, index))}</span></div><small class="ability-when"><b>QUANDO:</b> ${escapeHtml(status.timing ?? status.reason)}</small><p class="ability-preview" title="${escapeHtml(ability.text)}">${escapeHtml(ability.text)}</p><details class="ability-more"><summary>Dettagli completi</summary><p>${escapeHtml(ability.text)}</p>${reason}</details>${button}</div>`;
  }).join('');
  const replacements = canSwap ? owner.bench.filter(b => b.role === unit.role).map(bench => `<button class="mini-action" data-action="substitute" data-out="${escapeHtml(unit.instanceId)}" data-in="${escapeHtml(bench.instanceId)}">↔ ${escapeHtml(bench.name)}</button>`).join('') : '';
  const thirdLabel = unit.role === 'goalkeeper' ? 'PAR' : 'TEC';
  const thirdValue = unit.role === 'goalkeeper' ? (stats.parry ?? '—') : (stats.technique ?? '—');
  return `<article class="unit-card ${isHuman ? 'human-unit' : 'cpu-unit'}">
    <div class="role-line"><span class="unit-role-tag">${escapeHtml(card?.roleLabel ?? unit.role)}</span>${unit.legendaryOverlay ? '<span class="rarity-tag">LEGGENDARIA</span>' : ''}</div>
    <h3>${escapeHtml(card?.name ?? unit.name)}</h3>
    <div class="unit-meta"><span>ATT <b>${stats.attack}</b></span><span>DIF <b>${stats.defense}</b></span><span>${thirdLabel} <b>${thirdValue}</b></span></div>
    <div class="unit-meta fatigue-meta"><span>FATICA</span><span class="fatigue-value">${fatigue} / ${maxFatigue}</span></div>
    <div class="fatigue-track ${fatigueClass}"><i style="width:${Math.max(0,Math.min(100,fatigueRatio*100))}%"></i></div>
    <div class="fatigue-caption"><span>${fatigue <= 1 ? '<b class="fatigue-warning">Riserva critica</b>' : '−1 al mantenimento'}</span><span>${fatigue === 0 ? 'Esaurito' : 'In campo'}</span></div>
    ${abilities ? `<div class="unit-abilities"><div class="unit-abilities-title">ABILITÀ · ${card.abilities.length}</div>${abilities}</div>` : '<div class="muted-note">Nessuna abilità registrata.</div>'}
    ${replacements ? `<div class="unit-actions">${replacements}</div>` : ''}
  </article>`;
}

function renderBench(owner, isHuman, match) {
  if (!owner.bench.length) return '<p class="zone-empty">Panchina vuota</p>';
  return owner.bench.map(unit => `<div class="zone-unit"><div><b>${escapeHtml(unit.name)}</b><small>${escapeHtml(unit.role)} · FAT ${unit.fatigue}/${unit.maxFatigue}</small></div>${isHuman ? `<button data-action="open-card" data-card="${escapeHtml(unit.cardId)}" aria-label="Dettagli ${escapeHtml(unit.name)}">ⓘ</button>` : ''}</div>`).join('');
}

function renderBreakTime(owner) {
  if (!owner.breakTime?.length) return '<p class="zone-empty">Nessun giocatore in Break Time</p>';
  return owner.breakTime.map(entry => `<div class="zone-unit break-unit"><div><b>${escapeHtml(entry.unit.name)}</b><small>${escapeHtml(entry.unit.role)} · Fatica esaurita</small></div><strong>${entry.readyToReturn ? 'PRONTO' : `${entry.turnsRemaining} / 3`}</strong></div>`).join('');
}

function actionValueLabel(card) {
  if (card.type === 'event') return 'EFFETTO EVENTO';
  if (card.type === 'tactic') return /attacc|tecnic|tiro|goal/i.test(`${card.name} ${card.effect ?? ''}`) ? 'VALORE ATTACCO / TIRO' : 'VALORE DI SQUADRA';
  return 'CARTA GIOCATORE';
}

function renderHandCard(cardId, match) {
  const card = CARD_BY_ID[cardId];
  if (!card) return '';
  let action = '';
  if (match.isHumanTurn && card.type === 'player' && card.version === 'Comune' && card.enginePlayable) {
    action = (match.actionPoints?.human ?? 3) < 1 ? '<div class="disabled-caption">Punti Azione esauriti</div>' : match.human.bench.length < 5 ? `<button class="button button-light" data-action="recruit" data-card="${escapeHtml(card.id)}">Esamina · aggiungi in panchina</button>` : '<div class="disabled-caption">Panchina piena</div>';
  } else if (match.isHumanTurn && card.type === 'player' && card.version === 'Leggendaria' && card.enginePlayable) {
    const baseUnit = match.human.field.find(unit => unit.cardId === card.baseCardId && !unit.legendaryOverlay);
    action = (match.actionPoints?.human ?? 3) < 2 ? '<div class="disabled-caption">Servono 2 Punti Azione</div>' : baseUnit && match.human.substitutionsRemaining >= 2 ? `<button class="button button-light" data-action="upgrade" data-card="${escapeHtml(card.id)}" data-unit="${escapeHtml(baseUnit.instanceId)}">Esamina · Rank Up (2 cambi)</button>` : '<div class="disabled-caption">Serve la Comune in campo e 2 cambi</div>';
  } else if (match.isHumanTurn && card.type === 'tactic' && canAutomateTactic(card) && !match.human.turnFlags.showdownResolved) {
    action = (match.actionPoints?.human ?? 3) < 1 ? '<div class="disabled-caption">Punti Azione esauriti</div>' : `<button class="button button-light" data-action="play-tactic" data-card="${escapeHtml(card.id)}">Esamina · gioca Tattica · 1 PA</button>`;
  } else if (card.type === 'tactic') {
    action = `<div class="disabled-caption">${card.effectData ? 'Usala prima dello Showdown' : 'Effetto non automatizzato: consultazione'}</div>`;
  } else if (card.type === 'player') action = '<div class="disabled-caption">Carta giocatore · non è un’azione dalla mano</div>';
  const preview = card.effect ?? (card.abilities ?? []).map(a => `${a.name}: ${a.text}`).join(' · ') ?? '';
  const detail = card.type === 'player' ? (card.abilities ?? []).map(a => a.text).join(' ') : (card.effect ?? '');
  const context = actionValueLabel(card);
  return `<article class="hand-card"><div class="hand-type">${escapeHtml(card.type === 'player' ? `${card.roleLabel} · ${card.version}` : `${card.subtype ?? 'EVENTO'} · ${card.rarity ?? ''}`)}</div><h4>${escapeHtml(card.name)}</h4><div class="hand-value-context">${escapeHtml(context)}</div><p>${escapeHtml(detail || preview || 'Effetto non specificato nel catalogo.')}</p>${action}<button class="text-button" data-action="open-card" data-card="${escapeHtml(card.id)}">Leggi scheda completa →</button></article>`;
}

function openActionReview({ kicker = 'AZIONE', title, description, effect, valueLabel = 'VALORE COINVOLTO', onConfirm }) {
  if (!localMatch) return;
  const context = currentMatchContext(localMatch);
  $('#action-review-kicker').textContent = kicker;
  $('#action-review-title').textContent = title;
  $('#action-review-description').textContent = description;
  $('#action-review-values').innerHTML = context ? `
    <div class="review-value attack"><small>ATTACCO · ${escapeHtml(context.attacker.name)}</small><b>${context.attack}</b></div>
    <div class="review-value defense"><small>DIFESA · ${escapeHtml(context.defender.name)}</small><b>${context.defense}</b></div>` : '';
  $('#action-review-effect').innerHTML = `<b>${escapeHtml(valueLabel)}</b><p>${escapeHtml(effect)}</p>`;
  pendingReviewedAction = onConfirm;
  $('#action-review-dialog').showModal();
}

function closeActionReview() {
  pendingReviewedAction = null;
  $('#action-review-dialog').close();
}

function openShowdownReview() {
  if (!localMatch?.isHumanTurn) return;
  const context = currentMatchContext(localMatch);
  if (!context) return;
  const difference = context.attack - context.defense;
  const bonus = Math.floor(Math.abs(difference) / 2);
  $('#showdown-review-copy').textContent = difference > 0
    ? `L’Attacco è avanti di ${difference}. Se confermi, la tua squadra vince lo Showdown e potrà procedere al tiro.`
    : difference < 0
      ? `La Difesa è avanti di ${Math.abs(difference)}. Se confermi, non potrai tirare e il difensore riceverà +${bonus} al suo prossimo Showdown offensivo.`
      : 'I valori sono in parità. Se confermi, non sarà possibile procedere al tiro: il difensore riceverà un bonus pari a 0.';
  $('#showdown-review-values').innerHTML = `<div class="showdown-preview-side attack"><small>ATTACCO · ${escapeHtml(context.attacker.name)}</small><b>${context.attack}</b></div><div class="showdown-preview-side defense"><small>DIFESA · ${escapeHtml(context.defender.name)}</small><b>${context.defense}</b></div><div class="showdown-preview-result">${difference > 0 ? `ATTACCO +${difference}` : difference < 0 ? `DIFESA +${Math.abs(difference)}` : 'PARITÀ'} · BONUS DIFENSORE +${bonus}</div>`;
  $('#showdown-review-dialog').showModal();
}

function openShotReview() {
  if (!localMatch?.isHumanTurn) return;
  const showdown = localMatch.state.lastShowdown;
  if (!showdown || showdown.turn !== localMatch.state.currentTurn || showdown.difference <= 0) {
    toast('Il tiro è possibile solo dopo aver vinto lo Showdown.');
    return;
  }
  const shooter = localMatch.human.field.find(unit => unit.instanceId === $('#shot-player').value);
  const keeper = localMatch.cpu.field.find(unit => unit.role === 'goalkeeper');
  if (!shooter) { toast('Seleziona un tiratore in campo.'); return; }
  const stats = getActiveStats(shooter);
  const keeperStats = keeper ? getActiveStats(keeper) : null;
  openActionReview({
    kicker: 'FASE TIRO · CONFERMA',
    title: `Tiratore: ${shooter.name}`,
    description: 'Conferma per lanciare i due D20 e confrontare il totale del tiro con il totale della Parata.',
    valueLabel: 'VALORI DEL TIRO',
    effect: `Tuo tiro: D20 + Tecnica ${stats.technique} + eventuali bonus. Parata avversaria: D20 + ${keeper?.name ?? 'portiere'} ${keeperStats?.parry ?? 'valore di emergenza'}. Il tiro riesce solo se il totale è superiore alla Parata.`,
    onConfirm: () => localMatch?.shot(shooter.instanceId)
  });
}

function renderShowdownResult(match) {
  const node = $('#showdown-result');
  const s = match.state.lastShowdown;
  if (!s || s.turn !== match.state.currentTurn) { node.hidden = true; node.innerHTML = ''; return; }
  const attacker = match.state.players.find(p => p.id === s.attackerId);
  const defender = match.state.players.find(p => p.id === s.defenderId);
  const winner = s.difference > 0 ? `${attacker.name} vince lo Showdown` : s.difference < 0 ? `${defender.name} vince lo Showdown` : 'Showdown in parità';
  const sideName = id => id === match.humanId ? 'LA TUA SQUADRA' : 'AVVERSARIO';
  node.hidden = false;
  node.innerHTML = `<div class="resolution-heading"><div><div class="eyebrow">ESITO DELLO SHOWDOWN</div><h2>${escapeHtml(winner)}</h2></div><span class="resolution-badge">${s.difference > 0 ? 'Attacco superiore' : s.difference < 0 ? 'Difesa superiore' : 'Parità'}</span></div><div class="showdown-scoreline"><div class="showdown-side"><small>${escapeHtml(sideName(attacker.id))} · ATTACCO</small><strong>${s.attackTotal}</strong></div><div class="showdown-vs">VS</div><div class="showdown-side"><small>${escapeHtml(sideName(defender.id))} · DIFESA</small><strong>${s.defenseTotal}</strong></div></div><div class="showdown-difference"><span>Differenziale Attacco − Difesa</span><strong>${s.difference > 0 ? '+' : ''}${s.difference}</strong></div>${s.passiveAttackBonus || s.attackerTeamModifier || s.defenderTeamModifier ? `<div class="bonus-explain">Modificatori inclusi: ${s.passiveAttackBonus ? `Dominio Assoluto +${s.passiveAttackBonus} Attacco` : ''}${s.carriedBonus ? ` · Bonus da Showdown difensivo precedente +${s.carriedBonus}` : ''}${s.attackerTeamModifier ? ` · Tattiche Attacco ${s.attackerTeamModifier > 0 ? '+' : ''}${s.attackerTeamModifier}` : ''}${s.defenderTeamModifier ? ` · Tattiche Difesa ${s.defenderTeamModifier > 0 ? '+' : ''}${s.defenderTeamModifier}` : ''}.</div>` : ''}<div class="showdown-rosters"><div><b>Attacco in campo</b>${(s.attackerUnits ?? []).map(u => `<span>${escapeHtml(u.name)} <strong>+${u.attack}</strong></span>`).join('')}</div><div><b>Difesa in campo</b>${(s.defenderUnits ?? []).map(u => `<span>${escapeHtml(u.name)} <strong>+${u.defense}</strong></span>`).join('')}</div></div><div class="bonus-explain">${s.difference > 0 ? 'L’Attacco può procedere al tiro.' : 'L’Attacco non può tirare in questo turno.'} Bonus al difensore per il suo prossimo Showdown offensivo: <b>+${s.defenderBonus}</b>.</div>`;
}

function renderShotResult(match) {
  const node = $('#shot-result');
  const s = match.state.lastShot;
  if (!s || s.turn !== match.state.currentTurn) { node.hidden = true; node.innerHTML = ''; return; }
  const allUnits = match.state.players.flatMap(p => [...p.field, ...p.bench, ...p.breakTime.map(entry => entry.unit)]);
  const shooter = allUnits.find(u => u.instanceId === s.shooterUnitId);
  const goalkeeper = allUnits.find(u => u.instanceId === s.goalkeeperUnitId);
  const teamName = s.attackerId === match.humanId ? 'LA TUA SQUADRA' : 'AVVERSARIO';
  const verdict = s.result === 'goal' ? 'GOL!' : 'PARATA!';
  const extras = s.automaticEffects?.length ? `<div class="shot-extra">Abilità automatiche: ${s.automaticEffects.map(escapeHtml).join(' · ')}</div>` : '';
  node.hidden = false;
  node.innerHTML = `<div class="resolution-heading"><div><div class="eyebrow">RISOLUZIONE DEL TIRO</div><h2>${escapeHtml(teamName)} · ${escapeHtml(shooter?.name ?? 'Tiratore')}</h2></div><span class="resolution-badge">D20 vs D20</span></div><div class="shot-equation-grid"><div class="shot-side"><small>ATTACCO · VALORE TIRO</small><h3>Calcio in porta</h3><div class="dice-equation"><span class="dice-face">${s.shotRoll}</span><span>D20 + Tecnica ${s.technique}</span>${s.showdownBonus ? `<span>+ Showdown ${s.showdownBonus}</span>` : ''}${s.tacticBonus ? `<span>+ Tattica ${s.tacticBonus}</span>` : ''}${s.abilityBonus ? `<span>+ Abilità ${s.abilityBonus}</span>` : ''}${s.opponentPenalty ? `<span>− Dominio avversario ${s.opponentPenalty}</span>` : ''}</div><div class="equation-total"><span>Totale tiro</span><strong>${s.shotTotal}</strong></div></div><div class="shot-side"><small>DIFESA · VALORE PARATA</small><h3>${escapeHtml(goalkeeper?.name ?? 'Portiere')}</h3><div class="dice-equation"><span class="dice-face">${s.goalkeeperRoll}</span><span>D20 + Parata ${s.parry}</span></div><div class="equation-total"><span>Totale parata</span><strong>${s.saveTotal}</strong></div></div></div><div class="shot-verdict"><strong>${verdict}</strong><p>${s.shotTotal} ${s.shotTotal > s.saveTotal ? '&gt;' : '&le;'} ${s.saveTotal} · ${s.shotTotal > s.saveTotal ? 'il tiro supera la parata' : 'la parata blocca il tiro'}</p></div>${extras}`;
}

function openAbilityDialog(unitId, abilityIndex) {
  const unit = localMatch?.human.field.find(u => u.instanceId === unitId);
  if (!unit || !localMatch) return;
  const cardId = unit.legendaryOverlay?.cardId ?? unit.cardId;
  const card = CARD_BY_ID[cardId];
  const ability = card?.abilities?.[abilityIndex];
  const rule = getAbilityRule(cardId, abilityIndex);
  if (!ability || !rule) return;
  const status = abilityStatus(unit, card, ability, abilityIndex, localMatch.human, localMatch);
  if (!status.enabled) { toast(status.reason); return; }
  const controls = [];
  const field = (label, id, options) => `<label class="ability-field">${label}<select name="${id}" required>${options.map(o => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join('')}</select></label>`;
  if (rule.choice) controls.push(field('Scegli l’effetto', 'choice', rule.choice));
  const needsFlageTarget = ['flageCommon','flageLegendary'].includes(rule.effect);
  const flageTargetPool = [...localMatch.human.field, ...localMatch.human.bench];
  if (rule.target === 'ally' || rule.target === 'allyField' || needsFlageTarget) {
    const eligible = rule.target === 'allyField' || rule.effect === 'flageCommon' ? localMatch.human.field : rule.effect === 'flageLegendary' ? flageTargetPool : [...localMatch.human.field, ...localMatch.human.bench];
    controls.push(field('Giocatore bersaglio', 'targetUnitId', eligible.map(u => ({ value: u.instanceId, label: `${u.name} · ${u.role}` }))));
  }
  if (rule.target === 'enemy') controls.push(field('Giocatore avversario', 'targetUnitId', localMatch.cpu.field.map(u => ({ value: u.instanceId, label: `${u.name} · ${u.role}` }))));
  if (rule.multiTarget) controls.push(`<div class="ability-field">Seleziona fino a ${rule.maxTargets} giocatori<div class="ability-checks">${localMatch.human.field.map(u => `<label><input type="checkbox" name="targetUnitIds" value="${escapeHtml(u.instanceId)}"> ${escapeHtml(u.name)} · ${escapeHtml(u.role)}</label>`).join('')}</div></div>`);
  if (rule.discard) controls.push(field('Carta da scartare dopo la pescata', 'discardCardId', localMatch.human.hand.map(id => ({ value: id, label: CARD_BY_ID[id]?.name ?? id }))));
  const effectiveCost = status.effectiveCost ?? getAbilityCost(localMatch.state, localMatch.humanId, cardId, abilityIndex) ?? ability.costFatigue;
  $('#ability-dialog-kicker').textContent = `${card.name} · COSTO ${effectiveCost} FATICA`;
  $('#ability-dialog-title').textContent = ability.name;
  $('#ability-dialog-description').textContent = `${ability.text}\n\nQUANDO: ${abilityWindowLabel(rule)}.`;
  const context = currentMatchContext(localMatch);
  $('#ability-value-preview').innerHTML = context ? `<div class="review-values"><div class="review-value attack"><small>ATTACCO · ${escapeHtml(context.attacker.name)}</small><b>${context.attack}</b></div><div class="review-value defense"><small>DIFESA · ${escapeHtml(context.defender.name)}</small><b>${context.defense}</b></div></div><p>Questa abilità modifica o prepara gli effetti della fase indicata. Costo: <b>${effectiveCost} Fatica</b> (non sono inclusi eventuali Punti Azione).</p>` : '';
  $('#ability-form-controls').innerHTML = controls.join('') || '<p class="muted-note">Conferma per risolvere l’effetto.</p>';
  if (needsFlageTarget && rule.choice) {
    const choiceSelect = $('#ability-form').querySelector('[name=choice]');
    const targetSelect = $('#ability-form').querySelector('[name=targetUnitId]');
    const targetLabel = targetSelect?.closest('label');
    const syncTarget = () => {
      const noTarget = (rule.effect === 'flageCommon' && choiceSelect.value === 'recoverTeam') || (rule.effect === 'flageLegendary' && choiceSelect.value === 'draw');
      if (targetLabel) targetLabel.hidden = noTarget;
      if (targetSelect) {
        targetSelect.required = !noTarget;
        const previous = targetSelect.value;
        const targetPool = rule.effect === 'flageLegendary' && choiceSelect.value === 'recover' ? flageTargetPool : localMatch.human.field;
        targetSelect.innerHTML = targetPool.map(u => `<option value="${escapeHtml(u.instanceId)}">${escapeHtml(u.name)} · ${escapeHtml(u.role)}</option>`).join('');
        if ([...targetSelect.options].some(option => option.value === previous)) targetSelect.value = previous;
      }
    };
    choiceSelect?.addEventListener('change', syncTarget);
    syncTarget();
  }
  $('#ability-form').dataset.unit = unitId;
  $('#ability-form').dataset.ability = abilityIndex;
  $('#ability-dialog').showModal();
}

function updateLineupSummary() {
  const ids = ['goalkeeper','defender','midfielder','attacker'].map(role => $(`#lineup-${role}`).value);
  const unique = new Set(ids).size === 4;
  const valid = ids.every(id => id && CARD_BY_ID[id]);
  const names = ids.map(id => CARD_BY_ID[id]?.name ?? 'Da scegliere');
  $('#lineup-summary').textContent = unique && valid ? `Formazione pronta: ${names.join(' · ')}.` : 'Scegli quattro giocatori diversi, uno per ogni ruolo.';
  $('#confirm-lineup').disabled = !(unique && valid);
}

function populateLineupPicker() {
  const roleMap = { goalkeeper: 'goalkeeper', defender: 'defender', midfielder: 'midfielder', attacker: 'attacker' };
  for (const [slot, role] of Object.entries(roleMap)) {
    const select = $(`#lineup-${slot}`);
    const choices = CARDS.filter(card => card.type === 'player' && card.version === 'Comune' && card.enginePlayable && card.role === role);
    select.innerHTML = choices.map(card => `<option value="${escapeHtml(card.id)}">${escapeHtml(card.name)} · ATT ${card.stats.Attacco} / DIF ${card.stats.Difesa} / FAT ${card.stats.Fatica}</option>`).join('');
    select.value = DEFAULT_LINEUPS.human[role];
    select.onchange = updateLineupSummary;
  }
  updateLineupSummary();
}

function beginMatchWithLineup() {
  const humanLineup = {
    goalkeeper: $('#lineup-goalkeeper').value,
    defender: $('#lineup-defender').value,
    midfielder: $('#lineup-midfielder').value,
    attacker: $('#lineup-attacker').value
  };
  if (new Set(Object.values(humanLineup)).size !== 4) { toast('Scegli quattro giocatori diversi.'); return; }
  try {
    localMatch = new LocalMatch({ mode: selectedMode, humanLineup, onUpdate: renderMatch });
    showPanel('match');
    toast(selectedMode === 'training' ? 'Formazione schierata. Inizia l’allenamento.' : 'Formazione schierata. Buona partita!');
  } catch (error) {
    toast(error.message);
    showPanel('home');
  }
}

function renderMatch(match) {
  const human = match.human;
  const cpu = match.cpu;
  const isHumanTurn = match.isHumanTurn;
  const pState = match.state;
  $('#match-mode-label').textContent = match.mode === 'training' ? 'ALLENAMENTO' : 'SINGLE PLAYER';
  $('#match-title').textContent = match.mode === 'training' ? 'Sessione di allenamento' : 'Sfida contro il computer';
  $('#turn-chip').textContent = `TURNO ${Math.min(pState.currentTurn,9)} / 9`;
  $('#human-score').textContent = human.goals;
  $('#cpu-score').textContent = cpu.goals;
  $('#human-name').textContent = human.name;
  $('#cpu-name').textContent = cpu.name;
  $('#pitch-human-name').textContent = human.name;
  $('#pitch-cpu-name').textContent = cpu.name;
  $('#human-subs').textContent = `${human.substitutionsRemaining} cambi`;
  $('#cpu-subs').textContent = `${cpu.substitutionsRemaining} cambi`;
  $('#human-bench-count').textContent = `${human.bench.length} / 5`;
  $('#cpu-bench-count').textContent = `${cpu.bench.length} / 5`;
  $('#human-break-count').textContent = human.breakTime.length;
  $('#cpu-break-count').textContent = cpu.breakTime.length;
  const previousShooter = $('#shot-player').value;
  const shooters = human.field.filter(unit => unit.role !== 'goalkeeper');
  $('#shot-player').innerHTML = shooters.map(unit => `<option value="${escapeHtml(unit.instanceId)}">${escapeHtml(unit.name)} · TEC ${getActiveStats(unit).technique}</option>`).join('');
  if (shooters.some(unit => unit.instanceId === previousShooter)) $('#shot-player').value = previousShooter;
  $('#shot-player').disabled = !isHumanTurn || !shooters.length;
  $('#human-field').innerHTML = human.field.map(unit => renderUnit(unit, human, match)).join('') || '<p class="muted-note">Nessun giocatore in campo</p>';
  $('#cpu-field').innerHTML = cpu.field.map(unit => renderUnit(unit, cpu, match)).join('') || '<p class="muted-note">Nessun giocatore in campo</p>';
  $('#human-breaktime').innerHTML = renderBreakTime(human);
  $('#cpu-breaktime').innerHTML = renderBreakTime(cpu);
  $('#human-bench').innerHTML = renderBench(human, true, match);
  $('#cpu-bench').innerHTML = renderBench(cpu, false, match);
  $('#hand-count').textContent = `${human.hand.length} carte`;
  $('#hand-cards').innerHTML = human.hand.map(id => renderHandCard(id, match)).join('') || '<p class="muted-note">La mano è vuota.</p>';

  const context = currentMatchContext(match);
  if (context) {
    $('#active-context-title').textContent = `${context.attacker.name} · ATTACCO contro ${context.defender.name} · DIFESA`;
    $('#context-attack').textContent = context.attack;
    $('#context-defense').textContent = context.defense;
    $('#context-attack-team').textContent = 'Totale Attacco attuale';
    $('#context-defense-team').textContent = 'Totale Difesa attuale';
    $('#active-context-help').textContent = context.carriedBonus ? `Attacco include il bonus difensivo precedente: +${context.carriedBonus}.` : 'I totali includono le statistiche in campo e i modificatori già applicati.';
  }

  const showdown = pState.lastShowdown?.turn === pState.currentTurn ? pState.lastShowdown : null;
  const canShoot = Boolean(showdown && showdown.attackerId === match.humanId && showdown.difference > 0);
  $('#turn-status').textContent = pState.status === 'finished'
    ? 'Partita conclusa'
    : isHumanTurn
      ? !human.turnFlags.showdownResolved
        ? 'Prima dello Showdown: consulta le abilità, gioca le carte disponibili e poi conferma il confronto.'
        : canShoot && !human.turnFlags.shotResolved
          ? 'Showdown vinto: scegli il tiratore e conferma il tiro.'
          : !canShoot
            ? `Showdown non vinto dall’Attacco: non puoi tirare. Il difensore conserva +${showdown?.defenderBonus ?? 0} al prossimo Showdown offensivo.`
            : 'Tiro risolto. Puoi terminare il turno.'
      : `${match.active?.name ?? 'Computer'} sta giocando…`;
  $('#action-window-label').textContent = human.turnFlags.showdownResolved ? (canShoot ? 'Dopo Showdown · prima del tiro' : 'Showdown concluso · niente tiro') : `Prima dello Showdown · ${match.actionPoints?.human ?? 3}/3 PA · ${match.abilitiesUsed?.human ?? 0}/2 abilità`;

  const event = pState.activeEvent;
  $('#match-event').hidden = !event;
  $('#match-event').innerHTML = event ? `<div><div class="eyebrow">EVENTO ATTIVO · TURNO ${pState.currentTurn}</div><strong>${escapeHtml(event.name)}</strong><p>${escapeHtml(event.sourceEffectText ?? event.effect ?? '')}</p></div><span>MAZZO CONDIVISO</span>` : '';
  $('#btn-showdown').disabled = !isHumanTurn || human.turnFlags.showdownResolved;
  $('#btn-showdown').textContent = human.turnFlags.showdownResolved ? 'Showdown già confermato' : 'Esamina e conferma Showdown →';
  $('#btn-shot').disabled = !isHumanTurn || !canShoot || human.turnFlags.shotResolved;
  $('#btn-shot').textContent = !canShoot && human.turnFlags.showdownResolved ? 'Tiro non disponibile' : human.turnFlags.shotResolved ? 'Tiro già effettuato' : 'Esamina e conferma tiro →';
  $('#btn-end-turn').disabled = !isHumanTurn;
  $('#phase-prepare').classList.toggle('active', isHumanTurn && !human.turnFlags.showdownResolved);
  $('#phase-prepare').classList.toggle('done', human.turnFlags.showdownResolved);
  $('#phase-showdown').classList.toggle('active', isHumanTurn && !human.turnFlags.showdownResolved);
  $('#phase-showdown').classList.toggle('done', human.turnFlags.showdownResolved);
  $('#phase-shot').classList.toggle('active', isHumanTurn && human.turnFlags.showdownResolved && canShoot && !human.turnFlags.shotResolved);
  $('#phase-shot').classList.toggle('done', human.turnFlags.shotResolved || (human.turnFlags.showdownResolved && !canShoot));
  renderShowdownResult(match);
  renderShotResult(match);
  $('#match-log').innerHTML = match.log.map(line => `<p>${escapeHtml(line)}</p>`).join('');
  const result = $('#match-result');
  result.hidden = pState.status !== 'finished';
  if (pState.status === 'finished') {
    const winner = pState.winnerId ? pState.players.find(p => p.id === pState.winnerId)?.name : null;
    result.innerHTML = `<strong>${winner ? `${escapeHtml(winner)} vince!` : 'Pareggio!'}</strong><p>Risultato finale ${human.goals} – ${cpu.goals}. Puoi tornare alla panoramica e avviare una nuova partita.</p><button class="button button-primary" data-action="new-match">Nuova partita</button>`;
  }
}

function startMatch(mode) {
  selectedMode = mode;
  populateLineupPicker();
  showPanel('formation');
}

$$('[data-panel]').forEach(button => button.addEventListener('click', () => showPanel(button.dataset.panel)));
$$('[data-start]').forEach(button => button.addEventListener('click', () => startMatch(button.dataset.start)));
$('#confirm-lineup').addEventListener('click', beginMatchWithLineup);
$('#card-search').addEventListener('input', renderCollection);
$('#card-filter').addEventListener('change', renderCollection);
$('#rarity-filter').addEventListener('change', renderCollection);
$('#collection-grid').addEventListener('click', event => { const card = event.target.closest('[data-card-detail]'); if (card) openCardDialog(card.dataset.cardDetail); });
$('#collection-grid').addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { const card = event.target.closest('[data-card-detail]'); if (card) { event.preventDefault(); openCardDialog(card.dataset.cardDetail); } } });
$('#dialog-close').addEventListener('click', () => $('#card-dialog').close());
$('#card-dialog').addEventListener('click', event => { if (event.target === $('#card-dialog')) $('#card-dialog').close(); });

$('#panel-match').addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target || !localMatch) return;
  const action = target.dataset.action;
  try {
    if (action === 'recruit') {
      const card = CARD_BY_ID[target.dataset.card];
      openActionReview({ kicker: 'CARTA GIOCATORE', title: `Aggiungi ${card.name} in panchina?`, description: 'La carta verrà rimossa dalla tua mano e il giocatore entrerà tra le riserve.', effect: `Ruolo: ${card.roleLabel}. Fatica iniziale: ${card.stats.Fatica}. La carta non entra direttamente in campo.`, valueLabel: 'EFFETTO SULLA SQUADRA', onConfirm: () => localMatch?.recruit(card.id) });
    } else if (action === 'substitute') {
      const out = localMatch.human.field.find(u => u.instanceId === target.dataset.out);
      const incoming = localMatch.human.bench.find(u => u.instanceId === target.dataset.in);
      if (!out || !incoming) return;
      openActionReview({ kicker: 'SOSTITUZIONE', title: `${incoming.name} entra al posto di ${out.name}`, description: 'Conferma per effettuare il cambio e aggiornare i valori della squadra.', effect: `Esce ${out.name}; entra ${incoming.name}. Ruolo: ${incoming.role}. La Fatica attuale del nuovo titolare è ${incoming.fatigue}/${incoming.maxFatigue}.`, valueLabel: 'CAMBIO IN FORMAZIONE', onConfirm: () => localMatch?.changePlayer(out.instanceId, incoming.instanceId) });
    } else if (action === 'upgrade') {
      const card = CARD_BY_ID[target.dataset.card];
      openActionReview({ kicker: 'RANK UP', title: `Evolvi ${card.name}?`, description: 'Il Rank Up sostituisce la Comune in campo con la versione Leggendaria e consuma due cambi.', effect: `Versione Leggendaria · costo 2 cambi. Le abilità e i valori attivi cambiano secondo la carta Leggendaria.`, valueLabel: 'EVOLUZIONE DEL GIOCATORE', onConfirm: () => localMatch?.upgrade(card.id, target.dataset.unit) });
    } else if (action === 'play-tactic') {
      const card = CARD_BY_ID[target.dataset.card];
      openActionReview({ kicker: 'CARTA TATTICA', title: `Giocare ${card.name}?`, description: 'Controlla l’effetto prima di applicarlo: la Tattica verrà scartata dalla mano.', effect: card.effect ?? 'Effetto della Tattica.', valueLabel: 'EFFETTO TATTICO', onConfirm: () => localMatch?.playTactic(card.id) });
    } else if (action === 'activate-ability') openAbilityDialog(target.dataset.unit, Number(target.dataset.ability));
    else if (action === 'open-card') openCardDialog(target.dataset.card);
    else if (action === 'new-match') startMatch(localMatch.mode);
  } catch (error) { toast(error.message); }
});

$('#btn-showdown').addEventListener('click', openShowdownReview);
$('#showdown-review-close').addEventListener('click', () => $('#showdown-review-dialog').close());
$('#showdown-review-cancel').addEventListener('click', () => $('#showdown-review-dialog').close());
$('#showdown-review-confirm').addEventListener('click', () => {
  $('#showdown-review-dialog').close();
  try { localMatch?.showdown(); } catch (error) { toast(error.message); }
});
$('#btn-shot').addEventListener('click', openShotReview);
$('#action-review-close').addEventListener('click', closeActionReview);
$('#action-review-cancel').addEventListener('click', closeActionReview);
$('#action-review-confirm').addEventListener('click', () => {
  const action = pendingReviewedAction;
  pendingReviewedAction = null;
  $('#action-review-dialog').close();
  try { action?.(); } catch (error) { toast(error.message); }
});
$('#btn-end-turn').addEventListener('click', () => {
  if (!localMatch) return;
  openActionReview({ kicker: 'FINE TURNO', title: 'Terminare il turno?', description: 'Concludi le tue azioni. Il turno passerà all’avversario e verrà avviato il successivo mantenimento secondo le regole.', effect: 'Prima di confermare, controlla che tu abbia completato tutte le azioni desiderate e l’eventuale tiro.', valueLabel: 'PASSAGGIO DI TURNO', onConfirm: () => localMatch?.endTurn() });
});
$('#shot-player').addEventListener('change', () => { if (localMatch) renderMatch(localMatch); });

$('#ability-dialog-close').addEventListener('click', () => $('#ability-dialog').close());
$('#ability-cancel').addEventListener('click', () => $('#ability-dialog').close());
$('#ability-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!localMatch) return;
  const form = event.currentTarget;
  const data = new FormData(form);
  const params = {};
  if (data.has('choice')) params.choice = data.get('choice');
  if (data.has('targetUnitId')) params.targetUnitId = data.get('targetUnitId');
  if (data.has('discardCardId')) params.discardCardId = data.get('discardCardId');
  if (data.has('targetUnitIds')) params.targetUnitIds = data.getAll('targetUnitIds');
  params.selectedShooterId = $('#shot-player').value;
  try {
    localMatch.activateAbility(form.dataset.unit, Number(form.dataset.ability), params);
    $('#ability-dialog').close();
  } catch (error) { toast(error.message); }
});

$('#count-players').textContent = CARDS.filter(c => c.type === 'player').length;
$('#count-tactics').textContent = CARDS.filter(c => c.type === 'tactic').length;
$('#count-events').textContent = CARDS.filter(c => c.type === 'event').length;
renderCollection();
setupOnline({ toast, escapeHtml });
