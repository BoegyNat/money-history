from __future__ import annotations

import re
from dataclasses import dataclass, asdict
from typing import Any, Callable
import numpy as np

from .qr_decoder import MiniQRResult

# Thai month mapping including frequent OCR confusions on stylized bank fonts
THAI_MONTHS: dict[str, int] = {
    "ม.ค.": 1, "ม.ค": 1, "มค": 1, "มกราคม": 1,
    "ก.พ.": 2, "ก.พ": 2, "กพ": 2, "ก.w.": 2, "ก.W.": 2, "กุมภาพันธ์": 2,
    "มี.ค.": 3, "มี.ค": 3, "มีค": 3, "มีนาคม": 3,
    "เม.ย.": 4, "เม.ย": 4, "เมย": 4, "เมษายน": 4,
    "พ.ค.": 5, "พ.ค": 5, "พค": 5, "พฤษภาคม": 5,
    "มิ.ย.": 6, "มิ.ย": 6, "มิย": 6, "มิถุนายน": 6,
    "ก.ค.": 7, "ก.ค": 7, "กค": 7, "กรกฎาคม": 7,
    "ส.ค.": 8, "ส.ค": 8, "สค": 8, "สิงหาคม": 8,
    "ก.ย.": 9, "ก.ย": 9, "กย": 9, "กันยายน": 9,
    "ต.ค.": 10, "ต.ค": 10, "ตค": 10, "ด.ค.": 10, "ct.a.": 10, "ct.a": 10, "ตุลาคม": 10,
    "พ.ย.": 11, "พ.ย": 11, "พย": 11, "พฤศจิกายน": 11,
    "ธ.ค.": 12, "ธ.ค": 12, "ธค": 12, "s.a.": 12, "s.a": 12, "ธันวาคม": 12,
    # English short months
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}

FOOTER_STOP_PHRASES = (
    "ผู้รับเงินสามารถสแกน",
    "ตรวจสอบสถานะ",
    "สแกนตรวจสอบ",
    "สแกนเพื่อ",
    "ตรวจสอบสลิป",
    "powered by",
    "กรุณาเก็บสลิป",
    "เงื่อนไข",
)

ACCOUNT_MASK_RE = re.compile(r"^[xX*\-\d\s]{5,}$")


@dataclass
class ParsedSlip:
    bank: str              # SCB | KBANK | DIME | OTHER
    bank_label: str        # SCB | KBANK | DIME | PAOTANG | OTHER
    amount: float | None
    tx_date: str | None    # YYYY-MM-DD
    tx_time: str | None    # HH:MM
    note: str
    receiver: str
    ref_id: str | None
    raw_text: str
    confidence: float
    is_transfer_like: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _fix_ocr_digits(text: str) -> str:
    """Fix common OCR letter-for-digit confusions inside numeric tokens."""
    s = text.replace("O", "0").replace("o", "0").replace("๐", "0")
    s = s.replace("l", "1").replace("I", "1")
    return s


def _extract_decimal_amount(text: str, allow_integer_baht: bool = False) -> float | None:
    if "ค่าธรรมเนียม" in text or "fee" in text.lower():
        return None

    fixed = _fix_ocr_digits(text)
    # Prefer standard decimal format 1,234.56
    m = re.search(r"(?<!\d)(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?!\d)", fixed)
    if m:
        val_str = f"{m.group(1).replace(',', '')}.{m.group(2)}"
        try:
            val = float(val_str)
            if 0 < val < 100_000_000:
                return round(val, 2)
        except ValueError:
            pass

    if allow_integer_baht:
        m2 = re.search(r"(?<!\d)(\d{1,3}(?:,\d{3})+|\d+)\s*(?:บาท|บ\.|บาn|THB)", fixed, re.IGNORECASE)
        if m2:
            try:
                val = float(m2.group(1).replace(",", ""))
                if 0 < val < 100_000_000:
                    return round(val, 2)
            except ValueError:
                pass
    return None


def _normalize_year(year_num: int) -> int:
    if year_num >= 2400:
        return year_num - 543
    if year_num >= 2000:
        return year_num
    # 2-digit Buddhist year (e.g. 67, 68, 69 -> 2567 -> 2024)
    if 50 <= year_num <= 99:
        return (2500 + year_num) - 543
    if 20 <= year_num <= 49:
        return 2000 + year_num
    return year_num


