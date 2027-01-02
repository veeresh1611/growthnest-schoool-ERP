"""
Generates docs/School_ERP_Simple_User_Guide.pdf
Clean, friendly, non-technical Quick User Guide for GrowthNest owners, friends,
school principals, admins, teachers, and accountants — with live screenshots.
"""
from datetime import date
from pathlib import Path

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas as pdf_canvas
from reportlab.platypus import (
    Image as RLImage,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
SHOTS = DOCS / "screenshots"
LOGO_PATH = ROOT / "frontend" / "public" / "growthnest-logo.jpg"
OUT_PDF = DOCS / "School_ERP_Simple_User_Guide.pdf"

NAVY = colors.HexColor("#0F2942")
GREEN = colors.HexColor("#0E4D2E")
GREEN_LIGHT = colors.HexColor("#E8F3EC")
GOLD = colors.HexColor("#C88B18")
GOLD_LIGHT = colors.HexColor("#FDF6E7")
SLATE_900 = colors.HexColor("#0F172A")
SLATE_700 = colors.HexColor("#334155")
SLATE_500 = colors.HexColor("#64748B")
SLATE_200 = colors.HexColor("#E2E8F0")
SLATE_50 = colors.HexColor("#F8FAFC")
WHITE = colors.white

PAGE_W, PAGE_H = A4
CONTENT_W = PAGE_W - 32 * mm


class GuideCanvas(pdf_canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._pages = []

    def showPage(self):
        self._pages.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._pages)
        for state in self._pages:
            self.__dict__.update(state)
            self._chrome(total)
            super().showPage()
        super().save()

    def _chrome(self, total):
        p = self._pageNumber
        self.saveState()
        if p == 1:
            self.setFillColor(GREEN)
            self.rect(0, 0, PAGE_W, 13 * mm, fill=1, stroke=0)
            self.setFillColor(WHITE)
            self.setFont("Helvetica", 8.5)
            self.drawString(16 * mm, 5 * mm, "School ERP by GrowthNest  |  Simple User Guide")
            self.drawRightString(PAGE_W - 16 * mm, 5 * mm, f"Updated: {date.today().strftime('%d-%m-%Y')}")
        else:
            self.setStrokeColor(SLATE_200)
            self.setLineWidth(0.6)
            self.line(16 * mm, PAGE_H - 13 * mm, PAGE_W - 16 * mm, PAGE_H - 13 * mm)
            self.line(16 * mm, 13 * mm, PAGE_W - 16 * mm, 13 * mm)
            self.setFillColor(SLATE_500)
            self.setFont("Helvetica-Bold", 8)
            self.drawString(16 * mm, PAGE_H - 10.5 * mm, "SCHOOL ERP BY GROWTHNEST")
            self.setFont("Helvetica", 8)
            self.drawRightString(PAGE_W - 16 * mm, PAGE_H - 10.5 * mm, "Simple User & Onboarding Guide")
            self.drawString(16 * mm, 8.5 * mm, "Easy Step-by-Step Guide for School Teams & Demo Viewers")
            self.setFillColor(NAVY)
            self.setFont("Helvetica-Bold", 8)
            self.drawRightString(PAGE_W - 16 * mm, 8.5 * mm, f"Page {p} of {total}")
        self.restoreState()


def styles():
    base = getSampleStyleSheet()
    s = {}
    s["cover_sub"] = ParagraphStyle("cs", parent=base["Normal"], fontName="Helvetica", fontSize=10.5, textColor=colors.HexColor("#CBD5E1"), leading=15)
    s["h1"] = ParagraphStyle("h1", parent=base["Heading1"], fontName="Helvetica-Bold", fontSize=13.5, textColor=NAVY, spaceBefore=8, spaceAfter=5, leading=18)
    s["h2"] = ParagraphStyle("h2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=10.8, textColor=GREEN, spaceBefore=7, spaceAfter=3, leading=14)
    s["body"] = ParagraphStyle("bd", parent=base["Normal"], fontName="Helvetica", fontSize=9.2, textColor=SLATE_700, leading=13.5, spaceAfter=4)
    s["step"] = ParagraphStyle("st", parent=s["body"], leftIndent=12, bulletIndent=3, spaceAfter=3.5)
    s["cap"] = ParagraphStyle("cap", parent=base["Normal"], fontName="Helvetica-Oblique", fontSize=8, textColor=SLATE_500, alignment=TA_CENTER, spaceBefore=3, spaceAfter=7)
    s["th"] = ParagraphStyle("th", parent=base["Normal"], fontName="Helvetica-Bold", fontSize=8.2, textColor=WHITE, leading=10.5)
    s["td"] = ParagraphStyle("td", parent=base["Normal"], fontName="Helvetica", fontSize=8.1, textColor=SLATE_700, leading=11)
    s["callout"] = ParagraphStyle("cal", parent=base["Normal"], fontName="Helvetica", fontSize=8.6, textColor=NAVY, leading=12.5)
    return s


def banner(title, sub=""):
    rows = [[Paragraph(f"<font color='#FFFFFF'><b>{title}</b></font>", ParagraphStyle("bn", fontName="Helvetica-Bold", fontSize=12, textColor=WHITE, leading=15))]]
    if sub:
        rows.append([Paragraph(sub, ParagraphStyle("bns", fontName="Helvetica", fontSize=8.3, textColor=colors.HexColor("#CBD5E1"), leading=11))])
    t = Table(rows, colWidths=[CONTENT_W])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), NAVY),
        ("LINEBELOW", (0, -1), (-1, -1), 2, GOLD),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (0, 0), 7),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 7),
        ("TOPPADDING", (0, 1), (0, -1), 1),
    ]))
    return KeepTogether([Spacer(1, 3), t, Spacer(1, 6)])


