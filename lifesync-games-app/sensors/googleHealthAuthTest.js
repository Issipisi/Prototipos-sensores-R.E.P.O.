import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { Alert } from 'react-native';
import { saveGoogleToken } from './PhysicalActivitySensor';

WebBrowser.maybeCompleteAuthSession();

const CLIENT_ID = '154103912940-lcd0idi1l6kichvem3nu877aeg4rg719.apps.googleusercontent.com';
const SCOPES = ['https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly'];
const REDIRECT_URI = 'com.lifesync.games:/oauthredirect';

const discovery = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
};

export function useGoogleHealthAuthTest() {
  const [request, , promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: CLIENT_ID,
      scopes: SCOPES,
      redirectUri: REDIRECT_URI,
      responseType: AuthSession.ResponseType.Code,
      usePKCE: true,
      extraParams: { access_type: 'offline', prompt: 'consent' },
    },
    discovery
  );

  return { request, promptAsync, redirectUri: REDIRECT_URI };
}

function parseQueryParam(url, param) {
  const match = url.match(new RegExp(`[?&]${param}=([^&]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export async function exchangeCodeFromUrl(url, request, redirectUri) {
  const code = parseQueryParam(url, 'code');
  if (!code) {
    console.log('[OAuthTest] No se encontró "code" en la URL recibida:', url);
    return;
  }
  try {
    const tokenResult = await AuthSession.exchangeCodeAsync(
      {
        clientId: CLIENT_ID,
        code,
        redirectUri,
        extraParams: { code_verifier: request.codeVerifier },
      },
      discovery
    );
    console.log('[OAuthTest] ✅ Token obtenido:', tokenResult.accessToken?.slice(0, 20) + '...');
    console.log('[OAuthTest] Refresh token presente:', !!tokenResult.refreshToken);
    console.log('[OAuthTest] Expira en (s):', tokenResult.expiresIn);

    // Persistir el token real para que PhysicalActivitySensor pueda usarlo
    await saveGoogleToken(
      tokenResult.accessToken,
      tokenResult.refreshToken,
      tokenResult.expiresIn
    );
    console.log('[OAuthTest] Token guardado en AsyncStorage vía saveGoogleToken().');
  } catch (err) {
    console.log('[OAuthTest] ❌ Error al intercambiar código o guardar token:', err);
    Alert.alert('❌ Error de conexión con Google Health', String(err));
  }
}

export function logAuthResult(response) {
  if (response?.type === 'success') {
    console.log('[OAuthTest] ✅ Éxito. authentication:', response.authentication);
    console.log('[OAuthTest] Access token:', response.authentication?.accessToken?.slice(0, 20) + '...');
  } else {
    console.log('[OAuthTest] Resultado:', response?.type, response);
  }
}