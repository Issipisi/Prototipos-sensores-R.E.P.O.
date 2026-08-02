import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  DeviceEventEmitter,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Text, TextInput, Button, Surface, Divider } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useGoogleHealthAuthTest, exchangeCodeFromUrl } from '../sensors/googleHealthAuthTest';
import {
  PhysicalActivitySensor,
  loginLsgVitaSync,
  logoutLsgVitaSync,
  getLsgVitaSyncSession,
  logoutGoogle,
  isGoogleConnected,
} from '../sensors/PhysicalActivitySensor';

export default function PhysicalActivitySensorScreen() {
  const [lsgUsername, setLsgUsername] = useState('');
  const [lsgPassword, setLsgPassword] = useState('');
  const [showLsgPassword, setShowLsgPassword] = useState(false);
  const [lsgSession, setLsgSession] = useState(null);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [isLoadingLsg, setIsLoadingLsg] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [stats, setStats] = useState(null);

  const { request, promptAsync, redirectUri } = useGoogleHealthAuthTest();

  const sensor = React.useMemo(
    () =>
      new PhysicalActivitySensor(
        'physical_activity_google_health',
        'fisica_google_health',
        (newStats) => setStats(newStats),
        (pts) => {
          Alert.alert('🎉 Puntos acreditados', `Se enviaron ${pts} puntos a tu perfil LSG.`);
        }
      ),
    []
  );

  const refreshStatus = useCallback(async () => {
    const session = await getLsgVitaSyncSession();
    setLsgSession(session);
    const connected = await isGoogleConnected();
    setGoogleConnected(connected);
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('OAuthRedirect', async (url) => {
      if (request) {
        await exchangeCodeFromUrl(url, request, redirectUri);
        await refreshStatus();
      }
    });
    return () => subscription.remove();
  }, [request, redirectUri, refreshStatus]);

  const handleLsgLogin = async () => {
    if (!lsgUsername.trim() || !lsgPassword) {
      Alert.alert('Datos incompletos', 'Ingresa usuario y contraseña de LSG.');
      return;
    }
    setIsLoadingLsg(true);
    try {
      const session = await loginLsgVitaSync(lsgUsername.trim(), lsgPassword);
      setLsgSession(session);
      setLsgPassword('');
      setShowLsgPassword(false);
    } catch (err) {
      Alert.alert('Error de login LSG', String(err.message || err));
    } finally {
      setIsLoadingLsg(false);
    }
  };

  const handleLsgLogout = async () => {
    await logoutLsgVitaSync();
    setLsgSession(null);
  };

  const handleGoogleLogout = async () => {
    await logoutGoogle();
    setGoogleConnected(false);
    setStats(null);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const newStats = await sensor.update();
      setStats(newStats);
      await refreshStatus();
    } catch (err) {
      Alert.alert('Error al actualizar', String(err.message || err));
    } finally {
      setIsRefreshing(false);
    }
  };

  const scrollPaddingBottom = 40;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: scrollPaddingBottom }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <Text style={styles.headerIcon}>🏃</Text>
          <View style={styles.headerTextContainer}>
            <Text style={styles.title}>Sensor de Actividad Física</Text>
            <Text style={styles.subtitle}>Google Health · LifeSync-Games</Text>
          </View>
        </View>

        {/* ── Tarjeta destacada de puntos, al estilo del resto de la app ── */}
        <Surface style={styles.pointsCard} elevation={4}>
          <Text style={styles.pointsLabel}>Puntos calculados hoy</Text>
          <Text style={styles.pointsValue}>{stats ? stats.puntosHoy : '—'}</Text>
          <Text style={styles.pointsSubtext}>
            {stats?.ultimaSync
              ? `Última actualización: ${new Date(stats.ultimaSync).toLocaleTimeString('es-CL')}`
              : 'Sin datos todavía — presiona "Actualizar ahora"'}
          </Text>
        </Surface>

        {/* ── 1. Cuenta LSG ── */}
        <Surface style={styles.card} elevation={3}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardIcon}>🔗</Text>
            <Text style={styles.cardTitle}>Cuenta LifeSync-Games</Text>
          </View>
          <Divider style={styles.divider} />
          {lsgSession ? (
            <View>
              <View style={styles.statusRow}>
                <Text style={styles.statusIconOk}>✅</Text>
                <Text style={styles.statusOk}>Conectado — PlayerID: {lsgSession.playerId}</Text>
              </View>
              <Button
                mode="outlined"
                onPress={handleLsgLogout}
                style={styles.actionButton}
                textColor="#ff6b35"
              >
                Cerrar sesión LSG
              </Button>
            </View>
          ) : (
            <View>
              <TextInput
                label="Usuario LSG"
                value={lsgUsername}
                onChangeText={setLsgUsername}
                mode="outlined"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
                textColor="#fff"
                outlineColor="#3b4373"
                activeOutlineColor="#ff6b35"
                disabled={isLoadingLsg}
                left={<TextInput.Icon icon="account" color="#888" />}
              />
              <TextInput
                label="Contraseña LSG"
                value={lsgPassword}
                onChangeText={setLsgPassword}
                mode="outlined"
                secureTextEntry={!showLsgPassword}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
                textColor="#fff"
                outlineColor="#3b4373"
                activeOutlineColor="#ff6b35"
                disabled={isLoadingLsg}
                left={<TextInput.Icon icon="lock" color="#888" />}
                right={
                  <TextInput.Icon
                    icon={showLsgPassword ? 'eye-off' : 'eye'}
                    color="#888"
                    onPress={() => setShowLsgPassword((prev) => !prev)}
                    forceTextInputFocus={false}
                  />
                }
              />
              <Button
                mode="contained"
                onPress={handleLsgLogin}
                loading={isLoadingLsg}
                disabled={isLoadingLsg}
                style={styles.actionButtonPrimary}
                buttonColor="#ff6b35"
              >
                Iniciar sesión LSG
              </Button>
            </View>
          )}
        </Surface>

        {/* ── 2. Google Health ── */}
        <Surface style={styles.card} elevation={3}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardIcon}>💚</Text>
            <Text style={styles.cardTitle}>Google Health</Text>
          </View>
          <Divider style={styles.divider} />
          {googleConnected ? (
            <View>
              <View style={styles.statusRow}>
                <Text style={styles.statusIconOk}>✅</Text>
                <Text style={styles.statusOk}>Conectado</Text>
              </View>
              <Button
                mode="outlined"
                onPress={handleGoogleLogout}
                style={styles.actionButton}
                textColor="#ff6b35"
              >
                Desconectar Google Health
              </Button>
            </View>
          ) : (
            <View>
              <View style={styles.statusRow}>
                <Text style={styles.statusIconPending}>⏳</Text>
                <Text style={styles.statusPending}>No conectado</Text>
              </View>
              <Button
                mode="contained"
                onPress={() => promptAsync()}
                disabled={!request}
                style={styles.actionButtonPrimary}
                buttonColor="#ff6b35"
                icon="google-fit"
              >
                Conectar con Google Health
              </Button>
            </View>
          )}
        </Surface>

        {/* ── 3. Actividad de hoy ── */}
        <Surface style={styles.card} elevation={3}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardIcon}>📊</Text>
            <Text style={styles.cardTitle}>Actividad de hoy</Text>
          </View>
          <Divider style={styles.divider} />

          {stats ? (
            <View style={styles.statsGrid}>
              <View style={styles.statBox}>
                <Text style={styles.statBoxIcon}>👟</Text>
                <Text style={styles.statBoxValue}>{stats.pasos.toLocaleString()}</Text>
                <Text style={styles.statBoxLabel}>Pasos</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statBoxIcon}>🔥</Text>
                <Text style={styles.statBoxValue}>{stats.minutos}</Text>
                <Text style={styles.statBoxLabel}>Min. activos</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statBoxIcon}>⚡</Text>
                <Text style={styles.statBoxValue}>{stats.racha}</Text>
                <Text style={styles.statBoxLabel}>Racha (días)</Text>
              </View>
            </View>
          ) : (
            <Text style={styles.statusPending}>Sin datos todavía.</Text>
          )}

          <Button
            mode="contained"
            onPress={handleRefresh}
            disabled={isRefreshing || !googleConnected}
            style={styles.actionButtonPrimary}
            buttonColor="#ff6b35"
            icon="refresh"
          >
            {isRefreshing ? <ActivityIndicator color="#fff" size="small" /> : 'Actualizar ahora'}
          </Button>

          {!lsgSession && googleConnected && (
            <View style={styles.warningRow}>
              <Text style={styles.warningIcon}>⚠️</Text>
              <Text style={styles.warningText}>
                Conecta tu cuenta LSG para que los puntos se acrediten automáticamente.
              </Text>
            </View>
          )}
        </Surface>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a1a2e' },
  scrollContent: { padding: 20 },

  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  headerIcon: { fontSize: 36, marginRight: 14 },
  headerTextContainer: { flex: 1 },
  title: { fontSize: 22, fontWeight: '700', color: '#fff' },
  subtitle: { fontSize: 13, color: '#888', marginTop: 2 },

  pointsCard: {
    backgroundColor: '#2d3561',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 20,
  },
  pointsLabel: { fontSize: 14, color: '#aaa', fontWeight: '500', marginBottom: 8 },
  pointsValue: { fontSize: 48, fontWeight: 'bold', color: '#ff6b35', marginBottom: 8 },
  pointsSubtext: { fontSize: 12, color: '#888', textAlign: 'center' },

  card: {
    backgroundColor: '#2d3561',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  cardIcon: { fontSize: 22, marginRight: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#fff' },
  divider: { backgroundColor: '#3b4373', marginVertical: 14 },

  input: { marginBottom: 12, backgroundColor: '#1a1a2e' },
  actionButton: { marginTop: 4, borderRadius: 10, borderColor: '#ff6b35' },
  actionButtonPrimary: { marginTop: 8, borderRadius: 10 },

  statusRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  statusIconOk: { fontSize: 16, marginRight: 8 },
  statusOk: { color: '#4caf50', fontSize: 14, fontWeight: '600', flex: 1 },
  statusIconPending: { fontSize: 16, marginRight: 8 },
  statusPending: { color: '#ffb300', fontSize: 14 },

  statsGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  statBox: {
    flex: 1,
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginHorizontal: 4,
  },
  statBoxIcon: { fontSize: 20, marginBottom: 4 },
  statBoxValue: { fontSize: 18, fontWeight: '700', color: '#ff6b35' },
  statBoxLabel: { fontSize: 11, color: '#888', marginTop: 2, textAlign: 'center' },

  warningRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 12 },
  warningIcon: { fontSize: 14, marginRight: 6 },
  warningText: { color: '#ffb300', fontSize: 12, flex: 1, lineHeight: 16 },
});