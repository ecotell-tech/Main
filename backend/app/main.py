from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from sqlalchemy import text

from app.config import settings
from app.database import engine, Base
from app.routers import (
    auth, farmers, visits, dashboard, reports, admin, geography, plans, master,
    form_config, sms_gateway_config, territory, system_backup, notification_preference,
    mysoil_api_config, soil_test, razorpay_config, whatsapp_config, public_soil_test,
    farmer_auth, farmer_portal,
)

# Ensure base upload directory exists at startup.
# Subfolders (farmer_photos/{date}/{rep_id}/) are created dynamically per upload.
UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


_CREATE_FARMER_PHOTOS = text("""
    CREATE TABLE IF NOT EXISTS farmer_photos (
        id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        farmer_id  BIGINT UNSIGNED NOT NULL,
        photo_type VARCHAR(50)     NOT NULL,
        file_path  VARCHAR(500)    NOT NULL,
        caption    VARCHAR(255)        NULL,
        created_at TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_farmer_photos_farmer_id (farmer_id),
        CONSTRAINT fk_fp_farmer
            FOREIGN KEY (farmer_id) REFERENCES farmers(id) ON DELETE CASCADE
    ) ENGINE=InnoDB COMMENT='Up to 5 farm photos per farmer (one per slot type)'
""")

# ADD COLUMN silently fails if the column already exists (MySQL error 1060).
_ADD_IS_DRAFT = text(
    "ALTER TABLE farmers "
    "ADD COLUMN is_draft TINYINT(1) NOT NULL DEFAULT 0 "
    "COMMENT '1 during step-by-step wizard; set to 0 on final submit'"
)

_ADD_REVIEW_STATUS = text(
    "ALTER TABLE farmers "
    "ADD COLUMN review_status ENUM('pending_review','approved','rejected') "
    "NOT NULL DEFAULT 'pending_review'"
)

_ADD_REJECTION_REASON = text(
    "ALTER TABLE farmers ADD COLUMN rejection_reason VARCHAR(500) NULL"
)

_ADD_REJECTED_BY = text(
    "ALTER TABLE farmers ADD COLUMN rejected_by_user_id BIGINT NULL"
)

# Migration 006 — manager_user_id self-ref FK on users (required for auth)
_ADD_MANAGER_USER_ID = text(
    "ALTER TABLE users "
    "ADD COLUMN manager_user_id BIGINT UNSIGNED NULL "
    "COMMENT 'The managing user (manager/supervisor) this account reports to'"
)

# Migration 002 — postal PIN code per village
_ADD_VILLAGE_PINCODE = text(
    "ALTER TABLE villages "
    "ADD COLUMN pin_code VARCHAR(10) NULL COMMENT 'Postal PIN code for this village'"
)
_ADD_VILLAGE_PINCODE_INDEX = text(
    "ALTER TABLE villages ADD INDEX idx_villages_pin_code (pin_code)"
)

# Migration 011 — SMS gateway config (single global row)
_CREATE_SMS_GATEWAY_CONFIGS = text("""
    CREATE TABLE IF NOT EXISTS sms_gateway_configs (
        id                  BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
        provider_name       VARCHAR(100)     NOT NULL  DEFAULT '',
        is_active           TINYINT(1)       NOT NULL  DEFAULT 0,
        http_method         VARCHAR(10)      NOT NULL  DEFAULT 'POST',
        request_url         VARCHAR(500)     NOT NULL  DEFAULT '',
        headers_json        JSON                 NULL,
        body_template       TEXT                 NULL,
        sender_id           VARCHAR(30)          NULL,
        api_key             VARCHAR(255)         NULL,
        api_secret          VARCHAR(255)         NULL,
        updated_by_user_id  BIGINT UNSIGNED      NULL,
        created_at          TIMESTAMP        NOT NULL  DEFAULT CURRENT_TIMESTAMP,
        updated_at          TIMESTAMP        NOT NULL  DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        CONSTRAINT fk_sgc_updated_by
            FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
""")

