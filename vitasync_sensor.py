"""
VitaSync Sensor de Actividad Física
====================================
Lee pasos y minutos activos desde Google Health API,
calcula puntos LSG según las funciones de transferencia del GDD VitaSync
y los envía al módulo cloud de LifeSync-Games.

Uso:
    python vitasync_sensor.py

Requisitos:
    pip install google-auth google-auth-oauthlib requests

Configuración:
    - credentials.json: descargado de Google Cloud Console
    - token.json: generado automáticamente tras el primer login (NO subir a GitHub)

Autor: VitaSync / InTeractiOn USACH, 2026
"""

import json
import os
import datetime
import webbrowser
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import requests
from google_auth_oauthlib.flow import Flow
from google.auth.transport.requests import Request
from google.auth.exceptions import RefreshError
import google.oauth2.credentials

# ── Configuración ─────────────────────────────────────────────────────────

CREDENTIALS_FILE = "credentials.json"
TOKEN_FILE       = "token.json"
REDIRECT_URI     = "http://localhost:8080"

# Scope vigente de Google Health API (sucesor de Fitbit Web API) para
# lectura de actividad y fitness. Formato: googlehealth.<bundle>.readonly
SCOPES = [
    "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
]

# Base de la API vigente (v4). Reemplaza al dominio legacy healthdata.googleapis.com/v1
HEALTH_API_BASE = "https://health.googleapis.com/v4"

# Endpoint LSG
LSG_AUTH_URL  = "https://lsg.diinf.usach.cl/lsg-auth/login"
LSG_ADJ_URL   = "https://lsg.diinf.usach.cl/lsg-core-api/players/{player_id}/points/adjust"
VIDEOGAME_ID  = 22
DIMENSION_ID  = 2  # FISICO_BASE

# ── Umbrales y funciones de transferencia (GDD VitaSync §2.2 / §2.3) ──────

# Umbrales oficiales GDD VitaSync §2.2
PASOS_UMBRAL_MIN   = 3_000
PASOS_UMBRAL_OPT   = 10_000
MINUTOS_UMBRAL_MIN  = 30
MINUTOS_UMBRAL_OPT  = 60

PASOS_P_PISO       = 20    # piso garantizado al alcanzar PASOS_UMBRAL_MIN
PASOS_P_MAX         = 40   # techo al alcanzar/superar PASOS_UMBRAL_OPT

MINUTOS_P_PISO      = 20   # piso garantizado al alcanzar MINUTOS_UMBRAL_MIN
MINUTOS_P_MAX       = 40   # techo al alcanzar/superar MINUTOS_UMBRAL_OPT

# Bonus de racha activa (GDD §2.3.2)
RACHA_NIVEL1_DIAS  = 2
RACHA_NIVEL2_DIAS  = 5
RACHA_NIVEL1_BONUS = 50
RACHA_NIVEL2_BONUS = 100


def puntos_pasos(pasos: int) -> int:
    """P1: piso + rampa lineal + techo.
    - Bajo el umbral mínimo: 0 pts (RF-S-07, se ignora el dato).
    - Al alcanzar el mínimo: PASOS_P_PISO pts garantizados.
    - Entre mínimo y óptimo: interpolación lineal entre PISO y MAX.
    - Al alcanzar/superar el óptimo: PASOS_P_MAX pts (techo)."""
    if pasos < PASOS_UMBRAL_MIN:
        return 0
    if pasos >= PASOS_UMBRAL_OPT:
        return PASOS_P_MAX
    rango = PASOS_UMBRAL_OPT - PASOS_UMBRAL_MIN
    extra = PASOS_P_MAX - PASOS_P_PISO
    return int(PASOS_P_PISO + extra * (pasos - PASOS_UMBRAL_MIN) / rango)


def puntos_minutos(minutos: int) -> int:
    """P2: piso + rampa lineal + techo, análoga a puntos_pasos()
    pero sobre minutos de actividad moderada/intensa."""
    if minutos < MINUTOS_UMBRAL_MIN:
        return 0
    if minutos >= MINUTOS_UMBRAL_OPT:
        return MINUTOS_P_MAX
    rango = MINUTOS_UMBRAL_OPT - MINUTOS_UMBRAL_MIN
    extra = MINUTOS_P_MAX - MINUTOS_P_PISO
    return int(MINUTOS_P_PISO + extra * (minutos - MINUTOS_UMBRAL_MIN) / rango)


