import React, { useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { saveSensorPoints, saveSensorData, getSensorPointsById, getSensorData } from '../services/sensorStorage';
import { requestSensorPermissions, getSensorPermissionStatus } from '../services/sensorPermissions';
import { sensorManager } from '../services/sensorManager';
import { githubService } from '../services/githubService';

// Hook para manejar la lógica de cada sensor
export const useSensor = (sensor) => {
  const getInitialActiveState = () => {
    const isActiveInManager = sensorManager.isSensorActive(sensor.id);
    return isActiveInManager || sensor.isActive || false;
  };
  
  const [isActive, setIsActive] = useState(getInitialActiveState);
  const [points, setPoints] = useState(sensor.lastPoints || 0);
  const [sensorData, setSensorData] = useState(null);
  const [hasPermission, setHasPermission] = useState(null);
  const [permissionDetails, setPermissionDetails] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  
  const pointsRef = useRef(sensor.lastPoints || 0);
  const sensorIdRef = useRef(sensor.id);
  const categoryRef = useRef(sensor.category);
  const isRegisteredRef = useRef(false);
  const isInitialSyncRef = useRef(false);
  const isManualToggleRef = useRef(false);

  useEffect(() => {
    sensorIdRef.current = sensor.id;
    categoryRef.current = sensor.category;
  }, [sensor.id, sensor.category]);

  const syncStateFromManager = React.useCallback(() => {
    if (isManualToggleRef.current) {
      return;
    }
    
    const isActiveInManager = sensorManager.isSensorActive(sensor.id);
    setIsActive(prevActive => {
      if (isActiveInManager !== prevActive) {
        if (!isInitialSyncRef.current) {
          isInitialSyncRef.current = true;
        }
        return isActiveInManager;
      }
      return prevActive;
    });
  }, [sensor.id]);
  
  const syncState = React.useCallback(() => {
    syncStateFromManager();
  }, [syncStateFromManager]);

  useEffect(() => {
    if (!isRegisteredRef.current) {
      sensorManager.registerSensor(
        sensor.id,
        sensor.type,
        sensor.category,
        handleDataUpdate,
        handlePointsUpdate
      );
      isRegisteredRef.current = true;
    } else {
      sensorManager.updateCallbacks(sensor.id, handleDataUpdate, handlePointsUpdate);
    }

    syncStateFromManager();
    const timer = setTimeout(() => {
      isInitialSyncRef.current = true;
    }, 50);

    return () => {
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sensor.id, sensor.type, sensor.category]);

  useEffect(() => {
    loadSavedData();
  }, [sensor.id]);

  useEffect(() => {
    refreshSensor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sensor.id, sensor.type]);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    if (isManualToggleRef.current) {
      return;
    }

    if (!isInitialSyncRef.current) {
      return;
    }

    const isActiveInManager = sensorManager.isSensorActive(sensor.id);
    
    if (!isActive && isActiveInManager) {
      setIsActive(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', async nextAppState => {
      if (nextAppState === 'active') {
        const isActiveInManager = sensorManager.isSensorActive(sensor.id);
        if (isActiveInManager && !isActive) {
          setIsActive(true);
          await loadSavedData();
        } else if (isActive) {
          await loadSavedData();
        }
      }
    });

    return () => {
      subscription?.remove();
    };
  }, [isActive, sensor.id]);

  const loadSavedData = async () => {
    try {
      const savedPoints = await getSensorPointsById(sensor.id);
      if (savedPoints !== undefined && savedPoints !== null) {
        setPoints(Math.max(0, savedPoints)); // No permitir puntos negativos en el total
        pointsRef.current = Math.max(0, savedPoints);
      }
      const savedData = await getSensorData(sensor.id);
      if (savedData) {
        setSensorData(mergeSensorData(getInitialData(sensor.type), savedData));
        const sensorInstance = sensorManager.getSensor(sensor.id);
        if (sensorInstance) {
          if (
            sensor.type === 'step_count' &&
            savedData.steps !== undefined &&
            typeof sensorInstance.setStepCount === 'function'
          ) {
            sensorInstance.setStepCount(savedData.steps);
          }
        }
      } else {
        const initialData = getInitialData(sensor.type);
        setSensorData(initialData);
      }
    } catch (error) {
      const initialData = getInitialData(sensor.type);
      setSensorData(initialData);
    }
  };

  const handleDataUpdate = (data) => {
    setSensorData(prevData => {
      const mergedData = mergeSensorData(prevData || getInitialData(sensor.type), data);
      saveSensorData(sensorIdRef.current, mergedData);
      return mergedData;
    });
  };

  const handlePointsUpdate = (pointsToAdd) => {
    const currentPoints = pointsRef.current;
    const totalPoints = Math.max(0, currentPoints + pointsToAdd);
    const actualChange = totalPoints - currentPoints;
    
    if (actualChange !== 0) {
      setPoints(totalPoints);
      pointsRef.current = totalPoints;
      saveSensorPoints(sensorIdRef.current, totalPoints, categoryRef.current);
    }
  };

  const startSensor = async () => {
    setIsLoading(true);
    
    try {
      if (sensor.type === 'github_contributions') {
        const isConfigured = await githubService.isConfigured();
        if (!isConfigured) {
          setHasPermission(false);
          setIsLoading(false);
          setIsActive(false);
          alert('Por favor configura tu token y username de GitHub antes de activar el sensor.');
          return false;
        }
        
        try {
          const permissions = await githubService.verifyTokenPermissions();
          if (!permissions.valid || !permissions.canReadEvents) {
            setHasPermission(false);
            setIsLoading(false);
            setIsActive(false);
            alert(`El token de GitHub no tiene los permisos necesarios. ${permissions.message || 'Asegúrate de seleccionar "public_repo" y "read:user" al crear el token.'}`);
            return false;
          }
          setHasPermission(true);
        } catch (error) {
          setHasPermission(false);
          setIsLoading(false);
          setIsActive(false);
          alert(`Error al verificar permisos de GitHub: ${error.message}`);
          return false;
        }
      } else {
        const permissionResult = await requestSensorPermissions(sensor.type);
        setPermissionDetails(permissionResult);
        if (!permissionResult.granted) {
          setHasPermission(false);
          setIsLoading(false);
          // Mostrar información guiada si faltan permisos de uso de apps
          if ((sensor.type === 'app_sessions' || sensor.type === 'phone_usage') && permissionResult.needsPermission) {
            const { showPermissionInfo } = require('../services/sensorPermissions');
            showPermissionInfo(sensor.type);
          }
          alert(`Permiso denegado: ${permissionResult.error || 'No se pudo acceder al sensor'}`);
          setIsActive(false);
          return false;
        }
        setHasPermission(true);
      }
      
      if (!isRegisteredRef.current) {
        sensorManager.registerSensor(
          sensor.id,
          sensor.type,
          sensor.category,
          handleDataUpdate,
          handlePointsUpdate
        );
        isRegisteredRef.current = true;
      } else {
        sensorManager.updateCallbacks(sensor.id, handleDataUpdate, handlePointsUpdate);
      }
      
      const success = await sensorManager.startSensor(sensor.id, sensor.type, sensor.category, sensorData);
      
      if (success) {
        if (sensor.type === 'step_count') {
          await refreshSensor();
        }
        setIsLoading(false);
        setIsActive(true);
        return true;
      } else {
        throw new Error('No se pudo iniciar el sensor');
      }
    } catch (error) {
      alert('Error al iniciar el sensor: ' + error.message);
      setIsActive(false);
      setIsLoading(false);
      return false;
    }
  };

  const stopSensor = async () => {
    try {
      await sensorManager.stopSensor(sensor.id);
      const currentPoints = pointsRef.current;
      await saveSensorPoints(sensorIdRef.current, currentPoints, categoryRef.current);
      if (sensorData) {
        await saveSensorData(sensorIdRef.current, sensorData);
      }
    } catch (error) {
      // Ignorar errores menores
    }
    setIsLoading(false);
  };

  const toggleActive = async () => {
    isManualToggleRef.current = true;
    
    try {
      if (!isActive) {
        if (!isInitialSyncRef.current) {
          isInitialSyncRef.current = true;
        }
        
        setIsActive(true);
        const success = await startSensor();
        
        if (!success) {
          return;
        }
      } else {
        setIsActive(false);
        const currentPoints = pointsRef.current;
        if (currentPoints > 0) {
          await saveSensorPoints(sensorIdRef.current, currentPoints, categoryRef.current);
        }
        await stopSensor();
      }
    } finally {
      setTimeout(() => {
        isManualToggleRef.current = false;
      }, 1000);
    }
  };

  const refreshSensor = async () => {
    try {
      if (sensor.type === 'app_sessions' || sensor.type === 'phone_usage') {
        const { checkUsageStatsPermission } = require('../services/appUsageDetection');
        const permissionResult = await checkUsageStatsPermission();
        const hasPerms = permissionResult.granted && !permissionResult.simulationMode;
        setHasPermission(hasPerms);
        setPermissionDetails(permissionResult);
      } else {
        const permissionResult = await getSensorPermissionStatus(sensor.type);
        setHasPermission(permissionResult.granted);
        setPermissionDetails(permissionResult);
      }
    } catch (error) {
      // Ignorar errores menores
    }
    
    const sensorInstance = sensorManager.getSensor(sensor.id);
    if (isActive && sensorInstance) {
      try {
        if (typeof sensorInstance.update === 'function') {
          const updatedData = await sensorInstance.update();
          if (updatedData) {
            handleDataUpdate(updatedData);
          }
        }
      } catch (error) {
        // Ignorar errores menores
      }
    } else if (isActive) {
      setIsActive(false);
      setTimeout(() => {
        setIsActive(true);
      }, 500);
    }
  };

  const reloadData = async () => {
    await loadSavedData();
    syncStateFromManager();
  };

  return {
    isActive,
    points,
    sensorData,
    toggleActive,
    hasPermission,
    permissionDetails,
    isLoading,
    refreshSensor,
    reloadData,
    syncState,
  };
};

