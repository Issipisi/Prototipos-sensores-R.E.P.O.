// API para autenticación y puntos
const API_BASE_URL = {
  USER: 'https://lsg.diinf.usach.cl/user-routes/',
  GET: 'https://lsg.diinf.usach.cl/get-routes/',
  POST: 'https://lsg.diinf.usach.cl/post-routes/',
};

export const login = async (username, password) => {
  try {
    if (!username || !password) {
      return { success: false, error: 'Por favor ingresa usuario y contraseña' };
    }

    const url = `${API_BASE_URL.USER}player/${username}/${password}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });
      
      clearTimeout(timeoutId);

      if (!response.ok) {
        return { success: false, error: 'Credenciales inválidas' };
      }

      const body = await response.text();
      const userId = body.trim().replace(/\D/g, '');
      
      if (!userId || userId === '0') {
        return { success: false, error: 'Credenciales inválidas' };
      }

      return { success: true, userId };
    } catch (fetchError) {
      clearTimeout(timeoutId);
      if (fetchError.name === 'AbortError') {
        return { success: false, error: 'Timeout. Verifica tu conexión a internet.' };
      }
      throw fetchError;
    }
  } catch (error) {
    return { success: false, error: 'Error de conexión. Verifica tu internet.' };
  }
};

export const getUserPoints = async (userId) => {
  try {
    if (!userId) {
      return { success: false, error: 'ID de usuario requerido' };
    }

    const url = `${API_BASE_URL.GET}player_all_attributes/${userId}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      return { success: false, error: 'Error al obtener puntos' };
    }

    const points = await response.json();
    const formattedPoints = createEmptyCategoryPoints();
    
    if (Array.isArray(points)) {
      points.forEach((point) => {
        const name = point.name || point.Name || '';
        const value = parseInt(point.data || point.Data || '0', 10);

        const categoryKey = getCategoryKeyFromAttributeName(name);
        if (categoryKey) {
          formattedPoints[categoryKey] = Number.isFinite(value) ? value : 0;
        }
      });
    }

    updateAttributeIdMap(points);
    return { success: true, points: formattedPoints, rawPoints: points };
  } catch (error) {
    return { success: false, error: 'Error al obtener puntos' };
  }
};

export const CATEGORY_TO_ATTRIBUTE_NAME = {
  social: 'Social',
  fisica: 'Fisica',
  afectivo: 'Afectivo',
  cognitivo: 'Cognitivo',
  linguistico: 'Lingüistico',
};

export const CATEGORY_KEYS = Object.keys(CATEGORY_TO_ATTRIBUTE_NAME);

const DEFAULT_CATEGORY_TO_ATTRIBUTE_ID = {
  social: 0,
  fisica: 1,
  afectivo: 2,
  cognitivo: 3,
  linguistico: 4,
};

const CATEGORY_ALIASES = {
  social: 'social',
  fisica: 'fisica',
  fisico: 'fisica',
  physical: 'fisica',
  afectivo: 'afectivo',
  afectiva: 'afectivo',
  afecto: 'afectivo',
  affective: 'afectivo',
  cognitivo: 'cognitivo',
  cognitiva: 'cognitivo',
  mental: 'cognitivo',
  cognitive: 'cognitivo',
  linguistico: 'linguistico',
  linguistica: 'linguistico',
  lenguaje: 'linguistico',
  language: 'linguistico',
};

export const createEmptyCategoryPoints = () => ({
  social: 0,
  fisica: 0,
  afectivo: 0,
  cognitivo: 0,
  linguistico: 0,
});

let attributeNameToIdMap = {};

const normalizeAttributeName = (name = '') => {
  return String(name)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\-\s]+/g, '')
    .toLowerCase();
};

export const normalizeCategoryKey = (category) => {
  const normalized = normalizeAttributeName(category);
  return CATEGORY_ALIASES[normalized] || null;
};

export const getCategoryKeyFromAttributeName = (name) => normalizeCategoryKey(name);

export const updateAttributeIdMap = (rawPoints) => {
  if (Array.isArray(rawPoints)) {
    rawPoints.forEach((point) => {
      const name = point.name || point.Name || '';
      const id = point.id_attributes ?? point.Id_attributes ?? point.id_attribute ?? point.Id_attribute;
      if (name && id !== undefined && id !== null) {
        attributeNameToIdMap[name] = id;
        attributeNameToIdMap[normalizeAttributeName(name)] = id;
        const categoryKey = getCategoryKeyFromAttributeName(name);
        if (categoryKey) {
          attributeNameToIdMap[CATEGORY_TO_ATTRIBUTE_NAME[categoryKey]] = id;
          attributeNameToIdMap[categoryKey] = id;
          attributeNameToIdMap[normalizeAttributeName(CATEGORY_TO_ATTRIBUTE_NAME[categoryKey])] = id;
        }
      }
    });
  }
};

export const getAttributeIdForCategory = (category) => {
  const categoryKey = normalizeCategoryKey(category);
  const attributeName = CATEGORY_TO_ATTRIBUTE_NAME[categoryKey];
  if (!attributeName) {
    return null;
  }
  return attributeNameToIdMap[attributeName]
    ?? attributeNameToIdMap[normalizeAttributeName(attributeName)]
    ?? attributeNameToIdMap[categoryKey]
    ?? DEFAULT_CATEGORY_TO_ATTRIBUTE_ID[categoryKey]
    ?? null;
};

export const savePointsToApi = async (userId, category, newPoints) => {
  try {
    if (!userId) {
      return { success: false, error: 'ID de usuario requerido' };
    }

    const categoryKey = normalizeCategoryKey(category);
    const attributeId = getAttributeIdForCategory(categoryKey);
    if (attributeId === undefined || attributeId === null) {
      return { success: false, error: `No se encontró id_attributes para la categoría ${category}` };
    }

    const url = `${API_BASE_URL.POST}player_attributes_single`;
    const payload = {
      id_player: parseInt(userId, 10),
      id_attributes: parseInt(attributeId, 10),
      new_data: parseInt(newPoints, 10),
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const responseText = await response.text().catch(() => '');
        return {
          success: false,
          error: `Error al guardar puntos: ${response.status}${responseText ? ` - ${responseText}` : ''}`,
        };
      }

      const responseText = await response.text().catch(() => '');
      return { success: true, response: responseText };
    } catch (fetchError) {
      clearTimeout(timeoutId);
      if (fetchError.name === 'AbortError') {
        return { success: false, error: 'Timeout. Verifica tu conexión a internet.' };
      }
      throw fetchError;
    }
  } catch (error) {
    return { success: false, error: 'Error de conexión al guardar puntos' };
  }
};

// Verifica la conexión con la API
export const checkConnection = async () => {
  try {
    const response = await fetch(`${API_BASE_URL.USER}`, {
      method: 'GET',
    });
    return response.ok;
  } catch (error) {
    return false;
  }
};

