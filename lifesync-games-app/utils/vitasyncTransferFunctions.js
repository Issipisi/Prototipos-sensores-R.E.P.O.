/**
 * Funciones de transferencia del GDD VitaSync (2.2/2.3), portadas
 * 1:1 desde vitasync_sensor.py. Puras, sin dependencias de API ni UI —
 * se pueden probar de forma aislada, igual que se validaron en Python.
 */

// ── Umbrales oficiales GDD VitaSync 2.2 ───────────────────────────────
export const PASOS_UMBRAL_MIN = 3_000;
export const PASOS_UMBRAL_OPT = 10_000;
export const MINUTOS_UMBRAL_MIN = 30;
export const MINUTOS_UMBRAL_OPT = 60;

export const PASOS_P_PISO = 20;   // piso garantizado al alcanzar PASOS_UMBRAL_MIN
export const PASOS_P_MAX = 40;    // techo al alcanzar/superar PASOS_UMBRAL_OPT

export const MINUTOS_P_PISO = 20; // piso garantizado al alcanzar MINUTOS_UMBRAL_MIN
export const MINUTOS_P_MAX = 40;  // techo al alcanzar/superar MINUTOS_UMBRAL_OPT

// Bonus de racha activa (GDD 2.3.2)
export const RACHA_NIVEL1_DIAS = 2;
export const RACHA_NIVEL2_DIAS = 5;
export const RACHA_NIVEL1_BONUS = 50;
export const RACHA_NIVEL2_BONUS = 100;

/**
 * P1: piso + rampa lineal + techo.
 * - Bajo el umbral mínimo: 0 pts (RF-S-07, se ignora el dato).
 * - Al alcanzar el mínimo: PASOS_P_PISO pts garantizados.
 * - Entre mínimo y óptimo: interpolación lineal entre piso y techo.
 * - Al alcanzar/superar el óptimo: PASOS_P_MAX pts (techo).
 */
export function puntosPasos(pasos) {
  if (pasos < PASOS_UMBRAL_MIN) return 0;
  if (pasos >= PASOS_UMBRAL_OPT) return PASOS_P_MAX;
  const rango = PASOS_UMBRAL_OPT - PASOS_UMBRAL_MIN;
  const extra = PASOS_P_MAX - PASOS_P_PISO;
  return Math.floor(PASOS_P_PISO + (extra * (pasos - PASOS_UMBRAL_MIN)) / rango);
}

/**
 * P2: piso + rampa lineal + techo, análoga a puntosPasos()
 * pero sobre minutos de actividad moderada/intensa.
 */
export function puntosMinutos(minutos) {
  if (minutos < MINUTOS_UMBRAL_MIN) return 0;
  if (minutos >= MINUTOS_UMBRAL_OPT) return MINUTOS_P_MAX;
  const rango = MINUTOS_UMBRAL_OPT - MINUTOS_UMBRAL_MIN;
  const extra = MINUTOS_P_MAX - MINUTOS_P_PISO;
  return Math.floor(MINUTOS_P_PISO + (extra * (minutos - MINUTOS_UMBRAL_MIN)) / rango);
}

/** Bonus fijo por racha de días activos consecutivos. */
export function bonusRacha(diasRacha) {
  if (diasRacha >= RACHA_NIVEL2_DIAS) return RACHA_NIVEL2_BONUS;
  if (diasRacha >= RACHA_NIVEL1_DIAS) return RACHA_NIVEL1_BONUS;
  return 0;
}

/**
 * Calcula días consecutivos activos (pasos >= mín Y minutos >= mín).
 * historial: array [{fecha: 'YYYY-MM-DD', pasos, minutos}] ordenado
 * descendente (hoy primero), igual que leer_historial_7dias() en Python.
 */
export function calcularRacha(historial) {
  let racha = 0;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  for (let i = 0; i < historial.length; i++) {
    const dia = historial[i];
    const fecha = new Date(dia.fecha + 'T00:00:00');
    const esperada = new Date(hoy);
    esperada.setDate(hoy.getDate() - i);

    if (fecha.getTime() !== esperada.getTime()) break;

    if (dia.pasos >= PASOS_UMBRAL_MIN && dia.minutos >= MINUTOS_UMBRAL_MIN) {
      racha += 1;
    } else {
      break;
    }
  }
  return racha;
}