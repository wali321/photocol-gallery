#!/usr/bin/env python3
"""
FastAPI upload, EXIF telemetry, and WebP media server for the Raspberry Pi 4.

Runs 100% locally on the Pi (behind Caddy on http://photocol.local) with
streaming chunked uploads to /var/lib/photo-vault, automatic WebP derivative
generation, embedded JPEG extraction for Nikon .NEF RAW files, and SQLite
metadata storage.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import io
import logging
import mimetypes
import os
import re
import secrets
import shutil
import sqlite3
import time
import uuid
import zipfile
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from PIL import ExifTags, Image, ImageDraw, ImageOps
from pydantic import BaseModel

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover
    load_dotenv = None


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("pi-server")

PHOTO_ID_RE = re.compile(r"^[a-f0-9]{12}$")
SHARE_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{12,64}$")
IMMUTABLE_CACHE_HEADERS = {
    "Cache-Control": "public, max-age=31536000, immutable",
}
PRIVATE_NO_STORE_HEADERS = {
    "Cache-Control": "private, no-store",
}
PRIVATE_COOKIE_NAME = "photocol_private_session"
PRIVATE_SESSION_TTL = 43200  # 12 hours
RASTER_EXTENSIONS = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp"}
RAW_EXTENSIONS = {".nef", ".cr2", ".cr3", ".arw", ".raf", ".dng", ".orf", ".rw2"}
ALLOWED_EXTENSIONS = RASTER_EXTENSIONS | RAW_EXTENSIONS
CHUNK_SIZE = 1024 * 1024  # 1 MiB streaming chunks to keep 4GB Pi 4 RAM flat

TAG_NAMES: dict[int, str] = {tag_id: name for tag_id, name in ExifTags.TAGS.items()}
EXIF_IFD_TAG = 0x8769


def _load_env() -> None:
    env_file = Path(__file__).resolve().parent / ".env"
    if load_dotenv is not None and env_file.exists():
        load_dotenv(env_file)
        return
    if env_file.exists():
        for raw_line in env_file.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env()


def get_settings() -> dict[str, Any]:
    vault_dir = Path(os.getenv("VAULT_DIR", "/var/lib/photo-vault"))
    db_path = Path(os.getenv("DB_PATH", str(vault_dir / "gallery.db")))
    upload_pin = os.getenv("UPLOAD_PIN", "1234").strip()
    private_password = os.getenv("PRIVATE_GALLERY_PASSWORD", "").strip() or upload_pin
    public_base = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    public_share_base = os.getenv("PUBLIC_SHARE_BASE_URL", "").strip().rstrip("/")
    allowed_origins_raw = os.getenv(
        "ALLOWED_ORIGINS",
        "http://photocol.local,http://photopi.local,http://localhost:3000",
    )
    allowed_origins = [
        origin.strip()
        for origin in allowed_origins_raw.split(",")
        if origin.strip()
    ]
    return {
        "vault_dir": vault_dir,
        "db_path": db_path,
        "upload_pin": upload_pin,
        "private_password": private_password,
        "public_base": public_base,
        "public_share_base": public_share_base,
        "allowed_origins": allowed_origins,
    }


def _ensure_vault_dirs(vault_dir: Path) -> None:
    for sub in ("originals", "thumb", "preview"):
        (vault_dir / sub).mkdir(parents=True, exist_ok=True)


def init_db(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS photos (
            id TEXT PRIMARY KEY,
            original_filename TEXT NOT NULL,
            stored_ext TEXT NOT NULL,
            title TEXT NOT NULL,
            album TEXT NOT NULL,
            is_featured INTEGER NOT NULL DEFAULT 0,
            is_private INTEGER NOT NULL DEFAULT 0,
            width INTEGER NOT NULL,
            height INTEGER NOT NULL,
            aspect_ratio REAL NOT NULL,
            orientation INTEGER NOT NULL DEFAULT 1,
            dominant_color TEXT NOT NULL,
            camera TEXT NOT NULL,
            lens TEXT NOT NULL,
            focal_length TEXT NOT NULL,
            aperture TEXT NOT NULL,
            shutter TEXT NOT NULL,
            iso INTEGER NOT NULL,
            taken_at TEXT NOT NULL,
            uploaded_at TEXT NOT NULL
        );
        """
    )
    existing_cols = {
        str(col["name"]) for col in conn.execute("PRAGMA table_info(photos);").fetchall()
    }
    if "is_private" not in existing_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0;")

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_photos_taken_id ON photos (taken_at DESC, id DESC);"
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_photos_album ON photos (album);")
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_photos_featured ON photos (is_featured, taken_at DESC);"
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_photos_private ON photos (is_private, taken_at DESC, id DESC);"
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS album_shares (
            token TEXT PRIMARY KEY,
            album TEXT NOT NULL,
            is_private INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            expires_at TEXT
        );
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_album_shares_album ON album_shares (album, is_private);"
    )
    conn.commit()
    return conn


