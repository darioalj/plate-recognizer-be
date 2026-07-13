import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

import cv2
import firebase_admin
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fast_plate_ocr import LicensePlateRecognizer
from firebase_admin import credentials, firestore
from inference_sdk import InferenceHTTPClient


BASE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))
FRONTEND_DIR = BASE_DIR / "frontend" / "public"
CREDENTIALS_PATH = os.getenv(
    "FIREBASE_CREDENTIALS_PATH", str(BASE_DIR / "backend" / "serviceAccountKey.json")
)
ROBOFLOW_API_KEY = os.getenv("ROBOFLOW_API_KEY", "4cbqFp6yIAQUGgtXQSTd")
ROBOFLOW_MODEL_ID = os.getenv("ROBOFLOW_MODEL_ID", "peru-license-plate/3")
OCR_MODEL_ID = os.getenv("OCR_MODEL_ID", "cct-s-v2-global-model")


app = FastAPI(title="Plate Recognizer Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ALLOW_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_db = None
_ocr_model = None
_inference_client = None


def get_db():
    global _db

    if _db is not None:
        return _db

    if not os.path.exists(CREDENTIALS_PATH):
        raise RuntimeError(f"No se encontro {CREDENTIALS_PATH}.")

    if not firebase_admin._apps:
        cred = credentials.Certificate(CREDENTIALS_PATH)
        firebase_admin.initialize_app(cred)

    _db = firestore.client()
    return _db


def get_ocr_model():
    global _ocr_model

    if _ocr_model is None:
        _ocr_model = LicensePlateRecognizer(OCR_MODEL_ID)
    return _ocr_model


def get_inference_client():
    global _inference_client

    if _inference_client is None:
        _inference_client = InferenceHTTPClient(
            api_url="https://serverless.roboflow.com",
            api_key=ROBOFLOW_API_KEY,
        )
    return _inference_client


def decode_image(image_bytes: bytes) -> np.ndarray:
    np_buffer = np.frombuffer(image_bytes, np.uint8)
    frame = cv2.imdecode(np_buffer, cv2.IMREAD_COLOR)

    if frame is None:
        raise HTTPException(status_code=400, detail="La imagen no es valida.")

    return frame


def normalize_plate_text(value: Any) -> str:
    if isinstance(value, list):
        value = value[0] if value else "NO DETECTADA"

    if hasattr(value, "plate"):
        value = value.plate

    text = str(value).strip()
    return text or "NO DETECTADA"


def read_plate(ocr_model, crop: np.ndarray) -> str:
    if crop.size == 0:
        return "NO DETECTADA"

    try:
        return normalize_plate_text(ocr_model.run(crop))
    except Exception:
        return "NO DETECTADA"


def prediction_box(prediction: dict[str, Any], frame: np.ndarray) -> dict[str, int]:
    x = int(prediction["x"])
    y = int(prediction["y"])
    half_width = int(prediction["width"] / 2)
    half_height = int(prediction["height"] / 2)

    return {
        "x1": max(0, x - half_width),
        "y1": max(0, y - half_height),
        "x2": min(frame.shape[1], x + half_width),
        "y2": min(frame.shape[0], y + half_height),
    }


def save_detection(
    plate: str,
    confidence: float,
    lat: float | None,
    lon: float | None,
    location: str | None,
) -> str:
    timestamp = datetime.now()
    _, doc_ref = get_db().collection("detecciones").add(
        {
            "placa": plate,
            "confianza": round(float(confidence), 4),
            "timestamp": timestamp.isoformat(),
            "latitud": lat,
            "longitud": lon,
            "ubicacion": location,
        }
    )
    return doc_ref.id


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/detectar")
@app.post("/detectar", include_in_schema=False)
async def detectar(
    imagen: UploadFile = File(...),
    latitud: float | None = Form(default=None),
    longitud: float | None = Form(default=None),
    ubicacion: str | None = Form(default=None),
):
    if imagen.content_type and not imagen.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="El archivo debe ser una imagen.")

    frame = decode_image(await imagen.read())

    try:
        result = get_inference_client().infer(frame, model_id=ROBOFLOW_MODEL_ID)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Error en deteccion: {exc}") from exc

    predictions = result.get("predictions", [])
    ocr_model = get_ocr_model()
    detections = []

    for prediction in predictions:
        box = prediction_box(prediction, frame)
        crop = frame[box["y1"] : box["y2"], box["x1"] : box["x2"]]
        plate = read_plate(ocr_model, crop)
        confidence = float(prediction.get("confidence", 0))

        try:
            firebase_id = save_detection(
                plate=plate,
                confidence=confidence,
                lat=latitud,
                lon=longitud,
                location=ubicacion,
            )
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Error al guardar en Firebase: {exc}",
            ) from exc

        detections.append(
            {
                "id": firebase_id,
                "placa": plate,
                "confianza": round(confidence, 4),
                "bbox": box,
            }
        )

    return {
        "total": len(detections),
        "detecciones": detections,
        # Permite al cliente confirmar que se persistio la ubicacion elegida.
        "ubicacion": ubicacion,
        "latitud": latitud,
        "longitud": longitud,
    }


if not FRONTEND_DIR.is_dir():
    raise RuntimeError(f"No se encontro el frontend en {FRONTEND_DIR}.")

# La interfaz y la API comparten origen en localhost.
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