# Migration 016 — MySoil Partner API config (single global row)
_CREATE_MYSOIL_API_CONFIGS = text("""
    CREATE TABLE IF NOT EXISTS mysoil_api_configs (
        id                  BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
        base_url            VARCHAR(500)     NOT NULL  DEFAULT '',
        is_active           TINYINT(1)       NOT NULL  DEFAULT 0,
        base_amount         DECIMAL(10,2)    NOT NULL  DEFAULT 100.00,
        api_key             VARCHAR(255)         NULL,
        updated_by_user_id  BIGINT UNSIGNED      NULL,
        created_at          TIMESTAMP        NOT NULL  DEFAULT CURRENT_TIMESTAMP,
        updated_at          TIMESTAMP        NOT NULL  DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        CONSTRAINT fk_mac_updated_by
            FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
""")

# Migration 017 — My Soil Test orders
_CREATE_SOIL_TESTS = text("""
    CREATE TABLE IF NOT EXISTS soil_tests (
        id                  BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
        partner_order_id    VARCHAR(64)      NOT NULL,
        report_id           VARCHAR(36)          NULL,
        status              VARCHAR(20)      NOT NULL  DEFAULT 'processing',
        mode                VARCHAR(10)          NULL,
        language            VARCHAR(2)       NOT NULL  DEFAULT 'en',
        crop                VARCHAR(48)          NULL,
        farmer_name         VARCHAR(160)         NULL,
        farmer_mobile       VARCHAR(10)          NULL,
        district            VARCHAR(120)         NULL,
        taluka              VARCHAR(120)         NULL,
        village             VARCHAR(120)         NULL,
        survey_number       VARCHAR(60)          NULL,
        latitude            DECIMAL(11,8)    NOT NULL,
        longitude           DECIMAL(11,8)    NOT NULL,
        area_value          DECIMAL(14,3)        NULL,
        area_unit           VARCHAR(10)          NULL,
        payment_reference   VARCHAR(64)          NULL,
        amount              DECIMAL(10,2)        NULL,
        report_json         JSON                 NULL,
        request_json        JSON                 NULL,
        api_http_status     SMALLINT             NULL,
        api_response        JSON                 NULL,
        created_by_user_id  BIGINT UNSIGNED      NULL,
        completed_at        DATETIME             NULL,
        created_at          DATETIME         NOT NULL  DEFAULT CURRENT_TIMESTAMP,
        updated_at          DATETIME         NOT NULL  DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_soil_tests_partner_order_id (partner_order_id),
        KEY ix_soil_tests_created_by (created_by_user_id),
        KEY ix_soil_tests_created_at (created_at),
        CONSTRAINT fk_soil_tests_created_by
            FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
""")

# Migration 018 — soil_tests: exact request + MySoil's last answer (ADD COLUMN fails harmlessly if present)
_ADD_SOIL_REQUEST_JSON = text("ALTER TABLE soil_tests ADD COLUMN request_json JSON NULL")
_ADD_SOIL_API_STATUS   = text("ALTER TABLE soil_tests ADD COLUMN api_http_status SMALLINT NULL")
_ADD_SOIL_API_RESPONSE = text("ALTER TABLE soil_tests ADD COLUMN api_response JSON NULL")

# Migration 019 — price of one soil test (INR), editable in Settings → API Configuration
_ADD_MYSOIL_BASE_AMOUNT = text(
    "ALTER TABLE mysoil_api_configs ADD COLUMN base_amount DECIMAL(10,2) NOT NULL DEFAULT 100.00"
)

# Migration 020 — amount charged per soil test order (snapshot of the base amount)
_ADD_SOIL_AMOUNT = text("ALTER TABLE soil_tests ADD COLUMN amount DECIMAL(10,2) NULL")