def _open_db(db_path: Path) -> sqlite3.Connection:
    if not db_path.exists():
        return init_db(db_path)
    conn = sqlite3.connect(db_path, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn


def verify_upload_pin(x_upload_pin: str | None = Header(default=None)) -> None:
    expected = get_settings()["upload_pin"]
    if not expected:
        raise HTTPException(status_code=500, detail="UPLOAD_PIN is not configured on server")
    if not x_upload_pin or not hmac.compare_digest(x_upload_pin.strip(), expected):
        raise HTTPException(status_code=401, detail="Invalid or missing upload PIN")


def _sign_private_token(password: str, expires_at: int) -> str:
    sig = hmac.new(
        f"photocol-private-v1:{password}".encode("utf-8"),
        str(expires_at).encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{expires_at}.{sig}"


def _verify_private_token(token: str | None, password: str) -> bool:
    if not token or not password or "." not in token:
        return False
    exp_part, sig_part = token.split(".", 1)
    try:
        expires_at = int(exp_part)
    except ValueError:
        return False
    if expires_at <= int(time.time()):
        return False
    expected_token = _sign_private_token(password, expires_at)
    expected_sig = expected_token.split(".", 1)[1]
    return hmac.compare_digest(sig_part, expected_sig)


def _is_private_authorized(request: Request) -> bool:
    password = get_settings()["private_password"]
    if not password:
        return False
    cookie_token = request.cookies.get(PRIVATE_COOKIE_NAME)
    if _verify_private_token(cookie_token, password):
        return True
    header_password = request.headers.get("x-private-password")
    if header_password and hmac.compare_digest(header_password.strip(), password):
        return True
    return False


def require_private_access(request: Request) -> None:
    if not _is_private_authorized(request):
        raise HTTPException(status_code=401, detail="Private gallery is locked")


def _get_valid_share(conn: sqlite3.Connection, token: str | None) -> sqlite3.Row | None:
    if not token or not SHARE_TOKEN_RE.match(token):
        return None
    row = conn.execute(
        "SELECT * FROM album_shares WHERE token = ?;", (token,)
    ).fetchone()
    if not row:
        return None
    expires_at = row["expires_at"]
    if expires_at:
        try:
            exp_dt = datetime.fromisoformat(str(expires_at).replace("Z", "+00:00"))
            if exp_dt <= datetime.now(tz=timezone.utc):
                return None
        except ValueError:
            return None
    return row


def _is_photo_authorized_by_share(
    db_path: Path, photo_id: str, share_token: str | None
) -> bool:
    if not share_token or not SHARE_TOKEN_RE.match(share_token):
        return False
    conn = _open_db(db_path)
    try:
        share = _get_valid_share(conn, share_token)
        if not share:
            return False
        photo = conn.execute(
            "SELECT album, is_private FROM photos WHERE id = ?;", (photo_id,)
        ).fetchone()
        if not photo:
            return False
        return (
            str(photo["album"]).strip().lower() == str(share["album"]).strip().lower()
            and int(photo["is_private"]) == int(share["is_private"])
        )
    finally:
        conn.close()


def _media_url(public_base: str, path: str) -> str:
    return f"{public_base}{path}" if public_base else path


def row_to_photo(
    row: sqlite3.Row, public_base: str, share_token: str | None = None
) -> dict[str, Any]:
    photo_id = row["id"]
    is_private = bool(row["is_private"]) if "is_private" in row.keys() else False
    suffix = f"?share={share_token}" if share_token else ""
    return {
        "id": photo_id,
        "title": row["title"],
        "album": row["album"],
        "featured": bool(row["is_featured"]),
        "private": is_private,
        "width": int(row["width"]),
        "height": int(row["height"]),
        "aspectRatio": float(row["aspect_ratio"]),
        "dominantColor": row["dominant_color"],
        "thumbUrl": _media_url(public_base, f"/media/thumb/{photo_id}.webp{suffix}"),
        "previewUrl": _media_url(public_base, f"/media/preview/{photo_id}.webp{suffix}"),
        "originalUrl": _media_url(public_base, f"/media/original/{photo_id}{suffix}"),
        "originalFilename": row["original_filename"],
        "exif": {
            "camera": row["camera"],
            "lens": row["lens"],
            "focalLength": row["focal_length"],
            "aperture": row["aperture"],
            "shutter": row["shutter"],
            "iso": int(row["iso"]),
            "takenAt": row["taken_at"],
        },
    }


def _encode_cursor(taken_at: str, photo_id: str) -> str:
    raw = f"{taken_at}|{photo_id}".encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii")


def _decode_cursor(cursor: str) -> tuple[str, str]:
    try:
        decoded = base64.urlsafe_b64decode(cursor.encode("ascii")).decode("utf-8")
        taken_at, photo_id = decoded.split("|", 1)
        if not taken_at or not PHOTO_ID_RE.match(photo_id):
            raise ValueError("Invalid cursor payload")
        return taken_at, photo_id
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid pagination cursor") from exc


def _validate_photo_id(photo_id: str) -> None:
    if not PHOTO_ID_RE.match(photo_id):
        raise HTTPException(status_code=404, detail="Photo not found")


def _to_float(value: Any) -> float | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, tuple) and len(value) == 2 and value[1]:
        return float(value[0]) / float(value[1])
    try:
        return float(value)
    except (TypeError, ValueError, ZeroDivisionError):
        return None


def _clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bytes):
        value = value.decode("utf-8", errors="ignore")
    return str(value).replace("\x00", "").strip()


def _format_shutter(exposure: Any) -> str:
    seconds = _to_float(exposure)
    if seconds is None or seconds <= 0:
        return "1/125s"
    if seconds < 1.0:
        denom = max(1, round(1.0 / seconds))
        return f"1/{denom}s"
    if abs(seconds - round(seconds)) < 0.05:
        return f"{int(round(seconds))}s"
    return f"{seconds:.1f}s"


def _format_aperture(f_number: Any) -> str:
    val = _to_float(f_number)
    if val is None or val <= 0:
        return "f/4.0"
    if abs(val - round(val)) < 0.05:
        return f"f/{int(round(val))}"
    return f"f/{val:.1f}"


def _format_focal_length(focal: Any) -> str:
    val = _to_float(focal)
    if val is None or val <= 0:
        return "35mm"
    return f"{round(val)}mm"


def _format_iso(iso_val: Any) -> int:
    if isinstance(iso_val, (list, tuple)) and iso_val:
        iso_val = iso_val[0]
    try:
        parsed = int(float(iso_val))
        return parsed if parsed > 0 else 200
    except (TypeError, ValueError):
        return 200


