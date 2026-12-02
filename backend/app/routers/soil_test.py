import json
import logging
import re
from typing import Literal, Optional

import httpx
import razorpay
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field

from app.config import settings
from app.core.pagination import PageParams, page_params
from app.dependencies.auth import get_current_user
from app.models.auth import User
from app.models.soil_test import SoilTest
from app.services.mysoil_api_config_service import MysoilApiConfigService, get_mysoil_api_config_service
from app.services.razorpay_config_service import RazorpayConfigService, get_razorpay_config_service
from app.services.soil_test_service import SoilTestService, get_soil_test_service
from app.services.whatsapp_config_service import WhatsappConfigService, get_whatsapp_config_service
from app.services.whatsapp_service import send_report_link, is_success

router = APIRouter()
_log = logging.getLogger(__name__)

_ORDER_TIMEOUT_SECONDS = 30  # MySoil spec: POST /reports answers within 30 s

_ORDER_ID_RE = r"^[A-Za-z0-9][A-Za-z0-9 _/.-]*$"

_RAZORPAY_NOT_CONFIGURED = (
    "The payment gateway is not configured yet. Ask a Leadership user to add the Razorpay "
    "key id/secret in Settings → Payment Gateway and enable it."
)


def _require_razorpay_client(config) -> "razorpay.Client":
    if not config or not config.is_active or not config.key_id or not config.key_secret:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, _RAZORPAY_NOT_CONFIGURED)
    return razorpay.Client(auth=(config.key_id, config.key_secret))


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Location(_Strict):
    latitude:     float = Field(ge=6, le=38)
    longitude:    float = Field(ge=68, le=98)
    district:     Optional[str] = Field(None, min_length=1, max_length=120)
    taluka:       Optional[str] = Field(None, min_length=1, max_length=120)
    village:      Optional[str] = Field(None, min_length=1, max_length=120)
    surveyNumber: Optional[str] = Field(None, min_length=1, max_length=60)


class Area(_Strict):
    value: float = Field(gt=0, le=1000000)
    unit:  Literal["acre", "hectare", "guntha"]


class Farmer(_Strict):
    name:   Optional[str] = Field(None, min_length=1, max_length=160)
    mobile: Optional[str] = Field(None, pattern=r"^\d{10}$")


class Consent(_Strict):
    farmerConsent: Literal[True]
    capturedAt:    Optional[str] = None
    noticeVersion: Optional[str] = Field(None, min_length=1, max_length=40)


class SoilTestOrder(_Strict):
    """Same shape as MySoil's ReportRequest (camelCase), plus the Razorpay payment proof.
    Optional fields are omitted when empty."""
    partnerOrderId:   str = Field(min_length=1, max_length=64, pattern=_ORDER_ID_RE)
    paymentReference: Optional[str] = Field(None, min_length=1, max_length=64)
    language:         Literal["en", "hi", "mr"]
    location:         Location
    crop:             Optional[str] = Field(None, min_length=1, max_length=48)
    area:             Optional[Area] = None
    farmer:           Optional[Farmer] = None
    consent:          Consent

    # Razorpay payment proof — all three present together once Checkout succeeds,
    # verified server-side before the order is sent to MySoil.
    razorpayOrderId:   Optional[str] = Field(None, min_length=1, max_length=64)
    razorpayPaymentId: Optional[str] = Field(None, min_length=1, max_length=64)
    razorpaySignature: Optional[str] = Field(None, min_length=1, max_length=128)


@router.get("/config")
async def soil_test_config(
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    current_user: User = Depends(get_current_user),
):
    """What the form needs to show: the price of one soil test, set in Settings → API Configuration."""
    config = await service.get_config()
    amount = float(config.base_amount) if config and config.base_amount is not None else 100.0
    return {"amount": amount, "currency": "INR"}


