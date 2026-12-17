"use strict";

/*
  Central da Família — local + sincronização Supabase (v1)

  Camada de dados:
  - Sem login, tudo fica no localStorage deste navegador e não há
    troca manual de perfil.
  - Com login (link mágico no e-mail), o perfil é definido pelo
    member_id vinculado ao e-mail na family_allowlist (RPC
    my_family_member) e o mesmo estado é gravado na tabela
    family_state do Supabase, compartilhado com a família.
    A cópia local continua existindo como cache/offline.
  - A configuração pública fica em supabase-config.js. Nunca coloque
    chave secreta (service_role/secret), chave VAPID privada nem senha
    do banco aqui: este arquivo vai para o GitHub Pages e fica visível
    para todos.
  - "Chamar atenção": só Jodson e Sara (perfil do login) enviam
    alertas para Bia/Jorge pela tabela family_alerts. Com o app
    aberto, o alerta chega por realtime e abre em tela cheia com som
    e vibração; com Web Push ativado, a Edge Function também avisa
    com o app fechado.
*/

const STORAGE_KEY = "central-da-familia:v1";

const store = {
  load() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      console.warn("Não foi possível ler os dados locais.", error);
      return null;
    }
  },
  save(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn("Não foi possível salvar os dados locais.", error);
      showToast("Não consegui salvar neste aparelho.");
    }
  },
  clear() {
    window.localStorage.removeItem(STORAGE_KEY);
  }
};

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function defaultMembers() {
  return [
    { id: "jodson", name: "Jodson", role: "Pai", color: "#6d28d9" },
    { id: "sara", name: "Sara", role: "Esposa", color: "#db2777" },
    { id: "bia", name: "Bia", role: "Filha", color: "#ea580c" },
    { id: "jorge", name: "Jorge", role: "Filho", color: "#15803d" }
  ];
}

function seedState() {
  const createdAt = nowIso();
  return {
    version: 1,
    currentMemberId: "jodson",
    members: defaultMembers(),
    shopping: [
      { id: uid("compra"), title: "Leite", done: false, addedBy: "sara", createdAt, example: true },
      { id: uid("compra"), title: "Ovos", done: false, addedBy: "jodson", createdAt, example: true },
      { id: uid("compra"), title: "Pão de forma", done: true, addedBy: "bia", createdAt, example: true },
      { id: uid("compra"), title: "Frutas da semana", done: false, addedBy: "jorge", createdAt, example: true }
    ],
    tasks: [
      { id: uid("tarefa"), title: "Lavar a louça do jantar", assigneeId: "jorge", points: 10, done: false, doneBy: null, completedAt: null, createdAt, example: true },
      { id: uid("tarefa"), title: "Arrumar o quarto", assigneeId: "bia", points: 10, done: false, doneBy: null, completedAt: null, createdAt, example: true },
      { id: uid("tarefa"), title: "Tirar o lixo", assigneeId: "jodson", points: 5, done: false, doneBy: null, completedAt: null, createdAt, example: true },
      { id: uid("tarefa"), title: "Organizar a sala", assigneeId: "sara", points: 15, done: false, doneBy: null, completedAt: null, createdAt, example: true }
    ],
    notes: [
      {
        id: uid("recado"),
        text: "Bem-vindos à Central da Família! 🏠\nUsem o mural para recados, a lista para compras e o desafio para disputar quem ajuda mais em casa.",
        authorId: "jodson",
        createdAt,
        example: true
      }
    ],
    poll: {
      id: uid("votacao"),
      question: "O que vamos jantar no sábado? (exemplo)",
      createdAt,
      example: true,
      options: [
        { id: uid("opcao"), label: "Pizza", voterIds: ["jorge"] },
        { id: uid("opcao"), label: "Hambúrguer caseiro", voterIds: ["bia"] },
        { id: uid("opcao"), label: "Strogonoff", voterIds: ["sara"] },
        { id: uid("opcao"), label: "Sushi", voterIds: [] }
      ]
    },
    pointsLog: [
      { id: uid("pontos"), memberId: "bia", points: 10, reason: "Exemplo: organizou a mochila", taskId: null, createdAt, example: true },
      { id: uid("pontos"), memberId: "jorge", points: 5, reason: "Exemplo: guardou os sapatos", taskId: null, createdAt, example: true }
    ],
    rewards: [
      { id: uid("premio"), title: "🏆 Vencedor da semana escolhe o filme", redeemed: false, createdAt, example: true },
      { id: uid("premio"), title: "🍽️ Vencedor escolhe o cardápio de domingo", redeemed: false, createdAt, example: true },
      { id: uid("premio"), title: "🛋️ Uma noite de folga da louça", redeemed: false, createdAt, example: true }
    ]
  };
}

function emptyStateKeepingMembers(members, currentMemberId) {
  return {
    version: 1,
    currentMemberId: currentMemberId || "jodson",
    members: members && members.length ? members : defaultMembers(),
    shopping: [],
    tasks: [],
    notes: [],
    poll: {
      id: uid("votacao"),
      question: "Qual filme vamos ver juntos?",
      createdAt: nowIso(),
      example: false,
      options: [
        { id: uid("opcao"), label: "Comédia", voterIds: [] },
        { id: uid("opcao"), label: "Ação", voterIds: [] },
        { id: uid("opcao"), label: "Animação", voterIds: [] }
      ]
    },
    pointsLog: [],
    rewards: []
  };
}

let state = normalizeState(store.load()) || seedState();

function normalizeState(candidate) {
  if (!candidate || typeof candidate !== "object") return null;
  if (!Array.isArray(candidate.members) || candidate.members.length === 0) return null;

  const fallback = seedState();
  const merged = Object.assign({}, fallback, candidate);
  merged.shopping = Array.isArray(candidate.shopping) ? candidate.shopping : [];
  merged.tasks = Array.isArray(candidate.tasks) ? candidate.tasks : [];
  merged.notes = Array.isArray(candidate.notes) ? candidate.notes : [];
  merged.pointsLog = Array.isArray(candidate.pointsLog) ? candidate.pointsLog : [];
  merged.rewards = Array.isArray(candidate.rewards) ? candidate.rewards : [];
  if (!merged.poll || !Array.isArray(merged.poll.options)) merged.poll = fallback.poll;
  if (!merged.members.some((member) => member.id === merged.currentMemberId)) {
    merged.currentMemberId = merged.members[0].id;
  }
  return merged;
}

function saveAndRender(message) {
  enforceLinkedProfile();
  store.save(state);
  render();
  sync.schedulePush();
  if (message) showToast(message);
}

function memberById(id) {
  return state.members.find((member) => member.id === id) || state.members[0];
}

function currentMember() {
  return memberById(state.currentMemberId);
}

/*
  Identidade de quem está usando.

  Não existe troca manual de perfil: com login, o Supabase informa o
  member_id vinculado ao e-mail (RPC my_family_member) e esse perfil é
  forçado neste aparelho. Sem login ou sem vínculo, o app só mostra um
  aviso — ninguém escolhe o perfil de outra pessoa por engano.
  currentMemberId continua sendo apenas uma preferência local salva no
  aparelho; ele nunca sobe no estado compartilhado da família.
*/
const VALID_MEMBER_IDS = new Set(["jodson", "sara", "bia", "jorge"]);
const PARENT_MEMBER_IDS = new Set(["jodson", "sara"]);
const CHILD_MEMBER_IDS = new Set(["bia", "jorge"]);

function isLinkedParent() {
  return identity.status === "linked" && PARENT_MEMBER_IDS.has(identity.memberId);
}

function isLinkedChild() {
  return identity.status === "linked" && CHILD_MEMBER_IDS.has(identity.memberId);
}

let identity = {
  status: "local", // local | checking | linked | unlinked
  memberId: null,
  email: null
};

function linkedMember() {
  if (identity.status !== "linked" || !VALID_MEMBER_IDS.has(identity.memberId)) return null;
  return state.members.find((member) => member.id === identity.memberId) || null;
}

function enforceLinkedProfile() {
  const member = linkedMember();
  if (member) state.currentMemberId = member.id;
  return member;
}

function setIdentity(nextIdentity) {
  identity = {
    status: nextIdentity.status || "local",
    memberId: nextIdentity.memberId || null,
    email: nextIdentity.email || null
  };
  enforceLinkedProfile();
  store.save(state);
  render();
}

function initials(name) {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDateTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
  }).format(date);
}

function startOfWeek(date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  const day = result.getDay(); // 0 domingo, 1 segunda...
  const diff = day === 0 ? -6 : 1 - day;
  result.setDate(result.getDate() + diff);
  return result;
}