def _parse_exif_datetime(raw_dt: Any, fallback_ts: float) -> str:
    text = _clean_text(raw_dt)
    if text:
        for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
            try:
                dt = datetime.strptime(text[:19], fmt).replace(tzinfo=timezone.utc)
                return dt.isoformat().replace("+00:00", "Z")
            except ValueError:
                continue
    dt = datetime.fromtimestamp(fallback_ts, tz=timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


def _extract_exif_dict(img: Image.Image) -> dict[str, Any]:
    tags: dict[str, Any] = {}
    exif = img.getexif()
    if exif:
        for tag_id, value in exif.items():
            tags[TAG_NAMES.get(tag_id, str(tag_id))] = value
        try:
            sub_ifd = exif.get_ifd(EXIF_IFD_TAG)
            if isinstance(sub_ifd, dict):
                for tag_id, value in sub_ifd.items():
                    tags[TAG_NAMES.get(tag_id, str(tag_id))] = value
        except Exception:
            pass
    return tags


def _tags_to_telemetry(tags: dict[str, Any], fallback_ts: float) -> dict[str, Any]:
    make = _clean_text(tags.get("Make"))
    model = _clean_text(tags.get("Model"))
    if model and make and not model.lower().startswith(make.lower()):
        camera = f"{make} {model}"
    elif model:
        camera = model
    elif make:
        camera = make
    else:
        camera = "NIKON D3000"

    lens = _clean_text(tags.get("LensModel") or tags.get("Lens") or tags.get("LensMake"))
    if not lens:
        lens = "AF-S DX NIKKOR 35mm f/1.8G"

    orientation_raw = tags.get("Orientation", 1)
    try:
        orientation = int(orientation_raw)
    except (TypeError, ValueError):
        orientation = 1

    iso_raw = tags.get("ISOSpeedRatings") or tags.get("PhotographicSensitivity") or tags.get("ISO")

    return {
        "orientation": orientation,
        "camera": camera,
        "lens": lens,
        "focal_length": _format_focal_length(tags.get("FocalLength")),
        "aperture": _format_aperture(tags.get("FNumber")),
        "shutter": _format_shutter(tags.get("ExposureTime")),
        "iso": _format_iso(iso_raw),
        "taken_at": _parse_exif_datetime(
            tags.get("DateTimeOriginal") or tags.get("DateTimeDigitized") or tags.get("DateTime"),
            fallback_ts,
        ),
    }


def _compute_dominant_color(rgb_img: Image.Image) -> str:
    tiny = rgb_img.copy()
    tiny.thumbnail((32, 32), Image.Resampling.BILINEAR)
    pixels = list(tiny.getdata())
    if not pixels:
        return "#6B6A64"
    count = len(pixels)
    r = sum(p[0] for p in pixels) // count
    g = sum(p[1] for p in pixels) // count
    b = sum(p[2] for p in pixels) // count
    return f"#{r:02X}{g:02X}{b:02X}"


def _save_webp_derivative(
    rgb_img: Image.Image, dest_path: Path, max_edge: int, quality: int
) -> None:
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    work = rgb_img.copy()
    work.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
    tmp_path = dest_path.with_suffix(".webp.tmp")
    work.save(tmp_path, format="WEBP", quality=quality, method=4)
    os.replace(tmp_path, dest_path)


def _extract_embedded_jpeg_from_raw(raw_path: Path) -> bytes | None:
    """Scan a RAW/NEF file for embedded JPEG previews and return the largest valid JPEG."""
    data = raw_path.read_bytes()
    best_jpeg: bytes | None = None
    best_area = 0
    pos = 0
    while True:
        start = data.find(b"\xff\xd8\xff", pos)
        if start == -1:
            break
        end = data.find(b"\xff\xd9", start + 3)
        if end == -1:
            break
        candidate = data[start : end + 2]
        if len(candidate) > 8192:
            try:
                with Image.open(io.BytesIO(candidate)) as probe:
                    w, h = probe.size
                    area = w * h
                    if area > best_area:
                        best_area = area
                        best_jpeg = candidate
            except Exception:
                pass
        pos = start + 3
    return best_jpeg


def _build_raw_fallback_image(filename: str) -> Image.Image:
    """Create a matte archival placeholder when a RAW file has no embedded JPEG preview."""
    img = Image.new("RGB", (1800, 1200), "#E7E2D6")
    draw = ImageDraw.Draw(img)
    draw.rectangle([90, 90, 1710, 1110], outline="#111811", width=2)
    draw.line([90, 940, 1710, 940], fill="#111811", width=1)
    draw.text((130, 140), "RAW NEGATIVE ARCHIVED", fill="#111811")
    draw.text((130, 980), f"ORIGINAL: {filename}", fill="#6B6A64")
    return img


def _format_title(raw_title: str | None, original_filename: str) -> str:
    if raw_title and raw_title.strip():
        return raw_title.strip()
    stem = Path(original_filename).stem.replace("_", " ").replace("-", " ").strip()
    return " ".join(stem.split()) or original_filename


def _process_uploaded_file(
    photo_id: str,
    original_path: Path,
    original_filename: str,
    vault_dir: Path,
    album: str,
    title: str | None,
    featured: bool,
    private: bool = False,
) -> dict[str, Any]:
    thumb_path = vault_dir / "thumb" / f"{photo_id}.webp"
    preview_path = vault_dir / "preview" / f"{photo_id}.webp"
    ext = original_path.suffix.lower()
    now_ts = datetime.now(tz=timezone.utc).timestamp()

    tags: dict[str, Any] = {}
    rgb_img: Image.Image | None = None

    if ext in RASTER_EXTENSIONS:
        with Image.open(original_path) as raw_img:
            tags = _extract_exif_dict(raw_img)
            transposed = ImageOps.exif_transpose(raw_img)
            rgb_img = transposed.convert("RGB") if transposed.mode != "RGB" else transposed.copy()
    else:
        # RAW file (.NEF, .CR2, etc.): attempt TIFF EXIF read first, then embedded JPEG preview
        try:
            with Image.open(original_path) as raw_tiff:
                tags.update(_extract_exif_dict(raw_tiff))
        except Exception:
            pass

        embedded = _extract_embedded_jpeg_from_raw(original_path)
        if embedded is not None:
            with Image.open(io.BytesIO(embedded)) as preview_img:
                preview_tags = _extract_exif_dict(preview_img)
                for k, v in preview_tags.items():
                    tags.setdefault(k, v)
                transposed = ImageOps.exif_transpose(preview_img)
                rgb_img = (
                    transposed.convert("RGB")
                    if transposed.mode != "RGB"
                    else transposed.copy()
                )
        else:
            rgb_img = _build_raw_fallback_image(original_filename)

    assert rgb_img is not None
    telemetry = _tags_to_telemetry(tags, now_ts)
    width, height = rgb_img.size
    aspect_ratio = round(width / max(1, height), 6)
    dominant_color = _compute_dominant_color(rgb_img)

    _save_webp_derivative(rgb_img, thumb_path, max_edge=480, quality=80)
    _save_webp_derivative(rgb_img, preview_path, max_edge=1800, quality=86)

    clean_album = album.strip() or "Archive"
    is_private = 1 if private else 0
    is_featured = 0 if is_private else (1 if (featured or clean_album.lower() == "featured") else 0)

    return {
        "id": photo_id,
        "original_filename": original_filename,
        "stored_ext": ext,
        "title": _format_title(title, original_filename),
        "album": clean_album,
        "is_featured": is_featured,
        "is_private": is_private,
        "width": width,
        "height": height,
        "aspect_ratio": aspect_ratio,
        "orientation": telemetry["orientation"],
        "dominant_color": dominant_color,
        "camera": telemetry["camera"],
        "lens": telemetry["lens"],
        "focal_length": telemetry["focal_length"],
        "aperture": telemetry["aperture"],
        "shutter": telemetry["shutter"],
        "iso": telemetry["iso"],
        "taken_at": telemetry["taken_at"],
        "uploaded_at": datetime.now(tz=timezone.utc).isoformat().replace("+00:00", "Z"),
    }


class PrivateUnlockPayload(BaseModel):
    password: str


class PhotoPatchPayload(BaseModel):
    title: str | None = None
    album: str | None = None
    featured: bool | None = None
    private: bool | None = None


class BatchUpdatePayload(BaseModel):
    ids: list[str]
    album: str | None = None
    featured: bool | None = None
    private: bool | None = None


class BatchIdsPayload(BaseModel):
    ids: list[str]


class CreateSharePayload(BaseModel):
    album: str
    visibility: str = "public"
    expires_in_days: int | None = 30


def _normalize_batch_ids(raw_ids: list[str]) -> list[str]:
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in raw_ids:
        pid = item.strip()
        if not PHOTO_ID_RE.match(pid):
            raise HTTPException(status_code=400, detail=f"Invalid photo id '{item}'")
        if pid not in seen:
            seen.add(pid)
            cleaned.append(pid)
    if not cleaned:
        raise HTTPException(status_code=400, detail="At least one photo id is required")
    return cleaned


class _StreamingZipBuffer(io.RawIOBase):
    """Unseekable byte sink so zipfile writes streaming ZIP_STORED chunks with low RAM."""

    def __init__(self) -> None:
        self._buf = bytearray()

    def writable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return False

    def write(self, b: bytes | bytearray | memoryview) -> int:  # type: ignore[override]
        chunk = bytes(b)
        self._buf.extend(chunk)
        return len(chunk)

    def drain(self) -> bytes:
        if not self._buf:
            return b""
        data = bytes(self._buf)
        self._buf.clear()
        return data


def _dedupe_zip_filename(original_filename: str, used: set[str]) -> str:
    safe_name = Path(original_filename).name or "photo.jpg"
    if safe_name not in used:
        used.add(safe_name)
        return safe_name
    stem = Path(safe_name).stem or "photo"
    suffix = Path(safe_name).suffix
    counter = 2
    while True:
        candidate = f"{stem}_{counter}{suffix}"
        if candidate not in used:
            used.add(candidate)
            return candidate
        counter += 1


def _slugify_filename(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return slug or "album"


def _iter_zip_archive(entries: list[tuple[Path, str]]) -> Iterator[bytes]:
    sink = _StreamingZipBuffer()
    with zipfile.ZipFile(sink, mode="w", compression=zipfile.ZIP_STORED) as zf:
        for file_path, arcname in entries:
            if not file_path.is_file():
                continue
            zinfo = zipfile.ZipInfo.from_file(file_path, arcname=arcname)
            zinfo.compress_type = zipfile.ZIP_STORED
            with zf.open(zinfo, mode="w") as zip_entry, file_path.open("rb") as src:
                while True:
                    chunk = src.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    zip_entry.write(chunk)
                    out = sink.drain()
                    if out:
                        yield out
            out = sink.drain()
            if out:
                yield out
    trailing = sink.drain()
    if trailing:
        yield trailing


_initial_settings = get_settings()
_ensure_vault_dirs(_initial_settings["vault_dir"])
init_db(_initial_settings["db_path"]).close()

app = FastAPI(
    title="LIGHT & GRAIN Local Pi 4 Media Vault",
    version="2.0.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_initial_settings["allowed_origins"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "HEAD", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/private/status")
def get_private_status(request: Request) -> dict[str, bool]:
    return {"unlocked": _is_private_authorized(request)}


@app.post("/api/private/unlock")
def unlock_private_gallery(
    payload: PrivateUnlockPayload, response: Response
) -> dict[str, bool]:
    password = get_settings()["private_password"]
    if not password:
        raise HTTPException(status_code=500, detail="Private gallery password not configured")
    candidate = payload.password.strip()
    if not candidate or not hmac.compare_digest(candidate, password):
        raise HTTPException(status_code=401, detail="Invalid private gallery password")

    expires_at = int(time.time()) + PRIVATE_SESSION_TTL
    token = _sign_private_token(password, expires_at)
    response.set_cookie(
        key=PRIVATE_COOKIE_NAME,
        value=token,
        max_age=PRIVATE_SESSION_TTL,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return {"unlocked": True}


@app.post("/api/private/lock")
def lock_private_gallery(response: Response) -> dict[str, bool]:
    response.delete_cookie(key=PRIVATE_COOKIE_NAME, path="/")
    return {"unlocked": False}


@app.get("/api/health")
def get_health() -> dict[str, Any]:
    settings = get_settings()
    vault_dir: Path = settings["vault_dir"]
    _ensure_vault_dirs(vault_dir)

    conn = _open_db(settings["db_path"])
    try:
        row = conn.execute(
            "SELECT COUNT(*) AS total FROM photos WHERE is_private = 0;"
        ).fetchone()
        total_photos = int(row["total"]) if row else 0
    finally:
        conn.close()

    usage = shutil.disk_usage(vault_dir)
    disk_free_gb = round(usage.free / (1024**3), 2)

    return {
        "status": "ok",
        "vault_online": True,
        "total_photos": total_photos,
        "disk_free_gb": disk_free_gb,
    }


@app.get("/api/featured")
def get_featured(
    limit: int = Query(default=100, ge=1, le=200),
    strict: bool = Query(default=True),
) -> dict[str, Any]:
    settings = get_settings()
    conn = _open_db(settings["db_path"])
    try:
        featured_rows = conn.execute(
            """
            SELECT * FROM photos
            WHERE is_featured = 1 AND is_private = 0
            ORDER BY taken_at DESC, id DESC
            LIMIT ?;
            """,
            (limit,),
        ).fetchall()

        if not strict and len(featured_rows) < 8:
            rows = conn.execute(
                """
                SELECT * FROM photos
                WHERE is_private = 0
                ORDER BY is_featured DESC, taken_at DESC, id DESC
                LIMIT ?;
                """,
                (min(limit, 10),),
            ).fetchall()
        else:
            rows = featured_rows

        return {"photos": [row_to_photo(r, settings["public_base"]) for r in rows]}
    finally:
        conn.close()


@app.get("/api/photos")
def get_photos(
    request: Request,
    cursor: str | None = Query(default=None),
    limit: int = Query(default=24, ge=1, le=100),
    album: str | None = Query(default=None),
    lens: str | None = Query(default=None),
    camera: str | None = Query(default=None),
    q: str | None = Query(default=None),
    visibility: str = Query(default="public"),
) -> dict[str, Any]:
    vis = visibility.strip().lower()
    if vis == "private":
        require_private_access(request)
        vis_flag = 1
    else:
        vis_flag = 0

    settings = get_settings()
    conn = _open_db(settings["db_path"])
    try:
        where_clauses: list[str] = ["is_private = ?"]
        params: list[Any] = [vis_flag]

        if album and album.lower() != "all":
            where_clauses.append("LOWER(album) = LOWER(?)")
            params.append(album.strip())

        if lens and lens.lower() != "all":
            where_clauses.append("LOWER(lens) LIKE LOWER(?)")
            params.append(f"%{lens.strip()}%")

        if camera and camera.lower() != "all":
            where_clauses.append("LOWER(camera) LIKE LOWER(?)")
            params.append(f"%{camera.strip()}%")

        if q and q.strip():
            needle = f"%{q.strip()}%"
            where_clauses.append(
                "(LOWER(title) LIKE LOWER(?) OR LOWER(album) LIKE LOWER(?) "
                "OR LOWER(lens) LIKE LOWER(?) OR LOWER(camera) LIKE LOWER(?))"
            )
            params.extend([needle, needle, needle, needle])

        base_where = f"WHERE {' AND '.join(where_clauses)}"

        total_row = conn.execute(
            f"SELECT COUNT(*) AS total FROM photos {base_where};",
            params,
        ).fetchone()
        total = int(total_row["total"]) if total_row else 0

        paged_clauses = list(where_clauses)
        paged_params = list(params)
        if cursor:
            cursor_taken_at, cursor_id = _decode_cursor(cursor)
            paged_clauses.append("(taken_at < ? OR (taken_at = ? AND id < ?))")
            paged_params.extend([cursor_taken_at, cursor_taken_at, cursor_id])

        paged_where = f"WHERE {' AND '.join(paged_clauses)}"
        rows = conn.execute(
            f"""
            SELECT * FROM photos
            {paged_where}
            ORDER BY taken_at DESC, id DESC
            LIMIT ?;
            """,
            [*paged_params, limit + 1],
        ).fetchall()

        has_more = len(rows) > limit
        page_rows = rows[:limit]
        next_cursor = (
            _encode_cursor(page_rows[-1]["taken_at"], page_rows[-1]["id"])
            if has_more and page_rows
            else None
        )

        albums_rows = conn.execute(
            "SELECT DISTINCT album FROM photos WHERE is_private = ? ORDER BY album ASC;",
            (vis_flag,),
        ).fetchall()
        lenses_rows = conn.execute(
            "SELECT DISTINCT lens FROM photos WHERE is_private = ? ORDER BY lens ASC;",
            (vis_flag,),
        ).fetchall()

        return {
            "photos": [row_to_photo(r, settings["public_base"]) for r in page_rows],
            "nextCursor": next_cursor,
            "total": total,
            "albums": [str(r["album"]) for r in albums_rows],
            "lenses": [str(r["lens"]) for r in lenses_rows],
        }
    finally:
        conn.close()


@app.post("/api/upload", dependencies=[Depends(verify_upload_pin)])
async def upload_photos(
    files: list[UploadFile] = File(...),
    album: str = Form("Archive"),
    title: str | None = Form(None),
    featured: bool = Form(False),
    private: bool = Form(False),
) -> dict[str, Any]:
    if not files:
        raise HTTPException(status_code=400, detail="No files provided")

    settings = get_settings()
    vault_dir: Path = settings["vault_dir"]
    _ensure_vault_dirs(vault_dir)
    conn = _open_db(settings["db_path"])
    uploaded_records: list[dict[str, Any]] = []

    try:
        for idx, upload in enumerate(files):
            original_filename = Path(upload.filename or f"plate_{idx}.jpg").name
            ext = Path(original_filename).suffix.lower() or ".jpg"
            if ext not in ALLOWED_EXTENSIONS:
                await upload.close()
                raise HTTPException(
                    status_code=400,
                    detail=f"Unsupported file type '{ext}' for {original_filename}",
                )

            photo_id = hashlib.sha256(
                f"{original_filename}:{uuid.uuid4().hex}".encode("utf-8")
            ).hexdigest()[:12]
            dest_path = vault_dir / "originals" / f"{photo_id}{ext}"
            tmp_path = vault_dir / "originals" / f"{photo_id}{ext}.part"

            try:
                with tmp_path.open("wb") as out_fh:
                    while True:
                        chunk = await upload.read(CHUNK_SIZE)
                        if not chunk:
                            break
                        out_fh.write(chunk)
                os.replace(tmp_path, dest_path)
            except Exception as exc:
                if tmp_path.exists():
                    tmp_path.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=500, detail=f"Failed saving {original_filename}: {exc}"
                ) from exc
            finally:
                await upload.close()

            per_file_title = title if (title and len(files) == 1) else None
            try:
                record = _process_uploaded_file(
                    photo_id=photo_id,
                    original_path=dest_path,
                    original_filename=original_filename,
                    vault_dir=vault_dir,
                    album=album,
                    title=per_file_title,
                    featured=featured,
                    private=private,
                )
            except Exception as exc:
                dest_path.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=422,
                    detail=f"Failed processing {original_filename}: {exc}",
                ) from exc

            conn.execute(
                """
                INSERT INTO photos (
                    id, original_filename, stored_ext, title, album, is_featured,
                    is_private, width, height, aspect_ratio, orientation, dominant_color,
                    camera, lens, focal_length, aperture, shutter, iso,
                    taken_at, uploaded_at
                ) VALUES (
                    :id, :original_filename, :stored_ext, :title, :album, :is_featured,
                    :is_private, :width, :height, :aspect_ratio, :orientation, :dominant_color,
                    :camera, :lens, :focal_length, :aperture, :shutter, :iso,
                    :taken_at, :uploaded_at
                );
                """,
                record,
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM photos WHERE id = ?;", (photo_id,)
            ).fetchone()
            if row:
                uploaded_records.append(row_to_photo(row, settings["public_base"]))

        return {"uploaded": uploaded_records, "count": len(uploaded_records)}
    finally:
        conn.close()


@app.post("/api/photos/batch/update", dependencies=[Depends(verify_upload_pin)])
def batch_update_photos(payload: BatchUpdatePayload) -> dict[str, int]:
    ids = _normalize_batch_ids(payload.ids)
    updates: list[str] = []
    params: list[Any] = []

    if payload.album is not None:
        clean_album = payload.album.strip()
        if not clean_album:
            raise HTTPException(status_code=400, detail="Album cannot be empty")
        updates.append("album = ?")
        params.append(clean_album)

    if payload.private is not None:
        updates.append("is_private = ?")
        params.append(1 if payload.private else 0)
        if payload.private:
            updates.append("is_featured = 0")

    if payload.featured is not None and not payload.private:
        if payload.featured:
            updates.append(
                "is_featured = CASE WHEN is_private = 1 THEN 0 ELSE 1 END"
            )
        else:
            updates.append("is_featured = 0")

    if not updates:
        raise HTTPException(
            status_code=400,
            detail="Provide at least album, featured, or private to update",
        )

    settings = get_settings()
    conn = _open_db(settings["db_path"])
    try:
        placeholders = ",".join("?" for _ in ids)
        cursor = conn.execute(
            f"UPDATE photos SET {', '.join(updates)} WHERE id IN ({placeholders});",
            [*params, *ids],
        )
        conn.commit()
        return {"updated": int(cursor.rowcount)}
    finally:
        conn.close()


@app.post("/api/photos/batch/delete", dependencies=[Depends(verify_upload_pin)])
def batch_delete_photos(payload: BatchIdsPayload) -> dict[str, int]:
    ids = _normalize_batch_ids(payload.ids)
    settings = get_settings()
    vault_dir: Path = settings["vault_dir"]
    conn = _open_db(settings["db_path"])
    try:
        placeholders = ",".join("?" for _ in ids)
        rows = conn.execute(
            f"SELECT id, stored_ext FROM photos WHERE id IN ({placeholders});",
            ids,
        ).fetchall()

        if not rows:
            return {"deleted": 0}

        cursor = conn.execute(
            f"DELETE FROM photos WHERE id IN ({placeholders});",
            ids,
        )
        conn.commit()

        for row in rows:
            pid = row["id"]
            stored_ext = row["stored_ext"]
            for path in (
                vault_dir / "originals" / f"{pid}{stored_ext}",
                vault_dir / "thumb" / f"{pid}.webp",
                vault_dir / "preview" / f"{pid}.webp",
            ):
                path.unlink(missing_ok=True)

        return {"deleted": int(cursor.rowcount)}
    finally:
        conn.close()


@app.post("/api/photos/batch/download")
def batch_download_photos(
    payload: BatchIdsPayload, request: Request
) -> StreamingResponse:
    ids = _normalize_batch_ids(payload.ids)
    settings = get_settings()
    vault_dir: Path = settings["vault_dir"]
    conn = _open_db(settings["db_path"])
    try:
        placeholders = ",".join("?" for _ in ids)
        rows = conn.execute(
            f"""
            SELECT id, original_filename, stored_ext, is_private
            FROM photos
            WHERE id IN ({placeholders})
            ORDER BY taken_at DESC, id DESC;
            """,
            ids,
        ).fetchall()
    finally:
        conn.close()

    if not rows:
        raise HTTPException(status_code=404, detail="No matching photos found")

    includes_private = any(int(row["is_private"]) == 1 for row in rows)
    if includes_private:
        require_private_access(request)

    used_names: set[str] = set()
    entries: list[tuple[Path, str]] = []
    for row in rows:
        orig_path = vault_dir / "originals" / f"{row['id']}{row['stored_ext']}"
        if orig_path.is_file():
            arcname = _dedupe_zip_filename(row["original_filename"], used_names)
            entries.append((orig_path, arcname))

    if not entries:
        raise HTTPException(status_code=404, detail="Original files missing from vault")

    return StreamingResponse(
        _iter_zip_archive(entries),
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="photocol-selection.zip"',
            "Cache-Control": "private, no-store" if includes_private else "no-store",
        },
    )


