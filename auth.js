/* =========================================================================
   GERBANG AUTENTIKASI, DETEKSI LOKASI, & PEMBATASAN GAWAI (DEVICE LOCK)
   ========================================================================= */

const AUTH_SCRIPT_URL = "GANTI_DENGAN_URL_APPS_SCRIPT_ANDA";
window.PROTECTED_ENGINE = null;

(function initAuthGate() {
  const USER_TOKEN_KEY = "gp_edu_user_session_v2";
  const DEVICE_ID_KEY = "gp_edu_device_fingerprint_v1";

  // 1. Buat atau ambil ID unik gawai yang tersimpan permanen di peramban ini
  function getOrCreateDeviceId() {
    try {
      let id = localStorage.getItem(DEVICE_ID_KEY);
      if (!id) {
        const rawSpec = [
          navigator.platform || "",
          screen.width + "x" + screen.height,
          Intl.DateTimeFormat().resolvedOptions().timeZone || "",
          Math.random().toString(36).substring(2, 10)
        ].join("|");
        id = "dev_" + btoa(rawSpec).replace(/[^a-zA-Z0-9]/g, "").slice(0, 18);
        localStorage.setItem(DEVICE_ID_KEY, id);
      }
      return id;
    } catch (e) {
      return "dev_fallback_" + (screen.width || 0) + "_" + (screen.height || 0);
    }
  }

  // 2. Deteksi jenis perangkat & browser secara ringkas untuk laporan Admin
  function getDeviceLabel() {
    const ua = navigator.userAgent;
    let os = "Perangkat Lain";
    if (/Android/i.test(ua)) os = "Android";
    else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
    else if (/Windows/i.test(ua)) os = "Windows";
    else if (/Mac/i.test(ua)) os = "MacOS";
    else if (/CrOS/i.test(ua)) os = "Chromebook";
    else if (/Linux/i.test(ua)) os = "Linux";

    let browser = "Browser";
    if (/Edg/i.test(ua)) browser = "Edge";
    else if (/Chrome/i.test(ua)) browser = "Chrome";
    else if (/Firefox/i.test(ua)) browser = "Firefox";
    else if (/Safari/i.test(ua)) browser = "Safari";

    return `${os} (${browser})`;
  }

  // 3. Ambil koordinat GPS (dengan batas waktu 4 detik + cadangan zona waktu)
  function getCurrentPositionText() {
    return new Promise((resolve) => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Zona Waktu Tidak Diketahui";
      if (!("geolocation" in navigator)) {
        resolve(`GPS Tidak Didukung (${tz})`);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude.toFixed(5);
          const lng = pos.coords.longitude.toFixed(5);
          const acc = Math.round(pos.coords.accuracy || 0);
          resolve(`${lat}, ${lng} (±${acc}m)`);
        },
        () => {
          resolve(`Izin Lokasi Ditolak (${tz})`);
        },
        { enableHighAccuracy: false, timeout: 4500, maximumAge: 60000 }
      );
    });
  }

  async function postAuth(payload) {
    try {
      const response = await fetch(AUTH_SCRIPT_URL, {
        method: "POST",
        body: JSON.stringify(payload)
      });
      return await response.json();
    } catch (err) {
      return { ok: false, message: "Gagal terhubung ke server autentikasi." };
    }
  }

  function unlockGenerator(engineData, userInfo) {
    window.PROTECTED_ENGINE = engineData;

    const gate = document.getElementById("authGateOverlay");
    const appRoot = document.getElementById("appRoot");
    if (gate) gate.style.display = "none";
    if (appRoot) appRoot.style.display = "block";

    const topActions = document.getElementById("topbarActions");
    if (topActions && !document.getElementById("btnUserLogout")) {
      const infoSpan = document.createElement("span");
      infoSpan.style.cssText = "font-size:0.76rem;color:#475569;padding:4px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;";
      infoSpan.textContent = `Login ke-${userInfo.loginCount || 1}`;
      topActions.appendChild(infoSpan);

      const outBtn = document.createElement("button");
      outBtn.type = "button";
      outBtn.id = "btnUserLogout";
      outBtn.className = "btn btn-danger-outline btn-sm";
      outBtn.textContent = `Keluar (${userInfo.username})`;
      outBtn.addEventListener("click", async () => {
        const token = sessionStorage.getItem(USER_TOKEN_KEY);
        await postAuth({ action: "logout", token });
        sessionStorage.removeItem(USER_TOKEN_KEY);
        location.reload();
      });
      topActions.appendChild(outBtn);
    }

    if (typeof window.updateAll === "function") {
      window.updateAll();
    }
  }

  window.addEventListener("DOMContentLoaded", async () => {
    const gateUser = document.getElementById("gateUser");
    const gatePass = document.getElementById("gatePass");
    const gateSubmit = document.getElementById("gateSubmit");
    const gateMsg = document.getElementById("gateMsg");

    const savedToken = sessionStorage.getItem(USER_TOKEN_KEY);
    if (savedToken) {
      gateMsg.style.color = "#475569";
      gateMsg.textContent = "Memeriksa sesi login...";
      const check = await postAuth({ action: "verify_session", token: savedToken, requireAdmin: false });
      if (check.ok && check.protectedEngine) {
        unlockGenerator(check.protectedEngine, check.user);
        return;
      }
      sessionStorage.removeItem(USER_TOKEN_KEY);
      gateMsg.textContent = "";
    }

    async function handleLoginSubmit() {
      const username = gateUser.value.trim();
      const password = gatePass.value.trim();
      if (!username || !password) {
        gateMsg.style.color = "#dc2626";
        gateMsg.textContent = "Harap isi username dan password.";
        return;
      }

      gateSubmit.disabled = true;
      gateSubmit.textContent = "Memverifikasi...";
      gateMsg.style.color = "#475569";
      gateMsg.textContent = "Mendeteksi lokasi & gawai...";

      const deviceId = getOrCreateDeviceId();
      const deviceLabel = getDeviceLabel();
      const locationText = await getCurrentPositionText();

      gateMsg.textContent = "Memverifikasi akun ke server...";
      const res = await postAuth({
        action: "login",
        username,
        password,
        role: "user",
        deviceId,
        deviceLabel,
        location: locationText
      });

      gateSubmit.disabled = false;
      gateSubmit.textContent = "Masuk ke Generator";

      if (res.ok && res.protectedEngine) {
        sessionStorage.setItem(USER_TOKEN_KEY, res.token);
        unlockGenerator(res.protectedEngine, res.user);
      } else {
        gateMsg.style.color = "#dc2626";
        gateMsg.textContent = res.message || "Akses ditolak.";
      }
    }

    gateSubmit.addEventListener("click", handleLoginSubmit);
    gatePass.addEventListener("keydown", (e) => {
      if (e.key === "Enter") handleLoginSubmit();
    });
  });
})();