function endOfWeek(date) {
  const result = startOfWeek(date);
  result.setDate(result.getDate() + 7);
  return result;
}

function weekLabel() {
  const start = startOfWeek(new Date());
  const end = new Date(endOfWeek(new Date()));
  end.setDate(end.getDate() - 1);
  const format = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
  return `Semana de ${format.format(start)} a ${format.format(end)}`;
}

function weeklyPoints() {
  const start = startOfWeek(new Date()).getTime();
  const end = endOfWeek(new Date()).getTime();
  const totals = new Map(state.members.map((member) => [member.id, 0]));

  state.pointsLog.forEach((entry) => {
    const time = new Date(entry.createdAt).getTime();
    if (time >= start && time < end && totals.has(entry.memberId)) {
      totals.set(entry.memberId, totals.get(entry.memberId) + Number(entry.points || 0));
    }
  });

  return state.members
    .map((member) => ({ member, points: totals.get(member.id) || 0 }))
    .sort((a, b) => b.points - a.points || a.member.name.localeCompare(b.member.name, "pt-BR"));
}

function hasExamples() {
  return [state.shopping, state.tasks, state.notes, state.pointsLog, state.rewards]
    .some((list) => list.some((item) => item.example)) || Boolean(state.poll && state.poll.example);
}

let toastTimer = null;
function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2800);
}

function avatarHtml(member, small) {
  return `<span class="avatar${small ? " avatar--small" : ""}" style="--member-color:${escapeHtml(member.color)}" aria-hidden="true">${escapeHtml(initials(member.name))}</span>`;
}

function renderMembers() {
  enforceLinkedProfile();
  const member = linkedMember();
  const container = document.getElementById("currentIdentity");
  const accountIdentity = document.getElementById("accountIdentity");

  if (member) {
    container.innerHTML = `
      <span class="member-chip member-chip--current" title="${escapeHtml(member.role || "")}">
        ${avatarHtml(member, true)}
        <span>Você está usando como ${escapeHtml(member.name)}</span>
      </span>
      <p class="identity-note">🔒 Perfil vinculado ao seu login — não dá para trocar para outra pessoa.</p>
    `;
    if (accountIdentity) {
      accountIdentity.textContent = `Perfil vinculado a este e-mail: ${member.name}.`;
    }
  } else if (identity.status === "checking") {
    container.innerHTML = `
      <p class="identity-note">Confirmando seu perfil pelo login…</p>
    `;
    if (accountIdentity) accountIdentity.textContent = "Confirmando o perfil vinculado a este e-mail…";
  } else if (identity.status === "unlinked") {
    container.innerHTML = `
      <p class="identity-note identity-note--warning">
        ⚠️ Seu perfil ainda não foi vinculado ao seu e-mail. Rode a atualização do
        <strong>supabase/schema.sql</strong> no Supabase e informe o <strong>member_id</strong>
        deste e-mail na tabela <strong>family_allowlist</strong>. Por segurança, não há troca manual de perfil.
      </p>
    `;
    if (accountIdentity) {
      accountIdentity.textContent =
        "Perfil ainda não vinculado a este e-mail: rode a atualização do schema.sql e informe o member_id na family_allowlist.";
    }
  } else {
    container.innerHTML = `
      <p class="identity-note">
        Entre em <strong>Ajustes → Conta e sincronização</strong> para o app reconhecer quem é você.
        O perfil vem do seu login e não pode ser trocado manualmente.
      </p>
    `;
    if (accountIdentity) accountIdentity.textContent = "";
  }

  const assignee = document.getElementById("taskAssignee");
  const previousAssignee = assignee.value;
  assignee.innerHTML = state.members.map((candidate) =>
    `<option value="${escapeHtml(candidate.id)}">${escapeHtml(candidate.name)}</option>`
  ).join("");
  assignee.value = state.members.some((candidate) => candidate.id === previousAssignee)
    ? previousAssignee
    : state.currentMemberId;

  document.getElementById("greeting").textContent = member ? `Olá, ${member.name}!` : "Olá, família!";
  document.getElementById("noteAuthorName").textContent = currentMember().name;
  document.getElementById("pointsMemberName").textContent = currentMember().name;
}

function renderRankingInto(elementId) {
  const ranking = weeklyPoints();
  const max = Math.max(1, ...ranking.map((entry) => entry.points));
  const medals = ["🥇", "🥈", "🥉", "4º"];
  document.getElementById(elementId).innerHTML = ranking.map((entry, index) => `
    <li style="--member-color:${escapeHtml(entry.member.color)}">
      <span class="rank-position" aria-label="${index + 1}º lugar">${medals[index] || `${index + 1}º`}</span>
      ${avatarHtml(entry.member, true)}
      <span class="ranking__name">
        ${escapeHtml(entry.member.name)}
        <span class="ranking__bar" aria-hidden="true">
          <span class="ranking__fill" style="display:block;width:${Math.round((entry.points / max) * 100)}%"></span>
        </span>
      </span>
      <strong>${entry.points} pts</strong>
    </li>
  `).join("");
  return ranking;
}

function renderDashboard() {
  const pendingShopping = state.shopping.filter((item) => !item.done);
  const pendingTasks = state.tasks.filter((task) => !task.done);
  const ranking = renderRankingInto("rankingPreview");
  renderRankingInto("rankingList");

  document.getElementById("weekLabel").textContent = weekLabel();
  document.getElementById("challengeWeekLabel").textContent = weekLabel();
  document.getElementById("pendingShoppingCount").textContent = pendingShopping.length;
  document.getElementById("pendingTasksCount").textContent = pendingTasks.length;
  document.getElementById("leaderName").textContent = ranking[0] ? ranking[0].member.name : "—";
  document.getElementById("leaderPoints").textContent = ranking[0] ? `${ranking[0].points} pontos` : "0 pontos";

  document.getElementById("nextTasks").innerHTML = pendingTasks.length
    ? pendingTasks.slice(0, 4).map((task) => `
        <li><span>${escapeHtml(task.title)}</span><strong>${escapeHtml(memberById(task.assigneeId).name)} • ${task.points} pts</strong></li>
      `).join("")
    : "<li><span>Nenhuma tarefa aberta 🎉</span></li>";

  document.getElementById("shoppingPreview").innerHTML = pendingShopping.length
    ? pendingShopping.slice(0, 4).map((item) => `
        <li><span>${escapeHtml(item.title)}</span><span>por ${escapeHtml(memberById(item.addedBy).name)}</span></li>
      `).join("")
    : "<li><span>Lista vazia</span></li>";

  const recentNotes = [...state.notes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 3);
  document.getElementById("notesPreview").innerHTML = recentNotes.length
    ? recentNotes.map((note) => `
        <li><span>${escapeHtml(note.text.split("\n")[0])}</span><strong>${escapeHtml(memberById(note.authorId).name)}</strong></li>
      `).join("")
    : "<li><span>Nenhum recado ainda</span></li>";

  document.getElementById("exampleBanner").hidden = !hasExamples();
}

function renderShopping() {
  const list = document.getElementById("shoppingList");
  const sorted = [...state.shopping].sort((a, b) => Number(a.done) - Number(b.done) || new Date(b.createdAt) - new Date(a.createdAt));
  list.innerHTML = sorted.map((item) => {
    const addedBy = memberById(item.addedBy);
    return `
      <li class="item${item.done ? " is-done" : ""}">
        <button class="check-button" type="button" data-toggle-shopping="${escapeHtml(item.id)}"
          aria-pressed="${item.done}" aria-label="${item.done ? "Desmarcar" : "Marcar como comprado"}: ${escapeHtml(item.title)}">
          ${item.done ? "✓" : ""}
        </button>
        <div class="item__main">
          <div class="item__title">${escapeHtml(item.title)}${item.example ? ' <span class="points-badge">exemplo</span>' : ""}</div>
          <div class="item__meta">${avatarHtml(addedBy, true)} Adicionado por ${escapeHtml(addedBy.name)} • ${formatDateTime(item.createdAt)}</div>
        </div>
        <button class="icon-button" type="button" data-delete-shopping="${escapeHtml(item.id)}" aria-label="Excluir ${escapeHtml(item.title)}">🗑️</button>
      </li>`;
  }).join("");
  document.getElementById("shoppingEmpty").hidden = state.shopping.length > 0;

  list.querySelectorAll("[data-toggle-shopping]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = state.shopping.find((entry) => entry.id === button.dataset.toggleShopping);
      if (!item) return;
      item.done = !item.done;
      saveAndRender(item.done ? `“${item.title}” marcado como comprado.` : `“${item.title}” voltou para a lista.`);
    });
  });
  list.querySelectorAll("[data-delete-shopping]").forEach((button) => {
    button.addEventListener("click", () => {
      state.shopping = state.shopping.filter((entry) => entry.id !== button.dataset.deleteShopping);
      saveAndRender("Item excluído da lista.");
    });
  });
}