@app.get("/api/albums/download")
def download_album_zip(
    request: Request,
    album: str = Query(..., min_length=1),
    visibility: str = Query(default="public"),
) -> StreamingResponse:
    vis = visibility.strip().lower()
    if vis == "private":
        require_private_access(request)
        vis_flag = 1
    else:
        vis_flag = 0

    clean_album = album.strip()
    if not clean_album or clean_album.lower() == "all":
        raise HTTPException(status_code=400, detail="Specify a concrete album name")

    settings = get_settings()
    vault_dir: Path = settings["vault_dir"]
    conn = _open_db(settings["db_path"])
    try:
        rows = conn.execute(
            """
            SELECT id, original_filename, stored_ext
            FROM photos
            WHERE LOWER(album) = LOWER(?) AND is_private = ?
            ORDER BY taken_at DESC, id DESC;
            """,
            (clean_album, vis_flag),
        ).fetchall()
    finally:
        conn.close()

    if not rows:
        raise HTTPException(status_code=404, detail="No matching photos in album")

    used_names: set[str] = set()
    entries: list[tuple[Path, str]] = []
    for row in rows:
        orig_path = vault_dir / "originals" / f"{row['id']}{row['stored_ext']}"
        if orig_path.is_file():
            arcname = _dedupe_zip_filename(row["original_filename"], used_names)
            entries.append((orig_path, arcname))

    if not entries:
        raise HTTPException(status_code=404, detail="Original files missing from vault")

    zip_filename = f"{_slugify_filename(clean_album)}.zip"
    return StreamingResponse(
        _iter_zip_archive(entries),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{zip_filename}"',
            "Cache-Control": "private, no-store" if vis_flag == 1 else "no-store",
        },
    )


