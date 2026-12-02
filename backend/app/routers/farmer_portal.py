"""
farmer_portal.py — Soil-test endpoints for the farmer self-service portal.
Every route here is behind get_current_farmer (farmer JWT, not staff) and scoped to
that farmer's own orders only. Mirrors the shape of routers/soil_test.py's staff
endpoints (same SoilTestOrder schema, same Razorpay signature check, same MySoil
submission helper) — reused directly rather than duplicated, just gated and scoped
differently.
"""

import logging
from typing import Optional

import razorpay
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.pagination import PageParams, page_params
from app.dependencies.farmer_auth import get_current_farmer
from app.models.farmer import Farmer
from app.models.soil_test import SoilTest
from app.routers.soil_test import (
    SoilTestOrder, _key_mode, _require_razorpay_client, _row_out, _submit_to_mysoil,
)
from app.services.mysoil_api_config_service import MysoilApiConfigService, get_mysoil_api_config_service
from app.services.razorpay_config_service import RazorpayConfigService, get_razorpay_config_service
from app.services.soil_test_service import SoilTestService, get_soil_test_service

router = APIRouter()
_log = logging.getLogger(__name__)


@router.get("/soil-tests/config")
async def farmer_soil_test_config(
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    current_farmer: Farmer = Depends(get_current_farmer),
):
    """Same shape as the staff GET /soil-test/config — the price has no sensitive data,
    this just exists so the farmer portal doesn't need a staff token to read it."""
    config = await service.get_config()
    amount = float(config.base_amount) if config and config.base_amount is not None else 100.0
    return {"amount": amount, "currency": "INR"}


@router.post("/soil-tests/payment/razorpay-order")
async def create_farmer_razorpay_order(
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    razorpay_service: RazorpayConfigService = Depends(get_razorpay_config_service),
    current_farmer: Farmer = Depends(get_current_farmer),
):
    """Same pricing/order-creation as the staff POST /soil-test/payment/razorpay-order,
    just reachable with a farmer token instead of a staff one."""
    mysoil_config = await service.get_config()
    amount = float(mysoil_config.base_amount) if mysoil_config and mysoil_config.base_amount is not None else 100.0

    razorpay_config = await razorpay_service.get_config()
    client = _require_razorpay_client(razorpay_config)
    try:
        order = client.order.create({"amount": round(amount * 100), "currency": "INR", "payment_capture": 1})
    except razorpay.errors.BadRequestError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Razorpay rejected the order request: {exc}")

    return {"razorpayOrderId": order["id"], "amount": amount, "currency": "INR", "keyId": razorpay_config.key_id}


@router.post("/soil-tests")
async def order_soil_test_as_farmer(
    body: SoilTestOrder,
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    razorpay_service: RazorpayConfigService = Depends(get_razorpay_config_service),
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_farmer: Farmer = Depends(get_current_farmer),
):
    """Same flow as the staff POST /soil-test/orders (payment verification, MySoil
    submission), but the farmer's name/mobile/id always come from the authenticated
    farmer — never from the request body, so a farmer can only ever order for themself."""
    config = await service.get_config()
    if not config or not config.is_active or not config.base_url or not config.api_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Soil testing is not available yet. Please try again later.")

    razorpay_config = await razorpay_service.get_config()
    razorpay_fields: dict = {}
    if razorpay_config and razorpay_config.is_active:
        if not (body.razorpayOrderId and body.razorpayPaymentId and body.razorpaySignature):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment is required before placing this order.")
        client = razorpay.Client(auth=(razorpay_config.key_id, razorpay_config.key_secret))
        try:
            client.utility.verify_payment_signature({
                "razorpay_order_id":   body.razorpayOrderId,
                "razorpay_payment_id": body.razorpayPaymentId,
                "razorpay_signature":  body.razorpaySignature,
            })
        except razorpay.errors.SignatureVerificationError:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment verification failed.")
        razorpay_fields = {
            "razorpay_order_id":   body.razorpayOrderId,
            "razorpay_payment_id": body.razorpayPaymentId,
            "razorpay_signature":  body.razorpaySignature,
        }

    payload = body.model_dump(exclude_none=True, exclude={"razorpayOrderId", "razorpayPaymentId", "razorpaySignature"})
    payload["farmer"] = {"name": current_farmer.name, "mobile": current_farmer.mobile}

    row = await soil_service.begin_order(
        payload, _key_mode(config.api_key), created_by_user_id=None, amount=config.base_amount,
        farmer_id=current_farmer.id, **razorpay_fields,
    )
    return await _submit_to_mysoil(config, soil_service, row, payload)


@router.get("/soil-tests")
async def list_my_soil_tests(
    params: PageParams = Depends(page_params),
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_farmer: Farmer = Depends(get_current_farmer),
):
    """This farmer's own soil test orders — newest first."""
    rows, total = await soil_service.list_for_farmer(current_farmer.id, params)
    return {
        "items": [_row_out(r, None) for r in rows],
        "total": total,
        "page":  params.page,
        "limit": params.limit,
    }


@router.get("/soil-tests/{order_id}/report")
async def get_my_soil_test_report(
    order_id: int,
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_farmer: Farmer = Depends(get_current_farmer),
):
    """Same shape as the staff GET /soil-test/orders/{id}/report, scoped to this farmer's own orders."""
    row = await soil_service.repo.get(order_id)
    if row is None or row.farmer_id != current_farmer.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Soil test not found")

    if row.status == "processing" and row.report_id:
        import httpx
        config = await service.get_config()
        if not config or not config.is_active or not config.base_url or not config.api_key:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Soil testing is not available yet. Please try again later.")
        # MySoil is still generating the satellite report at this point in the
        # normal case — a slow response, timeout, or 404 here just means "not
        # ready yet", not a real failure. Treat it the same as never having
        # tried to refresh: stay on the current (processing) status rather than
        # surfacing a scary error for something the farmer will fix by waiting.
        try:
            async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
                resp = await client.get(
                    f"{config.base_url.rstrip('/')}/reports/{row.report_id}",
                    headers={"Authorization": f"Bearer {config.api_key}"},
                )
            if resp.status_code == 200:
                row = await soil_service.apply_report(row, resp.json())
        except httpx.HTTPError:
            pass

    failure = (row.report_json or {}).get("failure") if row.status == "failed" else None
    return {"id": row.id, "status": row.status, "report": row.report_json if row.status == "completed" else None, "failure": failure}
