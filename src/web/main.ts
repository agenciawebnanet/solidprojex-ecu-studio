import { buildDemoBinary, type DemoKind } from "../dev/demoBinary.ts";
import { isEcuError } from "../errors.ts";
import type { LogEntry } from "../log/logger.ts";
import type { MapDef, MapTable } from "../maps/types.ts";
import type { SessionState } from "../session/types.ts";
import { hexDump } from "../bin/hex.ts";
import { renderSurfaceSvg } from "../ui/graph3d.ts";
import {
  baseName,
  downloadBytes,
  downloadText,
  escapeHtml,
  formatBytes,
  formatHex,
  formatTime,
  qs,
  qsa,
  toast,
} from "./dom.ts";
import {
  WebSession,
  type WebSaveBundle,
  type WebValidationReport,
} from "./session.ts";
import {
  deleteProject,
  getProject,
  isStorageAvailable,
  listProjects,
  saveProject,
  type StoredProject,
} from "./storage.ts";

type ViewMode = "table" | "surface";
type UndoEntry = { mapId: string; row: number; col: number; previous: number };

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const session = new WebSession();
let activeMapId: string | null = null;
let viewMode: ViewMode = "table";
let undoStack: UndoEntry[] = [];
let lastBundle: WebSaveBundle | null = null;
let currentProjectId: string | null = null;
let recents: StoredProject[] = [];
let recentsLoaded = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const originalTables = new Map<string, number[][]>();

const els = {
  welcome: qs<HTMLElement>("#welcome"),
  workspace: qs<HTMLElement>("#workspace"),
  sidebar: qs<HTMLElement>("#sidebar"),
  mapHeader: qs<HTMLElement>("#mapHeader"),
  mapContent: qs<HTMLElement>("#mapContent"),
  logList: qs<HTMLElement>("#logList"),
  logCount: qs<HTMLElement>("#logCount"),
  stateBadge: qs<HTMLElement>("#stateBadge"),
  fileLabel: qs<HTMLElement>("#fileLabel"),
  fileInput: qs<HTMLInputElement>("#fileInput"),
  dropOverlay: qs<HTMLElement>("#dropOverlay"),
  demoDialog: qs<HTMLDialogElement>("#demoDialog"),
  helpDialog: qs<HTMLDialogElement>("#helpDialog"),
  installBtn: qs<HTMLButtonElement>("#installBtn"),
  offlineBadge: qs<HTMLElement>("#offlineBadge"),
  menuBtn: qs<HTMLButtonElement>("#menuBtn"),
  sidebarBackdrop: qs<HTMLElement>("#sidebarBackdrop"),
};

function init(): void {
  bindEvents();
  setupInstall();
  renderAll();
  void refreshRecents();
  updateOnlineStatus();
  registerServiceWorker();

  for (const dialog of [els.demoDialog, els.helpDialog]) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
}

function bindEvents(): void {
  document.addEventListener("click", onClick);
  els.fileInput.addEventListener("change", () => {
    const file = els.fileInput.files?.[0];
    if (file) void handleFile(file);
    els.fileInput.value = "";
  });

  els.mapContent.addEventListener("change", onCellChange);
  els.mapContent.addEventListener("keydown", onCellKeydown);
  els.mapContent.addEventListener("focusin", (event) => {
    const input = (event.target as HTMLElement | null)?.closest<HTMLInputElement>(
      "input.cell-input",
    );
    input?.select();
  });

  window.addEventListener("online", updateOnlineStatus);
  window.addEventListener("offline", updateOnlineStatus);
  window.addEventListener("beforeunload", (event) => {
    if (session.state === "EDITED" || session.hasDirtyTables()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  let dragDepth = 0;
  window.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    dragDepth += 1;
    els.dropOverlay.hidden = false;
  });
  window.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) els.dropOverlay.hidden = true;
  });
  window.addEventListener("drop", (event) => {
    event.preventDefault();
    dragDepth = 0;
    els.dropOverlay.hidden = true;
    const file = event.dataTransfer?.files?.[0];
    if (file) void handleFile(file);
  });
}

function onClick(event: MouseEvent): void {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
    "[data-action]",
  );
  if (!target) return;

  const action = target.dataset.action;
  switch (action) {
    case "open":
      els.fileInput.click();
      break;
    case "demo":
      showDialog(els.demoDialog);
      break;
    case "help":
      showDialog(els.helpDialog);
      break;
    case "install":
      void installApp();
      break;
    case "menu":
      toggleSidebar();
      break;
    case "close-sidebar":
      closeSidebar();
      break;
    case "new":
      resetSession();
      break;
    case "validate":
      validateSession();
      break;
    case "save":
      saveTune();
      break;
    case "download-tune":
      downloadLastTune();
      break;
    case "backup":
    case "download-backup":
      downloadBackup();
      break;
    case "save-local":
      void persistCurrent();
      break;
    case "export-log":
      exportLog();
      break;
    case "clear-log":
      session.clearLog();
      renderLog();
      break;
    case "undo":
      undo();
      break;
    case "reset-map":
      resetMap();
      break;
    case "reopen":
      session.reopen();
      renderAll();
      toast("Sessão reaberta para edição.", "info");
      break;
    case "view": {
      const view = target.dataset.view;
      if (view === "table" || view === "surface") {
        viewMode = view;
        renderMap();
      }
      break;
    }
    case "select-map": {
      const mapId = target.dataset.map;
      if (mapId) selectMap(mapId);
      break;
    }
    case "demo-load": {
      const kind = target.dataset.kind;
      if (kind === "car-a" || kind === "car-b" || kind === "moto") {
        loadDemo(kind);
      }
      break;
    }
    case "recent-open": {
      const id = target.dataset.id;
      if (id) void openRecent(id);
      break;
    }
    case "recent-delete": {
      const id = target.dataset.id;
      if (id) void removeRecent(id);
      break;
    }
    case "close-dialog": {
      const id = target.dataset.dialog;
      if (id) {
        const dialog = document.getElementById(id);
        if (dialog instanceof HTMLDialogElement) dialog.close();
      }
      break;
    }
    default:
      break;
  }
}

function showDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function toggleSidebar(): void {
  const open = document.body.classList.toggle("sidebar-open");
  els.sidebarBackdrop.hidden = !open;
}

function closeSidebar(): void {
  document.body.classList.remove("sidebar-open");
  els.sidebarBackdrop.hidden = true;
}

function updateOnlineStatus(): void {
  els.offlineBadge.hidden = navigator.onLine;
}

async function installApp(): Promise<void> {
  if (deferredPrompt) {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") toast("Aplicativo instalado.", "success");
    deferredPrompt = null;
    els.installBtn.hidden = true;
    return;
  }
  toast(
    "No iPhone: toque em Compartilhar e depois em Adicionar à Tela de Início.",
    "info",
  );
}

function setupInstall(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    els.installBtn.hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    els.installBtn.hidden = true;
    toast("Aplicativo instalado.", "success");
  });

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (isIos && !standalone) els.installBtn.hidden = false;
}

function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator) || !location.protocol.startsWith("http")) return;
  window.addEventListener("load", () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // A new build took over. Reload once so the page runs the fresh app.js
      // instead of the bundle cached by the previous service worker.
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Offline support is optional; the editor keeps working without it.
    });
  });
}

function renderAll(): void {
  renderTopbar();
  if (!session.file) {
    els.welcome.hidden = false;
    els.workspace.hidden = true;
    renderWelcome();
    renderSidebar();
    renderLog();
    return;
  }

  els.welcome.hidden = true;
  els.workspace.hidden = false;
  renderSidebar();
  renderMap();
  renderLog();
}

function renderTopbar(): void {
  const state = session.state;
  els.stateBadge.textContent = stateLabel(state);
  els.stateBadge.className = `state-pill state-${state.toLowerCase()}`;
  const file = session.file;
  els.fileLabel.textContent = file
    ? `${file.path} · ${formatBytes(file.size)}`
    : "Nenhum binário carregado";
  document.title = file
    ? `SolidProjex ECU Studio — ${file.path}`
    : "SolidProjex ECU Studio — editor offline de ECU";
}

function stateLabel(state: SessionState): string {
  switch (state) {
    case "IDLE":
      return "Ocioso";
    case "LOADED":
      return "Carregado";
    case "IDENTIFIED":
      return "Identificado";
    case "RAW":
      return "RAW · leitura";
    case "EDITED":
      return "Editado";
    case "VALIDATED":
      return "Validado";
    case "SAVED":
      return "Salvo";
    case "ERROR":
      return "Erro";
    default:
      return state;
  }
}

function stateTone(state: SessionState): string {
  switch (state) {
    case "IDENTIFIED":
    case "VALIDATED":
    case "SAVED":
      return "ok";
    case "EDITED":
    case "LOADED":
      return "warn";
    case "RAW":
    case "ERROR":
      return "bad";
    default:
      return "neutral";
  }
}

function driverLabel(driverId: string | null): string {
  switch (driverId) {
    case "demo-car-a":
      return "Demo Car A";
    case "demo-car-b":
      return "Demo Car B";
    case "demo-moto":
      return "Demo Moto";
    case "bosch-m27-fiat-punto-gt":
      return "Bosch M2.7 · Punto GT";
    default:
      return driverId ?? "RAW";
  }
}

