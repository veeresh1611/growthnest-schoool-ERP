"""
Multi-School Demo Data Seeder for School ERP by GrowthNest.
Creates:
  1. Platform Super Admin (superadmin@growthnest.in / Admin@123)
  2. School 1: Sunrise Public School (CBSE, Bengaluru) — full multi-module dataset
  3. School 2: Oxford International School (ICSE, Pune) — independent tenant dataset
"""
from datetime import date, timedelta
from decimal import Decimal

from app.core.database import Base, SessionLocal, engine
from app.core.permissions import (
    ROLE_ACCOUNTANT,
    ROLE_HR_MANAGER,
    ROLE_LIBRARIAN,
    ROLE_PARENT,
    ROLE_PRINCIPAL,
    ROLE_SCHOOL_ADMIN,
    ROLE_STUDENT,
    ROLE_TEACHER,
    ROLE_TRANSPORT_MANAGER,
)
from app.core.security import hash_password
from app.services.account_service import generate_school_login_id
from app.models.academics import (
    AcademicCalendarEvent,
    AcademicYear,
    Classroom,
    ClassSubjectAllocation,
    ClassTeacher,
    CurriculumItem,
    HomeworkAssignment,
    SchoolBoardConfig,
    SchoolClass,
    Section,
    StudyMaterial,
    Subject,
    SyllabusTopic,
)
from app.models.attendance import LeaveRequest, StaffAttendance, StudentAttendance
from app.models.core import (
    AuditLog,
    PlatformAnnouncement,
    School,
    SchoolSetting,
    SchoolSubscription,
    SubscriptionPlan,
    User,
    UserSchoolMembership,
)
from app.models.exams import (
    Examination,
    ExamMark,
    ExamResult,
    ExamSchedule,
    ExamType,
    GradingScale,
    GradingScaleBand,
)
from app.models.fees import (
    FeeCategory,
    FeePayment,
    FeeStructure,
    FeeStructureItem,
    StudentFeeAccount,
)
from app.models.operations import (
    Announcement,
    Book,
    BookCategory,
    BookIssue,
    Circular,
    Department,
    Designation,
    Driver,
    MaintenanceRecord,
    PayrollRun,
    Payslip,
    PeriodConfig,
    PurchaseRecord,
    RouteStop,
    SalaryStructure,
    SchoolAsset,
    StaffProfile,
    StationeryItem,
    StudentTransportAllocation,
    TimetableEntry,
    TransportRoute,
    Vehicle,
)
from app.models.students import (
    AdmissionEnquiry,
    Student,
    StudentEnrollment,
    StudentMedicalRecord,
    StudentParentLink,
)