def tip_box(st, title, text, bg=GREEN_LIGHT, border=GREEN):
    t = Table([[Paragraph(f"<b>{title}:</b> {text}", st["callout"])]], colWidths=[CONTENT_W])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), bg),
        ("LINEBEFORE", (0, 0), (0, -1), 3.5, border),
        ("BOX", (0, 0), (-1, -1), 0.5, SLATE_200),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    return KeepTogether([t, Spacer(1, 6)])


def tbl(st, headers, rows, widths, header_bg=NAVY):
    data = [[Paragraph(h, st["th"]) for h in headers]]
    for r in rows:
        data.append([Paragraph(str(c), st["td"]) for c in r])
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), header_bg),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [WHITE, SLATE_50]),
        ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5.5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5.5),
        ("TOPPADDING", (0, 0), (-1, -1), 4.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
    ]))
    return t


def shot(st, name, caption, max_h_mm=78):
    p = SHOTS / name
    if not p.exists():
        return Spacer(1, 1)
    with PILImage.open(p) as im:
        iw, ih = im.size
    w = CONTENT_W - 6 * mm
    h = w * (ih / float(iw))
    if h > max_h_mm * mm:
        h = max_h_mm * mm
        w = h / (ih / float(iw))
    box = Table([[RLImage(str(p), width=w, height=h)]], colWidths=[CONTENT_W])
    box.setStyle(TableStyle([
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("BOX", (0, 0), (-1, -1), 0.8, SLATE_200),
        ("BACKGROUND", (0, 0), (-1, -1), SLATE_50),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return KeepTogether([Spacer(1, 3), box, Paragraph(caption, st["cap"])])


def build():
    st = styles()
    doc = SimpleDocTemplate(
        str(OUT_PDF),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=17 * mm,
        bottomMargin=17 * mm,
        title="School ERP by GrowthNest — Simple User Guide",
        author="GrowthNest",
    )
    story = []

    # ---- PAGE 1: COVER + QUICK LOGIN ----
    title_block = Paragraph(
        "<font color='#C88B18'><b>SIMPLE USER &amp; ONBOARDING GUIDE</b></font><br/><br/>"
        "<font size='21' color='#FFFFFF'><b>School ERP by GrowthNest</b></font><br/><br/>"
        "<font size='10' color='#CBD5E1'>Easy step-by-step guide to logging in, onboarding new schools, "
        "setting prices, creating staff accounts, and running daily school operations.</font>",
        st["cover_sub"],
    )
    if LOGO_PATH.exists():
        hdr = Table([[RLImage(str(LOGO_PATH), width=24 * mm, height=24 * mm), title_block]], colWidths=[30 * mm, CONTENT_W - 30 * mm])
    else:
        hdr = Table([[title_block]], colWidths=[CONTENT_W])
    hdr.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), NAVY),
        ("LINEBELOW", (0, 0), (-1, -1), 3, GOLD),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 13),
        ("RIGHTPADDING", (0, 0), (-1, -1), 13),
        ("TOPPADDING", (0, 0), (-1, -1), 15),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 15),
    ]))
    story.append(hdr)
    story.append(Spacer(1, 6))

    story.append(Paragraph("1. How to Open &amp; Sign In", st["h1"]))
    story.append(Paragraph(
        "Open the website link in any browser (Chrome, Edge, Safari, or mobile browser). Enter your <b>Login ID</b> "
        "(no Gmail needed), <b>Password</b>, and <b>School Code</b> (leave School Code empty only for Platform Super Admin). "
        "On the Login page, you can also tap any of the <b>Demo Quick-Fill</b> buttons at the bottom.",
        st["body"],
    ))
    story.append(tbl(
        st,
        ["Role", "Login ID", "School Code", "Password", "What You Can Do"],
        [
            ["<b>Platform Super Admin</b>\n(GrowthNest Owner)", "superadmin@growthnest.in", "(Leave blank)", "Admin@123", "Add new schools, set prices, suspend or delete schools, reset admin logins"],
            ["<b>School Admin</b>\n(Sunrise School)", "admin@sps", "SPS", "Admin@123", "Upload school logo, add staff & users, admit students, setup classes/subjects"],
            ["<b>Principal</b>\n(Sunrise School)", "PRI001", "SPS", "Admin@123", "Assign teachers to classes/subjects, approve timetables, leaves, exams, fee summary"],
            ["<b>Teacher</b>\n(Sunrise School)", "TCH001", "SPS", "Admin@123", "View today's timetable, mark daily attendance, lesson plans, homework, exam marks"],
            ["<b>Accountant</b>\n(Sunrise School)", "ACC001", "SPS", "Admin@123", "Collect fees, print branded PDF receipts, defaulters, refunds, school expenses"],
            ["<b>Oxford Admin</b>\n(2nd Demo School)", "admin@ois", "OIS", "Admin@123", "Completely separate school — proves schools never see each other's data"],
        ],
        [34 * mm, 36 * mm, 20 * mm, 20 * mm, CONTENT_W - 110 * mm],
        header_bg=GREEN,
    ))
    story.append(Spacer(1, 4))
    story.append(shot(st, "01_login_page.png", "Login Screen — One simple login for Super Admin, School Admin, Principal, Teacher & Accountant.", max_h_mm=78))
    story.append(PageBreak())

    # ---- PAGE 2: SUPER ADMIN & SCHOOL ONBOARDING ----
    story.append(banner("2. Platform Super Admin — Onboarding Schools & Pricing", "How the SaaS Owner adds a new school, sets pricing, and controls client accounts"))
    story.append(Paragraph("Sign in as <b>superadmin@growthnest.in</b> (Password: <b>Admin@123</b>, School Code blank) to open the <b>Platform Console</b>.", st["body"]))
    story.append(Paragraph("How to Onboard a Brand-New School (Takes 1 Minute)", st["h2"]))
    for n, txt in [
        ("1.", "Click the green <b>+ Onboard New School</b> button."),
        ("2.", "<b>Step 1 (School Info):</b> Enter School Name (e.g., <i>Green Valley School</i>), a short unique <b>School Code</b> (e.g., <b>GVS</b>), Board (CBSE / ICSE / State Board), City, State &amp; Phone."),
        ("3.", "<b>Step 2 (Academic Year &amp; Price):</b> Pick the Academic Year (e.g., 2026-27), choose a Subscription Plan, and optionally type a <b>Custom Price (Rs.)</b> negotiated with that school."),
        ("4.", "<b>Step 3 (School Admin Login):</b> Type the School Admin's Full Name (email &amp; phone are optional) and click <b>Complete Onboarding</b>."),
        ("5.", "A popup shows the school's ready-to-use <b>School Code</b>, <b>Login ID (admin@gvs)</b>, and <b>Temporary Password</b>. Click <b>Copy</b> and WhatsApp/email it to the school!"),
    ]:
        story.append(Paragraph(f"<b>{n}</b> {txt}", st["step"]))

    story.append(Paragraph("How to Control Pricing &amp; School Accounts", st["h2"]))
    for txt in [
        "<b>Edit Your Pricing Plans:</b> Open the <b>Subscription Plans</b> tab → click <b>+ Create Pricing Plan</b> or <b>Edit Price</b> on any card to set monthly/annual Rs. rates and student/staff limits.",
        "<b>Custom Price per School:</b> On the <b>Schools</b> tab, click the <b>Price Tag</b> icon beside any school to change its plan or custom Rs. rate.",
        "<b>Suspend / Activate / Reset Password / Permanently Delete:</b> Use the action icons in each school row to pause access if fees are unpaid, reset a forgotten admin password, or permanently delete a test/closed school.",
    ]:
        story.append(Paragraph(f"• {txt}", st["step"]))
    story.append(shot(st, "02_platform_super_admin.png", "Platform Super Admin Console — Live SaaS KPIs, registered schools, and editable Subscription Plans.", max_h_mm=92))
    story.append(PageBreak())

    # ---- PAGE 3: FIRST-TIME SCHOOL SETUP & USERS ----
    story.append(banner("3. New School First-Day Setup (School Admin)", "How a newly onboarded school sets its own logo, classes, staff logins & students"))
    story.append(Paragraph("When the new school logs in with <b>admin@code</b> + Temporary Password, the site asks them to set their own permanent password (8+ characters). Then follow these 5 simple steps:", st["body"]))
    for n, txt in [
        ("1.", "<b>Upload School Logo &amp; Signature:</b> Open <b>Settings → School Profile &amp; Branding</b> → upload your school's Logo and Authorized Signature (PNG/JPG). They immediately appear in the sidebar and on every printed Fee Receipt &amp; Report Card."),
        ("2.", "<b>Set Receipt Prefix &amp; Rules:</b> Open <b>Settings → Academic &amp; Receipt Rules</b> to set your receipt numbering (e.g., <i>GVS/26-27/</i>), footer message, and minimum attendance %."),
        ("3.", "<b>Add Classes, Sections &amp; Subjects:</b> Open <b>Academics</b> and use the top-right <b>+ Class</b>, <b>+ Section</b>, and <b>+ Subject</b> buttons."),
        ("4.", "<b>Create Staff Accounts (No Gmail Needed!):</b> Open <b>Settings → User Accounts &amp; Roles → + Add User</b> (or <b>Staff &amp; HR → Register Teacher</b>). Pick Principal, Teacher, or Accountant and click Create — the ERP automatically gives them an ID like <b>PRI001</b>, <b>TCH001</b>, or <b>ACC001</b> + temporary password. You can also <b>Reset Password</b>, <b>Deactivate</b>, or <b>Permanently Delete</b> any account anytime."),
        ("5.", "<b>Admit Students:</b> Open <b>Students &amp; Admissions → + Admit Student</b> to register students one by one, or use <b>Bulk CSV / Excel Import</b> to upload an entire class in seconds."),
    ]:
        story.append(Paragraph(f"<b>{n}</b> {txt}", st["step"]))
    story.append(shot(st, "10_settings_users_rbac.png", "Settings → User Accounts & Roles — Automatic Login IDs (TCH001, ACC001, PRI001), Password Reset & Permanent Delete.", max_h_mm=84))
    story.append(PageBreak())

    # ---- PAGE 4: TEACHER ALLOCATION & TIMETABLE ----
    story.append(banner("4. Assigning Teachers &amp; Building Timetables (Principal / Admin)", "Connecting teachers to classes and setting up flexible school timings & rooms"))
    story.append(Paragraph("<b>Step A — Assign Teachers to Classes &amp; Subjects:</b> Open <b>Academics → Teacher Allocation</b>.", st["body"]))
    for txt in [
        "Pick <b>Class</b>, <b>Section</b>, <b>Subject</b>, <b>Teacher</b>, and <b>Periods/Week</b> → click <b>Allocate Teacher</b>.",
        "You can assign multiple subjects and classes to the same teacher; duplicate assignments for the same class/section/subject are automatically prevented.",
        "Use the <b>Assign Class Teacher</b> card on the right to pick each section's homeroom teacher.",
        "Once assigned, that teacher automatically sees <b>only their own classes and students</b> when they log in!",
    ]:
        story.append(Paragraph(f"• {txt}", st["step"]))

    story.append(Paragraph("<b>Step B — Custom Timings, Room Numbers &amp; Weekly Timetable:</b> Open <b>Academics → Timetable &amp; Rooms</b>.", st["body"]))
    for txt in [
        "<b>Periods &amp; Timings tab:</b> Add, edit, or delete periods and breaks for any timing (e.g., 08:30 AM to 03:30 PM).",
        "<b>Room Numbers tab:</b> Add or edit room numbers (Room 101, Science Lab, etc.), floor, and capacity.",
        "<b>Weekly Timetable Grid:</b> Covers <b>Monday to Saturday</b> (tick <b>Include Sunday</b> if needed). Double-booking a teacher or room is blocked automatically. Click <b>Approve Timetable</b> when ready.",
    ]:
        story.append(Paragraph(f"• {txt}", st["step"]))
    story.append(shot(st, "05_teacher_allocation.png", "Academics → Teacher Allocation — Assign Class, Section & Subject to Teachers plus Class Teacher assignment.", max_h_mm=82))
    story.append(PageBreak())

    # ---- PAGE 5: TEACHER & ACCOUNTANT DAILY GUIDES ----
    story.append(banner("5. Teacher &amp; Accountant Everyday Guides", "Simple daily checklists for Teachers (TCH001) and Accountants (ACC001)"))

    story.append(Paragraph("A. Teacher Daily Routine (Login: TCH001 / School Code: SPS)", st["h2"]))
    for n, txt in [
        ("1.", "<b>Check Today's Timetable</b> right on the Teacher Dashboard (or click <i>View Full Week</i>)."),
        ("2.", "<b>Mark Daily Attendance:</b> Open <b>Attendance</b> → pick your assigned class/section → click <b>Mark All Present</b> → tap any absent/late students → click <b>Save Attendance</b>."),
        ("3.", "<b>Lesson Plans, Syllabus &amp; Homework:</b> Open <b>Academics → Syllabus &amp; Lesson Plans</b> to log lessons &amp; click 50%/100% progress, or open <b>Homework</b> to post assignments."),
        ("4.", "<b>Enter Exam Marks:</b> Open <b>Examinations → Subject-wise Marks Entry</b>, type marks for your assigned subjects, and click <b>Save Marks</b>."),
    ]:
        story.append(Paragraph(f"<b>{n}</b> {txt}", st["step"]))
    story.append(tip_box(st, "Privacy Note", "Teachers never see fee collections, due amounts, or other teachers' unassigned classes.", bg=GREEN_LIGHT, border=GREEN))

    story.append(Paragraph("B. Accountant Daily Routine (Login: ACC001 / School Code: SPS)", st["h2"]))
    for n, txt in [
        ("1.", "<b>Set Class Fee Structures:</b> Open <b>Fees &amp; Accounts → + New Fee Structure</b> to configure class-wise fees."),
        ("2.", "<b>Collect Fees &amp; Print Branded Receipts:</b> Open <b>Fee Ledger</b> → click <b>Collect</b> → enter full or partial amount (UPI / Cash / Bank / Cheque) → click <b>Record Payment &amp; Print Receipt</b>. The printable PDF receipt includes your school's logo, signature, and student details!"),
        ("3.", "<b>Discounts, Refunds &amp; Defaulters:</b> Click <b>%</b> for scholarships/concessions, <b>Receipts → Refund</b> for audited reversals, and <b>Defaulters → Export Excel</b> for follow-up."),
        ("4.", "<b>Track School Expenses &amp; Payroll:</b> Open <b>Fees &amp; Accounts → Expenses → Record Expense</b> to track bills and live Net Cashflow, and run monthly salary payslips under <b>Staff &amp; HR → Run Payroll</b>."),
    ]:
        story.append(Paragraph(f"<b>{n}</b> {txt}", st["step"]))
    story.append(shot(st, "08_accountant_fees_expenses.png", "Accountant Workspace — Live Fee Analytics, Fee Ledger, Printable Branded Receipts, Defaulters & School Expenses.", max_h_mm=76))
    story.append(PageBreak())

    # ---- PAGE 6: EXAMS, REPORTS & ONE-CLICK LAUNCHER GUIDE ----
    story.append(banner("6. Exams, Reports &amp; How to Start / Share the Website", "Printing report cards, exporting Excel/PDF reports & sharing via Cloudflare Tunnel"))

    story.append(Paragraph("Exams &amp; Official Report Cards", st["h2"]))
    story.append(Paragraph(
        "Open <b>Examinations</b> → create an exam → Teachers enter marks → Principal/Admin clicks <b>Verify &amp; Process Results</b> "
        "→ download individual school-branded <b>PDF Report Cards</b> or the complete <b>Class Excel Result Sheet</b>.",
        st["body"],
    ))
    story.append(Paragraph("Reports &amp; Analytics Hub", st["h2"]))
    story.append(Paragraph(
        "Open <b>Reports &amp; Analytics</b> to view and export Student Strength, Admissions, Attendance, Fee Collection, "
        "Defaulters, Examination Results, and Financial Summary in <b>Print</b>, <b>Excel (.xlsx)</b>, or <b>Official PDF</b> formats.",
        st["body"],
    ))

    story.append(Spacer(1, 4))
    story.append(Paragraph("How to Start the Server &amp; Share With Anyone (One-Click Scripts)", st["h2"]))
    story.append(Paragraph(
        "Just like Regal Oilfield Bid Generator, your School ERP includes 3 simple one-click scripts inside "
        "<b>Desktop → growthnest School ERP → scripts</b>:",
        st["body"],
    ))
    story.append(tbl(
        st,
        ["Script File (Double-Click)", "What It Does", "When to Use"],
        [
            ["<b>start_remote_tunnel.bat</b>", "Starts School ERP on port 8001 AND opens a free <b>Cloudflare Tunnel</b> showing a public <b>https://....trycloudflare.com</b> link.", "Whenever you want a friend, partner, or client school to open the website from anywhere on phone or laptop!"],
            ["<b>start_all.bat</b>", "Starts School ERP locally on <b>http://localhost:8001</b> and shows your office Wi-Fi IP address.", "When using the website only on your own computer or office Wi-Fi."],
            ["<b>stop_all.bat</b>", "Cleanly stops the School ERP server (port 8001) and its Cloudflare Tunnel.", "When you are done demoing. Safely leaves Regal (port 8000) untouched."],
        ],
        [44 * mm, 70 * mm, CONTENT_W - 114 * mm],
        header_bg=GREEN,
    ))
    story.append(Spacer(1, 6))
    story.append(tip_box(
        st,
        "Sharing Tip",
        "When you double-click start_remote_tunnel.bat, wait 5 seconds and look for the box containing https://....trycloudflare.com. Copy that link and send it on WhatsApp! Keep that black window open while your friend is testing. Each time you restart a free quick tunnel, Cloudflare generates a fresh link.",
        bg=GOLD_LIGHT,
        border=GOLD,
    ))
    story.append(shot(st, "03_school_admin_dashboard.png", "School Admin Dashboard — Clean 9-section workspace ready for live school demos.", max_h_mm=78))

    doc.build(story, canvasmaker=GuideCanvas)
    print(f"Simple Guide PDF generated: {OUT_PDF} ({OUT_PDF.stat().st_size:,} bytes)")


if __name__ == "__main__":
    build()