function taskItemHtml(task) {
  const assignee = memberById(task.assigneeId);
  const doneBy = task.doneBy ? memberById(task.doneBy) : null;
  return `
    <li class="item${task.done ? " is-done" : ""}">
      <button class="check-button" type="button" data-toggle-task="${escapeHtml(task.id)}"
        aria-pressed="${task.done}" aria-label="${task.done ? "Reabrir" : "Concluir"} tarefa: ${escapeHtml(task.title)}">
        ${task.done ? "✓" : ""}
      </button>
      <div class="item__main">
        <div class="item__title">${escapeHtml(task.title)}${task.example ? ' <span class="points-badge">exemplo</span>' : ""}</div>
        <div class="item__meta">
          ${avatarHtml(assignee, true)} Responsável: ${escapeHtml(assignee.name)}
          ${doneBy ? `• Concluída por ${escapeHtml(doneBy.name)} em ${formatDateTime(task.completedAt)}` : ""}
        </div>
      </div>
      <span class="points-badge">${task.points} pts</span>
      <button class="icon-button" type="button" data-delete-task="${escapeHtml(task.id)}" aria-label="Excluir tarefa ${escapeHtml(task.title)}">🗑️</button>
    </li>`;
}

function bindTaskButtons(container) {
  container.querySelectorAll("[data-toggle-task]").forEach((button) => {
    button.addEventListener("click", () => toggleTask(button.dataset.toggleTask));
  });
  container.querySelectorAll("[data-delete-task]").forEach((button) => {
    button.addEventListener("click", () => {
      const task = state.tasks.find((entry) => entry.id === button.dataset.deleteTask);
      state.tasks = state.tasks.filter((entry) => entry.id !== button.dataset.deleteTask);
      if (task && task.done) {
        state.pointsLog = state.pointsLog.filter((entry) => entry.taskId !== task.id);
      }
      saveAndRender("Tarefa excluída.");
    });
  });
}

function toggleTask(taskId) {
  const task = state.tasks.find((entry) => entry.id === taskId);
  if (!task) return;

  if (!task.done) {
    task.done = true;
    task.doneBy = state.currentMemberId;
    task.completedAt = nowIso();
    state.pointsLog.unshift({
      id: uid("pontos"),
      memberId: state.currentMemberId,
      points: Number(task.points || 0),
      reason: `Concluiu: ${task.title}`,
      taskId: task.id,
      createdAt: task.completedAt,
      example: false
    });
    saveAndRender(`Boa, ${currentMember().name}! +${task.points} pontos 🎉`);
  } else {
    task.done = false;
    task.doneBy = null;
    task.completedAt = null;
    state.pointsLog = state.pointsLog.filter((entry) => entry.taskId !== task.id);
    saveAndRender("Tarefa reaberta e pontos removidos.");
  }
}

function renderTasks() {
  const pending = state.tasks.filter((task) => !task.done);
  const done = state.tasks.filter((task) => task.done)
    .sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt));

  const pendingList = document.getElementById("taskList");
  const doneList = document.getElementById("doneTaskList");
  pendingList.innerHTML = pending.map(taskItemHtml).join("");
  doneList.innerHTML = done.map(taskItemHtml).join("");
  document.getElementById("tasksEmpty").hidden = pending.length > 0;
  document.getElementById("doneTasksEmpty").hidden = done.length > 0;
  bindTaskButtons(pendingList);
  bindTaskButtons(doneList);
}

const NOTE_COLORS = ["#fef3c7", "#fce7f3", "#dbeafe", "#dcfce7", "#ede9fe", "#ffedd5"];

function renderNotes() {
  const notes = [...state.notes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const container = document.getElementById("notesList");
  container.innerHTML = notes.map((note, index) => {
    const author = memberById(note.authorId);
    return `
      <article class="note" style="background:${NOTE_COLORS[index % NOTE_COLORS.length]}">
        <p class="note__text">${escapeHtml(note.text)}</p>
        <div class="note__footer">
          ${avatarHtml(author, true)}
          <span><strong>${escapeHtml(author.name)}</strong> • ${formatDateTime(note.createdAt)}${note.example ? " • exemplo" : ""}</span>
          <button class="icon-button" type="button" data-delete-note="${escapeHtml(note.id)}" aria-label="Excluir recado de ${escapeHtml(author.name)}">🗑️</button>
        </div>
      </article>`;
  }).join("");
  document.getElementById("notesEmpty").hidden = notes.length > 0;

  container.querySelectorAll("[data-delete-note]").forEach((button) => {
    button.addEventListener("click", () => {
      state.notes = state.notes.filter((entry) => entry.id !== button.dataset.deleteNote);
      saveAndRender("Recado excluído.");
    });
  });
}

function renderPoll() {
  const poll = state.poll;
  document.getElementById("pollQuestion").textContent = poll.question;
  const totalVotes = poll.options.reduce((sum, option) => sum + option.voterIds.length, 0);

  const container = document.getElementById("pollOptions");
  container.innerHTML = poll.options.map((option) => {
    const votes = option.voterIds.length;
    const percent = totalVotes ? Math.round((votes / totalVotes) * 100) : 0;
    const votedHere = option.voterIds.includes(state.currentMemberId);
    const voterNames = option.voterIds.map((id) => memberById(id).name).join(", ");
    return `
      <button class="poll-option" type="button" data-vote="${escapeHtml(option.id)}" aria-pressed="${votedHere}">
        <span class="poll-option__top">
          <span>${votedHere ? "✅ " : ""}${escapeHtml(option.label)}</span>
          <span>${votes} voto${votes === 1 ? "" : "s"} • ${percent}%</span>
        </span>
        <span class="poll-bar" aria-hidden="true"><span class="poll-bar__fill" style="display:block;width:${percent}%"></span></span>
        <span class="poll-option__voters">${voterNames ? `Votaram: ${escapeHtml(voterNames)}` : "Ninguém votou aqui ainda"}</span>
      </button>`;
  }).join("");

  document.getElementById("pollSummary").textContent = totalVotes
    ? `${totalVotes} de ${state.members.length} membros já votaram.`
    : "Ninguém votou ainda. Seja a primeira pessoa!";

  container.querySelectorAll("[data-vote]").forEach((button) => {
    button.addEventListener("click", () => {
      const optionId = button.dataset.vote;
      state.poll.options.forEach((option) => {
        option.voterIds = option.voterIds.filter((id) => id !== state.currentMemberId);
        if (option.id === optionId) option.voterIds.push(state.currentMemberId);
      });
      const chosen = state.poll.options.find((option) => option.id === optionId);
      saveAndRender(`${currentMember().name} votou em “${chosen ? chosen.label : "opção"}”.`);
    });
  });
}

function renderChallenge() {
  const rewards = document.getElementById("rewardsList");
  rewards.innerHTML = state.rewards.map((reward) => `
    <li class="item${reward.redeemed ? " is-done" : ""}">
      <button class="check-button" type="button" data-toggle-reward="${escapeHtml(reward.id)}"
        aria-pressed="${reward.redeemed}" aria-label="${reward.redeemed ? "Reabrir" : "Marcar como resgatada"}: ${escapeHtml(reward.title)}">
        ${reward.redeemed ? "✓" : ""}
      </button>
      <div class="item__main">
        <div class="item__title">${escapeHtml(reward.title)}${reward.example ? ' <span class="points-badge">exemplo</span>' : ""}</div>
        <div class="item__meta">${reward.redeemed ? "Recompensa já resgatada" : "Esperando o vencedor da semana"}</div>
      </div>
      <button class="icon-button" type="button" data-delete-reward="${escapeHtml(reward.id)}" aria-label="Excluir recompensa ${escapeHtml(reward.title)}">🗑️</button>
    </li>
  `).join("");
  document.getElementById("rewardsEmpty").hidden = state.rewards.length > 0;

  rewards.querySelectorAll("[data-toggle-reward]").forEach((button) => {
    button.addEventListener("click", () => {
      const reward = state.rewards.find((entry) => entry.id === button.dataset.toggleReward);
      if (!reward) return;
      reward.redeemed = !reward.redeemed;
      saveAndRender(reward.redeemed ? "Recompensa marcada como resgatada 🎁" : "Recompensa reaberta.");
    });
  });
  rewards.querySelectorAll("[data-delete-reward]").forEach((button) => {
    button.addEventListener("click", () => {
      state.rewards = state.rewards.filter((entry) => entry.id !== button.dataset.deleteReward);
      saveAndRender("Recompensa excluída.");
    });
  });

  const history = [...state.pointsLog]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 20);
  const historyList = document.getElementById("pointsHistory");
  historyList.innerHTML = history.map((entry) => {
    const member = memberById(entry.memberId);
    return `
      <li class="item">
        ${avatarHtml(member, true)}
        <div class="item__main">
          <div class="item__title">${escapeHtml(entry.reason)}${entry.example ? ' <span class="points-badge">exemplo</span>' : ""}</div>
          <div class="item__meta">${escapeHtml(member.name)} • ${formatDateTime(entry.createdAt)}</div>
        </div>
        <span class="points-badge">+${entry.points} pts</span>
      </li>`;
  }).join("");
  document.getElementById("pointsHistoryEmpty").hidden = history.length > 0;
}