def bonus_racha(dias_racha: int) -> int:
    """Bonus fijo por racha de días activos consecutivos."""
    if dias_racha >= RACHA_NIVEL2_DIAS:
        return RACHA_NIVEL2_BONUS
    elif dias_racha >= RACHA_NIVEL1_DIAS:
        return RACHA_NIVEL1_BONUS
    return 0


def calcular_racha(historial: list[dict]) -> int:
    """
    Calcula días consecutivos activos (pasos >= mín Y minutos >= mín).
    historial: lista de dicts [{fecha, pasos, minutos}] ordenada descendente.
    """
    racha = 0
    hoy = datetime.date.today()
    for i, dia in enumerate(historial):
        fecha = datetime.date.fromisoformat(dia["fecha"])
        esperada = hoy - datetime.timedelta(days=i)
        if fecha != esperada:
            break
        if dia["pasos"] >= PASOS_UMBRAL_MIN and dia["minutos"] >= MINUTOS_UMBRAL_MIN:
            racha += 1
        else:
            break
    return racha


# ── OAuth 2.0 con Google Health API ───────────────────────────────────────

class OAuthCallbackHandler(BaseHTTPRequestHandler):
    """Handler HTTP mínimo para capturar el código de autorización OAuth."""
    auth_code = None

    def do_GET(self):
        params = parse_qs(urlparse(self.path).query)
        if "code" in params:
            OAuthCallbackHandler.auth_code = params["code"][0]
            self.send_response(200)
            self.send_header("Content-type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(
                b"<html><body><h2>VitaSync: autorizacion exitosa.</h2>"
                b"<p>Puedes cerrar esta ventana y volver al sensor.</p></body></html>"
            )
        else:
            self.send_response(400)
            self.end_headers()

    def log_message(self, format, *args):
        pass  # silenciar logs del servidor HTTP


def obtener_credenciales() -> google.oauth2.credentials.Credentials:
    """
    Retorna credenciales OAuth válidas.
    Si token.json existe y no está expirado, lo reutiliza.
    Si no, abre el navegador para autorización y guarda el token.
    """
    creds = None

    if os.path.exists(TOKEN_FILE):
        with open(TOKEN_FILE) as f:
            token_data = json.load(f)
        expiry = None
        if token_data.get("expiry"):
            expiry = datetime.datetime.fromisoformat(token_data["expiry"])
        creds = google.oauth2.credentials.Credentials(
            token=token_data.get("token"),
            refresh_token=token_data.get("refresh_token"),
            token_uri=token_data.get("token_uri"),
            client_id=token_data.get("client_id"),
            client_secret=token_data.get("client_secret"),
            scopes=token_data.get("scopes"),
            expiry=expiry,
        )

    if creds and creds.expired and creds.refresh_token:
        print("[OAuth] Token expirado. Renovando...")
        try:
            creds.refresh(Request())
            guardar_token(creds)
            return creds
        except RefreshError:
            # El refresh_token fue revocado (frecuente en apps con estado
            # de publicación "Prueba" en Google Cloud, donde Google
            # invalida el refresh_token a los 7 días). Se descarta el
            # token guardado y se cae al flujo completo de abajo.
            print("[OAuth] El token fue revocado por Google. Se requiere nueva autorización.")
            creds = None

    if creds and creds.valid:
        return creds

    # Primera vez (o scopes desactualizados): flujo completo de autorización
    print("[OAuth] Iniciando flujo de autorización...")
    flow = Flow.from_client_secrets_file(
        CREDENTIALS_FILE,
        scopes=SCOPES,
        redirect_uri=REDIRECT_URI,
    )
    auth_url, _ = flow.authorization_url(
        access_type="offline",
        prompt="consent",
    )

    print(f"\n[OAuth] Abriendo navegador para autorización.")
    print(f"[OAuth] Si no se abre automáticamente, ve a:\n{auth_url}\n")
    webbrowser.open(auth_url)

    # Iniciar servidor local para capturar el callback
    server = HTTPServer(("localhost", 8080), OAuthCallbackHandler)
    server.timeout = 120
    print("[OAuth] Esperando autorización (máx 2 min)...")
    server.handle_request()

    if OAuthCallbackHandler.auth_code is None:
        raise RuntimeError("No se recibió código de autorización.")

    flow.fetch_token(code=OAuthCallbackHandler.auth_code)
    creds = flow.credentials
    guardar_token(creds)
    print("[OAuth] Autorización exitosa. Token guardado.")
    return creds


