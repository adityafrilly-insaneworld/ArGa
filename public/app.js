// === TEMA TAMPILAN ===
const themeToggle = document.getElementById("theme-toggle");
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
let themePreference = "system";
try {
  const savedTheme = localStorage.getItem("arga-theme");
  if (["system", "light", "dark"].includes(savedTheme)) themePreference = savedTheme;
} catch {}
function applyTheme() {
  const dark = themePreference === "dark" || (themePreference === "system" && systemTheme.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  if (themeToggle) {
    themeToggle.setAttribute("aria-pressed", String(dark));
    themeToggle.setAttribute("aria-label", dark ? "Aktifkan mode terang" : "Aktifkan mode gelap");
    themeToggle.title = dark ? "Mode terang" : "Mode gelap";
  }
}
applyTheme();
themeToggle?.addEventListener("click", () => {
  themePreference = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("arga-theme", themePreference); } catch {}
  applyTheme();
});
systemTheme.addEventListener("change", () => {
  if (themePreference === "system") applyTheme();
});

// === KONFIGURASI SUPABASE ===
const SUPABASE_URL = "https://jcreiuldnsdttwvusduf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjcmVpdWxkbnNkdHR3dnVzZHVmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMTQxMTAsImV4cCI6MjExMzU5MDExMH0.GCXgOlPBkPJ8k2Fp0InOoZ5pWVovbzOEPfQY7Arg6uM";
const BUCKET_NAME = "dokumen-pribadi";
const MAX_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB
const CATEGORIES = ["Identitas", "Pendidikan", "Keuangan", "Properti", "Kesehatan", "Transportasi", "Sertifikat", "Pernikahan", "Ketenagakerjaan", "Umum"];
function categoryLabel(category) {
  return category === "Identitas" ? "Identitas & Kependudukan" : category;
}

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// State
let currentUser = null;
let displayName = "";
const ownerNames = new Map();
let userRole = "member";
let allDocuments = [];
let currentScope = "ALL";
let currentCategory = "ALL";
let sortBy = "newest";
let viewMode = "list"; // default tabel profesional
let deferredPrompt = null;

// Elemen DOM
const loadingScreen = document.getElementById("loading-screen");
const loginScreen = document.getElementById("login-screen");
const deniedScreen = document.getElementById("denied-screen");
const appScreen = document.getElementById("app-screen");
const docListEl = document.getElementById("doc-list");
const uploadModal = document.getElementById("upload-modal");
const detailDrawer = document.getElementById("detail-drawer");
const uploadForm = document.getElementById("upload-form");
const btnUpload = document.getElementById("btn-upload");
const fileInput = document.getElementById("doc-file");
const fileLabel = document.getElementById("file-label");
const searchInput = document.getElementById("search-input");
const filterCategory = document.getElementById("filter-category");
const sortSelect = document.getElementById("sort-select");
const toastContainer = document.getElementById("toast-container");

function refreshIcons() {
  if (window.lucide) window.lucide.createIcons();
}

let activeFeedbackDismiss = null;
function showToast(message, type = "success", options = {}) {
  activeFeedbackDismiss?.(true);
  const { actions = [] } = options;
  const el = document.createElement("div");
  el.className = "app-toast";
  el.dataset.type = type;
  el.setAttribute("role", type === "confirm" ? "dialog" : "status");
  if (type === "confirm") {
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "feedback-message");
  }
  const symbol = document.createElement("span");
  symbol.className = "toast-symbol";
  symbol.setAttribute("aria-hidden", "true");
  if (type === "success") {
    symbol.innerHTML = '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path class="check-stroke" d="M7 16l6 6L25 9"/></svg>';
  } else if (type === "delete") {
    symbol.innerHTML = '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><g class="bin-lid"><path d="M7 10h18M13 10V7h6v3"/></g><path class="bin-body" d="M9 13l1 12h12l1-12M14 15v7M18 15v7"/></svg>';
  } else if (type === "loading") {
    symbol.innerHTML = '<svg class="feedback-spinner" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M25 16a9 9 0 1 1-9-9"/></svg>';
  } else {
    symbol.textContent = ({ error: "!", info: "i", confirm: "?" })[type] || "i";
  }
  const text = document.createElement("span");
  text.id = "feedback-message";
  text.className = "toast-message";
  text.textContent = message;
  el.append(symbol, text);
  let closed = false;
  let resultTimer;
  const dismiss = (immediate = false) => {
    if (closed) return;
    closed = true;
    clearTimeout(resultTimer);
    if (activeFeedbackDismiss === dismiss) activeFeedbackDismiss = null;
    if (immediate) { el.remove(); toastContainer.classList.remove("is-visible"); return; }
    el.classList.add("leaving");
    setTimeout(() => {
      el.remove();
      if (!activeFeedbackDismiss) toastContainer.classList.remove("is-visible");
    }, 230);
  };
  actions.forEach(({ label, onClick }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toast-choice";
    if (label === "Hapus") button.classList.add("is-destructive");
    if (label === "Keluar") button.classList.add("is-caution");
    button.textContent = label;
    button.addEventListener("click", () => { dismiss(); onClick(); });
    el.appendChild(button);
  });
  toastContainer.appendChild(el);
  toastContainer.classList.add("is-visible");
  activeFeedbackDismiss = dismiss;
  if (type === "confirm") {
    el.addEventListener("keydown", event => {
      const buttons = [...el.querySelectorAll("button")];
      if (event.key === "Escape") { event.stopPropagation(); buttons[0]?.click(); }
      if (event.key === "Tab" && event.shiftKey && document.activeElement === buttons[0]) {
        event.preventDefault(); buttons.at(-1)?.focus();
      } else if (event.key === "Tab" && !event.shiftKey && document.activeElement === buttons.at(-1)) {
        event.preventDefault(); buttons[0]?.focus();
      }
    });
  }
  if (type !== "loading" && type !== "confirm") {
    resultTimer = setTimeout(dismiss, type === "error" ? 2800 : 1550);
  }
  return dismiss;
}

function confirmToast(message, confirmLabel) {
  return new Promise(resolve => {
    const previousFocus = document.activeElement;
    const finish = (answer) => {
      if (previousFocus?.isConnected) previousFocus.focus();
      resolve(answer);
    };
    showToast(message, "confirm", {
      duration: 0,
      actions: [
        { label: "Batal", onClick: () => finish(false) },
        { label: confirmLabel, onClick: () => finish(true) }
      ]
    });
    toastContainer.lastElementChild?.querySelector("button")?.focus();
  });
}