function renderWelcome(): void {
  const demos = [
    {
      kind: "car-a" as const,
      tag: "Carro",
      title: "Demo Car A",
      text: "Injeção 8×8, ignição e boost. Checksum sum16 funcional.",
      tone: "ok",
    },
    {
      kind: "car-b" as const,
      tag: "Carro",
      title: "Demo Car B",
      text: "Mesmos mapas, sem algoritmo de checksum. Testa o bloqueio de download.",
      tone: "warn",
    },
    {
      kind: "moto" as const,
      tag: "Moto",
      title: "Demo Moto",
      text: "Fuel 6×6, ignição e rev-limit. Fluxo completo de moto.",
      tone: "ok",
    },
  ];

  const miniCells = Array.from({ length: 64 }, (_, index) => {
    const value = (Math.sin(index * 1.31) + 1) / 2;
    const alpha = (0.08 + value * 0.42).toFixed(3);
    return `<i style="background:hsla(160, 82%, 55%, ${alpha})"></i>`;
  }).join("");

  const recentHtml = !recentsLoaded
    ? `<p class="muted">Carregando projetos…</p>`
    : recents.length === 0
      ? `<p class="muted">Nenhum projeto recente. Abra um binário para começar.</p>`
      : recents
          .slice(0, 6)
          .map(
            (project) => `
              <div class="recent-row">
                <button class="recent-main" data-action="recent-open" data-id="${escapeHtml(project.id)}">
                  <span class="recent-icon">BIN</span>
                  <span class="recent-copy">
                    <strong>${escapeHtml(project.name)}</strong>
                    <small>${escapeHtml(driverLabel(project.driverId))} · ${formatBytes(project.size)} · ${new Date(project.updatedAt).toLocaleString("pt-BR")}</small>
                  </span>
                  <span class="recent-cta">Abrir</span>
                </button>
                <button class="recent-delete" data-action="recent-delete" data-id="${escapeHtml(project.id)}" aria-label="Remover ${escapeHtml(project.name)}">×</button>
              </div>`,
          )
          .join("");

  els.welcome.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <span class="eyebrow">Plataforma local-first · ECU Studio</span>
        <h1>Seu ECU.<br><span>No navegador.</span></h1>
        <p class="hero-lead">
          Abra um binário, identifique a ECU, edite mapas, valide o checksum e baixe o arquivo.
          Nada é enviado para servidor.
        </p>
        <div class="hero-actions">
          <button class="btn btn-primary btn-lg" data-action="open">Abrir binário</button>
          <button class="btn btn-ghost btn-lg" data-action="demo">Testar com demo</button>
        </div>
        <ul class="hero-points">
          <li>Desktop e celular</li>
          <li>Backup preservado</li>
          <li>Funciona offline</li>
        </ul>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="hero-map">
          <div class="hero-map-top"><span>INJECTION</span><span>8×8</span></div>
          <div class="mini-grid">${miniCells}</div>
          <div class="hero-map-foot"><span class="dot ok"></span> checksum válido <span>sum16</span></div>
        </div>
        <div class="hero-chip chip-a">ID<br><strong>DEMO-A01</strong></div>
        <div class="hero-chip chip-b">STATE<br><strong>VALIDATED</strong></div>
      </div>
    </section>

    <section class="feature-strip">
      <article class="feature-card">
        <span class="feature-num">01</span>
        <h3>Privado por padrão</h3>
        <p>O binário é processado no seu dispositivo. Sem upload, sem conta, sem telemetria.</p>
      </article>
      <article class="feature-card">
        <span class="feature-num">02</span>
        <h3>Checksum é contrato</h3>
        <p>O driver declara o algoritmo. Sem checksum, o download fica bloqueado.</p>
      </article>
      <article class="feature-card">
        <span class="feature-num">03</span>
        <h3>Feito para a mão</h3>
        <p>Tabelas, calor e superfície 3D com toque, teclado e layout responsivo.</p>
      </article>
    </section>

    <section class="section">
      <div class="section-head">
        <div><span class="eyebrow">Começar rápido</span><h2>Demos sintéticas</h2></div>
        <p class="muted">Drivers de demonstração. Não são calibrações OEM.</p>
      </div>
      <div class="demo-grid">
        ${demos
          .map(
            (demo) => `
              <button class="demo-card demo-${demo.tone}" data-action="demo-load" data-kind="${demo.kind}">
                <span class="demo-tag">${demo.tag}</span>
                <strong>${demo.title}</strong>
                <p>${demo.text}</p>
                <span class="demo-cta">Abrir demo <span aria-hidden="true">→</span></span>
              </button>`,
          )
          .join("")}
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <div><span class="eyebrow">Neste dispositivo</span><h2>Projetos recentes</h2></div>
        <span class="muted small">IndexedDB · até 12 binários</span>
      </div>
      <div class="recent-list">${recentHtml}</div>
    </section>

    <section class="safety-note">
      <strong>Antes de usar em um veículo.</strong>
      As demos são sintéticas. O driver Bosch M2.7 usa a definição comunitária do TunerPro para a ECU 099,
      não uma definição OEM: confira endereços e checksum antes de gravar. Uma calibração errada pode
      danificar o motor ou a ECU.
    </section>
  `;
}

function renderSidebar(): void {
  const file = session.file;
  if (!file) {
    els.sidebar.innerHTML = `
      <div class="sidebar-inner">
        <section class="card">
          <span class="eyebrow">Sessão</span>
          <h2>Nenhum arquivo</h2>
          <p class="muted">Abra um binário ou use uma demo para começar.</p>
          <button class="btn btn-primary btn-block" data-action="open">Abrir binário</button>
        </section>
        <section class="card">
          <span class="eyebrow">Privacidade</span>
          <p class="muted small">Seus arquivos ficam neste dispositivo. O editor não envia binários para a nuvem.</p>
        </section>
      </div>`;
    return;
  }

  const state = session.state;
  const ecu = session.ecu;
  const driver = session.driver;
  const status = session.checksumStatus();
  const dirty = new Set(session.dirtyMapIds());
  const maps = session.listMaps();
  const canValidate = state === "EDITED";
  const canSave = state === "VALIDATED";
  const canRedownload = state === "SAVED" && lastBundle !== null;
  const canStore = state !== "EDITED" && state !== "ERROR";
  const canEdit = state === "IDENTIFIED" || state === "EDITED" || state === "VALIDATED" || state === "ERROR";

  const checksumLabel = !status.available
    ? status.reason === "UNSUPPORTED_CHECKSUM"
      ? "Sem algoritmo"
      : "Não verificado"
    : state === "EDITED"
      ? "Pendente"
      : status.ok
        ? "Válido"
        : "Inválido";
  const checksumTone = !status.available
    ? status.reason === "UNSUPPORTED_CHECKSUM"
      ? "bad"
      : "neutral"
    : state === "EDITED"
      ? "warn"
      : status.ok
        ? "ok"
        : "bad";
  const checksumDetail = status.available
    ? `esperado ${formatHex(status.expected)} · lido ${formatHex(status.stored)}`
    : status.reason === "UNSUPPORTED_CHECKSUM"
      ? "O driver não declara checksum. O download será bloqueado."
      : "Identifique a ECU para verificar o checksum.";

  const mapsHtml =
    maps.length === 0
      ? `<p class="muted small">${state === "RAW" ? "ECU desconhecida: modo RAW somente leitura." : "Nenhum mapa declarado."}</p>`
      : maps
          .map((map) => {
            const isDirty = dirty.has(map.id);
            return `
              <button class="map-item ${map.id === activeMapId ? "active" : ""}" data-action="select-map" data-map="${escapeHtml(map.id)}">
                <span class="map-item-main">
                  <strong>${escapeHtml(map.name)}</strong>
                  <small>${map.rows}×${map.cols} · ${map.dtype} · ${formatHex(map.address)}</small>
                </span>
                ${isDirty ? `<span class="dirty-dot" title="Alterações pendentes"></span>` : ""}
              </button>`;
          })
          .join("");

  els.sidebar.innerHTML = `
    <div class="sidebar-inner">
      <section class="card ecu-card">
        <div class="card-head">
          <span class="eyebrow">ECU</span>
          <span class="tone-dot tone-${stateTone(state)}">${stateLabel(state)}</span>
        </div>
        <h2>${escapeHtml(ecu?.manufacturer ?? "—")} <span>${escapeHtml(ecu?.model ?? "")}</span></h2>
        <dl class="kv">
          <div><dt>Hardware</dt><dd>${escapeHtml(ecu?.hw ?? "—")}</dd></div>
          <div><dt>Software</dt><dd>${escapeHtml(ecu?.sw ?? "—")}</dd></div>
          <div><dt>Driver</dt><dd>${escapeHtml(ecu?.driverId ?? "RAW")}</dd></div>
          <div><dt>Tamanho</dt><dd>${formatBytes(file.size)}</dd></div>
        </dl>
        ${driver?.notes ? `<p class="driver-note">${escapeHtml(driver.notes)}</p>` : ""}
      </section>

      <section class="card checksum-card">
        <div class="card-head">
          <span class="eyebrow">Checksum</span>
          <span class="tone-dot tone-${checksumTone}">${checksumLabel}</span>
        </div>
        <p class="checksum-detail">${escapeHtml(checksumDetail)}</p>
        <button class="btn btn-secondary btn-block" data-action="validate" ${canValidate ? "" : "disabled"}>
          Validar e recalcular
        </button>
      </section>

      <section class="card maps-card">
        <div class="card-head">
          <span class="eyebrow">Mapas</span>
          <span class="muted small">${maps.length}</span>
        </div>
        <div class="map-list">${mapsHtml}</div>
      </section>

      <section class="sidebar-actions">
        ${
          canRedownload
            ? `<button class="btn btn-primary btn-block" data-action="download-tune">Baixar tune novamente</button>`
            : `<button class="btn btn-primary btn-block" data-action="save" ${canSave ? "" : "disabled"}>Baixar tune</button>`
        }
        <button class="btn btn-ghost btn-block" data-action="backup">Baixar backup</button>
        <button class="btn btn-ghost btn-block" data-action="save-local" ${canStore ? "" : "disabled"}>Salvar neste dispositivo</button>
        <div class="button-row">
          <button class="btn btn-ghost" data-action="export-log" ${session.logs.length ? "" : "disabled"}>Exportar log</button>
          <button class="btn btn-ghost" data-action="new">Novo</button>
        </div>
      </section>

      <p class="privacy-note">
        <span class="dot ${navigator.onLine ? "ok" : "warn"}"></span>
        ${navigator.onLine ? "Processamento local" : "Offline · processamento local"}
      </p>
      ${canEdit ? "" : `<p class="muted small">${state === "RAW" ? "RAW é somente leitura." : "Carregue um binário para editar."}</p>`}
    </div>`;
}

function selectMap(mapId: string): void {
  activeMapId = mapId;
  viewMode = "table";
  renderMap();
  closeSidebar();
}

function renderMap(): void {
  if (!session.file) return;
  const state = session.state;

  if (state === "RAW" || !session.driver) {
    const dump = hexDump(session.file.bytes, { length: Math.min(512, session.file.bytes.length) });
    els.mapHeader.innerHTML = `
      <div class="map-heading">
        <div>
          <span class="eyebrow">Modo RAW</span>
          <h1>ECU não identificada</h1>
          <p class="muted">O binário foi carregado, mas nenhum driver corresponde à assinatura. A edição está bloqueada.</p>
        </div>
        <span class="state-pill state-raw">Somente leitura</span>
      </div>`;
    els.mapContent.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div><span class="eyebrow">Primeiros 512 bytes</span><h2>Hex dump</h2></div>
          <button class="btn btn-ghost" data-action="open">Abrir outro binário</button>
        </div>
        <pre class="hex-dump">${escapeHtml(dump)}</pre>
      </div>`;
    return;
  }

  const maps = session.listMaps();
  if (maps.length === 0) {
    els.mapHeader.innerHTML = `<div class="map-heading"><div><h1>Nenhum mapa</h1><p class="muted">O driver não declara mapas.</p></div></div>`;
    els.mapContent.innerHTML = "";
    return;
  }

  if (!activeMapId || !maps.some((map) => map.id === activeMapId)) {
    activeMapId = maps[0]!.id;
  }
  const def = maps.find((map) => map.id === activeMapId)!;

  let table: MapTable;
  try {
    table = session.getTable(def.id);
    if (!originalTables.has(def.id)) {
      originalTables.set(def.id, table.data.map((row) => row.slice()));
    }
  } catch (error) {
    handleError(error);
    return;
  }

  const dirty = table.dirty;
  const changedCount = countChangedCells(table);
  const precision = precisionFor(def.scale);

  els.mapHeader.innerHTML = `
    <div class="map-heading">
      <div>
        <span class="eyebrow">Mapa ativo</span>
        <h1>${escapeHtml(def.name)}</h1>
        <p class="map-meta">
          ${def.rows}×${def.cols} · ${def.dtype} · ${formatHex(def.address)}
          · escala ${def.scale} · offset ${def.offset}
        </p>
      </div>
      <div class="map-badges">
        ${dirty ? `<span class="badge badge-warn" id="mapDirtyBadge">${changedCount} alteração${changedCount === 1 ? "" : "ões"}</span>` : `<span class="badge" id="mapDirtyBadge">sem alterações</span>`}
        <span class="badge">${escapeHtml(def.axisX.name)} × ${escapeHtml(def.axisY.name)}</span>
      </div>
    </div>
    <div class="map-toolbar">
      <div class="segmented" role="tablist" aria-label="Visualização do mapa">
        <button role="tab" aria-selected="${viewMode === "table"}" class="${viewMode === "table" ? "active" : ""}" data-action="view" data-view="table">Tabela</button>
        <button role="tab" aria-selected="${viewMode === "surface"}" class="${viewMode === "surface" ? "active" : ""}" data-action="view" data-view="surface">Superfície 3D</button>
      </div>
      <div class="map-tools">
        <button class="btn btn-ghost btn-sm" id="undoBtn" data-action="undo" ${undoStack.length ? "" : "disabled"}>Desfazer</button>
        <button class="btn btn-ghost btn-sm" id="resetMapBtn" data-action="reset-map" ${dirty ? "" : "disabled"}>Restaurar mapa</button>
      </div>
    </div>
    <div id="mapBanner">${renderMapBanner(state)}</div>`;

  els.mapContent.innerHTML =
    viewMode === "table"
      ? renderTable(table, precision)
      : renderSurface(table);
}

