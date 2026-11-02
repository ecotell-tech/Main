from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.farmer import Farmer
from app.services.farmer_service import FarmerRepository
from app.utils.security import decode_access_token

farmer_bearer_scheme = HTTPBearer()


async def get_current_farmer(
    credentials: HTTPAuthorizationCredentials = Depends(farmer_bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> Farmer:
    """Farmer-portal counterpart to app/dependencies/auth.py's get_current_user.

    Requires "type": "farmer" on the token — a staff token (no type claim, or any
    other value) is rejected here, same as get_current_user rejects farmer tokens.
    """
    payload = decode_access_token(credentials.credentials)
    if payload is None or payload.get("type") != "farmer":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")

    farmer_id = payload.get("sub")
    if farmer_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token payload")

    # FarmerRepository.get() excludes soft-deleted rows (BaseRepository._base_q()) — a
    # soft-deleted farmer's token (if still unexpired) stops working here, same as
    # get_current_user does for a deactivated/deleted staff user.
    farmer = await FarmerRepository(db).get(int(farmer_id))
    if farmer is None or farmer.is_draft:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Farmer not found")

    return farmer