@router.post("/payment/razorpay-order")
async def create_razorpay_order(
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    razorpay_service: RazorpayConfigService = Depends(get_razorpay_config_service),
    current_user: User = Depends(get_current_user),
):
    """Create a Razorpay order for one soil test, priced at the current base amount
    (Settings → API Configuration). Open to any role that can place a soil test —
    the gateway itself decides who is allowed to pay, not this app."""
    mysoil_config = await service.get_config()
    amount = float(mysoil_config.base_amount) if mysoil_config and mysoil_config.base_amount is not None else 100.0

    razorpay_config = await razorpay_service.get_config()
    client = _require_razorpay_client(razorpay_config)
    try:
        order = client.order.create({
            "amount": round(amount * 100),  # paise
            "currency": "INR",
            "payment_capture": 1,
        })
    except razorpay.errors.BadRequestError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Razorpay rejected the order request: {exc}")

    return {
        "razorpayOrderId": order["id"],
        "amount": amount,
        "currency": "INR",
        "keyId": razorpay_config.key_id,
    }


@router.post("/orders")
async def order_soil_test(
    body: SoilTestOrder,
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    razorpay_service: RazorpayConfigService = Depends(get_razorpay_config_service),
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_user: User = Depends(get_current_user),
):
    """Order a MySoil report (POST /reports) with the key saved in Settings → API Configuration.

    The MySoil key never leaves the server. Returns MySoil's HTTP status and JSON body as-is
    so the UI can tell accepted (200/202) from rejected (400/409/…).
    """
    config = await service.get_config()
    if not config or not config.is_active or not config.base_url or not config.api_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "MySoil API is not configured yet. Ask a Leadership/Admin user to add the Base URL and API key in Settings → API Configuration and enable it.")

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

    # Best-effort link to a real farmers row by mobile, so this order shows up if that
    # farmer later logs into the farmer portal — never blocks the order if no match.
    farmer_id = None
    if body.farmer and body.farmer.mobile:
        from app.services.farmer_service import FarmerRepository  # local: avoid a router-level import cycle
        matched = await FarmerRepository(soil_service.db).get_by_mobile(body.farmer.mobile)
        farmer_id = matched.id if matched else None

    # 1) Save first — the order exists in the list even if MySoil then errors, rejects or times out.
    row = await soil_service.begin_order(
        payload, _key_mode(config.api_key), current_user.id, config.base_amount, farmer_id=farmer_id, **razorpay_fields
    )

    # 2) Send it to MySoil and store the answer.
    return await _submit_to_mysoil(config, soil_service, row, payload)


async def _submit_to_mysoil(config, soil_service: SoilTestService, row: SoilTest, payload: dict) -> dict:
    """POST the order to MySoil, store MySoil's answer exactly as received (whatever it is) and return it."""
    url = f"{config.base_url.rstrip('/')}/reports"
    try:
        async with httpx.AsyncClient(timeout=_ORDER_TIMEOUT_SECONDS, follow_redirects=False) as client:
            resp = await client.post(url, json=payload, headers={"Authorization": f"Bearer {config.api_key}"})
    except httpx.HTTPError as exc:
        # Log the order id only — the payload carries farmer name / mobile.
        _log.warning("MySoil order %s got no answer: %s", row.partner_order_id, type(exc).__name__)
        await soil_service.apply_no_answer(row, f"{type(exc).__name__}: could not reach the MySoil service")
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "Could not reach the MySoil service. The order was saved — use Retry in the list.",
        )

    try:
        data = resp.json()
    except ValueError:
        data = None
    raw = None if data is not None else re.sub(r"\s+", " ", resp.text)[:500]

    try:
        row = await soil_service.apply_response(row, resp.status_code, data, raw)
    except Exception:  # never let a bookkeeping failure hide MySoil's answer from the user
        _log.exception("Could not store MySoil response for order %s", row.partner_order_id)

    return {
        "ok":          resp.status_code in (200, 202),
        "status_code": resp.status_code,
        "data":        data,
        "id":          row.id,
        "raw":         raw,
    }


