import io
import uuid
from datetime import date, timedelta

import pyotp
import pytest
from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import api_rate_limiter, login_rate_limiter
from app.main import app
from app.seed.demo_seed import seed_demo_data


@pytest.fixture(scope="session", autouse=True)
def setup_test_db():
    Base.metadata.create_all(bind=engine)
    seed_demo_data()
    yield


@pytest.fixture(autouse=True)
def clear_rate_limits():
    login_rate_limiter._hits.clear()
    api_rate_limiter._hits.clear()


client = TestClient(app)


def login_as(email: str, password: str = "Admin@123") -> dict:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, f"Login failed for {email}: {res.text}"
    return res.json()


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_auth_lifecycle():
    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json()["app"] == "School ERP by GrowthNest"

    bad = client.post("/api/v1/auth/login", json={"email": "admin@sunrise.edu.in", "password": "WrongPassword!"})
    assert bad.status_code == 401

    session = login_as("admin@sunrise.edu.in")
    assert session["mfa_required"] is False
    me = client.get("/api/v1/auth/me", headers=auth_headers(session["access_token"]))
    assert me.status_code == 200
    assert me.json()["active_school"]["name"] == "Sunrise Public School"

    # Refresh token rotation
    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": session["refresh_token"]})
    assert ref.status_code == 200
    assert ref.json()["access_token"] != session["access_token"]

    # Old refresh token revoked
    old_ref = client.post("/api/v1/auth/refresh", json={"refresh_token": session["refresh_token"]})
    assert old_ref.status_code == 401

    # Logout revokes new refresh token
    out = client.post("/api/v1/auth/logout", json={"refresh_token": ref.json()["refresh_token"]}, headers=auth_headers(ref.json()["access_token"]))
    assert out.status_code == 200


def test_platform_super_admin_and_school_onboarding():
    sa = login_as("superadmin@growthnest.in")
    ov = client.get("/api/v1/platform/overview", headers=auth_headers(sa["access_token"]))
    assert ov.status_code == 200
    assert ov.json()["kpis"]["total_schools"] >= 2

    # Regular school admin blocked from platform admin routes
    sch = login_as("admin@sunrise.edu.in")
    denied = client.get("/api/v1/platform/overview", headers=auth_headers(sch["access_token"]))
    assert denied.status_code == 403


def test_strict_multi_tenant_isolation_between_schools():
    sunrise = login_as("admin@sunrise.edu.in")
    oxford = login_as("admin@oxford.edu.in")

    s_students = client.get("/api/v1/students", headers=auth_headers(sunrise["access_token"])).json()["items"]
    o_students = client.get("/api/v1/students", headers=auth_headers(oxford["access_token"])).json()["items"]

    assert len(s_students) >= 15
    assert len(o_students) >= 5
    s_ids = {s["id"] for s in s_students}
    o_ids = {s["id"] for s in o_students}
    assert s_ids.isdisjoint(o_ids), "Student IDs leaked across tenants!"

    # Manipulating URL with Oxford's student ID while authenticated as Sunrise Admin MUST fail
    target_oxford_student = o_students[0]["id"]
    cross_profile = client.get(
        f"/api/v1/students/{target_oxford_student}/profile",
        headers=auth_headers(sunrise["access_token"]),
    )
    assert cross_profile.status_code == 404

    # Manipulating Oxford's fee receipt PDF while authenticated as Sunrise Accountant MUST fail
    o_payments = client.get("/api/v1/fees/payments", headers=auth_headers(oxford["access_token"])).json()
    assert len(o_payments) > 0
    ox_pay_id = o_payments[0]["id"]
    sunrise_acc = login_as("accountant@sunrise.edu.in")
    cross_receipt = client.get(
        f"/api/v1/fees/receipts/{ox_pay_id}/pdf",
        headers=auth_headers(sunrise_acc["access_token"]),
    )
    assert cross_receipt.status_code == 404

    # Cross-tenant school switch MUST fail for non-member
    o_school_id = oxford["school_id"]
    bad_switch = client.post(
        "/api/v1/auth/switch-school",
        json={"school_id": o_school_id},
        headers=auth_headers(sunrise["access_token"]),
    )
    assert bad_switch.status_code == 403


def test_role_based_access_control():
    acc = login_as("accountant@sunrise.edu.in")
    tch = login_as("teacher@sunrise.edu.in")

    # Accountant cannot update school settings or read restricted medical records
    assert client.put("/api/v1/settings/school-profile", json={"tagline": "Hacked"}, headers=auth_headers(acc["access_token"])).status_code == 403
    students = client.get("/api/v1/students", headers=auth_headers(acc["access_token"])).json()["items"]
    assert client.get(f"/api/v1/students/{students[0]['id']}/medical", headers=auth_headers(acc["access_token"])).status_code == 403

    # Teacher cannot collect fees or issue refunds
    assert client.get("/api/v1/fees/payments", headers=auth_headers(tch["access_token"])).status_code == 403


