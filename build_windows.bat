@echo off
setlocal

REM Genera dist\PlateRecognizer.exe. Requiere Python 3.12 al momento de compilar.
py -3.12 -m pip install --upgrade pip
py -3.12 -m pip install -r backend\requirements.txt pyinstaller
py -3.12 -m PyInstaller --noconfirm --clean --onefile --windowed --name PlateRecognizer ^
  --add-data "frontend\public;frontend\public" ^
  --add-data "backend\serviceAccountKey.json;backend" ^
  --collect-all firebase_admin --collect-all google.cloud.firestore ^
  --collect-all inference_sdk --collect-all fast_plate_ocr --collect-all onnxruntime ^
  --collect-all cv2 --collect-all numpy ^
  launcher.py

echo Listo: dist\PlateRecognizer.exe
endlocal
