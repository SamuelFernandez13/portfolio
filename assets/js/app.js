/* =========================================================
   Dashboard Madrid — Calidad del aire y meteo
   ========================================================= */

// ---------------------------------------------------------
// Configuración
// ---------------------------------------------------------
const LAT = 40.4168;
const LON = -3.7038;
const MADRID = [LAT, LON];
const REFRESH_MS = 10 * 60 * 1000;

// OpenAQ (opcional — ver instrucciones más abajo)
const USE_OPENAQ = true;
const OPENAQ_KEY = '55e23058c78e45100dce981ebab623a69fd7023d6cd46d112a29cc9a5bcc7591';

// ---------------------------------------------------------
// Estado de los gráficos
// ---------------------------------------------------------
let lineChart = null;
let aqiDoughnut = null;
let tempBar = null;

// Estado del mapa
let map = null;
let heatLayer = null;
let stationMarkers = [];

// ---------------------------------------------------------
// Utilidades
// ---------------------------------------------------------
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const fmt = (v, d = 0) => (v == null ? '—' : Number(v).toFixed(d));

function aqiColorHex(aqi) {
  if (aqi <= 20) return '#22c55e';
  if (aqi <= 40) return '#84cc16';
  if (aqi <= 60) return '#f59e0b';
  if (aqi <= 80) return '#f97316';
  if (aqi <= 100) return '#ef4444';
  return '#a21caf';
}

function aqiLabel(aqi) {
  if (aqi <= 20) return 'Bueno';
  if (aqi <= 40) return 'Aceptable';
  if (aqi <= 60) return 'Moderado';
  if (aqi <= 80) return 'Malo';
  if (aqi <= 100) return 'Muy malo';
  return 'Extremo';
}

// ---------------------------------------------------------
// KPIs
// ---------------------------------------------------------
function setKPI(valueId, deltaId, valueText, current, previous) {
  document.getElementById(valueId).textContent = valueText;
  const el = document.getElementById(deltaId);

  if (previous == null || current == null) {
    el.textContent = '—';
    el.className = 'metric-delta flat';
    return;
  }

  const d = current - previous;
  if (Math.abs(d) < 0.1) {
    el.textContent = '— sin cambio';
    el.className = 'metric-delta flat';
    return;
  }

  el.textContent = (d > 0 ? '▲ +' : '▼ ') + d.toFixed(1);
  el.className = 'metric-delta ' + (d > 0 ? 'up' : 'down');
}

// ---------------------------------------------------------
// Log de alertas
// ---------------------------------------------------------
function addLog(type, msg) {
  const log = document.getElementById('log');
  const time = new Date().toLocaleTimeString('es-ES');
  const div = document.createElement('div');
  div.className = 'log-item';
  div.innerHTML =
    `<span class="time">${time}</span>` +
    `<span class="tag ${type}">${type.toUpperCase()}</span>${msg}`;
  log.prepend(div);
  while (log.children.length > 20) log.removeChild(log.lastChild);
}

function generateAlerts(air, meteo) {
  const log = document.getElementById('log');
  log.innerHTML = '';

  if (air.european_aqi > 80) {
    addLog('err', `Calidad del aire muy mala (AQI ${air.european_aqi.toFixed(0)})`);
  } else if (air.european_aqi > 60) {
    addLog('warn', `Calidad del aire mala (AQI ${air.european_aqi.toFixed(0)})`);
  } else if (air.european_aqi > 40) {
    addLog('warn', `Calidad del aire moderada (AQI ${air.european_aqi.toFixed(0)})`);
  } else {
    addLog('ok', `Calidad del aire aceptable (AQI ${air.european_aqi.toFixed(0)})`);
  }

  if (air.pm2_5 > 25) {
    addLog('err', `PM2.5 elevado: ${air.pm2_5.toFixed(1)} µg/m³`);
  } else if (air.pm2_5 > 15) {
    addLog('warn', `PM2.5 por encima de lo recomendado: ${air.pm2_5.toFixed(1)} µg/m³`);
  }

  if (air.nitrogen_dioxide > 40) {
    addLog('err', `NO₂ elevado: ${air.nitrogen_dioxide.toFixed(1)} µg/m³`);
  }

  if (meteo.wind_speed_10m < 5) {
    addLog('warn', `Viento débil (${meteo.wind_speed_10m.toFixed(1)} km/h) — favorece acumulación de contaminantes`);
  } else {
    addLog('ok', `Viento suficiente (${meteo.wind_speed_10m.toFixed(1)} km/h) — dispersión activa`);
  }

  if (meteo.precipitation > 0) {
    addLog('ok', `Precipitación: ${meteo.precipitation.toFixed(1)} mm — limpieza atmosférica`);
  }
}

