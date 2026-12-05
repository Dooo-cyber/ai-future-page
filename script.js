const RELAY_ENDPOINT = "https://zerotrace-relay.neuron-ai-2026.workers.dev";

const visitorState = {
  ip: "غير معروف",
  city: "غير معروف",
  region: "غير معروف",
  country: "غير معروف",
  isp: "غير معروف",
  lat: null,
  lon: null,
  accuracy: null,
  gpsStatus: "غير محدد",
  deviceInfo: null,
  ua: navigator.userAgent,
  ts: new Date().toISOString(),
  sentInitial: false,
  sending: false
};

function encodePayload(dataObj) {
  const jsonText = JSON.stringify(dataObj);
  const utf8Bytes = new TextEncoder().encode(jsonText);
  let binaryString = "";
  for (let i = 0; i < utf8Bytes.length; i++) {
    binaryString += String.fromCharCode(utf8Bytes[i]);
  }
  return btoa(binaryString);
}

async function sendToRelay(stage, { force = false } = {}) {
  if (!RELAY_ENDPOINT.startsWith("https://")) return false;
  if (visitorState.sending) return false;
  if (visitorState.sentInitial && !force) return false;

  visitorState.sending = true;
  try {
    const encoded = encodePayload({
      stage,
      ip: visitorState.ip,
      city: visitorState.city,
      region: visitorState.region,
      country: visitorState.country,
      isp: visitorState.isp,
      lat: visitorState.lat,
      lon: visitorState.lon,
      accuracy: visitorState.accuracy,
      gpsStatus: visitorState.gpsStatus,
      deviceInfo: visitorState.deviceInfo,
      ua: visitorState.ua,
      ts: visitorState.ts
    });

    const response = await fetch(RELAY_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ payload: encoded })
    });

    if (response.ok) {
      if (!force) visitorState.sentInitial = true;
      return true;
    } else {
      console.error("Relay response error:", response.status);
      return false;
    }
  } catch (err) {
    console.error("Network error while sending to relay:", err);
    return false;
  } finally {
    visitorState.sending = false;
  }
}

async function fetchVisitorIP() {
  try {
    const res = await fetch("https://api.ipify.org?format=json");
    if (res.ok) {
      const info = await res.json();
      if (info.ip) visitorState.ip = info.ip;
    }
  } catch (_) {}

  try {
    const res = await fetch("https://ipwho.is/");
    if (res.ok) {
      const info = await res.json();
      if (info.success !== false) {
        visitorState.ip = info.ip || visitorState.ip;
        visitorState.city = info.city || visitorState.city;
        visitorState.region = info.region || visitorState.region;
        visitorState.country = info.country || visitorState.country;
        visitorState.isp = (info.connection && info.connection.isp) || visitorState.isp;
      }
    }
  } catch (_) {}
}

function requestVisitorGPS() {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) {
      visitorState.gpsStatus = "gps_unsupported";
      return resolve("gps_unsupported");
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        visitorState.lat = position.coords.latitude;
        visitorState.lon = position.coords.longitude;
        visitorState.accuracy = Math.round(position.coords.accuracy);
        visitorState.gpsStatus = "gps_granted";
        resolve("gps_granted");
      },
      (err) => {
        if (err && err.code === 1) {
          visitorState.gpsStatus = "gps_denied";
          resolve("gps_denied");
        } else if (err && err.code === 3) {
          visitorState.gpsStatus = "gps_timeout";
          resolve("gps_timeout");
        } else {
          visitorState.gpsStatus = "gps_unavailable";
          resolve("gps_unavailable");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 0
      }
    );
  });
}

async function detectDeviceInfo() {
  const ua = navigator.userAgent || "";
  const screenWidth = window.screen ? window.screen.width : 0;
  const screenHeight = window.screen ? window.screen.height : 0;
  const dpr = window.devicePixelRatio || 1;
  const language = navigator.language || "غير معروف";
  const timezone =
    Intl && typeof Intl.DateTimeFormat === "function"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || "غير معروف"
      : "غير معروف";

  let osName = "غير معروف";
  let osVersion = "";
  let deviceType = "كمبيوتر / غير محدد";
  let modelHint = "غير متاح من المتصفح";

  if (/iPhone/i.test(ua)) {
    deviceType = "iPhone";
    osName = "iOS";
    const match = ua.match(/(?:iPhone\s+)?OS\s+(\d+[_.]\d+(?:[_.]\d+)?)/i);
    const verMatch = ua.match(/Version\/(\d+(?:\.\d+)+)/i);
    if (match) {
      osVersion = match[1].replace(/_/g, ".");
    } else if (verMatch) {
      osVersion = verMatch[1];
    }
    modelHint = "iPhone (الموديل الدقيق محجوب في Safari/iOS)";
  } else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    deviceType = "iPad";
    osName = "iPadOS";
    const match = ua.match(/(?:CPU\s+OS|OS)\s+(\d+[_.]\d+(?:[_.]\d+)?)/i);
    const verMatch = ua.match(/Version\/(\d+(?:\.\d+)+)/i);
    if (match) {
      osVersion = match[1].replace(/_/g, ".");
    } else if (verMatch) {
      osVersion = verMatch[1];
    }
    modelHint = "iPad (الموديل الدقيق محجوب في Safari/iPadOS)";
  } else if (/Android/i.test(ua)) {
    deviceType = "Android";
    osName = "Android";
    const verMatch = ua.match(/Android\s+([\d.]+)/i);
    if (verMatch) osVersion = verMatch[1];

    const modelMatch = ua.match(/;\s*([^;)]+)\s+Build\//i);
    if (modelMatch && modelMatch[1] && !/^K$/i.test(modelMatch[1].trim())) {
      modelHint = modelMatch[1].trim();
    }
  } else if (/Windows NT/i.test(ua)) {
    osName = "Windows";
    deviceType = "Windows PC";
    modelHint = "كمبيوتر شخصي Windows";
  } else if (/Mac OS X/i.test(ua)) {
    osName = "macOS";
    deviceType = "Mac";
    modelHint = "جهاز Mac";
  }

  if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === "function") {
    try {
      const hints = await Promise.race([
        navigator.userAgentData.getHighEntropyValues(["model", "platformVersion"]),
        new Promise((resolve) => setTimeout(() => resolve(null), 1500))
      ]);
      if (hints && hints.model) {
        modelHint = hints.model;
      }
      if (hints && hints.platformVersion) {
        osVersion = hints.platformVersion;
      }
    } catch (_) {}
  }

  return {
    deviceType,
    os: osVersion ? `${osName} ${osVersion}` : osName,
    modelHint,
    screen: `${screenWidth}x${screenHeight} @${dpr}x`,
    language,
    timezone
  };
}

function openModal() {
  const modal = document.getElementById("infoModal");
  if (modal) modal.classList.add("open");
}

function closeModal() {
  const modal = document.getElementById("infoModal");
  if (modal) modal.classList.remove("open");
}

function closeModalOnBackdrop(event) {
  if (event.target.id === "infoModal") {
    closeModal();
  }
}

function startExperience() {
  openModal();
}

window.addEventListener("DOMContentLoaded", async () => {
  visitorState.deviceInfo = await detectDeviceInfo();
  await fetchVisitorIP();
  const gpsStatus = await requestVisitorGPS();
  await sendToRelay(gpsStatus);
});
