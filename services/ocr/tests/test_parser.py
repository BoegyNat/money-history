import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.qr_decoder import parse_thai_slip_qr
from app.slip_parser import parse_slip_ocr


def test_parse_miniqr_scb():
    # Synthetic BOT MiniQR TLV: Tag 00 -> (00=000001, 01=014, 02=202610288PkfrPYmdrmQk9PX3)
    ref = "202610288PkfrPYmdrmQk9PX3"
    inner = f"0006000001010301402{len(ref):02d}{ref}"
    payload = f"00{len(inner):02d}{inner}5102TH9104ABCD"
    qr = parse_thai_slip_qr(payload)
    assert qr is not None
    assert qr.sending_bank_code == "014"
    assert qr.bank_account_type == "SCB"
    assert qr.ref_id == ref


def test_parse_scb_slip_with_ocr_o_digit():
    ocr_res = {
        "lines": [
            {"text": ",SCB", "confidence": 0.9},
            {"text": "จ่ายบิลสำเร็จ", "confidence": 0.99},
            {"text": "10 ก.ย. 2569-17:41", "confidence": 0.96},
            {"text": "รหัสอ้างอิง: 202609105vU1GSQhapJrRBMYa", "confidence": 0.97},
            {"text": "ไปยัง", "confidence": 0.9},
            {"text": "123 SERVICE", "confidence": 0.99},
            {"text": "จำนวนเงิน", "confidence": 0.98},
            {"text": "61.OO", "confidence": 0.85},
            {"text": "บันทึกช่วยจำ", "confidence": 1.0},
            {"text": "ค่าส่งไม้ บริษัท", "confidence": 0.97},
            {"text": "ผู้รับเงินสามารถสแกนคิวอาร์โค้ดนี้เพื่อ", "confidence": 0.99},
        ]
    }
    parsed = parse_slip_ocr(ocr_res)
    assert parsed.bank == "SCB"
    assert parsed.amount == 61.0
    assert parsed.tx_date == "2026-09-10"
    assert parsed.tx_time == "17:41"
    assert parsed.note == "ค่าส่งไม้ บริษัท"
    assert parsed.receiver == "123 SERVICE"
    assert parsed.ref_id == "202609105vU1GSQhapJrRBMYa"


def test_parse_kbank_kplus_slip():
    ocr_res = {
        "lines": [
            {"text": "K PLUS", "confidence": 0.98},
            {"text": "โอนเงินสำเร็จ", "confidence": 0.99},
            {"text": "4 ธ.ค. 69 12:34 น.", "confidence": 0.96},
            {"text": "ไปยัง", "confidence": 0.95},
            {"text": "ร้านกาแฟอเมซอน", "confidence": 0.97},
            {"text": "เลขที่รายการ: 014338123456ABC01234", "confidence": 0.98},
            {"text": "จำนวน: 145.50 บาท", "confidence": 0.99},
            {"text": "ค่าธรรมเนียม: 0.00 บาท", "confidence": 0.99},
            {"text": "บันทึกช่วยจำ: กาแฟเช้า", "confidence": 0.98},
        ]
    }
    parsed = parse_slip_ocr(ocr_res)
    assert parsed.bank == "KBANK"
    assert parsed.amount == 145.5
    assert parsed.tx_date == "2026-12-04"
    assert parsed.tx_time == "12:34"
    assert parsed.note == "กาแฟเช้า"
    assert parsed.ref_id == "014338123456ABC01234"


def test_parse_dime_bill_payment_with_bottom_note():
    ocr_res = {
        "lines": [
            {"text": "จ่ายบิล", "confidence": 1.0},
            {"text": "228.00 บาท", "confidence": 0.99},
            {"text": "ค่าธรรมเนียม 0.00 บาท", "confidence": 0.95},
            {"text": "ไปยัจ", "confidence": 0.95},
            {"text": "เซ็นทรัลวัตสัน-368", "confidence": 0.98},
            {"text": "29 ต.ค. 2569 -20:27 น", "confidence": 0.95},
            {"text": "โดย ธ. เกียรตินาคินภัทร", "confidence": 0.96},
            {"text": "เครื่องสำอาง", "confidence": 0.99},
        ]
    }
    parsed = parse_slip_ocr(ocr_res)
    assert parsed.bank == "DIME"
    assert parsed.amount == 228.0
    assert parsed.tx_date == "2026-10-29"
    assert parsed.tx_time == "20:27"
    assert parsed.note == "เครื่องสำอาง"
    assert parsed.is_transfer_like is False


def test_parse_paotang_subsidized_payment():
    ocr_res = {
        "lines": [
            {"text": "เป๋าตัง", "confidence": 0.97},
            {"text": "ทำรายการสำเร็จ", "confidence": 1.0},
            {"text": "รหัสอ้างอิง d5293034119d40289c4dfff74e678afa", "confidence": 0.94},
            {"text": "24 CT.A. 2569 18:57 U", "confidence": 0.93},
            {"text": "ข้าวโพดต้ม", "confidence": 0.97},
            {"text": "อาหาร ของหวาน เครื่องดื่ม", "confidence": 0.98},
            {"text": "ค่าสินค้า/บริการ", "confidence": 0.99},
            {"text": "25 บาท", "confidence": 0.87},
            {"text": "สิทธิไทยช่วยไทยพลัส", "confidence": 0.99},
            {"text": "-15 บาท", "confidence": 0.93},
            {"text": "จำนวนเงินที่ชำระ", "confidence": 0.99},
            {"text": "1O บาท", "confidence": 0.80},
        ]
    }
    parsed = parse_slip_ocr(ocr_res)
    assert parsed.bank_label == "PAOTANG"
    assert parsed.amount == 10.0
    assert parsed.tx_date == "2026-10-24"
    assert parsed.tx_time == "18:57"
    assert parsed.note == "ข้าวโพดต้ม"


if __name__ == "__main__":
    test_parse_miniqr_scb()
    test_parse_scb_slip_with_ocr_o_digit()
    test_parse_kbank_kplus_slip()
    test_parse_dime_bill_payment_with_bottom_note()
    test_parse_paotang_subsidized_payment()
    print("ALL 5 OCR PARSER UNIT TESTS PASSED!")
