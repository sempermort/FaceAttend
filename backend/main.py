import os
import threading
from datetime import datetime, timezone
from io import BytesIO
from urllib.parse import quote
from uuid import UUID

import httpx
from PIL import Image, UnidentifiedImageError
from deepface import DeepFace
from deepface.modules.exceptions import SpoofDetected
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from starlette.concurrency import run_in_threadpool


MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 12_000_000
MODEL_LOCK = threading.Lock()
BEARER = HTTPBearer(auto_error=False)


def settings():
    values = {
        "url": os.getenv("SUPABASE_URL", "").rstrip("/"),
        "anon_key": os.getenv("SUPABASE_ANON_KEY", ""),
        "service_role_key": os.getenv("SUPABASE_SERVICE_ROLE_KEY", ""),
    }
    if not all(values.values()):
        raise HTTPException(
            status_code=503,
            detail="The verification service is missing its Supabase environment configuration.",
        )
    return values


def service_headers(config):
    return {
        "apikey": config["service_role_key"],
        "Authorization": f'Bearer {config["service_role_key"]}',
        "Content-Type": "application/json",
    }


def validate_image(data, label):
    try:
        with Image.open(BytesIO(data)) as decoded:
            if decoded.format not in {"JPEG", "PNG"}:
                raise HTTPException(status_code=415, detail=f"{label} must be a JPEG or PNG image.")
            if decoded.width * decoded.height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail=f"{label} dimensions are too large.")
            decoded.verify()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(status_code=415, detail=f"{label} is not a valid image.") from error


async def authenticated_user(
    credentials: HTTPAuthorizationCredentials = Depends(BEARER),
):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Sign in to verify attendance.")
    config = settings()
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(
                f'{config["url"]}/auth/v1/user',
                headers={
                    "apikey": config["anon_key"],
                    "Authorization": f"Bearer {credentials.credentials}",
                },
            )
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail="Could not validate your Supabase session.",
        ) from error
    if response.status_code != 200:
        raise HTTPException(status_code=401, detail="Your session is invalid or expired.")
    try:
        return UUID(response.json()["id"])
    except (KeyError, TypeError, ValueError) as error:
        raise HTTPException(status_code=401, detail="Supabase returned an invalid user session.") from error


def verify_face(enrollment_image, capture_image):
    detector = os.getenv("DEEPFACE_DETECTOR", "opencv")
    model = os.getenv("DEEPFACE_MODEL", "ArcFace")
    with MODEL_LOCK:
        enrollment_faces = DeepFace.extract_faces(
            img_path=BytesIO(enrollment_image),
            detector_backend=detector,
            enforce_detection=True,
            anti_spoofing=False,
        )
        if len(enrollment_faces) != 1:
            raise ValueError("The enrollment photo must show exactly one face.")
        faces = DeepFace.extract_faces(
            img_path=BytesIO(capture_image),
            detector_backend=detector,
            enforce_detection=True,
            anti_spoofing=True,
        )
        if len(faces) != 1:
            raise ValueError("Capture exactly one face.")
        if not bool(faces[0].get("is_real", False)):
            raise SpoofDetected("The captured face did not pass the anti-spoof check.")
        result = DeepFace.verify(
            img1_path=BytesIO(enrollment_image),
            img2_path=BytesIO(capture_image),
            model_name=model,
            detector_backend=detector,
            enforce_detection=True,
            anti_spoofing=False,
        )
    return bool(result["verified"])


async def supabase_get(client, config, endpoint, params=None):
    try:
        response = await client.get(
            f'{config["url"]}/rest/v1/{endpoint}',
            params=params,
            headers=service_headers(config),
        )
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Could not read the attendance records.") from error
    if response.status_code >= 500:
        raise HTTPException(status_code=502, detail="Supabase could not read the attendance records.")
    return response


app = FastAPI(title="FaceAttend DeepFace Verification API", version="1.0.0")
allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:8000,http://127.0.0.1:8000",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["POST", "GET"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/attendance/verify")
async def verify_attendance(
    employee_id: UUID = Form(...),
    image: UploadFile = File(...),
    user_id: UUID = Depends(authenticated_user),
):
    if image.content_type and not image.content_type.startswith("image/"):
        raise HTTPException(status_code=415, detail="Upload a camera image.")
    capture = await image.read(MAX_IMAGE_BYTES + 1)
    if not capture:
        raise HTTPException(status_code=400, detail="The captured image is empty.")
    if len(capture) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="The captured image must be 5 MB or smaller.")
    validate_image(capture, "The captured image")

    config = settings()
    headers = service_headers(config)
    async with httpx.AsyncClient(timeout=30) as client:
        person_response = await supabase_get(
            client,
            config,
            "people",
            {
                "select": "id,active,face_enrolled,face_enrollment_path",
                "id": f"eq.{employee_id}",
                "limit": "1",
            },
        )
        if person_response.status_code != 200:
            raise HTTPException(status_code=502, detail="Could not load the selected employee.")
        people = person_response.json()
        if not people:
            raise HTTPException(status_code=404, detail="The selected employee was not found.")
        person = people[0]
        if not person["active"]:
            raise HTTPException(status_code=409, detail="This employee is inactive.")
        if not person["face_enrolled"] or not person["face_enrollment_path"]:
            raise HTTPException(status_code=409, detail="This employee has no enrollment photo.")

        encoded_path = quote(person["face_enrollment_path"], safe="/")
        try:
            photo_response = await client.get(
                f'{config["url"]}/storage/v1/object/face-enrollment/{encoded_path}',
                headers=headers,
            )
        except httpx.HTTPError as error:
            raise HTTPException(status_code=502, detail="Could not load the enrollment photo.") from error
        if photo_response.status_code != 200:
            raise HTTPException(status_code=502, detail="Could not load the enrollment photo.")
        validate_image(photo_response.content, "The enrollment photo")

        try:
            matched = await run_in_threadpool(
                verify_face,
                photo_response.content,
                capture,
            )
        except SpoofDetected as error:
            raise HTTPException(
                status_code=422,
                detail="The image anti-spoof check did not pass. Try again with a live camera capture.",
            ) from error
        except ValueError as error:
            raise HTTPException(
                status_code=422,
                detail=f"Could not verify the capture: {error}",
            ) from error

        if not matched:
            raise HTTPException(status_code=401, detail="The face did not match the selected employee.")

        now = datetime.now(timezone.utc)
        attendance_response = await client.post(
            f'{config["url"]}/rest/v1/attendance',
            headers={
                **headers,
                "Prefer": "return=representation",
            },
            json={
                "person_id": str(employee_id),
                "recorded_by": str(user_id),
                "attendance_date": now.date().isoformat(),
                "check_in": now.isoformat(),
                "verification_method": "face",
            },
        )
    if attendance_response.status_code == 409:
        raise HTTPException(status_code=409, detail="Attendance has already been recorded for this employee today.")
    if attendance_response.status_code not in (200, 201):
        raise HTTPException(status_code=502, detail="Face matched, but Supabase could not record attendance.")
    return {
        "verified": True,
        "message": "Face verified and attendance recorded.",
    }