def _seed_school_full(
    db,
    school: School,
    plan: SubscriptionPlan,
    board_name: str,
    pass_pct: Decimal,
    domain: str,
    student_specs: list,
    teacher_specs: list,
    prefix: str,
):
    today = date.today()
    db.add(
        SchoolSubscription(
            school_id=school.id,
            plan_id=plan.id,
            status="active",
            billing_cycle="annual",
            amount_inr=plan.price_annual_inr,
            start_date=date(2026, 4, 1),
            end_date=date(2027, 3, 31),
        )
    )
    st_cfg = SchoolSetting(
        school_id=school.id,
        receipt_prefix=f"{prefix}/26-27/",
        receipt_next_seq=1050,
        receipt_footer="Computer-generated official fee receipt. Fees once remitted are subject to school refund norms.",
        receipt_show_powered_by=True,
        report_card_header=f"{school.name} — {board_name} Academic Progress Report",
        academic_start_month=4,
        student_portal_show_fees=True,
        late_fee_per_day=Decimal("25.00"),
        min_attendance_percent=Decimal("75.00"),
    )
    db.add(st_cfg)

    # Academic Years (previous closed + current active)
    ay_prev = AcademicYear(
        school_id=school.id,
        name="2025-26",
        start_date=date(2025, 4, 1),
        end_date=date(2026, 3, 31),
        is_current=False,
        status="closed",
    )
    ay_curr = AcademicYear(
        school_id=school.id,
        name="2026-27",
        start_date=date(2026, 4, 1),
        end_date=date(2027, 3, 31),
        is_current=True,
        status="active",
    )
    db.add_all([ay_prev, ay_curr])
    db.flush()

    db.add(
        SchoolBoardConfig(
            school_id=school.id,
            academic_year_id=ay_curr.id,
            board_name=board_name,
            affiliation_code=school.affiliation_no,
            grading_mode="percentage_and_grade",
            pass_percentage=pass_pct,
            term_structure="Two Terms (Half-Yearly & Annual)",
        )
    )

    # Core School Users (Admin, Principal, Accountant, Librarian, Transport, HR)
    def mk_user(email_local, name, phone, role, pwd="Admin@123"):
        email = f"{email_local}@{domain}"
        lid = generate_school_login_id(db, school, role)
        uname = f"{school.code.upper()}:{lid.upper()}" if "@" not in lid else lid.lower()
        u = User(email=email, username=uname, full_name=name, phone=phone, password_hash=hash_password(pwd), is_active=True, must_change_password=False)
        db.add(u)
        db.flush()
        db.add(UserSchoolMembership(user_id=u.id, school_id=school.id, login_id=lid, role=role, is_active=True, is_default=True))
        db.flush()
        return u

    admin_u = mk_user("admin", f"{school.code} School Admin", "+91-9845001001", ROLE_SCHOOL_ADMIN)
    mk_user("principal", school.principal_name or "Dr. Meera Iyer", "+91-9845001002", ROLE_PRINCIPAL)
    acc_u = mk_user("accountant", "Ramesh Kulkarni", "+91-9845001003", ROLE_ACCOUNTANT)
    mk_user("librarian", "Kavitha Nair", "+91-9845001004", ROLE_LIBRARIAN)
    mk_user("transport", "Suresh Gowda", "+91-9845001005", ROLE_TRANSPORT_MANAGER)
    mk_user("hr", "Priya Menon", "+91-9845001006", ROLE_HR_MANAGER)

    # Departments & Designations
    dept_acad = Department(school_id=school.id, name="Academics", code="ACAD")
    dept_admin = Department(school_id=school.id, name="Administration & Finance", code="ADMN")
    desig_pgt = Designation(school_id=school.id, name="Senior Teacher (PGT)", category="Teaching")
    desig_tgt = Designation(school_id=school.id, name="Trained Graduate Teacher (TGT)", category="Teaching")
    desig_acc = Designation(school_id=school.id, name="Accounts Officer", category="Admin")
    db.add_all([dept_acad, dept_admin, desig_pgt, desig_tgt, desig_acc])
    db.flush()

    # Teachers
    teachers = []
    for idx, (t_code, t_name, t_email_local, t_qual, t_spec, t_exp, t_sal) in enumerate(teacher_specs):
        tu = mk_user(t_email_local, t_name, f"+91-98450120{idx:02d}", ROLE_TEACHER)
        sp = StaffProfile(
            school_id=school.id,
            employee_code=t_code,
            user_id=tu.id,
            full_name=t_name,
            email=tu.email,
            phone=tu.phone,
            gender="Female" if idx % 2 == 0 else "Male",
            joining_date=date(2022, 6, 1),
            department_id=dept_acad.id,
            designation_id=desig_pgt.id if idx < 2 else desig_tgt.id,
            is_teaching=True,
            qualification=t_qual,
            experience_years=t_exp,
            specialization=t_spec,
        )
        db.add(sp)
        db.flush()
        db.add(
            SalaryStructure(
                school_id=school.id,
                staff_id=sp.id,
                basic_salary=Decimal(str(t_sal)),
                hra=Decimal(str(int(t_sal * 0.2))),
                da=Decimal("3500.00"),
                allowances=Decimal("2000.00"),
                pf_deduction=Decimal("1800.00"),
                tds_deduction=Decimal("1200.00"),
            )
        )
        teachers.append(sp)

    # Payroll run for last month
    pr = PayrollRun(school_id=school.id, month=11, year=2026, status="processed", processed_by_id=admin_u.id)
    db.add(pr)
    db.flush()
    total_payout = Decimal("0.00")
    for sp in teachers:
        gross = Decimal("48000.00")
        ded = Decimal("3000.00")
        net = gross - ded
        total_payout += net
        db.add(Payslip(school_id=school.id, payroll_run_id=pr.id, staff_id=sp.id, month=11, year=2026, gross_salary=gross, total_deductions=ded, net_salary=net))
    pr.total_net_payout = total_payout

    # Classes & Sections (Class 1 to Class 8)
    classes = []
    sections_by_cls = {}
    class_defs = [
        ("Class 1", "C1", 1, "Primary"),
        ("Class 2", "C2", 2, "Primary"),
        ("Class 3", "C3", 3, "Primary"),
        ("Class 5", "C5", 5, "Primary"),
        ("Class 8", "C8", 8, "Middle"),
        ("Class 10", "C10", 10, "Secondary"),
    ]
    for cname, ccode, corder, clevel in class_defs:
        c = SchoolClass(school_id=school.id, name=cname, code=ccode, display_order=corder, level=clevel)
        db.add(c)
        db.flush()
        sec_a = Section(school_id=school.id, class_id=c.id, name="A", capacity=40, room_number=f"R-{corder}01")
        sec_b = Section(school_id=school.id, class_id=c.id, name="B", capacity=40, room_number=f"R-{corder}02")
        db.add_all([sec_a, sec_b])
        db.flush()
        classes.append(c)
        sections_by_cls[c.id] = [sec_a, sec_b]

    # Subjects & Classrooms
    sub_defs = [
        ("Mathematics", "MATH", "Core"),
        ("Science", "SCI", "Core"),
        ("English", "ENG", "Language"),
        ("Social Studies", "SST", "Core"),
        ("Computer Science", "CS", "Elective"),
    ]
    subjects = []
    for sname, scode, stype in sub_defs:
        sub = Subject(school_id=school.id, name=sname, code=scode, subject_type=stype, default_max_marks=Decimal("100"), default_pass_marks=pass_pct)
        db.add(sub)
        subjects.append(sub)
    db.flush()

    rooms = []
    for i in range(1, 5):
        rm = Classroom(school_id=school.id, name=f"Room {100 + i}", building="Main Block", floor="1st Floor", capacity=40)
        db.add(rm)
        rooms.append(rm)
    db.flush()

    # Subject Allocations & Class Teachers
    for ci, c in enumerate(classes):
        sec_a = sections_by_cls[c.id][0]
        db.add(ClassTeacher(school_id=school.id, academic_year_id=ay_curr.id, class_id=c.id, section_id=sec_a.id, teacher_id=teachers[ci % len(teachers)].id))
        for si, sub in enumerate(subjects):
            db.add(
                ClassSubjectAllocation(
                    school_id=school.id,
                    academic_year_id=ay_curr.id,
                    class_id=c.id,
                    section_id=sec_a.id,
                    subject_id=sub.id,
                    teacher_id=teachers[(ci + si) % len(teachers)].id,
                    periods_per_week=5,
                )
            )

    # Curriculum, Syllabus, Homework, Study Materials, Calendar
    db.add(CurriculumItem(school_id=school.id, academic_year_id=ay_curr.id, class_id=classes[-1].id, subject_id=subjects[0].id, board_name=board_name, term="Term 1", unit_title="Quadratic Equations & Trigonometry", learning_objectives="Master algebraic roots and trigonometric identities."))
    db.add(SyllabusTopic(school_id=school.id, academic_year_id=ay_curr.id, class_id=classes[-1].id, subject_id=subjects[1].id, chapter_name="Chemical Reactions", topic_name="Balancing Redox Equations", target_date=date(2026, 9, 15), completion_percent=100, status="completed"))
    db.add(HomeworkAssignment(school_id=school.id, academic_year_id=ay_curr.id, class_id=classes[0].id, section_id=sections_by_cls[classes[0].id][0].id, subject_id=subjects[0].id, teacher_id=teachers[0].id, title="Practice Worksheet — Addition & Subtraction", description="Complete Exercise 4.2 questions 1 to 10 in your notebook.", assigned_date=today - timedelta(days=2), due_date=today + timedelta(days=3)))
    db.add(HomeworkAssignment(school_id=school.id, academic_year_id=ay_curr.id, class_id=classes[-1].id, section_id=sections_by_cls[classes[-1].id][0].id, subject_id=subjects[1].id, teacher_id=teachers[1].id, title="Lab Journal — Ohm's Law Experiment", description="Submit circuit diagram and observation table.", assigned_date=today - timedelta(days=1), due_date=today + timedelta(days=4)))
    db.add(StudyMaterial(school_id=school.id, academic_year_id=ay_curr.id, class_id=classes[-1].id, subject_id=subjects[0].id, uploaded_by_id=admin_u.id, title=f"{board_name} Class 10 Formula Handbook", description="Quick revision notes for board exams.", material_type="Notes"))

    cal_events = [
        ("Republic Day Celebration", "holiday", date(2027, 1, 26), True),
        ("Annual Science Exhibition", "event", today + timedelta(days=12), False),
        ("Parent-Teacher Meeting (Term 2)", "ptm", today + timedelta(days=18), False),
        ("Pre-Board Examinations Begin", "exam", today + timedelta(days=25), False),
        ("Annual Sports Day", "sports", today + timedelta(days=38), False),
    ]
    for title, etype, sdate, is_hol in cal_events:
        db.add(AcademicCalendarEvent(school_id=school.id, academic_year_id=ay_curr.id, title=title, event_type=etype, start_date=sdate, end_date=sdate, is_holiday=is_hol))

    # Timetable Periods & Entries (Full Indian School Day: 08:30 to 15:15, Mon-Sat)
    periods = []
    p_defs = [
        (1, "Period 1", "08:30", "09:15", False),
        (2, "Period 2", "09:15", "10:00", False),
        (3, "Short Break", "10:00", "10:20", True),
        (4, "Period 3", "10:20", "11:05", False),
        (5, "Period 4", "11:05", "11:50", False),
        (6, "Period 5", "11:50", "12:35", False),
        (7, "Lunch Break", "12:35", "13:15", True),
        (8, "Period 6", "13:15", "14:00", False),
        (9, "Period 7", "14:00", "14:45", False),
    ]
    for pno, pname, st_t, en_t, is_b in p_defs:
        p = PeriodConfig(school_id=school.id, period_number=pno, name=pname, start_time=st_t, end_time=en_t, is_break=is_b)
        db.add(p)
        periods.append(p)
    db.flush()

    teaching_periods = [p for p in periods if not p.is_break]
    for day in range(1, 7):  # Monday to Saturday
        for pi, per in enumerate(teaching_periods):
            db.add(
                TimetableEntry(
                    school_id=school.id,
                    academic_year_id=ay_curr.id,
                    class_id=classes[0].id,
                    section_id=sections_by_cls[classes[0].id][0].id,
                    day_of_week=day,
                    period_id=per.id,
                    subject_id=subjects[(day + pi) % len(subjects)].id,
                    teacher_id=teachers[(day + pi) % len(teachers)].id,
                    classroom_id=rooms[0].id,
                )
            )

    # Fee Categories & Fee Structures
    cat_tuition = FeeCategory(school_id=school.id, name="Tuition Fee", code="TUIT", category_type="tuition")
    cat_adm = FeeCategory(school_id=school.id, name="Admission & Development Fee", code="ADMF", category_type="admission", is_recurring=False)
    cat_exam = FeeCategory(school_id=school.id, name="Examination Fee", code="EXAM", category_type="examination")
    cat_lib = FeeCategory(school_id=school.id, name="Library & Lab Fee", code="LIBL", category_type="library")
    db.add_all([cat_tuition, cat_adm, cat_exam, cat_lib])
    db.flush()

    fs_by_class = {}
    for ci, c in enumerate(classes):
        tuition_amt = Decimal(str(32000 + ci * 4000))
        exam_amt = Decimal("3000.00")
        lib_amt = Decimal("2500.00")
        total = tuition_amt + exam_amt + lib_amt
        fs = FeeStructure(
            school_id=school.id,
            academic_year_id=ay_curr.id,
            class_id=c.id,
            name=f"{c.name} Annual Fee Plan (2026-27)",
            frequency="quarterly",
            total_amount=total,
            due_date=date(2026, 11, 15),
            is_active=True,
        )
        db.add(fs)
        db.flush()
        db.add_all([
            FeeStructureItem(school_id=school.id, fee_structure_id=fs.id, fee_category_id=cat_tuition.id, amount=tuition_amt, installment_label="Quarterly Tuition"),
            FeeStructureItem(school_id=school.id, fee_structure_id=fs.id, fee_category_id=cat_exam.id, amount=exam_amt, installment_label="Term Exams"),
            FeeStructureItem(school_id=school.id, fee_structure_id=fs.id, fee_category_id=cat_lib.id, amount=lib_amt, installment_label="Library & Smart Lab"),
        ])
        fs_by_class[c.id] = fs

    # Create a Parent account linked to first 2 students (multi-child family!) & a Student account
    parent_u = mk_user("parent", "Vikram Deshmukh", "+91-9845099001", ROLE_PARENT)
    student_u = mk_user("student", student_specs[0][0] + " " + student_specs[0][1], "+91-9845099002", ROLE_STUDENT)

    # Students, Enrollments, Attendance, Fee Accounts, Payments
    students = []
    payment_modes = ["upi", "bank_transfer", "cash", "online"]
    pay_months = [4, 5, 6, 7, 8, 9, 10, 11, 12]
    rcpt_seq = 1001

    for idx, (fname, lname, gender, cls_idx, adm_month, paid_ratio) in enumerate(student_specs):
        c = classes[cls_idx % len(classes)]
        sec = sections_by_cls[c.id][idx % 2]
        adm_no = f"{prefix}-2026-{idx + 1:03d}"
        st = Student(
            school_id=school.id,
            admission_number=adm_no,
            first_name=fname,
            last_name=lname,
            date_of_birth=date(2012 + (idx % 6), ((idx % 11) + 1), 10 + (idx % 15)),
            gender=gender,
            blood_group=["O+", "A+", "B+", "AB+"][idx % 4],
            address=f"#{14 + idx}, Vidya Nagar Main Road",
            city=school.city,
            state=school.state,
            pincode=school.pincode,
            father_name="Vikram Deshmukh" if idx < 2 else f"Mr. Rajesh {lname}",
            father_phone="+91-9845099001" if idx < 2 else f"+91-98801{idx:05d}",
            mother_name="Anjali Deshmukh" if idx < 2 else f"Mrs. Sunita {lname}",
            parent_email=parent_u.email if idx < 2 else f"parent{idx}@example.in",
            emergency_contact_name="Family Guardian",
            emergency_contact_phone=f"+91-98801{idx:05d}",
            admission_date=date(2026, adm_month, min(25, 5 + idx)),
            status="active",
            user_id=student_u.id if idx == 0 else None,
        )
        db.add(st)
        db.flush()
        students.append((st, c, sec))

        # Historical enrollment for prev year (for first 4 students) to demonstrate preserved history
        if idx < 4 and cls_idx > 0:
            prev_c = classes[cls_idx - 1]
            db.add(
                StudentEnrollment(
                    school_id=school.id,
                    student_id=st.id,
                    academic_year_id=ay_prev.id,
                    class_id=prev_c.id,
                    section_id=sections_by_cls[prev_c.id][0].id,
                    roll_number=str(idx + 1),
                    status="promoted",
                )
            )

        db.add(
            StudentEnrollment(
                school_id=school.id,
                student_id=st.id,
                academic_year_id=ay_curr.id,
                class_id=c.id,
                section_id=sec.id,
                roll_number=str(idx + 1),
                status="active",
            )
        )

        # Link first 2 students to the multi-child parent account
        if idx < 2:
            db.add(StudentParentLink(school_id=school.id, parent_user_id=parent_u.id, student_id=st.id, relationship_type="Father", is_primary=True))

        if idx == 0:
            db.add(StudentMedicalRecord(school_id=school.id, student_id=st.id, allergies="Mild peanut allergy", doctor_name="Dr. Ashok Rao", doctor_phone="+91-9845077700", special_support_needs="None"))

        # Fee Account & Realistic Payments across Apr-Dec
        fs = fs_by_class[c.id]
        concession = Decimal("2500.00") if idx % 5 == 0 else Decimal("0.00")
        net_fee = fs.total_amount - concession
        paid_amt = (net_fee * Decimal(str(paid_ratio))).quantize(Decimal("1"))
        balance = net_fee - paid_amt
        due_d = date(2026, 11, 15) if balance > 0 else date(2027, 2, 15)
        st_status = "paid" if balance == 0 else ("overdue" if due_d < today else ("partial" if paid_amt > 0 else "unpaid"))

        acc = StudentFeeAccount(
            school_id=school.id,
            academic_year_id=ay_curr.id,
            student_id=st.id,
            fee_structure_id=fs.id,
            total_fee=fs.total_amount,
            concession_amount=concession,
            paid_amount=paid_amt,
            balance_amount=balance,
            due_date=due_d,
            status=st_status,
        )
        db.add(acc)
        db.flush()

        if paid_amt > 0:
            # Split into 2 installments across months for rich monthly analytics
            first_part = (paid_amt * Decimal("0.55")).quantize(Decimal("1"))
            second_part = paid_amt - first_part
            m1 = pay_months[idx % 4]
            m2 = pay_months[4 + (idx % 5)]
            for part_idx, (amt, m) in enumerate([(first_part, m1), (second_part, m2)]):
                if amt <= 0:
                    continue
                pdate = date(2026, m, min(26, 6 + (idx % 18)))
                if part_idx == 1 and idx == 0:
                    pdate = today  # Today's collection shows live!
                db.add(
                    FeePayment(
                        school_id=school.id,
                        student_fee_account_id=acc.id,
                        student_id=st.id,
                        academic_year_id=ay_curr.id,
                        receipt_number=f"{prefix}/26-27/{rcpt_seq:05d}",
                        payment_date=pdate,
                        amount=amt,
                        payment_mode=payment_modes[(idx + part_idx) % len(payment_modes)],
                        transaction_ref=f"TXN{prefix}{rcpt_seq}",
                        collected_by_id=acc_u.id,
                        status="completed",
                        remarks=f"Installment {part_idx + 1} Fee Payment",
                    )
                )
                rcpt_seq += 1

        # Attendance records for last 10 school days
        for d_off in range(10):
            att_d = today - timedelta(days=d_off)
            if idx % 7 == 0 and d_off in (0, 2, 4, 6):
                att_status = "absent"  # creates realistic low-attendance alert!
            elif idx % 9 == 0 and d_off == 0:
                att_status = "late"
            elif idx % 11 == 0 and d_off == 1:
                att_status = "on_leave"
            else:
                att_status = "present"
            db.add(
                StudentAttendance(
                    school_id=school.id,
                    academic_year_id=ay_curr.id,
                    student_id=st.id,
                    class_id=c.id,
                    section_id=sec.id,
                    attendance_date=att_d,
                    status=att_status,
                    marked_by_id=teachers[0].user_id,
                )
            )

    st_cfg.receipt_next_seq = rcpt_seq

    # Admission Enquiries & Pending Leave Request
    db.add(AdmissionEnquiry(school_id=school.id, enquiry_no=f"ENQ-2026-001", student_name="Diya Kulkarni", parent_name="Sandeep Kulkarni", phone="+91-9900112233", target_class_id=classes[0].id, source="Website", status="visited", enquiry_date=today - timedelta(days=3), follow_up_date=today + timedelta(days=2)))
    db.add(AdmissionEnquiry(school_id=school.id, enquiry_no=f"ENQ-2026-002", student_name="Vihaan Joshi", parent_name="Manish Joshi", phone="+91-9900114455", target_class_id=classes[2].id, source="Referral", status="new", enquiry_date=today - timedelta(days=1), follow_up_date=today + timedelta(days=4)))
    db.add(LeaveRequest(school_id=school.id, requester_user_id=parent_u.id, requester_type="student", student_id=students[0][0].id, leave_type="Medical Leave", start_date=today + timedelta(days=2), end_date=today + timedelta(days=3), reason="Dental appointment", status="pending"))

    # Grading Scale & Examinations + Marks + Processed Results
    gs = GradingScale(
        school_id=school.id,
        academic_year_id=ay_curr.id,
        name=f"{board_name} Standard Grading (2026-27)",
        board_name=board_name,
        min_pass_percentage=pass_pct,
        require_all_subjects_pass=True,
        is_default=True,
    )
    db.add(gs)
    db.flush()
    bands = [
        ("A1", Decimal("91"), Decimal("100"), Decimal("10.0"), "Outstanding"),
        ("A2", Decimal("81"), Decimal("90.99"), Decimal("9.0"), "Excellent"),
        ("B1", Decimal("71"), Decimal("80.99"), Decimal("8.0"), "Very Good"),
        ("B2", Decimal("61"), Decimal("70.99"), Decimal("7.0"), "Good"),
        ("C1", Decimal("51"), Decimal("60.99"), Decimal("6.0"), "Satisfactory"),
        ("C2", Decimal("41"), Decimal("50.99"), Decimal("5.0"), "Average"),
        ("D", pass_pct, Decimal("40.99"), Decimal("4.0"), "Pass"),
        ("E", Decimal("0"), pass_pct - Decimal("0.01"), Decimal("0.0"), "Needs Improvement"),
    ]
    for g, mn, mx, gp, rem in bands:
        db.add(GradingScaleBand(school_id=school.id, grading_scale_id=gs.id, grade=g, min_percentage=mn, max_percentage=mx, grade_point=gp, remarks=rem))

    et_hy = ExamType(school_id=school.id, name="Half-Yearly Examination", code="HY", weightage_percent=Decimal("50"))
    et_ut = ExamType(school_id=school.id, name="Unit Test", code="UT", weightage_percent=Decimal("20"))
    db.add_all([et_hy, et_ut])
    db.flush()

    exam = Examination(
        school_id=school.id,
        academic_year_id=ay_curr.id,
        exam_type_id=et_hy.id,
        grading_scale_id=gs.id,
        name="Half-Yearly Examination 2026-27",
        start_date=date(2026, 10, 5),
        end_date=date(2026, 10, 18),
        status="published",
    )
    db.add(exam)
    db.flush()

    for c in classes[:4]:
        cls_students = [st for st, sc, _ in students if sc.id == c.id]
        if not cls_students:
            continue
        scheds = []
        for si, sub in enumerate(subjects[:4]):
            sc = ExamSchedule(
                school_id=school.id,
                examination_id=exam.id,
                class_id=c.id,
                subject_id=sub.id,
                exam_date=date(2026, 10, 5 + si * 2),
                max_marks=Decimal("100"),
                pass_marks=pass_pct,
            )
            db.add(sc)
            scheds.append(sc)
        db.flush()

        for st_idx, st in enumerate(cls_students):
            tot_obt = Decimal("0")
            tot_max = Decimal("0")
            for s_idx, sc in enumerate(scheds):
                score = Decimal(str(min(98, 62 + ((st_idx * 7 + s_idx * 5) % 35))))
                db.add(ExamMark(school_id=school.id, examination_id=exam.id, exam_schedule_id=sc.id, student_id=st.id, marks_obtained=score, status="verified", entered_by_id=teachers[0].user_id, verified_by_id=admin_u.id))
                tot_obt += score
                tot_max += sc.max_marks
            pct = (tot_obt / tot_max * Decimal("100")).quantize(Decimal("0.01"))
            grade = "A1" if pct >= 91 else ("A2" if pct >= 81 else ("B1" if pct >= 71 else "B2"))
            enr = [sec for s2, c2, sec in students if s2.id == st.id][0]
            db.add(ExamResult(school_id=school.id, examination_id=exam.id, student_id=st.id, class_id=c.id, section_id=enr.id, total_max_marks=tot_max, total_obtained_marks=tot_obt, percentage=pct, grade=grade, grade_point=Decimal("9.0"), result_status="PASS", rank_in_class=st_idx + 1))

    # Library, Transport, Inventory, Communication
    bcat = BookCategory(school_id=school.id, name="Science & Reference", description="NCERT & Olympiad reference books")
    db.add(bcat)
    db.flush()
    b1 = Book(school_id=school.id, category_id=bcat.id, isbn="978-8174506344", title="Concepts of Physics Vol. 1", author="H.C. Verma", publisher="Bharati Bhawan", rack_location="R-A1", total_copies=12, available_copies=11)
    b2 = Book(school_id=school.id, category_id=bcat.id, isbn="978-9352531234", title="Mathematics Olympiad Workbook", author="R.D. Sharma", publisher="Dhanpat Rai", rack_location="R-B2", total_copies=15, available_copies=15)
    db.add_all([b1, b2])
    db.flush()
    db.add(BookIssue(school_id=school.id, book_id=b1.id, student_id=students[0][0].id, issue_date=today - timedelta(days=5), due_date=today + timedelta(days=9), status="issued"))

    v1 = Vehicle(school_id=school.id, registration_no=f"KA-01-GN-{1010 if prefix=='SPS' else 2020}", vehicle_type="AC School Bus", capacity=42, insurance_expiry=date(2027, 6, 30), fitness_expiry=date(2027, 8, 15))
    db.add(v1)
    db.flush()
    d1 = Driver(school_id=school.id, full_name="Mahesh Kumar", phone="+91-9845055511", license_number="KA012020004567", vehicle_id=v1.id)
    db.add(d1)
    db.flush()
    r1 = TransportRoute(school_id=school.id, name="Route 1 — Indiranagar to Campus", route_code="RT-01", vehicle_id=v1.id, driver_id=d1.id, monthly_fee_inr=Decimal("1800.00"))
    db.add(r1)
    db.flush()
    s1 = RouteStop(school_id=school.id, route_id=r1.id, stop_name="Indiranagar 100ft Rd", pickup_time="07:35", drop_time="15:45", stop_order=1, monthly_fee_inr=Decimal("1800.00"))
    db.add(s1)
    db.flush()
    db.add(StudentTransportAllocation(school_id=school.id, academic_year_id=ay_curr.id, student_id=students[0][0].id, route_id=r1.id, stop_id=s1.id, monthly_fee_inr=Decimal("1800.00")))

    asset1 = SchoolAsset(school_id=school.id, asset_code=f"{prefix}-IT-01", name="Interactive Smart Board 75-inch", item_type="IT", location="Smart Room 101", purchase_date=date(2025, 5, 10), purchase_cost_inr=Decimal("145000.00"), quantity=4)
    db.add(asset1)
    db.flush()
    db.add(StationeryItem(school_id=school.id, name="A4 Exam Answer Booklets (Pack of 100)", sku="STN-A4-100", unit="Packs", quantity_in_stock=18, reorder_level=10, unit_cost_inr=Decimal("450.00")))
    db.add(PurchaseRecord(school_id=school.id, invoice_no=f"INV-{prefix}-881", vendor_name="Vidya Educational Supplies", item_description="Lab Microscopes & Glassware", quantity=10, total_cost_inr=Decimal("68000.00"), purchase_date=date(2026, 7, 12)))
    db.add(MaintenanceRecord(school_id=school.id, asset_id=asset1.id, maintenance_date=date(2026, 9, 2), issue_description="Annual calibration & firmware update", vendor_or_technician="EduTech Care", cost_inr=Decimal("2500.00")))

    db.add(Announcement(school_id=school.id, title="Term 2 Fee Installment Window Open", content="Parents are requested to remit Term 2 fees via UPI, Bank Transfer, or the School Accounts Office before the due date.", audience="parents", priority="important", published_by_id=admin_u.id))
    db.add(Announcement(school_id=school.id, title="Annual Science Exhibition Registrations", content="Students from Class 5 to Class 10 may submit project abstracts to their Science teachers by Friday.", audience="all", priority="normal", published_by_id=admin_u.id))
    db.add(Circular(school_id=school.id, circular_no=f"{prefix}/CIR/2026/14", title="Winter Uniform Guidelines", body="All students are requested to wear full winter school uniform starting November 15.", audience="all", issue_date=date(2026, 11, 1)))
    db.add(AuditLog(school_id=school.id, user_id=admin_u.id, action="school.demo_initialized", entity_type="school", entity_id=school.id, details="Demo school dataset seeded"))