# Migration 021 — Razorpay payment gateway config (single global row) + soil_tests payment proof columns
_CREATE_RAZORPAY_CONFIGS = text("""
    CREATE TABLE IF NOT EXISTS razorpay_configs (
        id                  BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
        key_id              VARCHAR(255)     NOT NULL  DEFAULT '',
        is_active           TINYINT(1)       NOT NULL  DEFAULT 0,
        key_secret          VARCHAR(255)         NULL,
        updated_by_user_id  BIGINT UNSIGNED      NULL,
        created_at          TIMESTAMP        NOT NULL  DEFAULT CURRENT_TIMESTAMP,
        updated_at          TIMESTAMP        NOT NULL  DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        CONSTRAINT fk_rzpc_updated_by
            FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
""")
_ADD_SOIL_RAZORPAY_ORDER_ID   = text("ALTER TABLE soil_tests ADD COLUMN razorpay_order_id VARCHAR(64) NULL")
_ADD_SOIL_RAZORPAY_PAYMENT_ID = text("ALTER TABLE soil_tests ADD COLUMN razorpay_payment_id VARCHAR(64) NULL")
_ADD_SOIL_RAZORPAY_SIGNATURE  = text("ALTER TABLE soil_tests ADD COLUMN razorpay_signature VARCHAR(128) NULL")

# Migration 022 — WhatsApp Business API config (single global row) + soil_tests report-share columns
_CREATE_WHATSAPP_CONFIGS = text("""
    CREATE TABLE IF NOT EXISTS whatsapp_configs (
        id                  BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
        phone_number_id     VARCHAR(64)      NOT NULL  DEFAULT '',
        template_name       VARCHAR(120)     NOT NULL  DEFAULT '',
        template_language   VARCHAR(10)      NOT NULL  DEFAULT 'en',
        portal_base_url     VARCHAR(500)     NOT NULL  DEFAULT '',
        is_active           TINYINT(1)       NOT NULL  DEFAULT 0,
        access_token        VARCHAR(500)         NULL,
        updated_by_user_id  BIGINT UNSIGNED      NULL,
        created_at          TIMESTAMP        NOT NULL  DEFAULT CURRENT_TIMESTAMP,
        updated_at          TIMESTAMP        NOT NULL  DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        CONSTRAINT fk_wac_updated_by
            FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
""")
_ADD_SOIL_SHARE_TOKEN          = text("ALTER TABLE soil_tests ADD COLUMN report_share_token VARCHAR(64) NULL")
_ADD_SOIL_SHARE_TOKEN_UNIQUE   = text("ALTER TABLE soil_tests ADD UNIQUE KEY uq_soil_tests_report_share_token (report_share_token)")
_ADD_SOIL_SHARE_TOKEN_EXPIRES  = text("ALTER TABLE soil_tests ADD COLUMN report_share_token_expires_at DATETIME NULL")
_ADD_SOIL_SHARED_AT            = text("ALTER TABLE soil_tests ADD COLUMN report_shared_at DATETIME NULL")
_ADD_SOIL_SHARE_STATUS         = text("ALTER TABLE soil_tests ADD COLUMN report_share_status JSON NULL")

# Migration 023 — farmers list indexes (is_draft+created_at filter/sort, review_status filter)
_ADD_FARMERS_IS_DRAFT_CREATED_INDEX = text(
    "ALTER TABLE farmers ADD INDEX idx_farmers_is_draft_created (is_draft, created_at)"
)
_ADD_FARMERS_REVIEW_STATUS_INDEX = text(
    "ALTER TABLE farmers ADD INDEX idx_farmers_review_status (review_status)"
)