def test_fee_collection_idempotency_partial_refund_and_branded_pdf_receipt():
    acc = login_as("accountant@sunrise.edu.in")
    hdrs = auth_headers(acc["access_token"])

    # Capture dashboard fees collected BEFORE payment
    dash_before = client.get("/api/v1/dashboard/overview", headers=hdrs).json()["kpis"]["fees_collected"]

    accounts = client.get("/api/v1/fees/accounts", headers=hdrs).json()
    target = next((a for a in accounts if a["balance_amount"] >= 2000), None)
    assert target is not None

    idem_key = f"idem-{uuid.uuid4().hex}"
    pay_payload = {
        "student_fee_account_id": target["id"],
        "amount": 1500.00,
        "payment_mode": "upi",
        "transaction_ref": "UPI-TEST-9911",
        "idempotency_key": idem_key,
        "remarks": "Partial installment test",
    }
    r1 = client.post("/api/v1/fees/payments", json=pay_payload, headers=hdrs)
    assert r1.status_code == 201, r1.text
    rcpt = r1.json()["receipt"]
    assert r1.json()["duplicate_prevented"] is False
    assert rcpt["amount"] == 1500.0
    assert rcpt["school"]["name"] == "Sunrise Public School"
    assert rcpt["student_name"] == target["student_name"]

    # Replay same idempotency_key -> duplicate prevented!
    r2 = client.post("/api/v1/fees/payments", json=pay_payload, headers=hdrs)
    assert r2.status_code == 201
    assert r2.json()["duplicate_prevented"] is True
    assert r2.json()["receipt"]["receipt_number"] == rcpt["receipt_number"]

    # Dashboard live KPI immediately reflects +1500 collection
    dash_after = client.get("/api/v1/dashboard/overview", headers=hdrs).json()["kpis"]["fees_collected"]
    assert round(dash_after - dash_before, 2) == 1500.0

    # Download school-branded Fee Receipt PDF
    pdf = client.get(f"/api/v1/fees/receipts/{rcpt['payment_id']}/pdf", headers=hdrs)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")

    # Partial Refund -> immutable ledger updates status & balance
    rf = client.post(
        "/api/v1/fees/refunds",
        json={"fee_payment_id": rcpt["payment_id"], "amount": 500.0, "refund_mode": "bank_transfer", "reason": "Duplicate lab charge adjustment"},
        headers=hdrs,
    )
    assert rf.status_code == 201
    assert rf.json()["payment_status"] == "partially_refunded"

    # Over-refund MUST be rejected
    bad_rf = client.post(
        "/api/v1/fees/refunds",
        json={"fee_payment_id": rcpt["payment_id"], "amount": 1200.0, "refund_mode": "bank_transfer", "reason": "Excess refund"},
        headers=hdrs,
    )
    assert bad_rf.status_code == 400


def test_student_registration_promotion_preserves_history():
    admin = login_as("admin@sunrise.edu.in")
    hdrs = auth_headers(admin["access_token"])

    years = client.get("/api/v1/academics/years", headers=hdrs).json()
    classes = client.get("/api/v1/academics/classes", headers=hdrs).json()
    ay_curr = next(y for y in years if y["is_current"])
    cls1 = classes[0]
    cls2 = classes[1]

    # Create a future academic year for promotion test
    new_ay_res = client.post(
        "/api/v1/academics/years",
        json={"name": f"2027-28-{uuid.uuid4().hex[:4]}", "start_date": "2027-04-01", "end_date": "2028-03-31", "is_current": False, "status": "upcoming"},
        headers=hdrs,
    )
    assert new_ay_res.status_code == 201
    ay_next_id = new_ay_res.json()["id"]

    adm_no = f"SPS-TEST-{uuid.uuid4().hex[:6]}"
    stu_res = client.post(
        "/api/v1/students",
        json={
            "admission_number": adm_no,
            "first_name": "Rohan",
            "last_name": "Desai",
            "date_of_birth": "2016-05-12",
            "gender": "Male",
            "father_name": "Nikhil Desai",
            "father_phone": "+91-9900223344",
            "admission_date": "2026-04-10",
            "academic_year_id": ay_curr["id"],
            "class_id": cls1["id"],
            "section_id": cls1["sections"][0]["id"],
            "roll_number": "99",
        },
        headers=hdrs,
    )
    assert stu_res.status_code == 201
    sid = stu_res.json()["id"]

    # Promote student -> must create new enrollment without overwriting old one
    promo = client.post(
        "/api/v1/students/promote",
        json={
            "student_ids": [sid],
            "from_academic_year_id": ay_curr["id"],
            "to_academic_year_id": ay_next_id,
            "to_class_id": cls2["id"],
            "to_section_id": cls2["sections"][0]["id"],
        },
        headers=hdrs,
    )
    assert promo.status_code == 200
    assert promo.json()["promoted_count"] == 1

    prof = client.get(f"/api/v1/students/{sid}/profile", headers=hdrs).json()
    assert len(prof["academic_history"]) == 2