def guardar_token(creds: google.oauth2.credentials.Credentials):
    """Guarda el token en token.json para reutilización (RNF-S-03: token
    persistido en disco, excluido de Git, scope de solo lectura)."""
    with open(TOKEN_FILE, "w") as f:
        json.dump({
            "token":         creds.token,
            "refresh_token": creds.refresh_token,
            "token_uri":     creds.token_uri,
            "client_id":     creds.client_id,
            "client_secret": creds.client_secret,
            "scopes":        list(creds.scopes or SCOPES),
            "expiry":        creds.expiry.isoformat() if creds.expiry else None,
        }, f, indent=2)


# ── Google Health API (v4) ─────────────────────────────────────────────────

def _daily_rollup(creds: google.oauth2.credentials.Credentials,
                   data_type: str, fecha: datetime.date) -> int:
    """
    Llama al endpoint dailyRollUp para un data type puntual (steps, active-minutes)
    y retorna el total acumulado del día (0 si no hay datos o hay error).
    """
    headers = {
        "Authorization": f"Bearer {creds.token}",
        "Content-Type": "application/json",
    }
    url = f"{HEALTH_API_BASE}/users/me/dataTypes/{data_type}/dataPoints:dailyRollUp"
    body = {
        "range": {
            "start": {
                "date": {"year": fecha.year, "month": fecha.month, "day": fecha.day},
                "time": {"hours": 0, "minutes": 0, "seconds": 0},
            },
            "end": {
                "date": {"year": fecha.year, "month": fecha.month, "day": fecha.day},
                "time": {"hours": 23, "minutes": 59, "seconds": 59},
            },
        },
        "windowSizeDays": 1,
    }

    try:
        resp = requests.post(url, headers=headers, json=body, timeout=10)
    except Exception as e:
        print(f"[API] Error de conexión ({data_type}): {e}")
        return 0

    if resp.status_code != 200:
        print(f"[API] Error {data_type}: HTTP {resp.status_code} — {resp.text[:200]}")
        return 0

    puntos = resp.json().get("rollupDataPoints", [])
    if not puntos:
        return 0

    if data_type == "steps":
        campo = puntos[0].get("steps") or {}
        return int(campo.get("countSum", 0))

    if data_type == "active-minutes":
        # La API separa por nivel de intensidad (LIGHT/MODERATE/VIGOROUS).
        # RF-S-03 exige solo minutos de actividad moderada o intensa:
        # se excluye deliberadamente LIGHT de la suma.
        campo = puntos[0].get("activeMinutes") or {}
        niveles = campo.get("activeMinutesRollupByActivityLevel", [])
        return sum(
            int(n.get("activeMinutesSum", 0))
            for n in niveles
            if n.get("activityLevel") in ("MODERATE", "VIGOROUS")
        )

    return 0


def leer_actividad_hoy(creds: google.oauth2.credentials.Credentials) -> dict:
    """
    Lee pasos y minutos activos de hoy desde Google Health API.
    Retorna {"pasos": int, "minutos": int, "fecha": str}
    """
    hoy = datetime.date.today()
    pasos = _daily_rollup(creds, "steps", hoy)
    minutos = _daily_rollup(creds, "active-minutes", hoy)
    print(f"[API] Pasos hoy ({hoy.isoformat()}): {pasos}")
    print(f"[API] Minutos activos hoy: {minutos}")
    return {"fecha": hoy.isoformat(), "pasos": pasos, "minutos": minutos}


def leer_historial_7dias(creds: google.oauth2.credentials.Credentials) -> list:
    """
    Lee actividad de los últimos 7 días (hoy incluido) para calcular racha.
    Retorna lista [{fecha, pasos, minutos}] ordenada descendente (hoy primero).
    """
    hoy = datetime.date.today()
    historial = []
    for i in range(7):
        fecha = hoy - datetime.timedelta(days=i)
        pasos = _daily_rollup(creds, "steps", fecha)
        minutos = _daily_rollup(creds, "active-minutes", fecha)
        historial.append({"fecha": fecha.isoformat(), "pasos": pasos, "minutos": minutos})
    return historial


# ── Autenticación LSG ──────────────────────────────────────────────────────

