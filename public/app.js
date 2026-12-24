// === KONFIGURASI SUPABASE ===
const SUPABASE_URL = "https://jcreiuldnsdttwvusduf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjcmVpdWxkbnNkdHR3dnVzZHVmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMTQxMTAsImV4cCI6MjExMzU5MDExMH0.GCXgOlPBkPJ8k2Fp0InOoZ5pWVovbzOEPfQY7Arg6uM";
const BUCKET_NAME = "dokumen-pribadi";

const sb = window.sb.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// State global
let currentUser = null;
let userRole = "member";
let allDocuments = [];
let deferredPrompt = null;

// Elemen DOM
const loadingScreen = document.getElementById("loading-screen");
const loginScreen = document.getElementById("login-screen");
const deniedScreen = document.getElementById("denied-screen");
const appScreen = document.getElementById("app-screen");
const deniedEmailEl = document.getElementById("denied-email");
const userInfoEl = document.getElementById("user-info");
const docListEl = document.getElementById("doc-list");
const uploadForm = document.getElementById("upload-form");
const uploadStatus = document.getElementById("upload-status");
const btnUpload = document.getElementById("btn-upload");
const searchInput = document.getElementById("search-input");
const filterCategory = document.getElementById("filter-category");
const btnInstall = document.getElementById("btn-install");

// === INISIALISASI PWA ===
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  btnInstall.classList.remove("hidden");
});

btnInstall.addEventListener("click", async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  btnInstall.classList.add("hidden");
});

// === HELPER TAMPILAN ===
function showScreen(name) {
  loadingScreen.classList.add("hidden");
  loginScreen.classList.add("hidden");
  deniedScreen.classList.add("hidden");
  appScreen.classList.add("hidden");
  document.getElementById(`${name}-screen`).classList.remove("hidden");
}

function formatBytes(bytes) {
  if (!bytes) return "-";
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(0)} KB` : `${(kb / 1024).toFixed(2)} MB`;
}

// === AUTENTIKASI & WHITELIST ===
async function initAuth() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    showScreen("login");
    return;
  }

  currentUser = session.user;

  // Cek apakah email terdaftar di tabel allowed_users
  const { data: allowed, error } = await sb
    .from("allowed_users")
    .select("email, name, role")
    .eq("email", currentUser.email)
    .maybeSingle();

  if (error || !allowed) {
    deniedEmailEl.textContent = currentUser.email;
    showScreen("denied");
    return;
  }

  userRole = allowed.role;
  userInfoEl.textContent = `${allowed.name} (${allowed.role})`;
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

document.getElementById("btn-logout").addEventListener("click", handleLogout);
document.getElementById("btn-logout-denied").addEventListener("click", handleLogout);

// === AMBIL & TAMPILKAN DOKUMEN ===
async function loadDocuments() {
  docListEl.innerHTML = `<p class="text-xs text-slate-400 text-center py-6">Mengambil daftar dokumen...</p>`;
  const { data, error } = await sb
    .from("documents")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    docListEl.innerHTML = `<p class="text-xs text-red-500 text-center py-6">Gagal memuat: ${error.message}</p>`;
    return;
  }

  allDocuments = data || [];
  renderDocuments();
}

function renderDocuments() {
  const q = searchInput.value.toLowerCase();
  const cat = filterCategory.value;

  const filtered = allDocuments.filter((doc) => {
    const matchCat = cat === "ALL" || doc.category === cat;
    const matchQuery =
      doc.title.toLowerCase().includes(q) ||
      doc.file_name.toLowerCase().includes(q);
    return matchCat && matchQuery;
  });

  if (filtered.length === 0) {
    docListEl.innerHTML = `<div class="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-xs text-slate-400">Belum ada dokumen yang cocok.</div>`;
    return;
  }

  docListEl.innerHTML = filtered.map((doc) => {
    const canDelete = doc.owner_id === currentUser.id || userRole === "admin";
    const badgeShared = doc.is_shared
      ? `<span class="text-[10px] bg-green-50 text-green-700 px-2 py-0.5 rounded-full">Keluarga</span>`
      : `<span class="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">Privat</span>`;

    return `
      <div class="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 mb-0.5">
            <h3 class="text-sm font-medium truncate">${doc.title}</h3>
            ${badgeShared}
          </div>
          <p class="text-xs text-slate-400 truncate">
            ${doc.category} • ${formatBytes(doc.file_size)} • ${doc.file_name}
          </p>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button onclick="openDocument('${doc.file_key}')"
            class="text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg transition">
            Buka
          </button>
          ${canDelete ? `
          <button onclick="deleteDocument('${doc.id}', '${doc.file_key}')"
            class="text-xs font-medium bg-red-50 hover:bg-red-100 text-red-600 px-2.5 py-1.5 rounded-lg transition">
            Hapus
          </button>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

searchInput.addEventListener("input", renderDocuments);
filterCategory.addEventListener("change", renderDocuments);

// === UPLOAD DOKUMEN ===
uploadForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("doc-title").value.trim();
  const category = document.getElementById("doc-category").value;
  const isShared = document.getElementById("doc-shared").checked;
  const fileInput = document.getElementById("doc-file");
  const file = fileInput.files[0];

  if (!file) return;

  btnUpload.disabled = true;
  btnUpload.textContent = "Mengunggah...";
  uploadStatus.className = "text-xs text-slate-500 block";
  uploadStatus.textContent = "Sedang mengunggah ke penyimpanan aman...";

  try {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const fileKey = `${currentUser.id}/${Date.now()}_${safeName}`;

    // 1. Upload file ke Supabase Storage
    const { error: storageErr } = await sb.storage
      .from(BUCKET_NAME)
      .upload(fileKey, file);

    if (storageErr) throw storageErr;

    // 2. Simpan metadata ke tabel documents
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

    uploadForm.reset();
    uploadStatus.className = "text-xs text-green-700 block";
    uploadStatus.textContent = "Dokumen berhasil disimpan.";
    await loadDocuments();
  } catch (err) {
    uploadStatus.className = "text-xs text-red-600 block";
    uploadStatus.textContent = `Gagal: ${err.message}`;
  } finally {
    btnUpload.disabled = false;
    btnUpload.textContent = "Upload";
  }
});

// === BUKA / UNDUH FILE (SIGNED URL 60 DETIK) ===
window.openDocument = async (fileKey) => {
  const { data, error } = await sb.storage
    .from(BUCKET_NAME)
    .createSignedUrl(fileKey, 60);

  if (error) {
    alert("Gagal membuka file: " + error.message);
    return;
  }
  window.open(data.signedUrl, "_blank");
};

// === HAPUS DOKUMEN ===
window.deleteDocument = async (id, fileKey) => {
  if (!confirm("Yakin ingin menghapus dokumen ini secara permanen?")) return;

  const { error: storageErr } = await sb.storage
    .from(BUCKET_NAME)
    .remove([fileKey]);

  if (storageErr) {
    alert("Gagal hapus file: " + storageErr.message);
    return;
  }

  const { error: dbErr } = await sb
    .from("documents")
    .delete()
    .eq("id", id);

  if (dbErr) {
    alert("Gagal hapus data: " + dbErr.message);
    return;
  }

  await loadDocuments();
};

// Jalankan saat halaman dibuka
initAuth();