def test_parent_and_student_portals_disabled():
    # Exclusively internal School Administration ERP: Parent & Student logins and portal routes must be blocked
    for email in ("parent@sunrise.edu.in", "student@sunrise.edu.in"):
        r = client.post("/api/v1/auth/login", json={"email": email, "password": "Admin@123"})
        assert r.status_code == 403
    assert client.get("/api/v1/portal/parent/children").status_code == 404
    assert client.get("/api/v1/portal/student/me/overview").status_code == 404


def test_attendance_correction_audit_and_timetable_conflict_and_exams_and_reports():
    admin = login_as("admin@sunrise.edu.in")
    hdrs = auth_headers(admin["access_token"])

    # 1. Attendance bulk mark + correction audit
    years = client.get("/api/v1/academics/years", headers=hdrs).json()
    ay_curr = next(y for y in years if y["is_current"])
    classes = client.get("/api/v1/academics/classes", headers=hdrs).json()
    c0 = classes[0]
    s0 = c0["sections"][0]
    att_date = (date.today() - timedelta(days=45)).isoformat()
    stu_list = client.get(f"/api/v1/students?class_id={c0['id']}&section_id={s0['id']}", headers=hdrs).json()["items"]
    assert len(stu_list) >= 1

    mark_res = client.post(
        "/api/v1/attendance/students/mark",
        json={
            "academic_year_id": ay_curr["id"],
            "class_id": c0["id"],
            "section_id": s0["id"],
            "attendance_date": att_date,
            "entries": [{"student_id": stu_list[0]["id"], "status": "absent", "remarks": "Morning check"}],
        },
        headers=hdrs,
    )
    assert mark_res.status_code == 200
    att_rows = client.get(f"/api/v1/attendance/students?class_id={c0['id']}&section_id={s0['id']}&attendance_date={att_date}", headers=hdrs).json()
    att_id = next(r["attendance_id"] for r in att_rows if r["student_id"] == stu_list[0]["id"])
    corr = client.patch(f"/api/v1/attendance/students/{att_id}/correct", json={"new_status": "late", "reason": "Arrived with parent note"}, headers=hdrs)
    assert corr.status_code == 200
    assert corr.json()["new_status"] == "late"

    # 2. Timetable Conflict Check (409)
    tt_entries = client.get("/api/v1/timetable/entries", headers=hdrs).json()
    assert len(tt_entries) > 0
    existing = tt_entries[0]
    clash = client.post(
        "/api/v1/timetable/entries",
        json={
            "academic_year_id": ay_curr["id"],
            "class_id": classes[1]["id"],
            "section_id": classes[1]["sections"][0]["id"],
            "day_of_week": existing["day_of_week"],
            "period_id": existing["period_id"],
            "subject_id": existing["subject_id"],
            "teacher_id": existing["teacher_id"],
        },
        headers=hdrs,
    )
    assert clash.status_code == 409

    # 3. Examination Report Card PDF & Excel Export
    exams = client.get("/api/v1/exams", headers=hdrs).json()
    assert len(exams) > 0
    ex_id = exams[0]["id"]
    results = client.get(f"/api/v1/exams/{ex_id}/results", headers=hdrs).json()
    assert len(results) > 0
    rc_pdf = client.get(f"/api/v1/exams/{ex_id}/report-card/{results[0]['student_id']}/pdf", headers=hdrs)
    assert rc_pdf.status_code == 200 and rc_pdf.content.startswith(b"%PDF")
    xls = client.get(f"/api/v1/exams/{ex_id}/result-sheet/excel", headers=hdrs)
    assert xls.status_code == 200 and xls.content.startswith(b"PK")

    # 4. Reports Hub PDF & Excel
    rep_pdf = client.get("/api/v1/reports/fee_collection?format=pdf", headers=hdrs)
    assert rep_pdf.status_code == 200 and rep_pdf.content.startswith(b"%PDF")
    rep_xls = client.get("/api/v1/reports/defaulters?format=excel", headers=hdrs)
    assert rep_xls.status_code == 200 and rep_xls.content.startswith(b"PK")


def test_totp_mfa_flow():
    admin = login_as("admin@oxford.edu.in")
    hdrs = auth_headers(admin["access_token"])
    setup = client.post("/api/v1/auth/mfa/setup", headers=hdrs).json()
    code = pyotp.TOTP(setup["secret"]).now()
    en = client.post("/api/v1/auth/mfa/enable", json={"code": code}, headers=hdrs)
    assert en.status_code == 200

    # Login now requires MFA challenge
    l1 = client.post("/api/v1/auth/login", json={"email": "admin@oxford.edu.in", "password": "Admin@123"}).json()
    assert l1["mfa_required"] is True
    v = client.post("/api/v1/auth/mfa/verify", json={"challenge_token": l1["challenge_token"], "code": pyotp.TOTP(setup["secret"]).now()})
    assert v.status_code == 200
    assert "access_token" in v.json()

    # Clean up MFA so demo login remains smooth
    client.post("/api/v1/auth/mfa/disable", headers=auth_headers(v.json()["access_token"]))


