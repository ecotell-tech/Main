"""
whatsapp_service.py — Sends WhatsApp Business (Cloud API) template messages, using the
Settings -> WhatsApp Sharing config. Two message shapes are sent today:
  - send_report_link: soil test report link (2 body variables: farmer name, link)
  - send_otp:         farmer-portal login code (1 body variable: the code)

Meta requires an approved Message Template to message a customer who hasn't messaged
first (true for every farmer here) outside a 24h session window, so both always send a
`type: "template"` message — never free-form text.
"""

import logging

import httpx

from app.models.whatsapp_config import WhatsappConfig

_log = logging.getLogger(__name__)
_SEND_TIMEOUT_SECONDS = 15
_GRAPH_API_VERSION = "v21.0"


async def _send_template(config: WhatsappConfig, to_mobile: str, template_name: str, body_params: list[str]) -> dict:
    """POST a template message to the WhatsApp Cloud API. Returns Meta's JSON response
    as-is on success, or {"error": "..."} if the request could not be made at all —
    never raises, so the caller can always store *something* for troubleshooting."""
    url = f"https://graph.facebook.com/{_GRAPH_API_VERSION}/{config.phone_number_id}/messages"
    payload = {
        "messaging_product": "whatsapp",
        "to": f"91{to_mobile}",
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": config.template_language or "en"},
            "components": [{
                "type": "body",
                "parameters": [{"type": "text", "text": p} for p in body_params],
            }],
        },
    }
    try:
        async with httpx.AsyncClient(timeout=_SEND_TIMEOUT_SECONDS, follow_redirects=False) as client:
            resp = await client.post(url, json=payload, headers={"Authorization": f"Bearer {config.access_token}"})
    except httpx.HTTPError as exc:
        _log.warning("WhatsApp send failed (no answer): %s", type(exc).__name__)
        return {"error": f"{type(exc).__name__}: could not reach WhatsApp"}

    try:
        data = resp.json()
    except ValueError:
        data = {"error": f"WhatsApp answered {resp.status_code} with a non-JSON body"}

    if not resp.is_success:
        _log.warning("WhatsApp send rejected (%s): %s", resp.status_code, data)
    return data if isinstance(data, dict) else {"error": str(data)}


async def send_report_link(config: WhatsappConfig, to_mobile: str, farmer_name: str, link: str) -> dict:
    """Approved template must have exactly 2 body variables: {{1}} farmer name, {{2}} the report link."""
    return await _send_template(config, to_mobile, config.template_name, [farmer_name or "Farmer", link])


async def send_otp(config: WhatsappConfig, to_mobile: str, otp: str) -> dict:
    """Approved template must have exactly 1 body variable: {{1}} the OTP code."""
    return await _send_template(config, to_mobile, config.otp_template_name, [otp])


def is_success(response: dict) -> bool:
    """Meta's success shape has a top-level "messages" array; any other shape is a failure."""
    return isinstance(response, dict) and bool(response.get("messages")) and "error" not in response
