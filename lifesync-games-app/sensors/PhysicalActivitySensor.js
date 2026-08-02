import AsyncStorage from '@react-native-async-storage/async-storage';
import { leerActividadHoy, leerHistorial7Dias } from '../services/googleHealthApi';
import {
  puntosPasos,
  puntosMinutos,
  bonusRacha,
  calcularRacha,
} from '../utils/vitasyncTransferFunctions';

// ── Configuración ──────────────────────────────────────────────────────

const GOOGLE_TOKEN_KEY = '@LifeSync:vitasync_googleToken';
const LSG_SESSION_KEY = '@LifeSync:vitasync_lsgSession';
const DAILY_CREDIT_KEY = '@LifeSync:vitasync_dailyCredit';

const GOOGLE_CLIENT_ID = '154103912940-lcd0idi1l6kichvem3nu877aeg4rg719.apps.googleusercontent.com';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

const LSG_AUTH_URL = 'https://lsg.diinf.usach.cl/lsg-auth/login';
const LSG_WHOAMI_URL = 'https://lsg.diinf.usach.cl/lsg-auth/whoami';
const LSG_ADJUST_URL = (playerId) =>
  `https://lsg.diinf.usach.cl/lsg-core-api/players/${playerId}/points/adjust`;
const VIDEOGAME_ID = 22;
const DIMENSION_ID = 2; // FISICO_BASE

// ── Sensor de actividad física (Google Health) ──────────────────────────
// Sigue el mismo contrato que StepCounterSensor: constructor, start(),
// update(), stop(), getStats(), restoreFromData().

export class PhysicalActivitySensor {
  constructor(sensorId, category, onDataUpdate, onPointsUpdate) {
    this.sensorId = sensorId;
    this.category = category;
    this.onDataUpdate = onDataUpdate;
    this.onPointsUpdate = onPointsUpdate;
    this.isActive = false;
    this.lastStats = null;
  }

  restoreFromData(data) {
    this.lastStats = data || null;
  }

  async start() {
    this.isActive = true;
    await this.update();
    return true;
  }

  stop() {
    this.isActive = false;
    if (this.lastStats) {
      this.onDataUpdate(this.lastStats);
    }
  }

  getStats() {
    return this.lastStats || this._emptyStats();
  }

  _emptyStats() {
    return {
      pasos: 0,
      minutos: 0,
      racha: 0,
      puntosHoy: 0,
      ultimaSync: null,
      conectadoGoogle: false,
      conectadoLSG: false,
    };
  }

  /**
   * Lee actividad real de Google Health, calcula puntos con las
   * funciones de transferencia del GDD, y acredita el delta pendiente
   * en LSG si hay sesión activa. Se puede llamar repetidamente sin
   * riesgo de duplicar créditos (ver _enviarDeltaSiCorresponde).
   */
  async update() {
    const googleToken = await this._getGoogleAccessToken();
    const lsgSession = await this._getLsgSession();

    const stats = this._emptyStats();
    stats.conectadoGoogle = !!googleToken;
    stats.conectadoLSG = !!lsgSession;

    if (!googleToken) {
      this.lastStats = stats;
      this.onDataUpdate(stats);
      return stats;
    }

    const hoy = await leerActividadHoy(googleToken);
    const historial = await leerHistorial7Dias(googleToken);
    const racha = calcularRacha(historial);

    const pPasos = puntosPasos(hoy.pasos);
    const pMinutos = puntosMinutos(hoy.minutos);
    const pBonus = bonusRacha(racha);
    const total = pPasos + pMinutos + pBonus;

    stats.pasos = hoy.pasos;
    stats.minutos = hoy.minutos;
    stats.racha = racha;
    stats.puntosHoy = total;
    stats.ultimaSync = new Date().toISOString();

    this.lastStats = stats;
    this.onDataUpdate(stats);

    if (lsgSession) {
      await this._enviarDeltaSiCorresponde(lsgSession, hoy.fecha, total);
    }

    return stats;
  }

  // ── Manejo de token de Google (lectura + refresco) ────────────────────