function renderMapBanner(state: SessionState): string {
  if (state === "EDITED") {
    return `<div class="banner banner-warn">
      <span><strong>Alterações pendentes.</strong> Valide o checksum para liberar o download.</span>
      <span class="banner-actions"><button class="btn btn-secondary btn-sm" data-action="validate">Validar agora</button></span>
    </div>`;
  }
  if (state === "VALIDATED") {
    return `<div class="banner banner-ok">
      <span><strong>Checksum validado.</strong> O download do tune está liberado.</span>
      <span class="banner-actions"><button class="btn btn-primary btn-sm" data-action="save">Baixar tune</button></span>
    </div>`;
  }
  if (state === "SAVED") {
    return `<div class="banner banner-ok">
      <span><strong>Tune baixado.</strong> O backup original continua disponível.</span>
      <span class="banner-actions">
        <button class="btn btn-ghost btn-sm" data-action="download-tune">Baixar novamente</button>
        <button class="btn btn-ghost btn-sm" data-action="reopen">Continuar ajustando</button>
      </span>
    </div>`;
  }
  if (state === "ERROR") {
    const lastError = [...session.logs].reverse().find((entry) => entry.step === "ERROR");
    const message = typeof lastError?.message === "string" ? lastError.message : "A sessão entrou em erro.";
    return `<div class="banner banner-bad"><strong>Erro.</strong> ${escapeHtml(message)} Corrija a edição ou carregue outro binário.</div>`;
  }
  if (state === "IDENTIFIED") {
    const status = session.checksumStatus();
    if (status.available && !status.ok) {
      return `<div class="banner banner-warn"><strong>Checksum armazenado inválido.</strong> Edite um valor e valide para recalcular.</div>`;
    }
  }
  return "";
}

