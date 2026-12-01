/**
 * POS Kasir UMKM - Aplikasi Kasir, Produk, Laporan & Manajemen Pengguna (RBAC)
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  collection
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

(function () {
  "use strict";

  const ALL_MENU_ITEMS = [
    { id: "ganti-password", label: "Wajib Ganti Sandi", icon: "bi-key-fill", roles: ["ForcedPasswordChange"] },
    { id: "kasir", label: "Kasir (Transaksi)", icon: "bi-cart-check", roles: ["Admin", "Kasir"] },
    { id: "produk", label: "Produk & Stok", icon: "bi-box-seam", roles: ["Admin", "Kasir"] },
    { id: "laporan-penjualan", label: "Laporan Penjualan", icon: "bi-bar-chart-line", roles: ["Admin", "Kasir"] },
    { id: "laporan-stok", label: "Laporan Stok", icon: "bi-clipboard-data", roles: ["Admin", "Kasir"] },
    { id: "pengguna", label: "Manajemen Pengguna", icon: "bi-people", roles: ["Admin"] },
    { id: "matriks-akses", label: "Matriks Hak Akses", icon: "bi-shield-check", roles: ["Admin", "Kasir"] },
    { id: "login", label: "Info Sesi / Login", icon: "bi-person-lock", roles: ["Guest"] }
  ];

  const DEFAULT_ADMIN_SHA256 =
    "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9";

  async function hashPassword(str) {
    const input = String(str || "");
    if (globalThis.crypto && globalThis.crypto.subtle) {
      const encoder = new TextEncoder();
      const data = encoder.encode(input);
      const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return "sha256_" + hex;
    }
    let hash = 0;
    for (let i = 0; i < input.length; i++) {
      hash = (hash << 5) - hash + input.charCodeAt(i);
      hash |= 0;
    }
    return "h_" + Math.abs(hash).toString(16);
  }

  function createSampleUsers() {
    return [
      {
        id: "usr-admin-default",
        fullName: "Admin Default",
        email: "admin@umkm.id",
        passwordHash: "sha256_" + DEFAULT_ADMIN_SHA256,
        role: "Admin",
        active: true,
        mustChangePassword: false,
        createdAt: "2026-01-10T08:00:00.000Z"
      }
    ];
  }

  function createSampleProducts() {
    return [
      { id: "prd-1", sku: "KOP-01", name: "Kopi Susu Gula Aren", category: "Minuman", costPrice: 7500, sellPrice: 15000, stock: 28, minStock: 8 },
      { id: "prd-2", sku: "RTI-02", name: "Roti Bakar Coklat", category: "Makanan", costPrice: 6500, sellPrice: 14000, stock: 6, minStock: 6 },
      { id: "prd-3", sku: "NSG-03", name: "Nasi Goreng Spesial", category: "Makanan", costPrice: 11000, sellPrice: 22000, stock: 15, minStock: 5 },
      { id: "prd-4", sku: "AIR-04", name: "Air Mineral 600ml", category: "Minuman", costPrice: 2000, sellPrice: 4000, stock: 42, minStock: 12 },
      { id: "prd-5", sku: "SNK-05", name: "Keripik Singkong Balado", category: "Snack", costPrice: 6000, sellPrice: 12000, stock: 0, minStock: 5 },
      { id: "prd-6", sku: "TEH-06", name: "Teh Tarik Hangat", category: "Minuman", costPrice: 4500, sellPrice: 10000, stock: 4, minStock: 8 },
      { id: "prd-7", sku: "MIE-07", name: "Mie Ayam Bakso Pangsit", category: "Makanan", costPrice: 9500, sellPrice: 18000, stock: 14, minStock: 5 },
      { id: "prd-8", sku: "SNK-08", name: "Pisang Goreng Keju Susu", category: "Snack", costPrice: 5500, sellPrice: 12500, stock: 9, minStock: 5 }
    ];
  }

  function createSampleSales() {
    return [];
  }

  const state = {
    activeView: "login",
    currentUser: null,
    branding: {
      name: "POS Kasir UMKM",
      logoIcon: "bi-shop-window",
      logoDataUrl: ""
    },
    users: [],
    activityLogs: [],
    products: [],
    sales: [],
    cart: [],
    loginAttempts: 0,
    loginLockUntil: 0,
    posSearch: "",
    posCategory: "ALL",
    manageSearch: "",
    manageCategory: "ALL",
    salesStartDate: "",
    salesEndDate: "",
    salesPayment: "ALL",
    stockStatusFilter: "ALL",
    cloudReady: false,
    db: null,
    auth: null,
    appId: "default-app-id"
  };

  let productFormModalInstance = null;
  let stockAdjustModalInstance = null;
  let receiptModalInstance = null;
  let userFormModalInstance = null;

  const LOCAL_KEYS = {
    products: "pos_umkm_products_v1",
    sales: "pos_umkm_sales_v1",
    users: "pos_umkm_users_v1",
    branding: "pos_umkm_branding_v1",
    logs: "pos_umkm_activity_logs_v1"
  };

  function readLocalJson(key, fallback) {
    try {
      if (typeof globalThis.localStorage === "undefined") return fallback;
      const raw = globalThis.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function writeLocalJson(key, value) {
    try {
      if (typeof globalThis.localStorage === "undefined") return;
      globalThis.localStorage.setItem(key, JSON.stringify(value));
    } catch (_err) {
      // Ignore storage quota or private-mode errors safely
    }
  }

  function hydrateFromLocalStorage() {
    const storedUsers = readLocalJson(LOCAL_KEYS.users, null);
    if (Array.isArray(storedUsers) && storedUsers.length > 0) {
      state.users = storedUsers;
    }
    const storedProducts = readLocalJson(LOCAL_KEYS.products, null);
    if (Array.isArray(storedProducts) && storedProducts.length > 0) {
      state.products = storedProducts;
    }
    const storedSales = readLocalJson(LOCAL_KEYS.sales, null);
    if (Array.isArray(storedSales)) {
      state.sales = storedSales;
    }
    const storedBranding = readLocalJson(LOCAL_KEYS.branding, null);
    if (storedBranding && typeof storedBranding === "object") {
      state.branding = {
        name: String(storedBranding.name || "POS Kasir UMKM"),
        logoIcon: String(storedBranding.logoIcon || "bi-shop-window"),
        logoDataUrl: String(storedBranding.logoDataUrl || "")
      };
    }
    const storedLogs = readLocalJson(LOCAL_KEYS.logs, null);
    if (Array.isArray(storedLogs)) {
      state.activityLogs = storedLogs;
    }
  }

  async function initCloudBackend() {
    const statusTitle = document.getElementById("storageStatusTitle");
    const statusDesc = document.getElementById("storageStatusDesc");
    const statusIcon = document.getElementById("storageStatusIcon");

    try {
      if (typeof __firebase_config !== "undefined" && __firebase_config) {
        const firebaseConfig = JSON.parse(__firebase_config);
        state.appId = typeof __app_id !== "undefined" ? __app_id : "default-app-id";
        const app = initializeApp(firebaseConfig);
        state.auth = getAuth(app);
        state.db = getFirestore(app);

        if (typeof __initial_auth_token !== "undefined" && __initial_auth_token) {
          await signInWithCustomToken(state.auth, __initial_auth_token);
        } else {
          await signInAnonymously(state.auth);
        }

        await new Promise((resolve) => {
          const unsub = onAuthStateChanged(state.auth, (user) => {
            if (user) {
              state.cloudReady = true;
              unsub();
              resolve();
            }
          });
        });

        await syncFromCloud();

        if (statusTitle) statusTitle.textContent = "Sinkronisasi Cloud Aktif";
        if (statusDesc) statusDesc.textContent = "Data pengguna, produk, dan transaksi tersinkron otomatis ke server cloud & lokal.";
        if (statusIcon) statusIcon.className = "bi bi-cloud-check-fill text-success";
        return;
      }
    } catch (err) {
      console.warn("Mode cloud tidak aktif, beralih ke penyimpanan lokal browser:", err);
    }

    if (statusTitle) statusTitle.textContent = "Penyimpanan Lokal Aktif";
    if (statusDesc) statusDesc.textContent = "Data tersimpan di browser (localStorage) dengan ekspor CSV & log aktivitas.";
    if (statusIcon) statusIcon.className = "bi bi-hdd-check-fill text-primary";
  }

  async function syncFromCloud() {
    if (!state.cloudReady || !state.db || !state.auth?.currentUser) return;
    try {
      const baseCol = (name) => collection(state.db, "artifacts", state.appId, "public", "data", name);
      const [prodSnap, salesSnap, usersSnap] = await Promise.all([
        getDocs(baseCol("pos_products")),
        getDocs(baseCol("pos_sales")),
        getDocs(baseCol("pos_users"))
      ]);

      if (!prodSnap.empty) {
        state.products = prodSnap.docs.map((d) => d.data());
        writeLocalJson(LOCAL_KEYS.products, state.products);
      } else {
        await persistAllProductsToCloud();
      }

      if (!salesSnap.empty) {
        state.sales = salesSnap.docs
          .map((d) => d.data())
          .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
        writeLocalJson(LOCAL_KEYS.sales, state.sales);
      } else {
        await persistAllSalesToCloud();
      }

      if (!usersSnap.empty) {
        state.users = usersSnap.docs.map((d) => d.data());
        writeLocalJson(LOCAL_KEYS.users, state.users);
      } else {
        await persistAllUsersToCloud();
      }
    } catch (err) {
      console.error("Gagal sinkronisasi awal:", err);
    }
  }

  async function saveProducts(deletedId = null) {
    writeLocalJson(LOCAL_KEYS.products, state.products);
    if (!state.cloudReady || !state.db || !state.auth?.currentUser) return;
    if (deletedId) {
      try {
        await deleteDoc(doc(state.db, "artifacts", state.appId, "public", "data", "pos_products", deletedId));
      } catch (err) {
        console.error("Gagal menghapus produk di cloud:", err);
      }
    }
    await persistAllProductsToCloud();
  }

  async function persistAllProductsToCloud() {
    try {
      for (const p of state.products) {
        await setDoc(doc(state.db, "artifacts", state.appId, "public", "data", "pos_products", p.id), p);
      }
    } catch (err) {
      console.error("Gagal menyimpan produk ke cloud:", err);
    }
  }

  async function saveSales(latestSale = null) {
    writeLocalJson(LOCAL_KEYS.sales, state.sales);
    if (!state.cloudReady || !state.db || !state.auth?.currentUser) return;
    if (latestSale) {
      try {
        await setDoc(doc(state.db, "artifacts", state.appId, "public", "data", "pos_sales", latestSale.id), latestSale);
      } catch (err) {
        console.error("Gagal menyimpan transaksi ke cloud:", err);
      }
    } else {
      await persistAllSalesToCloud();
    }
  }

  async function persistAllSalesToCloud() {
    try {
      for (const s of state.sales) {
        await setDoc(doc(state.db, "artifacts", state.appId, "public", "data", "pos_sales", s.id), s);
      }
    } catch (err) {
      console.error("Gagal menyimpan daftar transaksi:", err);
    }
  }

  async function saveUsers(deletedId = null) {
    writeLocalJson(LOCAL_KEYS.users, state.users);
    if (!state.cloudReady || !state.db || !state.auth?.currentUser) return;
    if (deletedId) {
      try {
        await deleteDoc(doc(state.db, "artifacts", state.appId, "public", "data", "pos_users", deletedId));
      } catch (err) {
        console.error("Gagal menghapus pengguna di cloud:", err);
      }
    }
    await persistAllUsersToCloud();
  }

  async function persistAllUsersToCloud() {
    try {
      for (const u of state.users) {
        await setDoc(doc(state.db, "artifacts", state.appId, "public", "data", "pos_users", u.id), u);
      }
    } catch (err) {
      console.error("Gagal menyimpan pengguna:", err);
    }
  }

  function escapeHtml(value) {
    const str = String(value ?? "");
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatRupiah(num) {
    const safeNum = Number.isFinite(Number(num)) ? Math.round(Number(num)) : 0;
    return "Rp " + safeNum.toLocaleString("id-ID");
  }

  function formatDateTimeId(isoString) {
    try {
      const d = new Date(isoString);
      if (Number.isNaN(d.getTime())) return String(isoString || "-");
      return d.toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (_err) {
      return String(isoString || "-");
    }
  }

  function getTodayDateInputValue() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function showToast(message, variant = "primary") {
    const stack = document.getElementById("toastStack");
    if (!stack) return;

    const toastEl = document.createElement("div");
    toastEl.className = `toast align-items-center text-bg-${variant} border-0 shadow mb-2`;
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");
    toastEl.setAttribute("aria-atomic", "true");

    const bodyDiv = document.createElement("div");
    bodyDiv.className = "d-flex";

    const msgDiv = document.createElement("div");
    msgDiv.className = "toast-body fw-medium";
    msgDiv.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn-close btn-close-white me-2 m-auto";
    closeBtn.setAttribute("data-bs-dismiss", "toast");
    closeBtn.setAttribute("aria-label", "Tutup notifikasi");

    bodyDiv.appendChild(msgDiv);
    bodyDiv.appendChild(closeBtn);
    toastEl.appendChild(bodyDiv);
    stack.appendChild(toastEl);

    const bsToast = new bootstrap.Toast(toastEl, { delay: 2800 });
    bsToast.show();
    toastEl.addEventListener("hidden.bs.toast", () => toastEl.remove());
  }

  function isAdmin() {
    return state.currentUser?.role === "Admin";
  }

  function requiresPasswordChange() {
    return Boolean(state.currentUser?.mustChangePassword);
  }

  function getAllowedMenuItems() {
    if (!state.currentUser) {
      return ALL_MENU_ITEMS.filter((item) => item.roles.includes("Guest"));
    }
    if (requiresPasswordChange()) {
      return ALL_MENU_ITEMS.filter((item) => item.roles.includes("ForcedPasswordChange"));
    }
    const role = state.currentUser.role;
    return ALL_MENU_ITEMS.filter((item) => item.roles.includes(role));
  }

  function renderGlobalSecurityBanner() {
    const area = document.getElementById("globalAlertArea");
    if (!area) return;

    if (state.currentUser && requiresPasswordChange()) {
      area.innerHTML = `
        <div class="alert alert-warning border-warning shadow-sm d-flex flex-wrap align-items-center justify-content-between gap-2 mb-0" role="alert">
          <div class="small">
            <i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>
            <strong>Peringatan Keamanan:</strong> Akun <strong>${escapeHtml(state.currentUser.fullName)}</strong> (${escapeHtml(state.currentUser.role)}) masih menggunakan kata sandi awal. Silakan ganti kata sandi Anda terlebih dahulu.
          </div>
          <button type="button" class="btn btn-sm btn-warning text-dark fw-semibold" id="btnBannerGoChangePass">
            Ganti Kata Sandi Sekarang
          </button>
        </div>
      `;
      document.getElementById("btnBannerGoChangePass")?.addEventListener("click", () => {
        switchView("ganti-password");
      });
      return;
    }

    if (isAdmin() && state.currentUser?.usingDefaultAdminPass) {
      area.innerHTML = `
        <div class="alert alert-warning border-warning shadow-sm d-flex flex-wrap align-items-center justify-content-between gap-2 mb-0" role="alert">
          <div class="small">
            <i class="bi bi-shield-exclamation me-1" aria-hidden="true"></i>
            <strong>Peringatan Admin:</strong> Anda sedang masuk dengan kata sandi bawaan Admin. Segera ganti kata sandi Anda melalui menu <strong>Manajemen Pengguna</strong> agar akun lebih aman.
          </div>
          <button type="button" class="btn btn-sm btn-dark fw-semibold" id="btnBannerGoUsers">
            Ke Manajemen Pengguna
          </button>
        </div>
      `;
      document.getElementById("btnBannerGoUsers")?.addEventListener("click", () => {
        switchView("pengguna");
      });
      return;
    }

    area.innerHTML = "";
  }

  function recordUserActivity(action, detail, actorOverride = null) {
    const actor = actorOverride || state.currentUser;
    const entry = {
      id: "log-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      timestamp: new Date().toISOString(),
      userId: actor?.id || "-",
      userName: actor?.fullName || "Tamu / Belum Login",
      role: actor?.role || "Guest",
      action: String(action || "Aktivitas"),
      detail: String(detail || "-")
    };
    state.activityLogs.unshift(entry);
    if (state.activityLogs.length > 200) {
      state.activityLogs = state.activityLogs.slice(0, 200);
    }
    writeLocalJson(LOCAL_KEYS.logs, state.activityLogs);
    if (state.activeView === "pengguna" && isAdmin()) {
      renderUserActivityLogTable();
    }
  }

  function updateNavbarUserUI() {
    const badgeBox = document.getElementById("activeUserBadgeBox");
    const nameEl = document.getElementById("navUserName");
    const roleEl = document.getElementById("navUserRole");
    const authSlot = document.getElementById("navbarAuthSlot");
    const isStaffSession =
      Boolean(state.currentUser) &&
      (state.currentUser.role === "Admin" || state.currentUser.role === "Kasir");

    document.body.classList.toggle("is-logged-in", isStaffSession);

    if (authSlot) {
      authSlot.innerHTML = "";
    }

    if (state.currentUser) {
      badgeBox.classList.remove("d-none");
      badgeBox.classList.add("d-lg-flex");
      nameEl.textContent = state.currentUser.fullName;
      roleEl.textContent = state.currentUser.role;
      roleEl.className =
        state.currentUser.role === "Admin"
          ? "badge text-bg-warning text-dark"
          : "badge text-bg-info text-dark";

      if (authSlot) {
        const logoutBtn = document.createElement("button");
        logoutBtn.type = "button";
        logoutBtn.id = "btnNavbarAuthAction";
        logoutBtn.className = "btn btn-sm btn-danger fw-semibold";
        logoutBtn.setAttribute("aria-label", "Logout");
        logoutBtn.setAttribute("title", "Logout");
        logoutBtn.innerHTML = `<i class="bi bi-box-arrow-right me-sm-1" aria-hidden="true"></i><span class="logout-label">Logout</span>`;
        logoutBtn.addEventListener("click", logoutCurrentUser);
        authSlot.appendChild(logoutBtn);
      }
    } else {
      badgeBox.classList.add("d-none");
      badgeBox.classList.remove("d-lg-flex");
    }
  }

  function normalizeUploadedLogoDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const targetSize = 256;
          const canvas = document.createElement("canvas");
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas tidak tersedia"));
            return;
          }

          const srcW = img.naturalWidth || img.width || targetSize;
          const srcH = img.naturalHeight || img.height || targetSize;
          const scale = Math.max(targetSize / srcW, targetSize / srcH);
          const drawW = srcW * scale;
          const drawH = srcH * scale;
          const offsetX = (targetSize - drawW) / 2;
          const offsetY = (targetSize - drawH) / 2;

          ctx.clearRect(0, 0, targetSize, targetSize);
          ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
          resolve(canvas.toDataURL("image/png"));
        };
        img.onerror = () => reject(new Error("File gambar tidak valid"));
        img.src = String(reader.result || "");
      };
      reader.onerror = () => reject(new Error("Gagal membaca file"));
      reader.readAsDataURL(file);
    });
  }

  const LOGO_ICON_LABELS = {
    "bi-shop-window": "Toko / Etalase",
    "bi-cart-check-fill": "Keranjang Kasir",
    "bi-cup-hot-fill": "Kafe / Kedai Kopi",
    "bi-bag-heart-fill": "Butik / Retail",
    "bi-building-store": "Minimarket"
  };

  function syncAutoDeviceLayout() {
    const isMobile = window.innerWidth < 992;
    document.body.classList.toggle("is-mobile-layout", isMobile);
    document.body.classList.toggle("is-desktop-layout", !isMobile);

    const badgeEl = document.getElementById("deviceLayoutModeBadge");
    if (badgeEl) {
      badgeEl.textContent = isMobile
        ? "Auto Layout: Mode Handphone (< 992px)"
        : "Auto Layout: Mode Desktop (≥ 992px)";
    }
  }

  function renderBrandVisualInto(frameEl, brand, draftLogoUrl = null) {
    if (!frameEl) return;
    const activeUrl = draftLogoUrl !== null ? draftLogoUrl : brand.logoDataUrl || "";
    const iconClass = LOGO_ICON_LABELS[brand.logoIcon] ? brand.logoIcon : "bi-shop-window";

    if (activeUrl) {
      frameEl.innerHTML = `<img src="${escapeHtml(activeUrl)}" alt="Logo ${escapeHtml(brand.name)}" class="brand-logo-img" />`;
    } else {
      frameEl.innerHTML = `<i class="bi ${escapeHtml(iconClass)}"></i>`;
    }
  }

  function applyBrandingUI() {
    const brand = state.branding || {
      name: "POS Kasir UMKM",
      logoIcon: "bi-shop-window",
      logoDataUrl: ""
    };
    const titleEl = document.getElementById("brandTitleText");
    const frameEl = document.getElementById("brandLogoFrame");
    const statusEl = document.getElementById("brandLogoUploadStatus");

    if (titleEl) titleEl.textContent = brand.name;
    renderBrandVisualInto(frameEl, brand);

    if (statusEl) {
      const modeText = brand.logoDataUrl
        ? "Logo file aktif & otomatis disesuaikan (256×256 px)."
        : `Logo bawaan (${LOGO_ICON_LABELS[brand.logoIcon] || "Toko / Etalase"}) aktif.`;
      statusEl.innerHTML = `<i class="bi bi-aspect-ratio text-primary" aria-hidden="true"></i><span>${escapeHtml(modeText)} Layout menyesuaikan Desktop &amp; Handphone otomatis.</span>`;
    }

    document.title = `${brand.name} — Transaksi, Produk & Laporan`;

    const adminCard = document.getElementById("adminBrandingSettingsCard");
    if (adminCard) {
      adminCard.classList.toggle("d-none", !isAdmin());
    }

    const nameInput = document.getElementById("brandNameInput");
    const logoSelect = document.getElementById("brandLogoSelect");
    if (nameInput) nameInput.value = brand.name;
    if (logoSelect) logoSelect.value = brand.logoIcon || "bi-shop-window";

    syncAutoDeviceLayout();
  }

  async function handleBrandingSubmit(e) {
    e.preventDefault();
    if (!isAdmin()) {
      showToast("Hanya Admin yang dapat mengubah nama POS dan logo.", "warning");
      return;
    }

    const nameInput = document.getElementById("brandNameInput");
    const logoSelect = document.getElementById("brandLogoSelect");
    const fileInput = document.getElementById("brandLogoFileInput");

    const name = String(nameInput?.value || "").trim();
    const allowedIcons = [
      "bi-shop-window",
      "bi-cart-check-fill",
      "bi-cup-hot-fill",
      "bi-bag-heart-fill",
      "bi-building-store"
    ];
    const logoIcon = allowedIcons.includes(logoSelect?.value) ? logoSelect.value : "bi-shop-window";

    if (!name) {
      showToast("Nama POS / Toko wajib diisi.", "danger");
      nameInput?.focus();
      return;
    }

    let logoDataUrl = state.branding?.logoDataUrl || "";
    const uploadedFile = fileInput?.files?.[0];
    if (uploadedFile) {
      if (!uploadedFile.type.startsWith("image/")) {
        showToast("Pilih file gambar yang valid (PNG, JPG, WEBP, atau GIF).", "danger");
        return;
      }
      try {
        logoDataUrl = await normalizeUploadedLogoDataUrl(uploadedFile);
      } catch (_err) {
        showToast("Gagal memproses file logo yang diunggah.", "danger");
        return;
      }
    }

    state.branding = { name, logoIcon, logoDataUrl };
    writeLocalJson(LOCAL_KEYS.branding, state.branding);
    if (fileInput) fileInput.value = "";
    applyBrandingUI();
    recordUserActivity(
      "Ubah Identitas POS",
      `Mengubah nama POS menjadi "${name}"${logoDataUrl ? " dengan logo unggahan" : ` & ikon (${logoIcon})`}`
    );
    showToast("Nama POS, logo, dan struk berhasil diperbarui.", "success");
  }

  function resetBrandingDefault() {
    if (!isAdmin()) return;
    const fileInput = document.getElementById("brandLogoFileInput");
    if (fileInput) fileInput.value = "";
    state.branding = {
      name: "POS Kasir UMKM",
      logoIcon: "bi-shop-window",
      logoDataUrl: ""
    };
    writeLocalJson(LOCAL_KEYS.branding, state.branding);
    applyBrandingUI();
    recordUserActivity("Reset Identitas POS", "Mengembalikan nama POS dan logo ke pengaturan awal");
    showToast("Nama POS dan logo dikembalikan ke pengaturan awal.", "info");
  }

  function updateRealtimeClock() {
    const datePartEl = document.getElementById("clockDatePart");
    const timePartEl = document.getElementById("clockTimePart");
    if (!datePartEl || !timePartEl) return;
    const now = new Date();
    const isMobile = window.innerWidth < 576;
    const tanggal = now.toLocaleDateString("id-ID", {
      weekday: isMobile ? undefined : "short",
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
    const jam = now.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    datePartEl.textContent = tanggal;
    timePartEl.textContent = jam;
  }

  function updateLoginSessionGateUI() {
    const noticeEl = document.getElementById("alreadyLoggedInNotice");
    const formWrapperEl = document.getElementById("loginFormWrapper");
    const sessionUserInfoEl = document.getElementById("activeSessionUserInfo");
    const emailInput = document.getElementById("loginEmailInput");
    const passInput = document.getElementById("loginPasswordInput");
    const submitBtn = document.getElementById("btnSubmitLogin");

    if (!noticeEl || !formWrapperEl) return;

    if (state.currentUser) {
      noticeEl.classList.remove("d-none");
      formWrapperEl.classList.add("d-none");
      if (sessionUserInfoEl) {
        sessionUserInfoEl.textContent = `${state.currentUser.fullName} (${state.currentUser.role})`;
      }
      if (emailInput) {
        emailInput.value = "";
        emailInput.disabled = true;
      }
      if (passInput) {
        passInput.value = "";
        passInput.disabled = true;
      }
      if (submitBtn) submitBtn.disabled = true;
    } else {
      noticeEl.classList.add("d-none");
      formWrapperEl.classList.remove("d-none");
      if (emailInput) emailInput.disabled = false;
      if (passInput) passInput.disabled = false;
      refreshLoginLockoutUI();
    }
  }

  function refreshLoginLockoutUI() {
    const alertEl = document.getElementById("loginLockoutAlert");
    const textEl = document.getElementById("loginLockoutText");
    const submitBtn = document.getElementById("btnSubmitLogin");
    const now = Date.now();

    if (!alertEl || !textEl || !submitBtn) return;

    if (state.currentUser) {
      alertEl.classList.add("d-none");
      submitBtn.disabled = true;
      return;
    }

    if (state.loginLockUntil > now) {
      const remainingSec = Math.ceil((state.loginLockUntil - now) / 1000);
      textEl.textContent = `Terlalu banyak percobaan login gagal. Coba lagi dalam ${remainingSec} detik.`;
      alertEl.classList.remove("d-none");
      submitBtn.disabled = true;
    } else {
      if (state.loginLockUntil !== 0 && now >= state.loginLockUntil) {
        state.loginLockUntil = 0;
        state.loginAttempts = 0;
      }
      alertEl.classList.add("d-none");
      submitBtn.disabled = false;
    }
  }

  async function loginWithCredentials(emailOrUser, plainPassword) {
    if (state.currentUser) {
      updateLoginSessionGateUI();
      showToast(`Pengguna "${state.currentUser.fullName}" sedang login. Logout terlebih dahulu sebelum login ulang.`, "warning");
      return false;
    }

    refreshLoginLockoutUI();
    const now = Date.now();
    if (state.loginLockUntil > now) {
      const remainingSec = Math.ceil((state.loginLockUntil - now) / 1000);
      showToast(`Login dikunci sementara. Tunggu ${remainingSec} detik.`, "danger");
      return false;
    }

    const key = String(emailOrUser || "").trim().toLowerCase();
    const password = String(plainPassword || "");

    if (!key || password.length < 4) {
      showToast("Masukkan email/username dan kata sandi (minimal 4 karakter).", "danger");
      return false;
    }

    const passHash = await hashPassword(password);
    const found = state.users.find(
      (u) => String(u.email || "").trim().toLowerCase() === key && u.passwordHash === passHash
    );

    if (!found) {
      state.loginAttempts += 1;
      if (state.loginAttempts >= 5) {
        state.loginLockUntil = Date.now() + 30000;
        refreshLoginLockoutUI();
        showToast("5x percobaan login gagal. Login dikunci sementara 30 detik.", "danger");
      } else {
        const sisa = 5 - state.loginAttempts;
        showToast(`Kredensial tidak valid. Sisa percobaan: ${sisa}x.`, "danger");
      }
      return false;
    }

    if (!found.active) {
      showToast("Akun Anda sedang dinonaktifkan oleh Admin.", "warning");
      return false;
    }

    if (found.role !== "Admin" && found.role !== "Kasir") {
      showToast("Peran akun tidak valid.", "danger");
      return false;
    }

    state.loginAttempts = 0;
    state.loginLockUntil = 0;
    refreshLoginLockoutUI();

    const isDefaultAdminPass =
      found.role === "Admin" && passHash === "sha256_" + DEFAULT_ADMIN_SHA256;
    const mustChange = Boolean(found.mustChangePassword);

    state.currentUser = {
      id: found.id,
      fullName: found.fullName,
      email: found.email,
      role: found.role,
      active: true,
      mustChangePassword: mustChange,
      usingDefaultAdminPass: isDefaultAdminPass
    };

    recordUserActivity("Login", `Masuk ke sistem (${found.email})`, state.currentUser);

    const passInput = document.getElementById("loginPasswordInput");
    if (passInput) passInput.value = "";

    updateNavbarUserUI();
    updateLoginSessionGateUI();
    renderGlobalSecurityBanner();

    if (mustChange) {
      showToast("Silakan ganti kata sandi terlebih dahulu sebelum menggunakan aplikasi.", "warning");
      switchView("ganti-password");
      return true;
    }

    if (isDefaultAdminPass) {
      showToast("Peringatan: Segera ganti kata sandi bawaan Admin demi keamanan.", "warning");
    } else {
      showToast(`Selamat datang, ${found.fullName} (${found.role})!`, "success");
    }
    switchView("kasir");
    return true;
  }

  async function handleForceChangePasswordSubmit(e) {
    e.preventDefault();
    if (!state.currentUser) {
      switchView("login");
      return;
    }

    const currentPass = document.getElementById("currentPasswordForceInput")?.value || "";
    const newPass = document.getElementById("newPasswordForceInput")?.value || "";
    const confirmPass = document.getElementById("confirmPasswordForceInput")?.value || "";

    if (currentPass.length < 4 || newPass.length < 4) {
      showToast("Kata sandi minimal 4 karakter.", "danger");
      return;
    }
    if (newPass !== confirmPass) {
      showToast("Konfirmasi kata sandi baru tidak cocok.", "danger");
      return;
    }
    if (currentPass === newPass) {
      showToast("Kata sandi baru harus berbeda dari kata sandi saat ini.", "warning");
      return;
    }

    const userIdx = state.users.findIndex((u) => u.id === state.currentUser.id);
    if (userIdx === -1) {
      showToast("Akun pengguna tidak ditemukan.", "danger");
      return;
    }

    const currentHash = await hashPassword(currentPass);
    if (state.users[userIdx].passwordHash !== currentHash) {
      showToast("Kata sandi saat ini salah.", "danger");
      return;
    }

    state.users[userIdx].passwordHash = await hashPassword(newPass);
    state.users[userIdx].mustChangePassword = false;

    state.currentUser.mustChangePassword = false;
    state.currentUser.usingDefaultAdminPass = false;

    recordUserActivity("Ganti Password", `Berhasil mengganti kata sandi akun (${state.users[userIdx].email})`);
    await saveUsers();

    document.getElementById("forceChangePasswordForm")?.reset();
    updateNavbarUserUI();
    renderGlobalSecurityBanner();
    showToast("Kata sandi berhasil diperbarui. Selamat menggunakan aplikasi!", "success");
    switchView("kasir");
  }

  function logoutCurrentUser() {
    setMobileSidebarOpen(false);
    const previousUser = state.currentUser ? { ...state.currentUser } : null;
    if (previousUser) {
      recordUserActivity("Logout", `Keluar dari sesi (${previousUser.email})`, previousUser);
    }
    state.currentUser = null;
    state.cart = [];
    updateNavbarUserUI();
    updateLoginSessionGateUI();
    renderGlobalSecurityBanner();
    showToast("Anda telah keluar dari sesi aplikasi.", "info");
    switchView("login");
  }

  function renderMenus() {
    const allowedMenus = getAllowedMenuItems();
    const container = document.getElementById("desktopMenuList");
    if (!container) return;
    container.innerHTML = "";

    allowedMenus.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `nav-menu-btn ${state.activeView === item.id ? "active" : ""}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(state.activeView === item.id));
      btn.innerHTML = `<i class="bi ${escapeHtml(item.icon)} fs-5" aria-hidden="true"></i><span>${escapeHtml(item.label)}</span>`;
      btn.addEventListener("click", () => {
        switchView(item.id);
      });
      container.appendChild(btn);
    });
  }

  function setMobileSidebarOpen(isOpen) {
    const canOpen = Boolean(isOpen) && Boolean(state.currentUser) && state.activeView !== "login";
    document.body.classList.toggle("mobile-sidebar-open", canOpen);
    const toggleBtn = document.getElementById("btnToggleMobileSidebar");
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", String(canOpen));
    }
  }

  function switchView(viewId) {
    setMobileSidebarOpen(false);
    if (!state.currentUser && viewId !== "login") {
      state.activeView = "login";
    } else if (state.currentUser && requiresPasswordChange()) {
      state.activeView = "ganti-password";
    } else {
      const allowed = getAllowedMenuItems();
      const isAllowed = allowed.some((m) => m.id === viewId);
      state.activeView = isAllowed ? viewId : (allowed[0]?.id || "login");
    }

    document.querySelectorAll(".app-view").forEach((sec) => {
      sec.classList.toggle("d-none", sec.id !== `view-${state.activeView}`);
    });

    document.querySelectorAll("[data-bottom-nav]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-bottom-nav") === state.activeView);
    });

    const isStaffSession =
      Boolean(state.currentUser) &&
      (state.currentUser.role === "Admin" || state.currentUser.role === "Kasir");
    document.body.classList.toggle("is-logged-in", isStaffSession);
    document.body.classList.toggle("is-login-screen", state.activeView === "login");

    renderMenus();
    renderGlobalSecurityBanner();
    applyBrandingUI();
    renderActiveViewData();
  }

  function renderActiveViewData() {
    if (state.activeView === "login") {
      updateLoginSessionGateUI();
    } else if (state.activeView === "ganti-password") {
      const labelEl = document.getElementById("forceChangeUserName");
      if (labelEl && state.currentUser) {
        labelEl.textContent = `${state.currentUser.fullName} (${state.currentUser.role})`;
      }
    } else if (state.activeView === "kasir") {
      renderPosSearchResults();
      renderCart();
    } else if (state.activeView === "produk") {
      populateCategorySelect("productManageCategory", state.manageCategory);
      renderProductManageTable();
      const readonlyNotice = document.getElementById("kasirProductReadonlyNotice");
      const addBtn = document.getElementById("btnOpenAddProductModal");
      if (readonlyNotice) readonlyNotice.classList.toggle("d-none", isAdmin());
      if (addBtn) addBtn.classList.toggle("d-none", !isAdmin());
    } else if (state.activeView === "laporan-penjualan") {
      renderSalesReport();
    } else if (state.activeView === "laporan-stok") {
      renderStockReport();
    } else if (state.activeView === "pengguna") {
      renderUserManageTable();
      renderUserActivityLogTable();
    }
  }

  function populateCategorySelect(selectId, currentValue) {
    const select = document.getElementById(selectId);
    if (!select) return;
    const categories = Array.from(new Set(state.products.map((p) => p.category).filter(Boolean))).sort();
    select.innerHTML = `<option value="ALL">Semua Kategori</option>` + categories
      .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
      .join("");
    select.value = categories.includes(currentValue) ? currentValue : "ALL";
  }

  function getMatchingPosProducts(keyword = "") {
    const q = String(keyword || "").trim().toLowerCase();
    if (!q) return [];

    return state.products
      .filter(
        (p) =>
          String(p.name || "").toLowerCase().includes(q) ||
          String(p.sku || "").toLowerCase().includes(q) ||
          String(p.category || "").toLowerCase().includes(q)
      )
      .slice(0, 8);
  }

  function renderPosSearchResults() {
    const input = document.getElementById("posSearchProductInput");
    const box = document.getElementById("posSearchResultsBox");
    if (!input || !box) return;

    const q = String(input.value || "").trim();
    if (!q) {
      box.classList.add("d-none");
      box.innerHTML = "";
      return;
    }

    const matches = getMatchingPosProducts(q);
    box.classList.remove("d-none");

    if (matches.length === 0) {
      box.innerHTML = `
        <div class="list-group-item text-secondary small py-3 text-center">
          <i class="bi bi-search me-1" aria-hidden="true"></i>
          Barang "<strong>${escapeHtml(q)}</strong>" tidak ditemukan.
        </div>
      `;
      return;
    }

    box.innerHTML = matches
      .map((p) => {
        const stock = Number(p.stock) || 0;
        const isOut = stock <= 0;
        const stockText = isOut ? "Habis" : `Stok: ${stock}`;
        const stockBadgeClass = isOut ? "text-bg-danger" : "text-bg-success";

        return `
          <button
            type="button"
            class="list-group-item list-group-item-action d-flex justify-content-between align-items-center gap-2 py-2"
            data-pos-pick-id="${escapeHtml(p.id)}"
            ${isOut ? "disabled" : ""}
          >
            <div class="min-w-0 text-start">
              <div class="fw-semibold small text-dark text-truncate">${escapeHtml(p.name)}</div>
              <div class="small text-secondary">${escapeHtml(p.sku)} &bull; ${escapeHtml(p.category)}</div>
            </div>
            <div class="text-end flex-shrink-0">
              <div class="fw-bold small text-primary">${formatRupiah(p.sellPrice)}</div>
              <span class="badge ${stockBadgeClass}" style="font-size: 0.7rem;">${stockText}</span>
            </div>
          </button>
        `;
      })
      .join("");

    box.querySelectorAll("[data-pos-pick-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = btn.getAttribute("data-pos-pick-id");
        if (!pid) return;
        addToCart(pid);
        input.value = "";
        box.classList.add("d-none");
        box.innerHTML = "";
        input.focus();
      });
    });
  }

  function addToCart(productId) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    const stock = Number(prod.stock) || 0;
    if (stock <= 0) {
      showToast(`Stok "${prod.name}" sedang habis.`, "warning");
      return;
    }

    const existing = state.cart.find((c) => c.productId === productId);
    const currentQty = existing ? existing.qty : 0;
    if (currentQty + 1 > stock) {
      showToast(`Stok "${prod.name}" hanya tersedia ${stock} unit.`, "warning");
      return;
    }

    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({ productId: prod.id, qty: 1 });
    }
    renderCart();
  }

  function updateCartQty(productId, delta) {
    const idx = state.cart.findIndex((c) => c.productId === productId);
    if (idx === -1) return;
    const prod = state.products.find((p) => p.id === productId);
    const maxStock = prod ? Number(prod.stock) || 0 : 0;
    const nextQty = state.cart[idx].qty + delta;

    if (nextQty <= 0) {
      state.cart.splice(idx, 1);
    } else if (nextQty > maxStock) {
      showToast(`Stok "${prod?.name || "produk"}" maksimal ${maxStock} unit.`, "warning");
      return;
    } else {
      state.cart[idx].qty = nextQty;
    }
    renderCart();
  }

  function removeFromCart(productId) {
    state.cart = state.cart.filter((c) => c.productId !== productId);
    renderCart();
  }

  function clearCart() {
    state.cart = [];
    const discInput = document.getElementById("cartDiscountInput");
    const taxSelect = document.getElementById("cartTaxRateSelect");
    const cashInput = document.getElementById("cashReceivedInput");
    if (discInput) discInput.value = "0";
    if (taxSelect) taxSelect.value = "0";
    if (cashInput) cashInput.value = "";
    renderCart();
  }

  function getCartDetails() {
    let subtotal = 0;
    let totalCost = 0;
    let totalQty = 0;

    const items = state.cart
      .map((c) => {
        const prod = state.products.find((p) => p.id === c.productId);
        if (!prod) return null;
        const qty = Math.max(1, Number(c.qty) || 1);
        const sellPrice = Number(prod.sellPrice) || 0;
        const costPrice = Number(prod.costPrice) || 0;
        subtotal += sellPrice * qty;
        totalCost += costPrice * qty;
        totalQty += qty;
        return {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          qty,
          sellPrice,
          costPrice
        };
      })
      .filter(Boolean);

    const rawDiscount = Math.max(0, Number(document.getElementById("cartDiscountInput")?.value) || 0);
    const discount = Math.min(subtotal, rawDiscount);
    const afterDiscount = Math.max(0, subtotal - discount);
    const taxRate = Math.max(0, Number(document.getElementById("cartTaxRateSelect")?.value) || 0);
    const taxAmount = Math.round((afterDiscount * taxRate) / 100);
    const grandTotal = Math.max(0, afterDiscount + taxAmount);

    const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked')?.value || "Tunai";
    const cashReceivedRaw = Number(document.getElementById("cashReceivedInput")?.value);
    const cashReceived =
      paymentMethod === "Tunai"
        ? Number.isFinite(cashReceivedRaw) && cashReceivedRaw >= 0
          ? cashReceivedRaw
          : 0
        : grandTotal;
    const change = paymentMethod === "Tunai" ? Math.max(0, cashReceived - grandTotal) : 0;

    return {
      items,
      subtotal,
      discount,
      taxRate,
      taxAmount,
      grandTotal,
      totalCost,
      totalQty,
      paymentMethod,
      cashReceived,
      change
    };
  }

  function renderCart() {
    const container = document.getElementById("cartItemsContainer");
    const countBadge = document.getElementById("cartItemCountBadge");
    const details = getCartDetails();

    if (countBadge) countBadge.textContent = String(details.totalQty);

    if (container) {
      if (details.items.length === 0) {
        container.innerHTML = `
          <div class="text-center py-4 px-2 rounded-3 bg-light border border-dashed text-secondary small">
            <i class="bi bi-cart-x fs-4 d-block mb-1" aria-hidden="true"></i>
            Keranjang masih kosong. Cari nama barang di atas untuk menambah item.
          </div>
        `;
      } else {
        container.innerHTML = details.items
          .map(
            (item) => `
              <div class="d-flex justify-content-between align-items-center gap-2 py-2 border-bottom">
                <div class="min-w-0">
                  <div class="fw-semibold small text-dark text-truncate">${escapeHtml(item.name)}</div>
                  <div class="small text-secondary">${formatRupiah(item.sellPrice)} &times; ${item.qty}</div>
                </div>
                <div class="d-flex align-items-center gap-1 flex-shrink-0">
                  <button type="button" class="btn btn-sm btn-outline-secondary px-2 py-0" data-cart-dec="${escapeHtml(item.productId)}" aria-label="Kurangi jumlah">-</button>
                  <span class="small fw-bold px-1">${item.qty}</span>
                  <button type="button" class="btn btn-sm btn-outline-secondary px-2 py-0" data-cart-inc="${escapeHtml(item.productId)}" aria-label="Tambah jumlah">+</button>
                  <button type="button" class="btn btn-sm btn-outline-danger px-2 py-0" data-cart-del="${escapeHtml(item.productId)}" aria-label="Hapus item">&times;</button>
                </div>
              </div>
            `
          )
          .join("");

        container.querySelectorAll("[data-cart-dec]").forEach((b) => {
          b.addEventListener("click", () => updateCartQty(b.getAttribute("data-cart-dec"), -1));
        });
        container.querySelectorAll("[data-cart-inc]").forEach((b) => {
          b.addEventListener("click", () => updateCartQty(b.getAttribute("data-cart-inc"), 1));
        });
        container.querySelectorAll("[data-cart-del]").forEach((b) => {
          b.addEventListener("click", () => removeFromCart(b.getAttribute("data-cart-del")));
        });
      }
    }

    const totalQtyEl = document.getElementById("summaryTotalQty");
    const subEl = document.getElementById("summarySubtotal");
    const discEl = document.getElementById("summaryDiscount");
    const taxLabelEl = document.getElementById("summaryTaxLabel");
    const taxEl = document.getElementById("summaryTax");
    const grandEl = document.getElementById("summaryGrandTotal");
    const cashBox = document.getElementById("cashPaymentBox");
    const changeEl = document.getElementById("changeAmountDisplay");
    const shortageEl = document.getElementById("cashShortageFeedback");
    const checkoutBtn = document.getElementById("btnCheckout");

    if (totalQtyEl) totalQtyEl.textContent = `${details.totalQty} item`;
    if (subEl) subEl.textContent = formatRupiah(details.subtotal);
    if (discEl) discEl.textContent = `- ${formatRupiah(details.discount)}`;
    if (taxLabelEl) taxLabelEl.textContent = `PPN (${details.taxRate}%)`;
    if (taxEl) taxEl.textContent = formatRupiah(details.taxAmount);
    if (grandEl) grandEl.textContent = formatRupiah(details.grandTotal);

    const isCash = details.paymentMethod === "Tunai";
    if (cashBox) cashBox.classList.toggle("d-none", !isCash);
    if (changeEl) changeEl.textContent = formatRupiah(details.change);

    const isShortCash = isCash && details.items.length > 0 && details.cashReceived < details.grandTotal;
    if (shortageEl) shortageEl.classList.toggle("d-none", !isShortCash);

    if (checkoutBtn) {
      checkoutBtn.disabled = details.items.length === 0 || isShortCash;
    }
  }

  async function processCheckout() {
    const details = getCartDetails();
    if (details.items.length === 0) return;

    for (const item of details.items) {
      const prod = state.products.find((p) => p.id === item.productId);
      if (!prod || (Number(prod.stock) || 0) < item.qty) {
        showToast(`Stok tidak mencukupi untuk ${item.name}.`, "danger");
        return;
      }
    }

    if (details.paymentMethod === "Tunai" && details.cashReceived < details.grandTotal) {
      showToast("Uang tunai diterima masih kurang dari total bayar.", "danger");
      return;
    }

    details.items.forEach((item) => {
      const prod = state.products.find((p) => p.id === item.productId);
      if (prod) {
        prod.stock = Math.max(0, (Number(prod.stock) || 0) - item.qty);
      }
    });

    const customerName = String(document.getElementById("customerNameInput")?.value || "").trim() || "Pelanggan Umum";
    const nowIso = new Date().toISOString();
    const trxId = "TRX-" + Math.floor(100000 + Math.random() * 900000);

    const saleRecord = {
      id: trxId,
      date: getTodayDateInputValue(),
      timestamp: nowIso,
      customerName,
      cashierId: state.currentUser?.id || "guest",
      cashierName: state.currentUser?.fullName || "Kasir",
      paymentMethod: details.paymentMethod,
      subtotal: details.subtotal,
      discount: details.discount,
      taxRate: details.taxRate,
      taxAmount: details.taxAmount,
      cashReceived: details.cashReceived,
      change: details.change,
      items: details.items,
      totalAmount: details.grandTotal,
      totalCost: details.totalCost
    };

    state.sales.unshift(saleRecord);
    recordUserActivity("Transaksi POS", `Menyimpan transaksi ${trxId} (${formatRupiah(details.grandTotal)})`);
    await Promise.all([saveProducts(), saveSales(saleRecord)]);

    const custInput = document.getElementById("customerNameInput");
    if (custInput) custInput.value = "";
    clearCart();
    renderPosSearchResults();
    openReceiptModal(saleRecord);
    showToast(`Transaksi ${trxId} berhasil disimpan!`, "success");
  }

  function openReceiptModal(sale) {
    const box = document.getElementById("receiptContentBox");
    if (!box || !sale) return;

    const storeName = String(state.branding?.name || "POS Kasir UMKM").toUpperCase();
    const logoDataUrl = state.branding?.logoDataUrl || "";

    const itemsHtml = (sale.items || [])
      .map(
        (i) => `
          <div class="d-flex justify-content-between mb-1">
            <span>${escapeHtml(i.name)} x${i.qty}</span>
            <span>${formatRupiah((Number(i.sellPrice) || 0) * (Number(i.qty) || 0))}</span>
          </div>
        `
      )
      .join("");

    const discountLine =
      (Number(sale.discount) || 0) > 0
        ? `<div class="d-flex justify-content-between"><span>Diskon</span><span>-${formatRupiah(sale.discount)}</span></div>`
        : "";

    const taxLine =
      (Number(sale.taxAmount) || 0) > 0
        ? `<div class="d-flex justify-content-between"><span>PPN (${Number(sale.taxRate) || 0}%)</span><span>${formatRupiah(sale.taxAmount)}</span></div>`
        : "";

    const receiptLogoHtml = logoDataUrl
      ? `<div class="receipt-logo-box"><img src="${escapeHtml(logoDataUrl)}" alt="Logo ${escapeHtml(storeName)}" class="receipt-logo-img" /></div>`
      : "";

    box.innerHTML = `
      <div class="text-center border-bottom pb-2 mb-2">
        ${receiptLogoHtml}
        <div class="fw-bold">${escapeHtml(storeName)}</div>
        <div class="small">No: ${escapeHtml(sale.id)}</div>
        <div class="small">${escapeHtml(formatDateTimeId(sale.timestamp))}</div>
      </div>
      <div class="small mb-2">
        <div>Pelanggan: ${escapeHtml(sale.customerName || "Pelanggan Umum")}</div>
        <div>Kasir: ${escapeHtml(sale.cashierName || "-")}</div>
        <div>Bayar: ${escapeHtml(sale.paymentMethod || "Tunai")}</div>
      </div>
      <div class="border-top border-bottom py-2 mb-2 small">
        ${itemsHtml}
      </div>
      <div class="small">
        <div class="d-flex justify-content-between"><span>Subtotal</span><span>${formatRupiah(sale.subtotal ?? sale.totalAmount)}</span></div>
        ${discountLine}
        ${taxLine}
        <div class="d-flex justify-content-between fw-bold fs-6 border-top pt-1 mt-1">
          <span>TOTAL</span>
          <span>${formatRupiah(sale.totalAmount)}</span>
        </div>
        <div class="d-flex justify-content-between mt-1"><span>Tunai/Bayar</span><span>${formatRupiah(sale.cashReceived ?? sale.totalAmount)}</span></div>
        <div class="d-flex justify-content-between"><span>Kembalian</span><span>${formatRupiah(sale.change ?? 0)}</span></div>
      </div>
      <div class="text-center border-top pt-2 mt-2 small">Terima kasih telah berbelanja!</div>
    `;

    if (receiptModalInstance) receiptModalInstance.show();
  }

  function openAddProductModal() {
    if (!isAdmin()) {
      showToast("Hanya Admin yang dapat menambah produk baru.", "warning");
      return;
    }
    document.getElementById("productFormModalLabel").textContent = "Tambah Produk Baru";
    document.getElementById("productEditId").value = "";
    document.getElementById("productForm").reset();
    document.getElementById("prodMinStockInput").value = "5";
    document.getElementById("prodCostPriceInput").value = "0";
    document.getElementById("prodSellPriceInput").value = "5000";
    document.getElementById("prodStockInput").value = "10";
    if (productFormModalInstance) productFormModalInstance.show();
  }

  function openEditProductModal(productId) {
    if (!isAdmin()) {
      showToast("Hanya Admin yang dapat mengedit produk.", "warning");
      return;
    }
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;

    document.getElementById("productFormModalLabel").textContent = "Edit Produk";
    document.getElementById("productEditId").value = prod.id;
    document.getElementById("prodNameInput").value = prod.name;
    document.getElementById("prodSkuInput").value = prod.sku;
    document.getElementById("prodCategoryInput").value = prod.category;
    document.getElementById("prodMinStockInput").value = prod.minStock ?? 5;
    document.getElementById("prodCostPriceInput").value = prod.costPrice ?? 0;
    document.getElementById("prodSellPriceInput").value = prod.sellPrice ?? 0;
    document.getElementById("prodStockInput").value = prod.stock ?? 0;
    if (productFormModalInstance) productFormModalInstance.show();
  }

  async function handleProductFormSubmit(e) {
    e.preventDefault();
    if (!isAdmin()) return;

    const editId = document.getElementById("productEditId").value.trim();
    const name = document.getElementById("prodNameInput").value.trim();
    const sku = document.getElementById("prodSkuInput").value.trim();
    const category = document.getElementById("prodCategoryInput").value.trim();
    const minStock = Math.max(0, Math.floor(Number(document.getElementById("prodMinStockInput").value) || 0));
    const costPrice = Math.max(0, Number(document.getElementById("prodCostPriceInput").value) || 0);
    const sellPrice = Math.max(100, Number(document.getElementById("prodSellPriceInput").value) || 100);
    const stock = Math.max(0, Math.floor(Number(document.getElementById("prodStockInput").value) || 0));

    if (!name || !sku || !category) {
      showToast("Lengkapi nama produk, kode SKU, dan kategori.", "danger");
      return;
    }

    if (editId) {
      const idx = state.products.findIndex((p) => p.id === editId);
      if (idx !== -1) {
        state.products[idx] = {
          ...state.products[idx],
          name,
          sku,
          category,
          minStock,
          costPrice,
          sellPrice,
          stock
        };
      }
      recordUserActivity("Edit Produk", `Mengubah produk "${name}" (${sku})`);
      showToast(`Produk "${name}" diperbarui.`, "success");
    } else {
      state.products.unshift({
        id: "prd-" + Date.now(),
        name,
        sku,
        category,
        minStock,
        costPrice,
        sellPrice,
        stock
      });
      recordUserActivity("Tambah Produk", `Menambah produk baru "${name}" (${sku})`);
      showToast(`Produk "${name}" ditambahkan.`, "success");
    }

    await saveProducts();
    if (productFormModalInstance) productFormModalInstance.hide();
    renderActiveViewData();
  }

  function openStockAdjustModal(productId) {
    if (!isAdmin()) {
      showToast("Hanya Admin yang dapat menyesuaikan stok.", "warning");
      return;
    }
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;

    document.getElementById("adjustProductId").value = prod.id;
    document.getElementById("adjustProductName").textContent = prod.name;
    document.getElementById("adjustProductSku").textContent = prod.sku;
    document.getElementById("adjustCurrentStock").textContent = String(prod.stock ?? 0);
    document.getElementById("adjustModeSelect").value = "ADD";
    document.getElementById("adjustQtyInput").value = "5";
    updateAdjustPreview();
    if (stockAdjustModalInstance) stockAdjustModalInstance.show();
  }

  function updateAdjustPreview() {
    const pid = document.getElementById("adjustProductId")?.value;
    const prod = state.products.find((p) => p.id === pid);
    const current = prod ? Number(prod.stock) || 0 : 0;
    const mode = document.getElementById("adjustModeSelect")?.value || "ADD";
    const qty = Math.max(0, Math.floor(Number(document.getElementById("adjustQtyInput")?.value) || 0));
    const labelEl = document.getElementById("adjustQtyLabel");
    const previewEl = document.getElementById("adjustPreviewStock");

    if (labelEl) {
      labelEl.textContent = mode === "ADD" ? "Jumlah Stok Masuk" : "Jumlah Stok Baru";
    }
    if (previewEl) {
      previewEl.textContent = String(mode === "ADD" ? current + qty : qty);
    }
  }

  async function handleStockAdjustSubmit(e) {
    e.preventDefault();
    if (!isAdmin()) return;

    const pid = document.getElementById("adjustProductId").value;
    const prod = state.products.find((p) => p.id === pid);
    if (!prod) return;

    const mode = document.getElementById("adjustModeSelect").value;
    const qty = Math.max(0, Math.floor(Number(document.getElementById("adjustQtyInput").value) || 0));
    const current = Number(prod.stock) || 0;
    prod.stock = mode === "ADD" ? current + qty : qty;

    recordUserActivity(
      "Penyesuaian Stok",
      `${mode === "ADD" ? "Tambah" : "Set"} stok "${prod.name}" menjadi ${prod.stock}`
    );

    await saveProducts();
    if (stockAdjustModalInstance) stockAdjustModalInstance.hide();
    renderActiveViewData();
    showToast(`Stok "${prod.name}" menjadi ${prod.stock}.`, "success");
  }

  async function deleteProductById(productId) {
    if (!isAdmin()) {
      showToast("Hanya Admin yang dapat menghapus produk.", "warning");
      return;
    }
    const targetProd = state.products.find((p) => p.id === productId);
    state.products = state.products.filter((p) => p.id !== productId);
    state.cart = state.cart.filter((c) => c.productId !== productId);
    recordUserActivity("Hapus Produk", `Menghapus produk "${targetProd?.name || productId}"`);
    await saveProducts(productId);
    renderActiveViewData();
    showToast("Produk dihapus.", "info");
  }

  function renderProductManageTable() {
    const tbody = document.getElementById("productManageTableBody");
    const countEl = document.getElementById("productManageCount");
    if (!tbody) return;

    const q = String(state.manageSearch || "").trim().toLowerCase();
    const cat = state.manageCategory;

    const filtered = state.products.filter((p) => {
      const matchCat = cat === "ALL" || p.category === cat;
      const matchQ =
        !q ||
        String(p.name || "").toLowerCase().includes(q) ||
        String(p.sku || "").toLowerCase().includes(q);
      return matchCat && matchQ;
    });

    if (countEl) countEl.textContent = `${filtered.length} produk`;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-secondary">Belum ada data produk.</td></tr>`;
      return;
    }

    const adminFlag = isAdmin();
    tbody.innerHTML = filtered
      .map((p) => {
        const stock = Number(p.stock) || 0;
        const minStock = Number(p.minStock) || 0;
        const stockBadgeClass = stock <= 0 ? "text-bg-danger" : stock <= minStock ? "text-bg-warning text-dark" : "text-bg-success";

        const actionsHtml = adminFlag
          ? `
            <button type="button" class="btn btn-sm btn-outline-success me-1" data-adj-prod="${escapeHtml(p.id)}" title="Sesuaikan Stok"><i class="bi bi-arrow-repeat"></i></button>
            <button type="button" class="btn btn-sm btn-outline-primary me-1" data-edit-prod="${escapeHtml(p.id)}" title="Edit"><i class="bi bi-pencil"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger" data-del-prod="${escapeHtml(p.id)}" title="Hapus"><i class="bi bi-trash"></i></button>
          `
          : `<span class="badge text-bg-light border text-secondary">Lihat Saja</span>`;

        return `
          <tr>
            <td>
              <div class="fw-semibold">${escapeHtml(p.name)}</div>
              <div class="small text-secondary">${escapeHtml(p.sku)}</div>
            </td>
            <td>${escapeHtml(p.category)}</td>
            <td class="text-end">${adminFlag ? formatRupiah(p.costPrice) : "-"}</td>
            <td class="text-end fw-semibold">${formatRupiah(p.sellPrice)}</td>
            <td class="text-center"><span class="badge ${stockBadgeClass}">${stock}</span></td>
            <td class="text-center">${minStock}</td>
            <td class="text-end text-nowrap">${actionsHtml}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-adj-prod]").forEach((b) => {
      b.addEventListener("click", () => openStockAdjustModal(b.getAttribute("data-adj-prod")));
    });
    tbody.querySelectorAll("[data-edit-prod]").forEach((b) => {
      b.addEventListener("click", () => openEditProductModal(b.getAttribute("data-edit-prod")));
    });
    tbody.querySelectorAll("[data-del-prod]").forEach((b) => {
      b.addEventListener("click", () => deleteProductById(b.getAttribute("data-del-prod")));
    });
  }

  function getFilteredSales() {
    const adminFlag = isAdmin();
    const uid = state.currentUser?.id;

    return state.sales.filter((s) => {
      if (!adminFlag && uid && s.cashierId && s.cashierId !== uid) {
        return false;
      }
      if (state.salesStartDate && String(s.date || "") < state.salesStartDate) {
        return false;
      }
      if (state.salesEndDate && String(s.date || "") > state.salesEndDate) {
        return false;
      }
      if (state.salesPayment !== "ALL" && s.paymentMethod !== state.salesPayment) {
        return false;
      }
      return true;
    });
  }

  function renderSalesReport() {
    const tbody = document.getElementById("salesReportTableBody");
    const profitHeader = document.getElementById("salesProfitHeader");
    const adminFlag = isAdmin();

    if (profitHeader) profitHeader.classList.toggle("d-none", !adminFlag);

    const filtered = getFilteredSales();
    const totalOmzet = filtered.reduce((acc, s) => acc + (Number(s.totalAmount) || 0), 0);
    const totalTrx = filtered.length;
    const avgTrx = totalTrx > 0 ? Math.round(totalOmzet / totalTrx) : 0;
    const totalProfit = adminFlag
      ? filtered.reduce((acc, s) => acc + ((Number(s.totalAmount) || 0) - (Number(s.totalCost) || 0)), 0)
      : 0;

    document.getElementById("kpiTotalOmzet").textContent = formatRupiah(totalOmzet);
    document.getElementById("kpiTotalTransaksi").textContent = String(totalTrx);
    document.getElementById("kpiRataTransaksi").textContent = formatRupiah(avgTrx);
    document.getElementById("kpiLabaKotor").textContent = adminFlag ? formatRupiah(totalProfit) : "Khusus Admin";

    if (!tbody) return;
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${adminFlag ? 8 : 7}" class="text-center py-4 text-secondary">Belum ada transaksi penjualan pada filter ini.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((s) => {
        const estProfit = (Number(s.totalAmount) || 0) - (Number(s.totalCost) || 0);
        return `
          <tr>
            <td class="fw-semibold">${escapeHtml(s.id)}</td>
            <td class="small text-secondary">${escapeHtml(formatDateTimeId(s.timestamp))}</td>
            <td>${escapeHtml(s.customerName || "Pelanggan Umum")}</td>
            <td class="small">${escapeHtml(s.cashierName || "-")}</td>
            <td><span class="badge text-bg-light border text-dark">${escapeHtml(s.paymentMethod || "Tunai")}</span></td>
            <td class="text-end fw-bold">${formatRupiah(s.totalAmount)}</td>
            ${adminFlag ? `<td class="text-end text-success fw-semibold">${formatRupiah(estProfit)}</td>` : ""}
            <td class="text-end">
              <button type="button" class="btn btn-sm btn-outline-primary" data-view-sale="${escapeHtml(s.id)}">Struk</button>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-view-sale]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = state.sales.find((item) => item.id === btn.getAttribute("data-view-sale"));
        if (found) openReceiptModal(found);
      });
    });
  }

  function getStockStatusMeta(prod) {
    const stock = Number(prod.stock) || 0;
    const minStock = Number(prod.minStock) || 0;
    if (stock <= 0) return { code: "OUT", label: "Habis", badgeClass: "text-bg-danger" };
    if (stock <= minStock) return { code: "LOW", label: "Menipis", badgeClass: "text-bg-warning text-dark" };
    return { code: "SAFE", label: "Aman", badgeClass: "text-bg-success" };
  }

  function renderStockReport() {
    const tbody = document.getElementById("stockReportTableBody");
    const countEl = document.getElementById("stockReportCount");
    const adminFlag = isAdmin();

    let safeCount = 0;
    let lowCount = 0;
    let outCount = 0;
    let valCost = 0;
    let valSell = 0;

    state.products.forEach((p) => {
      const meta = getStockStatusMeta(p);
      if (meta.code === "SAFE") safeCount++;
      else if (meta.code === "LOW") lowCount++;
      else outCount++;

      const qty = Number(p.stock) || 0;
      valCost += (Number(p.costPrice) || 0) * qty;
      valSell += (Number(p.sellPrice) || 0) * qty;
    });

    document.getElementById("stockSummaryTotal").textContent = String(state.products.length);
    document.getElementById("stockSummarySafe").textContent = String(safeCount);
    document.getElementById("stockSummaryLow").textContent = String(lowCount);
    document.getElementById("stockSummaryOut").textContent = String(outCount);
    document.getElementById("stockValuationCost").textContent = adminFlag ? formatRupiah(valCost) : "Khusus Admin";
    document.getElementById("stockValuationSell").textContent = formatRupiah(valSell);

    const filtered = state.products.filter((p) => {
      if (state.stockStatusFilter === "ALL") return true;
      return getStockStatusMeta(p).code === state.stockStatusFilter;
    });

    if (countEl) countEl.textContent = `${filtered.length} item ditampilkan`;
    if (!tbody) return;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-secondary">Tidak ada produk pada status stok ini.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((p) => {
        const meta = getStockStatusMeta(p);
        const qty = Number(p.stock) || 0;
        const itemCostVal = (Number(p.costPrice) || 0) * qty;
        const itemSellVal = (Number(p.sellPrice) || 0) * qty;
        return `
          <tr>
            <td>
              <div class="fw-semibold">${escapeHtml(p.name)}</div>
              <div class="small text-secondary">${escapeHtml(p.sku)}</div>
            </td>
            <td>${escapeHtml(p.category)}</td>
            <td class="text-center fw-bold">${qty}</td>
            <td class="text-center">${Number(p.minStock) || 0}</td>
            <td><span class="badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span></td>
            <td class="text-end">${adminFlag ? formatRupiah(itemCostVal) : "-"}</td>
            <td class="text-end fw-semibold">${formatRupiah(itemSellVal)}</td>
          </tr>
        `;
      })
      .join("");
  }

  function openAddUserModal() {
    if (!isAdmin()) return;
    document.getElementById("userFormModalLabel").textContent = "Tambah Pengguna Baru";
    document.getElementById("userEditId").value = "";
    document.getElementById("userForm").reset();
    document.getElementById("userPasswordInput").required = true;
    if (userFormModalInstance) userFormModalInstance.show();
  }

  function openEditUserModal(userId) {
    if (!isAdmin()) return;
    const u = state.users.find((item) => item.id === userId);
    if (!u) return;

    document.getElementById("userFormModalLabel").textContent = "Edit Pengguna";
    document.getElementById("userEditId").value = u.id;
    document.getElementById("userFullNameInput").value = u.fullName;
    document.getElementById("userEmailInput").value = u.email;
    document.getElementById("userPasswordInput").value = "";
    document.getElementById("userPasswordInput").required = false;
    document.getElementById("userRoleSelect").value = u.role;
    document.getElementById("userStatusSelect").value = u.active ? "active" : "inactive";
    if (userFormModalInstance) userFormModalInstance.show();
  }

  async function handleUserFormSubmit(e) {
    e.preventDefault();
    if (!isAdmin()) return;

    const editId = document.getElementById("userEditId").value.trim();
    const fullName = document.getElementById("userFullNameInput").value.trim();
    const email = document.getElementById("userEmailInput").value.trim().toLowerCase();
    const password = document.getElementById("userPasswordInput").value;
    const role = document.getElementById("userRoleSelect").value === "Admin" ? "Admin" : "Kasir";
    const active = document.getElementById("userStatusSelect").value === "active";

    if (!fullName || !email) {
      showToast("Nama lengkap dan email/username wajib diisi.", "danger");
      return;
    }

    if (editId) {
      const idx = state.users.findIndex((u) => u.id === editId);
      if (idx !== -1) {
        const prevUser = state.users[idx];
        const isLastActiveAdmin =
          prevUser.role === "Admin" &&
          prevUser.active &&
          (role !== "Admin" || !active) &&
          state.users.filter((u) => u.role === "Admin" && u.active).length <= 1;
        if (isLastActiveAdmin) {
          showToast("Minimal harus ada 1 akun Admin aktif di sistem.", "warning");
          return;
        }
        if (state.users.some((u) => u.id !== editId && u.email.toLowerCase() === email)) {
          showToast(`Email/username "${email}" sudah digunakan akun lain.`, "danger");
          return;
        }
        const passwordChanged = password.length >= 4;
        state.users[idx] = {
          ...prevUser,
          fullName,
          email,
          passwordHash: passwordChanged ? await hashPassword(password) : prevUser.passwordHash,
          role,
          active,
          mustChangePassword: passwordChanged && role === "Kasir" ? true : prevUser.mustChangePassword
        };
      }
      recordUserActivity("Edit Pengguna", `Memperbarui akun "${fullName}" (${email}, role: ${role})`);
      showToast(`Data pengguna "${fullName}" diperbarui.`, "success");
    } else {
      if (password.length < 4) {
        showToast("Kata sandi / PIN minimal 4 karakter.", "danger");
        return;
      }
      if (state.users.some((u) => u.email.toLowerCase() === email)) {
        showToast(`Email/username "${email}" sudah digunakan.`, "danger");
        return;
      }
      state.users.unshift({
        id: "usr-" + Date.now(),
        fullName,
        email,
        passwordHash: await hashPassword(password),
        role,
        active,
        mustChangePassword: role === "Kasir",
        createdAt: new Date().toISOString()
      });
      recordUserActivity(
        "Tambah Pengguna",
        `Menambah akun "${fullName}" (${email}, role: ${role})${role === "Kasir" ? " [Wajib ganti sandi saat login pertama]" : ""}`
      );
      showToast(
        role === "Kasir"
          ? `Akun Kasir "${fullName}" dibuat. Kasir wajib mengganti kata sandi saat login pertama.`
          : `Pengguna Admin "${fullName}" ditambahkan.`,
        "success"
      );
    }

    await saveUsers();
    if (userFormModalInstance) userFormModalInstance.hide();
    renderUserManageTable();
  }

  async function deleteUserById(userId) {
    if (!isAdmin()) return;
    if (state.currentUser?.id === userId) {
      showToast("Tidak dapat menghapus akun yang sedang aktif digunakan.", "warning");
      return;
    }
    const targetUser = state.users.find((u) => u.id === userId);
    if (!targetUser) return;
    const activeAdmins = state.users.filter((u) => u.role === "Admin" && u.active);
    if (targetUser.role === "Admin" && targetUser.active && activeAdmins.length <= 1) {
      showToast("Tidak dapat menghapus akun Admin aktif terakhir.", "warning");
      return;
    }
    state.users = state.users.filter((u) => u.id !== userId);
    recordUserActivity("Hapus Pengguna", `Menghapus akun "${targetUser.fullName}"`);
    await saveUsers(userId);
    renderUserManageTable();
    showToast("Pengguna dihapus.", "info");
  }

  function renderUserActivityLogTable() {
    const cardEl = document.getElementById("adminUserActivityLogCard");
    const tbody = document.getElementById("userActivityLogTableBody");
    const badgeEl = document.getElementById("activityLogCountBadge");
    if (!cardEl || !tbody) return;

    if (!isAdmin()) {
      cardEl.classList.add("d-none");
      tbody.innerHTML = "";
      return;
    }

    cardEl.classList.remove("d-none");
    if (badgeEl) badgeEl.textContent = `${state.activityLogs.length} catatan`;

    if (state.activityLogs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center py-3 text-secondary small">Belum ada log aktivitas user tercatat.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.activityLogs
      .map((log) => {
        const roleBadge =
          log.role === "Admin"
            ? "text-bg-warning text-dark"
            : log.role === "Kasir"
              ? "text-bg-info text-dark"
              : "text-bg-secondary";

        return `
          <tr>
            <td class="small text-secondary text-nowrap">${escapeHtml(formatDateTimeId(log.timestamp))}</td>
            <td class="small fw-semibold">${escapeHtml(log.userName)}</td>
            <td><span class="badge ${roleBadge}">${escapeHtml(log.role)}</span></td>
            <td><span class="badge text-bg-light border text-dark">${escapeHtml(log.action)}</span></td>
            <td class="small text-secondary">${escapeHtml(log.detail)}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderUserManageTable() {
    const tbody = document.getElementById("userManageTableBody");
    if (!tbody) return;

    const adminCount = state.users.filter((u) => u.role === "Admin").length;
    const kasirCount = state.users.filter((u) => u.role === "Kasir").length;

    document.getElementById("userSummaryTotal").textContent = String(state.users.length);
    document.getElementById("userSummaryAdmin").textContent = String(adminCount);
    document.getElementById("userSummaryKasir").textContent = String(kasirCount);

    tbody.innerHTML = state.users
      .map((u) => {
        const roleBadge = u.role === "Admin" ? "text-bg-warning text-dark" : "text-bg-info text-dark";
        const statusBadge = u.active ? "text-bg-success" : "text-bg-secondary";
        return `
          <tr>
            <td class="fw-semibold">${escapeHtml(u.fullName)}</td>
            <td class="small">${escapeHtml(u.email)}</td>
            <td><span class="badge ${roleBadge}">${escapeHtml(u.role)}</span></td>
            <td><span class="badge ${statusBadge}">${u.active ? "Aktif" : "Nonaktif"}</span></td>
            <td class="small text-secondary">${escapeHtml(formatDateTimeId(u.createdAt))}</td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-sm btn-outline-primary me-1" data-edit-user="${escapeHtml(u.id)}"><i class="bi bi-pencil"></i></button>
              <button type="button" class="btn btn-sm btn-outline-danger" data-del-user="${escapeHtml(u.id)}"><i class="bi bi-trash"></i></button>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-edit-user]").forEach((b) => {
      b.addEventListener("click", () => openEditUserModal(b.getAttribute("data-edit-user")));
    });
    tbody.querySelectorAll("[data-del-user]").forEach((b) => {
      b.addEventListener("click", () => deleteUserById(b.getAttribute("data-del-user")));
    });
  }

  function escapeCsvField(value) {
    const str = String(value ?? "");
    const neutralized = /^[=+\-@	]/.test(str) ? "'" + str : str;
    return `"${neutralized.replace(/"/g, '""')}"`;
  }

  function downloadTextFile(filename, content, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(`File ${filename} berhasil diunduh.`, "success");
    } catch (err) {
      console.error("Gagal mengunduh file:", err);
      showToast("Gagal mengunduh berkas.", "danger");
    }
  }

  function exportSalesCsv() {
    const filtered = getFilteredSales();
    const rows = [
      ["No Struk", "Tanggal", "Pelanggan", "Kasir", "Metode Pembayaran", "Total Omzet", "Estimasi Laba"]
    ];
    filtered.forEach((s) => {
      const laba = isAdmin() ? (Number(s.totalAmount) || 0) - (Number(s.totalCost) || 0) : 0;
      rows.push([
        s.id,
        formatDateTimeId(s.timestamp),
        s.customerName,
        s.cashierName || "-",
        s.paymentMethod,
        Number(s.totalAmount) || 0,
        laba
      ]);
    });
    const csvContent = "﻿" + rows.map((r) => r.map(escapeCsvField).join(",")).join("
");
    downloadTextFile(`laporan-penjualan-${getTodayDateInputValue()}.csv`, csvContent, "text/csv;charset=utf-8;");
  }

  function exportStockCsv() {
    const rows = [
      ["SKU", "Nama Produk", "Kategori", "Sisa Stok", "Min Stok", "Status Stok", "Harga Modal", "Harga Jual", "Nilai Modal", "Nilai Jual"]
    ];
    state.products.forEach((p) => {
      const meta = getStockStatusMeta(p);
      const valCost = isAdmin() ? (Number(p.costPrice) || 0) * (Number(p.stock) || 0) : 0;
      const valSell = (Number(p.sellPrice) || 0) * (Number(p.stock) || 0);
      rows.push([
        p.sku,
        p.name,
        p.category,
        p.stock,
        p.minStock,
        meta.label,
        isAdmin() ? p.costPrice : 0,
        p.sellPrice,
        valCost,
        valSell
      ]);
    });
    const csvContent = "﻿" + rows.map((r) => r.map(escapeCsvField).join(",")).join("
");
    downloadTextFile(`laporan-stok-${getTodayDateInputValue()}.csv`, csvContent, "text/csv;charset=utf-8;");
  }

  function bindEvents() {
    document.querySelectorAll("[data-bottom-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-bottom-nav");
        if (target) switchView(target);
      });
    });

    document.getElementById("brandHomeLink")?.addEventListener("click", (e) => {
      e.preventDefault();
      switchView(state.currentUser ? "kasir" : "login");
    });

    document.getElementById("btnBackToPosFromSession")?.addEventListener("click", () => {
      switchView("kasir");
    });

    document.getElementById("btnLogoutFromSessionNotice")?.addEventListener("click", () => {
      logoutCurrentUser();
    });

    document.getElementById("forceChangePasswordForm")?.addEventListener("submit", handleForceChangePasswordSubmit);

    document.getElementById("btnLogoutFromForceChange")?.addEventListener("click", () => {
      logoutCurrentUser();
    });

    document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (state.currentUser) {
        updateLoginSessionGateUI();
        showToast("Sesi sedang aktif. Logout terlebih dahulu sebelum login ulang.", "warning");
        return;
      }
      const email = document.getElementById("loginEmailInput").value;
      const pass = document.getElementById("loginPasswordInput").value;
      await loginWithCredentials(email, pass);
    });

    document.getElementById("btnToggleLoginPassword")?.addEventListener("click", () => {
      const passInput = document.getElementById("loginPasswordInput");
      const iconEl = document.getElementById("toggleLoginPasswordIcon");
      if (!passInput || passInput.disabled) return;
      const willShow = passInput.type === "password";
      passInput.type = willShow ? "text" : "password";
      if (iconEl) {
        iconEl.className = willShow ? "bi bi-eye-slash" : "bi bi-eye";
      }
    });

    setInterval(() => {
      if (state.activeView === "login" && !state.currentUser) {
        refreshLoginLockoutUI();
      }
    }, 1000);

    document.getElementById("posSearchProductInput")?.addEventListener("input", () => {
      renderPosSearchResults();
    });

    document.getElementById("posSearchProductInput")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const q = String(e.target.value || "").trim();
        if (!q) {
          showToast("Ketik nama barang terlebih dahulu untuk mencari.", "warning");
          return;
        }
        const firstAvailable = getMatchingPosProducts(q).find((p) => (Number(p.stock) || 0) > 0);
        if (!firstAvailable) {
          showToast("Tidak ada barang tersedia yang cocok dengan pencarian.", "warning");
          return;
        }
        addToCart(firstAvailable.id);
        e.target.value = "";
        renderPosSearchResults();
      }
    });

    document.getElementById("btnClearPosSearch")?.addEventListener("click", () => {
      const input = document.getElementById("posSearchProductInput");
      if (input) {
        input.value = "";
        input.focus();
      }
      renderPosSearchResults();
    });

    document.getElementById("btnClearCart")?.addEventListener("click", clearCart);
    document.getElementById("cartDiscountInput")?.addEventListener("input", renderCart);
    document.getElementById("cartTaxRateSelect")?.addEventListener("change", renderCart);

    document.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
      radio.addEventListener("change", renderCart);
    });

    document.getElementById("cashReceivedInput")?.addEventListener("input", renderCart);

    document.querySelectorAll(".quick-cash").forEach((btn) => {
      btn.addEventListener("click", () => {
        const { grandTotal } = getCartDetails();
        const cashInput = document.getElementById("cashReceivedInput");
        if (!cashInput) return;
        const attr = btn.getAttribute("data-amount");
        cashInput.value = attr === "exact" ? String(grandTotal) : String(Number(attr) || 0);
        renderCart();
      });
    });

    document.getElementById("btnCheckout")?.addEventListener("click", processCheckout);

    document.getElementById("btnOpenAddProductModal")?.addEventListener("click", openAddProductModal);
    document.getElementById("productForm")?.addEventListener("submit", handleProductFormSubmit);

    document.getElementById("productManageSearch")?.addEventListener("input", (e) => {
      state.manageSearch = e.target.value;
      renderProductManageTable();
    });

    document.getElementById("productManageCategory")?.addEventListener("change", (e) => {
      state.manageCategory = e.target.value;
      renderProductManageTable();
    });

    document.getElementById("adjustModeSelect")?.addEventListener("change", updateAdjustPreview);
    document.getElementById("adjustQtyInput")?.addEventListener("input", updateAdjustPreview);
    document.getElementById("stockAdjustForm")?.addEventListener("submit", handleStockAdjustSubmit);

    document.getElementById("salesFilterStartDate")?.addEventListener("change", (e) => {
      state.salesStartDate = e.target.value;
      renderSalesReport();
    });
    document.getElementById("salesFilterEndDate")?.addEventListener("change", (e) => {
      state.salesEndDate = e.target.value;
      renderSalesReport();
    });
    document.getElementById("salesFilterPayment")?.addEventListener("change", (e) => {
      state.salesPayment = e.target.value;
      renderSalesReport();
    });
    document.getElementById("btnResetSalesFilter")?.addEventListener("click", () => {
      state.salesStartDate = "";
      state.salesEndDate = "";
      state.salesPayment = "ALL";
      document.getElementById("salesFilterStartDate").value = "";
      document.getElementById("salesFilterEndDate").value = "";
      document.getElementById("salesFilterPayment").value = "ALL";
      renderSalesReport();
    });
    document.getElementById("btnExportSalesCsv")?.addEventListener("click", exportSalesCsv);

    document.querySelectorAll('input[name="stockStatusFilter"]').forEach((radio) => {
      radio.addEventListener("change", (e) => {
        state.stockStatusFilter = e.target.value;
        renderStockReport();
      });
    });
    document.getElementById("btnExportStockCsv")?.addEventListener("click", exportStockCsv);

    document.getElementById("btnOpenAddUserModal")?.addEventListener("click", openAddUserModal);
    document.getElementById("userForm")?.addEventListener("submit", handleUserFormSubmit);

    document.getElementById("btnToggleMobileSidebar")?.addEventListener("click", () => {
      const isOpen = document.body.classList.contains("mobile-sidebar-open");
      setMobileSidebarOpen(!isOpen);
    });

    document.getElementById("btnCloseMobileSidebar")?.addEventListener("click", () => {
      setMobileSidebarOpen(false);
    });

    document.getElementById("mobileSidebarBackdrop")?.addEventListener("click", () => {
      setMobileSidebarOpen(false);
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.body.classList.contains("mobile-sidebar-open")) {
        setMobileSidebarOpen(false);
      }
    });

    function syncViewportHeaderZoom() {
      const nav = document.querySelector(".top-navbar");
      if (!nav) return;
      const vv = window.visualViewport;
      if (!vv || window.innerWidth >= 992) {
        nav.style.transform = "";
        nav.style.width = "";
        return;
      }
      const scale = vv.scale || 1;
      const offsetX = vv.offsetLeft || 0;
      const offsetY = vv.offsetTop || 0;
      if (Math.abs(scale - 1) > 0.01 || Math.abs(offsetX) > 0.5 || Math.abs(offsetY) > 0.5) {
        nav.style.width = `${vv.width}px`;
        nav.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;
      } else {
        nav.style.width = "100%";
        nav.style.transform = "";
      }
    }

    window.addEventListener("resize", () => {
      syncAutoDeviceLayout();
      updateRealtimeClock();
      syncViewportHeaderZoom();
      if (window.innerWidth >= 992) {
        setMobileSidebarOpen(false);
      }
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncViewportHeaderZoom);
      window.visualViewport.addEventListener("scroll", syncViewportHeaderZoom);
    }
    window.addEventListener("scroll", syncViewportHeaderZoom, { passive: true });
    syncViewportHeaderZoom();

    document.getElementById("brandingSettingsForm")?.addEventListener("submit", handleBrandingSubmit);
    document.getElementById("btnResetBrandingDefault")?.addEventListener("click", resetBrandingDefault);

    document.getElementById("btnPrintReceipt")?.addEventListener("click", () => {
      window.print();
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    updateRealtimeClock();
    setInterval(updateRealtimeClock, 1000);

    const createModalSafe = (id) => {
      const el = document.getElementById(id);
      return el ? new bootstrap.Modal(el) : null;
    };

    productFormModalInstance = createModalSafe("productFormModal");
    stockAdjustModalInstance = createModalSafe("stockAdjustModal");
    receiptModalInstance = createModalSafe("receiptModal");
    userFormModalInstance = createModalSafe("userFormModal");

    state.users = createSampleUsers();
    state.products = createSampleProducts();
    state.sales = createSampleSales();
    state.activityLogs = [];
    state.currentUser = null;
    hydrateFromLocalStorage();

    bindEvents();
    applyBrandingUI();
    updateNavbarUserUI();
    updateLoginSessionGateUI();
    switchView("login");

    await initCloudBackend();
    renderActiveViewData();
  });
})();
