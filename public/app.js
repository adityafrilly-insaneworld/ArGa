// === KONFIGURASI SUPABASE ===
const SUPABASE_URL = "https://jcreiuldnsdttwvusduf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjcmVpdWxkbnNkdHR3dnVzZHVmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMTQxMTAsImV4cCI6MjExMzU5MDExMH0.GCXgOlPBkPJ8k2Fp0InOoZ5pWVovbzOEPfQY7Arg6uM";
const BUCKET_NAME = "dokumen-pribadi";
const MAX_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB kuota gratis

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// State Global
let currentUser = null;
let userRole = "member";
let allDocuments = [];
let currentScope = "ALL"; // ALL | SHARED | PRIVATE
let viewMode = "grid"; // grid | list
let deferredPrompt = null;

// Elemen DOM
const loadingScreen = document.getElementById("loading-screen");
const loginScreen = document.getElementById("login-screen");
const deniedScreen = document.getElementById("denied-screen");
const appScreen = document.getElementById("app-screen");
const docListEl = document.getElementById("doc-list");
const uploadModal = document.getElementById("upload-modal");
const uploadForm = document.getElementById("upload-form");
const btnUpload = document.getElementById("btn-upload");
const fileInput = document.getElementById("doc-file");
const fileLabel = document.getElementById("file-label");
const searchInput = document.getElementById("search-input");
const filterCategory = document.getElementById("filter-category");
const toastContainer = document.getElementById("toast-container");

// Render ikon Lucide
function refreshIcons() {
  if (window.lucide) window.lucide.createIcons();
}

// === TOAST NOTIFICATION ===
function showToast(message, type = "success") {
  const el = document.createElement("div");
  const styles = type === "error"
    ? "bg-red-600 text-white"
    : type === "info"
    ? "bg-slate-900 text-white"
    : "bg-emerald-700 text-white";

  el.className = `${styles} pointer-events-auto text-xs font-medium px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 transition-all duration-300`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 300);
  }, 3000);
}

// === INISIALISASI PWA ===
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

