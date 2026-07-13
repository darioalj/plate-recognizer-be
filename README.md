# Plate Recognizer

FastAPI sirve la API y la interfaz web desde `http://127.0.0.1:8000`, por lo que
el navegador y el backend se comunican localmente sin configurar CORS.

## Desarrollo

```powershell
py -3.12 -m pip install -r backend/requirements.txt
py -3.12 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Abra `http://127.0.0.1:8000`. La API `POST /api/detectar` recibe `imagen`,
`latitud`, `longitud` y `ubicacion` como datos multipart.

## Ejecutable de Windows

En el equipo de compilacion, ejecute `build_windows.bat`. Genera
`dist/PlateRecognizer.exe`; al abrirlo inicia el backend y abre la interfaz en el
navegador predeterminado. El usuario final no necesita instalar Python.

La deteccion requiere Internet porque el modelo de Roboflow es remoto. El paquete
incluye la credencial de Firestore existente; distribuyalo solo dentro de la
organizacion, pues la credencial queda contenida en el ejecutable.