def _extract_date_time(lines: list[dict[str, Any]]) -> tuple[str | None, str | None]:
    found_date: str | None = None
    found_time: str | None = None

    month_keys = sorted(THAI_MONTHS.keys(), key=len, reverse=True)
    month_pattern = "|".join(re.escape(k) for k in month_keys)
    thai_date_re = re.compile(
        rf"(\d{{1,2}})\s*({month_pattern})\.?\s*(\d{{2,4}})",
        re.IGNORECASE,
    )
    slash_date_re = re.compile(r"(\d{1,2})[/\-](\d{1,2})[/\-](\d{2,4})")
    time_re = re.compile(r"(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*\d{2})?")

    for line in lines:
        raw = line["text"]
        # Skip account/ref lines when looking for date
        if "Biller ID" in raw or "เลขที่อ้างอิง" in raw or "รหัสอ้างอิง" in raw:
            continue

        # Fix digit O in date/time strings without mangling CT.A. or S.A.
        if not found_date:
            m = thai_date_re.search(raw)
            if m:
                day = int(_fix_ocr_digits(m.group(1)))
                mon_token = m.group(2).lower()
                mon = THAI_MONTHS.get(mon_token) or THAI_MONTHS.get(mon_token + ".")
                year = _normalize_year(int(_fix_ocr_digits(m.group(3))))
                if mon and 1 <= day <= 31 and 2015 <= year <= 2035:
                    found_date = f"{year:04d}-{mon:02d}-{day:02d}"
            else:
                ms = slash_date_re.search(_fix_ocr_digits(raw))
                if ms:
                    d, m_num, y = int(ms.group(1)), int(ms.group(2)), _normalize_year(int(ms.group(3)))
                    if 1 <= d <= 31 and 1 <= m_num <= 12 and 2015 <= y <= 2035:
                        found_date = f"{y:04d}-{m_num:02d}-{d:02d}"

        if not found_time:
            t_cand = re.sub(r"(\d)\s*O\s*:", r"\g<1>0:", raw)
            t_cand = re.sub(r":\s*O(\d)", r":0\1", t_cand)
            mt = time_re.search(t_cand)
            if mt:
                hh, mm = int(mt.group(1)), int(mt.group(2))
                if 0 <= hh <= 23 and 0 <= mm <= 59:
                    found_time = f"{hh:02d}:{mm:02d}"

        if found_date and found_time:
            break

    return found_date, found_time


def _detect_bank(full_text: str, qr: MiniQRResult | None) -> tuple[str, str]:
    if qr and qr.bank_account_type:
        return qr.bank_account_type, qr.bank_label or qr.bank_account_type

    low = full_text.lower()
    if "scb" in low or "ไทยพาณิชย์" in full_text:
        return "SCB", "SCB"
    if "k plus" in low or "kplus" in low or "กสิกร" in full_text or "kbank" in low:
        return "KBANK", "KBANK"
    if "dime" in low or "เกียรตินาคินภัทร" in full_text or "dmbp" in low or "stkb" in low:
        return "DIME", "DIME"
    if "เป๋าตัง" in full_text or "paotang" in low or "สิทธิไทยช่วยไทย" in full_text:
        return "OTHER", "PAOTANG"
    return "OTHER", "OTHER"


def _extract_ref_id(lines: list[dict[str, Any]], qr: MiniQRResult | None) -> str | None:
    if qr and qr.ref_id:
        return qr.ref_id

    ref_labels = ("รหัสอ้างอิง", "เลขที่รายการ", "เลขที่สลิป", "เลขที่คำสั่ง", "รfัสอ้างอิง", "shัสอ้างอิง", "รหัสอ้างอง")
    for i, line in enumerate(lines):
        low = line["text"].lower()
        if any(lbl in low for lbl in ref_labels):
            after = re.split(r"[:\s]+", line["text"], maxsplit=1)
            # Extract alphanumeric token >= 10 chars
            tokens = re.findall(r"[A-Za-z0-9]{10,40}", line["text"])
            if tokens:
                return tokens[-1]
            if i + 1 < len(lines):
                nxt = re.findall(r"[A-Za-z0-9]{10,40}", lines[i + 1]["text"])
                if nxt:
                    return nxt[0]
            if len(after) > 1 and len(after[1].strip()) >= 8:
                return after[1].strip()
    return None


def _box_y_bounds(line: dict[str, Any]) -> tuple[float, float, float, float]:
    box = line.get("box")
    if not box or len(box) < 4:
        return 0.0, 0.0, 0.0, 0.0
    xs = [p[0] for p in box]
    ys = [p[1] for p in box]
    return min(xs), min(ys), max(xs), max(ys)