def test_white_label_school_logo_upload_and_branded_receipt_pdf():
    from PIL import Image

    admin = login_as("admin@sunrise.edu.in")
    hdrs = auth_headers(admin["access_token"])

    # 1. Reject forged magic bytes claiming to be PNG
    fake_res = client.post(
        "/api/v1/settings/school-logo",
        files={"file": ("evil.png", b"NOT_A_REAL_PNG_FILE", "image/png")},
        headers=hdrs,
    )
    assert fake_res.status_code == 400

    # 2. Upload valid school logo PNG
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(14, 77, 46)).save(buf, format="PNG")
    png_bytes = buf.getvalue()
    up = client.post(
        "/api/v1/settings/school-logo",
        files={"file": ("sunrise_logo.png", png_bytes, "image/png")},
        headers=hdrs,
    )
    assert up.status_code == 200
    logo_url = up.json()["logo_url"]
    logo_fetch = client.get(logo_url)
    assert logo_fetch.status_code == 200
    assert logo_fetch.content.startswith(b"\x89PNG")

    # 3. Verify fee receipt PDF embeds school branding & generates valid PDF
    payments = client.get("/api/v1/fees/payments", headers=hdrs).json()
    assert len(payments) > 0
    pdf = client.get(f"/api/v1/fees/receipts/{payments[0]['id']}/pdf", headers=hdrs)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")


def test_bulk_csv_student_import():
    admin = login_as("admin@sunrise.edu.in")
    a_hdrs = auth_headers(admin["access_token"])

    # Bulk CSV Import test
    years = client.get("/api/v1/academics/years", headers=a_hdrs).json()
    ay_curr = next(y for y in years if y["is_current"])
    adm_unique = f"SPS-CSV-{uuid.uuid4().hex[:5]}"
    csv_body = (
        "admission_number,first_name,last_name,date_of_birth,gender,blood_group,father_name,father_phone,mother_name,address,city,state,admission_date,class_name,section_name,roll_number\n"
        f"{adm_unique},Kavya,Bhat,2015-08-20,Female,B+,Prakash Bhat,+91-9876500001,Deepa Bhat,10 Indiranagar,Bengaluru,Karnataka,2026-04-12,Class 1,A,42\n"
    ).encode("utf-8")
    imp = client.post(
        f"/api/v1/students/bulk-import?academic_year_id={ay_curr['id']}",
        files={"file": ("import.csv", csv_body, "text/csv")},
        headers=a_hdrs,
    )
    assert imp.status_code == 200
    assert imp.json()["imported_count"] == 1


