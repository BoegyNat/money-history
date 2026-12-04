from __future__ import annotations

from dataclasses import dataclass
import cv2
import numpy as np

# Bank of Thailand (BOT) 3-digit bank codes mapped to our AccountType
BOT_BANK_CODE_MAP: dict[str, str] = {
    "014": "SCB",    # Siam Commercial Bank
    "004": "KBANK",  # Kasikornbank
    "069": "DIME",   # Kiatnakin Phatra Bank (Dime!)
    "006": "OTHER",  # Krungthai Bank / PaoTang
    "002": "OTHER",  # Bangkok Bank
    "011": "OTHER",  # TMBThanachart (ttb)
    "025": "OTHER",  # Bank of Ayudhya (Krungsri)
    "030": "OTHER",  # Government Savings Bank (GSB)
    "034": "OTHER",  # BAAC
    "022": "OTHER",  # CIMB Thai
    "024": "OTHER",  # UOB
    "073": "OTHER",  # Land and Houses Bank
}

BOT_BANK_LABEL_MAP: dict[str, str] = {
    "014": "SCB",
    "004": "KBANK",
    "069": "DIME",
    "006": "PAOTANG",
    "002": "BBL",
    "011": "TTB",
    "025": "BAY",
    "030": "GSB",
}


@dataclass
class MiniQRResult:
    raw_qr: str
    sending_bank_code: str | None
    bank_account_type: str | None
    bank_label: str | None
    ref_id: str | None


def _parse_tlv(payload: str) -> dict[str, str]:
    tags: dict[str, str] = {}
    idx = 0
    n = len(payload)
    while idx + 4 <= n:
        tag = payload[idx : idx + 2]
        length_str = payload[idx + 2 : idx + 4]
        if not length_str.isdigit():
            break
        length = int(length_str)
        start = idx + 4
        end = start + length
        if end > n:
            break
        tags[tag] = payload[start:end]
        idx = end
    return tags


def parse_thai_slip_qr(qr_text: str) -> MiniQRResult | None:
    """Parse BOT EMVCo MiniQR payload for Thai bank transfer slips."""
    cleaned = qr_text.strip()
    if not cleaned:
        return None

    outer = _parse_tlv(cleaned)
    tag00 = outer.get("00")
    if not tag00:
        return None

    inner = _parse_tlv(tag00)
    sending_bank = inner.get("01")
    trans_ref = inner.get("02")

    if not trans_ref and not sending_bank:
        return None

    return MiniQRResult(
        raw_qr=cleaned,
        sending_bank_code=sending_bank,
        bank_account_type=BOT_BANK_CODE_MAP.get(sending_bank or ""),
        bank_label=BOT_BANK_LABEL_MAP.get(sending_bank or ""),
        ref_id=trans_ref.strip() if trans_ref else None,
    )


def decode_slip_miniqr(bgr_image: np.ndarray) -> MiniQRResult | None:
    """
    Attempt to locate and decode the BOT MiniQR on a Thai bank slip entirely in memory.
    Tries full image, bottom half, and bottom-right quadrant with grayscale enhancement.
    """
    if bgr_image is None or bgr_image.size == 0:
        return None

    detector = cv2.QRCodeDetector()
    h, w = bgr_image.shape[:2]

    candidates = [
        bgr_image,
        bgr_image[int(h * 0.45) :, :],
        bgr_image[int(h * 0.50) :, int(w * 0.40) :],
        bgr_image[int(h * 0.50) :, : int(w * 0.60)],
    ]

    for roi in candidates:
        if roi.size == 0:
            continue
        text, _, _ = detector.detectAndDecode(roi)
        if text:
            parsed = parse_thai_slip_qr(text)
            if parsed:
                return parsed

        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        text, _, _ = detector.detectAndDecode(thresh)
        if text:
            parsed = parse_thai_slip_qr(text)
            if parsed:
                return parsed

    return None
