"""
Servicio de Autenticación y Aislamiento Multi-Empresa (Multi-Tenant) de AgroCopiloto.

- Contraseñas cifradas con scrypt (sal aleatoria de 16 bytes + comparación en tiempo constante).
- Sesiones en PostgreSQL con cookie HttpOnly (`agro_session`) y detección automática de HTTPS
  detrás de Cloudflare (`X-Forwarded-Proto: https`).
- Aislamiento estricto por `company_id`: un usuario estándar jamás puede consultar ni modificar
  datos de otra empresa, ni siquiera adivinando IDs o manipulando cabeceras.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session, joinedload

from app.db.session import get_db
from app.models.models import Company, User, UserSession

SESSION_COOKIE_NAME = "agro_session"
SESSION_DURATION_DAYS = 14


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt$16384$8$1${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, n_s, r_s, p_s, salt_hex, hash_hex = stored_hash.split("$")
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_s),
            r=int(r_s),
            p=int(p_s),
            dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_user_session(db: Session, user: User) -> str:
    now = datetime.now(timezone.utc)
    # Limpiar sesiones caducadas del usuario
    db.query(UserSession).filter(
        UserSession.user_id == user.id,
        UserSession.expires_at < now,
    ).delete()

    raw_token = secrets.token_urlsafe(32)
    session_obj = UserSession(
        token_hash=_hash_token(raw_token),
        user_id=user.id,
        expires_at=now + timedelta(days=SESSION_DURATION_DAYS),
    )
    user.last_login_at = now
    db.add(session_obj)
    db.commit()
    return raw_token


def delete_session_by_token(db: Session, raw_token: str | None) -> None:
    if not raw_token:
        return
    token_hash = _hash_token(raw_token)
    db.query(UserSession).filter(UserSession.token_hash == token_hash).delete()
    db.commit()


def _is_https_request(request: Request) -> bool:
    proto = request.headers.get("x-forwarded-proto", request.url.scheme).lower()
    return proto.startswith("https")


def set_session_cookie(response: Response, request: Request, raw_token: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=_is_https_request(request),
        samesite="lax",
        max_age=SESSION_DURATION_DAYS * 24 * 3600,
        path="/",
    )


def clear_session_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        httponly=True,
        secure=_is_https_request(request),
        samesite="lax",
        path="/",
    )


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Debes iniciar sesión para acceder a AgroCopiloto.",
        )

    token_hash = _hash_token(raw_token)
    now = datetime.now(timezone.utc)
    session_row = (
        db.query(UserSession)
        .options(joinedload(UserSession.user).joinedload(User.company))
        .filter(UserSession.token_hash == token_hash, UserSession.expires_at > now)
        .first()
    )
    if not session_row or not session_row.user or not session_row.user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tu sesión ha caducado o tu cuenta está desactivada. Inicia sesión de nuevo.",
        )

    user = session_row.user
    if user.role != "admin":
        if not user.company_id or not user.company or not user.company.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tu usuario no está vinculado a ninguna empresa activa. Contacta con el administrador.",
            )
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta acción está reservada al administrador.",
        )
    return current_user


def get_active_company(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Company:
    """
    Resuelve la empresa activa con aislamiento estricto:
    - Usuario estándar (`role="user"`): SIEMPRE su propia empresa vinculada (`current_user.company_id`).
      Se ignora cualquier cabecera `X-Company-Id`.
    - Administrador (`role="admin"`): puede elegir empresa mediante `X-Company-Id` para operar o revisar,
      o usa su empresa vinculada / la primera empresa activa disponible.
    """
    if current_user.role != "admin":
        if not current_user.company or not current_user.company.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tu cuenta no tiene una empresa activa asignada.",
            )
        return current_user.company

    header_cid = request.headers.get("x-company-id", "").strip()
    if header_cid.isdigit():
        company = db.query(Company).filter(Company.id == int(header_cid)).first()
        if company:
            return company

    if current_user.company_id:
        company = db.query(Company).filter(Company.id == current_user.company_id).first()
        if company:
            return company

    company = (
        db.query(Company)
        .filter(Company.is_active.is_(True))
        .order_by(Company.id.asc())
        .first()
    )
    if not company:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Aún no hay ninguna empresa creada. Crea una empresa en el panel de Administración.",
        )
    return company