function renderParentAlert() {
  const card = document.getElementById("parentAlertCard");
  if (!card) return;
  // Filhos e quem não entrou nem veem o formulário. O banco também
  // bloqueia o envio: a policy de family_alerts só aceita os pais.
  card.hidden = !isLinkedParent();
  const biaName = document.getElementById("alertTargetBiaName");
  const jorgeName = document.getElementById("alertTargetJorgeName");
  if (biaName) biaName.textContent = memberById("bia").name;
  if (jorgeName) jorgeName.textContent = memberById("jorge").name;
}

function renderSettings() {
  const container = document.getElementById("memberNameFields");
  const hint = document.getElementById("memberNamesHint");
  const member = linkedMember();
  if (hint) {
    hint.textContent = member
      ? "Você pode alterar apenas o seu nome. Os outros nomes só a própria pessoa altera, no login dela."
      : "Entre com o seu e-mail e vincule o seu perfil para alterar o seu nome. Os nomes dos outros ficam bloqueados.";
  }
  // Não recria os campos enquanto a pessoa está digitando neles.
  if (container.contains(document.activeElement)) return;
  container.innerHTML = state.members.map((candidate) => {
    const isOwnName = Boolean(member && candidate.id === member.id);
    return `
    <div class="field">
      <label for="member-name-${escapeHtml(candidate.id)}">${escapeHtml(candidate.role || "Membro")}${isOwnName ? " (você)" : ""}</label>
      <input id="member-name-${escapeHtml(candidate.id)}" data-member-name="${escapeHtml(candidate.id)}"
        type="text" maxlength="30" value="${escapeHtml(candidate.name)}" autocomplete="off" required
        ${isOwnName ? "" : "disabled aria-disabled=\"true\" title=\"Só a própria pessoa altera este nome\" "}>
    </div>
  `;
  }).join("");
}

function render() {
  renderMembers();
  renderParentAlert();
  renderDashboard();
  renderShopping();
  renderTasks();
  renderNotes();
  renderPoll();
  renderChallenge();
  renderSettings();
}

