import hmac
import os
import threading
from io import BytesIO

from deepface import DeepFace
from deepface.modules.exceptions import SpoofDetected
from dotenv import load_dotenv
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool


load_dotenv()

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 12_000_000
MODEL_LOCK = threading.Lock()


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


app = FastAPI(title="FaceAttend Face Verification Worker", version="1.0.0")


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/verify")
async def verify(
    enrollment_image: UploadFile = File(...),
    capture_image: UploadFile = File(...),
    authorization: str | None = Header(default=None),
):
    expected_token = os.getenv("FACE_VERIFICATION_TOKEN", "")
    scheme, _, supplied_token = authorization.partition(" ") if authorization else ("", "", "")
    if not expected_token:
        raise HTTPException(status_code=503, detail="The face verification worker is not configured.")
    if scheme.lower() != "bearer" or not hmac.compare_digest(
        supplied_token.encode("utf-8"),
        expected_token.encode("utf-8"),
    ):
        raise HTTPException(status_code=401, detail="The face verification worker request is unauthorized.")

    images = []
    for image, label in (
        (enrollment_image, "The enrollment photo"),
        (capture_image, "The captured image"),
    ):
        if image.content_type and not image.content_type.startswith("image/"):
            raise HTTPException(status_code=415, detail=f"{label} must be an image.")
        data = await image.read(MAX_IMAGE_BYTES + 1)
        if not data:
            raise HTTPException(status_code=400, detail=f"{label} is empty.")
        if len(data) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail=f"{label} must be 5 MB or smaller.")
        validate_image(data, label)
        images.append(data)

    try:
        matched = await run_in_threadpool(verify_face, images[0], images[1])
    except SpoofDetected as error:
        raise HTTPException(
            status_code=422,
            detail="The image anti-spoof check did not pass. Try again with a live camera capture.",
        ) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=f"Could not verify the capture: {error}") from error

    return {"verified": matched}