const getInitialData = (type) => {
  switch (type) {
    case 'app_sessions':
      return { 
        activeApps: 0, 
        totalTime: 0, 
        lastApp: 'Ninguna',
        lastAppCategory: 'Ninguna',
        positiveTime: 0,
        negativeTime: 0,
        neutralTime: 0,
        totalPoints: 0
      };
    case 'phone_usage':
      return { 
        totalUsage: 0, 
        healthyUsage: 0,
        unhealthyUsage: 0,
        pickups: 0, 
        avgSession: 0,
        currentTime: '--:--',
        isHealthyHour: true,
        totalPoints: 0
      };
    case 'step_count':
      return {
        steps: 0,
        distance: '0.00',
        distanceMeters: 0,
        calories: 0,
        speed: '0.0',
        speedKmh: 0,
        trackingEnabled: false,
        serviceRunning: false,
        syncHealthy: false,
        sensorMode: 'none',
        lastUpdate: 0,
      };
    case 'github_contributions':
      return {
        commits: 0,
        repos: 0,
        lastCommit: 'Nunca',
        lastCommitsProcessed: 0,
        isConfigured: false,
      };
    default:
      return null;
  }
};

const mergeSensorData = (baseData, incomingData) => {
  if (!incomingData) {
    return baseData;
  }

  return {
    ...(baseData || {}),
    ...incomingData,
  };
};