/*
  Sincronização com o Supabase.

  Desenho simples para uma única família: o estado inteiro do app
  (compras, tarefas, recados, votação, pontos, recompensas e nomes)
  fica em uma linha da tabela family_state (id = 'familia'), protegida
  por login + RLS + lista de e-mails autorizados (supabase/schema.sql).

  - Sem sessão: o app funciona 100% local, sem troca manual de perfil.
  - Ao entrar: a RPC my_family_member informa o member_id vinculado
    ao e-mail e esse perfil é forçado neste aparelho. Se já existe
    estado remoto, ele é adotado sem sobrescrever esse perfil; se não
    existe, o estado local atual vira o estado da família.
  - Alterações locais são enviadas com debounce; atualizações dos
    outros aparelhos chegam por realtime, com verificação periódica
    de reserva. Gravações próprias são reconhecidas e ignoradas
    (sem loop de eco), e uma atualização remota nunca interrompe
    quem está digitando: ela espera a edição terminar.
*/
const sync = (() => {
  const TABLE = "family_state";
  const ROW_ID = "familia";
  const CLIENT_ID_KEY = "central-da-familia:client-id";

  let client = null;
  let session = null;
  let channel = null;
  let pollTimer = null;
  let pushTimer = null;
  let pushInFlight = false;
  let pushQueued = false;
  let initialSyncDoneFor = null;
  let lastSyncedJson = null; // JSON compartilhado que já está no servidor
  let lastRemoteUpdatedAt = null;
  let pendingRemote = null; // atualização esperando o fim de uma edição
  let pendingRemoteTimer = null;

  // Alertas dos pais ("Chamar atenção").
  let alertChannel = null;
  let activeAlert = null;
  let alertQueue = [];
  const seenAlertIds = new Set();
  let alertAudioContext = null;
  let alertSoundTimer = null;
  let alertSoundCycles = 0;
  let alertVibrationTimer = null;

  function clientId() {
    try {
      let id = window.localStorage.getItem(CLIENT_ID_KEY);
      if (!id) {
        id = uid("aparelho");
        window.localStorage.setItem(CLIENT_ID_KEY, id);
      }
      return id;
    } catch (error) {
      return "aparelho-desconhecido";
    }
  }

  // O perfil vinculado ao login fica só neste aparelho, não na família.
  function sharedJson(candidate) {
    const copy = Object.assign({}, candidate);
    delete copy.currentMemberId;
    return JSON.stringify(copy);
  }

  function isDirty() {
    return lastSyncedJson !== null && sharedJson(state) !== lastSyncedJson;
  }

  function setStatus(kind, text) {
    const dots = [document.getElementById("syncStatusDot"), document.getElementById("syncBannerDot")];
    dots.forEach((dot) => {
      if (dot) dot.className = `sync-dot sync-dot--${kind}`;
    });
    const statusText = document.getElementById("syncStatusText");
    if (statusText) statusText.textContent = text;
    const bannerText = document.getElementById("syncBannerText");
    if (bannerText) bannerText.textContent = text;
    const bannerButton = document.getElementById("syncBannerButton");
    if (bannerButton) {
      bannerButton.textContent = session ? "Ver conta" : "Entrar para sincronizar";
    }
  }

  function setLocalStatus(text) {
    setStatus("local", text || "Modo local: os dados estão só neste aparelho.");
  }

  function setSyncedStatus(email) {
    if (identity.status === "unlinked") {
      setStatus(
        "error",
        "Dados sincronizados, mas seu perfil ainda não foi vinculado ao seu e-mail. " +
        "Rode a atualização do schema.sql e informe o member_id na family_allowlist."
      );
      return;
    }
    setStatus("synced", `Sincronizado com a família (${email}).`);
  }

  function refreshAccountUi() {
    const loginForm = document.getElementById("loginForm");
    const accountInfo = document.getElementById("accountInfo");
    const accountEmail = document.getElementById("accountEmail");
    const email = session && session.user ? session.user.email : null;
    if (loginForm) loginForm.hidden = Boolean(email);
    if (accountInfo) accountInfo.hidden = !email;
    if (accountEmail) accountEmail.textContent = email || "—";
  }

  function friendlyError(error) {
    const message = String((error && error.message) || error || "");
    const code = String((error && error.code) || "");
    if (code === "42P01" || code === "PGRST205" || /family_state|schema cache|relation .* does not exist/i.test(message)) {
      return "A sincronização ainda não foi ativada no Supabase (a tabela da família não existe). " +
        "Rode o arquivo supabase/schema.sql no SQL Editor e tente de novo. Por enquanto, modo local.";
    }
    if (code === "42501" || /row-level security|permission denied|violates row-level/i.test(message)) {
      return "Seu e-mail ainda não está autorizado na lista da família. " +
        "Peça para incluírem seu e-mail na family_allowlist do Supabase. Por enquanto, modo local.";
    }
    if (/fetch|network|failed to load|load failed/i.test(message)) {
      return "Sem conexão com o Supabase agora. Suas alterações ficam salvas neste aparelho e sincronizam depois.";
    }
    return "Não consegui sincronizar agora. Suas alterações ficam salvas neste aparelho.";
  }

  function isEditing() {
    const active = document.activeElement;
    if (!active || active === document.body) return false;
    if (active.tagName === "TEXTAREA") return active.value.trim().length > 0;
    if (active.tagName === "INPUT") {
      if (active.type === "email") return false;
      return active.value.trim().length > 0;
    }
    return false;
  }

  function adoptRemote(remoteData, remoteUpdatedAt) {
    const normalized = normalizeState(remoteData);
    if (!normalized) return false;

    if (isEditing()) {
      pendingRemote = { data: remoteData, updatedAt: remoteUpdatedAt };
      setStatus("syncing", "Chegou uma atualização da família. Ela entra assim que você terminar de digitar.");
      window.clearTimeout(pendingRemoteTimer);
      pendingRemoteTimer = window.setTimeout(() => {
        if (pendingRemote) {
          const pending = pendingRemote;
          pendingRemote = null;
          adoptRemote(pending.data, pending.updatedAt);
        }
      }, 3000);
      return true;
    }

    const localMemberId = state.currentMemberId;
    state = normalized;
    if (state.members.some((member) => member.id === localMemberId)) {
      state.currentMemberId = localMemberId;
    }
    // O login manda no perfil, mesmo que o estado remoto traga outro.
    enforceLinkedProfile();
    lastSyncedJson = sharedJson(state);
    if (remoteUpdatedAt) lastRemoteUpdatedAt = remoteUpdatedAt;
    store.save(state);
    render();
    return true;
  }

  async function fetchRemote() {
    const { data, error } = await client
      .from(TABLE)
      .select("data, updated_at, updated_by")
      .eq("id", ROW_ID)
      .maybeSingle();
    if (error) throw error;
    return data; // null quando a linha da família ainda não existe
  }

  async function pushNow() {
    if (!client || !session) return;
    if (pushInFlight) {
      pushQueued = true;
      return;
    }
    const jsonToSend = sharedJson(state);
    if (jsonToSend === lastSyncedJson) return;

    pushInFlight = true;
    setStatus("syncing", "Sincronizando com a família…");
    try {
      const email = session.user && session.user.email ? session.user.email : "familia";
      const { data, error } = await client
        .from(TABLE)
        .upsert(
          { id: ROW_ID, data: JSON.parse(jsonToSend), updated_by: `${email} · ${clientId()}` },
          { onConflict: "id" }
        )
        .select("updated_at")
        .single();
      if (error) throw error;
      lastSyncedJson = jsonToSend;
      if (data && data.updated_at) lastRemoteUpdatedAt = data.updated_at;
      setSyncedStatus(email);
    } catch (error) {
      console.warn("Falha ao sincronizar.", error);
      setStatus("error", friendlyError(error));
    } finally {
      pushInFlight = false;
      if (pushQueued) {
        pushQueued = false;
        schedulePush();
      } else if (isDirty()) {
        schedulePush();
      }
    }
  }

  function schedulePush() {
    if (!client || !session || initialSyncDoneFor === null) return;
    if (!isDirty()) return;
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(pushNow, 800);
  }

  /*
    Alertas dos pais ("Chamar atenção").

    Envio: só perfil vinculado jodson/sara, uma linha em family_alerts
    por filho (escolher "os dois" insere para bia e para jorge, para
    cada um confirmar a ciência separadamente). A RLS do banco repete
    essa regra, então esconder o formulário não é a única proteção.

    Recebimento: realtime de inserts/updates em family_alerts +
    conferência de alertas recentes não confirmados ao entrar. O
    alerta abre em tela cheia, toca bipes (WebAudio), vibra e, se a
    permissão estiver concedida, mostra notificação do sistema pelo
    service worker. Com o app fechado, quem avisa é o Web Push
    enviado pela Edge Function (ver README).
  */
  function alertErrorMessage(error) {
    const message = String((error && error.message) || error || "");
    const code = String((error && error.code) || "");
    if (code === "42P01" || code === "PGRST205" ||
        /family_alerts|push_subscriptions|schema cache|relation .* does not exist/i.test(message)) {
      return "Os alertas ainda não foram ativados no Supabase. Rode a versão atualizada de supabase/schema.sql no SQL Editor.";
    }
    if (code === "42501" || /row-level security|permission denied|violates row-level/i.test(message)) {
      return "O banco não aceitou: só Jodson e Sara, com o perfil vinculado ao login, podem enviar alertas.";
    }
    if (/fetch|network|failed to load|load failed/i.test(message)) {
      return "Sem conexão agora. Confira a internet e tente enviar de novo.";
    }
    return "Não consegui concluir agora. Tente de novo em instantes.";
  }

  function setAlertSendStatus(text) {
    const status = document.getElementById("alertSendStatus");
    if (status) status.textContent = text || "";
  }

  async function sendFamilyAlert(target, message) {
    if (!client || !session || !isLinkedParent()) {
      setAlertSendStatus("Entre com o e-mail de um dos pais para enviar o alerta.");
      return;
    }
    const cleanMessage = String(message || "").trim().slice(0, 240);
    if (!cleanMessage) {
      setAlertSendStatus("Escreva a mensagem do alerta.");
      return;
    }
    const targets = target === "ambos" ? ["bia", "jorge"] : [target];
    if (!targets.every((targetId) => CHILD_MEMBER_IDS.has(targetId))) {
      setAlertSendStatus("Escolha para quem é o alerta.");
      return;
    }

    const button = document.getElementById("sendAlertButton");
    if (button) button.disabled = true;
    setAlertSendStatus("Enviando alerta…");
    try {
      const rows = targets.map((targetId) => ({
        sender_member_id: identity.memberId,
        target_member_id: targetId,
        message: cleanMessage
      }));
      const { error } = await client.from("family_alerts").insert(rows);
      if (error) throw error;
      const names = targets.map((targetId) => memberById(targetId).name).join(" e ");
      setAlertSendStatus(`Alerta enviado para ${names} 📣`);
      showToast(`Alerta enviado para ${names} 📣`);
      const messageInput = document.getElementById("alertMessage");
      if (messageInput) messageInput.value = "";
    } catch (error) {
      console.warn("Falha ao enviar alerta.", error);
      setAlertSendStatus(alertErrorMessage(error));
    } finally {
      if (button) button.disabled = false;
    }
  }

  function alertIsForMe(alert) {
    if (!alert || !isLinkedChild()) return false;
    return alert.target_member_id === identity.memberId ||
      alert.target_member_id === "ambos";
  }

  function stopAlertSoundAndVibration() {
    window.clearInterval(alertSoundTimer);
    alertSoundTimer = null;
    alertSoundCycles = 0;
    window.clearInterval(alertVibrationTimer);
    alertVibrationTimer = null;
    if (navigator.vibrate) navigator.vibrate(0);
    if (alertAudioContext && alertAudioContext.state === "running") {
      alertAudioContext.suspend().catch(() => {});
    }
  }

  function playAlertBeeps() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      if (!alertAudioContext) alertAudioContext = new AudioContextClass();
      if (alertAudioContext.state === "suspended") {
        // Navegadores podem bloquear som sem interação prévia com a
        // página; tentamos retomar e, se não der, vibração/notificação
        // continuam chamando atenção.
        alertAudioContext.resume().catch(() => {});
      }
      const startAt = alertAudioContext.currentTime + 0.05;
      [880, 1174.66, 880].forEach((frequency, index) => {
        const oscillator = alertAudioContext.createOscillator();
        const gain = alertAudioContext.createGain();
        const noteStart = startAt + index * 0.28;
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, noteStart);
        gain.gain.exponentialRampToValueAtTime(0.35, noteStart + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.24);
        oscillator.connect(gain).connect(alertAudioContext.destination);
        oscillator.start(noteStart);
        oscillator.stop(noteStart + 0.26);
      });
    } catch (error) {
      console.warn("Não foi possível tocar o som do alerta.", error);
    }
  }

  function startAlertSoundAndVibration() {
    stopAlertSoundAndVibration();
    playAlertBeeps();
    if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 500]);
    alertSoundCycles = 1;
    alertSoundTimer = window.setInterval(() => {
      alertSoundCycles += 1;
      if (alertSoundCycles > 8 || !activeAlert) {
        window.clearInterval(alertSoundTimer);
        alertSoundTimer = null;
        return;
      }
      playAlertBeeps();
    }, 3000);
    alertVibrationTimer = window.setInterval(() => {
      if (!activeAlert) {
        window.clearInterval(alertVibrationTimer);
        alertVibrationTimer = null;
        return;
      }
      if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 500]);
    }, 3000);
    // Depois de ~30 segundos o barulho para sozinho, mas o alerta
    // continua na tela até a pessoa tocar em "Vi!".
    const alertId = activeAlert ? activeAlert.id : null;
    window.setTimeout(() => {
      if (activeAlert && activeAlert.id === alertId) {
        stopAlertSoundAndVibration();
      }
    }, 30000);
  }

  async function showSystemNotification(alert) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    if (!("serviceWorker" in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.ready;
      const sender = memberById(alert.sender_member_id);
      await registration.showNotification("📣 Alerta da família", {
        body: `${sender.name}: ${alert.message}`,
        icon: "icons/icon-192.png",
        badge: "icons/icon-192.png",
        tag: `family-alert-${alert.id}`,
        renotify: true,
        vibrate: [300, 120, 300, 120, 500],
        data: { url: window.location.pathname, alertId: alert.id }
      });
    } catch (error) {
      console.warn("Não foi possível mostrar a notificação do sistema.", error);
    }
  }

  function displayAlert(alert) {
    activeAlert = alert;
    const overlay = document.getElementById("familyAlertOverlay");
    const sender = memberById(alert.sender_member_id);
    document.getElementById("familyAlertSender").textContent =
      `${sender.name} está chamando você`;
    document.getElementById("familyAlertMessage").textContent = alert.message;
    document.getElementById("familyAlertTime").textContent =
      alert.created_at ? `Enviado às ${formatDateTime(alert.created_at)}` : "";
    document.getElementById("familyAlertStatus").textContent = "";
    overlay.hidden = false;
    const button = document.getElementById("acknowledgeAlertButton");
    if (button) {
      button.disabled = false;
      button.focus();
    }
    startAlertSoundAndVibration();
    showSystemNotification(alert);
  }

  function queueAlert(alert) {
    if (!alert || !alert.id || alert.acknowledged_at) return;
    if (!alertIsForMe(alert)) return;
    if (seenAlertIds.has(alert.id)) return;
    seenAlertIds.add(alert.id);
    if (activeAlert) {
      alertQueue.push(alert);
      return;
    }
    displayAlert(alert);
  }

  function closeActiveAlert() {
    stopAlertSoundAndVibration();
    activeAlert = null;
    const overlay = document.getElementById("familyAlertOverlay");
    if (overlay) overlay.hidden = true;
    const next = alertQueue.shift();
    if (next) displayAlert(next);
  }

  async function acknowledgeActiveAlert() {
    if (!activeAlert) return;
    const alert = activeAlert;
    const button = document.getElementById("acknowledgeAlertButton");
    const status = document.getElementById("familyAlertStatus");
    if (button) button.disabled = true;
    stopAlertSoundAndVibration();
    try {
      if (client && session && isLinkedChild()) {
        const { error } = await client
          .from("family_alerts")
          .update({
            acknowledged_at: nowIso(),
            acknowledged_by: identity.memberId
          })
          .eq("id", alert.id)
          .is("acknowledged_at", null);
        if (error) throw error;
      }
      showToast("Pronto, seus pais vão saber que você viu 👍");
      closeActiveAlert();
    } catch (error) {
      console.warn("Falha ao confirmar ciência do alerta.", error);
      if (status) {
        status.textContent =
          "Não consegui registrar que você viu (sem conexão?). Toque em “Vi!” de novo.";
      }
      if (button) button.disabled = false;
    }
  }

  function handleAlertRealtime(payload) {
    const alert = payload && payload.new ? payload.new : null;
    if (!alert) return;
    if (payload.eventType === "UPDATE" && alert.acknowledged_at) {
      // Confirmado em outro aparelho do mesmo filho: fecha aqui também.
      alertQueue = alertQueue.filter((queued) => queued.id !== alert.id);
      if (activeAlert && activeAlert.id === alert.id) closeActiveAlert();
      return;
    }
    queueAlert(alert);
  }

  async function checkRecentAlerts() {
    if (!client || !session || !isLinkedChild()) return;
    try {
      const since = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      const { data, error } = await client
        .from("family_alerts")
        .select("id, sender_member_id, target_member_id, message, created_at, acknowledged_at, acknowledged_by")
        .in("target_member_id", [identity.memberId, "ambos"])
        .is("acknowledged_at", null)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      // Mostra o mais recente primeiro; os demais ficam na fila.
      (data || []).forEach((alert) => queueAlert(alert));
    } catch (error) {
      // Schema ainda sem family_alerts ou sem conexão: o app segue
      // normal; o próximo login/abertura confere de novo.
      console.warn("Não foi possível conferir alertas recentes.", error);
    }
  }

  function subscribeAlerts() {
    if (!client || alertChannel || identity.status !== "linked") return;
    try {
      alertChannel = client
        .channel("central-da-familia-alerts")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "family_alerts" },
          handleAlertRealtime
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.warn("Realtime de alertas indisponível.", status);
          }
        });
    } catch (error) {
      console.warn("Não foi possível assinar os alertas.", error);
      alertChannel = null;
    }
  }

  function stopAlerts() {
    if (alertChannel && client) client.removeChannel(alertChannel);
    alertChannel = null;
    alertQueue = [];
    seenAlertIds.clear();
    if (activeAlert) {
      activeAlert = null;
      stopAlertSoundAndVibration();
      const overlay = document.getElementById("familyAlertOverlay");
      if (overlay) overlay.hidden = true;
    }
  }

  function setNotificationStatus(text) {
    const status = document.getElementById("notificationStatus");
    if (status) status.textContent = text;
  }

  function vapidPublicKey() {
    const config = window.CENTRAL_DA_FAMILIA_SUPABASE || {};
    return typeof config.vapidPublicKey === "string"
      ? config.vapidPublicKey.trim()
      : "";
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding)
      .replaceAll("-", "+")
      .replaceAll("_", "/");
    const raw = window.atob(base64);
    return Uint8Array.from(raw, (character) => character.charCodeAt(0));
  }

  async function serviceWorkerRegistration() {
    if (!("serviceWorker" in navigator)) return null;
    let registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
      registration = await navigator.serviceWorker.register("sw.js");
    }
    return registration;
  }

  async function refreshNotificationUi() {
    const button = document.getElementById("enableNotificationsButton");
    if (!button) return;
    if (!("Notification" in window) || !("serviceWorker" in navigator) ||
        !("PushManager" in window)) {
      button.disabled = true;
      setNotificationStatus(
        "Este navegador não oferece notificações push para o app. " +
        "No Android, abra pelo Chrome atualizado; no iPhone, adicione à tela inicial (iOS 16.4+) e abra pelo ícone."
      );
      return;
    }
    if (identity.status !== "linked") {
      button.disabled = false;
      setNotificationStatus(
        "Entre com seu e-mail primeiro: a notificação fica vinculada ao seu perfil neste celular."
      );
      return;
    }
    if (Notification.permission === "denied") {
      button.disabled = true;
      setNotificationStatus(
        "As notificações estão bloqueadas para este site. Libere nas configurações do navegador/celular e tente de novo."
      );
      return;
    }
    button.disabled = false;
    try {
      const registration = await serviceWorkerRegistration();
      const subscription = registration
        ? await registration.pushManager.getSubscription()
        : null;
      if (subscription && Notification.permission === "granted" &&
          client && session) {
        // A inscrição do navegador só vale para este perfil se ela
        // estiver salva em push_subscriptions vinculada a ele (um
        // mesmo celular pode ter sido usado por outra pessoa antes).
        const { data: saved, error } = await client
          .from("push_subscriptions")
          .select("id")
          .eq("endpoint", subscription.endpoint)
          .eq("member_id", identity.memberId)
          .maybeSingle();
        if (!error && saved) {
          setNotificationStatus(
            "✅ Notificações ativadas neste celular para o seu perfil. " +
            "Se trocar de aparelho, ative de novo no aparelho novo."
          );
          button.textContent = "Notificações ativadas neste celular";
          return;
        }
      }
    } catch (error) {
      console.warn("Não foi possível conferir a inscrição push.", error);
    }
    button.textContent = "Ativar notificações neste celular";
    if (!vapidPublicKey()) {
      setNotificationStatus(
        "A permissão pode ser concedida, mas a chave pública de push ainda não foi configurada: " +
        "por enquanto o alerta funciona com o app aberto. Falta ativar o push (ver README)."
      );
    } else if (Notification.permission === "granted") {
      setNotificationStatus(
        "Permissão concedida. Toque no botão para concluir a ativação neste celular."
      );
    } else {
      setNotificationStatus(
        "Toque no botão e permita as notificações para receber alertas com o app fechado."
      );
    }
  }

  async function enableNotifications() {
    const button = document.getElementById("enableNotificationsButton");
    if (button) button.disabled = true;
    try {
      if (!client || !session || identity.status !== "linked") {
        setNotificationStatus(
          "Entre com seu e-mail primeiro: a notificação fica vinculada ao seu perfil neste celular."
        );
        showView("ajustes");
        return;
      }
      if (!("Notification" in window) || !("serviceWorker" in navigator) ||
          !("PushManager" in window)) {
        setNotificationStatus(
          "Este navegador não oferece notificações push para o app. " +
          "No Android, abra pelo Chrome atualizado; no iPhone, adicione à tela inicial (iOS 16.4+) e abra pelo ícone."
        );
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setNotificationStatus(
          "Permissão não concedida. Sem ela, o alerta só aparece com o app aberto. " +
          "Você pode liberar depois nas configurações do navegador/celular."
        );
        return;
      }

      if (!vapidPublicKey()) {
        setNotificationStatus(
          "Permissão concedida ✅ Com o app aberto, o alerta já aparece e notifica. " +
          "Para chegar com o app fechado, falta configurar a chave pública de push e a Edge Function (ver README)."
        );
        showToast("Notificações permitidas neste celular 🔔");
        return;
      }

      const registration = await serviceWorkerRegistration();
      if (!registration) throw new Error("Service worker indisponível.");
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey())
        });
      }
      const subscriptionJson = subscription.toJSON();
      const { error } = await client
        .from("push_subscriptions")
        .upsert(
          {
            member_id: identity.memberId,
            endpoint: subscription.endpoint,
            subscription: subscriptionJson,
            updated_at: nowIso()
          },
          { onConflict: "endpoint" }
        );
      if (error) throw error;
      setNotificationStatus(
        "✅ Notificações ativadas neste celular para o seu perfil. " +
        "Os alertas dos pais chegam mesmo com o app fechado."
      );
      showToast("Notificações ativadas neste celular 🔔");
    } catch (error) {
      console.warn("Falha ao ativar notificações.", error);
      setNotificationStatus(alertErrorMessage(error));
    } finally {
      if (button) button.disabled = false;
      refreshNotificationUi();
    }
  }

  async function resolveIdentity() {
    if (!client || !session || !session.user) {
      setIdentity({ status: "local" });
      return;
    }

    const userId = session.user.id;
    const email = session.user.email || null;
    setIdentity({ status: "checking", email });

    try {
      const { data, error } = await client.rpc("my_family_member");
      if (error) throw error;
      // Se a pessoa saiu ou trocou de conta durante a consulta, ignora.
      if (!session || !session.user || session.user.id !== userId) return;

      const memberId = typeof data === "string" ? data : null;
      if (memberId && VALID_MEMBER_IDS.has(memberId) &&
          state.members.some((member) => member.id === memberId)) {
        setIdentity({ status: "linked", memberId, email });
      } else {
        setIdentity({ status: "unlinked", email });
      }
    } catch (error) {
      // Schema antigo (RPC ainda não criada), member_id não informado
      // ou falha de rede: avisa sem liberar troca manual de perfil.
      console.warn("Não foi possível confirmar o perfil vinculado ao login.", error);
      if (!session || !session.user || session.user.id !== userId) return;
      setIdentity({ status: "unlinked", email });
    }
  }

  async function initialSync() {
    if (!client || !session) return;
    const userId = session.user && session.user.id;
    if (initialSyncDoneFor === userId) return;
    initialSyncDoneFor = userId;
    setStatus("syncing", "Conectando com os dados da família…");
    try {
      const remote = await fetchRemote();
      if (!remote) {
        // Primeira pessoa da família a entrar: o estado deste aparelho
        // vira o estado compartilhado.
        lastSyncedJson = null;
        await pushNow();
        if (lastSyncedJson === null) initialSyncDoneFor = null;
      } else if (adoptRemote(remote.data, remote.updated_at)) {
        const email = session.user.email || "";
        setSyncedStatus(email);
      } else {
        throw new Error("Estado remoto inválido.");
      }
      subscribeRealtime();
      startPolling();
    } catch (error) {
      console.warn("Falha na sincronização inicial.", error);
      initialSyncDoneFor = null;
      setStatus("error", friendlyError(error));
    }
  }

  function handleRemoteRow(row) {
    if (!row || !row.data) return;
    // Eco da nossa própria gravação: ignora.
    if (row.updated_by && String(row.updated_by).endsWith(clientId())) return;
    if (sharedJson(row.data) === sharedJson(state)) {
      lastSyncedJson = sharedJson(state);
      if (row.updated_at) lastRemoteUpdatedAt = row.updated_at;
      return;
    }
    if (isDirty()) {
      // Editamos aqui e ainda não subiu: a nossa alteração sobe primeiro;
      // a próxima verificação traz o resultado final do servidor.
      schedulePush();
      return;
    }
    if (adoptRemote(row.data, row.updated_at)) {
      setStatus("synced", "Atualizado com as alterações da família.");
      showToast("Chegaram novidades da família ☁️");
    }
  }

  function subscribeRealtime() {
    if (!client || channel) return;
    try {
      channel = client
        .channel("central-da-familia-state")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: TABLE, filter: `id=eq.${ROW_ID}` },
          (payload) => handleRemoteRow(payload.new)
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.warn("Realtime indisponível; usando verificação periódica.", status);
          }
        });
    } catch (error) {
      console.warn("Não foi possível assinar o realtime.", error);
      channel = null;
    }
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = window.setInterval(async () => {
      if (!client || !session || document.hidden || isDirty()) return;
      try {
        const remote = await fetchRemote();
        if (remote && remote.updated_at !== lastRemoteUpdatedAt) {
          handleRemoteRow(remote);
        }
      } catch (error) {
        console.warn("Verificação periódica falhou.", error);
      }
    }, 45000);
  }

  function stopSync() {
    window.clearTimeout(pushTimer);
    window.clearTimeout(pendingRemoteTimer);
    if (pollTimer) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    if (channel && client) {
      client.removeChannel(channel);
      channel = null;
    }
    initialSyncDoneFor = null;
    lastSyncedJson = null;
    lastRemoteUpdatedAt = null;
    pendingRemote = null;
    stopAlerts();
  }

  async function onSessionChanged(newSession) {
    const previousUserId = session && session.user ? session.user.id : null;
    session = newSession || null;
    const userId = session && session.user ? session.user.id : null;
    refreshAccountUi();
    if (!session) {
      stopSync();
      setIdentity({ status: "local" });
      setLocalStatus();
      refreshNotificationUi();
      return;
    }
    if (userId !== previousUserId) {
      stopSync();
      await resolveIdentity();
      // A conta pode ter mudado enquanto o perfil era confirmado.
      if (!session || !session.user || session.user.id !== userId) return;
      subscribeAlerts();
      refreshNotificationUi();
      await checkRecentAlerts();
      if (!session || !session.user || session.user.id !== userId) return;
      await initialSync();
    }
  }

  async function sendMagicLink(email) {
    const message = document.getElementById("loginMessage");
    const button = document.getElementById("loginButton");
    if (!client) {
      message.textContent = "A sincronização está indisponível neste aparelho agora. O app continua em modo local.";
      return;
    }
    button.disabled = true;
    message.textContent = "Enviando o link de acesso…";
    try {
      const redirectTo = window.location.origin + window.location.pathname;
      const { error } = await client.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: redirectTo }
      });
      if (error) throw error;
      message.textContent = `Link enviado para ${email}. Abra o e-mail neste aparelho e toque no link para entrar.`;
      showToast("Link de acesso enviado 📩");
    } catch (error) {
      console.warn("Falha ao enviar link de acesso.", error);
      message.textContent = "Não consegui enviar o link agora. Confira o e-mail e tente de novo em instantes.";
    } finally {
      button.disabled = false;
    }
  }

  function bindUi() {
    const loginForm = document.getElementById("loginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const email = document.getElementById("loginEmail").value.trim().toLowerCase();
        if (email) sendMagicLink(email);
      });
    }

    const signOutButton = document.getElementById("signOutButton");
    if (signOutButton) {
      signOutButton.addEventListener("click", async () => {
        if (!client) return;
        signOutButton.disabled = true;
        try {
          await client.auth.signOut();
          showToast("Você saiu da conta. Modo local ativado.");
        } catch (error) {
          console.warn("Falha ao sair.", error);
          showToast("Não consegui sair agora. Tente de novo.");
        } finally {
          signOutButton.disabled = false;
        }
      });
    }

    const syncNowButton = document.getElementById("syncNowButton");
    if (syncNowButton) {
      syncNowButton.addEventListener("click", async () => {
        if (!client || !session) return;
        if (identity.status !== "linked") await resolveIdentity();
        subscribeAlerts();
        refreshNotificationUi();
        await checkRecentAlerts();
        if (initialSyncDoneFor === null) {
          await initialSync();
          return;
        }
        if (isDirty()) {
          await pushNow();
          return;
        }
        setStatus("syncing", "Buscando novidades da família…");
        try {
          const remote = await fetchRemote();
          if (remote) handleRemoteRow(remote);
          const email = session.user.email || "";
          setSyncedStatus(email);
        } catch (error) {
          console.warn("Falha ao sincronizar manualmente.", error);
          setStatus("error", friendlyError(error));
        }
      });
    }

    const bannerButton = document.getElementById("syncBannerButton");
    if (bannerButton) {
      bannerButton.addEventListener("click", () => {
        showView("ajustes");
        const emailInput = document.getElementById("loginEmail");
        if (!session && emailInput) emailInput.focus();
      });
    }

    const parentAlertCard = document.getElementById("parentAlertCard");
    if (parentAlertCard) {
      parentAlertCard.addEventListener("submit", (event) => {
        event.preventDefault();
        const targetInput = parentAlertCard.querySelector(
          "input[name='alertTarget']:checked"
        );
        const message = document.getElementById("alertMessage").value;
        sendFamilyAlert(targetInput ? targetInput.value : "ambos", message);
      });
      parentAlertCard.querySelectorAll("[data-alert-message]").forEach((button) => {
        button.addEventListener("click", () => {
          const messageInput = document.getElementById("alertMessage");
          messageInput.value = button.dataset.alertMessage;
          messageInput.focus();
          setAlertSendStatus("");
        });
      });
    }

    const acknowledgeButton = document.getElementById("acknowledgeAlertButton");
    if (acknowledgeButton) {
      acknowledgeButton.addEventListener("click", acknowledgeActiveAlert);
    }

    const enableNotificationsButton =
      document.getElementById("enableNotificationsButton");
    if (enableNotificationsButton) {
      enableNotificationsButton.addEventListener("click", enableNotifications);
    }

    window.addEventListener("online", () => {
      if (session && isDirty()) schedulePush();
      if (session && isLinkedChild()) checkRecentAlerts();
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && session && isLinkedChild()) {
        checkRecentAlerts();
      }
    });

    refreshNotificationUi();
  }

  function init() {
    bindUi();
    const config = window.CENTRAL_DA_FAMILIA_SUPABASE;
    const createClient = window.supabase && window.supabase.createClient;
    if (!config || !config.url || !config.publishableKey || typeof createClient !== "function") {
      // CDN ou configuração indisponível: o app segue 100% local.
      setLocalStatus("Modo local: sincronização indisponível neste aparelho agora.");
      refreshAccountUi();
      return;
    }
    try {
      client = createClient(config.url, config.publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
    } catch (error) {
      console.warn("Não foi possível iniciar o Supabase.", error);
      client = null;
      setLocalStatus("Modo local: sincronização indisponível neste aparelho agora.");
      refreshAccountUi();
      return;
    }

    client.auth.onAuthStateChange((_event, newSession) => {
      // O supabase-js recomenda não chamar outras funções dele de forma
      // síncrona dentro deste callback; adiamos para o próximo ciclo.
      window.setTimeout(() => onSessionChanged(newSession), 0);
    });
    client.auth.getSession()
      .then(({ data }) => onSessionChanged(data ? data.session : null))
      .catch((error) => {
        console.warn("Não foi possível ler a sessão.", error);
        setLocalStatus();
        refreshAccountUi();
      });
  }

  return { init, schedulePush };
})();

