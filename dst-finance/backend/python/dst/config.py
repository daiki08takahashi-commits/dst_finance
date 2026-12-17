"""Settings. Everything can be changed with an environment variable."""
import os
import secrets
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]
DATA = Path(os.environ.get("DST_DATA", BACKEND.parent / "data"))
REPORTS_URL = os.environ.get("DST_REPORTS_URL", "http://127.0.0.1:8082")
BUSINESS_URL = os.environ.get("DST_BUSINESS_URL", "http://127.0.0.1:8083")
RUBY = os.environ.get("DST_RUBY", "ruby")
FRONTEND = Path(os.environ.get("DST_FRONTEND", BACKEND.parent / "frontend" / "dist"))
# set to 1 when the site is served over https
SECURE_COOKIE = os.environ.get("DST_SECURE_COOKIE", "0") == "1"


def _secret(name: str, size: int) -> str:
    """Read a secret from the environment, or make one once and keep it in the data folder."""
    if value := os.environ.get(name):
        return value
    DATA.mkdir(parents=True, exist_ok=True)
    path = DATA / f"{name.lower()}.txt"
    if not path.exists():
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(secrets.token_hex(size))
    return path.read_text().strip()


def data_key() -> bytes:
    return bytes.fromhex(_secret("DST_DATA_KEY", 32))


def internal_token() -> str:
    return _secret("DST_INTERNAL_TOKEN", 32)