def seed_demo_data() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(User).filter(User.email == "superadmin@growthnest.in").first():
            print("Demo data already seeded. Skipping.")
            return

        # 1. Platform Super Admin
        super_admin = User(
            email="superadmin@growthnest.in",
            full_name="GrowthNest Platform Owner",
            phone="+91-9800000001",
            password_hash=hash_password("Admin@123"),
            is_active=True,
            is_platform_super_admin=True,
        )
        db.add(super_admin)

        # 2. Subscription Plans
        p_starter = SubscriptionPlan(name="Starter School", code="STARTER", price_monthly_inr=Decimal("4999"), price_annual_inr=Decimal("49999"), max_students=500, max_staff=50, max_storage_gb=10)
        p_growth = SubscriptionPlan(name="Growth Campus", code="GROWTH", price_monthly_inr=Decimal("9999"), price_annual_inr=Decimal("99999"), max_students=2000, max_staff=200, max_storage_gb=50)
        p_ent = SubscriptionPlan(name="Enterprise Multi-Branch", code="ENTERPRISE", price_monthly_inr=Decimal("19999"), price_annual_inr=Decimal("199999"), max_students=10000, max_staff=1000, max_storage_gb=250)
        db.add_all([p_starter, p_growth, p_ent])
        db.flush()

        # 3. Platform Announcement
        db.add(PlatformAnnouncement(title="Welcome to School ERP by GrowthNest v1.0", body="Multi-school isolation, white-label school branding, and automated Indian fee receipts are live.", severity="info", created_by_id=super_admin.id))

        # 4. School 1: Sunrise Public School (CBSE)
        sunrise = School(
            code="SPS",
            slug="sunrise-public-school",
            name="Sunrise Public School",
            tagline="Nurturing Excellence & Character",
            board_type="CBSE",
            affiliation_no="CBSE/830452",
            udise_code="29200104512",
            registration_no="KA-EDU-2012-441",
            address="45, Whitefield Main Road, Brookefield",
            city="Bengaluru",
            state="Karnataka",
            pincode="560066",
            phone="+91-80-41234567",
            email="office@sunrise.edu.in",
            website="https://sunrisepublic.edu.in",
            principal_name="Dr. Meera Iyer",
            status="active",
        )
        db.add(sunrise)
        db.flush()

        sunrise_teachers = [
            ("SPS-T01", "Ananya Sharma", "teacher", "M.Sc., B.Ed.", "Mathematics", 9, 44000),
            ("SPS-T02", "Dr. Karthik Subramanian", "karthik", "Ph.D. Physics", "Science", 12, 52000),
            ("SPS-T03", "Neha Verma", "neha", "M.A. English, B.Ed.", "English Literature", 7, 38000),
            ("SPS-T04", "Arjun Nair", "arjun", "MCA, B.Ed.", "Computer Science", 6, 40000),
        ]
        sunrise_students = [
            ("Aarav", "Deshmukh", "Male", 0, 4, 1.0),
            ("Anika", "Deshmukh", "Female", 2, 4, 0.75),
            ("Vivaan", "Patel", "Male", 0, 4, 0.65),
            ("Saanvi", "Reddy", "Female", 0, 5, 1.0),
            ("Reyansh", "Nair", "Male", 1, 4, 0.50),
            ("Myra", "Kulkarni", "Female", 1, 5, 1.0),
            ("Aditya", "Iyer", "Male", 1, 6, 0.80),
            ("Diya", "Menon", "Female", 2, 4, 0.40),
            ("Kabir", "Sharma", "Male", 2, 5, 1.0),
            ("Ira", "Gupta", "Female", 2, 7, 0.70),
            ("Arnav", "Joshi", "Male", 3, 4, 1.0),
            ("Pari", "Rao", "Female", 3, 6, 0.60),
            ("Ishaan", "Shetty", "Male", 3, 8, 0.0),
            ("Aadhya", "Bhat", "Female", 3, 4, 1.0),
            ("Shaurya", "Verma", "Male", 4, 4, 0.85),
            ("Navya", "Pillai", "Female", 4, 5, 0.50),
            ("Rohan", "Chatterjee", "Male", 4, 9, 1.0),
            ("Meera", "Krishnan", "Female", 5, 4, 1.0),
            ("Dev", "Malhotra", "Male", 5, 4, 0.75),
            ("Tara", "Singhania", "Female", 5, 6, 0.45),
        ]
        _seed_school_full(db, sunrise, p_growth, "CBSE", Decimal("33.00"), "sunrise.edu.in", sunrise_students, sunrise_teachers, "SPS")

        # 5. School 2: Oxford International School (ICSE) — Strict Isolation Verification School
        oxford = School(
            code="OIS",
            slug="oxford-international-school",
            name="Oxford International School",
            tagline="Global Outlook, Indian Values",
            board_type="ICSE",
            affiliation_no="CISCE/MH192",
            udise_code="27250908821",
            registration_no="MH-EDU-2015-992",
            address="Plot 18, Baner-Pashan Link Road",
            city="Pune",
            state="Maharashtra",
            pincode="411045",
            phone="+91-20-27298800",
            email="admissions@oxford.edu.in",
            website="https://oxfordinternational.edu.in",
            principal_name="Prof. Rajeshwari Gokhale",
            status="active",
        )
        db.add(oxford)
        db.flush()

        oxford_teachers = [
            ("OIS-T01", "Siddharth Gokhale", "teacher", "M.Sc. Maths, B.Ed.", "Mathematics", 11, 48000),
            ("OIS-T02", "Shruti Deshpande", "shruti", "M.Sc. Chemistry", "Science", 8, 43000),
            ("OIS-T03", "Ritu Malhotra", "ritu", "M.A., B.Ed.", "English", 10, 45000),
        ]
        oxford_students = [
            ("Atharva", "Jadhav", "Male", 0, 4, 1.0),
            ("Siya", "Jadhav", "Female", 2, 4, 0.60),
            ("Pranav", "Kulkarni", "Male", 1, 5, 0.80),
            ("Riya", "Patil", "Female", 3, 4, 1.0),
            ("Om", "Shinde", "Male", 4, 6, 0.40),
            ("Tanvi", "Bhosale", "Female", 5, 4, 1.0),
            ("Yash", "Sawant", "Male", 3, 7, 0.0),
            ("Nisha", "Kamble", "Female", 1, 8, 0.70),
        ]
        _seed_school_full(db, oxford, p_ent, "ICSE", Decimal("35.00"), "oxford.edu.in", oxford_students, oxford_teachers, "OIS")

        db.commit()
        print("Successfully seeded School ERP by GrowthNest demo data (Platform Admin + Sunrise Public School + Oxford International School).")
    finally:
        db.close()


if __name__ == "__main__":
    seed_demo_data()
