/**
 * Servicio para almacenar puntos de sensores localmente y en la API
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CATEGORY_KEYS,
  createEmptyCategoryPoints,
  getUserPoints,
  normalizeCategoryKey,
  savePointsToApi,
} from './api';

const SENSOR_POINTS_KEY = '@LifeSync:sensorPoints';
const SENSOR_DATA_KEY = '@LifeSync:sensorData';
const USER_ID_KEY = '@LifeSync:userId';
const PENDING_CATEGORY_SYNC_KEY = '@LifeSync:pendingCategorySync';
const LAST_SYNCED_CATEGORY_POINTS_KEY = '@LifeSync:lastSyncedCategoryPoints';

const normalizePoints = (points) => {
  const numericPoints = Number(points);
  if (!Number.isFinite(numericPoints)) {
    return 0;
  }
  return Math.trunc(numericPoints);
};

const getPendingEntryPoints = (entry) => {
  if (entry && typeof entry === 'object') {
    return normalizePoints(entry.points);
  }
  return normalizePoints(entry);
};

const normalizePendingCategorySync = (rawPendingSync = {}) => {
  const normalizedPendingSync = {};

  Object.entries(rawPendingSync || {}).forEach(([rawCategory, rawEntry]) => {
    const categoryKey = normalizeCategoryKey(rawEntry?.category || rawCategory);
    if (!categoryKey) {
      return;
    }

    const existingEntry = normalizedPendingSync[categoryKey] || {};
    const rawEntryObject = rawEntry && typeof rawEntry === 'object' ? rawEntry : {};
    const resolvedPoints = Math.max(
      getPendingEntryPoints(existingEntry),
      getPendingEntryPoints(rawEntry)
    );

    normalizedPendingSync[categoryKey] = {
      ...existingEntry,
      ...rawEntryObject,
      category: categoryKey,
      points: resolvedPoints,
      reason: rawEntryObject.reason || existingEntry.reason || 'migrated_pending',
      updatedAt: rawEntryObject.updatedAt || existingEntry.updatedAt || new Date().toISOString(),
      attempts: Math.max(existingEntry.attempts || 0, rawEntryObject.attempts || 0),
      lastError: rawEntryObject.lastError || existingEntry.lastError || null,
    };
  });

  return normalizedPendingSync;
};

const getPendingCategorySync = async () => {
  try {
    const data = await AsyncStorage.getItem(PENDING_CATEGORY_SYNC_KEY);
    const parsed = data ? JSON.parse(data) : {};
    const normalized = normalizePendingCategorySync(parsed);

    if (JSON.stringify(parsed) !== JSON.stringify(normalized)) {
      await savePendingCategorySync(normalized);
    }

    return normalized;
  } catch (error) {
    console.error('[LifeSync] Error al obtener cola de sincronización:', error);
    return {};
  }
};

const savePendingCategorySync = async (pendingSync) => {
  await AsyncStorage.setItem(PENDING_CATEGORY_SYNC_KEY, JSON.stringify(pendingSync || {}));
};

const getLastSyncedCategoryPoints = async () => {
  try {
    const data = await AsyncStorage.getItem(LAST_SYNCED_CATEGORY_POINTS_KEY);
    return data ? JSON.parse(data) : {};
  } catch (error) {
    console.error('[LifeSync] Error al obtener últimos puntos sincronizados:', error);
    return {};
  }
};

const saveLastSyncedCategoryPoints = async (lastSynced) => {
  await AsyncStorage.setItem(LAST_SYNCED_CATEGORY_POINTS_KEY, JSON.stringify(lastSynced || {}));
};

const getCategoryTotalsFromData = (sensorPointsData) => {
  const categories = createEmptyCategoryPoints();

  Object.values(sensorPointsData || {}).forEach((sensor) => {
    const categoryKey = normalizeCategoryKey(sensor.category);
    if (categoryKey && Object.prototype.hasOwnProperty.call(categories, categoryKey)) {
      categories[categoryKey] += normalizePoints(sensor.points);
    }
  });

  return categories;
};

const markCategoryPending = async (category, totalPoints, reason = 'pending') => {
  const categoryKey = normalizeCategoryKey(category);
  if (!categoryKey) {
    return {};
  }

  const pendingSync = await getPendingCategorySync();
  pendingSync[categoryKey] = {
    category: categoryKey,
    points: normalizePoints(totalPoints),
    reason,
    updatedAt: new Date().toISOString(),
    attempts: pendingSync[categoryKey]?.attempts || 0,
    lastError: pendingSync[categoryKey]?.lastError || null,
  };
  await savePendingCategorySync(pendingSync);
  return pendingSync;
};

const clearCategoryPending = async (category) => {
  const categoryKey = normalizeCategoryKey(category);
  if (!categoryKey) {
    return {};
  }

  const pendingSync = await getPendingCategorySync();
  delete pendingSync[categoryKey];
  Object.keys(pendingSync).forEach((rawCategory) => {
    if (rawCategory !== categoryKey && normalizeCategoryKey(rawCategory) === categoryKey) {
      delete pendingSync[rawCategory];
    }
  });
  await savePendingCategorySync(pendingSync);
  return pendingSync;
};

const recordCategorySyncFailure = async (category, totalPoints, error) => {
  const categoryKey = normalizeCategoryKey(category);
  if (!categoryKey) {
    return {};
  }

  const pendingSync = await getPendingCategorySync();
  const current = pendingSync[categoryKey] || {};
  pendingSync[categoryKey] = {
    category: categoryKey,
    points: normalizePoints(totalPoints),
    reason: 'sync_failed',
    updatedAt: new Date().toISOString(),
    lastAttemptAt: new Date().toISOString(),
    attempts: (current.attempts || 0) + 1,
    lastError: error || 'Error al sincronizar puntos',
  };
  await savePendingCategorySync(pendingSync);
  return pendingSync;
};

const resolvePendingTotal = (categoryKey, localCategoryPoints, pendingSync) => {
  const localTotal = normalizePoints(localCategoryPoints?.[categoryKey] || 0);
  const normalizedPendingSync = normalizePendingCategorySync(pendingSync);
  const pendingTotal = normalizedPendingSync?.[categoryKey]?.points;

  if (pendingTotal === undefined || pendingTotal === null) {
    return localTotal;
  }

  // La cola representa puntos ya calculados que no llegaron a la nube. Si por
  // reinstalación/restore falta el detalle por sensor, no debemos bajarlos a 0.
  return Math.max(localTotal, normalizePoints(pendingTotal));
};

/**
 * Obtiene todos los puntos de sensores guardados
 */
