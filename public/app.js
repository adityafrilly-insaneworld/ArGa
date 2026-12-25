// === KONFIGURASI SUPABASE ===
const SUPABASE_URL = "https://jcreiuldnsdttwvusduf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjcmVpdWxkbnNkdHR3dnVzZHVmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMTQxMTAsImV4cCI6MjExMzU5MDExMH0.GCXgOlPBkPJ8k2Fp0InOoZ5pWVovbzOEPfQY7Arg6uM";
const BUCKET_NAME = "dokumen-pribadi";
const MAX_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB
const CATEGORIES = ["Identitas", "Pendidikan", "Keuangan", "Properti", "Kesehatan", "Umum"];

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// State
let currentUser = null;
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

function showToast(message, type = "success") {
  const el = document.createElement("div");
  const styles = type === "error"
    ? "bg-red-600 text-white"
    : type === "info"
    ? "bg-slate-800 text-white"
    : "bg-slate-900 text-white";
  el.className = `${styles} pointer-events-auto text-xs font-medium px-4 py-3 rounded-xl shadow-lg transition-all duration-300`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 300);
  }, 3000);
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
  if (btn.dataset.action === "detail") window.openDetailDrawer(doc.id);
  if (btn.dataset.action === "edit") window.openEdit(doc.id);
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
  if (ext === "pdf") return { icon: "file-text", cls: "bg-red-50 text-red-600", label: "PDF" };
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return { icon: "image", cls: "bg-blue-50 text-blue-600", label: ext.toUpperCase() };
  if (["doc", "docx"].includes(ext)) return { icon: "file-type", cls: "bg-indigo-50 text-indigo-600", label: "DOC" };
  if (["xls", "xlsx"].includes(ext)) return { icon: "sheet", cls: "bg-emerald-50 text-emerald-600", label: "XLS" };
  return { icon: "file", cls: "bg-slate-100 text-slate-600", label: "FILE" };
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

window.openDetailDrawer = (id) => {
  const doc = allDocuments.find((d) => String(d.id) === String(id));
  if (!doc) return;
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
      <div class="flex justify-between"><span class="text-slate-500">Kategori</span><span class="font-medium text-slate-900">${esc(doc.category)}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Format</span><span class="font-medium text-slate-900">${visual.label}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Ukuran</span><span class="font-medium text-slate-900">${formatBytes(doc.file_size)}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Diunggah</span><span class="font-medium text-slate-900">${formatDate(doc.created_at)}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Akses</span><span class="font-medium ${doc.is_shared ? "text-emerald-700" : "text-slate-700"}">${doc.is_shared ? "Keluarga" : "Privat"}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Pemilik</span><span class="font-medium text-slate-900 truncate max-w-[180px]">${esc(doc.owner_email || "-")}</span></div>
    </div>
  `;

  document.getElementById("detail-actions").innerHTML = `
    <button data-action="open" data-id="${esc(doc.id)}" class="flex-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold py-2.5 rounded-xl transition">
      Buka / Unduh
    </button>
    ${canDelete ? `<button data-action="edit" data-id="${esc(doc.id)}" class="px-3.5 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-xs font-semibold">Edit</button>` : ""}
    ${canDelete ? `<button data-action="delete" data-id="${esc(doc.id)}" class="px-3.5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold transition">Hapus</button>` : ""}
  `;

  detailDrawer.classList.remove("hidden");
  refreshIcons();
};

window.closeDetailDrawer = () => {
  detailDrawer.classList.add("hidden");
};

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
  document.getElementById("user-name-header").textContent = headerName;
  document.getElementById("user-avatar-header").textContent = headerName.charAt(0).toUpperCase();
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
document.getElementById("btn-logout-desktop")?.addEventListener("click", handleLogout);
document.getElementById("btn-logout-mobile")?.addEventListener("click", handleLogout);
document.getElementById("btn-logout-denied")?.addEventListener("click", handleLogout);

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
    document.getElementById("page-title").textContent = currentCategory;
    document.getElementById("page-subtitle").textContent = `Daftar dokumen dalam kategori ${currentCategory}.`;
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
        <span class="flex items-center gap-2"><i data-lucide="folder" class="w-3.5 h-3.5 text-slate-400"></i> ${cat}</span>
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

function renderDocuments() {
  const q = (searchInput?.value || "").toLowerCase();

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
                  <td class="py-3 px-4 hidden sm:table-cell text-xs text-slate-600">${esc(doc.category)}</td>
                  <td class="py-3 px-4 hidden md:table-cell">
                    ${doc.is_shared
                      ? `<span class="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">Keluarga</span>`
                      : `<span class="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">Privat</span>`}
                  </td>
                  <td class="py-3 px-4 hidden md:table-cell text-xs text-slate-500">${formatBytes(doc.file_size)}</td>
                  <td class="py-3 px-4 hidden lg:table-cell text-xs text-slate-500">${formatDate(doc.created_at)}</td>
                  <td class="py-3 px-4 text-right whitespace-nowrap">
                    <button data-action="open" data-id="${esc(doc.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 text-xs font-medium transition">Buka</button>
                    <button data-action="detail" data-id="${esc(doc.id)}" class="p-1.5 ml-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition" title="Detail">
                      <i data-lucide="info" class="w-4 h-4"></i>
                    </button>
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
                  <button data-action="detail" data-id="${esc(doc.id)}" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                    <i data-lucide="more-vertical" class="w-4 h-4"></i>
                  </button>
                </div>
                <h3 class="text-sm font-semibold text-slate-900 truncate mb-0.5">${esc(doc.title)}</h3>
                <p class="text-[11px] text-slate-400 truncate mb-4">${esc(doc.category)} • ${formatBytes(doc.file_size)}</p>
              </div>
              <div class="flex items-center justify-between pt-3 border-t border-slate-100">
                <span class="text-[10px] font-medium ${doc.is_shared ? "text-emerald-700" : "text-slate-500"}">${doc.is_shared ? "Keluarga" : "Privat"}</span>
                <button data-action="open" data-id="${esc(doc.id)}" class="text-xs font-semibold text-slate-900 hover:underline">Buka</button>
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
  document.getElementById("preview-title").textContent = doc ? doc.title : "Dokumen";
  document.getElementById("preview-body").innerHTML = isImage
    ? `<img src="${esc(data.signedUrl)}" alt="" class="max-w-full max-h-full object-contain">`
    : `<a href="${esc(data.signedUrl)}" target="_blank" rel="noopener" class="px-6 py-4 rounded-2xl bg-white text-slate-900 font-semibold">Buka file</a>`;
  document.getElementById("preview").classList.remove("hidden");
};

window.deleteDocument = async (id, fileKey) => {
  if (!confirm("Hapus dokumen ini secara permanen?")) return;
  const { error: storageErr } = await sb.storage.from(BUCKET_NAME).remove([fileKey]);
  if (storageErr) {
    showToast("Gagal hapus file: " + storageErr.message, "error");
    return;
  }
  const { error: dbErr } = await sb.from("documents").delete().eq("id", id);
  if (dbErr) {
    showToast("Gagal hapus data: " + dbErr.message, "error");
    return;
  }
  closeDetailDrawer();
  showToast("Dokumen berhasil dihapus.", "info");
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
          <span class="block text-sm text-slate-500">${esc(doc.category)}, ${formatDate(doc.created_at)}</span>
        </span>
      </button>
      <button data-action="detail" data-id="${esc(doc.id)}" aria-label="Detail" class="p-4 text-slate-500"><i data-lucide="more-vertical" class="w-5 h-5"></i></button>
    </div>`;
}