@app.patch("/api/photos/{photo_id}", dependencies=[Depends(verify_upload_pin)])
def patch_photo(photo_id: str, payload: PhotoPatchPayload) -> dict[str, Any]:
    _validate_photo_id(photo_id)
    settings = get_settings()
    conn = _open_db(settings["db_path"])
    try:
        existing = conn.execute(
            "SELECT * FROM photos WHERE id = ?;", (photo_id,)
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Photo not found")

        updates: list[str] = []
        params: list[Any] = []

        next_private = (
            (1 if payload.private else 0)
            if payload.private is not None
            else int(existing["is_private"])
        )

        if payload.featured is True and next_private == 1:
            raise HTTPException(
                status_code=400, detail="Private photos cannot be featured publicly"
            )

        if payload.title is not None:
            clean_title = payload.title.strip()
            if not clean_title:
                raise HTTPException(status_code=400, detail="Title cannot be empty")
            updates.append("title = ?")
            params.append(clean_title)

        if payload.album is not None:
            clean_album = payload.album.strip()
            if not clean_album:
                raise HTTPException(status_code=400, detail="Album cannot be empty")
            updates.append("album = ?")
            params.append(clean_album)

        if payload.private is not None:
            updates.append("is_private = ?")
            params.append(next_private)
            if next_private == 1 and payload.featured is None:
                updates.append("is_featured = 0")

        if payload.featured is not None:
            updates.append("is_featured = ?")
            params.append(0 if next_private == 1 else (1 if payload.featured else 0))

        if updates:
            params.append(photo_id)
            conn.execute(
                f"UPDATE photos SET {', '.join(updates)} WHERE id = ?;",
                params,
            )
            conn.commit()

        updated_row = conn.execute(
            "SELECT * FROM photos WHERE id = ?;", (photo_id,)
        ).fetchone()
        assert updated_row is not None
        return {"photo": row_to_photo(updated_row, settings["public_base"])}
    finally:
        conn.close()


@app.delete("/api/photos/{photo_id}", dependencies=[Depends(verify_upload_pin)])
def delete_photo(photo_id: str) -> dict[str, Any]:
    _validate_photo_id(photo_id)
    settings = get_settings()
    vault_dir: Path = settings["vault_dir"]
    conn = _open_db(settings["db_path"])
    try:
        row = conn.execute(
            "SELECT stored_ext FROM photos WHERE id = ?;", (photo_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Photo not found")

        conn.execute("DELETE FROM photos WHERE id = ?;", (photo_id,))
        conn.commit()

        stored_ext = row["stored_ext"]
        for path in (
            vault_dir / "originals" / f"{photo_id}{stored_ext}",
            vault_dir / "thumb" / f"{photo_id}.webp",
            vault_dir / "preview" / f"{photo_id}.webp",
        ):
            path.unlink(missing_ok=True)

        return {"deleted": True, "id": photo_id}
    finally:
        conn.close()


def _is_photo_private(db_path: Path, photo_id: str) -> bool:
    conn = _open_db(db_path)
    try:
        row = conn.execute(
            "SELECT is_private FROM photos WHERE id = ?;", (photo_id,)
        ).fetchone()
        return bool(row and int(row["is_private"]) == 1)
    finally:
        conn.close()


@app.post("/api/shares", dependencies=[Depends(verify_upload_pin)])
def create_album_share(
    payload: CreateSharePayload, request: Request
) -> dict[str, Any]:
    vis = payload.visibility.strip().lower()
    if vis == "private":
        require_private_access(request)
        vis_flag = 1
    else:
        vis_flag = 0

    clean_album = payload.album.strip()
    if not clean_album or clean_album.lower() == "all":
        raise HTTPException(status_code=400, detail="Specify a concrete album name")

    settings = get_settings()
    conn = _open_db(settings["db_path"])
    try:
        row = conn.execute(
            """
            SELECT album FROM photos
            WHERE LOWER(album) = LOWER(?) AND is_private = ?
            LIMIT 1;
            """,
            (clean_album, vis_flag),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="No matching photos in album")

        canonical_album = str(row["album"])
        token = secrets.token_urlsafe(18)
        now = datetime.now(tz=timezone.utc)
        created_at = now.isoformat().replace("+00:00", "Z")
        expires_at: str | None = None
        if payload.expires_in_days is not None and payload.expires_in_days > 0:
            expires_at = (
                (now + timedelta(days=int(payload.expires_in_days)))
                .isoformat()
                .replace("+00:00", "Z")
            )

        conn.execute(
            """
            INSERT INTO album_shares (token, album, is_private, created_at, expires_at)
            VALUES (?, ?, ?, ?, ?);
            """,
            (token, canonical_album, vis_flag, created_at, expires_at),
        )
        conn.commit()
    finally:
        conn.close()

    path = f"/share/{token}"
    public_share_base = settings["public_share_base"]
    share_url = f"{public_share_base}{path}" if public_share_base else path
    return {
        "token": token,
        "album": canonical_album,
        "visibility": "private" if vis_flag else "public",
        "path": path,
        "shareUrl": share_url,
        "expiresAt": expires_at,
    }


@app.delete("/api/shares/{token}", dependencies=[Depends(verify_upload_pin)])
def revoke_album_share(token: str) -> dict[str, bool]:
    if not SHARE_TOKEN_RE.match(token):
        raise HTTPException(status_code=404, detail="Share link not found")
    settings = get_settings()
    conn = _open_db(settings["db_path"])
    try:
        conn.execute("DELETE FROM album_shares WHERE token = ?;", (token,))
        conn.commit()
        return {"revoked": True}
    finally:
        conn.close()


@app.get("/api/shares/{token}")
def get_shared_album(token: str) -> dict[str, Any]:
    settings = get_settings()
    conn = _open_db(settings["db_path"])
    try:
        share = _get_valid_share(conn, token)
        if not share:
            raise HTTPException(status_code=404, detail="Share link unavailable or expired")

        rows = conn.execute(
            """
            SELECT * FROM photos
            WHERE LOWER(album) = LOWER(?) AND is_private = ?
            ORDER BY taken_at DESC, id DESC;
            """,
            (share["album"], int(share["is_private"])),
        ).fetchall()

        return {
            "token": token,
            "album": str(share["album"]),
            "total": len(rows),
            "expiresAt": share["expires_at"],
            "downloadUrl": _media_url(
                settings["public_base"], f"/api/shares/{token}/download"
            ),
            "photos": [
                row_to_photo(r, settings["public_base"], share_token=token)
                for r in rows
            ],
        }
    finally:
        conn.close()


@app.get("/api/shares/{token}/download")
def download_shared_album_zip(token: str) -> StreamingResponse:
    settings = get_settings()
    vault_dir: Path = settings["vault_dir"]
    conn = _open_db(settings["db_path"])
    try:
        share = _get_valid_share(conn, token)
        if not share:
            raise HTTPException(status_code=404, detail="Share link unavailable or expired")

        rows = conn.execute(
            """
            SELECT id, original_filename, stored_ext
            FROM photos
            WHERE LOWER(album) = LOWER(?) AND is_private = ?
            ORDER BY taken_at DESC, id DESC;
            """,
            (share["album"], int(share["is_private"])),
        ).fetchall()
    finally:
        conn.close()

    if not rows:
        raise HTTPException(status_code=404, detail="No matching photos in shared album")

    used_names: set[str] = set()
    entries: list[tuple[Path, str]] = []
    for row in rows:
        orig_path = vault_dir / "originals" / f"{row['id']}{row['stored_ext']}"
        if orig_path.is_file():
            arcname = _dedupe_zip_filename(row["original_filename"], used_names)
            entries.append((orig_path, arcname))

    if not entries:
        raise HTTPException(status_code=404, detail="Original files missing from vault")

    is_private_share = int(share["is_private"]) == 1
    zip_filename = f"{_slugify_filename(str(share['album']))}.zip"
    return StreamingResponse(
        _iter_zip_archive(entries),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{zip_filename}"',
            "Cache-Control": "private, no-store" if is_private_share else "no-store",
        },
    )


@app.get("/media/thumb/{photo_id}.webp")
def get_thumb(
    photo_id: str,
    request: Request,
    share: str | None = Query(default=None),
) -> FileResponse:
    _validate_photo_id(photo_id)
    settings = get_settings()
    is_private = _is_photo_private(settings["db_path"], photo_id)
    if is_private and not (
        _is_private_authorized(request)
        or _is_photo_authorized_by_share(settings["db_path"], photo_id, share)
    ):
        raise HTTPException(status_code=401, detail="Private gallery is locked")

    file_path = settings["vault_dir"] / "thumb" / f"{photo_id}.webp"
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Thumbnail not found")
    return FileResponse(
        path=file_path,
        media_type="image/webp",
        headers=PRIVATE_NO_STORE_HEADERS if is_private else IMMUTABLE_CACHE_HEADERS,
    )


@app.get("/media/preview/{photo_id}.webp")
def get_preview(
    photo_id: str,
    request: Request,
    share: str | None = Query(default=None),
) -> FileResponse:
    _validate_photo_id(photo_id)
    settings = get_settings()
    is_private = _is_photo_private(settings["db_path"], photo_id)
    if is_private and not (
        _is_private_authorized(request)
        or _is_photo_authorized_by_share(settings["db_path"], photo_id, share)
    ):
        raise HTTPException(status_code=401, detail="Private gallery is locked")

    file_path = settings["vault_dir"] / "preview" / f"{photo_id}.webp"
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Preview not found")
    return FileResponse(
        path=file_path,
        media_type="image/webp",
        headers=PRIVATE_NO_STORE_HEADERS if is_private else IMMUTABLE_CACHE_HEADERS,
    )


@app.get("/media/original/{photo_id}")
def get_original(
    photo_id: str,
    request: Request,
    share: str | None = Query(default=None),
) -> FileResponse:
    _validate_photo_id(photo_id)
    settings = get_settings()
    conn = _open_db(settings["db_path"])
    try:
        row = conn.execute(
            "SELECT original_filename, stored_ext, is_private FROM photos WHERE id = ?;",
            (photo_id,),
        ).fetchone()
    finally:
        conn.close()

    if not row:
        raise HTTPException(status_code=404, detail="Photo not found")

    is_private = int(row["is_private"]) == 1
    if is_private and not (
        _is_private_authorized(request)
        or _is_photo_authorized_by_share(settings["db_path"], photo_id, share)
    ):
        raise HTTPException(status_code=401, detail="Private gallery is locked")

    target = settings["vault_dir"] / "originals" / f"{photo_id}{row['stored_ext']}"
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Original file missing from vault")

    media_type, _ = mimetypes.guess_type(row["original_filename"])
    return FileResponse(
        path=target,
        media_type=media_type or "application/octet-stream",
        filename=row["original_filename"],
        headers=PRIVATE_NO_STORE_HEADERS if is_private else None,
    )
