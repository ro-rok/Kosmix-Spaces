"""The real backend over a disposable MongoDB, for the browser tests.

    python e2e/stack.py

Starts `mongod` on a free local port with an empty temporary directory, serves the
application on E2E_API_PORT and removes both when it stops. Photo storage is replaced
by an in-memory stand-in, so nothing leaves this machine. Every value is made up.

Needs the backend's Python packages (see backend/requirements.txt) and `mongod`
($MONGOD_BIN, PATH, or the download cache used by mongodb-memory-server).
"""
import io
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2] / "backend"
API_PORT = int(os.environ.get("E2E_API_PORT", "8765"))
WEB_ORIGIN = os.environ.get("E2E_WEB_ORIGIN", "http://127.0.0.1:4765")


def find_mongod():
    configured = os.environ.get("MONGOD_BIN") or shutil.which("mongod")
    if configured:
        return configured
    cached = sorted(
        (path for path in Path.home().glob(".cache/mongodb-binaries/mongod*")
         if path.is_file() and os.access(path, os.X_OK)),
        key=lambda path: [int(part) for part in re.findall(r"\d+", path.name)])
    if not cached:
        sys.exit("No mongod found. Set MONGOD_BIN.")
    return str(cached[-1])


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def stand_in_storage(cloudinary, photos):
    """Keep uploads in memory and describe them the way the storage service does."""
    from PIL import Image

    def describe(public_id):
        data, width, height, kind = photos[public_id]
        return {"public_id": public_id, "width": width, "height": height, "bytes": len(data),
                "format": kind, "secure_url": f"http://127.0.0.1:{API_PORT}/_e2e/photo/{public_id}"}

    def upload(content, **options):
        data = content if isinstance(content, bytes) else content.read()
        image = Image.open(io.BytesIO(data))
        name = options.get("public_id") or uuid.uuid4().hex
        public_id = f"{options['folder']}/{name}" if options.get("folder") else name
        photos[public_id] = (data, image.width, image.height, (image.format or "png").lower())
        return describe(public_id)

    def destroy(public_id, **options):
        return {"result": "ok" if photos.pop(public_id, None) else "not found"}

    def rename(old, new, **options):
        photos[new] = photos.pop(old)
        return describe(new)

    cloudinary.uploader.upload = upload
    cloudinary.uploader.destroy = destroy
    cloudinary.uploader.rename = rename


def main():
    password = os.environ["E2E_ADMIN_PASSWORD"]
    work = Path(tempfile.mkdtemp(prefix="kosmix-e2e-"))
    port = free_port()
    mongod = subprocess.Popen(
        [find_mongod(), "--dbpath", str(work), "--port", str(port), "--bind_ip", "127.0.0.1",
         "--quiet"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        from pymongo import MongoClient
        url = f"mongodb://127.0.0.1:{port}"
        deadline = time.time() + 30
        while True:
            try:
                MongoClient(url, serverSelectionTimeoutMS=200).admin.command("ping")
                break
            except Exception:
                if mongod.poll() is not None or time.time() > deadline:
                    raise SystemExit("The disposable mongod did not start")

        import bcrypt
        os.environ.update({
            "MONGODB_URI": url,
            "MONGODB_DB": f"e2e_{uuid.uuid4().hex}",
            "JWT_SECRET": secrets.token_hex(32),
            "CLOUDINARY_CLOUD_NAME": "stand-in",
            "CLOUDINARY_API_KEY": "stand-in",
            "CLOUDINARY_API_SECRET": "stand-in",
            "ADMIN_EMAIL": os.environ.get("E2E_ADMIN_EMAIL", "admin@example.com"),
            "ADMIN_PASSWORD_HASH": bcrypt.hashpw(password.encode(), bcrypt.gensalt(4)).decode(),
            "CORS_ORIGINS": WEB_ORIGIN,
            "SITE_URL": "https://kosmixspaces.in",
            "APP_ENV": "prod",
            "DEBUG": "false",
            "KEEP_ALIVE_ENABLED": "false",
            # The suite signs in and sends forms far faster than any visitor
            "RATE_LIMIT_ENABLED": "false",
        })
        # An empty working directory, so that no .env file is read
        os.chdir(work)
        sys.path.insert(0, str(BACKEND))
        sys.dont_write_bytecode = True

        import cloudinary
        import cloudinary.uploader
        import uvicorn
        from fastapi import Response

        photos = {}
        stand_in_storage(cloudinary, photos)
        from app.main import app

        @app.get("/_e2e/photo/{public_id:path}", include_in_schema=False)
        def photo(public_id: str):
            if public_id not in photos:
                return Response(status_code=404)
            data, _, _, kind = photos[public_id]
            return Response(data, media_type=f"image/{kind}",
                            headers={"Cross-Origin-Resource-Policy": "cross-origin"})

        uvicorn.run(app, host="127.0.0.1", port=API_PORT, log_level="warning")
    finally:
        mongod.terminate()
        mongod.wait(timeout=30)
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