def _crop_right_of_line(
    bgr_image: np.ndarray | None,
    line: dict[str, Any],
    ocr_fn: Callable[[np.ndarray], dict[str, Any]] | None,
) -> list[dict[str, Any]]:
    """Targeted ROI crop to the right of a label (e.g. 'จำนวนเงิน') when full-page det misses a short number."""
    if bgr_image is None or ocr_fn is None:
        return []
    h, w = bgr_image.shape[:2]
    x1, y1, x2, y2 = _box_y_bounds(line)
    if y2 <= y1:
        return []
    pad_y = max(36, int((y2 - y1) * 0.9))
    cy1 = max(0, int(y1) - pad_y)
    cy2 = min(h, int(y2) + pad_y)
    cx1 = min(w - 10, max(0, int(x2) + 10))
    if cy2 <= cy1 or w <= cx1 + 20:
        return []
    crop = bgr_image[cy1:cy2, cx1:w]
    try:
        res = ocr_fn(crop)
        return res.get("lines", [])
    except Exception:
        return []


def _extract_receiver(lines: list[dict[str, Any]], bank_label: str) -> str:
    if bank_label == "PAOTANG":
        # Merchant name sits right below the date/time line and above category/ค่าสินค้า
        for i, line in enumerate(lines):
            if "ค่าสินค้า" in line["text"] and i >= 1:
                for back in range(i - 1, max(-1, i - 4), -1):
                    cand = lines[back]["text"].strip()
                    if any(k in cand for k in ("อาหาร", "เครื่องดื่ม", "ของหวาน", "256", "257", "อ้าง", "สำเร็จ", "เป๋าตัง")):
                        continue
                    if len(cand) >= 2:
                        return cand
        return ""

    for i, line in enumerate(lines):
        txt = line["text"].strip()
        if any(k in txt for k in ("ไปยัง", "ไปยัจ", "ไปยั", "ผู้รับเงิน", "to:")):
            # Look at the next 1-2 lines
            for j in range(i + 1, min(len(lines), i + 3)):
                cand = lines[j]["text"].strip()
                if not cand or ACCOUNT_MASK_RE.match(cand):
                    continue
                if any(s in cand for s in FOOTER_STOP_PHRASES):
                    break
                return cand
    return ""


def _extract_note(lines: list[dict[str, Any]], bank_label: str, full_text: str) -> str:
    # 1. Explicit Note label (SCB, KBank, etc.)
    note_labels = ("บันทึกช่วยจำ", "หมายเหตุ", "memo", "note:")
    for i, line in enumerate(lines):
        txt = line["text"].strip()
        low = txt.lower()
        if any(lbl in low for lbl in note_labels):
            # Check if note text is inline after colon
            cleaned = re.sub(r"^(?:บันทึกช่วยจำ|หมายเหตุ|memo|note)\s*[:：]?\s*", "", txt, flags=re.IGNORECASE).strip()
            parts: list[str] = []
            if cleaned:
                parts.append(cleaned)
            for j in range(i + 1, min(len(lines), i + 4)):
                nxt = lines[j]["text"].strip()
                nxt_low = nxt.lower()
                if any(stop in nxt_low for stop in FOOTER_STOP_PHRASES):
                    break
                if any(lbl in nxt_low for lbl in ("จำนวนเงิน", "ค่าธรรมเนียม", "รหัสอ้างอิง", "เลขที่")):
                    break
                if nxt:
                    parts.append(nxt)
            if parts:
                return " ".join(parts).strip()

    # 2. Dime! Transfer/Bill slip: Note sits below "โดย ธ. เกียรตินาคินภัทร"
    if bank_label == "DIME":
        if "คำสั่งซื้อ" in full_text or "มูลค่าหุ้น" in full_text:
            for line in lines:
                m = re.search(r"(?:ซื้อ|ชื้อ|ขาย)\s+([A-Z0-9\.\-]{1,10})", line["text"])
                if m:
                    return f"ซื้อหุ้น {m.group(1)} (Dime)"
        for i, line in enumerate(lines):
            if "เกียรตินาคินภัทร" in line["text"]:
                tail = [
                    lines[j]["text"].strip()
                    for j in range(i + 1, min(len(lines), i + 4))
                    if lines[j]["text"].strip()
                    and not any(s in lines[j]["text"].lower() for s in FOOTER_STOP_PHRASES)
                ]
                if tail:
                    return " ".join(tail)

    # 3. PaoTang: use merchant name as note if no memo exists
    if bank_label == "PAOTANG":
        return _extract_receiver(lines, bank_label)

    return ""