# Migration 024 — farmer self-service portal: soil_tests.farmer_id link + WhatsApp OTP template
_ADD_SOIL_FARMER_ID = text(
    "ALTER TABLE soil_tests ADD COLUMN farmer_id BIGINT UNSIGNED NULL, "
    "ADD CONSTRAINT fk_soil_tests_farmer FOREIGN KEY (farmer_id) REFERENCES farmers(id) ON DELETE SET NULL, "
    "ADD INDEX idx_soil_tests_farmer_id (farmer_id)"
)
_BACKFILL_SOIL_FARMER_ID = text(
    "UPDATE soil_tests st JOIN farmers f ON st.farmer_mobile = f.mobile "
    "SET st.farmer_id = f.id WHERE st.farmer_id IS NULL AND st.farmer_mobile IS NOT NULL"
)
_ADD_WHATSAPP_OTP_TEMPLATE = text(
    "ALTER TABLE whatsapp_configs ADD COLUMN otp_template_name VARCHAR(120) NOT NULL DEFAULT ''"
)

# Migration 012 — Crop Master activate/deactivate
_ADD_CROP_IS_ACTIVE = text(
    "ALTER TABLE crops ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1"
)

# Migration 013 — encrypted farmer PII columns
_ADD_AADHAAR_ENCRYPTED = text(
    "ALTER TABLE farmers ADD COLUMN aadhaar_encrypted TEXT NULL"
)
_ADD_BANK_ACCOUNT_ENCRYPTED = text(
    "ALTER TABLE farmers ADD COLUMN bank_account_encrypted TEXT NULL"
)

# Migration 005 — custom_fields JSON column on farmers
_ADD_CUSTOM_FIELDS = text(
    "ALTER TABLE farmers "
    "ADD COLUMN custom_fields JSON NULL "
    "COMMENT 'Extended field values — stored schema-free as key→value JSON'"
)

# Migration 007 — per-manager form configuration table
_CREATE_FORM_TEMPLATES = text("""
    CREATE TABLE IF NOT EXISTS form_templates (
        id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        manager_user_id       BIGINT UNSIGNED NOT NULL DEFAULT 0,
        configured_by_name    VARCHAR(120)    NOT NULL DEFAULT '',
        configured_by_user_id BIGINT UNSIGNED NULL,
        dropdowns             JSON            NULL,
        extended_fields       JSON            NULL,
        steps                 JSON            NULL,
        module_access         JSON            NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_form_templates_manager (manager_user_id),
        KEY ix_form_templates_manager_user_id (manager_user_id)
    ) ENGINE=InnoDB
""")

# Migration 014 — territory / district free-text columns on users table
_ADD_USER_TERRITORY = text(
    "ALTER TABLE users ADD COLUMN territory VARCHAR(120) NULL"
)
_ADD_USER_DISTRICT = text(
    "ALTER TABLE users ADD COLUMN district VARCHAR(80) NULL"
)

# Migration 014 — territory selection config column on form_templates
_ADD_TERRITORY_COLUMN = text(
    "ALTER TABLE form_templates "
    "ADD COLUMN territory JSON NULL "
    "COMMENT 'State/district/taluka/village IDs selected by this team lead'"
)

# Migration 015 — track manual vs bulk-import registration source
_ADD_REGISTRATION_SOURCE = text(
    "ALTER TABLE farmers "
    "ADD COLUMN registration_source ENUM('manual','bulk_import') "
    "NOT NULL DEFAULT 'manual' "
    "COMMENT 'How this record was created — set by the server, never client-provided'"
)

