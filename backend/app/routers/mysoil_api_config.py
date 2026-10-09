import time

import httpx
from fastapi import APIRouter, Depends, HTTPException, status

from app.dependencies.auth import get_current_user
from app.models.auth import User
from app.models.mysoil_api_config import MysoilApiConfig
from app.schemas.mysoil_api_config import MysoilApiConfigOut, MysoilApiConfigUpdate, MysoilApiTestCall
from app.services.mysoil_api_config_service import MysoilApiConfigService, get_mysoil_api_config_service

router = APIRouter()

# Leadership (manager) and admin only — checked by role name so no new
# permission row has to be seeded into existing databases.
_ALLOWED_ROLES = {"manager", "admin"}

_TEST_ENDPOINTS = {"me": "/me", "crops": "/crops"}
_TEST_TIMEOUT_SECONDS = 15  # MySoil spec: every non-POST call answers within 15 s


async def require_api_config_access(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role.name not in _ALLOWED_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only Leadership or Admin can manage API configuration")
    return current_user


@router.get("", response_model=MysoilApiConfigOut)
async def get_mysoil_api_config(
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    current_user: User = Depends(require_api_config_access),
):
    """Return the saved MySoil API config. The key is masked, never sent in full."""
    config = await service.get_config()
    return MysoilApiConfigOut.from_model(config or MysoilApiConfig())


@router.put("", response_model=MysoilApiConfigOut)
async def update_mysoil_api_config(
    body: MysoilApiConfigUpdate,
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    current_user: User = Depends(require_api_config_access),
):
    """Save the MySoil API config. Omit api_key to keep the stored key; '' clears it."""
    config = await service.upsert_config(body, current_user)
    return MysoilApiConfigOut.from_model(config)


@router.post("/test-call")
async def test_mysoil_api_call(
    body: MysoilApiTestCall,
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    current_user: User = Depends(require_api_config_access),
):
    """Make one read-only call to the MySoil API and return the raw response.

    Only GET /me and GET /crops are allowed — never POST /reports, which creates
    (and may bill) a report. The Authorization header is not echoed back.
    """
    config = await service.get_config()
    if not config or not config.base_url or not config.api_key:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Save a Base URL and API key first")

    url = f"{config.base_url.rstrip('/')}{_TEST_ENDPOINTS[body.endpoint]}"
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=_TEST_TIMEOUT_SECONDS, follow_redirects=False) as client:
            resp = await client.get(url, headers={"Authorization": f"Bearer {config.api_key}"})
    except httpx.HTTPError as exc:
        return {
            "request":     {"method": "GET", "url": url},
            "ok":          False,
            "status_code": None,
            "elapsed_ms":  round((time.perf_counter() - started) * 1000),
            "headers":     {},
            "body":        f"{type(exc).__name__}: {exc}",
        }

    return {
        "request":     {"method": "GET", "url": url},
        "ok":          resp.is_success,
        "status_code": resp.status_code,
        "elapsed_ms":  round((time.perf_counter() - started) * 1000),
        "headers":     {k: v for k, v in resp.headers.items()
                        if k.lower() in {"content-type", "x-correlation-id", "ratelimit-limit",
                                         "ratelimit-remaining", "retry-after"}},
        "body":        resp.text,  # raw, unparsed
    }
