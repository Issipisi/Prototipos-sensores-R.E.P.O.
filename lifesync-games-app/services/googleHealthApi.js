/**
 * Lectura de Google Health API v4, puerto de _daily_rollup() /
 * leer_actividad_hoy() / leer_historial_7dias() de vitasync_sensor.py.
 */

const HEALTH_API_BASE = 'https://health.googleapis.com/v4';

function formatDateParts(date) {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/**
 * Devuelve la fecha en formato YYYY-MM-DD usando componentes LOCALES,
 * no UTC. Usar date.toISOString() aquí es un bug: convierte a UTC,
 * lo que en Chile (UTC-3) hace que cualquier ejecución entre ~21:00 y
 * 23:59 hora local calcule la fecha del día siguiente, rompiendo el
 * seguimiento de crédito diario (_enviarDeltaSiCorresponde en
 * PhysicalActivitySensor.js) al confundir dos días calendario
 * distintos con la misma clave de fecha.
 */
function toIsoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Llama al endpoint dailyRollUp para un dataType puntual (steps,
 * active-minutes) y retorna el total acumulado del día (0 si no hay
 * datos o hay error). No lanza excepción — igual que en Python, un
 * fallo de red o HTTP se traduce en 0, no en throw.
 */
async function dailyRollup(accessToken, dataType, date) {
  const dateParts = formatDateParts(date);
  const url = `${HEALTH_API_BASE}/users/me/dataTypes/${dataType}/dataPoints:dailyRollUp`;
  const body = {
    range: {
      start: { date: dateParts, time: { hours: 0, minutes: 0, seconds: 0 } },
      end: { date: dateParts, time: { hours: 23, minutes: 59, seconds: 59 } },
    },
    windowSizeDays: 1,
  };

  let resp;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    console.log(`[GoogleHealth] Error de conexión (${dataType}):`, e.message);
    return 0;
  }

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    console.log(`[GoogleHealth] Error ${dataType}: HTTP ${resp.status} — ${text.slice(0, 200)}`);
    return 0;
  }

  const data = await resp.json();
  const puntos = data.rollupDataPoints || [];
  if (puntos.length === 0) return 0;

  if (dataType === 'steps') {
    const campo = puntos[0].steps || {};
    return parseInt(campo.countSum || 0, 10);
  }

  if (dataType === 'active-minutes') {
    // Igual que en Python: se excluye deliberadamente LIGHT, solo
    // se suman MODERATE y VIGOROUS (RF-S-03).
    const campo = puntos[0].activeMinutes || {};
    const niveles = campo.activeMinutesRollupByActivityLevel || [];
    return niveles
      .filter((n) => n.activityLevel === 'MODERATE' || n.activityLevel === 'VIGOROUS')
      .reduce((sum, n) => sum + parseInt(n.activeMinutesSum || 0, 10), 0);
  }

  return 0;
}

/** Lee pasos y minutos activos de hoy. Retorna { fecha, pasos, minutos }. */
export async function leerActividadHoy(accessToken) {
  const hoy = new Date();
  const pasos = await dailyRollup(accessToken, 'steps', hoy);
  const minutos = await dailyRollup(accessToken, 'active-minutes', hoy);
  console.log(`[GoogleHealth] Pasos hoy (${toIsoDate(hoy)}): ${pasos}`);
  console.log(`[GoogleHealth] Minutos activos hoy: ${minutos}`);
  return { fecha: toIsoDate(hoy), pasos, minutos };
}

/**
 * Lee actividad de los últimos 7 días (hoy incluido).
 * Retorna array [{fecha, pasos, minutos}] descendente (hoy primero).
 */
export async function leerHistorial7Dias(accessToken) {
  const hoy = new Date();
  const historial = [];
  for (let i = 0; i < 7; i++) {
    const fecha = new Date(hoy);
    fecha.setDate(hoy.getDate() - i);
    const pasos = await dailyRollup(accessToken, 'steps', fecha);
    const minutos = await dailyRollup(accessToken, 'active-minutes', fecha);
    historial.push({ fecha: toIsoDate(fecha), pasos, minutos });
  }
  return historial;
}