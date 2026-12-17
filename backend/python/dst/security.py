"""Passwords, one-time codes, tokens and field encryption."""
import base64
import hashlib
import hmac
import os
import secrets
import struct
import time

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from . import config

_hasher = PasswordHasher()
_nobody = _hasher.hash(secrets.token_hex(16))
_aes: AESGCM | None = None


def hash_secret(value: str) -> str:
    return _hasher.hash(value)


def check_secret(value: str, stored: str | None) -> bool:
    """When there is no such user the same work is done, so timing does not give that away."""
    try:
        return _hasher.verify(stored or _nobody, value) and stored is not None
    except (VerificationError, InvalidHashError):
        return False


def new_token() -> str:
    return secrets.token_urlsafe(32)


def digest(token: str) -> str:
    """Only this digest of a session token is stored."""
    return hashlib.sha256(token.encode()).hexdigest()


def new_recovery_code() -> str:
    raw = base64.b32encode(os.urandom(15)).decode()
    return "-".join(raw[i : i + 4] for i in range(0, 24, 4))


def clean_code(code: str) -> str:
    return "".join(c for c in code.upper() if c.isalnum())


# ---- two-step codes: RFC 6238, SHA-1, six digits, 30 seconds ----


def new_totp_secret() -> str:
    return base64.b32encode(os.urandom(20)).decode()


def totp(secret: str, step: int) -> str:
    mac = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    at = mac[19] & 15
    return f"{(struct.unpack('>I', mac[at : at + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def totp_step(secret: str, code: str, used: int = 0) -> int | None:
    """The time step a code belongs to, or None. A step that was already used is refused."""
    now = int(time.time()) // 30
    code = "".join(code.split())
    for step in (now, now - 1, now + 1):
        if step > used and hmac.compare_digest(totp(secret, step).encode(), code.encode()):
            return step
    return None


# ---- encryption at rest ----


def _cipher() -> AESGCM:
    global _aes
    _aes = _aes or AESGCM(config.data_key())
    return _aes


def seal(value: str | None, owner: int) -> bytes | None:
    """The owner's id is bound in, so a value copied to another user's row cannot be opened."""
    if value is None:
        return None
    nonce = os.urandom(12)
    return nonce + _cipher().encrypt(nonce, value.encode(), str(owner).encode())


def unseal(blob: bytes | None, owner: int) -> str | None:
    return None if blob is None else _cipher().decrypt(blob[:12], blob[12:], str(owner).encode()).decode()


def mark(value: str, owner: int) -> str:
    """A fingerprint that only the holder of the key can make or compare."""
    key = hashlib.sha256(b"dst fingerprint" + config.data_key()).digest()
    return hmac.new(key, f"{owner}:{value}".encode(), hashlib.sha256).hexdigest()