// === HELPER ===
function showScreen(name) {
  loadingScreen.classList.add("hidden");
  loginScreen.classList.add("hidden");
  deniedScreen.classList.add("hidden");
  appScreen.classList.add("hidden");
  document.getElementById(`${name}-screen`).classList.remove("hidden");
  refreshIcons();
}

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return "0 KB";
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(0)} KB` : `${(kb / 1024).toFixed(2)} MB`;
}

function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric", month: "short", year: "numeric"
  });
}

function getFileVisual(fileName = "") {
  const ext = fileName.split(".").pop().toLowerCase();
  if (ext === "pdf") return { icon: "file-text", cls: "bg-red-50 text-red-600" };
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return { icon: "image", cls: "bg-blue-50 text-blue-600" };
  if (["doc", "docx"].includes(ext)) return { icon: "file-type", cls: "bg-indigo-50 text-indigo-600" };
  if (["xls", "xlsx"].includes(ext)) return { icon: "sheet", cls: "bg-emerald-50 text-emerald-600" };
  return { icon: "file", cls: "bg-slate-100 text-slate-600" };
}

// === MODAL UPLOAD ===
window.openUploadModal = () => {
  uploadModal.classList.remove("hidden");
  refreshIcons();
};
window.closeUploadModal = () => {
  uploadModal.classList.add("hidden");
  uploadForm.reset();
  fileLabel.textContent = "Klik atau seret file ke sini";
};

fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) {
    fileLabel.textContent = `${fileInput.files[0].name} (${formatBytes(fileInput.files[0].size)})`;
  }
});

// === AUTENTIKASI ===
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
  document.getElementById("user-role-desktop").textContent = allowed.role;
  showScreen("app");
  await loadDocuments();
}

document.getElementById("btn-login").addEventListener("click", async () => {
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

// === NAVIGASI & VIEW MODE ===
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentScope = btn.dataset.nav;
    document.querySelectorAll(".nav-btn").forEach((b) => {
      const isActive = b.dataset.nav === currentScope;
      if (b.closest("aside")) {
        b.className = `nav-btn w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition ${
          isActive ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white hover:bg-slate-800/60"
        }`;
      } else {
        b.className = `nav-btn shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
          isActive ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600"
        }`;
      }
    });
    renderDocuments();
  });
});

document.getElementById("view-grid").addEventListener("click", () => {
  viewMode = "grid";
  document.getElementById("view-grid").className = "p-1.5 rounded-lg bg-slate-100 text-slate-900 transition";
  document.getElementById("view-list").className = "p-1.5 rounded-lg text-slate-400 hover:text-slate-700 transition";
  renderDocuments();
});
document.getElementById("view-list").addEventListener("click", () => {
  viewMode = "list";
  document.getElementById("view-list").className = "p-1.5 rounded-lg bg-slate-100 text-slate-900 transition";
  document.getElementById("view-grid").className = "p-1.5 rounded-lg text-slate-400 hover:text-slate-700 transition";
  renderDocuments();
});

// === LOAD & RENDER DOKUMEN ===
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
  renderDocuments();
}

function updateStats() {
  const total = allDocuments.length;
  const shared = allDocuments.filter((d) => d.is_shared).length;
  const priv = total - shared;
  const totalBytes = allDocuments.reduce((acc, d) => acc + (d.file_size || 0), 0);
  const pct = Math.min(100, (totalBytes / MAX_STORAGE_BYTES) * 100);

  document.getElementById("stat-total").textContent = total;
  document.getElementById("stat-private").textContent = priv;
  document.getElementById("stat-shared").textContent = shared;
  document.getElementById("stat-size").textContent = formatBytes(totalBytes);

  document.getElementById("sidebar-storage-pct").textContent = `${pct.toFixed(1)}%`;
  document.getElementById("sidebar-storage-bar").style.width = `${Math.max(pct, totalBytes > 0 ? 2 : 0)}%`;
  document.getElementById("sidebar-storage-text").textContent = `${formatBytes(totalBytes)} dari 1 GB terpakai`;
}

function renderDocuments() {
  const q = searchInput.value.toLowerCase();
  const cat = filterCategory.value;

  const filtered = allDocuments.filter((doc) => {
    const matchScope =
      currentScope === "ALL" ||
      (currentScope === "SHARED" && doc.is_shared) ||
      (currentScope === "PRIVATE" && !doc.is_shared);
    const matchCat = cat === "ALL" || doc.category === cat;
    const matchQuery =
      doc.title.toLowerCase().includes(q) ||
      doc.file_name.toLowerCase().includes(q);
    return matchScope && matchCat && matchQuery;
  });

  if (viewMode === "grid") {
    docListEl.className = "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4";
  } else {
    docListEl.className = "flex flex-col gap-2.5";
  }

  if (filtered.length === 0) {
    docListEl.innerHTML = `
      <div class="col-span-full bg-white border border-dashed border-slate-300 rounded-3xl p-12 text-center">
        <div class="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3 text-slate-400">
          <i data-lucide="folder-search" class="w-6 h-6"></i>
        </div>
        <p class="text-sm font-semibold text-slate-700 mb-1">Tidak ada dokumen</p>
        <p class="text-xs text-slate-400">Ubah kata kunci pencarian atau upload dokumen baru.</p>
      </div>
    `;
    refreshIcons();
    return;
  }

  docListEl.innerHTML = filtered.map((doc) => {
    const visual = getFileVisual(doc.file_name);
    const canDelete = doc.owner_id === currentUser.id || userRole === "admin";
    const badge = doc.is_shared
      ? `<span class="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full"><i data-lucide="users" class="w-2.5 h-2.5"></i> Keluarga</span>`
      : `<span class="inline-flex items-center gap-1 text-[10px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full"><i data-lucide="lock" class="w-2.5 h-2.5"></i> Privat</span>`;

    if (viewMode === "list") {
      return `
        <div class="bg-white rounded-2xl border border-slate-200/80 hover:border-slate-300 p-3.5 sm:px-4 flex items-center justify-between gap-3 transition shadow-sm">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl ${visual.cls} flex items-center justify-center shrink-0">
              <i data-lucide="${visual.icon}" class="w-5 h-5"></i>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <h3 class="text-sm font-semibold text-slate-900 truncate">${doc.title}</h3>
                ${badge}
              </div>
              <p class="text-xs text-slate-400 truncate">${doc.category} • ${formatBytes(doc.file_size)} • ${formatDate(doc.created_at)}</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button onclick="openDocument('${doc.file_key}')" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition">Buka</button>
            ${canDelete ? `<button onclick="deleteDocument('${doc.id}', '${doc.file_key}')" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition" title="Hapus"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : ""}
          </div>
        </div>
      `;
    }

    return `
      <div class="group bg-white rounded-2xl border border-slate-200/80 hover:border-emerald-300 hover:shadow-md p-5 flex flex-col justify-between transition shadow-sm">
        <div>
          <div class="flex items-start justify-between gap-2 mb-3">
            <div class="w-11 h-11 rounded-xl ${visual.cls} flex items-center justify-center">
              <i data-lucide="${visual.icon}" class="w-5 h-5"></i>
            </div>
            ${badge}
          </div>
          <h3 class="text-sm font-bold text-slate-900 mb-1 line-clamp-1">${doc.title}</h3>
          <p class="text-xs text-slate-400 truncate mb-4">${doc.file_name}</p>
        </div>
        <div class="pt-3 border-t border-slate-100 flex items-center justify-between">
          <div class="text-[11px] text-slate-400">
            <span class="font-medium text-slate-600">${doc.category}</span> • ${formatBytes(doc.file_size)}
          </div>
          <div class="flex items-center gap-1">
            <button onclick="openDocument('${doc.file_key}')" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 text-xs font-semibold transition">
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i> Buka
            </button>
            ${canDelete ? `<button onclick="deleteDocument('${doc.id}', '${doc.file_key}')" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition" title="Hapus"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ""}
          </div>
        </div>
      </div>
    `;
  }).join("");
  refreshIcons();
}

searchInput.addEventListener("input", renderDocuments);
filterCategory.addEventListener("change", renderDocuments);

// === UPLOAD DOKUMEN ===
uploadForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("doc-title").value.trim();
  const category = document.getElementById("doc-category").value;
  const isShared = document.getElementById("doc-shared").checked;
  const file = fileInput.files[0];
  if (!file) return;

  btnUpload.disabled = true;
  btnUpload.innerHTML = `<span class="animate-pulse">Mengunggah...</span>`;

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
    showToast("Dokumen berhasil disimpan ke brankas.");
    await loadDocuments();
  } catch (err) {
    showToast("Gagal upload: " + err.message, "error");
  } finally {
    btnUpload.disabled = false;
    btnUpload.innerHTML = `<i data-lucide="check" class="w-4 h-4"></i><span>Simpan Dokumen</span>`;
    refreshIcons();
  }
});

// === BUKA & HAPUS ===
window.openDocument = async (fileKey) => {
  const { data, error } = await sb.storage.from(BUCKET_NAME).createSignedUrl(fileKey, 60);
  if (error) {
    showToast("Gagal membuka dokumen: " + error.message, "error");
    return;
  }
  window.open(data.signedUrl, "_blank");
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
  showToast("Dokumen telah dihapus.", "info");
  await loadDocuments();
};

refreshIcons();
initAuth();
