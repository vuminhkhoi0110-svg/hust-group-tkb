import json
import pathlib
import re
import openpyxl

SRC_XLSX = pathlib.Path(r"C:\Users\admin\Downloads\TKB20262-FULL.xlsx")
OUT_JSON = pathlib.Path(
    r"C:\Users\admin\.gemini\antigravity\scratch\hust-group-tkb\public\data\tkb-20262.json"
)


def parse_weeks(raw) -> list[int]:
    if raw is None:
        return []
    s = str(raw).strip()
    if not s or s.upper() == "NULL" or s == "-":
        return []
    weeks: set[int] = set()
    for part in s.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            bounds = part.split("-", 1)
            if bounds[0].strip().isdigit() and bounds[1].strip().isdigit():
                a, b = int(bounds[0].strip()), int(bounds[1].strip())
                if a <= b:
                    weeks.update(range(a, b + 1))
        elif part.isdigit():
            weeks.add(int(part))
    return sorted(weeks)


def parse_time_range(raw) -> tuple[int, int] | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if "-" not in s:
        return None
    a, b = [x.strip() for x in s.split("-", 1)]
    if len(a) == 4 and len(b) == 4 and a.isdigit() and b.isdigit():
        sm = int(a[:2]) * 60 + int(a[2:])
        em = int(b[:2]) * 60 + int(b[2:])
        if sm < em:
            return (sm, em)
    return None


def parse_credits(mass) -> float:
    if mass is None:
        return 0
    s = str(mass).strip()
    m = re.match(r"^(\d+(?:\.\d+)?)", s)
    if m:
        v = float(m.group(1))
        return int(v) if v.is_integer() else v
    return 0


def parse_int_or_null(val) -> int | None:
    if val is None:
        return None
    s = str(val).strip()
    if not s or s.upper() == "NULL":
        return None
    try:
        return int(float(s))
    except ValueError:
        return None


def clean_str(val) -> str:
    if val is None:
        return ""
    s = str(val).strip()
    if s.upper() == "NULL":
        return ""
    return s