# MODIFY COLUMN (not ADD) — always succeeds, so this is safe to re-run every
# boot rather than needing the duplicate-column try/except dance above.
_ALTER_FARMERS_MOBILE_NULLABLE = text(
    "ALTER TABLE farmers MODIFY COLUMN mobile VARCHAR(15) NULL"
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    import logging
    _log = logging.getLogger(__name__)

    # Best-effort schema patches — non-fatal if DB isn't ready at boot time.
    # Running 'alembic upgrade head' is the canonical fix; these are fallbacks
    # for databases that predate the current schema.sql / migration chain.
    for stmt, label in [
        (_CREATE_FARMER_PHOTOS,        "farmer_photos table"),
        (_ADD_VILLAGE_PINCODE,         "villages.pin_code column"),
        (_ADD_VILLAGE_PINCODE_INDEX,   "villages.pin_code index"),
        (_ADD_MANAGER_USER_ID,         "users.manager_user_id column"),
        (_ADD_IS_DRAFT,                "farmers.is_draft column"),
        (_ADD_REVIEW_STATUS,           "farmers.review_status column"),
        (_ADD_REJECTION_REASON,        "farmers.rejection_reason column"),
        (_ADD_REJECTED_BY,             "farmers.rejected_by_user_id column"),
        (_ADD_CUSTOM_FIELDS,           "farmers.custom_fields column"),
        (_CREATE_FORM_TEMPLATES,       "form_templates table"),
        (_ADD_TERRITORY_COLUMN,        "form_templates.territory column"),
        (_ADD_USER_TERRITORY,          "users.territory column"),
        (_ADD_USER_DISTRICT,           "users.district column"),
        (_CREATE_SMS_GATEWAY_CONFIGS,  "sms_gateway_configs table"),
        (_CREATE_MYSOIL_API_CONFIGS,   "mysoil_api_configs table"),
        (_CREATE_SOIL_TESTS,           "soil_tests table"),
        (_ADD_SOIL_REQUEST_JSON,       "soil_tests.request_json column"),
        (_ADD_SOIL_API_STATUS,         "soil_tests.api_http_status column"),
        (_ADD_SOIL_API_RESPONSE,       "soil_tests.api_response column"),
        (_ADD_MYSOIL_BASE_AMOUNT,      "mysoil_api_configs.base_amount column"),
        (_ADD_SOIL_AMOUNT,             "soil_tests.amount column"),
        (_CREATE_RAZORPAY_CONFIGS,     "razorpay_configs table"),
        (_ADD_SOIL_RAZORPAY_ORDER_ID,   "soil_tests.razorpay_order_id column"),
        (_ADD_SOIL_RAZORPAY_PAYMENT_ID, "soil_tests.razorpay_payment_id column"),
        (_ADD_SOIL_RAZORPAY_SIGNATURE,  "soil_tests.razorpay_signature column"),
        (_CREATE_WHATSAPP_CONFIGS,      "whatsapp_configs table"),
        (_ADD_SOIL_SHARE_TOKEN,         "soil_tests.report_share_token column"),
        (_ADD_SOIL_SHARE_TOKEN_UNIQUE,  "soil_tests.report_share_token unique index"),
        (_ADD_SOIL_SHARE_TOKEN_EXPIRES, "soil_tests.report_share_token_expires_at column"),
        (_ADD_SOIL_SHARED_AT,           "soil_tests.report_shared_at column"),
        (_ADD_SOIL_SHARE_STATUS,        "soil_tests.report_share_status column"),
        (_ADD_FARMERS_IS_DRAFT_CREATED_INDEX, "farmers.idx_farmers_is_draft_created index"),
        (_ADD_FARMERS_REVIEW_STATUS_INDEX,    "farmers.idx_farmers_review_status index"),
        (_ADD_SOIL_FARMER_ID,          "soil_tests.farmer_id column"),
        (_BACKFILL_SOIL_FARMER_ID,     "soil_tests.farmer_id backfill by mobile"),
        (_ADD_WHATSAPP_OTP_TEMPLATE,   "whatsapp_configs.otp_template_name column"),
        (_ADD_CROP_IS_ACTIVE,          "crops.is_active column"),
        (_ADD_AADHAAR_ENCRYPTED,       "farmers.aadhaar_encrypted column"),
        (_ADD_BANK_ACCOUNT_ENCRYPTED,  "farmers.bank_account_encrypted column"),
        (_ADD_REGISTRATION_SOURCE,     "farmers.registration_source column"),
        (_ALTER_FARMERS_MOBILE_NULLABLE, "farmers.mobile nullable"),
    ]:
        try:
            async with engine.begin() as conn:
                await conn.execute(stmt)
        except Exception as exc:
            _log.warning("Auto-migration skipped for %s (%s). Run 'alembic upgrade head'.", label, exc)

    yield
    await engine.dispose()


app = FastAPI(
    title="ProfitPortal API",
    description="Pruthashakti Kisan Kalyan Mission — Backend API",
    version="1.0.0",
    lifespan=lifespan,
)

# ── CORS ──────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Global exception handlers ─────────────────────────────────

@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    """Return a cleaner 422 body — first error message as the detail string."""
    errors = exc.errors()
    first = errors[0] if errors else {}
    field  = " → ".join(str(loc) for loc in first.get("loc", []))
    detail = f"{field}: {first.get('msg', 'Validation error')}" if field else str(first.get("msg"))
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": detail, "errors": errors},
    )