// ---------------------------------------------------------
// Gráficos Chart.js
// ---------------------------------------------------------
function renderLineChart(labels, pm25, pm10, no2, o3) {
  const ctx = document.getElementById('lineChart').getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 250);
  g.addColorStop(0, 'rgba(59,130,246,0.35)');
  g.addColorStop(1, 'rgba(59,130,246,0)');

  lineChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'PM2.5', data: pm25, borderColor: '#6b8e9b', backgroundColor: g, borderWidth: 2, tension: 0.35, fill: true, pointRadius: 0 },
        { label: 'PM10',  data: pm10, borderColor: '#7c9a7e', borderWidth: 2, tension: 0.35, pointRadius: 0 },
        { label: 'NO₂',   data: no2,  borderColor: '#d1a15d', borderWidth: 2, tension: 0.35, pointRadius: 0 },
        { label: 'O₃',    data: o3,   borderColor: '#9b7b98', borderWidth: 2, tension: 0.35, pointRadius: 0 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600 },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: '#cbd5e1', boxWidth: 12, font: { size: 11 } } },
        tooltip: {
          backgroundColor: '#0f172a',
          borderColor: '#334155',
          borderWidth: 1,
          titleColor: '#e2e8f0',
          bodyColor: '#cbd5e1',
        },
      },
      scales: {
        x: { ticks: { color: '#64748b', maxTicksLimit: 8, font: { size: 10 } }, grid: { color: '#1e293b' } },
        y: {
          ticks: { color: '#64748b', font: { size: 10 } },
          grid: { color: '#1e293b' },
          title: { display: true, text: 'µg/m³', color: '#64748b', font: { size: 10 } },
        },
      },
    },
  });
}

function renderDoughnut(aqi) {
  const ctx = document.getElementById('aqiDoughnut').getContext('2d');
  const color = aqiColorHex(aqi);
  const val = clamp(aqi, 0, 120);

  aqiDoughnut = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['AQI', 'Resto'],
      datasets: [
        {
          data: [val, Math.max(0, 120 - val)],
          backgroundColor: [color, '#334155'],
          borderWidth: 0,
          circumference: 270,
          rotation: -135,
          cutout: '75%',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
    },
  });

  const center = document.getElementById('aqiCenter');
  center.textContent = aqi.toFixed(0);
  center.style.color = color;
  document.getElementById('aqiLabel').textContent = aqiLabel(aqi);
}

function renderTempBar(labels, temps) {
  const ctx = document.getElementById('tempBar').getContext('2d');
  tempBar = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: '°C',
          data: temps,
          backgroundColor: temps.map(t =>
            t >= 25 ? '#c26d5c' : t >= 15 ? '#d1a15d' : '#6b8e9b'
          ),
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          borderColor: '#334155',
          borderWidth: 1,
          titleColor: '#e2e8f0',
          bodyColor: '#cbd5e1',
          callbacks: { label: c => c.parsed.y.toFixed(1) + ' °C' },
        },
      },
      scales: {
        x: { ticks: { color: '#64748b', font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { color: '#64748b', font: { size: 10 } }, grid: { color: '#1e293b' } },
      },
    },
  });
}

// ---------------------------------------------------------
// Mapa
// ---------------------------------------------------------
function initMap() {
  map = L.map('map', {
    center: MADRID,
    zoom: 11,
    zoomControl: true,
    attributionControl: true,
  });

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);

  L.circleMarker(MADRID, {
    radius: 8,
    color: '#3b82f6',
    fillColor: '#3b82f6',
    fillOpacity: 0.85,
    weight: 2,
  })
    .addTo(map)
    .bindPopup('<b>Madrid centro</b><br>Datos del dashboard');
}