  async _getGoogleAccessToken() {
    const raw = await AsyncStorage.getItem(GOOGLE_TOKEN_KEY);
    if (!raw) return null;

    const tokenData = JSON.parse(raw);
    const expiry = tokenData.expiry ? new Date(tokenData.expiry) : null;
    const now = new Date();

    if (expiry && now < expiry) {
      return tokenData.accessToken;
    }

    // Token vencido: intentar refrescar (sin client_secret, cliente público)
    if (!tokenData.refreshToken) return null;

    try {
      const resp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: GOOGLE_CLIENT_ID,
          grant_type: 'refresh_token',
          refresh_token: tokenData.refreshToken,
        }).toString(),
      });

      if (!resp.ok) {
        console.log('[PhysicalActivitySensor] Refresh de Google falló:', resp.status);
        // Probablemente revocado (apps en estado "Prueba" caducan el
        // refresh_token a los 7 días) — requiere nueva autorización.
        return null;
      }

      const refreshed = await resp.json();
      const newExpiry = new Date(Date.now() + refreshed.expires_in * 1000).toISOString();
      const updated = { ...tokenData, accessToken: refreshed.access_token, expiry: newExpiry };
      await AsyncStorage.setItem(GOOGLE_TOKEN_KEY, JSON.stringify(updated));
      return updated.accessToken;
    } catch (e) {
      console.log('[PhysicalActivitySensor] Error refrescando token Google:', e);
      return null;
    }
  }

  async _getLsgSession() {
    const raw = await AsyncStorage.getItem(LSG_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  }

  // ── Envío de puntos a LSG, solo el delta no acreditado ────────────────

  async _enviarDeltaSiCorresponde(lsgSession, fecha, totalHoy) {
    const raw = await AsyncStorage.getItem(DAILY_CREDIT_KEY);
    const credit = raw ? JSON.parse(raw) : { fecha: null, acreditado: 0 };

    // Si cambió el día, el acumulado acreditado se reinicia a 0
    const acreditadoPrevio = credit.fecha === fecha ? credit.acreditado : 0;
    const delta = totalHoy - acreditadoPrevio;

    if (delta <= 0) return;

    const ok = await this._enviarPuntosLSG(lsgSession, delta, fecha);
    if (ok) {
      await AsyncStorage.setItem(DAILY_CREDIT_KEY, JSON.stringify({ fecha, acreditado: totalHoy }));
      if (this.onPointsUpdate) this.onPointsUpdate(delta);
    }
  }

  async _enviarPuntosLSG(lsgSession, puntos, fecha) {
    const t0 = Date.now();
    try {
      const resp = await fetch(LSG_ADJUST_URL(lsgSession.playerId), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${lsgSession.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          point_dimension_id: DIMENSION_ID,
          direction: 'CREDIT',
          amount: puntos,
          reason: `Actividad física ${fecha} (app móvil)`,
          videogame_id: VIDEOGAME_ID,
        }),
      });
      const durationMs = Date.now() - t0;
      console.log(`[PhysicalActivitySensor] Tiempo de envío a LSG: ${durationMs} ms`);

      if (resp.status === 401) {
        // JWT expirado o inválido: se limpia la sesión guardada para
        // que la UI vuelva a pedir login, en vez de reintentar en
        // silencio con un token que nunca va a funcionar.
        console.log('[PhysicalActivitySensor] JWT de LSG expirado/inválido. Cerrando sesión local.');
        await logoutLsgVitaSync();
        return false;
      }

      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        console.log(`[PhysicalActivitySensor] Error LSG: HTTP ${resp.status} — ${text.slice(0, 200)}`);
      }
      return resp.ok;
    } catch (e) {
      const durationMs = Date.now() - t0;
      console.log(`[PhysicalActivitySensor] Error de red al enviar puntos (${durationMs} ms):`, e);
      return false;
    }
  }
}

// ── Funciones de sesión, para usar desde una pantalla de login propia ──
// (independientes de AuthContext.js, que usa un contrato de API distinto)

export async function loginLsgVitaSync(usuario, password) {
  const resp = await fetch(LSG_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: usuario, password }).toString(),
  });
  if (!resp.ok) throw new Error(`Login LSG fallido: HTTP ${resp.status}`);

  const data = await resp.json();
  const token = data.access_token || data.token;
  if (!token) throw new Error('Login LSG: no se obtuvo token.');

  const whoamiResp = await fetch(LSG_WHOAMI_URL, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!whoamiResp.ok) throw new Error('No se pudo obtener el perfil del jugador.');

  const whoami = await whoamiResp.json();
  const playerId = whoami.id_players;
  if (!playerId) throw new Error('No se obtuvo player_id.');

  await AsyncStorage.setItem(LSG_SESSION_KEY, JSON.stringify({ token, playerId }));
  return { token, playerId };
}

export async function logoutLsgVitaSync() {
  await AsyncStorage.removeItem(LSG_SESSION_KEY);
}

export async function getLsgVitaSyncSession() {
  const raw = await AsyncStorage.getItem(LSG_SESSION_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function saveGoogleToken(accessToken, refreshToken, expiresIn) {
  const expiry = new Date(Date.now() + expiresIn * 1000).toISOString();
  await AsyncStorage.setItem(
    GOOGLE_TOKEN_KEY,
    JSON.stringify({ accessToken, refreshToken, expiry })
  );
}

export async function logoutGoogle() {
  await AsyncStorage.removeItem(GOOGLE_TOKEN_KEY);
}

export async function isGoogleConnected() {
  const raw = await AsyncStorage.getItem(GOOGLE_TOKEN_KEY);
  return !!raw;
}

/**
 * Lee el saldo real de puntos de la dimensión física (FISICO_BASE, id=2)
 * desde LSG, usando la sesión guardada por loginLsgVitaSync(). Es el
 * mismo endpoint que ya usa vitasync_sensor.py (GET .../points/balance).
 */
export async function getFisicaBalance() {
  const session = await getLsgVitaSyncSession();
  if (!session) return null;

  try {
    const resp = await fetch(
      `https://lsg.diinf.usach.cl/lsg-core-api/players/${session.playerId}/points/balance`,
      { headers: { Authorization: `Bearer ${session.token}` } }
    );
    if (!resp.ok) {
      console.log('[PhysicalActivitySensor] Error al leer balance:', resp.status);
      return null;
    }
    const data = await resp.json();
    const puntosArray = Array.isArray(data) ? data : [];
    const fisico = puntosArray.find(
      (p) => p.point_dimension_id === DIMENSION_ID || p.dimension_id === DIMENSION_ID
    );
    return fisico ? Number(fisico.balance ?? fisico.points ?? 0) : 0;
  } catch (e) {
    console.log('[PhysicalActivitySensor] Error de red al leer balance:', e);
    return null;
  }
}