function showView(viewName) {
  document.querySelectorAll("[data-view]").forEach((section) => {
    const active = section.dataset.view === viewName;
    section.hidden = !active;
    section.classList.toggle("is-active", active);
  });
  document.querySelectorAll("[data-nav]").forEach((button) => {
    const active = button.dataset.nav === viewName;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function deleteExamples() {
  state.shopping = state.shopping.filter((item) => !item.example);
  state.tasks = state.tasks.filter((task) => !task.example);
  state.notes = state.notes.filter((note) => !note.example);
  state.pointsLog = state.pointsLog.filter((entry) => !entry.example);
  state.rewards = state.rewards.filter((reward) => !reward.example);
  if (state.poll && state.poll.example) {
    state.poll = emptyStateKeepingMembers(state.members, state.currentMemberId).poll;
  }
  saveAndRender("Dados de exemplo apagados. Agora é com vocês!");
}

function bindEvents() {
  document.querySelectorAll("[data-nav]").forEach((button) => {
    button.addEventListener("click", () => showView(button.dataset.nav));
  });
  document.querySelectorAll("[data-go]").forEach((button) => {
    button.addEventListener("click", () => showView(button.dataset.go));
  });

  document.getElementById("shoppingForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.getElementById("shoppingTitle");
    const title = input.value.trim();
    if (!title) return;
    state.shopping.unshift({
      id: uid("compra"), title, done: false,
      addedBy: state.currentMemberId, createdAt: nowIso(), example: false
    });
    input.value = "";
    saveAndRender(`“${title}” entrou na lista de compras.`);
    input.focus();
  });

  document.getElementById("clearBought").addEventListener("click", () => {
    const before = state.shopping.length;
    state.shopping = state.shopping.filter((item) => !item.done);
    saveAndRender(before === state.shopping.length ? "Nenhum item comprado para limpar." : "Itens comprados removidos.");
  });

  document.getElementById("taskForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const titleInput = document.getElementById("taskTitle");
    const title = titleInput.value.trim();
    if (!title) return;
    state.tasks.unshift({
      id: uid("tarefa"),
      title,
      assigneeId: document.getElementById("taskAssignee").value,
      points: Number(document.getElementById("taskPoints").value || 10),
      done: false, doneBy: null, completedAt: null,
      createdAt: nowIso(), example: false
    });
    titleInput.value = "";
    saveAndRender(`Tarefa “${title}” criada.`);
    titleInput.focus();
  });

  document.getElementById("noteForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const textarea = document.getElementById("noteText");
    const text = textarea.value.trim();
    if (!text) return;
    state.notes.unshift({
      id: uid("recado"), text, authorId: state.currentMemberId,
      createdAt: nowIso(), example: false
    });
    textarea.value = "";
    saveAndRender("Recado publicado no mural 📌");
  });

  document.getElementById("pollForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const question = document.getElementById("newPollQuestion").value.trim();
    const labels = document.getElementById("newPollOptions").value
      .split("\n").map((line) => line.trim()).filter(Boolean);
    const uniqueLabels = [...new Set(labels)];
    if (!question || uniqueLabels.length < 2) {
      showToast("Escreva a pergunta e pelo menos 2 opções diferentes.");
      return;
    }
    state.poll = {
      id: uid("votacao"), question, createdAt: nowIso(), example: false,
      options: uniqueLabels.map((label) => ({ id: uid("opcao"), label, voterIds: [] }))
    };
    event.target.reset();
    saveAndRender("Nova votação no ar! 🗳️");
  });

  document.getElementById("pointsForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const reasonInput = document.getElementById("pointsReason");
    const reason = reasonInput.value.trim();
    if (!reason) return;
    const points = Number(document.getElementById("pointsAmount").value || 10);
    state.pointsLog.unshift({
      id: uid("pontos"), memberId: state.currentMemberId, points,
      reason, taskId: null, createdAt: nowIso(), example: false
    });
    reasonInput.value = "";
    saveAndRender(`+${points} pontos para ${currentMember().name} ⭐`);
  });

  document.getElementById("rewardForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.getElementById("rewardTitle");
    const title = input.value.trim();
    if (!title) return;
    state.rewards.push({
      id: uid("premio"), title, redeemed: false, createdAt: nowIso(), example: false
    });
    input.value = "";
    saveAndRender("Recompensa adicionada 🎁");
  });

  document.getElementById("settingsForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const member = linkedMember();
    if (!member) {
      showToast("Entre e vincule seu perfil para alterar o seu nome.");
      render();
      return;
    }
    document.querySelectorAll("[data-member-name]").forEach((input) => {
      // Mesmo se alguém mexer no HTML, só o próprio nome pode mudar.
      if (input.dataset.memberName !== member.id) return;
      const name = input.value.trim();
      if (name) member.name = name;
    });
    saveAndRender("Seu nome foi salvo.");
  });

  document.getElementById("deleteExamples").addEventListener("click", deleteExamples);
  document.getElementById("deleteExamplesTop").addEventListener("click", deleteExamples);

  document.getElementById("resetAll").addEventListener("click", () => {
    const confirmed = window.confirm("Apagar compras, tarefas, recados, votação, pontos e recompensas? Se a sincronização estiver ativa, apaga para toda a família.");
    if (!confirmed) return;
    state = emptyStateKeepingMembers(state.members, state.currentMemberId);
    saveAndRender("Tudo apagado. Recomeçando do zero!");
  });
}

function registerServiceWorker() {
  const canRegister = "serviceWorker" in navigator &&
    (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
  if (!canRegister) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch((error) => {
      console.warn("Service worker não registrado.", error);
    });
  });
}

bindEvents();
render();
store.save(state);
sync.init();
registerServiceWorker();