@router.get("/orders/{order_id}/receipt")
async def get_soil_test_receipt(
    order_id: int,
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_user: User = Depends(get_current_user),
):
    """Everything the payment receipt / invoice needs for one order."""
    row = await soil_service.repo.get(order_id)
    if row is None or not soil_service.can_view(row, current_user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Soil test not found")
    if not row.report_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "A receipt is available once MySoil has accepted the order.")

    captured_by = await soil_service.get_user_with_role(row.created_by_user_id)
    created = row.created_at
    return {
        "id":            row.id,
        "receipt_no":    f"RCPT-{created.year}-{row.id:06d}" if created else f"RCPT-{row.id:06d}",
        "order_no":      row.partner_order_id,
        "report_id":     row.report_id,
        "order_status":  row.status,
        "mode":          row.mode,
        "issued_at":     created,
        "completed_at":  row.completed_at,
        "amount":        float(row.amount) if row.amount is not None else None,
        "currency":      "INR",
        "payment_reference": row.payment_reference,
        "razorpay_payment_id": row.razorpay_payment_id,
        "farmer":        {"name": row.farmer_name, "mobile": row.farmer_mobile},
        "location":      {
            "village": row.village, "taluka": row.taluka, "district": row.district, "survey_number": row.survey_number,
            "latitude": float(row.latitude), "longitude": float(row.longitude),
        },
        "area":          {"value": float(row.area_value), "unit": row.area_unit} if row.area_value is not None else None,
        "crop":          row.crop,
        "language":      row.language,
        "captured_by":   {
            "name": captured_by.name if captured_by else None,
            "employee_code": captured_by.employee_code if captured_by else None,
            "mobile": captured_by.mobile if captured_by else None,
            "role": (captured_by.role.display_name if captured_by and captured_by.role else None),
        },
    }