function renderTable(table: MapTable, precision: number): string {
  const def = table.def;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const row of table.data) {
    for (const value of row) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 0;
  }

  const header = Array.from({ length: def.cols }, (_, col) => {
    const label = def.axisX.values?.[col] ?? col;
    return `<th scope="col">${escapeHtml(formatAxis(label))}</th>`;
  }).join("");

  const body = table.data
    .map((row, rowIndex) => {
      const rowLabel = def.axisY.values?.[rowIndex] ?? rowIndex;
      const cells = row
        .map((value, colIndex) => {
          const changed = isChanged(def.id, rowIndex, colIndex, value);
          return `<td style="${heatStyle(value, min, max)}" class="${changed ? "cell-changed" : ""}">
            <input class="cell-input" type="number" inputmode="decimal" step="any"
              value="${formatCell(value, precision)}"
              data-row="${rowIndex}" data-col="${colIndex}"
              aria-label="${escapeHtml(def.name)} linha ${rowIndex + 1}, coluna ${colIndex + 1}"
              autocomplete="off" spellcheck="false" />
          </td>`;
        })
        .join("");
      return `<tr><th scope="row">${escapeHtml(formatAxis(rowLabel))}</th>${cells}</tr>`;
    })
    .join("");

  return `
    <div class="table-shell">
      <div class="table-legend">
        <span><span class="dot ok"></span> maior valor</span>
        <span><span class="dot warn"></span> alterado</span>
        <span class="muted">toque na célula para editar</span>
      </div>
      <div class="table-scroll">
        <table class="map-table">
          <thead>
            <tr>
              <th class="axis-corner" scope="col"><span>${escapeHtml(def.axisY.name)}</span><span>${escapeHtml(def.axisX.name)}</span></th>
              ${header}
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </div>`;
}