def _extract_amount(
    lines: list[dict[str, Any]],
    bank_label: str,
    bgr_image: np.ndarray | None,
    ocr_fn: Callable[[np.ndarray], dict[str, Any]] | None,
) -> float | None:
    # 1. PaoTang: specifically prefer "จำนวนเงินที่ชำระ" (actual paid after subsidy)
    if bank_label == "PAOTANG":
        for i, line in enumerate(lines):
            if "จำนวนเงินที่ชำระ" in line["text"] or "ยอดชำระ" in line["text"]:
                val = _extract_decimal_amount(line["text"], allow_integer_baht=True)
                if val is not None:
                    return val
                for j in range(i + 1, min(len(lines), i + 3)):
                    val = _extract_decimal_amount(lines[j]["text"], allow_integer_baht=True)
                    if val is not None:
                        return val

    # 2. Dime! Stock or Transfer
    if bank_label == "DIME":
        # Prefer first THB/บาท amount near top before ค่าธรรมเนียม
        for line in lines[:14]:
            txt = line["text"]
            if "ค่าธรรมเนียม" in txt or "USD" in txt.upper():
                continue
            if "บาท" in txt or "THB" in txt.upper():
                val = _extract_decimal_amount(txt, allow_integer_baht=True)
                if val is not None:
                    return val

    # 3. SCB / KBank / Generic: Look for "จำนวนเงิน" or "จำนวน" label
    for i, line in enumerate(lines):
        txt = line["text"]
        if ("จำนวนเงิน" in txt or txt.strip().startswith("จำนวน")) and "หุ้น" not in txt and "USD" not in txt.upper():
            # Same line
            val = _extract_decimal_amount(txt, allow_integer_baht=True)
            if val is not None:
                return val

            # Next line (if it's not another label like บันทึกช่วยจำ)
            if i + 1 < len(lines):
                nxt = lines[i + 1]["text"]
                if "บันทึกช่วยจำ" not in nxt and "หมายเหตุ" not in nxt and "ค่าธรรมเนียม" not in nxt:
                    val = _extract_decimal_amount(nxt, allow_integer_baht=True)
                    if val is not None:
                        return val

            # Targeted ROI Crop fallback right of the "จำนวนเงิน" label!
            cropped_lines = _crop_right_of_line(bgr_image, line, ocr_fn)
            for cl in cropped_lines:
                val = _extract_decimal_amount(cl["text"], allow_integer_baht=True)
                if val is not None:
                    return val

    # 4. Generic fallback: scan all lines for decimal amounts (excluding fee/USD/Biller ID)
    for line in lines:
        txt = line["text"]
        if any(skip in txt for skip in ("ค่าธรรมเนียม", "USD", "อัตราแลกเปลี่ยน", "VAT", "ค่าคอมมิชชัน")):
            continue
        val = _extract_decimal_amount(txt, allow_integer_baht=False)
        if val is not None:
            return val

    return None


def parse_slip_ocr(
    ocr_result: dict[str, Any],
    qr: MiniQRResult | None = None,
    bgr_image: np.ndarray | None = None,
    ocr_fn: Callable[[np.ndarray], dict[str, Any]] | None = None,
    filename: str | None = None,
) -> ParsedSlip:
    lines: list[dict[str, Any]] = ocr_result.get("lines", [])
    raw_text: str = ocr_result.get("text", "\n".join(l["text"] for l in lines))

    bank, bank_label = _detect_bank(raw_text, qr)
    tx_date, tx_time = _extract_date_time(lines)

    # Filename date/time fallback (helpful for PaoTang stylized month fonts)
    if filename and (not tx_date or not tx_time):
        fn_m = re.search(r"(\d{4})[_-](\d{2})[_-](\d{2})[\s_]+(\d{2})[_:](\d{2})", filename)
        if fn_m:
            if not tx_date:
                tx_date = f"{fn_m.group(1)}-{fn_m.group(2)}-{fn_m.group(3)}"
            if not tx_time:
                tx_time = f"{fn_m.group(4)}:{fn_m.group(5)}"

    ref_id = _extract_ref_id(lines, qr)
    receiver = _extract_receiver(lines, bank_label)
    note = _extract_note(lines, bank_label, raw_text)
    amount = _extract_amount(lines, bank_label, bgr_image, ocr_fn)

    confs = [float(l.get("confidence", 0.0)) for l in lines if "confidence" in l]
    avg_conf = round(sum(confs) / len(confs), 3) if confs else 0.0

    # Detect if this is an internal savings transfer to/from Dime (e.g. SCB -> Dime! account)
    is_transfer_like = (
        "dime" in receiver.lower()
        or "เกียรตินาคิน" in receiver
        or "ออมเงิน" in note
        or "เงินออม" in note
    )

    return ParsedSlip(
        bank=bank,
        bank_label=bank_label,
        amount=amount,
        tx_date=tx_date,
        tx_time=tx_time,
        note=note,
        receiver=receiver,
        ref_id=ref_id,
        raw_text=raw_text,
        confidence=avg_conf,
        is_transfer_like=is_transfer_like,
    )
