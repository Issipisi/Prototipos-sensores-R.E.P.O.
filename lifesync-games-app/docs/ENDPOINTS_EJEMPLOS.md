# Ejemplos de Consulta a Endpoints

Este documento muestra ejemplos simples para consultar los endpoints que usa la app `LifeSync Games`.

## Base URLs

### Backend LifeSync

- `https://lsg.diinf.usach.cl/user-routes/`
- `https://lsg.diinf.usach.cl/get-routes/`
- `https://lsg.diinf.usach.cl/post-routes/`

### API de GitHub

- `https://api.github.com`

## 1. Login de usuario

La app autentica al usuario con un `GET` que incluye usuario y contrasena en la URL.

### Endpoint

`GET https://lsg.diinf.usach.cl/user-routes/player/{username}/{password}`

### Ejemplo con `curl`

```bash
curl -X GET "https://lsg.diinf.usach.cl/user-routes/player/juan/1234" ^
  -H "Content-Type: application/json"
```

### Respuesta esperada

El backend devuelve un texto con el identificador del usuario. La app luego limpia ese valor y extrae solo los digitos.

Ejemplo:

```text
12
```

## 2. Obtener puntos y atributos del jugador

Este endpoint devuelve los atributos del usuario, por ejemplo `Social`, `Fisica`, `Afectivo`, `Cognitivo` y `Linguistico`.

### Endpoint

`GET https://lsg.diinf.usach.cl/get-routes/player_all_attributes/{userId}`

### Ejemplo con `curl`

```bash
curl -X GET "https://lsg.diinf.usach.cl/get-routes/player_all_attributes/12" ^
  -H "Content-Type: application/json"
```

### Ejemplo de respuesta

```json
[
  {
    "id_attributes": 1,
    "name": "Social",
    "data": "120"
  },
  {
    "id_attributes": 2,
    "name": "Fisica",
    "data": "80"
  }
]
```

## 3. Actualizar puntos de un atributo

La app usa este endpoint para guardar cambios en los puntos de una categoria concreta.

### Endpoint

`PUT https://lsg.diinf.usach.cl/post-routes/player_attributes_single`

### Body esperado

```json
{
  "id_player": 12,
  "id_attributes": 1,
  "new_data": 150
}
```

### Ejemplo con `curl`

```bash
curl -X PUT "https://lsg.diinf.usach.cl/post-routes/player_attributes_single" ^
  -H "Content-Type: application/json" ^
  -d "{\"id_player\":12,\"id_attributes\":1,\"new_data\":150}"
```

## 4. Verificar conectividad con la API

La app hace una consulta simple a la base de usuarios para comprobar si el servidor responde.

### Endpoint

`GET https://lsg.diinf.usach.cl/user-routes/`

### Ejemplo con `curl`

```bash
curl -X GET "https://lsg.diinf.usach.cl/user-routes/"
```

## 5. Obtener informacion del usuario autenticado en GitHub

Este endpoint requiere un token personal de GitHub en el header `Authorization`.

### Endpoint

`GET https://api.github.com/user`

### Ejemplo con `curl`

```bash
curl -X GET "https://api.github.com/user" ^
  -H "Authorization: Bearer TU_TOKEN_GITHUB" ^
  -H "Accept: application/vnd.github.v3+json" ^
  -H "User-Agent: LifeSync-Games"
```

## 6. Obtener eventos publicos de un usuario de GitHub

La app consulta los eventos publicos para contar contribuciones recientes.

### Endpoint

`GET https://api.github.com/users/{username}/events/public?page={page}&per_page={perPage}`

### Ejemplo con `curl`

```bash
curl -X GET "https://api.github.com/users/octocat/events/public?page=1&per_page=10" ^
  -H "Authorization: Bearer TU_TOKEN_GITHUB" ^
  -H "Accept: application/vnd.github.v3+json" ^
  -H "User-Agent: LifeSync-Games"
```

## 7. Obtener repositorios de un usuario de GitHub

La app usa este endpoint para consultar repositorios actualizados recientemente.

### Endpoint

`GET https://api.github.com/users/{username}/repos?page={page}&per_page={perPage}&sort=updated`

### Ejemplo con `curl`

```bash
curl -X GET "https://api.github.com/users/octocat/repos?page=1&per_page=10&sort=updated" ^
  -H "Authorization: Bearer TU_TOKEN_GITHUB" ^
  -H "Accept: application/vnd.github.v3+json" ^
  -H "User-Agent: LifeSync-Games"
```

## Notas importantes

1. Los ejemplos de `curl` usan `^` para continuar lineas en `cmd` o PowerShell de Windows.
2. El login actual envia la contrasena en la URL, lo que no es ideal desde el punto de vista de seguridad.
3. Para GitHub necesitas un token con permisos como `public_repo` y `read:user`.
4. La app actualmente consume estas URLs de forma fija desde el codigo y no mediante variables de entorno.