export const getSensorPoints = async () => {
  try {
    const data = await AsyncStorage.getItem(SENSOR_POINTS_KEY);
    if (data) {
      return JSON.parse(data);
    }
    return {};
  } catch (error) {
    console.error('[LifeSync] Error al obtener puntos de sensores:', error);
    return {};
  }
};

/**
 * Guarda los puntos de un sensor específico localmente y en la API
 */
export const saveSensorPoints = async (sensorId, points, category) => {
  try {
    const categoryKey = normalizeCategoryKey(category);
    const safePoints = Math.max(0, normalizePoints(points));
    console.log(`[LifeSync][Storage] Guardando puntos: sensorId=${sensorId}, points=${safePoints}, category=${categoryKey || category}`);
    const currentData = await getSensorPoints();
    currentData[sensorId] = {
      points: safePoints,
      category: categoryKey || category,
      lastUpdate: new Date().toISOString(),
    };
    await AsyncStorage.setItem(SENSOR_POINTS_KEY, JSON.stringify(currentData));
    console.log(`[LifeSync][Storage] Puntos guardados exitosamente para sensor ${sensorId}`);

    if (categoryKey) {
      const categoryTotals = getCategoryTotalsFromData(currentData);
      await markCategoryPending(categoryKey, categoryTotals[categoryKey], 'local_update');
      await syncPendingSensorPoints({ categories: [categoryKey], forceRefreshAttributes: false });
    }

    return currentData;
  } catch (error) {
    console.error('[LifeSync] Error al guardar puntos de sensor:', error);
    return null;
  }
};