@app.exception_handler(404)
async def not_found_handler(request: Request, exc):
    return JSONResponse(
        status_code=status.HTTP_404_NOT_FOUND,
        content={"detail": "The requested resource was not found"},
    )


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception):
    """
    Catch-all: ensures ANY unhandled exception returns a JSON 500 instead of
    silently closing the ASGI transport.  Without this, SQLAlchemy/DB errors
    that escape FastAPI's normal handlers close the connection before the HTTP
    response headers are written — the browser then sees "Failed to fetch".
    """
    import logging
    logging.getLogger(__name__).error(
        "Unhandled exception on %s %s: %s", request.method, request.url.path, exc,
        exc_info=True,
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": f"Internal server error: {type(exc).__name__}"},
    )


# ── Routers ───────────────────────────────────────────────────
app.include_router(auth.router,       prefix="/auth",       tags=["Auth"])
app.include_router(farmers.router,    prefix="/farmers",    tags=["Farmers"])
app.include_router(visits.router,     prefix="/visits",     tags=["Visits"])
app.include_router(plans.router,      prefix="/plans",      tags=["Plans"])
app.include_router(dashboard.router,  prefix="/dashboard",  tags=["Dashboard"])
app.include_router(reports.router,    prefix="/reports",    tags=["Reports"])
app.include_router(admin.router,      prefix="/admin",      tags=["Admin"])
app.include_router(geography.router,  prefix="/geography",  tags=["Geography"])
app.include_router(master.router,      prefix="/master",      tags=["Master"])
app.include_router(form_config.router, prefix="/form-config", tags=["Form Config"])
app.include_router(sms_gateway_config.router, prefix="/settings/sms-gateway", tags=["Settings"])
app.include_router(soil_test.router, prefix="/soil-test", tags=["Soil Test"])
app.include_router(mysoil_api_config.router, prefix="/settings/mysoil-api", tags=["Settings"])
app.include_router(razorpay_config.router, prefix="/settings/razorpay-config", tags=["Settings"])
app.include_router(whatsapp_config.router, prefix="/settings/whatsapp-config", tags=["Settings"])
app.include_router(public_soil_test.router, prefix="/public", tags=["Public"])
app.include_router(farmer_auth.router, prefix="/farmer-auth", tags=["Farmer Portal"])
app.include_router(farmer_portal.router, prefix="/farmer-portal", tags=["Farmer Portal"])
app.include_router(territory.router, prefix="/territory-assignments", tags=["Territory"])
app.include_router(system_backup.router, prefix="/admin/backups", tags=["Admin"])
app.include_router(notification_preference.router, prefix="/settings/notifications", tags=["Settings"])


@app.get("/health", tags=["Health"])
async def health():
    return {"status": "ok", "service": "ProfitPortal API"}


# Serve uploaded files — must be mounted after routes so /uploads/* doesn't collide
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