def main():
    wb = openpyxl.load_workbook(SRC_XLSX, read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]
    rows = list(ws.iter_rows(values_only=True))

    title = clean_str(rows[0][0]) if rows and rows[0] else "THỜI KHÓA BIỂU KỲ 20262"
    m_sem = re.search(r"KỲ\s+(\d+)", title.upper())
    semester = m_sem.group(1) if m_sem else "20262"
    m_date = re.search(r"(\d{2}\.\d{2}\.\d{4})", title)
    updated_at = m_date.group(1) if m_date else ""

    headers = [clean_str(h) for h in rows[2]]
    idx = {h: i for i, h in enumerate(headers)}

    def get(row, key):
        i = idx.get(key)
        if i is None or i >= len(row):
            return None
        return row[i]

    classes_map: dict[str, dict] = {}
    courses_map: dict[str, dict] = {}

    for r in rows[3:]:
        ma_lop = clean_str(get(r, "Mã_lớp"))
        ma_hp = clean_str(get(r, "Mã_HP"))
        if not ma_lop or not ma_hp:
            continue

        ten_hp = clean_str(get(r, "Tên_HP"))
        ten_hp_en = clean_str(get(r, "Tên_HP_Tiếng_Anh"))
        khoi_luong = clean_str(get(r, "Khối_lượng"))
        credits = parse_credits(khoi_luong)
        can_tn_raw = clean_str(get(r, "Cần_TN"))
        has_tn_flag = can_tn_raw.upper() == "TN"
        school = clean_str(get(r, "Trường_Viện_Khoa"))
        ma_ql = clean_str(get(r, "Mã_QL"))
        loai = clean_str(get(r, "Loại_lớp"))
        parent_id = clean_str(get(r, "Mã_lớp_kèm")) or ma_lop
        ghi_chu = clean_str(get(r, "Ghi_chú"))
        trang_thai = clean_str(get(r, "Trạng_thái"))
        dot_mo = clean_str(get(r, "Đợt_mở"))
        sldk = parse_int_or_null(get(r, "SLĐK"))
        sl_max = parse_int_or_null(get(r, "SL_Max"))

        if ma_hp not in courses_map:
            courses_map[ma_hp] = {
                "code": ma_hp,
                "name": ten_hp,
                "nameEn": ten_hp_en,
                "credits": credits,
                "mass": khoi_luong,
                "school": school,
                "hasTN": False,
                "programs": set(),
            }
        else:
            if not courses_map[ma_hp]["name"] and ten_hp:
                courses_map[ma_hp]["name"] = ten_hp
            if courses_map[ma_hp]["credits"] == 0 and credits > 0:
                courses_map[ma_hp]["credits"] = credits
        if has_tn_flag or loai == "TN":
            courses_map[ma_hp]["hasTN"] = True
        if ma_ql:
            courses_map[ma_hp]["programs"].add(ma_ql)

        if ma_lop not in classes_map:
            classes_map[ma_lop] = {
                "id": ma_lop,
                "parentId": parent_id,
                "courseCode": ma_hp,
                "courseName": ten_hp,
                "credits": credits,
                "school": school,
                "program": ma_ql,
                "type": loai,
                "note": ghi_chu,
                "status": trang_thai,
                "term": dot_mo,
                "needTN": has_tn_flag,
                "enrolled": sldk,
                "max": sl_max,
                "sessions": [],
            }

        thu_raw = clean_str(get(r, "Thứ"))
        tg_raw = clean_str(get(r, "Thời_gian"))
        tuan_raw = clean_str(get(r, "Tuần"))
        phong = clean_str(get(r, "Phòng"))
        kip = clean_str(get(r, "Kíp"))
        bd = parse_int_or_null(get(r, "BĐ"))
        kt = parse_int_or_null(get(r, "KT"))

        day = int(thu_raw) if thu_raw.isdigit() else None
        tr = parse_time_range(tg_raw)
        weeks = parse_weeks(tuan_raw)

        if day is not None and tr is not None:
            sess = {
                "day": day,
                "startMin": tr[0],
                "endMin": tr[1],
                "timeText": f"{tr[0]//60:02d}:{tr[0]%60:02d}-{tr[1]//60:02d}:{tr[1]%60:02d}",
                "periodStart": bd,
                "periodEnd": kt,
                "shift": kip,
                "weeks": weeks,
                "weeksText": tuan_raw,
                "room": phong,
            }
            # Avoid exact duplicate session rows
            sig = (sess["day"], sess["startMin"], sess["endMin"], sess["room"], sess["weeksText"])
            existing_sigs = {
                (s["day"], s["startMin"], s["endMin"], s["room"], s["weeksText"])
                for s in classes_map[ma_lop]["sessions"]
            }
            if sig not in existing_sigs:
                classes_map[ma_lop]["sessions"].append(sess)

    # Finalize lists
    courses_list = []
    for code in sorted(courses_map.keys()):
        c = courses_map[code]
        courses_list.append(
            {
                "code": c["code"],
                "name": c["name"],
                "nameEn": c["nameEn"],
                "credits": c["credits"],
                "mass": c["mass"],
                "school": c["school"],
                "hasTN": c["hasTN"],
                "programs": sorted(c["programs"]),
            }
        )

    classes_list = list(classes_map.values())
    all_weeks = sorted(
        {w for cls in classes_list for s in cls["sessions"] for w in s["weeks"]}
    )
    all_programs = sorted({cls["program"] for cls in classes_list if cls["program"]})
    all_schools = sorted({cls["school"] for cls in classes_list if cls["school"]})
    all_types = sorted({cls["type"] for cls in classes_list if cls["type"]})

    payload = {
        "meta": {
            "semester": semester,
            "updatedAt": updated_at,
            "title": title,
            "totalClasses": len(classes_list),
            "totalCourses": len(courses_list),
            "weeks": all_weeks,
            "programs": all_programs,
            "schools": all_schools,
            "types": all_types,
        },
        "courses": courses_list,
        "classes": classes_list,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    size_mb = OUT_JSON.stat().st_size / (1024 * 1024)
    print(f"Wrote {OUT_JSON} ({size_mb:.2f} MB)")
    print(f"Meta: {payload['meta']}")

    # Verify target 16 courses exist
    targets = [
        "MI2110", "EE2022", "PH1131", "EE3288", "EE2031",
        "SSH1141", "SSH1121", "SSH1111", "ED3220", "PE2202",
        "PE2501", "PE1025", "ME3123", "EE2110", "MI1121", "EE2000",
    ]
    missing = [t for t in targets if t not in courses_map]
    assert not missing, f"Missing target courses: {missing}"
    c179430 = classes_map.get("179430")
    assert c179430 and len(c179430["sessions"]) == 2, f"Expected 2 sessions for 179430, got {c179430}"
    print(f"Verified all 16 target courses & multi-session class 179430 ({len(c179430['sessions'])} sessions).")


if __name__ == "__main__":
    main()