/**
 * Obtiene los puntos de un sensor específico
 */
export const getSensorPointsById = async (sensorId) => {
  try {
    const data = await getSensorPoints();
    return data[sensorId]?.points || 0;
  } catch (error) {
    console.error('[LifeSync] Error al obtener puntos del sensor:', error);
    return 0;
  }
};

/**
 * Obtiene todos los puntos agrupados por categoría
 */
export const getPointsByCategory = async () => {
  try {
    const data = await getSensorPoints();
    return getCategoryTotalsFromData(data);
  } catch (error) {
    console.error('[LifeSync] Error al obtener puntos por categoría:', error);
    return createEmptyCategoryPoints();
  }
};

export const getPendingSyncStatus = async () => {
  const [pendingSync, lastSyncedCategoryPoints, localCategoryPoints] = await Promise.all([
    getPendingCategorySync(),
    getLastSyncedCategoryPoints(),
    getPointsByCategory(),
  ]);

  return {
    pendingSync,
    lastSyncedCategoryPoints,
    localCategoryPoints,
    hasPending: Object.keys(pendingSync || {}).length > 0,
  };
};

export const ensurePendingSyncForLocalDifferences = async () => {
  const [sensorPointsData, localCategoryPoints, lastSyncedCategoryPoints, pendingSync] = await Promise.all([
    getSensorPoints(),
    getPointsByCategory(),
    getLastSyncedCategoryPoints(),
    getPendingCategorySync(),
  ]);
  const categoriesWithLocalSensorData = new Set();
  Object.values(sensorPointsData || {}).forEach((sensor) => {
    const categoryKey = normalizeCategoryKey(sensor.category);
    if (categoryKey) {
      categoriesWithLocalSensorData.add(categoryKey);
    }
  });

  const nextPendingSync = { ...pendingSync };
  CATEGORY_KEYS.forEach((categoryKey) => {
    const resolvedTotal = resolvePendingTotal(categoryKey, localCategoryPoints, nextPendingSync);
    const syncedTotal = lastSyncedCategoryPoints[categoryKey];
    const hasPending = Boolean(nextPendingSync[categoryKey]);
    const hasLocalPoints = resolvedTotal !== 0;
    const hasLocalSensorData = categoriesWithLocalSensorData.has(categoryKey);

    if ((hasPending || hasLocalPoints || hasLocalSensorData) && normalizePoints(syncedTotal) !== resolvedTotal) {
      nextPendingSync[categoryKey] = {
        ...(nextPendingSync[categoryKey] || {}),
        category: categoryKey,
        points: resolvedTotal,
        reason: nextPendingSync[categoryKey]?.reason || 'local_diff',
        updatedAt: new Date().toISOString(),
        attempts: nextPendingSync[categoryKey]?.attempts || 0,
      };
    }
  });

  await savePendingCategorySync(nextPendingSync);
  return nextPendingSync;
};