function renderSurface(table: MapTable): string {
  const svg = renderSurfaceSvg(table, {
    width: 960,
    height: 600,
    padding: 56,
    title: `${table.def.name} · superfície`,
    background: "#0d1318",
    foreground: "#e8f0f4",
    muted: "#8aa0ad",
    stroke: "#071014",
  });
  return `<div class="surface-shell">
    <div class="surface-wrap">${svg}</div>
    <p class="muted small">Superfície determinística gerada a partir da tabela atual. Edite na aba Tabela.</p>
  </div>`;
}

function onCellChange(event: Event): void {
  const input = (event.target as HTMLElement | null)?.closest<HTMLInputElement>(
    "input.cell-input",
  );
  if (!input || !activeMapId) return;

  const row = Number(input.dataset.row);
  const col = Number(input.dataset.col);
  if (!Number.isInteger(row) || !Number.isInteger(col)) return;

  const table = session.getTable(activeMapId);
  const previous = table.data[row]?.[col] ?? 0;
  const raw = input.value.trim().replace(",", ".");
  const value = Number(raw);

  if (raw === "" || !Number.isFinite(value)) {
    toast("Digite um número válido.", "error");
    input.value = formatCell(previous, precisionFor(table.def.scale));
    return;
  }

  try {
    session.editCell(activeMapId, row, col, value);
    undoStack.push({ mapId: activeMapId, row, col, previous });
    input.value = formatCell(value, precisionFor(table.def.scale));
    refreshTableVisuals(table);
    renderTopbar();
    renderSidebar();
    renderLog();
    updateMapDirtyBadge(table);
    refreshMapToolbar();
    const bannerHost = document.getElementById("mapBanner");
    if (bannerHost) bannerHost.innerHTML = renderMapBanner(session.state);
  } catch (error) {
    handleError(error);
    input.value = formatCell(previous, precisionFor(table.def.scale));
  }
}

function onCellKeydown(event: KeyboardEvent): void {
  const input = (event.target as HTMLElement | null)?.closest<HTMLInputElement>(
    "input.cell-input",
  );
  if (!input || !activeMapId) return;

  if (event.key === "Enter") {
    event.preventDefault();
    input.blur();
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    const table = session.getTable(activeMapId);
    const row = Number(input.dataset.row);
    const col = Number(input.dataset.col);
    input.value = formatCell(table.data[row]?.[col] ?? 0, precisionFor(table.def.scale));
    input.blur();
    return;
  }

  const deltas: Record<string, [number, number]> = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
  };
  const delta = deltas[event.key];
  if (!delta) return;

  const row = Number(input.dataset.row) + delta[0];
  const col = Number(input.dataset.col) + delta[1];
  const next = els.mapContent.querySelector<HTMLInputElement>(
    `input.cell-input[data-row="${row}"][data-col="${col}"]`,
  );
  if (next) {
    event.preventDefault();
    next.focus();
    next.select();
  }
}

function refreshTableVisuals(table: MapTable): void {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const row of table.data) {
    for (const value of row) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 0;
  }

  for (const input of qsa<HTMLInputElement>("input.cell-input", els.mapContent)) {
    const row = Number(input.dataset.row);
    const col = Number(input.dataset.col);
    const value = table.data[row]?.[col] ?? 0;
    const cell = input.closest<HTMLTableCellElement>("td");
    if (cell) {
      cell.style.cssText = heatStyle(value, min, max);
      cell.classList.toggle("cell-changed", isChanged(table.def.id, row, col, value));
    }
  }
}