@router.post("/orders/{order_id}/share")
async def share_soil_test_report(
    order_id: int,
    whatsapp_service: WhatsappConfigService = Depends(get_whatsapp_config_service),
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_user: User = Depends(get_current_user),
):
    """Send the farmer a WhatsApp message with a link to view/download their completed report.

    Mints a fresh share token each time (the previous link, if any, stops working), so re-sharing
    is always safe. The WhatsApp key never leaves the server.

    When the WhatsApp Business API isn't configured (or active), the message is never sent —
    but the share link is still minted and returned as `link`, so staff can copy/send it through
    any other channel instead of being blocked outright.
    """
    row = await soil_service.repo.get(order_id)
    if row is None or not soil_service.can_view(row, current_user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Soil test not found")
    if row.status != "completed":
        raise HTTPException(status.HTTP_409_CONFLICT, "The report is available to share once the soil test is completed.")
    if not row.farmer_mobile:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This order has no farmer mobile number on file.")

    config = await whatsapp_service.get_config()
    configured = bool(config and config.is_active and config.phone_number_id and config.access_token)
    portal_base_url = (config.portal_base_url if config and config.portal_base_url else settings.cors_origins[0]).rstrip("/")

    row, token = await soil_service.start_share(row)
    link = f"{portal_base_url}/report/{token}"

    if not configured:
        return {
            "ok": False,
            "shared_at": None,
            "link": link,
            "error": "WhatsApp sharing isn't configured yet, so the message wasn't sent automatically — "
                     "copy the link below and send it to the farmer yourself.",
        }

    response = await send_report_link(config, row.farmer_mobile, row.farmer_name, link)
    row = await soil_service.apply_share_result(row, response)

    ok = is_success(response)
    error = response.get("error") if not ok else None
    if isinstance(error, dict):
        error = error.get("message") or error.get("error_user_msg") or "WhatsApp rejected the message."
    return {"ok": ok, "shared_at": row.report_shared_at, "link": link, "error": error}


@router.post("/orders/{order_id}/retry")
async def retry_soil_test(
    order_id: int,
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_user: User = Depends(get_current_user),
):
    """Re-send an order that never got an accepted answer (status error / pending) — same reference,
    same stored body, so MySoil treats it as the same request and never creates a second report."""
    row = await soil_service.repo.get(order_id)
    if row is None or not soil_service.can_view(row, current_user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Soil test not found")
    if row.report_id or row.status not in ("error", "pending") or not row.request_json:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order was already accepted by MySoil — nothing to retry.")

    config = await service.get_config()
    if not config or not config.is_active or not config.base_url or not config.api_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "MySoil API is not configured yet")
    return await _submit_to_mysoil(config, soil_service, row, row.request_json)


def _key_mode(api_key: str) -> Optional[str]:
    return "test" if api_key.startswith("msk_test_") else "live" if api_key.startswith("msk_live_") else None


def _row_out(row: SoilTest, ordered_by: Optional[str]) -> dict:
    return {
        "id":               row.id,
        "partner_order_id": row.partner_order_id,
        "report_id":        row.report_id,
        "status":           row.status,
        "mode":             row.mode,
        "language":         row.language,
        "crop":             row.crop,
        "farmer_name":      row.farmer_name,
        "farmer_mobile":    row.farmer_mobile,
        "district":         row.district,
        "taluka":           row.taluka,
        "village":          row.village,
        "ordered_by":       ordered_by,
        "amount":           float(row.amount) if row.amount is not None else None,
        "payment_reference": row.payment_reference,
        "report_shared_at": row.report_shared_at,
        "created_at":       row.created_at,
        "completed_at":     row.completed_at,
        "error_message":    _error_message(row) if row.status == "error" else None,
    }


def _error_message(row: SoilTest) -> str:
    """Short, human text for an order MySoil rejected or never answered."""
    resp = row.api_response if isinstance(row.api_response, dict) else {}
    err = resp.get("error")
    if isinstance(err, dict):  # MySoil's own error shape: {error: {code, message, details}}
        details = ", ".join(f"{d.get('field')}: {d.get('issue')}" for d in err.get("details", []) if isinstance(d, dict))
        msg = err.get("message") or err.get("code") or "Rejected by MySoil"
        return f"{msg} ({details})" if details else str(msg)
    if isinstance(err, str):
        return err
    return resp.get("raw") or (f"MySoil answered {row.api_http_status}" if row.api_http_status else "No answer from MySoil")


@router.get("/orders")
async def list_soil_tests(
    search: Optional[str] = Query(None, max_length=100),
    sort: Literal["created_at", "partner_order_id", "farmer_name", "location", "crop", "language", "ordered_by", "status"] = Query("created_at"),
    direction: Literal["asc", "desc"] = Query("desc", alias="dir"),
    params: PageParams = Depends(page_params),
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_user: User = Depends(get_current_user),
):
    """Soil tests the current user ordered (Leadership / Admin see everyone's). Newest first unless sorted."""
    rows, total = await soil_service.list_for_user(current_user, params, search, sort, direction)
    return {
        "items": [_row_out(r, name) for r, name in rows],
        "total": total,
        "page":  params.page,
        "limit": params.limit,
        "sort":  sort,
        "dir":   direction,
    }


@router.get("/orders/{order_id}/report")
async def get_soil_test_report(
    order_id: int,
    service: MysoilApiConfigService = Depends(get_mysoil_api_config_service),
    soil_service: SoilTestService = Depends(get_soil_test_service),
    current_user: User = Depends(get_current_user),
):
    """Return the stored MySoil report for a soil test, refreshing it from MySoil first
    if it was not completed yet. `report` is null while MySoil is still producing it."""
    row = await soil_service.repo.get(order_id)
    if row is None or not soil_service.can_view(row, current_user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Soil test not found")

    # Only a processing report can still change; a failed one restarts only when the order is re-sent.
    if row.status == "processing" and row.report_id:
        config = await service.get_config()
        if not config or not config.is_active or not config.base_url or not config.api_key:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "MySoil API is not configured yet")
        # MySoil is still generating the satellite report at this point in the normal
        # case — a slow response, timeout, or non-200 here just means "not ready yet",
        # not a real failure. Treat it the same as never having tried to refresh: stay
        # on the current (processing) status rather than surfacing a scary error for
        # something the user will fix by waiting and checking again.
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
    if row.status == "error":
        failure = {"code": "ORDER_ERROR", "message": _error_message(row), "retryable": True}
    return {
        "id":      row.id,
        "status":  row.status,
        "report":  row.report_json if row.status == "completed" else None,
        "failure": failure,
    }