export const syncPendingSensorPoints = async ({
  categories = null,
  forceRefreshAttributes = false,
} = {}) => {
  try {
    const userId = await AsyncStorage.getItem(USER_ID_KEY);
    const localCategoryPoints = await getPointsByCategory();

    if (!userId) {
      const existingPending = await getPendingCategorySync();
      const targetCategories = categories || CATEGORY_KEYS;
      for (const categoryKey of targetCategories) {
        const pendingTotal = resolvePendingTotal(categoryKey, localCategoryPoints, existingPending);
        if (pendingTotal !== 0 || existingPending[categoryKey]) {
          await markCategoryPending(categoryKey, pendingTotal, 'missing_user');
        }
      }
      return { success: false, error: 'Usuario no autenticado', pending: await getPendingCategorySync() };
    }

    if (forceRefreshAttributes) {
      await getUserPoints(userId);
    }

    await ensurePendingSyncForLocalDifferences();
    const pendingSync = await getPendingCategorySync();
    const targetCategories = categories || Object.keys(pendingSync);
    const lastSyncedCategoryPoints = await getLastSyncedCategoryPoints();
    const results = {};
    let allSucceeded = true;

    for (const rawCategory of targetCategories) {
      const categoryKey = normalizeCategoryKey(rawCategory);
      if (!categoryKey) {
        continue;
      }

      const pendingEntry = pendingSync[categoryKey];
      const totalCategoryPoints = resolvePendingTotal(categoryKey, localCategoryPoints, pendingSync);
      const alreadySynced = normalizePoints(lastSyncedCategoryPoints[categoryKey]) === totalCategoryPoints;

      if (!pendingEntry && alreadySynced) {
        results[categoryKey] = { success: true, skipped: true };
        continue;
      }

      console.log(`[LifeSync][Storage] Sincronizando categoría ${categoryKey}: ${totalCategoryPoints} puntos`);
      let apiResult = await savePointsToApi(userId, categoryKey, totalCategoryPoints);

      if (!apiResult.success && /id_attributes/i.test(apiResult.error || '')) {
        await getUserPoints(userId);
        apiResult = await savePointsToApi(userId, categoryKey, totalCategoryPoints);
      }

      if (apiResult.success) {
        lastSyncedCategoryPoints[categoryKey] = totalCategoryPoints;
        await saveLastSyncedCategoryPoints(lastSyncedCategoryPoints);
        await clearCategoryPending(categoryKey);
        results[categoryKey] = { success: true, points: totalCategoryPoints };
        console.log(`[LifeSync][Storage] Categoría ${categoryKey} sincronizada correctamente`);
      } else {
        allSucceeded = false;
        await recordCategorySyncFailure(categoryKey, totalCategoryPoints, apiResult.error);
        results[categoryKey] = { success: false, error: apiResult.error, points: totalCategoryPoints };
        console.warn(`[LifeSync][Storage] Error al sincronizar ${categoryKey}: ${apiResult.error}`);
      }
    }

    return {
      success: allSucceeded,
      results,
      pending: await getPendingCategorySync(),
    };
  } catch (error) {
    console.error('[LifeSync][Storage] Error al sincronizar puntos pendientes:', error);
    return {
      success: false,
      error: error.message || 'Error al sincronizar puntos pendientes',
      pending: await getPendingCategorySync(),
    };
  }
};

/**
 * Guarda datos de sensor
 */
export const saveSensorData = async (sensorId, data) => {
  try {
    const currentData = await AsyncStorage.getItem(SENSOR_DATA_KEY);
    const parsed = currentData ? JSON.parse(currentData) : {};
    parsed[sensorId] = {
      ...data,
      lastUpdate: new Date().toISOString(),
    };
    await AsyncStorage.setItem(SENSOR_DATA_KEY, JSON.stringify(parsed));
  } catch (error) {
    console.error('[LifeSync] Error al guardar datos de sensor:', error);
  }
};

/**
 * Obtiene datos de sensor
 */
export const getSensorData = async (sensorId) => {
  try {
    const data = await AsyncStorage.getItem(SENSOR_DATA_KEY);
    if (data) {
      const parsed = JSON.parse(data);
      return parsed[sensorId] || null;
    }
    return null;
  } catch (error) {
    console.error('[LifeSync] Error al obtener datos de sensor:', error);
    return null;
  }
};

/**
 * Limpia todos los datos de sensores
 */
export const clearSensorData = async () => {
  try {
    await AsyncStorage.multiRemove([
      SENSOR_POINTS_KEY,
      SENSOR_DATA_KEY,
      PENDING_CATEGORY_SYNC_KEY,
      LAST_SYNCED_CATEGORY_POINTS_KEY,
    ]);
  } catch (error) {
    console.error('[LifeSync] Error al limpiar datos de sensores:', error);
  }
};