function updateMapDirtyBadge(table: MapTable): void {
  const badge = document.getElementById("mapDirtyBadge");
  if (!badge) return;
  const changed = countChangedCells(table);
  badge.textContent = table.dirty
    ? `${changed} alteração${changed === 1 ? "" : "ões"}`
    : "sem alterações";
  badge.classList.toggle("badge-warn", table.dirty);
}

function refreshMapToolbar(): void {
  const undoBtn = document.getElementById("undoBtn");
  if (undoBtn instanceof HTMLButtonElement) undoBtn.disabled = undoStack.length === 0;
  const resetBtn = document.getElementById("resetMapBtn");
  if (resetBtn instanceof HTMLButtonElement) {
    resetBtn.disabled =
      !activeMapId || !session.dirtyMapIds().includes(activeMapId);
  }
}

function countChangedCells(table: MapTable): number {
  let count = 0;
  for (let row = 0; row < table.data.length; row += 1) {
    for (let col = 0; col < (table.data[row]?.length ?? 0); col += 1) {
      if (isChanged(table.def.id, row, col, table.data[row]![col]!)) count += 1;
    }
  }
  return count;
}

function isChanged(mapId: string, row: number, col: number, value: number): boolean {
  const original = originalTables.get(mapId)?.[row]?.[col];
  if (original === undefined) return false;
  return Math.abs(original - value) > 1e-9;
}

function precisionFor(scale: number): number {
  if (!Number.isFinite(scale) || scale === 0) return 2;
  return Math.min(6, Math.max(0, Math.ceil(-Math.log10(Math.abs(scale)))));
}

function formatCell(value: number, precision: number): string {
  return value.toFixed(precision);
}

