"""Punto de entrada para la distribucion de Windows."""

from __future__ import annotations

import threading
import time
import webbrowser

import uvicorn

from backend.main import app

HOST = "127.0.0.1"
PORT = 8000


def main() -> None:
    # En un ejecutable construido con --windowed stdout/stderr son None. La
    # configuracion de logging por defecto de Uvicorn intenta llamar isatty()
    # sobre esos streams, por eso se desactiva aqui.
    config = uvicorn.Config(
        app,
        host=HOST,
        port=PORT,
        log_config=None,
        access_log=False,
    )
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, name="plate-api", daemon=True)
    thread.start()

    deadline = time.monotonic() + 20
    while not server.started and time.monotonic() < deadline:
        time.sleep(0.1)
    if not server.started:
        raise RuntimeError("No fue posible iniciar el servidor local en el puerto 8000.")

    webbrowser.open(f"http://{HOST}:{PORT}/")
    try:
        while thread.is_alive():
            time.sleep(0.5)
    except KeyboardInterrupt:
        server.should_exit = True
        thread.join(timeout=5)


if __name__ == "__main__":
    main()