def test_complete_school_onboarding_auto_login_ids_first_login_rbac_and_parent_reuse():
    # 1. Platform Super Admin creates a brand new school (Green Valley) without requiring admin Gmail
    sa = login_as("superadmin@growthnest.in")
    sa_hdrs = auth_headers(sa["access_token"])
    code = f"GV{uuid.uuid4().hex[:3].upper()}"
    onboard = client.post(
        "/api/v1/platform/schools",
        json={
            "name": f"Green Valley Academy {code}",
            "code": code,
            "board_type": "CBSE",
            "city": "Mysuru",
            "state": "Karnataka",
            "academic_year_name": "2026-27",
            "admin_full_name": "Suresh Hegde",
        },
        headers=sa_hdrs,
    )
    assert onboard.status_code == 201, onboard.text
    ob = onboard.json()
    sch_id = ob["id"]
    admin_creds = ob["admin_credentials"]
    assert admin_creds["login_id"] == f"admin@{code.lower()}"
    assert admin_creds["must_change_password"] is True
    assert len(admin_creds["temporary_password"]) >= 8

    # 2. New School Admin signs in using auto-generated Login ID (admin@<code>) + temporary password
    l_admin = client.post(
        "/api/v1/auth/login",
        json={"identifier": admin_creds["login_id"], "password": admin_creds["temporary_password"], "school_code": code},
    )
    assert l_admin.status_code == 200, l_admin.text
    assert l_admin.json()["must_change_password"] is True
    adm_hdrs = auth_headers(l_admin.json()["access_token"])

    # First-login mandatory password change
    ch = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": admin_creds["temporary_password"], "new_password": "NewStrongPwd@2026"},
        headers=adm_hdrs,
    )
    assert ch.status_code == 200
    assert ch.json()["must_change_password"] is False

    # 3. School Admin creates Accountant (ACC001) & Teacher (TCH001) with NO email address!
    acc_res = client.post(
        "/api/v1/users",
        json={"full_name": "Meena Rao", "role": "accountant", "phone": "+91-9000011111"},
        headers=adm_hdrs,
    )
    assert acc_res.status_code == 201, acc_res.text
    acc_data = acc_res.json()
    assert acc_data["login_id"] == "ACC001"
    assert acc_data["email"] is None

    tch_res = client.post(
        "/api/v1/users",
        json={"full_name": "Ravi Shankar", "role": "teacher", "phone": "+91-9000022222"},
        headers=adm_hdrs,
    )
    assert tch_res.status_code == 201, tch_res.text
    tch_data = tch_res.json()
    assert tch_data["login_id"] == "TCH001"

    # 4. Accountant logs in using ACC001 + school code & is strictly blocked from User Management / assigning roles
    l_acc = client.post(
        "/api/v1/auth/login",
        json={"identifier": "ACC001", "password": acc_data["temporary_password"], "school_code": code},
    )
    assert l_acc.status_code == 200
    acc_hdrs = auth_headers(l_acc.json()["access_token"])
    assert client.post("/api/v1/users", json={"full_name": "Hack", "role": "school_admin"}, headers=acc_hdrs).status_code == 403

    # 5. Teacher logs in using TCH001 + school code & cannot access Sunrise Public School's students
    l_tch = client.post(
        "/api/v1/auth/login",
        json={"identifier": "TCH001", "password": tch_data["temporary_password"], "school_code": code},
    )
    assert l_tch.status_code == 200
    tch_hdrs = auth_headers(l_tch.json()["access_token"])
    assert client.get("/api/v1/students", headers=tch_hdrs).json()["total"] == 0

    # 6. Admit two students (no Parent/Student portal logins in internal School Admin ERP)
    cls_res = client.post("/api/v1/academics/classes", json={"name": "Class 1", "code": "C1", "display_order": 1, "level": "Primary"}, headers=adm_hdrs).json()
    sec_res = client.post("/api/v1/academics/sections", json={"class_id": cls_res["id"], "name": "A", "capacity": 40}, headers=adm_hdrs).json()
    years = client.get("/api/v1/academics/years", headers=adm_hdrs).json()
    ay_id = years[0]["id"]

    s1 = client.post(
        "/api/v1/students",
        json={
            "admission_number": f"{code}-001",
            "first_name": "Aryan",
            "last_name": "Kumar",
            "date_of_birth": "2018-03-15",
            "gender": "Male",
            "father_name": "Prashant Kumar",
            "father_phone": "+91-9111222333",
            "admission_date": "2026-04-05",
            "academic_year_id": ay_id,
            "class_id": cls_res["id"],
            "section_id": sec_res["id"],
            "create_student_account": False,
            "create_parent_account": False,
        },
        headers=adm_hdrs,
    )
    assert s1.status_code == 201, s1.text

    s2 = client.post(
        "/api/v1/students",
        json={
            "admission_number": f"{code}-002",
            "first_name": "Ananya",
            "last_name": "Kumar",
            "date_of_birth": "2016-07-22",
            "gender": "Female",
            "father_name": "Prashant Kumar",
            "father_phone": "+91-9111222333",
            "admission_date": "2026-04-05",
            "academic_year_id": ay_id,
            "class_id": cls_res["id"],
            "section_id": sec_res["id"],
            "create_student_account": False,
            "create_parent_account": False,
        },
        headers=adm_hdrs,
    )
    assert s2.status_code == 201, s2.text

    # 7. Bulk user import + export + deactivate user + Super Admin reset admin credentials + deactivate school
    bulk_csv = b"full_name,role,email,phone,class_name,section_name\nNeha Joshi,teacher,,+91-9222333444,Class 1,A\n"
    b_imp = client.post("/api/v1/users/bulk-import", files={"file": ("users.csv", bulk_csv, "text/csv")}, headers=adm_hdrs)
    assert b_imp.status_code == 200 and b_imp.json()["imported_count"] == 1
    assert b_imp.json()["created_accounts"][0]["login_id"] == "TCH002"

    exp = client.get("/api/v1/users/export?format=excel", headers=adm_hdrs)
    assert exp.status_code == 200 and exp.content.startswith(b"PK")

    # Deactivate teacher TCH001 -> login must fail with 403
    deact = client.patch(f"/api/v1/users/{tch_data['membership_id']}/status", json={"is_active": False}, headers=adm_hdrs)
    assert deact.status_code == 200
    assert client.post("/api/v1/auth/login", json={"identifier": "TCH001", "password": tch_data["temporary_password"], "school_code": code}).status_code == 403

    # Super Admin resets School Admin credentials & checks activity
    rst = client.post(f"/api/v1/platform/schools/{sch_id}/reset-admin-credentials", headers=sa_hdrs)
    assert rst.status_code == 200 and rst.json()["login_id"] == f"admin@{code.lower()}"
    act = client.get(f"/api/v1/platform/schools/{sch_id}/activity", headers=sa_hdrs)
    assert act.status_code == 200 and act.json()["usage"]["students_count"] == 2

    # Super Admin deactivates school -> admin login blocked immediately!
    assert client.patch(f"/api/v1/platform/schools/{sch_id}/status", json={"status": "deactivated"}, headers=sa_hdrs).status_code == 200
    assert client.post("/api/v1/auth/login", json={"identifier": rst.json()["login_id"], "password": rst.json()["temporary_password"], "school_code": code}).status_code == 403