// Mengembalikan true jika tampilan HP sudah digambar di sini
function renderMobile(filtered, q) {
  const mobile = mobileQuery.matches;
  const isHome = mobile && !showAllOnMobile && !q && currentScope === "ALL" && currentCategory === "ALL";
  const home = document.getElementById("mobile-home");
  home.classList.toggle("hidden", !isHome);
  ["toolbar", "scope-pills", "doc-list"].forEach((id) => document.getElementById(id).classList.toggle("hidden", isHome));
  if (!mobile) return false;

  if (isHome) {
    const tiles = [
      ["Identitas", "id-card", "row-span-2"],
      ["Keuangan", "wallet", ""],
      ["Properti", "house", ""],
      ["Pendidikan", "graduation-cap", ""],
      ["Kesehatan", "heart-pulse", ""],
      ["Umum", "folder", "col-span-2"]
    ];
    home.innerHTML = `
      <div class="grid grid-cols-2 gap-4 p-1">
        ${tiles.map(([cat, icon, cls]) => `
          <button data-cat="${cat}" class="neu ${cls} min-h-[6rem] rounded-3xl p-4 flex flex-col justify-between items-start text-left">
            <i data-lucide="${icon}" class="w-7 h-7" style="color:var(--accent)"></i>
            <span><span class="block text-base font-bold">${cat}</span><span class="block text-sm">${allDocuments.filter((d) => d.category === cat).length} dokumen</span></span>
          </button>`).join("")}
      </div>
      <h2 class="text-lg font-bold mt-6 mb-3">Terakhir diunggah</h2>
      <div class="space-y-2">${allDocuments.slice(0, 3).map(mobileRow).join("") || '<p class="text-slate-500">Belum ada dokumen. Ketuk Tambah untuk memotret yang pertama.</p>'}</div>`;
  } else {
    docListEl.innerHTML = `<div class="space-y-2">${filtered.map(mobileRow).join("") || '<p class="text-center text-slate-500 py-10">Dokumen tidak ditemukan.</p>'}</div>`;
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
  document.getElementById("preview-body").innerHTML = "";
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
  ["mobile-home", "toolbar", "doc-list"].forEach((id) => {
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
    btnUpload.disabled = false;
    btnUpload.textContent = editingDoc ? "Simpan Perubahan" : "Simpan Dokumen";
  }
}, true);

refreshIcons();
initAuth();