// === PWA ===
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  document.getElementById("btn-install-desktop")?.classList.remove("hidden");
  document.getElementById("btn-install-mobile")?.classList.remove("hidden");
});

async function triggerInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
}
document.getElementById("btn-install-desktop")?.addEventListener("click", triggerInstall);
document.getElementById("btn-install-mobile")?.addEventListener("click", triggerInstall);

// Shortcut keyboard '/' untuk cari
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
    e.preventDefault();
    searchInput?.focus();
  }
  if (e.key === "Escape") {
    closeUploadModal();
    closeDetailDrawer();
  }
});

// === HELPER ===
function showScreen(name) {
  loadingScreen.classList.add("hidden");
  loginScreen.classList.add("hidden");
  deniedScreen.classList.add("hidden");
  appScreen.classList.add("hidden");
  document.getElementById(`${name}-screen`).classList.remove("hidden");
  refreshIcons();
}

// Ubah karakter khusus HTML agar data pengguna tampil sebagai teks biasa
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// Satu penangan klik untuk semua tombol dokumen (pengganti onclick inline)
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const doc = allDocuments.find((d) => String(d.id) === btn.dataset.id);
  if (!doc) return;
  if (btn.dataset.action === "open") window.openDocument(doc.file_key);
  if (btn.dataset.action === "download") downloadDocument(doc);
  if (btn.dataset.action === "detail") window.openDetailDrawer(doc.id);
  if (btn.dataset.action === "edit") window.openEdit(doc.id);
  if (btn.dataset.action === "edit-inline") {
    window.openDetailDrawer(doc.id);
    editDetailInline(doc);
  }
  if (btn.dataset.action === "delete") window.deleteDocument(doc.id, doc.file_key);
}, true);

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(0)} KB` : `${(kb / 1024).toFixed(2)} MB`;
}

function formatDate(iso) {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric", month: "short", year: "numeric"
  });
}

function getFileVisual(fileName = "") {
  const ext = fileName.split(".").pop().toLowerCase();
  if (ext === "pdf") return { icon: "file-text", cls: "file-navy", label: "PDF" };
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return { icon: "image", cls: "file-navy", label: ext.toUpperCase() };
  if (["doc", "docx"].includes(ext)) return { icon: "file-type", cls: "file-navy", label: "DOC" };
  if (["xls", "xlsx"].includes(ext)) return { icon: "sheet", cls: "file-navy", label: "XLS" };
  return { icon: "file", cls: "file-navy", label: "FILE" };
}

// === MODAL & DRAWER ===
window.openUploadModal = () => {
  uploadModal.classList.remove("hidden");
  refreshIcons();
};
window.closeUploadModal = () => {
  uploadModal.classList.add("hidden");
  uploadForm.reset();
  fileLabel.textContent = "Pilih atau seret file ke sini";
};

let detailReturnFocus = null;
window.openDetailDrawer = (id) => {
  const doc = allDocuments.find((d) => String(d.id) === String(id));
  if (!doc) return;
  if (detailDrawer.classList.contains("hidden")) detailReturnFocus = document.activeElement;
  const visual = getFileVisual(doc.file_name);
  const canDelete = doc.owner_id === currentUser.id || userRole === "admin";

  document.getElementById("detail-content").innerHTML = `
    <div class="flex items-center gap-3">
      <div class="w-12 h-12 rounded-xl ${visual.cls} flex items-center justify-center shrink-0">
        <i data-lucide="${visual.icon}" class="w-6 h-6"></i>
      </div>
      <div class="min-w-0">
        <h4 class="text-sm font-bold text-slate-900 break-words">${esc(doc.title)}</h4>
        <p class="text-xs text-slate-400 truncate">${esc(doc.file_name)}</p>
      </div>
    </div>
    <div class="border-t border-slate-100 pt-4 space-y-3 text-xs">
      <div class="flex justify-between gap-3"><span class="text-slate-500">Kategori</span><span class="font-medium text-slate-900 text-right">${esc(categoryLabel(doc.category))}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Format</span><span class="font-medium text-slate-900">${visual.label}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Ukuran</span><span class="font-medium text-slate-900">${formatBytes(doc.file_size)}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Diunggah</span><span class="font-medium text-slate-900">${formatDate(doc.created_at)}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Akses</span><span class="font-medium ${doc.is_shared ? "text-emerald-700" : "text-slate-700"}">${doc.is_shared ? "Keluarga" : "Privat"}</span></div>
      <div class="flex justify-between gap-3"><span class="text-slate-500">Pemilik</span><span class="font-medium text-slate-900 text-right break-words max-w-[65%]">${esc(getOwnerName(doc))}</span></div>
    </div>
  `;

  document.getElementById("detail-actions").innerHTML = `
    <button data-action="open" data-id="${esc(doc.id)}" class="detail-action" aria-label="Buka dokumen">
      <i data-lucide="eye" aria-hidden="true"></i><span>Buka</span>
    </button>
    <button data-action="download" data-id="${esc(doc.id)}" class="detail-action" aria-label="Unduh dokumen"><i data-lucide="download" aria-hidden="true"></i><span>Unduh</span></button>
    ${canDelete ? `<button id="detail-edit" class="detail-action" aria-label="Edit dokumen"><i data-lucide="pencil" aria-hidden="true"></i><span>Edit</span></button>` : ""}
    ${canDelete ? `<button data-action="delete" data-id="${esc(doc.id)}" class="detail-action" aria-label="Hapus dokumen"><i data-lucide="trash-2" aria-hidden="true"></i><span>Hapus</span></button>` : ""}
  `;

  detailDrawer.classList.remove("hidden");
  refreshIcons();
  document.getElementById("detail-edit")?.addEventListener("click", () => editDetailInline(doc));
  document.getElementById("detail-close").focus();
};

function editDetailInline(doc) {
  const content = document.getElementById("detail-content");
  const actions = document.getElementById("detail-actions");
  content.innerHTML = `
    <form id="detail-inline-form" class="space-y-4">
      <div>
        <label for="detail-title-input" class="block text-sm font-semibold mb-1.5">Judul dokumen</label>
        <input id="detail-title-input" class="detail-field" required value="${esc(doc.title)}">
      </div>
      <div>
        <label for="detail-category-input" class="block text-sm font-semibold mb-1.5">Kategori</label>
        <select id="detail-category-input" class="detail-field">
          ${CATEGORIES.map(cat => `<option value="${esc(cat)}" ${cat === doc.category ? "selected" : ""}>${esc(categoryLabel(cat))}</option>`).join("")}
        </select>
      </div>
      <p class="text-xs text-slate-500 break-words">File: ${esc(doc.file_name)}</p>
    </form>`;
  actions.innerHTML = `
    <button id="detail-cancel" type="button" class="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600">Batal</button>
    <button type="submit" form="detail-inline-form" id="detail-save" class="flex-1 bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl">Simpan perubahan</button>`;
  document.getElementById("detail-cancel").onclick = () => window.openDetailDrawer(doc.id);
  document.getElementById("detail-inline-form").onsubmit = async (event) => {
    event.preventDefault();
    const title = document.getElementById("detail-title-input").value.trim();
    if (!title) return;
    const category = document.getElementById("detail-category-input").value;
    const save = document.getElementById("detail-save");
    save.disabled = true;
    save.textContent = "Menyimpan...";
    const dismissSaving = showToast("Menyimpan perubahan...", "loading", { duration: 0 });
    try {
      const { data, error } = await sb.from("documents").update({ title, category }).eq("id", doc.id).select("id");
      if (error || !data?.length) throw error || new Error("Perubahan tidak tersimpan.");
      await loadDocuments();
      window.openDetailDrawer(doc.id);
      showToast("Perubahan disimpan.");
    } catch (error) {
      showToast("Gagal menyimpan: " + error.message, "error");
      save.disabled = false;
      save.textContent = "Simpan perubahan";
    } finally {
      dismissSaving();
    }
  };
  document.getElementById("detail-title-input").focus();
}

window.closeDetailDrawer = () => {
  detailDrawer.classList.add("hidden");
  if (detailReturnFocus?.isConnected) detailReturnFocus.focus();
  detailReturnFocus = null;
};

detailDrawer.addEventListener("click", (event) => {
  if (event.target === detailDrawer) window.closeDetailDrawer();
});
detailDrawer.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return;
  const controls = [...detailDrawer.querySelectorAll("button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]")];
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
});

fileInput?.addEventListener("change", () => {
  if (fileInput.files[0]) {
    fileLabel.textContent = `${fileInput.files[0].name} (${formatBytes(fileInput.files[0].size)})`;
  }
});

// === AUTH ===
async function initAuth() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    showScreen("login");
    return;
  }
  currentUser = session.user;

  const { data: allowed, error } = await sb
    .from("allowed_users")
    .select("email, name, role")
    .eq("email", currentUser.email)
    .maybeSingle();

  if (error || !allowed) {
    document.getElementById("denied-email").textContent = currentUser.email;
    showScreen("denied");
    return;
  }

  userRole = allowed.role;
  document.getElementById("user-name-desktop").textContent = allowed.name;
  const headerName = allowed.name || currentUser.email;
  displayName = headerName;
  if (allowed.name?.trim()) ownerNames.set(currentUser.email.toLowerCase(), allowed.name.trim());
  document.getElementById("user-role-desktop").textContent = allowed.role;
  document.getElementById("user-avatar").textContent = (allowed.name || "A").charAt(0).toUpperCase();
  showScreen("app");
  await loadDocuments();
}

document.getElementById("btn-login")?.addEventListener("click", async () => {
  await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin }
  });
});

async function handleLogout() {
  await sb.auth.signOut();
  window.location.reload();
}
let logoutConfirmationOpen = false;
async function requestLogout() {
  if (logoutConfirmationOpen) return;
  logoutConfirmationOpen = true;
  try {
    if (await confirmToast("Keluar dari akun sekarang?", "Keluar")) {
      showToast("Sedang keluar...", "loading");
      await handleLogout();
    }
  } finally {
    logoutConfirmationOpen = false;
  }
}
document.getElementById("btn-logout-desktop")?.addEventListener("click", requestLogout);
document.getElementById("btn-logout-mobile")?.addEventListener("click", requestLogout);
document.getElementById("btn-logout-denied")?.addEventListener("click", requestLogout);

// === NAVIGATION & FILTERS ===
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentScope = btn.dataset.nav;
    currentCategory = "ALL";
    if (filterCategory) filterCategory.value = "ALL";
    updateNavUI();
    renderDocuments();
  });
});

function updateNavUI() {
  document.querySelectorAll(".nav-btn").forEach((b) => {
    const active = b.dataset.nav === currentScope && currentCategory === "ALL";
    b.setAttribute("aria-pressed", String(active));
    if (b.closest("aside")) {
      b.className = `nav-btn w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition ${
        active ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
      }`;
    } else {
      b.className = `nav-btn shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition ${
        active ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600"
      }`;
    }
  });

  const titles = {
    ALL: ["Semua Dokumen", "Menampilkan seluruh arsip yang dapat Anda akses."],
    PRIVATE: ["Privat Saya", "Dokumen yang hanya dapat diakses oleh Anda."],
    SHARED: ["Dibagikan Keluarga", "Arsip yang dapat dilihat oleh anggota keluarga terdaftar."]
  };
  if (currentCategory !== "ALL") {
    document.getElementById("page-title").textContent = categoryLabel(currentCategory);
    document.getElementById("page-subtitle").textContent = `Daftar dokumen dalam kategori ${categoryLabel(currentCategory)}.`;
  } else {
    document.getElementById("page-title").textContent = titles[currentScope][0];
    document.getElementById("page-subtitle").textContent = titles[currentScope][1];
  }
  renderSidebarCategories();
}

function renderSidebarCategories() {
  const container = document.getElementById("sidebar-categories");
  if (!container) return;
  container.innerHTML = CATEGORIES.map((cat) => {
    const count = allDocuments.filter((d) => d.category === cat).length;
    const active = currentCategory === cat;
    return `
      <button onclick="selectCategory('${cat}')" class="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
        active ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
      }">
        <span class="flex items-center gap-2"><i data-lucide="folder" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i> ${esc(categoryLabel(cat))}</span>
        <span class="text-[11px] text-slate-400">${count}</span>
      </button>
    `;
  }).join("");
  refreshIcons();
}

window.selectCategory = (cat) => {
  currentCategory = currentCategory === cat ? "ALL" : cat;
  if (filterCategory) filterCategory.value = currentCategory;
  updateNavUI();
  renderDocuments();
};

document.getElementById("view-list")?.addEventListener("click", () => {
  viewMode = "list";
  document.getElementById("view-list").className = "p-1.5 rounded-md bg-slate-100 text-slate-900 transition";
  document.getElementById("view-grid").className = "p-1.5 rounded-md text-slate-400 hover:text-slate-700 transition";
  renderDocuments();
});
document.getElementById("view-grid")?.addEventListener("click", () => {
  viewMode = "grid";
  document.getElementById("view-grid").className = "p-1.5 rounded-md bg-slate-100 text-slate-900 transition";
  document.getElementById("view-list").className = "p-1.5 rounded-md text-slate-400 hover:text-slate-700 transition";
  renderDocuments();
});

sortSelect?.addEventListener("change", () => {
  sortBy = sortSelect.value;
  renderDocuments();
});
filterCategory?.addEventListener("change", () => {
  currentCategory = filterCategory.value;
  updateNavUI();
  renderDocuments();
});
searchInput?.addEventListener("input", renderDocuments);

// === LOAD & RENDER ===
function getOwnerName(doc) {
  const storedName = typeof doc.owner_name === "string" ? doc.owner_name.trim() : "";
  const lookupName = ownerNames.get((doc.owner_email || "").toLowerCase());
  return storedName || lookupName || "Nama tidak tersedia";
}

async function loadOwnerNames(documents) {
  const emails = [...new Set(documents.map(doc => doc.owner_email).filter(Boolean))]
    .filter(email => !ownerNames.has(email.toLowerCase()));
  if (!emails.length) return;
  try {
    const { data, error } = await sb.from("allowed_users").select("email, name").in("email", emails);
    if (error) return;
    for (const user of data || []) {
      if (user.email && user.name?.trim()) ownerNames.set(user.email.toLowerCase(), user.name.trim());
    }
  } catch {
    // Nama yang tidak tersedia ditangani oleh getOwnerName.
  }
}

async function loadDocuments() {
  const { data, error } = await sb
    .from("documents")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    showToast("Gagal memuat dokumen: " + error.message, "error");
    return;
  }

  allDocuments = data || [];
  await loadOwnerNames(allDocuments);
  updateStats();
  renderSidebarCategories();
  renderDocuments();
}

function updateStats() {
  const total = allDocuments.length;
  const shared = allDocuments.filter((d) => d.is_shared).length;
  const priv = total - shared;
  const totalBytes = allDocuments.reduce((acc, d) => acc + (d.file_size || 0), 0);
  const pct = Math.min(100, (totalBytes / MAX_STORAGE_BYTES) * 100);

  document.getElementById("count-all").textContent = total;
  document.getElementById("count-private").textContent = priv;
  document.getElementById("count-shared").textContent = shared;
  document.getElementById("sidebar-storage-pct").textContent = `${pct.toFixed(1)}%`;
  document.getElementById("sidebar-storage-bar").style.width = `${Math.max(pct, totalBytes > 0 ? 2 : 0)}%`;
  document.getElementById("sidebar-storage-text").textContent = `${formatBytes(totalBytes)} dari 1 GB`;
}

async function downloadDocument(doc) {
  try {
    const { data, error } = await sb.storage.from(BUCKET_NAME).createSignedUrl(doc.file_key, 300, { download: doc.file_name });
    if (error || !data?.signedUrl) throw error || new Error("Tautan unduh tidak tersedia.");
    const link = document.createElement("a");
    link.href = data.signedUrl;
    link.download = doc.file_name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (error) {
    showToast("Gagal mengunduh: " + error.message, "error");
  }
}

function desktopDocumentActions(doc) {
  const canEdit = doc.owner_id === currentUser.id || userRole === "admin";
  const actions = [
    ["open", "eye", "Buka dokumen"],
    ["download", "download", "Unduh dokumen"],
    ...(canEdit ? [["edit-inline", "pencil", "Edit dokumen"], ["delete", "trash-2", "Hapus dokumen"]] : [])
  ];
  return `<div class="document-actions" role="group" aria-label="Aksi dokumen">
    ${actions.map(([action, icon, label]) => `<button type="button" data-action="${action}" data-id="${esc(doc.id)}" title="${label}" aria-label="${label}">
      <i data-lucide="${icon}" class="w-5 h-5" aria-hidden="true"></i>
    </button>`).join("")}
  </div>`;
}

function renderDocuments() {
  const q = (searchInput?.value || "").toLowerCase();
  document.getElementById("view-list").setAttribute("aria-pressed", String(viewMode === "list"));
  document.getElementById("view-grid").setAttribute("aria-pressed", String(viewMode === "grid"));
  const homeActive = !showAllOnMobile && !q && currentScope === "ALL" && currentCategory === "ALL";
  document.getElementById("bottom-nav").dataset.page = homeActive ? "home" : "all";
  [["nav-home", homeActive], ["nav-all", !homeActive]].forEach(([id, active]) => {
    const button = document.getElementById(id);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });

  const filtered = allDocuments
    .filter((doc) => {
      const matchScope =
        currentScope === "ALL" ||
        (currentScope === "SHARED" && doc.is_shared) ||
        (currentScope === "PRIVATE" && !doc.is_shared);
      const matchCat = currentCategory === "ALL" || doc.category === currentCategory;
      const matchQuery =
        doc.title.toLowerCase().includes(q) ||
        doc.file_name.toLowerCase().includes(q);
      return matchScope && matchCat && matchQuery;
    })
    .sort((a, b) => {
      if (sortBy === "oldest") return new Date(a.created_at) - new Date(b.created_at);
      if (sortBy === "name") return a.title.localeCompare(b.title);
      if (sortBy === "size") return (b.file_size || 0) - (a.file_size || 0);
      return new Date(b.created_at) - new Date(a.created_at);
    });

  animateView();
  if (renderMobile(filtered, q)) return;

  if (filtered.length === 0) {
    docListEl.innerHTML = `
      <div class="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center">
        <div class="w-11 h-11 bg-slate-100 rounded-xl flex items-center justify-center mx-auto mb-3 text-slate-400">
          <i data-lucide="folder-open" class="w-5 h-5"></i>
        </div>
        <p class="text-sm font-semibold text-slate-800 mb-1">Belum ada dokumen</p>
        <p class="text-xs text-slate-400">Coba ubah filter atau upload dokumen baru.</p>
      </div>
    `;
    refreshIcons();
    return;
  }

  if (viewMode === "list") {
    docListEl.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th class="py-3 px-4">Dokumen</th>
              <th class="py-3 px-4 hidden sm:table-cell">Kategori</th>
              <th class="py-3 px-4 hidden md:table-cell">Akses</th>
              <th class="py-3 px-4 hidden md:table-cell">Ukuran</th>
              <th class="py-3 px-4 hidden lg:table-cell">Diunggah</th>
              <th class="py-3 px-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${filtered.map((doc) => {
              const v = getFileVisual(doc.file_name);
              return `
                <tr class="hover:bg-slate-50/80 transition">
                  <td class="py-3 px-4">
                    <div class="flex items-center gap-3 min-w-0">
                      <div class="w-9 h-9 rounded-lg ${v.cls} flex items-center justify-center shrink-0">
                        <i data-lucide="${v.icon}" class="w-4 h-4"></i>
                      </div>
                      <div class="min-w-0">
                        <p class="text-xs sm:text-sm font-semibold text-slate-900 truncate max-w-[200px] sm:max-w-xs">${esc(doc.title)}</p>
                        <p class="text-[11px] text-slate-400 truncate max-w-[200px] sm:max-w-xs">${esc(doc.file_name)}</p>
                      </div>
                    </div>
                  </td>
                  <td class="py-3 px-4 hidden sm:table-cell text-xs text-slate-600">${esc(categoryLabel(doc.category))}</td>
                  <td class="py-3 px-4 hidden md:table-cell">
                    ${doc.is_shared
                      ? `<span class="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">Keluarga</span>`
                      : `<span class="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">Privat</span>`}
                  </td>
                  <td class="py-3 px-4 hidden md:table-cell text-xs text-slate-500">${formatBytes(doc.file_size)}</td>
                  <td class="py-3 px-4 hidden lg:table-cell text-xs text-slate-500">${formatDate(doc.created_at)}</td>
                  <td class="py-3 px-4 text-right whitespace-nowrap">
                    ${desktopDocumentActions(doc)}
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  } else {
    docListEl.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        ${filtered.map((doc) => {
          const v = getFileVisual(doc.file_name);
          return `
            <div class="bg-white rounded-2xl border border-slate-200 hover:border-slate-300 p-4 flex flex-col justify-between transition shadow-sm">
              <div>
                <div class="flex items-start justify-between mb-3">
                  <div class="w-10 h-10 rounded-xl ${v.cls} flex items-center justify-center">
                    <i data-lucide="${v.icon}" class="w-5 h-5"></i>
                  </div>
                </div>
                <h3 class="text-sm font-semibold text-slate-900 truncate mb-0.5">${esc(doc.title)}</h3>
                <p class="text-[11px] text-slate-400 truncate mb-4">${esc(categoryLabel(doc.category))} • ${formatBytes(doc.file_size)}</p>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <span class="text-[10px] font-medium ${doc.is_shared ? "text-emerald-700" : "text-slate-500"}">${doc.is_shared ? "Keluarga" : "Privat"}</span>
                ${desktopDocumentActions(doc)}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }
  refreshIcons();
}

// === UPLOAD ===
uploadForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("doc-title").value.trim();
  const category = document.getElementById("doc-category").value;
  const isShared = document.getElementById("doc-shared").checked;
  const file = fileInput.files[0];
  if (!file) return;

  btnUpload.disabled = true;
  btnUpload.textContent = "Mengunggah...";
  const dismissSaving = showToast("Menyimpan dokumen...", "loading", { duration: 0 });

  try {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const fileKey = `${currentUser.id}/${Date.now()}_${safeName}`;

    const { error: storageErr } = await sb.storage.from(BUCKET_NAME).upload(fileKey, file);
    if (storageErr) throw storageErr;

    const { error: dbErr } = await sb.from("documents").insert({
      title,
      category,
      file_name: file.name,
      file_key: fileKey,
      file_size: file.size,
      mime_type: file.type,
      owner_id: currentUser.id,
      owner_email: currentUser.email,
      is_shared: isShared
    });
    if (dbErr) throw dbErr;

    closeUploadModal();
    showToast("Dokumen berhasil disimpan.");
    await loadDocuments();
  } catch (err) {
    showToast("Gagal upload: " + err.message, "error");
  } finally {
    dismissSaving();
    btnUpload.disabled = false;
    btnUpload.textContent = "Simpan Dokumen";
  }
});

// === BUKA & HAPUS ===
window.openDocument = async (fileKey) => {
  const { data, error } = await sb.storage.from(BUCKET_NAME).createSignedUrl(fileKey, 300);
  if (error) {
    showToast("Gagal membuka dokumen: " + error.message, "error");
    return;
  }
  const doc = allDocuments.find((d) => d.file_key === fileKey);
  const isImage = /\.(jpe?g|png|webp)$/i.test(fileKey);
  const isPdf = /\.pdf$/i.test(fileKey) || doc?.mime_type === "application/pdf";
  resetPdfPreview();
  document.getElementById("preview-title").textContent = doc ? doc.title : "Dokumen";
  document.getElementById("preview-body").innerHTML = isPdf ? ""
    : isImage
    ? `<img src="${esc(data.signedUrl)}" alt="" class="max-w-full max-h-full object-contain">`
    : `<a href="${esc(data.signedUrl)}" target="_blank" rel="noopener" class="px-6 py-4 rounded-2xl bg-white text-slate-900 font-semibold">Buka file</a>`;
  document.getElementById("preview").classList.remove("hidden");
  if (isPdf) await openPdfPreview(data.signedUrl);
};

// Penampil PDF di dalam aplikasi
const PDFJS_BASE = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/";
let pdfLibraryPromise;
let pdfTask = null;
let pdfDocument = null;
let pdfRender = null;
let pdfGeneration = 0;
let pdfPage = 1;
let pdfZoom = 1;
const pdfBody = document.getElementById("preview-body");
const pdfToolbar = document.getElementById("pdf-toolbar");

function getPdfLibrary() {
  pdfLibraryPromise ||= import(PDFJS_BASE + "pdf.mjs").catch(error => {
    pdfLibraryPromise = null;
    throw error;
  });
  return pdfLibraryPromise;
}

function resetPdfPreview() {
  pdfGeneration++;
  pdfRender?.cancel();
  pdfRender = null;
  if (pdfTask) pdfTask.destroy().catch(() => {});
  pdfTask = null;
  pdfDocument = null;
  pdfPage = 1;
  pdfZoom = 1;
  pdfToolbar.hidden = true;
  pdfBody.classList.remove("pdf-mode");
  pdfBody.innerHTML = "";
}

async function openPdfPreview(url) {
  const generation = pdfGeneration;
  pdfToolbar.hidden = false;
  document.getElementById("pdf-external").href = url;
  pdfBody.classList.add("pdf-mode");
  pdfBody.textContent = "Memuat PDF...";
  updatePdfControls();
  try {
    const library = await getPdfLibrary();
    if (generation !== pdfGeneration) return;
    library.GlobalWorkerOptions.workerSrc = PDFJS_BASE + "pdf.worker.mjs";
    pdfTask = library.getDocument({ url });
    const documentPdf = await pdfTask.promise;
    if (generation !== pdfGeneration) return;
    pdfDocument = documentPdf;
    await renderPdfPage();
  } catch (error) {
    if (generation === pdfGeneration) pdfBody.textContent = "PDF gagal dimuat. Coba tombol Buka terpisah.";
  }
}

function updatePdfControls() {
  const count = pdfDocument?.numPages || 0;
  document.getElementById("pdf-page-label").textContent = count ? `${pdfPage} / ${count}` : "Halaman";
  document.getElementById("pdf-prev").disabled = !count || pdfPage <= 1;
  document.getElementById("pdf-next").disabled = !count || pdfPage >= count;
  document.getElementById("pdf-zoom-out").disabled = !count || pdfZoom <= 0.75;
  document.getElementById("pdf-zoom-in").disabled = !count || pdfZoom >= 2.5;
}

async function renderPdfPage() {
  if (!pdfDocument) return;
  const generation = ++pdfGeneration;
  pdfRender?.cancel();
  updatePdfControls();
  try {
    const page = await pdfDocument.getPage(pdfPage);
    if (generation !== pdfGeneration) return;
    const base = page.getViewport({ scale: 1 });
    const fit = Math.max(1, pdfBody.clientWidth - 24) / base.width;
    const viewport = page.getViewport({ scale: fit * pdfZoom });
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    canvas.style.width = viewport.width + "px";
    canvas.style.height = viewport.height + "px";
    canvas.setAttribute("aria-label", "Halaman PDF " + pdfPage);
    canvas.setAttribute("role", "img");
    const context = canvas.getContext("2d");
    const task = page.render({ canvas, canvasContext: context, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
    pdfRender = task;
    await task.promise;
    if (generation !== pdfGeneration) return;
    pdfBody.replaceChildren(canvas);
    pdfBody.scrollTop = 0;
    pdfRender = null;
  } catch (error) {
    if (generation === pdfGeneration && error.name !== "RenderingCancelledException") {
      pdfBody.textContent = "Halaman gagal ditampilkan. Coba tombol Buka terpisah.";
    }
  }
}

document.getElementById("pdf-prev").onclick = () => { if (pdfPage > 1) { pdfPage--; renderPdfPage(); } };
document.getElementById("pdf-next").onclick = () => { if (pdfDocument && pdfPage < pdfDocument.numPages) { pdfPage++; renderPdfPage(); } };
document.getElementById("pdf-zoom-out").onclick = () => { pdfZoom = Math.max(.75, pdfZoom - .25); renderPdfPage(); };
document.getElementById("pdf-zoom-in").onclick = () => { pdfZoom = Math.min(2.5, pdfZoom + .25); renderPdfPage(); };
let pdfResizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(pdfResizeTimer);
  if (pdfDocument) pdfResizeTimer = setTimeout(renderPdfPage, 150);
});

window.deleteDocument = async (id, fileKey) => {
  if (!(await confirmToast("Hapus dokumen secara permanen?", "Hapus"))) return;
  const dismissDeleting = showToast("Menghapus dokumen...", "loading", { duration: 0 });
  const { error: storageErr } = await sb.storage.from(BUCKET_NAME).remove([fileKey]);
  if (storageErr) {
    dismissDeleting();
    showToast("Gagal hapus file: " + storageErr.message, "error");
    return;
  }
  const { error: dbErr } = await sb.from("documents").delete().eq("id", id);
  if (dbErr) {
    dismissDeleting();
    showToast("Gagal hapus data: " + dbErr.message, "error");
    return;
  }
  closeDetailDrawer();
  dismissDeleting();
  showToast("Dokumen berhasil dihapus.", "delete");
  await loadDocuments();
};

// === TAMPILAN HP ===
const mobileQuery = window.matchMedia("(max-width: 1023px)");
let showAllOnMobile = false;

function mobileRow(doc) {
  const v = getFileVisual(doc.file_name);
  return `
    <div class="flex items-center bg-white rounded-2xl border border-slate-200">
      <button data-action="open" data-id="${esc(doc.id)}" class="flex-1 min-w-0 flex items-center gap-3 p-3 text-left">
        <span class="w-12 h-12 shrink-0 rounded-xl ${v.cls} flex items-center justify-center"><i data-lucide="${v.icon}" class="w-6 h-6"></i></span>
        <span class="min-w-0">
          <span class="block truncate text-base font-semibold">${esc(doc.title)}</span>
          <span class="block text-sm text-slate-500">${esc(categoryLabel(doc.category))}, ${formatDate(doc.created_at)}</span>
        </span>
      </button>
      <button data-action="detail" data-id="${esc(doc.id)}" aria-label="Detail" class="p-4 text-slate-500"><i data-lucide="more-vertical" class="w-5 h-5"></i></button>
    </div>`;
}

function mobileCard(doc) {
  const visual = getFileVisual(doc.file_name);
  return `
    <article class="mobile-doc-card">
      <button data-action="open" data-id="${esc(doc.id)}" class="card-open" aria-label="Buka ${esc(doc.title)}">
        <span class="card-preview" data-preview-id="${esc(doc.id)}">
          <span class="card-icon ${visual.cls}"><i data-lucide="${visual.icon}" class="w-6 h-6"></i></span>
        </span>
        <span class="card-caption">
          <span class="card-title">${esc(doc.title)}</span>
          <span class="card-meta">${esc(categoryLabel(doc.category))} · ${visual.label}</span>
        </span>
      </button>
      <button data-action="detail" data-id="${esc(doc.id)}" class="card-detail" aria-label="Detail ${esc(doc.title)}">
        <i data-lucide="more-vertical" class="w-5 h-5"></i>
      </button>
    </article>`;
}

function timeGreeting() {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) return "Selamat pagi";
  if (hour >= 11 && hour < 15) return "Selamat siang";
  if (hour >= 15 && hour < 18) return "Selamat sore";
  return "Selamat malam";
}

function refreshHomeGreeting() {
  const greeting = document.getElementById("greeting-time");
  if (greeting) greeting.textContent = timeGreeting();
}
setInterval(refreshHomeGreeting, 60000);
document.addEventListener("visibilitychange", refreshHomeGreeting);

let thumbnailObserver = null;
const thumbnailQueue = [];
const thumbnailCache = new Map();
let thumbnailWorkers = 0;

function queueThumbnail(element) {
  thumbnailQueue.push(element);
  pumpThumbnails();
}

function pumpThumbnails() {
  while (thumbnailWorkers < 2 && thumbnailQueue.length) {
    const element = thumbnailQueue.shift();
    if (!element.isConnected) continue;
    thumbnailWorkers++;
    loadThumbnail(element).catch(() => {}).finally(() => {
      thumbnailWorkers--;
      pumpThumbnails();
    });
  }
}

async function loadThumbnail(element) {
  const doc = allDocuments.find(item => String(item.id) === element.dataset.previewId);
  if (!doc) return;
  const isPdf = /\.pdf$/i.test(doc.file_name) || doc.mime_type === "application/pdf";
  const isImage = /\.(jpe?g|png|webp)$/i.test(doc.file_name);
  if (!isPdf && !isImage) return;
  let cached = thumbnailCache.get(doc.file_key);
  if (!cached || cached.expires < Date.now()) {
    const { data, error } = await sb.storage.from(BUCKET_NAME).createSignedUrl(doc.file_key, 300);
    if (error || !element.isConnected) return;
    let source = data.signedUrl;
    if (isPdf) {
      const library = await getPdfLibrary();
      library.GlobalWorkerOptions.workerSrc = PDFJS_BASE + "pdf.worker.mjs";
      const task = library.getDocument({ url: source });
      try {
        const pdf = await task.promise;
        const page = await pdf.getPage(1);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min((element.clientWidth || 140) / base.width, (element.clientHeight || 90) / base.height) * 1.5;
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        source = canvas.toDataURL("image/png");
      } finally {
        await task.destroy().catch(() => {});
      }
    }
    cached = { source, expires: Date.now() + 240000 };
    if (thumbnailCache.size >= 50) thumbnailCache.delete(thumbnailCache.keys().next().value);
    thumbnailCache.set(doc.file_key, cached);
  }
  const image = new Image();
  image.alt = "";
  image.onload = () => {
    if (element.isConnected) element.replaceChildren(image);
  };
  image.src = cached.source;
}

function observeThumbnails() {
  const elements = [...docListEl.querySelectorAll("[data-preview-id]")];
  if (!("IntersectionObserver" in window)) {
    elements.forEach(queueThumbnail);
    return;
  }
  thumbnailObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        thumbnailObserver?.unobserve(entry.target);
        queueThumbnail(entry.target);
      }
    });
  }, { rootMargin: "100px" });
  elements.forEach(element => thumbnailObserver.observe(element));
}

// Mengembalikan true jika tampilan HP sudah digambar di sini
function renderMobile(filtered, q) {
  thumbnailObserver?.disconnect();
  thumbnailObserver = null;
  const mobile = mobileQuery.matches;
  const isHome = mobile && !showAllOnMobile && !q && currentScope === "ALL" && currentCategory === "ALL";
  const home = document.getElementById("mobile-home");
  home.classList.toggle("hidden", !isHome);
  ["toolbar", "scope-pills", "doc-list"].forEach((id) => document.getElementById(id).classList.toggle("hidden", isHome));
  if (!mobile) return false;

  if (isHome) {
    const tiles = [
      ["Identitas", "id-card"],
      ["Keuangan", "wallet"],
      ["Properti", "house"],
      ["Pendidikan", "graduation-cap"],
      ["Kesehatan", "heart-pulse"],
      ["Transportasi", "car-front"],
      ["Sertifikat", "award"],
      ["Pernikahan", "heart-handshake"],
      ["Ketenagakerjaan", "briefcase-business"],
      ["Umum", "folder"]
    ];
    home.innerHTML = `
      <div id="home-greeting">
        <p id="greeting-time" class="greeting-time">${timeGreeting()}</p>
        <h1 class="greeting-name">${esc(displayName)}</h1>
      </div>
      <div class="category-grid">
        ${tiles.map(([cat, icon], index) => `
          <button data-cat="${cat}" class="neu category-tile" style="--tile-index:${index}">
            ${cat === "Transportasi" ? `
              <span class="transport-icons flex items-center gap-2" style="color:var(--accent)" aria-hidden="true">
                <i data-lucide="car-front" class="w-7 h-7"></i>
                <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M8 8 5 6H3m13 2 3-2h2M5 6 4 3m15 3 1-3M8 8h8l2 5-3 4H9l-3-4z"/>
                  <path d="M10 17v3a2 2 0 0 0 4 0v-3"/>
                  <ellipse cx="12" cy="11.5" rx="2.5" ry="1.5"/>
                </svg>
              </span>` : `<i data-lucide="${icon}" class="shrink-0" style="color:var(--accent)" aria-hidden="true"></i>`}
            <span><span class="category-title">${esc(categoryLabel(cat))}</span><span class="category-count">${allDocuments.filter((d) => d.category === cat).length} dokumen</span></span>
          </button>`).join("")}
      </div>
      <h2 class="text-lg font-bold mt-6 mb-3">Terakhir diunggah</h2>
      <div class="space-y-2">${allDocuments.slice(0, 3).map(mobileRow).join("") || '<p class="text-slate-500">Belum ada dokumen. Ketuk Tambah untuk memotret yang pertama.</p>'}</div>`;
  } else {
    const empty = '<p class="text-center text-slate-500 py-10">Dokumen tidak ditemukan.</p>';
    docListEl.innerHTML = viewMode === "grid"
      ? (filtered.length ? `<div class="mobile-card-grid">${filtered.map(mobileCard).join("")}</div>` : empty)
      : (filtered.length ? `<div class="space-y-2">${filtered.map(mobileRow).join("")}</div>` : empty);
    if (viewMode === "grid") observeThumbnails();
  }
  refreshIcons();
  return true;
}

function goMobile(showAll) {
  showAllOnMobile = showAll;
  currentScope = "ALL";
  currentCategory = "ALL";
  searchInput.value = "";
  filterCategory.value = "ALL";
  updateNavUI();
  renderDocuments();
  window.scrollTo(0, 0);
}
document.getElementById("nav-home").addEventListener("click", () => goMobile(false));
document.getElementById("nav-all").addEventListener("click", () => goMobile(true));
document.getElementById("mobile-home").addEventListener("click", (e) => {
  const tile = e.target.closest("[data-cat]");
  if (tile) window.selectCategory(tile.dataset.cat);
});
mobileQuery.addEventListener("change", renderDocuments);

document.getElementById("preview-close").addEventListener("click", () => {
  document.getElementById("preview").classList.add("hidden");
  resetPdfPreview();
});
document.addEventListener("keydown", (event) => {
  const preview = document.getElementById("preview");
  if (event.key === "Escape" && !preview.classList.contains("hidden")) {
    document.getElementById("preview-close").click();
  }
});

// Kamera: paksa kamera belakang hanya saat tombol kamera ditekan
const defaultAccept = fileInput.accept;
document.getElementById("btn-camera").addEventListener("click", () => {
  fileInput.accept = "image/*";
  fileInput.setAttribute("capture", "environment");
  fileInput.click();
});
fileInput.addEventListener("pointerdown", () => {
  fileInput.accept = defaultAccept;
  fileInput.removeAttribute("capture");
});

// === ANIMASI ===
// Putar animasi hanya saat halaman berganti, bukan di setiap ketikan pencarian
let lastView = "";
function animateView() {
  const key = [mobileQuery.matches, showAllOnMobile, currentScope, currentCategory, viewMode, !!searchInput.value].join("|");
  if (key === lastView) return;
  lastView = key;
  ["mobile-home", "toolbar", "scope-pills", "doc-list"].forEach((id) => {
    const el = document.getElementById(id);
    el.classList.remove("masuk");
    void el.offsetWidth; // memaksa browser mengulang animasi
    el.classList.add("masuk");
  });
}

// Beri efek memudar sebelum panel benar-benar ditutup
function fadeOut(el, done) {
  el.classList.add("closing");
  setTimeout(() => {
    done();
    el.classList.remove("closing");
  }, 180);
}
const hideUpload = window.closeUploadModal;
const hideDrawer = window.closeDetailDrawer;
window.closeUploadModal = () => {
  if (!uploadModal.classList.contains("hidden")) fadeOut(uploadModal, hideUpload);
};
window.closeDetailDrawer = () => {
  if (!detailDrawer.classList.contains("hidden")) fadeOut(detailDrawer, hideDrawer);
};

// === EDIT DOKUMEN ===
let editingDoc = null;

function setFormMode(doc) {
  editingDoc = doc;
  const canReplace = !doc || doc.owner_id === currentUser.id;
  uploadModal.querySelector("h2").textContent = doc ? "Edit dokumen" : "Upload Dokumen Baru";
  btnUpload.textContent = doc ? "Simpan Perubahan" : "Simpan Dokumen";
  fileInput.required = !doc;
  fileInput.parentElement.parentElement.classList.toggle("hidden", !canReplace);
  fileLabel.textContent = doc ? "Ganti file (kosongkan jika tidak diganti)" : "Pilih atau seret file ke sini";
}

const showUpload = window.openUploadModal;
window.openUploadModal = () => {
  uploadForm.reset();
  setFormMode(null);
  showUpload();
};
window.openEdit = (id) => {
  const doc = allDocuments.find((d) => String(d.id) === String(id));
  if (!doc) return;
  uploadForm.reset();
  setFormMode(doc);
  document.getElementById("doc-title").value = doc.title;
  document.getElementById("doc-category").value = doc.category;
  document.getElementById("doc-shared").checked = doc.is_shared;
  window.closeDetailDrawer();
  showUpload();
};

// Dijalankan lebih dulu (capture) agar mode edit tidak ikut mengunggah dokumen baru
uploadForm.addEventListener("submit", async (e) => {
  if (!editingDoc) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const doc = editingDoc;
  const file = fileInput.files[0];
  const changes = {
    title: document.getElementById("doc-title").value.trim(),
    category: document.getElementById("doc-category").value,
    is_shared: document.getElementById("doc-shared").checked
  };
  let newKey = null;
  btnUpload.disabled = true;
  btnUpload.textContent = "Menyimpan...";
  const dismissSaving = showToast("Menyimpan perubahan...", "loading", { duration: 0 });
  try {
    if (file) {
      newKey = `${currentUser.id}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error } = await sb.storage.from(BUCKET_NAME).upload(newKey, file);
      if (error) throw error;
      Object.assign(changes, { file_key: newKey, file_name: file.name, file_size: file.size, mime_type: file.type });
    }
    const { data, error } = await sb.from("documents").update(changes).eq("id", doc.id).select("id");
    if (error || !data.length) throw error || new Error("Anda tidak punya izin mengubah dokumen ini.");
    // File lama dibuang hanya setelah data berhasil menunjuk ke file baru
    if (newKey) await sb.storage.from(BUCKET_NAME).remove([doc.file_key]);
    window.closeUploadModal();
    showToast("Perubahan disimpan.");
    await loadDocuments();
  } catch (err) {
    if (newKey) await sb.storage.from(BUCKET_NAME).remove([newKey]);
    showToast("Gagal menyimpan: " + err.message, "error");
  } finally {
    dismissSaving();
    btnUpload.disabled = false;
    btnUpload.textContent = editingDoc ? "Simpan Perubahan" : "Simpan Dokumen";
  }
}, true);

refreshIcons();
initAuth();