function formatAxis(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function heatStyle(value: number, min: number, max: number): string {
  const span = max - min;
  const t = span > 0 ? (value - min) / span : 0.5;
  const hue = 168 + t * 38;
  const alpha = 0.06 + t * 0.34;
  return `background:hsla(${hue.toFixed(0)}, 82%, 54%, ${alpha.toFixed(3)})`;
}

function undo(): void {
  const entry = undoStack.pop();
  if (!entry) {
    toast("Nada para desfazer.", "info");
    return;
  }
  try {
    session.editCell(entry.mapId, entry.row, entry.col, entry.previous);
    activeMapId = entry.mapId;
    renderAll();
    toast("Última alteração desfeita.", "info");
  } catch (error) {
    handleError(error);
  }
}

function resetMap(): void {
  if (!activeMapId) return;
  const def = session.listMaps().find((map) => map.id === activeMapId);
  if (!def) return;
  if (!window.confirm(`Restaurar "${def.name}" para os valores originais?`)) return;
  try {
    session.resetTable(activeMapId);
    undoStack = undoStack.filter((entry) => entry.mapId !== activeMapId);
    renderAll();
    toast("Mapa restaurado a partir do binário original.", "success");
  } catch (error) {
    handleError(error);
  }
}

function validateSession(): void {
  let report: WebValidationReport;
  try {
    report = session.validateChecksum();
  } catch (error) {
    handleError(error);
    return;
  }
  if (report.ok) {
    toast(
      report.corrected
        ? "Checksum recalculado e validado."
        : "Checksum válido. Download liberado.",
      "success",
    );
    void persistCurrent(true);
  } else {
    toast(report.message, "error");
  }
  renderAll();
}

function saveTune(): void {
  try {
    const bundle = session.prepareSave();
    lastBundle = bundle;
    downloadBytes(`${baseName(bundle.fileName)}-tuned.bin`, bundle.bytes);
    toast("Tune baixado. Use “Baixar backup” para guardar o original.", "success");
    renderAll();
    void persistCurrent(true);
  } catch (error) {
    handleError(error);
  }
}

function downloadLastTune(): void {
  if (!lastBundle) {
    toast("Nenhum tune validado nesta sessão.", "warning");
    return;
  }
  downloadBytes(`${baseName(lastBundle.fileName)}-tuned.bin`, lastBundle.bytes);
  toast("Tune baixado novamente.", "success");
}

function downloadBackup(): void {
  const original = lastBundle?.backupBytes ?? session.original;
  if (!original) {
    toast("Nenhum backup disponível.", "warning");
    return;
  }
  const name = session.file?.path ?? "ecu.bin";
  downloadBytes(`${baseName(name)}-backup.bin`, original);
  toast("Backup original baixado.", "success");
}

async function persistCurrent(silent = false): Promise<void> {
  const file = session.file;
  if (!file) return;
  if (session.state === "EDITED" || session.state === "ERROR") {
    if (!silent) {
      toast("Valide o checksum antes de salvar o projeto neste dispositivo.", "warning");
    }
    return;
  }
  if (!isStorageAvailable()) {
    if (!silent) toast("Este navegador não oferece armazenamento local.", "error");
    return;
  }

  try {
    const record = await saveProject({
      id: currentProjectId ?? `${file.checksumOriginal.toString(16)}-${file.size}`,
      name: file.path,
      driverId: session.ecu?.driverId ?? null,
      bytes: file.bytes,
    });
    currentProjectId = record.id;
    await refreshRecents();
    if (!silent) toast("Projeto salvo neste dispositivo.", "success");
  } catch {
    if (!silent) toast("Não foi possível salvar o projeto localmente.", "error");
  }
}

async function refreshRecents(): Promise<void> {
  if (!isStorageAvailable()) {
    recents = [];
    recentsLoaded = true;
    if (!session.file) renderWelcome();
    return;
  }
  try {
    recents = await listProjects();
  } catch {
    recents = [];
  }
  recentsLoaded = true;
  if (!session.file) renderWelcome();
}

async function openRecent(id: string): Promise<void> {
  try {
    const project = await getProject(id);
    if (!project) {
      toast("Projeto não encontrado.", "error");
      await refreshRecents();
      return;
    }
    startSession(project.name, new Uint8Array(project.bytes));
    currentProjectId = project.id;
    toast("Projeto aberto.", "success");
  } catch (error) {
    handleError(error);
  }
}

async function removeRecent(id: string): Promise<void> {
  try {
    await deleteProject(id);
    if (currentProjectId === id) currentProjectId = null;
    await refreshRecents();
    toast("Projeto removido deste dispositivo.", "info");
  } catch {
    toast("Não foi possível remover o projeto.", "error");
  }
}

function startSession(name: string, bytes: Uint8Array): void {
  if (
    session.hasDirtyTables() &&
    !window.confirm("Descartar as alterações não validadas e abrir outro binário?")
  ) {
    return;
  }

  session.reset();
  undoStack = [];
  lastBundle = null;
  currentProjectId = null;
  activeMapId = null;
  viewMode = "table";
  originalTables.clear();

  try {
    session.loadBytes(name, bytes);
    session.identify();
    const maps = session.listMaps();
    activeMapId = maps[0]?.id ?? null;

    if (session.state === "RAW") {
      toast("ECU desconhecida: modo RAW somente leitura.", "warning");
    } else if (!session.checksumSpec) {
      toast("Driver sem checksum: o download ficará bloqueado.", "warning");
    }

    renderAll();
    closeSidebar();
    window.scrollTo({ top: 0, behavior: "smooth" });
    void persistCurrent(true);
  } catch (error) {
    handleError(error);
  }
}

function loadDemo(kind: DemoKind): void {
  const names: Record<DemoKind, string> = {
    "car-a": "demo-car-a.bin",
    "car-b": "demo-car-b.bin",
    moto: "demo-moto.bin",
  };
  els.demoDialog.close();
  startSession(names[kind], buildDemoBinary(kind));
}

async function handleFile(file: File): Promise<void> {
  if (file.size === 0) {
    toast("Arquivo vazio.", "error");
    return;
  }
  if (file.size > 32 * 1024 * 1024) {
    toast("Limite de 32 MB por binário.", "error");
    return;
  }
  try {
    const buffer = await file.arrayBuffer();
    startSession(file.name, new Uint8Array(buffer));
  } catch (error) {
    handleError(error);
  }
}

function resetSession(): void {
  if (
    session.hasDirtyTables() &&
    !window.confirm("Descartar as alterações não validadas?")
  ) {
    return;
  }
  session.reset();
  undoStack = [];
  lastBundle = null;
  currentProjectId = null;
  activeMapId = null;
  viewMode = "table";
  originalTables.clear();
  renderAll();
  closeSidebar();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderLog(): void {
  const entries = session.logs.slice(-80).reverse();
  els.logCount.textContent = String(session.logs.length);
  if (entries.length === 0) {
    els.logList.innerHTML = `<li class="log-empty">Nenhuma atividade ainda. Carregue um binário para começar.</li>`;
    return;
  }
  els.logList.innerHTML = entries
    .map(
      (entry) => `
        <li class="log-item">
          <span class="log-step step-${entry.step.toLowerCase()}">${entry.step}</span>
          <span class="log-time">${formatTime(entry.timestamp)}</span>
          <span class="log-text">${escapeHtml(logSummary(entry))}</span>
        </li>`,
    )
    .join("");
}

function logSummary(entry: LogEntry): string {
  const parts: string[] = [];
  if (entry.mapId) parts.push(`map=${entry.mapId}`);
  if (typeof entry.message === "string") parts.push(entry.message);
  if (typeof entry.code === "string") parts.push(`code=${entry.code}`);
  for (const [key, value] of Object.entries(entry)) {
    if (["step", "ecuId", "mapId", "timestamp", "message", "code"].includes(key)) continue;
    if (value === undefined || value === null) continue;
    parts.push(`${key}=${typeof value === "object" ? JSON.stringify(value) : String(value)}`);
  }
  return parts.join(" · ") || "—";
}

function exportLog(): void {
  if (session.logs.length === 0) {
    toast("O log está vazio.", "info");
    return;
  }
  downloadText(
    `${baseName(session.file?.path ?? "ecu")}-log.jsonl`,
    `${session.toJSONL()}\n`,
    "application/x-ndjson;charset=utf-8",
  );
  toast("Log exportado em JSONL.", "success");
}

function handleError(error: unknown): void {
  const message = isEcuError(error)
    ? `${error.code}: ${error.message}`
    : error instanceof Error
      ? error.message
      : String(error);
  toast(message, "error");
  renderAll();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