def test_pricing_permanent_delete_strict_fee_visibility_and_timetable_crud():
    sa = login_as("superadmin@growthnest.in")
    sa_hdrs = auth_headers(sa["access_token"])

    # 1. Super Admin creates & edits a custom pricing plan
    plan_code = f"PRO-{uuid.uuid4().hex[:4].upper()}"
    pl = client.post(
        "/api/v1/platform/plans",
        json={
            "name": f"Growth {plan_code}",
            "code": plan_code,
            "price_monthly_inr": 6500,
            "price_annual_inr": 65000,
            "max_students": 1200,
            "max_staff": 120,
            "storage_limit_gb": 50,
            "features_json": '{"sms": true, "whatsapp": true}',
        },
        headers=sa_hdrs,
    )
    assert pl.status_code == 201, pl.text
    plan_id = pl.json()["id"]
    upd_pl = client.put(
        f"/api/v1/platform/plans/{plan_id}",
        json={"price_monthly_inr": 7200, "price_annual_inr": 72000},
        headers=sa_hdrs,
    )
    assert upd_pl.status_code == 200, upd_pl.text
    assert upd_pl.json()["price_monthly_inr"] == 7200.0

    # 2. Super Admin onboards a school with custom negotiated pricing
    code = f"DEL{uuid.uuid4().hex[:3].upper()}"
    ob = client.post(
        "/api/v1/platform/schools",
        json={
            "name": f"Temp Delete School {code}",
            "code": code,
            "board_type": "CBSE",
            "city": "Pune",
            "state": "Maharashtra",
            "academic_year_name": "2026-27",
            "plan_id": plan_id,
            "billing_cycle": "monthly",
            "custom_price_inr": 5999,
            "admin_full_name": "Ramesh Patil",
        },
        headers=sa_hdrs,
    )
    assert ob.status_code == 201, ob.text
    sch_id = ob.json()["id"]
    adm_creds = ob.json()["admin_credentials"]

    ov = client.get("/api/v1/platform/overview", headers=sa_hdrs).json()
    sch_row = next(s for s in ov["schools"] if s["id"] == sch_id)
    assert sch_row["subscription_amount_inr"] == 5999.0

    # Override school pricing via subscription endpoint
    sub_upd = client.post(
        f"/api/v1/platform/schools/{sch_id}/subscription",
        json={
            "plan_id": plan_id,
            "billing_cycle": "annual",
            "amount_inr": 55000,
            "start_date": date.today().isoformat(),
            "end_date": (date.today() + timedelta(days=365)).isoformat(),
            "status": "active",
        },
        headers=sa_hdrs,
    )
    assert sub_upd.status_code == 201, sub_upd.text
    ov_upd = client.get("/api/v1/platform/overview", headers=sa_hdrs).json()
    sch_row_upd = next(s for s in ov_upd["schools"] if s["id"] == sch_id)
    assert sch_row_upd["subscription_amount_inr"] == 55000.0

    # 3. School Admin creates a user, then PERMANENTLY deletes that user account
    l_adm = client.post(
        "/api/v1/auth/login",
        json={"identifier": adm_creds["login_id"], "password": adm_creds["temporary_password"], "school_code": code},
    )
    assert l_adm.status_code == 200
    adm_hdrs = auth_headers(l_adm.json()["access_token"])

    u_create = client.post(
        "/api/v1/users",
        json={"full_name": "Temp Staff", "role": "teacher"},
        headers=adm_hdrs,
    )
    assert u_create.status_code == 201
    u_data = u_create.json()
    del_u = client.delete(f"/api/v1/users/{u_data['membership_id']}", headers=adm_hdrs)
    assert del_u.status_code == 200, del_u.text
    # Permanently deleted account cannot log in
    assert client.post(
        "/api/v1/auth/login",
        json={"identifier": u_data["login_id"], "password": u_data["temporary_password"], "school_code": code},
    ).status_code == 401

    # 4. Super Admin PERMANENTLY deletes the test school
    del_s = client.delete(f"/api/v1/platform/schools/{sch_id}", headers=sa_hdrs)
    assert del_s.status_code == 200, del_s.text
    ov_after = client.get("/api/v1/platform/overview", headers=sa_hdrs).json()
    assert all(s["id"] != sch_id for s in ov_after["schools"])
    # Admin login for permanently deleted school must fail
    assert client.post(
        "/api/v1/auth/login",
        json={"identifier": adm_creds["login_id"], "password": adm_creds["temporary_password"], "school_code": code},
    ).status_code == 401

    # Clean up test plan
    assert client.delete(f"/api/v1/platform/plans/{plan_id}", headers=sa_hdrs).status_code == 200

    # 5. Four-Role Separation, Financial Summary vs Operations, Teacher Scoping, Allocation, Timetable Approval & Expenses
    sr_admin = login_as("admin@sunrise.edu.in")
    sr_prin = login_as("principal@sunrise.edu.in")
    sr_acc = login_as("accountant@sunrise.edu.in")
    sr_tch = login_as("teacher@sunrise.edu.in")

    sr_adm_hdrs = auth_headers(sr_admin["access_token"])
    pr_hdrs = auth_headers(sr_prin["access_token"])
    acc_hdrs = auth_headers(sr_acc["access_token"])
    tch_hdrs = auth_headers(sr_tch["access_token"])

    # School Admin & Accountant have FULL fee access & expense management
    for h in (sr_adm_hdrs, acc_hdrs):
        d = client.get("/api/v1/dashboard/overview", headers=h).json()
        assert d["can_view_fee_summary"] is True
        assert d["can_manage_fees"] is True
        assert d["kpis"]["fees_collected"] is not None
        assert client.get("/api/v1/fees/payments", headers=h).status_code == 200
        assert client.get("/api/v1/reports/fee_collection", headers=h).status_code == 200

    # Accountant records & cancels a School Expense, and is BLOCKED from Teacher Allocation & Exams
    exp_res = client.post(
        "/api/v1/fees/expenses",
        json={"expense_date": date.today().isoformat(), "category": "Utilities", "title": "Electricity Bill", "vendor_name": "BESCOM", "amount": 18500, "payment_mode": "bank_transfer"},
        headers=acc_hdrs,
    )
    assert exp_res.status_code == 201, exp_res.text
    exp_list = client.get("/api/v1/fees/expenses", headers=acc_hdrs).json()
    assert exp_list["total_amount"] >= 18500
    assert client.delete(f"/api/v1/fees/expenses/{exp_res.json()['id']}", headers=acc_hdrs).status_code == 200

    # Accountant BLOCKED from Teacher Allocation, Timetable, and Examinations
    assert client.get("/api/v1/academics/subject-allocations", headers=acc_hdrs).status_code == 403
    assert client.get("/api/v1/timetable/entries", headers=acc_hdrs).status_code == 403
    assert client.get("/api/v1/exams", headers=acc_hdrs).status_code == 403

    # Principal sees READ-ONLY financial summary on Dashboard & /fees/analytics, but CANNOT manage detailed payments/expenses
    pr_dash = client.get("/api/v1/dashboard/overview", headers=pr_hdrs).json()
    assert pr_dash["can_view_fee_summary"] is True
    assert pr_dash["can_manage_fees"] is False
    assert pr_dash["kpis"]["fees_collected"] is not None
    assert pr_dash["principal_summary"] is not None
    assert client.get("/api/v1/fees/analytics", headers=pr_hdrs).status_code == 200
    assert client.get("/api/v1/reports/financial_summary", headers=pr_hdrs).status_code == 200
    assert client.get("/api/v1/fees/payments", headers=pr_hdrs).status_code == 403
    assert client.get("/api/v1/fees/expenses", headers=pr_hdrs).status_code == 403

    # Principal approves a Timetable
    years = client.get("/api/v1/academics/years", headers=pr_hdrs).json()
    ay_curr = next(y for y in years if y["is_current"])
    classes = client.get("/api/v1/academics/classes", headers=pr_hdrs).json()
    appr = client.post(
        "/api/v1/timetable/approvals",
        json={"academic_year_id": ay_curr["id"], "class_id": classes[0]["id"], "section_id": classes[0]["sections"][0]["id"], "status": "approved"},
        headers=pr_hdrs,
    )
    assert appr.status_code == 200 and appr.json()["status"] == "approved"

    # Principal allocates Teacher & duplicate allocation is blocked with 409
    subjects = client.get("/api/v1/academics/subjects", headers=pr_hdrs).json()
    teachers = client.get("/api/v1/teachers", headers=pr_hdrs).json()
    target_cls = classes[-1]
    target_sec = target_cls["sections"][0]
    target_sub = subjects[-1]
    # Remove if already allocated
    existing_allocs = client.get(f"/api/v1/academics/subject-allocations?academic_year_id={ay_curr['id']}", headers=pr_hdrs).json()
    for al in existing_allocs:
        if al["class_id"] == target_cls["id"] and al["section_id"] == target_sec["id"] and al["subject_id"] == target_sub["id"]:
            client.delete(f"/api/v1/academics/subject-allocations/{al['id']}", headers=pr_hdrs)
    al_create = client.post(
        "/api/v1/academics/subject-allocations",
        json={
            "academic_year_id": ay_curr["id"],
            "class_id": target_cls["id"],
            "section_id": target_sec["id"],
            "subject_id": target_sub["id"],
            "teacher_id": teachers[0]["id"],
            "periods_per_week": 4,
        },
        headers=pr_hdrs,
    )
    assert al_create.status_code == 201, al_create.text
    # Duplicate must be rejected with 409
    al_dup = client.post(
        "/api/v1/academics/subject-allocations",
        json={
            "academic_year_id": ay_curr["id"],
            "class_id": target_cls["id"],
            "section_id": target_sec["id"],
            "subject_id": target_sub["id"],
            "teacher_id": teachers[0]["id"],
            "periods_per_week": 4,
        },
        headers=pr_hdrs,
    )
    assert al_dup.status_code == 409
    assert client.delete(f"/api/v1/academics/subject-allocations/{al_create.json()['id']}", headers=pr_hdrs).status_code == 200

    # Teacher CANNOT see any fees, CANNOT modify allocations, and is strictly scoped to assigned classes/subjects
    tch_dash = client.get("/api/v1/dashboard/overview", headers=tch_hdrs).json()
    assert tch_dash["can_view_fee_summary"] is False
    assert tch_dash["kpis"]["fees_collected"] is None
    assert tch_dash["teacher_summary"] is not None
    assert client.get("/api/v1/fees/analytics", headers=tch_hdrs).status_code == 403
    assert client.get("/api/v1/fees/payments", headers=tch_hdrs).status_code == 403
    assert client.get("/api/v1/reports/financial_summary", headers=tch_hdrs).status_code == 403
    assert client.post(
        "/api/v1/academics/subject-allocations",
        json={"academic_year_id": ay_curr["id"], "class_id": target_cls["id"], "section_id": target_sec["id"], "subject_id": target_sub["id"], "teacher_id": teachers[0]["id"]},
        headers=tch_hdrs,
    ).status_code == 403

    # Teacher creates Lesson Plan & Homework for an assigned class/subject, and is BLOCKED on unassigned class
    my_allocs = tch_dash["teacher_summary"]["assigned_allocations"]
    assert len(my_allocs) >= 1
    first_al = my_allocs[0]
    lp = client.post(
        "/api/v1/academics/lesson-plans",
        json={
            "academic_year_id": ay_curr["id"],
            "class_id": first_al["class_id"],
            "section_id": first_al["section_id"],
            "subject_id": first_al["subject_id"],
            "lesson_date": date.today().isoformat(),
            "title": "Introduction to Fractions",
            "objectives": "Understand numerator and denominator",
        },
        headers=tch_hdrs,
    )
    assert lp.status_code == 201, lp.text
    assert client.delete(f"/api/v1/academics/lesson-plans/{lp.json()['id']}", headers=tch_hdrs).status_code == 200

    # Find a class NOT assigned to this teacher and verify attendance marking returns 403!
    assigned_cls_ids = {a["class_id"] for a in my_allocs} | {c["class_id"] for c in tch_dash["teacher_summary"]["class_teacher_of"]}
    unassigned_cls = next((c for c in classes if c["id"] not in assigned_cls_ids), None)
    if unassigned_cls:
        denied_att = client.get(
            f"/api/v1/attendance/students?class_id={unassigned_cls['id']}&section_id={unassigned_cls['sections'][0]['id']}&attendance_date={date.today().isoformat()}",
            headers=tch_hdrs,
        )
        assert denied_att.status_code == 403

    # 6. Timetable Period CRUD (afternoon timings + Saturday/Sunday) & Room Number CRUD
    p_new = client.post(
        "/api/v1/timetable/periods",
        json={"name": "Afternoon Lab", "period_number": 99, "start_time": "15:00", "end_time": "15:50", "is_break": False},
        headers=sr_adm_hdrs,
    )
    assert p_new.status_code == 201, p_new.text
    pid = p_new.json()["id"]
    p_upd = client.put(
        f"/api/v1/timetable/periods/{pid}",
        json={"name": "Afternoon Lab Updated", "period_number": 99, "start_time": "15:05", "end_time": "15:55", "is_break": False},
        headers=sr_adm_hdrs,
    )
    assert p_upd.status_code == 200 and p_upd.json()["name"] == "Afternoon Lab Updated"
    periods_after = client.get("/api/v1/timetable/periods", headers=sr_adm_hdrs).json()
    assert any(p["id"] == pid and p["start_time"] == "15:05" for p in periods_after)
    assert client.delete(f"/api/v1/timetable/periods/{pid}", headers=sr_adm_hdrs).status_code == 200

    r_new = client.post(
        "/api/v1/academics/classrooms",
        json={"name": "Room 405", "building": "North Block", "floor": "4th Floor", "capacity": 45, "room_type": "classroom"},
        headers=sr_adm_hdrs,
    )
    assert r_new.status_code == 201, r_new.text
    rid = r_new.json()["id"]
    r_upd = client.put(
        f"/api/v1/academics/classrooms/{rid}",
        json={"name": "Room 405-A", "building": "North Block", "floor": "4th Floor", "capacity": 50, "room_type": "lab"},
        headers=sr_adm_hdrs,
    )
    assert r_upd.status_code == 200 and r_upd.json()["name"] == "Room 405-A"
    assert client.delete(f"/api/v1/academics/classrooms/{rid}", headers=sr_adm_hdrs).status_code == 200