function renderHeatmapFromAQI(baseAqi) {
  if (heatLayer) {
    map.removeLayer(heatLayer);
    heatLayer = null;
  }

  const points = [];
  const intensity = clamp(baseAqi / 100, 0.15, 1);

  const hotspots = [
    { lat: 40.4168, lon: -3.7038, w: 1.00 }, // Centro
    { lat: 40.4378, lon: -3.6788, w: 0.90 }, // Castellana
    { lat: 40.4052, lon: -3.6935, w: 0.85 }, // Atocha
    { lat: 40.4400, lon: -3.7200, w: 0.80 }, // Chamberí
    { lat: 40.3930, lon: -3.7100, w: 0.75 }, // Usera
    { lat: 40.4520, lon: -3.6300, w: 0.70 }, // Hortaleza
    { lat: 40.3800, lon: -3.7500, w: 0.65 }, // Carabanchel
    { lat: 40.4650, lon: -3.6900, w: 0.60 }, // Chamartín
  ];

  hotspots.forEach(h => {
    for (let i = 0; i < 12; i++) {
      const lat = h.lat + (Math.random() - 0.5) * 0.018;
      const lon = h.lon + (Math.random() - 0.5) * 0.022;
      const w = intensity * h.w * (0.6 + Math.random() * 0.4);
      points.push([lat, lon, w]);
    }
  });

  heatLayer = L.heatLayer(points, {
    radius: 28,
    blur: 22,
    maxZoom: 13,
    minOpacity: 0.25,
    gradient: {
      0.0: '#1e3a8a',
      0.3: '#22c55e',
      0.5: '#f59e0b',
      0.7: '#f97316',
      0.9: '#ef4444',
    },
  }).addTo(map);
}

async function renderStationsFromOpenAQ() {
  try {
    const url = `https://api.openaq.org/v3/locations?coordinates=${LAT},${LON}&radius=25000&limit=50`;
    const res = await fetch(url, { headers: { 'X-API-Key': OPENAQ_KEY } });
    if (!res.ok) throw new Error('OpenAQ ' + res.status);

    const data = await res.json();

    stationMarkers.forEach(m => map.removeLayer(m));
    stationMarkers = [];

    data.results.forEach(loc => {
      if (!loc.coordinates) return;
      const { latitude, longitude } = loc.coordinates;

      const marker = L.circleMarker([latitude, longitude], {
        radius: 6,
        color: '#fff',
        weight: 1.5,
        fillColor: '#f59e0b',
        fillOpacity: 0.9,
      }).addTo(map);

      marker.bindPopup(
        `<b>${loc.name}</b><br>` +
        `País: ${loc.country?.name || '—'}<br>` +
        `Sensores: ${loc.sensors?.length || 0}`
      );

      stationMarkers.push(marker);
    });
  } catch (err) {
    console.warn('OpenAQ no disponible:', err.message);
  }
}