def login_lsg(usuario: str, password: str) -> tuple[str, int]:
    """Autentica contra LSG y retorna (token_jwt, player_id)."""
    resp = requests.post(
        LSG_AUTH_URL,
        data={"username": usuario, "password": password},
        timeout=8,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"Login LSG fallido: HTTP {resp.status_code}")
    data = resp.json()
    token = data.get("access_token") or data.get("token")
    if not token:
        raise RuntimeError("Login LSG: no se obtuvo token.")

    # Obtener player_id desde whoami
    whoami = requests.get(
        "https://lsg.diinf.usach.cl/lsg-auth/whoami",
        headers={"Authorization": f"Bearer {token}"},
        timeout=8,
    )
    player_id = None
    if whoami.status_code == 200:
        player_id = whoami.json().get("id_players")
    if not player_id:
        raise RuntimeError("No se obtuvo player_id desde whoami.")
    return token, int(player_id)


# ── Envío de puntos a LSG ──────────────────────────────────────────────────

def enviar_puntos(token: str, player_id: int, puntos: int, razon: str) -> bool:
    """Envía puntos al módulo cloud LSG via POST /players/{id}/points/adjust."""
    if puntos <= 0:
        print(f"[LSG] Sin puntos que enviar ({razon}).")
        return True

    url  = LSG_ADJ_URL.format(player_id=player_id)
    body = {
        "point_dimension_id": DIMENSION_ID,
        "direction":  "CREDIT",
        "amount":     puntos,
        "reason":     razon,
        "videogame_id": VIDEOGAME_ID,
    }
    resp = requests.post(
        url,
        json=body,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type":  "application/json",
        },
        timeout=8,
    )
    if resp.status_code in (200, 201):
        print(f"[LSG] +{puntos} pts enviados. Razón: {razon}")
        return True
    else:
        print(f"[LSG] Error al enviar puntos: HTTP {resp.status_code} — {resp.text}")
        return False


# ── Flujo principal ────────────────────────────────────────────────────────

def main():
    print("=" * 60)
    print("  VitaSync — Sensor de Actividad Física")
    print("  LifeSync-Games / InTeractiOn USACH 2026")
    print("=" * 60)

    # 1. Autenticación LSG
    print("\n[1/4] Autenticación LifeSync-Games")
    usuario  = input("  Usuario LSG (email): ").strip()
    password = input("  Contraseña LSG: ").strip()
    try:
        lsg_token, player_id = login_lsg(usuario, password)
        print(f"  Login exitoso. PlayerID={player_id}")
    except Exception as e:
        print(f"  ERROR: {e}")
        return

    # 2. Autenticación Google Health API
    print("\n[2/4] Autenticación Google Health API")
    try:
        creds = obtener_credenciales()
        print("  Credenciales Google OK.")
    except Exception as e:
        print(f"  ERROR OAuth: {e}")
        return

    # 3. Lectura de actividad física
    print("\n[3/4] Lectura de actividad")
    hoy       = leer_actividad_hoy(creds)
    historial = leer_historial_7dias(creds)
    racha     = calcular_racha(historial)

    p_pasos   = puntos_pasos(hoy["pasos"])
    p_minutos = puntos_minutos(hoy["minutos"])
    p_bonus   = bonus_racha(racha)
    p_total   = p_pasos + p_minutos + p_bonus

    print(f"\n  Resumen del día ({hoy['fecha']}):")
    print(f"    Pasos:    {hoy['pasos']:,} → {p_pasos} pts")
    print(f"    Minutos:  {hoy['minutos']} → {p_minutos} pts")
    print(f"    Racha:    {racha} días → {p_bonus} pts bonus")
    print(f"    TOTAL:    {p_total} pts")

    if p_total == 0:
        print("\n  Sin actividad que supere los umbrales mínimos hoy.")
        print(f"  (Mínimo actual: {PASOS_UMBRAL_MIN} pasos y {MINUTOS_UMBRAL_MIN} min de ejercicio)")
        return

    # 4. Envío a LSG (con medición de tiempo para RNF-S-04)
    print("\n[4/4] Enviando puntos a LifeSync-Games...")
    razon = (
        f"Actividad física {hoy['fecha']}: "
        f"pasos={hoy['pasos']}, min={hoy['minutos']}, racha={racha}d"
    )
    t0 = datetime.datetime.now()
    exito = enviar_puntos(lsg_token, player_id, p_total, razon)
    t1 = datetime.datetime.now()
    duracion_ms = (t1 - t0).total_seconds() * 1000
    print(f"  Tiempo de envío: {duracion_ms:.0f} ms")

    if exito:
        print(f"\n  ✓ {p_total} puntos acreditados en tu perfil LSG.")
    else:
        print("\n  ✗ Error al acreditar puntos. Revisa la conexión.")

    print("\n" + "=" * 60)


if __name__ == "__main__":
    main()