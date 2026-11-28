(() => {
  "use strict";

  const STORAGE_KEY = "secretSanta.v1";
  const MAX_PEOPLE = 60;
  const MAX_WISHLIST = 600;
  const WISHLIST_CODE_PREFIX = "SSW1.";
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isFile = location.protocol === "file:";
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(location.hostname);

  let state = loadState();
  let toastTimer = null;
  let storageWarned = false;

  // ---------- small helpers ----------
  function uid() {
    const bytes = crypto.getRandomValues(new Uint8Array(9));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  function initials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase() || "?";
  }

  function slug(name) {
    return String(name || "")
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "").slice(0, 40) || "billet";
  }

  function formatDate(iso) {
    try {
      return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(iso));
    } catch {
      return "";
    }
  }

  function displayName(person, index) {
    return person.name.trim() || `Personne ${index + 1}`;
  }

  function freshParticipant() {
    return { id: uid(), name: "", contact: "", wishlistCode: null };
  }

  function defaultState() {
    return {
      group: "Notre Père Noël secret",
      note: "",
      organizerId: null,
      participants: [freshParticipant(), freshParticipant(), freshParticipant()],
      exclusions: [],
      draw: null
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.participants) || !Array.isArray(data.exclusions)) {
        return defaultState();
      }
      const participants = data.participants
        .filter((p) => p && typeof p.id === "string")
        .map((p) => ({
          id: p.id,
          name: String(p.name || ""),
          contact: String(p.contact || ""),
          wishlistCode: typeof p.wishlistCode === "string" ? p.wishlistCode : null
        }));
      return {
        group: typeof data.group === "string" ? data.group : "Notre Père Noël secret",
        note: typeof data.note === "string" ? data.note : "",
        organizerId: typeof data.organizerId === "string" ? data.organizerId : null,
        participants: participants.length ? participants : defaultState().participants,
        exclusions: data.exclusions.filter((pair) =>
          Array.isArray(pair) && pair.length === 2 && pair.every((id) => typeof id === "string")
        ),
        draw: data.draw && Array.isArray(data.draw.tickets) ? data.draw : null
      };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      if (!storageWarned) {
        storageWarned = true;
        toast("Ce navigateur ne retiendra pas le tirage. Téléchargez les billets avant de le fermer.", "error", 7000);
      }
      return false;
    }
  }

  // ---------- setup rendering ----------
  function renderSetup() {
    $("#groupName").value = state.group;
    $("#groupNote").value = state.note;
    renderPeople();
    refreshDerivedUI();
  }

  function renderPeople() {
    const list = $("#peopleList");
    if (!state.participants.length) {
      list.innerHTML = `<p class="empty">Personne pour l'instant. Ajoutez au moins 3 personnes.</p>`;
      return;
    }
    list.innerHTML = state.participants.map((person, index) => `
      <div class="person-row" data-id="${escapeHtml(person.id)}">
        <span class="row-num" aria-hidden="true">${index + 1}</span>
        <div class="field">
          <label class="sr-only" for="name-${escapeHtml(person.id)}">Nom de la personne ${index + 1}</label>
          <input id="name-${escapeHtml(person.id)}" class="input" data-field="name" type="text"
            value="${escapeHtml(person.name)}" placeholder="Nom" maxlength="60"
            aria-label="Nom de la personne ${index + 1}"
            autocomplete="off" spellcheck="false">
        </div>
        <div class="field contact-field">
          <label class="sr-only" for="contact-${escapeHtml(person.id)}">Contact de la personne ${index + 1} (facultatif)</label>
          <input id="contact-${escapeHtml(person.id)}" class="input" data-field="contact" type="text"
            value="${escapeHtml(person.contact)}" placeholder="E-mail ou téléphone (facultatif)" maxlength="80"
            aria-label="Contact de la personne ${index + 1} (facultatif)"
            autocomplete="off" spellcheck="false">
        </div>
        <button type="button" class="icon-btn remove-person" data-remove="${escapeHtml(person.id)}"
          aria-label="Supprimer la personne ${index + 1}" title="Supprimer">
          <svg class="icon"><use href="#i-x"/></svg>
        </button>
      </div>
    `).join("");
  }

  function renderOrganizerSelect() {
    const select = $("#organizerSelect");
    const previous = state.organizerId || "";
    select.innerHTML = `<option value="">Je ne participe pas / ignorer</option>` + state.participants.map((person, index) =>
      `<option value="${escapeHtml(person.id)}">${escapeHtml(displayName(person, index))}</option>`
    ).join("");
    if (previous && state.participants.some((person) => person.id === previous)) {
      select.value = previous;
    } else {
      if (previous) state.organizerId = null;
      select.value = "";
    }
  }

  function renderExclusionSelects() {
    const first = $("#excludeA");
    const second = $("#excludeB");
    const previousFirst = first.value;
    const previousSecond = second.value;
    const ids = state.participants.map((person) => person.id);
    const options = state.participants.map((person, index) =>
      `<option value="${escapeHtml(person.id)}">${escapeHtml(displayName(person, index))}</option>`
    ).join("");
    first.innerHTML = options;
    second.innerHTML = options;
    first.value = ids.includes(previousFirst) ? previousFirst : (ids[0] || "");
    second.value = ids.includes(previousSecond) ? previousSecond : (ids.find((id) => id !== first.value) || ids[0] || "");
    if (first.value && first.value === second.value) {
      const other = ids.find((id) => id !== first.value);
      if (other) second.value = other;
    }
    const canPair = ids.length >= 2;
    first.disabled = !canPair;
    second.disabled = !canPair;
    $("#addExclusion").disabled = !canPair;
  }

  function renderExclusionChips() {
    const list = $("#exclusionList");
    const chips = state.exclusions.map((pair, pairIndex) => {
      const firstPerson = state.participants.find((person) => person.id === pair[0]);
      const secondPerson = state.participants.find((person) => person.id === pair[1]);
      if (!firstPerson || !secondPerson) return "";
      const firstIndex = state.participants.indexOf(firstPerson);
      const secondIndex = state.participants.indexOf(secondPerson);
      return `
        <span class="chip">
          ${escapeHtml(displayName(firstPerson, firstIndex))}
          <span class="chip-x" aria-hidden="true">↔</span>
          ${escapeHtml(displayName(secondPerson, secondIndex))}
          <button type="button" data-remove-exclusion="${pairIndex}" aria-label="Supprimer cette exclusion">×</button>
        </span>`;
    }).filter(Boolean);
    list.innerHTML = chips.length
      ? chips.join("")
      : `<p class="empty">Aucune exclusion — tout le monde peut tirer tout le monde.</p>`;
  }

  function refreshDerivedUI() {
    const named = state.participants.filter((person) => person.name.trim()).length;
    $("#peopleCount").textContent = state.participants.length
      ? `${named} sur ${state.participants.length} noms saisis`
      : "Aucune personne";
    $("#addPerson").disabled = state.participants.length >= MAX_PEOPLE;
    renderOrganizerSelect();
    renderExclusionSelects();
    renderExclusionChips();
    renderWishlistStatus();
    updateDrawAvailability();
  }

  function renderWishlistStatus() {
    const status = $("#wishlistStatus");
    const named = state.participants.filter((person) => person.name.trim());
    const received = named.filter((person) => person.wishlistCode !== null).length;
    const waiting = named.filter((person) => person.wishlistCode === null);
    $("#wishlistLinksBtn").disabled = named.length === 0;
    $("#wishlistImportBtn").disabled = named.length === 0;
    if (!named.length) {
      status.textContent = "Ajoutez d'abord des personnes, puis collectez les listes d'envies.";
      return;
    }
    if (!received) {
      status.textContent = "Aucune liste d'envies pour l'instant. Créez les liens et envoyez chacun le sien.";
      return;
    }
    if (!waiting.length) {
      status.textContent = `Les ${named.length} listes d'envies sont reçues. Elles seront scellées dans les billets lors du tirage.`;
      return;
    }
    const names = waiting.slice(0, 4).map((person) => person.name.trim()).join(", ");
    const extra = waiting.length > 4 ? ` et ${waiting.length - 4} autres` : "";
    status.textContent = `${received} sur ${named.length} listes d'envies reçues. En attente de ${names}${extra}.`;
  }

  function validateSetup() {
    const named = state.participants.filter((person) => person.name.trim());
    if (named.length < 3) {
      const remaining = 3 - named.length;
      return {
        ok: false,
        message: remaining === 3
          ? "Ajoutez au moins 3 personnes pour tirer."
          : `Ajoutez encore ${remaining} ${remaining === 1 ? "personne" : "personnes"} pour tirer.`
      };
    }
    const seen = new Set();
    for (const person of named) {
      const key = person.name.trim().toLowerCase();
      if (seen.has(key)) {
        return { ok: false, message: `Deux personnes portent le nom « ${person.name.trim()} ». Donnez à chacun un nom unique.` };
      }
      seen.add(key);
    }
    if (state.organizerId) {
      const me = state.participants.find((person) => person.id === state.organizerId);
      if (me && !me.name.trim()) {
        return { ok: false, message: "Ajoutez votre propre nom, ou laissez « Je ne participe pas / ignorer »." };
      }
    }
    if (!window.crypto || !window.crypto.subtle) {
      return { ok: false, message: "Ce navigateur ne peut pas sceller les liens. Ouvrez la page sur localhost, en https ou dans un navigateur récent." };
    }
    return { ok: true, message: "Prêt. Les appariements ne seront pas affichés sur cette page." };
  }

  function updateDrawAvailability() {
    const result = validateSetup();
    $("#drawBtn").disabled = !result.ok;
    const hint = $("#drawHint");
    hint.textContent = result.message;
    hint.classList.toggle("ready", result.ok);
  }

  // ---------- setup events ----------
  function bindSetupEvents() {
    $("#groupName").addEventListener("input", (event) => {
      state.group = event.target.value;
      saveState();
    });

    $("#groupNote").addEventListener("input", (event) => {
      state.note = event.target.value;
      saveState();
    });

    $("#peopleList").addEventListener("input", (event) => {
      const input = event.target.closest("input[data-field]");
      if (!input) return;
      const row = input.closest(".person-row");
      const person = state.participants.find((item) => item.id === row.dataset.id);
      if (!person) return;
      person[input.dataset.field] = input.value;
      saveState();
      refreshDerivedUI();
    });

    $("#peopleList").addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove]");
      if (!button) return;
      if (state.participants.length <= 1) {
        toast("Gardez au moins une personne.", "warning");
        return;
      }
      const id = button.dataset.remove;
      state.participants = state.participants.filter((person) => person.id !== id);
      state.exclusions = state.exclusions.filter((pair) => pair[0] !== id && pair[1] !== id);
      if (state.organizerId === id) state.organizerId = null;
      saveState();
      renderPeople();
      refreshDerivedUI();
    });

    $("#addPerson").addEventListener("click", () => {
      if (state.participants.length >= MAX_PEOPLE) return;
      const person = freshParticipant();
      state.participants.push(person);
      saveState();
      renderPeople();
      refreshDerivedUI();
      document.getElementById(`name-${person.id}`)?.focus();
    });

    $("#organizerSelect").addEventListener("change", (event) => {
      state.organizerId = event.target.value || null;
      saveState();
      updateDrawAvailability();
    });

    $("#excludeA").addEventListener("change", () => {
      const first = $("#excludeA");
      const second = $("#excludeB");
      if (first.value === second.value) {
        const other = state.participants.find((person) => person.id !== first.value);
        if (other) second.value = other.id;
      }
    });

    $("#addExclusion").addEventListener("click", () => {
      const first = $("#excludeA").value;
      const second = $("#excludeB").value;
      if (!first || !second || first === second) {
        toast("Choisissez deux personnes différentes.", "warning");
        return;
      }
      if (state.exclusions.some((pair) =>
        (pair[0] === first && pair[1] === second) || (pair[0] === second && pair[1] === first)
      )) {
        toast("Cette paire est déjà séparée.", "warning");
        return;
      }
      state.exclusions.push([first, second]);
      saveState();
      renderExclusionChips();
      updateDrawAvailability();
      toast("Paire ajoutée.");
    });

    $("#exclusionList").addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove-exclusion]");
      if (!button) return;
      state.exclusions.splice(Number(button.dataset.removeExclusion), 1);
      saveState();
      renderExclusionChips();
      updateDrawAvailability();
    });

    $("#drawBtn").addEventListener("click", openDrawDialog);
  }

  // ---------- draw algorithm ----------
  function randomInt(max) {
    if (max <= 0) return 0;
    const limit = Math.floor(0x100000000 / max) * max;
    const buffer = new Uint32Array(1);
    do {
      crypto.getRandomValues(buffer);
    } while (buffer[0] >= limit);
    return buffer[0] % max;
  }

  function shuffleInPlace(items) {
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  function randomPermutation(size) {
    const items = Array.from({ length: size }, (_, index) => index);
    return shuffleInPlace(items);
  }

  function isValidAssignment(assignment, size, forbidden) {
    if (!Array.isArray(assignment) || assignment.length !== size) return false;
    const seen = new Set();
    for (let giver = 0; giver < size; giver += 1) {
      const receiver = assignment[giver];
      if (!Number.isInteger(receiver) || receiver < 0 || receiver >= size) return false;
      if (seen.has(receiver) || forbidden[giver][receiver]) return false;
      seen.add(receiver);
    }
    for (let giver = 0; giver < size; giver += 1) {
      if (assignment[assignment[giver]] === giver) return false;
    }
    return true;
  }

  function solveAssignment(size, forbidden) {
    const assignment = new Int16Array(size).fill(-1);
    const used = new Uint8Array(size);
    let steps = 0;
    const stepLimit = 2000000;

    function search() {
      steps += 1;
      if (steps > stepLimit) {
        throw new Error("Ces règles sont trop complexes pour un tirage. Essayez de retirer une exclusion.");
      }
      let bestGiver = -1;
      let bestOptions = null;
      for (let giver = 0; giver < size; giver += 1) {
        if (assignment[giver] !== -1) continue;
        const options = [];
        for (let receiver = 0; receiver < size; receiver += 1) {
          if (used[receiver] || forbidden[giver][receiver]) continue;
          if (assignment[receiver] === giver) continue;
          options.push(receiver);
        }
        if (!options.length) return false;
        if (bestGiver === -1 || options.length < bestOptions.length) {
          bestGiver = giver;
          bestOptions = options;
        }
      }
      if (bestGiver === -1) return true;
      shuffleInPlace(bestOptions);
      for (const receiver of bestOptions) {
        assignment[bestGiver] = receiver;
        used[receiver] = 1;
        if (search()) return true;
        assignment[bestGiver] = -1;
        used[receiver] = 0;
      }
      return false;
    }

    return search() ? Array.from(assignment) : null;
  }

  function drawAssignments(size, exclusionPairs) {
    if (size < 3) throw new Error("Il faut au moins 3 personnes pour ce tirage.");
    const forbidden = Array.from({ length: size }, () => new Uint8Array(size));
    for (let i = 0; i < size; i += 1) forbidden[i][i] = 1;
    const cleanPairs = exclusionPairs.filter(([a, b]) =>
      Number.isInteger(a) && Number.isInteger(b) &&
      a >= 0 && b >= 0 && a < size && b < size && a !== b
    );
    for (const [a, b] of cleanPairs) {
      forbidden[a][b] = 1;
      forbidden[b][a] = 1;
    }

    if (size === 3 && cleanPairs.length) {
      throw new Error("Avec seulement 3 personnes, toute exclusion rend impossible un tirage sans échange croisé. Ajoutez une quatrième personne ou retirez l'exclusion.");
    }

    for (let giver = 0; giver < size; giver += 1) {
      let allowed = 0;
      for (let receiver = 0; receiver < size; receiver += 1) {
        if (!forbidden[giver][receiver]) allowed += 1;
      }
      if (!allowed) {
        throw new Error("Une personne n'a personne à tirer. Retirez une exclusion qui la concerne.");
      }
    }

    for (let attempt = 0; attempt < 5000; attempt += 1) {
      const candidate = randomPermutation(size);
      if (isValidAssignment(candidate, size, forbidden)) return candidate;
    }

    const solved = solveAssignment(size, forbidden);
    if (!solved) {
      throw new Error("Aucun tirage valide n'est possible avec ces exclusions. Retirez une paire ou ajoutez quelqu'un.");
    }
    if (!isValidAssignment(solved, size, forbidden)) {
      throw new Error("Le tirage n'a pas pu être vérifié. Réessayez.");
    }
    return solved;
  }

  // ---------- sealing ----------
  function bytesToB64url(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function b64urlToBytes(text) {
    let normalized = String(text).replace(/-/g, "+").replace(/_/g, "/");
    while (normalized.length % 4) normalized += "=";
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function sealPayload(payload) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("Ce navigateur ne peut pas sceller les liens. Ouvrez la page en https ou sur localhost.");
    }
    const keyBytes = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt"]);
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      encoder.encode(JSON.stringify(payload))
    ));
    const combined = new Uint8Array(32 + 12 + ciphertext.length);
    combined.set(keyBytes, 0);
    combined.set(iv, 32);
    combined.set(ciphertext, 44);
    return bytesToB64url(combined);
  }

  async function openPayload(token) {
    const combined = b64urlToBytes(token);
    if (combined.length < 45) throw new Error("Ce lien est incomplet.");
    const keyBytes = combined.slice(0, 32);
    const iv = combined.slice(32, 44);
    const ciphertext = combined.slice(44);
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    const data = JSON.parse(decoder.decode(plaintext));
    if (!data || data.v !== 1) throw new Error("Ce lien ne contient pas de données valides.");
    return data;
  }

  async function openAssignment(token) {
    const data = await openPayload(token);
    if ((data.kind && data.kind !== "assignment") || typeof data.giver !== "string" || typeof data.match !== "string") {
      throw new Error("Ce lien ne contient pas d'appariement valide.");
    }
    return data;
  }

  // ---------- wishlists ----------
  let wishlistLinkEntries = [];

  function wishlistLinkFor(token) {
    return `${location.href.split("#")[0]}#w=${token}`;
  }

  function extractWishlistCodes(text) {
    const source = String(text || "");
    const codes = [];
    const marker = WISHLIST_CODE_PREFIX;
    let index = source.indexOf(marker);
    while (index !== -1) {
      const next = source.indexOf(marker, index + marker.length);
      let chunk = source.slice(index + marker.length, next === -1 ? source.length : next);
      chunk = chunk.replace(/\s+/g, "").replace(/^[^A-Za-z0-9_-]+/, "");
      const match = chunk.match(/^[A-Za-z0-9_-]+/);
      if (match && match[0].length > 20) codes.push(match[0]);
      index = next;
    }
    if (!codes.length) {
      for (const part of source.split(/\s+/)) {
        const token = part.replace(/^SSW1\./, "").trim();
        if (token.length > 40 && /^[A-Za-z0-9_-]+$/.test(token)) codes.push(token);
      }
    }
    return Array.from(new Set(codes));
  }

  async function decodeWishlistCode(code) {
    const token = String(code || "").replace(/^SSW1\./, "");
    const data = await openPayload(token);
    if (data.kind !== "wishlist" || typeof data.participantId !== "string" || typeof data.wishlist !== "string") {
      throw new Error("Ce n'est pas un code de liste d'envies.");
    }
    return data;
  }

  async function openWishlistLinksDialog() {
    const named = state.participants.filter((person) => person.name.trim());
    if (!named.length) {
      toast("Ajoutez au moins une personne d'abord.", "warning");
      return;
    }
    const dialog = $("#wishlistLinksDialog");
    const list = $("#wishlistLinksList");
    const notice = $("#wishlistLinksNotice");
    const copyAll = $("#copyAllWishlistLinks");
    list.innerHTML = `<p class="empty">Création des liens…</p>`;
    copyAll.disabled = true;
    if (isFile || isLocal) {
      notice.hidden = false;
      notice.className = "notice";
      notice.innerHTML = `<strong>Ces liens ne fonctionnent que sur cet appareil.</strong> Hébergez d'abord la page en ligne pour que les participants puissent les ouvrir.`;
    } else {
      notice.hidden = true;
      notice.innerHTML = "";
    }
    if (!dialog.open) dialog.showModal();
    try {
      const group = state.group.trim() || "Père Noël secret";
      wishlistLinkEntries = await Promise.all(named.map(async (person) => {
        const token = await sealPayload({
          v: 1,
          kind: "wishlist-invite",
          participantId: person.id,
          name: person.name.trim(),
          group
        });
        return { name: person.name.trim(), url: wishlistLinkFor(token) };
      }));
      list.innerHTML = wishlistLinkEntries.map((entry, index) => `
        <div class="wishlist-link-row">
          <span class="wishlist-link-name" title="${escapeHtml(entry.name)}">${escapeHtml(entry.name)}</span>
          <input class="input" readonly value="${escapeHtml(entry.url)}" aria-label="Lien de la liste d'envies pour ${escapeHtml(entry.name)}">
          <button class="btn ghost small" type="button" data-copy-wishlist-link="${index}">Copier</button>
        </div>
      `).join("");
      copyAll.disabled = false;
    } catch (error) {
      console.error(error);
      list.innerHTML = `<p class="empty">Impossible de créer les liens. Rechargez la page.</p>`;
      toast("Impossible de créer les liens des listes d'envies.", "error", 6000);
    }
  }

  function openWishlistImportDialog() {
    const dialog = $("#wishlistImportDialog");
    $("#wishlistImportSummary").textContent = "";
    if (!dialog.open) dialog.showModal();
    setTimeout(() => $("#wishlistCodes").focus(), 0);
  }

  async function importWishlistCodes() {
    const button = $("#wishlistImportConfirm");
    const summary = $("#wishlistImportSummary");
    const codes = extractWishlistCodes($("#wishlistCodes").value);
    if (!codes.length) {
      summary.textContent = "Aucun code de liste d'envies trouvé. Collez un code commençant par SSW1.";
      toast("Aucun code de liste d'envies trouvé.", "warning");
      return;
    }
    button.disabled = true;
    button.textContent = "Importation…";
    try {
      const results = await Promise.all(codes.map(async (token) => {
        try {
          const data = await decodeWishlistCode(token);
          const person = state.participants.find((item) => item.id === data.participantId);
          if (!person) {
            return { ok: false, reason: "not-in-group", name: data.name || "Quelqu'un" };
          }
          person.wishlistCode = `${WISHLIST_CODE_PREFIX}${token}`;
          return { ok: true, person, empty: !data.wishlist.trim() };
        } catch {
          return { ok: false, reason: "invalid" };
        }
      }));
      const imported = results.filter((result) => result.ok);
      const failed = results.filter((result) => !result.ok);
      if (imported.length) {
        saveState();
        renderPeople();
        refreshDerivedUI();
      }
      const named = state.participants.filter((person) => person.name.trim());
      const waiting = named.filter((person) => person.wishlistCode === null);
      const parts = [];
      if (imported.length) {
        const emptyCount = imported.filter((result) => result.empty).length;
        parts.push(`${imported.length} code${imported.length === 1 ? "" : "s"} de liste d'envies importé${imported.length === 1 ? "" : "s"}${emptyCount ? ` (${emptyCount} sans liste)` : ""}.`);
      }
      if (failed.length) {
        const invalidCount = failed.filter((result) => result.reason === "invalid").length;
        const notInGroup = failed.filter((result) => result.reason === "not-in-group");
        if (invalidCount) parts.push(`${invalidCount} code${invalidCount === 1 ? "" : "s"} ${invalidCount === 1 ? "n'est" : "ne sont"} pas valide${invalidCount === 1 ? "" : "s"}.`);
        if (notInGroup.length) {
          parts.push(`${notInGroup.length} code${notInGroup.length === 1 ? "" : "s"} pour ${notInGroup.map((result) => result.name).join(", ")}, ${notInGroup.length === 1 ? "qui n'est" : "qui ne sont"} pas dans ce groupe.`);
        }
      }
      if (waiting.length) {
        const names = waiting.slice(0, 4).map((person) => person.name.trim()).join(", ");
        const extra = waiting.length > 4 ? ` et ${waiting.length - 4} autres` : "";
        parts.push(`Toujours en attente de ${names}${extra}.`);
      } else if (named.length) {
        parts.push("Toutes les listes d'envies sont reçues.");
      }
      summary.textContent = parts.join(" ");
      if (!failed.length) $("#wishlistCodes").value = "";
      toast(imported.length ? "Codes des listes d'envies importés." : "Aucun code n'a été importé.", imported.length ? "success" : "warning", 5000);
    } finally {
      button.disabled = false;
      button.textContent = "Importer les codes";
    }
  }

  function bindWishlistEvents() {
    $("#wishlistLinksBtn").addEventListener("click", openWishlistLinksDialog);
    $("#wishlistImportBtn").addEventListener("click", openWishlistImportDialog);
    $("#closeWishlistLinks").addEventListener("click", () => $("#wishlistLinksDialog").close());
    $("#wishlistImportCancel").addEventListener("click", () => $("#wishlistImportDialog").close());
    $("#wishlistImportConfirm").addEventListener("click", importWishlistCodes);
    $("#copyAllWishlistLinks").addEventListener("click", async () => {
      if (!wishlistLinkEntries.length) return;
      const text = wishlistLinkEntries.map((entry) => `${entry.name}: ${entry.url}`).join("\n\n");
      const copied = await copyText(text);
      toast(copied ? "Tous les liens des listes d'envies ont été copiés." : "Copiez les liens depuis les champs.", copied ? "success" : "warning");
    });
    $("#wishlistLinksList").addEventListener("click", async (event) => {
      const button = event.target.closest("[data-copy-wishlist-link]");
      if (!button) return;
      const entry = wishlistLinkEntries[Number(button.dataset.copyWishlistLink)];
      if (!entry) return;
      const copied = await copyText(entry.url);
      toast(copied ? `Lien de la liste d'envies pour ${entry.name} copié.` : "Copiez le lien depuis le champ.", copied ? "success" : "warning");
    });
  }

  // ---------- draw flow ----------
  function openDrawDialog() {
    const result = validateSetup();
    if (!result.ok) {
      toast(result.message, "warning");
      return;
    }
    const named = state.participants.filter((person) => person.name.trim());
    const count = named.length;
    const wishlistCount = named.filter((person) => person.wishlistCode !== null).length;
    const mine = state.organizerId
      ? state.participants.find((person) => person.id === state.organizerId)
      : null;
    $("#drawDialogText").innerHTML =
      `Vous tirez au sort <strong>${count} ${count === 1 ? "personne" : "personnes"}</strong>. Personne ne se tire lui-même, et personne ne tire la personne qui le tire. ` +
      `Les appariements seront scellés dans ${count} lien${count === 1 ? "" : "s"} privé${count === 1 ? "" : "s"} et ne seront jamais affichés ici.` +
      (wishlistCount
        ? ` ${wishlistCount === 1 ? "1 liste d'envies sera scellée" : `${wishlistCount} listes d'envies seront scellées`} dans les billets correspondants.`
        : "") +
      (mine && mine.name.trim()
        ? ` Votre lien sera mis en évidence pour que vous n'ouvriez que le vôtre.`
        : "");
    const dialog = $("#drawDialog");
    if (!dialog.open) dialog.showModal();
  }

  async function performDraw() {
    const drawButton = $("#drawBtn");
    const originalLabel = drawButton.innerHTML;
    drawButton.disabled = true;
    drawButton.textContent = "Tirage…";
    try {
      const people = state.participants
        .filter((person) => person.name.trim())
        .map((person) => ({
          id: person.id,
          name: person.name.trim(),
          contact: person.contact.trim(),
          wishlistCode: person.wishlistCode
        }));
      const wishlists = new Map();
      for (const person of people) {
        if (!person.wishlistCode) continue;
        try {
          const data = await decodeWishlistCode(person.wishlistCode);
          if (data.participantId !== person.id) throw new Error("Participant incorrect.");
          wishlists.set(person.id, data.wishlist.slice(0, MAX_WISHLIST));
        } catch (error) {
          console.error(error);
          throw new Error(`Impossible d'ouvrir le code de liste d'envies de ${person.name}. Importez-le à nouveau ou retirez-le avant le tirage.`);
        }
      }
      const indexById = new Map(people.map((person, index) => [person.id, index]));
      const pairs = state.exclusions
        .map(([a, b]) => [indexById.get(a), indexById.get(b)])
        .filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b));

      const assignments = drawAssignments(people.length, pairs);
      const group = state.group.trim() || "Père Noël secret";
      const note = state.note.trim();
      const drawnAt = new Date().toISOString();

      const tickets = await Promise.all(people.map(async (giver, index) => {
        const match = people[assignments[index]];
        const token = await sealPayload({
          v: 1,
          kind: "assignment",
          group,
          note,
          giver: giver.name,
          match: match.name,
          wishlist: wishlists.has(match.id) ? wishlists.get(match.id) : null,
          drawnAt
        });
        return {
          participantId: giver.id,
          name: giver.name,
          contact: giver.contact,
          token
        };
      }));

      state.draw = { createdAt: drawnAt, group, note, tickets };
      saveState();
      renderResults();
      showView("results");
      toast("Tirage terminé. Envoyez à chacun uniquement son propre lien.");
    } catch (error) {
      console.error(error);
      toast(error && error.message ? error.message : "Impossible de terminer le tirage.", "error", 7000);
    } finally {
      drawButton.innerHTML = originalLabel;
      updateDrawAvailability();
    }
  }

  // ---------- shared UI ----------
  function showView(name) {
    for (const viewId of ["setupView", "resultsView", "revealView", "wishlistView"]) {
      document.getElementById(viewId).hidden = viewId !== `${name}View`;
    }
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    const heading = document.querySelector(`#${name}View h1`);
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
  }

  function toast(message, type = "success", duration = 3600) {
    const element = $("#toast");
    element.textContent = message;
    element.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      element.className = "toast";
    }, duration);
  }

  function bindDialogEvents() {
    $("#drawCancel").addEventListener("click", () => $("#drawDialog").close());
    $("#drawConfirm").addEventListener("click", () => {
      $("#drawDialog").close();
      performDraw();
    });
    for (const dialog of $$("dialog")) {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
    }
  }

  // ---------- results ----------
  function ticketUrl(token) {
    return `${location.href.split("#")[0]}#t=${token}`;
  }

  function renderResults() {
    const draw = state.draw;
    if (!draw) {
      showView("setup");
      return;
    }
    $("#resultsGroup").textContent = draw.group || "Père Noël secret";
    $("#resultsMeta").textContent = `${draw.tickets.length} ${draw.tickets.length === 1 ? "personne" : "personnes"} · tirage du ${formatDate(draw.createdAt)}`;

    const mine = state.organizerId
      ? draw.tickets.find((ticket) => ticket.participantId === state.organizerId)
      : null;
    const mineIndex = mine ? draw.tickets.indexOf(mine) : -1;
    const yourLink = $("#yourLink");
    if (mine) {
      yourLink.hidden = false;
      yourLink.innerHTML = `
        <div class="your-link-icon"><svg class="icon"><use href="#i-gift"/></svg></div>
        <div>
          <p class="eyebrow">Votre propre appariement</p>
          <h2>${escapeHtml(mine.name)}, votre lien est prêt.</h2>
          <p>Ouvrez-le quand vous êtes seul. C'est le seul lien de cette page que vous pouvez ouvrir sans risque.</p>
        </div>
        <a class="btn primary" href="${escapeHtml(ticketUrl(mine.token))}" target="_blank" rel="noopener">Ouvrir mon enveloppe</a>
        <button class="btn ghost" type="button" data-copy-link="${mineIndex}"><svg class="icon"><use href="#i-copy"/></svg> Copier</button>
      `;
    } else {
      yourLink.hidden = true;
      yourLink.innerHTML = "";
    }

    const fileLike = isFile || isLocal;
    $("#ticketList").innerHTML = draw.tickets.map((ticket, index) => {
      const isMe = index === mineIndex;
      return `
        <div class="ticket-row ${isMe ? "is-me" : ""}">
          <div class="ticket-person">
            <span class="avatar">${escapeHtml(initials(ticket.name))}</span>
            <span class="ticket-person-text">
              <strong>${escapeHtml(ticket.name)} ${isMe ? `<span class="you-badge">Vous</span>` : ""}</strong>
              <span class="contact">${ticket.contact ? escapeHtml(ticket.contact) : "Aucun contact enregistré"}</span>
            </span>
          </div>
          <div class="ticket-actions">
            <button type="button" class="btn small ${fileLike ? "ghost" : "primary"}" data-copy-link="${index}">
              <svg class="icon"><use href="#i-link"/></svg> Copier le lien
            </button>
            <button type="button" class="btn small ${fileLike ? "primary" : "ghost"}" data-download-ticket="${index}">
              <svg class="icon"><use href="#i-download"/></svg> Billet
            </button>
          </div>
        </div>`;
    }).join("");

    renderShareNotice();
  }

  function renderShareNotice() {
    const notice = $("#shareNotice");
    $("#copyAllLinks").hidden = isFile || isLocal;
    if (isFile) {
      notice.className = "notice";
      notice.innerHTML = `<strong>Vous ouvrez ce fichier depuis votre appareil.</strong> La copie de lien ne fonctionne que sur cet appareil. Téléchargez le billet de chacun et envoyez-le-lui — ou hébergez la page en ligne et refaites le tirage pour partager les liens.`;
    } else if (isLocal) {
      notice.className = "notice";
      notice.innerHTML = `<strong>Cette page tourne sur localhost.</strong> Les liens ne fonctionnent que sur cet appareil. Téléchargez les billets, ou hébergez la page sur une URL publique et refaites le tirage.`;
    } else {
      notice.className = "notice success";
      notice.innerHTML = `<strong>Les liens sont prêts à être partagés.</strong> Chaque lien contient un appariement scellé. Envoyez-le en privé.`;
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall through to the legacy path.
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      if (copied) return true;
    } catch {
      // Fall through to the prompt.
    }
    window.prompt("Copiez ce lien privé :", text);
    return false;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function downloadTicket(ticket, index) {
    const filename = `${String(index + 1).padStart(2, "0")}-${slug(ticket.name)}.html`;
    downloadBlob(new Blob([buildTicketHtml(ticket)], { type: "text/html;charset=utf-8" }), filename);
    toast(`Billet pour ${ticket.name} téléchargé.`);
  }

  // ---------- tiny ZIP writer (stored, no compression) ----------
  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let value = n;
      for (let k = 0; k < 8; k += 1) {
        value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
      }
      table[n] = value >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
      crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function createZip(files) {
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
    const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const entries = files.map((file) => {
      const name = encoder.encode(file.name);
      const data = encoder.encode(file.data);
      return { name, data, crc: crc32(data) };
    });
    const localSize = entries.reduce((sum, entry) => sum + 30 + entry.name.length + entry.data.length, 0);
    const centralSize = entries.reduce((sum, entry) => sum + 46 + entry.name.length, 0);
    const output = new Uint8Array(localSize + centralSize + 22);
    const view = new DataView(output.buffer);
    let offset = 0;
    const localOffsets = [];

    for (const entry of entries) {
      localOffsets.push(offset);
      view.setUint32(offset, 0x04034b50, true); offset += 4;
      view.setUint16(offset, 20, true); offset += 2;
      view.setUint16(offset, 0x0800, true); offset += 2;
      view.setUint16(offset, 0, true); offset += 2;
      view.setUint16(offset, dosTime, true); offset += 2;
      view.setUint16(offset, dosDate, true); offset += 2;
      view.setUint32(offset, entry.crc, true); offset += 4;
      view.setUint32(offset, entry.data.length, true); offset += 4;
      view.setUint32(offset, entry.data.length, true); offset += 4;
      view.setUint16(offset, entry.name.length, true); offset += 2;
      view.setUint16(offset, 0, true); offset += 2;
      output.set(entry.name, offset); offset += entry.name.length;
      output.set(entry.data, offset); offset += entry.data.length;
    }

    const centralStart = offset;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      view.setUint32(offset, 0x02014b50, true); offset += 4;
      view.setUint16(offset, 20, true); offset += 2;
      view.setUint16(offset, 20, true); offset += 2;
      view.setUint16(offset, 0x0800, true); offset += 2;
      view.setUint16(offset, 0, true); offset += 2;
      view.setUint16(offset, dosTime, true); offset += 2;
      view.setUint16(offset, dosDate, true); offset += 2;
      view.setUint32(offset, entry.crc, true); offset += 4;
      view.setUint32(offset, entry.data.length, true); offset += 4;
      view.setUint32(offset, entry.data.length, true); offset += 4;
      view.setUint16(offset, entry.name.length, true); offset += 2;
      view.setUint16(offset, 0, true); offset += 2;
      view.setUint16(offset, 0, true); offset += 2;
      view.setUint16(offset, 0, true); offset += 2;
      view.setUint16(offset, 0, true); offset += 2;
      view.setUint32(offset, 0, true); offset += 4;
      view.setUint32(offset, localOffsets[i], true); offset += 4;
      output.set(entry.name, offset); offset += entry.name.length;
    }
    const centralEnd = offset;

    view.setUint32(offset, 0x06054b50, true); offset += 4;
    view.setUint16(offset, 0, true); offset += 2;
    view.setUint16(offset, 0, true); offset += 2;
    view.setUint16(offset, entries.length, true); offset += 2;
    view.setUint16(offset, entries.length, true); offset += 2;
    view.setUint32(offset, centralEnd - centralStart, true); offset += 4;
    view.setUint32(offset, centralStart, true); offset += 4;
    view.setUint16(offset, 0, true); offset += 2;

    return new Blob([output], { type: "application/zip" });
  }

  function downloadAllTickets() {
    const draw = state.draw;
    if (!draw) return;
    const files = draw.tickets.map((ticket, index) => ({
      name: `${String(index + 1).padStart(2, "0")}-${slug(ticket.name)}.html`,
      data: buildTicketHtml(ticket)
    }));
    const roster = draw.tickets.map((ticket, index) =>
      `${String(index + 1).padStart(2, "0")}-${slug(ticket.name)}.html - ${ticket.name}${ticket.contact ? ` (${ticket.contact})` : ""}`
    ).join("\r\n");
    const readme =
      `BILLETS PÈRE NOËL SECRET - PRIVÉ\r\n\r\n` +
      `Chaque fichier est le billet privé d'une personne. Ouvrir un billet révèle son appariement.\r\n` +
      `Les listes d'envies, lorsqu'elles sont fournies, sont scellées dans le billet correspondant.\r\n\r\n` +
      `N'envoyez PAS ce ZIP au groupe. Envoyez à chacun uniquement son propre fichier.\r\n` +
      `N'ouvrez pas les billets qui ne sont pas les vôtres.\r\n\r\nFichiers :\r\n${roster}\r\n`;
    files.unshift({ name: "LISEZ-MOI.txt", data: readme });
    downloadBlob(createZip(files), `pere-noel-secret-billets-${slug(draw.group)}.zip`);
    toast("ZIP téléchargé. Envoyez chaque billet séparément — pas le ZIP entier.", "warning", 7000);
  }

  function bindResultEvents() {
    $("#resultsView").addEventListener("click", async (event) => {
      const copyButton = event.target.closest("[data-copy-link]");
      if (copyButton) {
        const ticket = state.draw && state.draw.tickets[Number(copyButton.dataset.copyLink)];
        if (!ticket) return;
        const copied = await copyText(ticketUrl(ticket.token));
        toast(copied ? "Lien privé copié." : "Copiez le lien depuis le champ.", copied ? "success" : "warning");
        return;
      }
      const downloadButton = event.target.closest("[data-download-ticket]");
      if (downloadButton) {
        const index = Number(downloadButton.dataset.downloadTicket);
        const ticket = state.draw && state.draw.tickets[index];
        if (ticket) downloadTicket(ticket, index);
      }
    });

    $("#copyAllLinks").addEventListener("click", async () => {
      if (!state.draw) return;
      const text = state.draw.tickets
        .map((ticket) => `${ticket.name}: ${ticketUrl(ticket.token)}`)
        .join("\n\n");
      const copied = await copyText(text);
      toast(copied ? "Tous les liens privés ont été copiés." : "Copiez les liens depuis le champ.", copied ? "success" : "warning");
    });

    $("#downloadAll").addEventListener("click", downloadAllTickets);
    $("#newDraw").addEventListener("click", () => {
      const dialog = $("#resetDialog");
      if (!dialog.open) dialog.showModal();
    });
    $("#resetCancel").addEventListener("click", () => $("#resetDialog").close());
    $("#resetConfirm").addEventListener("click", () => {
      $("#resetDialog").close();
      state.draw = null;
      saveState();
      renderSetup();
      showView("setup");
      toast("Tirage effacé. Vous pouvez en préparer un nouveau.");
    });
  }

  // ---------- standalone ticket page ----------
  const ENVELOPE_SVG = `
    <svg viewBox="0 0 220 150" role="img" aria-label="Enveloppe scellée">
      <rect x="14" y="22" width="192" height="116" rx="14" fill="#f6efe3" stroke="#d8c7a8" stroke-width="2"/>
      <path d="M14 36 110 98l96-62" fill="none" stroke="#d8c7a8" stroke-width="2"/>
      <path d="M14 126l68-44M206 126l-68-44" fill="none" stroke="#e6ddcd" stroke-width="2"/>
      <circle cx="110" cy="98" r="24" fill="#c53b45"/>
      <circle cx="110" cy="98" r="18" fill="none" stroke="#a52a34" stroke-width="2"/>
      <path d="m104 98 4 4 8-9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;

  const TICKET_CSS = `
    :root { --ink:#17231d; --muted:#5d6b63; --paper:#fffdf8; --cream:#f6efe3; --red:#c53b45; --gold:#d8a84e; --line:#e6ddcd; }
    * { box-sizing:border-box; }
    [hidden] { display:none !important; }
    body {
      margin:0; min-height:100vh; display:grid; place-items:center; padding:24px;
      font-family:"Segoe UI",system-ui,-apple-system,sans-serif; color:var(--ink);
      background:radial-gradient(900px 600px at 15% 0%, rgba(216,168,78,.2), transparent 60%),
        radial-gradient(800px 600px at 100% 100%, rgba(197,59,69,.18), transparent 60%),
        linear-gradient(160deg,#08251c,#0b2e23 50%,#123f30);
      -webkit-font-smoothing:antialiased;
    }
    .ticket-shell { width:min(520px,100%); text-align:center; }
    .ticket-brand { display:inline-flex; align-items:center; gap:8px; margin-bottom:18px; color:#f3e4c5; font-size:11px; font-weight:700; letter-spacing:.16em; text-transform:uppercase; }
    .ticket-brand svg { width:22px; height:22px; padding:5px; border-radius:50%; background:var(--gold); color:#071f18; fill:none; stroke:currentColor; stroke-width:2; }
    .card { padding:clamp(26px,7vw,46px); border-radius:30px; background:var(--paper); box-shadow:0 30px 80px rgba(0,0,0,.3); }
    .env { width:min(220px,68%); margin:0 auto 18px; filter:drop-shadow(0 14px 22px rgba(11,46,35,.15)); animation:hover 4s ease-in-out infinite; }
    .env svg { display:block; width:100%; height:auto; }
    @keyframes hover { 0%,100% { transform:translateY(0) rotate(-1deg); } 50% { transform:translateY(-7px) rotate(1deg); } }
    .eyebrow { margin:0 0 8px; color:var(--red); font-size:.7rem; font-weight:800; letter-spacing:.15em; text-transform:uppercase; }
    h1 { margin:6px 0 12px; font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif; font-size:clamp(1.8rem,6vw,2.5rem); line-height:1.1; letter-spacing:-.02em; }
    .lede { max-width:40ch; margin:0 auto 24px; color:var(--muted); font-size:.97rem; line-height:1.6; }
    .lede strong { color:var(--ink); }
    .btn {
      display:inline-flex; align-items:center; justify-content:center; gap:8px; width:100%;
      padding:15px 22px; border:1px solid transparent; border-radius:999px;
      background:var(--red); color:#fff; font:inherit; font-size:1rem; font-weight:700; cursor:pointer;
      box-shadow:0 10px 24px rgba(197,59,69,.28);
    }
    .btn:hover { background:#a52a34; }
    .btn:disabled { opacity:.6; cursor:wait; }
    .ghost { background:transparent; border-color:var(--line); color:#3a4a40; box-shadow:none; }
    .ghost:hover { background:var(--cream); }
    .fine { margin:16px 0 0; color:#8e8677; font-size:.75rem; line-height:1.5; }
    .tag { display:inline-block; margin-bottom:12px; padding:5px 11px; border-radius:999px; background:var(--cream); color:#6f6452; font-size:.72rem; font-weight:700; }
    .match { margin:2px 0 4px; color:var(--red); font-size:clamp(2.7rem,10vw,4.4rem); animation:pop .55s cubic-bezier(.2,1.4,.4,1) both; }
    @keyframes pop { from { opacity:0; transform:scale(.8); } to { opacity:1; transform:scale(1); } }
    .badge { display:grid; place-items:center; width:58px; height:58px; margin:0 auto 14px; border-radius:50%; background:var(--cream); color:var(--red); }
    .badge svg { width:26px; height:26px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
    .note { margin:6px auto 22px; padding:14px 17px; border:1px solid var(--line); border-radius:15px; background:#fbf6ec; text-align:left; }
    .note span { display:block; margin-bottom:5px; color:var(--red); font-size:.66rem; font-weight:800; letter-spacing:.14em; text-transform:uppercase; }
    .note p { margin:0; color:#4b5a51; font-size:.87rem; line-height:1.55; white-space:pre-wrap; overflow-wrap:anywhere; }
    .note.wishlist { border-color:#e7d3a8; background:#fff8e8; }
    .note.wishlist span { color:#8a6418; }
    .error { padding:8px 0; color:var(--red); font-weight:600; line-height:1.5; }
    .confetti { position:fixed; inset:0; overflow:hidden; pointer-events:none; }
    .confetti i { position:absolute; top:-14px; border-radius:2px; animation:fall var(--d) cubic-bezier(.2,.6,.4,1) var(--delay) forwards; }
    @keyframes fall { to { transform:translateY(110vh) rotate(720deg); opacity:.85; } }
    .noscript { padding:12px; border-radius:12px; background:#4a1820; color:#fff; font-size:.85rem; }
    @media (prefers-reduced-motion:reduce) { *,*::before,*::after { animation-duration:.001ms !important; animation-iteration-count:1 !important; } }
  `;

  function buildTicketHtml(ticket) {
    return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#0b2e23">
<title>Votre billet Père Noël secret</title>
<style>${TICKET_CSS}</style>
</head>
<body>
<div class="ticket-shell">
  <div class="ticket-brand">
    <svg viewBox="0 0 24 24"><path d="M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7ZM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7Z"/></svg>
    Secret Santa
  </div>
  <main id="ready" class="card">
    <div class="env">${ENVELOPE_SVG}</div>
    <p class="eyebrow">Un appariement privé</p>
    <h1>Cette enveloppe est pour ${escapeHtml(ticket.name)}.</h1>
    <p class="lede">Ouvrez-la lorsque vous êtes seul. Vérifiez que personne ne regarde par-dessus votre épaule.</p>
    <button id="openBtn" class="btn" type="button">Ouvrir mon enveloppe</button>
    <p class="fine">Si vous n'êtes pas ${escapeHtml(ticket.name)}, fermez cette page et prévenez cette personne. Ce billet nécessite JavaScript — ouvrez-le dans Chrome, Edge, Firefox ou Safari.</p>
  </main>
  <main id="revealed" class="card" hidden>
    <div class="badge">
      <svg viewBox="0 0 24 24"><path d="M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7ZM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7Z"/></svg>
    </div>
    <span id="groupTag" class="tag" hidden></span>
    <p class="eyebrow">Votre appariement Père Noël secret</p>
    <h1 id="matchName" class="match"></h1>
    <p class="lede">Vous offrez un cadeau à <strong id="matchName2"></strong>.</p>
    <div id="noteBox" class="note" hidden><span>De la part de l'organisateur</span><p id="noteText"></p></div>
    <div id="wishlistBox" class="note wishlist" hidden><span>Liste d'envies de <span id="wishlistName"></span></span><p id="wishlistText"></p></div>
    <p id="noWishlist" class="fine" hidden>Aucune liste d'envies n'a été ajoutée.</p>
    <button id="hideBtn" class="btn ghost" type="button">Masquer à nouveau</button>
    <p class="fine">Faites une capture ou notez-le quelque part en privé. Ce billet est privé — ne le transmettez pas.</p>
  </main>
</div>
<div id="confetti" class="confetti"></div>
<noscript><div class="noscript">Ce billet nécessite JavaScript. Enregistrez le fichier et ouvrez-le dans un navigateur.</div></noscript>
<script>
(function () {
  "use strict";
  var TOKEN = ${JSON.stringify(ticket.token)};
  function b64urlToBytes(text) {
    var normalized = String(text).replace(/-/g, "+").replace(/_/g, "/");
    while (normalized.length % 4) normalized += "=";
    var binary = atob(normalized);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  async function openTicket() {
    var combined = b64urlToBytes(TOKEN);
    if (combined.length < 45) throw new Error("incomplete");
    var key = await crypto.subtle.importKey("raw", combined.slice(0, 32), { name: "AES-GCM" }, false, ["decrypt"]);
    var plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: combined.slice(32, 44) }, key, combined.slice(44));
    var data = JSON.parse(new TextDecoder().decode(plain));
    if (!data || data.v !== 1 || typeof data.match !== "string" || typeof data.giver !== "string") throw new Error("invalid");
    return data;
  }
  function burst() {
    var box = document.getElementById("confetti");
    var colors = ["#d8a84e", "#c53b45", "#f6efe3", "#2f7d5e", "#e7c27a"];
    for (var i = 0; i < 42; i++) {
      var piece = document.createElement("i");
      piece.style.left = (Math.random() * 100) + "%";
      piece.style.background = colors[i % colors.length];
      piece.style.width = (6 + Math.random() * 8) + "px";
      piece.style.height = (10 + Math.random() * 12) + "px";
      piece.style.setProperty("--delay", (Math.random() * .4) + "s");
      piece.style.setProperty("--d", (1.8 + Math.random() * 1.5) + "s");
      box.appendChild(piece);
    }
  }
  document.getElementById("openBtn").addEventListener("click", async function () {
    var button = this;
    button.disabled = true;
    button.textContent = "Ouverture…";
    try {
      var data = await openTicket();
      document.getElementById("ready").hidden = true;
      document.getElementById("revealed").hidden = false;
      document.getElementById("matchName").textContent = data.match;
      document.getElementById("matchName2").textContent = data.match;
      if (data.group) {
        document.getElementById("groupTag").textContent = data.group;
        document.getElementById("groupTag").hidden = false;
      }
      if (data.note) {
        document.getElementById("noteText").textContent = data.note;
        document.getElementById("noteBox").hidden = false;
      }
      if (typeof data.wishlist === "string" && data.wishlist.trim()) {
        document.getElementById("wishlistText").textContent = data.wishlist;
        document.getElementById("wishlistName").textContent = data.match;
        document.getElementById("wishlistBox").hidden = false;
      } else {
        document.getElementById("noWishlist").hidden = false;
      }
      burst();
    } catch (error) {
      document.getElementById("ready").innerHTML = '<p class="eyebrow">Un appariement privé</p><h1>Ce billet n’est pas valide.</h1><p class="lede">Il est peut-être incomplet ou a été mal copié. Demandez à l’organisateur de le renvoyer.</p>';
    }
  });
  document.getElementById("hideBtn").addEventListener("click", function () { location.reload(); });
})();
</script>
</body>
</html>`;
  }

  // ---------- reveal view ----------
  function getRouteFromHash() {
    const hash = location.hash || "";
    if (hash.startsWith("#t=")) return { type: "assignment", token: hash.slice(3) };
    if (hash.startsWith("#w=")) return { type: "wishlist", token: hash.slice(3) };
    return null;
  }

  function openGenerator() {
    history.replaceState(null, "", location.pathname + location.search);
    renderSetup();
    if (state.draw) {
      renderResults();
      showView("results");
    } else {
      showView("setup");
    }
  }

  function firstName(name) {
    return String(name || "").trim().split(/\s+/)[0] || "vous";
  }

  async function initReveal(token) {
    showView("reveal");
    const stage = $("#revealStage");
    stage.innerHTML = `<div class="reveal-card loading-card"><div class="spinner"></div><p>Ouverture de votre enveloppe…</p></div>`;
    try {
      const data = await openAssignment(token);
      renderRevealReady(data, token);
    } catch (error) {
      console.warn("Lien de billet invalide :", error);
      renderRevealError();
    }
  }

  function renderRevealReady(data, token) {
    const stage = $("#revealStage");
    stage.innerHTML = `
      <div class="reveal-card">
        <div class="envelope-art">${ENVELOPE_SVG}</div>
        <p class="eyebrow">Un appariement privé Père Noël secret</p>
        <h1>Prêt à ouvrir, <span class="accent">${escapeHtml(firstName(data.giver))}</span> ?</h1>
        <p class="reveal-lede">Cette enveloppe est pour <strong>${escapeHtml(data.giver)}</strong>. Vérifiez que personne ne regarde par-dessus votre épaule.</p>
        <button id="openEnvelope" class="btn primary large" type="button">Ouvrir mon enveloppe <svg class="icon"><use href="#i-arrow"/></svg></button>
        <p class="fine"><svg class="icon"><use href="#i-lock"/></svg> Ce lien est privé. Ne le transmettez pas.</p>
      </div>`;
    $("#openEnvelope").addEventListener("click", () => revealMatch(data, token));
  }

  function revealMatch(data, token) {
    const stage = $("#revealStage");
    stage.innerHTML = `
      <div class="reveal-card revealed">
        <div class="reveal-badge"><svg class="icon"><use href="#i-gift"/></svg></div>
        <span class="group-tag">${escapeHtml(data.group || "Père Noël secret")}</span>
        <p class="eyebrow">Votre appariement Père Noël secret</p>
        <h1 class="match-name">${escapeHtml(data.match)}</h1>
        <p class="reveal-lede">Vous offrez un cadeau à <strong>${escapeHtml(data.match)}</strong>.</p>
        ${data.note ? `<div class="note-box"><span class="note-label">De la part de l'organisateur</span><p>${escapeHtml(data.note)}</p></div>` : ""}
        ${typeof data.wishlist === "string" && data.wishlist.trim()
          ? `<div class="note-box wishlist-box"><span class="note-label">Liste d'envies de ${escapeHtml(data.match)}</span><p>${escapeHtml(data.wishlist)}</p></div>`
          : `<p class="fine wishlist-empty">Aucune liste d'envies n'a été ajoutée.</p>`}
        <div class="reveal-actions">
          <button id="hideMatch" class="btn ghost" type="button">Masquer à nouveau</button>
        </div>
        <p class="fine">Faites une capture ou notez-le quelque part en privé.</p>
      </div>`;
    $("#hideMatch").addEventListener("click", () => initReveal(token));
    burstConfetti();
  }

  function renderRevealError() {
    const stage = $("#revealStage");
    stage.innerHTML = `
      <div class="reveal-card error-card">
        <div class="error-icon">!</div>
        <h1>Ce lien n'est pas valide.</h1>
        <p class="reveal-lede">Il est peut-être incomplet ou a été mal copié. Demandez à l'organisateur de le renvoyer.</p>
        <button id="clearLink" class="btn ghost" type="button">Ouvrir le générateur</button>
      </div>`;
    $("#clearLink").addEventListener("click", openGenerator);
  }

  // ---------- wishlist form ----------
  async function initWishlistForm(token) {
    showView("wishlist");
    const stage = $("#wishlistStage");
    stage.innerHTML = `<div class="reveal-card loading-card"><div class="spinner"></div><p>Ouverture de votre liste d'envies…</p></div>`;
    try {
      const data = await openPayload(token);
      if (data.kind !== "wishlist-invite" || typeof data.participantId !== "string" || typeof data.name !== "string") {
        throw new Error("Ce n'est pas un lien de liste d'envies.");
      }
      renderWishlistForm(data, token);
    } catch (error) {
      console.warn("Lien de liste d'envies invalide :", error);
      renderWishlistError();
    }
  }

  function renderWishlistForm(data, token, currentWishlist = "") {
    const stage = $("#wishlistStage");
    stage.innerHTML = `
      <div class="reveal-card wishlist-card">
        <div class="reveal-badge"><svg class="icon"><use href="#i-gift"/></svg></div>
        <span class="group-tag">${escapeHtml(data.group || "Père Noël secret")}</span>
        <p class="eyebrow">Votre liste d'envies</p>
        <h1>Bonjour ${escapeHtml(firstName(data.name))}.</h1>
        <p class="reveal-lede">Ajoutez quelques idées pour le Père Noël secret de <strong>${escapeHtml(data.name)}</strong>. Seule la personne qui vous tirera les verra.</p>
        <label class="label wishlist-label" for="wishlistText">Votre liste d'envies <span class="optional">facultatif</span>
          <textarea id="wishlistText" class="input textarea" rows="6" maxlength="${MAX_WISHLIST}" placeholder="Tailles, couleurs, livres, loisirs ou un lien vers une liste…">${escapeHtml(currentWishlist)}</textarea>
        </label>
        <p class="hint wishlist-count"><span id="wishlistCount">${currentWishlist.length}</span> / ${MAX_WISHLIST}</p>
        <button id="makeWishlistCode" class="btn primary large" type="button">Créer mon code privé</button>
        <p class="fine">Vous enverrez le code à l'organisateur. Rien n'est envoyé automatiquement.</p>
      </div>`;
    const textarea = $("#wishlistText");
    const count = $("#wishlistCount");
    const updateCount = () => {
      count.textContent = String(textarea.value.length);
    };
    textarea.addEventListener("input", updateCount);
    updateCount();
    $("#makeWishlistCode").addEventListener("click", async () => {
      const button = $("#makeWishlistCode");
      button.disabled = true;
      button.textContent = "Scellage…";
      try {
        const wishlist = textarea.value.trim();
        const code = await sealPayload({
          v: 1,
          kind: "wishlist",
          participantId: data.participantId,
          name: data.name,
          group: data.group || "",
          wishlist
        });
        renderWishlistCode(data, token, wishlist, `${WISHLIST_CODE_PREFIX}${code}`);
      } catch (error) {
        console.error(error);
        button.disabled = false;
        button.textContent = "Créer mon code privé";
        toast("Impossible de créer le code. Réessayez.", "error", 6000);
      }
    });
  }

  function renderWishlistCode(data, inviteToken, wishlist, code) {
    const stage = $("#wishlistStage");
    stage.innerHTML = `
      <div class="reveal-card wishlist-card">
        <div class="reveal-badge success"><svg class="icon"><use href="#i-check"/></svg></div>
        <p class="eyebrow">Votre code est prêt</p>
        <h1>Envoyez ceci à l'organisateur.</h1>
        <p class="reveal-lede">${wishlist ? "Votre liste d'envies est scellée dans ce code." : "Vous n'avez pas ajouté de liste, mais ce code indique à l'organisateur que vous avez terminé."} L'organisateur l'importera avant le tirage.</p>
        <label class="label" for="wishlistCode">Votre code de liste d'envies
          <textarea id="wishlistCode" class="input textarea code-box" rows="5" readonly>${escapeHtml(code)}</textarea>
        </label>
        <div class="reveal-actions">
          <button id="copyWishlistCode" class="btn primary" type="button">Copier le code</button>
          <button id="downloadWishlistCode" class="btn ghost" type="button">Télécharger .txt</button>
          <button id="editWishlist" class="btn ghost" type="button">Modifier la liste</button>
        </div>
        <p class="fine">Envoyez-le en privé — toute personne ayant le code peut lire la liste.</p>
      </div>`;
    $("#copyWishlistCode").addEventListener("click", async () => {
      const copied = await copyText(code);
      toast(copied ? "Code de la liste d'envies copié." : "Copiez le code depuis le champ.", copied ? "success" : "warning");
    });
    $("#downloadWishlistCode").addEventListener("click", () => {
      downloadBlob(new Blob([code], { type: "text/plain;charset=utf-8" }), `liste-envies-${slug(data.name)}.txt`);
      toast("Code de la liste d'envies téléchargé.");
    });
    $("#editWishlist").addEventListener("click", () => renderWishlistForm(data, inviteToken, wishlist));
  }

  function renderWishlistError() {
    const stage = $("#wishlistStage");
    stage.innerHTML = `
      <div class="reveal-card error-card">
        <div class="error-icon">!</div>
        <h1>Ce lien de liste d'envies n'est pas valide.</h1>
        <p class="reveal-lede">Il est peut-être incomplet ou a été mal copié. Demandez à l'organisateur de le renvoyer.</p>
        <button id="clearWishlistLink" class="btn ghost" type="button">Ouvrir le générateur</button>
      </div>`;
    $("#clearWishlistLink").addEventListener("click", openGenerator);
  }

  function burstConfetti() {
    if (reduceMotion) return;
    const box = $("#confetti");
    const colors = ["#d8a84e", "#c53b45", "#f6efe3", "#2f7d5e", "#e7c27a"];
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 52; i += 1) {
      const piece = document.createElement("i");
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.width = `${6 + Math.random() * 8}px`;
      piece.style.height = `${10 + Math.random() * 12}px`;
      piece.style.setProperty("--delay", `${Math.random() * 0.4}s`);
      piece.style.setProperty("--duration", `${1.8 + Math.random() * 1.5}s`);
      fragment.appendChild(piece);
    }
    box.replaceChildren(fragment);
    setTimeout(() => box.replaceChildren(), 4200);
  }

  // ---------- boot ----------
  function init() {
    bindSetupEvents();
    bindDialogEvents();
    bindResultEvents();
    bindWishlistEvents();

    const route = getRouteFromHash();
    if (route && route.type === "assignment") {
      initReveal(route.token);
      return;
    }
    if (route && route.type === "wishlist") {
      initWishlistForm(route.token);
      return;
    }

    renderSetup();
    if (state.draw) {
      renderResults();
      showView("results");
    } else {
      showView("setup");
    }
  }

  init();
})();
