"""
whatsapp_service.py — Sends the soil test report link to a farmer via the WhatsApp
Business (Cloud API), using the Settings -> WhatsApp Sharing config.

Meta requires an approved Message Template to message a customer who hasn't
messaged first (true for every farmer here) outside a 24h session window, so
this always sends a `type: "template"` message. The approved template must
have exactly 2 body variables: {{1}} farmer name, {{2}} the report link.
"""

import logging

import httpx

from app.models.whatsapp_config import WhatsappConfig

_log = logging.getLogger(__name__)
_SEND_TIMEOUT_SECONDS = 15
_GRAPH_API_VERSION = "v21.0"


async def send_report_link(config: WhatsappConfig, to_mobile: str, farmer_name: str, link: str) -> dict:
    """POST a template message to the WhatsApp Cloud API. Returns Meta's JSON response
    as-is on success, or {"error": "..."} if the request could not be made at all —
    never raises, so the caller can always store *something* for troubleshooting."""
    url = f"https://graph.facebook.com/{_GRAPH_API_VERSION}/{config.phone_number_id}/messages"
    payload = {
        "messaging_product": "whatsapp",
        "to": f"91{to_mobile}",
        "type": "template",
        "template": {
            "name": config.template_name,
            "language": {"code": config.template_language or "en"},
            "components": [{
                "type": "body",
                "parameters": [
                    {"type": "text", "text": farmer_name or "Farmer"},
                    {"type": "text", "text": link},
                ],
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


def is_success(response: dict) -> bool:
    """Meta's success shape has a top-level "messages" array; any other shape is a failure."""
    return isinstance(response, dict) and bool(response.get("messages")) and "error" not in response