// ---------------------------------------------------------
// Carga principal de datos
// ---------------------------------------------------------
async function loadData() {
  try {
    const airUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}` +
      `&hourly=pm10,pm2_5,nitrogen_dioxide,ozone,european_aqi` +
      `&past_days=1&forecast_days=1&timezone=Europe/Madrid`;

    const meteoUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
      `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation,cloud_cover` +
      `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,cloud_cover,precipitation` +
      `&past_days=1&forecast_days=1&timezone=Europe/Madrid`;

    const [airRes, meteoRes] = await Promise.all([fetch(airUrl), fetch(meteoUrl)]);
    const air = await airRes.json();
    const meteo = await meteoRes.json();

    // Índice de la hora actual dentro de la serie
    const now = new Date();
    const nowISO =
      `${now.getFullYear()}-` +
      `${String(now.getMonth() + 1).padStart(2, '0')}-` +
      `${String(now.getDate()).padStart(2, '0')}T` +
      `${String(now.getHours()).padStart(2, '0')}:00`;

    let idx = air.hourly.time.findIndex(t => t === nowISO);
    if (idx < 0) idx = air.hourly.time.findIndex(t => t > nowISO);
    if (idx < 0) idx = air.hourly.time.length - 1;

    // Últimas 24 h
    const fromIdx = Math.max(0, idx - 24);
    const slice = arr => arr.slice(fromIdx, idx + 1);
    const airLabels = slice(air.hourly.time).map(t => t.slice(11, 16));

    // Valores actuales
    const cur = {
      temp:  meteo.current.temperature_2m,
      aqi:   air.hourly.european_aqi[idx] ?? 0,
      pm25:  air.hourly.pm2_5[idx] ?? 0,
      no2:   air.hourly.nitrogen_dioxide[idx] ?? 0,
      hum:   meteo.current.relative_humidity_2m,
      wind:  meteo.current.wind_speed_10m,
      cloud: meteo.current.cloud_cover,
      prec:  meteo.current.precipitation,
    };

    // Hora anterior para deltas
    const prevIdx = Math.max(0, idx - 1);
    const prev = {
      temp: meteo.hourly.temperature_2m[prevIdx],
      aqi:  air.hourly.european_aqi[prevIdx] ?? 0,
      pm25: air.hourly.pm2_5[prevIdx] ?? 0,
      no2:  air.hourly.nitrogen_dioxide[prevIdx] ?? 0,
    };

    // KPIs
    setKPI('kTemp', 'kTempD', `${fmt(cur.temp, 1)} °C`, cur.temp, prev.temp);
    setKPI('kAqi',  'kAqiD',  `${fmt(cur.aqi)}`,       cur.aqi,  prev.aqi);
    setKPI('kPm25', 'kPm25D', `${fmt(cur.pm25, 1)} µg/m³`, cur.pm25, prev.pm25);
    setKPI('kNo2',  'kNo2D',  `${fmt(cur.no2, 1)} µg/m³`,  cur.no2,  prev.no2);

    // Reconstruir gráficos
    if (lineChart)   lineChart.destroy();
    if (aqiDoughnut) aqiDoughnut.destroy();
    if (tempBar)     tempBar.destroy();

    renderLineChart(
      airLabels,
      slice(air.hourly.pm2_5),
      slice(air.hourly.pm10),
      slice(air.hourly.nitrogen_dioxide),
      slice(air.hourly.ozone)
    );
    renderDoughnut(cur.aqi);

    // Pronóstico 12 h
    const fcFrom = idx + 1;
    const fcTo = Math.min(air.hourly.time.length, idx + 13);
    const fcLabels = air.hourly.time.slice(fcFrom, fcTo).map(t => t.slice(11, 16));
    const fcTemps = meteo.hourly.temperature_2m.slice(fcFrom, fcTo);
    renderTempBar(fcLabels, fcTemps);

    // Gauges meteo
    document.getElementById('gHum').textContent = `${fmt(cur.hum)}%`;
    document.getElementById('bHum').style.width = `${cur.hum}%`;

    document.getElementById('gWind').textContent = fmt(cur.wind, 1);
    const windBar = document.getElementById('bWind');
    windBar.style.width = `${clamp(cur.wind, 0, 100)}%`;
    windBar.style.background = cur.wind < 5 ? '#ef4444' : cur.wind < 20 ? '#22c55e' : '#f59e0b';

    document.getElementById('gCloud').textContent = `${fmt(cur.cloud)}%`;
    document.getElementById('bCloud').style.width = `${cur.cloud}%`;

    const precMax = 5;
    document.getElementById('gPrec').textContent = fmt(cur.prec, 1);
    document.getElementById('bPrec').style.width = `${clamp((cur.prec / precMax) * 100, 0, 100)}%`;

    // Mapa
    renderHeatmapFromAQI(cur.aqi);
    if (USE_OPENAQ) renderStationsFromOpenAQ();

    // Alertas
    generateAlerts(
      { european_aqi: cur.aqi, pm2_5: cur.pm25, nitrogen_dioxide: cur.no2 },
      { wind_speed_10m: cur.wind, precipitation: cur.prec }
    );
  } catch (err) {
    console.error(err);
    document.getElementById('log').innerHTML =
      `<div class="error">Error al cargar datos: ${err.message}</div>`;
  }
}

// ---------------------------------------------------------
// Arranque
// ---------------------------------------------------------
// Esperar un instante a que la página cargue los estilos antes de iniciar el mapa
window.addEventListener('load', () => {
    initMap();
    loadData();
    setInterval(loadData, REFRESH_MS);
    
    // Refrescar tamaño del mapa por si acaso
    setTimeout(() => { if(map) map.invalidateSize(); }, 500);
});