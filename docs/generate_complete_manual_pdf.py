"""
Generates docs/School_ERP_Complete_User_Manual.pdf
Commercial-grade, audited User Manual, System Documentation & Workflow Guide
for School ERP by GrowthNest — with real screenshots, vector workflow diagrams,
15-point module guides, Role & Permission Matrix, Dashboard reference, and System Gaps.
"""
from pathlib import Path
from datetime import date

from PIL import Image as PILImage
from reportlab.graphics.shapes import Drawing, Line, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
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
OUT_PDF = DOCS / "School_ERP_Complete_User_Manual.pdf"

# Brand Palette (Restrained commercial SaaS)
NAVY = colors.HexColor("#0F2942")
GREEN = colors.HexColor("#0E4D2E")
GREEN_LIGHT = colors.HexColor("#E8F3EC")
GOLD = colors.HexColor("#C88B18")
GOLD_LIGHT = colors.HexColor("#FDF6E7")
BLUE = colors.HexColor("#1D4ED8")
BLUE_LIGHT = colors.HexColor("#EFF6FF")
RED = colors.HexColor("#B91C1C")
RED_LIGHT = colors.HexColor("#FEF2F2")
SLATE_900 = colors.HexColor("#0F172A")
SLATE_700 = colors.HexColor("#334155")
SLATE_500 = colors.HexColor("#64748B")
SLATE_200 = colors.HexColor("#E2E8F0")
SLATE_50 = colors.HexColor("#F8FAFC")
WHITE = colors.white

PAGE_W, PAGE_H = A4
CONTENT_W = PAGE_W - 32 * mm


class NumberedCanvas(pdf_canvas.Canvas):
    """Adds running header and 'Page X of Y' footer on all interior pages."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_chrome(total)
            super().showPage()
        super().save()

    def _draw_chrome(self, total_pages: int):
        page_num = self._pageNumber
        if page_num == 1:
            # Cover page bottom footer strip only (top banner drawn cleanly as flowable!)
            self.saveState()
            self.setFillColor(GREEN)
            self.rect(0, 0, PAGE_W, 14 * mm, fill=1, stroke=0)
            self.setFillColor(WHITE)
            self.setFont("Helvetica", 8.5)
            self.drawString(16 * mm, 5.5 * mm, "School ERP by GrowthNest  |  Complete Audited User Manual & System Guide")
            self.drawRightString(PAGE_W - 16 * mm, 5.5 * mm, f"Generated: {date.today().strftime('%d-%m-%Y')}")
            self.restoreState()
            return

        self.saveState()
        # Top running header
        self.setStrokeColor(SLATE_200)
        self.setLineWidth(0.6)
        self.line(16 * mm, PAGE_H - 13 * mm, PAGE_W - 16 * mm, PAGE_H - 13 * mm)
        self.setFillColor(SLATE_500)
        self.setFont("Helvetica-Bold", 8)
        self.drawString(16 * mm, PAGE_H - 10.5 * mm, "SCHOOL ERP BY GROWTHNEST")
        self.setFont("Helvetica", 8)
        self.drawRightString(PAGE_W - 16 * mm, PAGE_H - 10.5 * mm, "Complete User Manual, System Audit & Workflow Guide")

        # Bottom running footer
        self.line(16 * mm, 13 * mm, PAGE_W - 16 * mm, 13 * mm)
        self.setFont("Helvetica", 8)
        self.drawString(16 * mm, 8.5 * mm, "Internal School Administration ERP — Audited Against Live Source Code")
        self.setFont("Helvetica-Bold", 8)
        self.setFillColor(NAVY)
        self.drawRightString(PAGE_W - 16 * mm, 8.5 * mm, f"Page {page_num} of {total_pages}")
        self.restoreState()


def build_styles():
    base = getSampleStyleSheet()
    s = {}
    s["cover_kicker"] = ParagraphStyle("ck", parent=base["Normal"], fontName="Helvetica-Bold", fontSize=10, textColor=GOLD, leading=14)
    s["cover_title"] = ParagraphStyle("ct", parent=base["Normal"], fontName="Helvetica-Bold", fontSize=24, textColor=WHITE, leading=30, spaceAfter=6)
    s["cover_sub"] = ParagraphStyle("cs", parent=base["Normal"], fontName="Helvetica", fontSize=11.5, textColor=colors.HexColor("#CBD5E1"), leading=16)
    s["h1"] = ParagraphStyle("h1", parent=base["Heading1"], fontName="Helvetica-Bold", fontSize=15, textColor=NAVY, spaceBefore=10, spaceAfter=6, leading=20)
    s["h2"] = ParagraphStyle("h2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=11.5, textColor=GREEN, spaceBefore=9, spaceAfter=4, leading=15)
    s["h3"] = ParagraphStyle("h3", parent=base["Heading3"], fontName="Helvetica-Bold", fontSize=10, textColor=SLATE_900, spaceBefore=6, spaceAfter=3, leading=13)
    s["body"] = ParagraphStyle("bd", parent=base["Normal"], fontName="Helvetica", fontSize=8.8, textColor=SLATE_700, leading=12.8, spaceAfter=4)
    s["bullet"] = ParagraphStyle("bl", parent=s["body"], leftIndent=12, bulletIndent=4, spaceAfter=2.5)
    s["small"] = ParagraphStyle("sm", parent=base["Normal"], fontName="Helvetica", fontSize=7.8, textColor=SLATE_500, leading=10.5)
    s["caption"] = ParagraphStyle("cap", parent=base["Normal"], fontName="Helvetica-Oblique", fontSize=8, textColor=SLATE_500, alignment=TA_CENTER, spaceBefore=3, spaceAfter=8)
    s["th"] = ParagraphStyle("th", parent=base["Normal"], fontName="Helvetica-Bold", fontSize=7.8, textColor=WHITE, leading=10)
    s["td"] = ParagraphStyle("td", parent=base["Normal"], fontName="Helvetica", fontSize=7.6, textColor=SLATE_700, leading=10.2)
    s["td_bold"] = ParagraphStyle("tdb", parent=s["td"], fontName="Helvetica-Bold", textColor=SLATE_900)
    s["td_center"] = ParagraphStyle("tdc", parent=s["td"], alignment=TA_CENTER)
    s["callout"] = ParagraphStyle("cal", parent=base["Normal"], fontName="Helvetica", fontSize=8.4, textColor=NAVY, leading=12)
    return s


def make_section_banner(st, num: str, title: str, subtitle: str = ""):
    rows = [[Paragraph(f"<font color='#C88B18'><b>SECTION {num}</b></font>  &nbsp; {title}", ParagraphStyle("sb", fontName="Helvetica-Bold", fontSize=12.5, textColor=WHITE, leading=16))]]
    if subtitle:
        rows.append([Paragraph(subtitle, ParagraphStyle("sbs", fontName="Helvetica", fontSize=8.2, textColor=colors.HexColor("#CBD5E1"), leading=11))])
    t = Table(rows, colWidths=[CONTENT_W])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), NAVY),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (0, 0), 7),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 7),
        ("TOPPADDING", (0, 1), (0, -1), 1),
    ]))
    return KeepTogether([Spacer(1, 4), t, Spacer(1, 6)])


def make_callout(st, title: str, text: str, bg=GREEN_LIGHT, border=GREEN):
    p = Paragraph(f"<b>{title}:</b> {text}", st["callout"])
    t = Table([[p]], colWidths=[CONTENT_W])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), bg),
        ("LINEBEFORE", (0, 0), (0, -1), 3.5, border),
        ("BOX", (0, 0), (-1, -1), 0.5, SLATE_200),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    return KeepTogether([t, Spacer(1, 6)])


def make_table(st, headers, rows, col_widths, header_bg=NAVY):
    data = [[Paragraph(h, st["th"]) for h in headers]]
    for r in rows:
        data.append([c if isinstance(c, Paragraph) else Paragraph(str(c), st["td"]) for c in r])
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), header_bg),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [WHITE, SLATE_50]),
        ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def embed_screenshot(st, filename: str, caption: str, max_h_mm: float = 92):
    path = SHOTS / filename
    if not path.exists():
        return make_callout(st, "Screen Reference", f"{caption} (Screenshot file not found: {filename})", bg=SLATE_50, border=SLATE_500)
    with PILImage.open(path) as im:
        iw, ih = im.size
    target_w = CONTENT_W - 6 * mm
    ratio = ih / float(iw)
    target_h = target_w * ratio
    max_h = max_h_mm * mm
    if target_h > max_h:
        target_h = max_h
        target_w = target_h / ratio
    img = RLImage(str(path), width=target_w, height=target_h)
    box = Table([[img]], colWidths=[CONTENT_W])
    box.setStyle(TableStyle([
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("BOX", (0, 0), (-1, -1), 0.8, SLATE_200),
        ("BACKGROUND", (0, 0), (-1, -1), SLATE_50),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return KeepTogether([Spacer(1, 4), box, Paragraph(caption, st["caption"])])


def draw_workflow_diagram(title: str, steps: list):
    """
    Draws a crisp vector horizontal/wrapped flowchart using ReportLab Drawing.
    steps: list of tuples (role_label, action_line1, action_line2, hex_color)
    """
    per_row = 4
    rows = [steps[i:i + per_row] for i in range(0, len(steps), per_row)]
    box_w = 108
    box_h = 46
    gap_x = 18
    gap_y = 24
    total_w = int(CONTENT_W)
    total_h = 24 + len(rows) * (box_h + gap_y)
    d = Drawing(total_w, total_h)

    # Title strip
    d.add(Rect(0, total_h - 18, total_w, 18, fillColor=SLATE_50, strokeColor=SLATE_200, strokeWidth=0.6))
    d.add(String(8, total_h - 12.5, title, fontName="Helvetica-Bold", fontSize=8.5, fillColor=NAVY))

    for r_idx, row in enumerate(rows):
        y = total_h - 26 - (r_idx + 1) * box_h - r_idx * gap_y
        start_x = max(6, (total_w - (len(row) * box_w + (len(row) - 1) * gap_x)) / 2)
        for c_idx, (role, l1, l2, col_hex) in enumerate(row):
            x = start_x + c_idx * (box_w + gap_x)
            fill = colors.HexColor(col_hex)
            # Card body
            d.add(Rect(x, y, box_w, box_h, rx=4, ry=4, fillColor=WHITE, strokeColor=fill, strokeWidth=1.2))
            # Role header bar
            d.add(Rect(x, y + box_h - 14, box_w, 14, rx=3, ry=3, fillColor=fill, strokeColor=fill, strokeWidth=0.5))
            d.add(String(x + box_w / 2, y + box_h - 10, role[:20], fontName="Helvetica-Bold", fontSize=6.8, fillColor=WHITE, textAnchor="middle"))
            # Action lines
            d.add(String(x + box_w / 2, y + 19, l1[:24], fontName="Helvetica-Bold", fontSize=7, fillColor=SLATE_900, textAnchor="middle"))
            if l2:
                d.add(String(x + box_w / 2, y + 8, l2[:26], fontName="Helvetica", fontSize=6.5, fillColor=SLATE_500, textAnchor="middle"))
            # Right arrow to next box in same row
            if c_idx < len(row) - 1:
                ax1 = x + box_w + 2
                ax2 = x + box_w + gap_x - 3
                ay = y + box_h / 2
                d.add(Line(ax1, ay, ax2, ay, strokeColor=SLATE_500, strokeWidth=1.1))
                d.add(Polygon([ax2, ay, ax2 - 4, ay + 3, ax2 - 4, ay - 3], fillColor=SLATE_500, strokeColor=SLATE_500))
        # Down arrow to next row if any
        if r_idx < len(rows) - 1:
            mid_x = total_w / 2
            y_top = y - 2
            y_bot = y - gap_y + 3
            d.add(Line(mid_x, y_top, mid_x, y_bot, strokeColor=GOLD, strokeWidth=1.3))
            d.add(Polygon([mid_x, y_bot, mid_x - 3.5, y_bot + 4, mid_x + 3.5, y_bot + 4], fillColor=GOLD, strokeColor=GOLD))
    return d


def add_15_point_module(story, st, mod: dict):
    story.append(Paragraph(f"{mod['num']} &nbsp; {mod['name']}", st["h2"]))
    rows = [
        ("1. Feature Name", mod["name"]),
        ("2. Purpose", mod["purpose"]),
        ("3. Why School Needs It", mod["why"]),
        ("4. Responsible Role", mod["owner"]),
        ("5. Other Roles with Access", mod["other_roles"]),
        ("6. Prerequisites", mod["prereqs"]),
        ("7. Where to Find", mod["where"]),
        ("8. Step-by-Step Instructions", mod["steps"]),
        ("9. Required Input Fields", mod["inputs"]),
        ("10. What Happens After Saving", mod["after_save"]),
        ("11. Where Saved Info Appears", mod["appears"]),
        ("12. Dependent Modules", mod["used_by"]),
        ("13. Approval Process", mod["approval"]),
        ("14. Common Errors & Fixes", mod["errors"]),
        ("15. Available Reports & Outputs", mod["outputs"]),
    ]
    tbl_rows = [[Paragraph(f"<b>{k}</b>", st["td_bold"]), Paragraph(v, st["td"])] for k, v in rows]
    t = Table(tbl_rows, colWidths=[44 * mm, CONTENT_W - 44 * mm])
    t.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [WHITE, SLATE_50]),
        ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
    ]))
    story.append(t)
    story.append(Spacer(1, 6))


def generate_pdf():
    st = build_styles()
    doc = SimpleDocTemplate(
        str(OUT_PDF),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="School ERP by GrowthNest — Complete User Manual & System Guide",
        author="GrowthNest Engineering & Product Audit",
    )
    story = []

    # ================= COVER PAGE =================
    cover_title_block = Paragraph(
        "<font color='#C88B18'><b>COMPLETE AUDITED USER MANUAL &amp; WORKFLOW GUIDE</b></font><br/><br/>"
        "<font size='22' color='#FFFFFF'><b>School ERP by GrowthNest</b></font><br/><br/>"
        "<font size='10.5' color='#CBD5E1'>Internal Multi-Tenant School Administration ERP for Indian Schools<br/>"
        "Complete System Audit · Role &amp; Permission Matrix · Workflows · Charts · Gaps Report</font>",
        st["cover_sub"],
    )
    if LOGO_PATH.exists():
        logo = RLImage(str(LOGO_PATH), width=26 * mm, height=26 * mm)
        cover_hdr = Table([[logo, cover_title_block]], colWidths=[32 * mm, CONTENT_W - 32 * mm])
    else:
        cover_hdr = Table([[cover_title_block]], colWidths=[CONTENT_W])
    cover_hdr.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), NAVY),
        ("LINEBELOW", (0, 0), (-1, -1), 3.5, GOLD),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 14),
        ("RIGHTPADDING", (0, 0), (-1, -1), 14),
        ("TOPPADDING", (0, 0), (-1, -1), 18),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 18),
    ]))
    story.append(cover_hdr)
    story.append(Spacer(1, 8 * mm))
    story.append(Paragraph("<b>Document Purpose &amp; Audit Guarantee</b>", st["h1"]))
    story.append(Paragraph(
        "This manual was compiled by directly auditing your live <b>School ERP by GrowthNest</b> codebase "
        "(React + Vite frontend, FastAPI + SQLAlchemy backend, 83 database tables, 158 API paths / 206 HTTP operations, "
        "and real screenshots captured from <b>http://localhost:8001</b>). Every screen, button, role permission, "
        "workflow, chart formula, and system gap documented here reflects the actual working software — with zero "
        "invented or assumed features.",
        st["body"],
    ))
    story.append(Spacer(1, 6))

    meta_tbl = make_table(
        st,
        ["Specification", "Audited System Value"],
        [
            ["Application Name", "School ERP by GrowthNest (Commercial Multi-Tenant SaaS)"],
            ["Live Preview URL", "http://localhost:8001 (Single-port FastAPI + built React SPA)"],
            ["Database Architecture", "83 normalized SQLAlchemy tables · 4 Alembic migrations · PostgreSQL 16 RLS-ready (SQLite dev preview)"],
            ["Active User Roles", "Platform Super Admin (SaaS Owner) + 4 Internal School Roles: School Admin, Principal, Teacher, Accountant"],
            ["Disabled Portals", "Parent Portal & Student Portal are intentionally blocked (403/404) — Internal Administration ERP only"],
            ["Sidebar Structure", "9 Unified Sections: Dashboard, Students, Staff & HR, Academics, Attendance, Fees, Exams, Reports, Settings"],
            ["Currency & Locale", "Indian Rupees (Rs.) · DD-MM-YYYY Date Format · Configurable Academic Year (April–March default)"],
            ["Companion Documents", "docs/School_ERP_Complete_User_Manual.md  |  docs/School_ERP_Role_Permission_Matrix.md"],
        ],
        [48 * mm, CONTENT_W - 48 * mm],
        header_bg=GREEN,
    )
    story.append(meta_tbl)
    story.append(Spacer(1, 8))
    story.append(make_callout(
        st,
        "Owner Feedback Captured (School Admin & Principal Unification)",
        "You noted that in your school, School Admin and Principal are the same person. Because this task is strictly an audit and documentation pass (no code modifications), this manual documents the exact current behavior of both roles today AND details the recommended consolidation into one unified Principal / School Admin role in Section 10 (Gap #1).",
        bg=GOLD_LIGHT,
        border=GOLD,
    ))
    story.append(PageBreak())

    # ================= TABLE OF CONTENTS =================
    story.append(make_section_banner(st, "00", "Table of Contents", "Complete reference roadmap for administrators, principals, teachers, accountants & SaaS owners"))
    toc_rows = [
        ["Section 01", "System Architecture & Technical Audit Overview", "Tech stack, multi-tenancy, 83 DB tables, 206 API ops, Demo Mode"],
        ["Section 02", "Complete Feature Audit & Implementation Status Inventory", "Honest status classification of every module & sub-feature"],
        ["Section 03", "User Roles, Governance & Permission Matrix", "Platform Super Admin, School Admin, Principal, Teacher, Accountant + Backend vs UI guards"],
        ["Section 04", "Module-by-Module Documentation (15-Point Format)", "Platform Console + all 9 sidebar sections with live screenshots"],
        ["Section 05", "Complete Chronological School Workflows (A–K)", "Setup, Admission, Teacher Registration, Allocation, Timetable, Attendance, Fees, Exams"],
        ["Section 06", "End-to-End Visual Workflow Diagrams (9 Flowcharts)", "Role-coded vector flowcharts with decision & approval gates"],
        ["Section 07", "Dashboard Metrics & Interactive Chart Reference", "Exact formulas, source tables, axes, legends & actionable guidance"],
        ["Section 08", "Role-Wise Day-1 Quick Start Guides", "Numbered action checklists for School Admin, Principal, Teacher & Accountant"],
        ["Section 09", "Troubleshooting & Common Error Resolutions", "Exact HTTP error codes (401, 403, 409) & practical fixes"],
        ["Section 10", "System Gaps & Recommended Improvements", "12 source-verified gaps prioritized Critical → Low (including Admin+Principal merge)"],
        ["Section 11", "Glossary of School ERP Terms", "Beginner-friendly definitions of technical & school ERP concepts"],
    ]
    story.append(make_table(st, ["Section", "Chapter Title", "What You Will Learn"], toc_rows, [25 * mm, 66 * mm, CONTENT_W - 91 * mm]))
    story.append(Spacer(1, 8))
    story.append(embed_screenshot(st, "01_login_page.png", "Figure 1: Unified Login Screen (http://localhost:8001/login) — Internal Login IDs (admin@sps, PRI001, TCH001, ACC001) with zero Parent/Student portals.", max_h_mm=98))
    story.append(PageBreak())

    # ================= SECTION 01: ARCHITECTURE =================
    story.append(make_section_banner(st, "01", "System Architecture & Technical Audit Overview", "How the frontend, FastAPI backend, authentication, and multi-school database work together"))
    story.append(Paragraph(
        "<b>School ERP by GrowthNest</b> is built as a commercial multi-tenant Software-as-a-Service (SaaS) platform. "
        "One single server deployment hosts multiple completely independent schools (for example, Sunrise Public School [SPS], "
        "Oxford International School [OIS], Adarsh School [ADR], and Green Valley School [GVS]). Every school owns its own "
        "logo, receipt branding, academic years, classes, teachers, students, attendance, fees, expenses, exams, and audit trail.",
        st["body"],
    ))
    arch_rows = [
        ["Frontend Application", "React 18, Vite 5, Tailwind CSS, Recharts, Lucide Icons, React Router v6", "Built static bundle (frontend/dist) served on port 8001; light & dark themes."],
        ["Backend REST API", "Python FastAPI, Pydantic v2, SQLAlchemy 2 ORM, Alembic", "158 mounted API paths / 206 operations under /api/v1/* with rate limiting & security headers."],
        ["Database & Isolation", "83 normalized tables (SQLite dev preview / PostgreSQL 16 production)", "Every tenant table carries school_id; backend derives tenant solely from signed JWT + DB membership; PG RLS policies ready."],
        ["Security & Auth", "JWT access/refresh tokens, bcrypt/passlib hashing, PyOTP TOTP MFA", "Forced password change on temp credentials; immutable audit_logs; magic-byte file upload validation."],
        ["Document Engines", "ReportLab (PDF) & OpenPyXL (Excel .xlsx)", "Generates branded Fee Receipts, Report Cards, ID Cards, Transfer Certificates, Payslips & 13 Reports."],
    ]
    story.append(make_table(st, ["Layer", "Technologies Audited", "Operational Role"], arch_rows, [32 * mm, 64 * mm, CONTENT_W - 96 * mm]))
    story.append(Spacer(1, 6))
    story.append(make_callout(
        st,
        "Live Database Calculations vs. Demo Banner",
        "When DEMO_MODE=true, the top header shows a yellow DEMO ENVIRONMENT badge because sample schools (SPS & OIS) are pre-seeded for testing. However, 100% of dashboard KPIs, charts, balances, and PDF reports are calculated live from actual database queries — nothing is hardcoded in JavaScript.",
        bg=BLUE_LIGHT,
        border=BLUE,
    ))

    # ================= SECTION 02: FEATURE AUDIT INVENTORY =================
    story.append(make_section_banner(st, "02", "Complete Feature Audit & Implementation Status Inventory", "Honest status classification of every module inspected directly in source code"))
    inv_rows = [
        ["Authentication", "Unified Login ID / Email + School Code + Forced Temp Pwd Change + TOTP MFA", "<b>Fully Implemented</b>", "Works end-to-end; Forgot Password email dispatch awaits SMTP credentials."],
        ["Authentication", "Parent Portal & Student Portal Cutoff", "<b>Fully Implemented</b>", "Blocked at login (403), JWT middleware (403), and unmounted router (404)."],
        ["Platform Console", "School Onboarding Wizard, Pricing Plans, Custom School Rs. Pricing, Permanent Delete", "<b>Fully Implemented</b>", "Cascading permanent deletion removes school + exclusive accounts cleanly."],
        ["Dashboards", "4 Dedicated Role Dashboards (School Admin, Principal, Teacher, Accountant)", "<b>Fully Implemented</b>", "Live DB summaries per role via /api/v1/dashboard/overview."],
        ["Students", "Directory (Teacher-Scoped), 360° Profile, ID Card PDF, Bulk CSV, Promotion, TC PDF", "<b>Fully Implemented</b>", "Promotion preserves prior-year enrollments intact."],
        ["Students", "New Student Admission Modal", "<b>Partially Implemented</b>", "Core admission & auto Fee Account work; modal retains unused Portal ID checkboxes (Gap #6)."],
        ["Staff & HR", "Unified Staff/Faculty Directory, Teacher Registration + Auto Login ID, Payroll PDFs", "<b>Partially Implemented</b>", "Payroll & PDF payslips work; Salary Structure & Dept creation UI modals pending (Gap #8)."],
        ["Academics", "Dedicated Teacher Allocation, Class Teachers & Workload Summary", "<b>Fully Implemented</b>", "Blocks duplicate Class+Sec+Subject (409); strictly Principal/Admin only."],
        ["Academics", "Timetable Grid (Mon–Sat + Sun), 24h Periods, Room Numbers & Principal Approval", "<b>Fully Implemented</b>", "Teacher & classroom conflict checks (409); Draft → Approved workflow."],
        ["Academics", "Syllabus Progress Tracker, Lesson Plans & Homework Assignments", "<b>Fully Implemented</b>", "Teacher-scoped CRUD; delete icons in Homework/Lesson UI pending (Gap #11)."],
        ["Academics", "Classes, Sections, Subjects, Calendar & Academic Years", "<b>Partially Implemented</b>", "Classes/Sections/Subjects/Calendar work; + New Academic Year UI form pending (Gap #7)."],
        ["Attendance", "Student Daily Attendance (Teacher-Scoped), Corrections Audit & 14-Day Chart", "<b>Fully Implemented</b>", "Status changes automatically log into attendance_correction_logs."],
        ["Attendance", "Staff Attendance & Leave Request Submission", "<b>Partially Implemented</b>", "Leave Approval UI works; Teacher '+ Apply Leave' UI form missing (Gap #2); Staff mark shares attendance.mark (Gap #3)."],
        ["Fees & Accounts", "Analytics (6 KPIs + 5 Charts), Collection, Partial Pay, Branded PDF Receipts, Concessions, Refunds, Defaulters, School Expenses", "<b>Fully Implemented</b>", "Transaction-safe with idempotency; Principal gets Read-Only summary; Fee Category/Penalty UI modals pending (Gap #7)."],
        ["Examinations", "Create Exam, Teacher-Scoped Marks Entry, Verify/Process Results, Branded PDF Report Cards & Excel", "<b>Partially Implemented</b>", "Core grading & PDF cards work; + Add Subject Schedule & + Grading Scale UI modals pending (Gap #5)."],
        ["Reports Hub", "13 Centralized Reports (Filters, Print, Excel, Branded PDF)", "<b>Partially Implemented</b>", "Works cleanly; initial default report triggers 403 toast for Teachers/Principals until clicked (Gap #4)."],
        ["Settings", "White-Label Logo/Signature, Rules, User Accounts + Permanent Delete, RBAC Matrix, Announcements, MFA, Audit Trail", "<b>Fully Implemented</b>", "Logo & Signature embed immediately into all PDFs & sidebar."],
        ["Integrations", "External SMS, Email SMTP, WhatsApp Cloud API, Online UPI Payment Gateway", "<b>Requires External Config</b>", "Config screens & honest 'not_configured' logs ready; awaiting live provider API keys."],
        ["Removed Modules", "Library, Transport, Inventory & Assets", "<b>Not Implemented (Removed)</b>", "Removed from sidebar & routes to keep ERP simple; dormant backend routes remain (Gap #10)."],
    ]
    story.append(make_table(st, ["Module", "Feature / Capability", "Audited Status", "Verified Notes"], inv_rows, [25 * mm, 55 * mm, 33 * mm, CONTENT_W - 113 * mm]))
    story.append(PageBreak())

    # ================= SECTION 03: ROLES & PERMISSIONS =================
    story.append(make_section_banner(st, "03", "User Roles, Governance & Permission Matrix", "Account ownership, module access, and Backend-Enforced vs Frontend-Only security audit"))
    role_rows = [
        ["Platform Super Admin", "Seeded / Owner", "Self", "Platform Console (/platform)", "Platform Console only", "Multi-school onboarding, pricing plans, custom Rs. pricing, suspend/permanent delete schools."],
        ["School Admin\n(admin@sps)", "Super Admin or Admin", "Super Admin / Self", "School Admin Dashboard", "All 9 sections", "School branding/config, classes/subjects, admissions, staff & user accounts, RBAC, full fees & audit."],
        ["Principal\n(PRI001)", "School Admin", "School Admin / Self", "Principal Dashboard", "9 sections (Fees = Read-Only; Settings = View/Notices/Audit)", "Teacher Allocation, Timetable Approval, Leave Approvals, Syllabus & Exams, Read-Only Financial Summary."],
        ["Teacher\n(TCH001)", "School Admin", "School Admin / Self", "Teacher Dashboard", "6 sections (No Fees, Staff, Settings)", "Strictly assigned classes/subjects only: timetable, attendance, lesson plans, syllabus, homework, exam marks."],
        ["Accountant\n(ACC001)", "School Admin", "School Admin / Self", "Accountant Dashboard", "5 sections (No Academics, Attendance, Exams, Settings)", "Fee structures, collection, PDF receipts, concessions, refunds, defaulters, School Expenses, Payroll & finance reports."],
    ]
    story.append(make_table(st, ["Role", "Created By", "Pwd Reset By", "Dashboard", "Sidebar Scope", "Primary Responsibilities"], role_rows, [26 * mm, 22 * mm, 21 * mm, 26 * mm, 30 * mm, CONTENT_W - 125 * mm]))
    story.append(Spacer(1, 6))

    story.append(Paragraph("Condensed Role-vs-Permission Matrix (Backend-Enforced Guardrails)", st["h2"]))
    perm_rows = [
        ["Students (Read / Write / Promote)", "Full CRUD + Delete", "Read / Write / Promote", "Read (Assigned Only)", "Read (Lookup Only)"],
        ["Staff Directory & Payroll", "Full CRUD + Payroll", "Read Only", "Blocked (403)", "Read + Run Payroll"],
        ["Teacher Allocation (academics.allocate)", "Full CRUD", "Full CRUD", "Read Own · Write LOCKED", "LOCKED (403)"],
        ["Timetable Edit & Approve", "Write & Approve", "Write & Approve", "Read Own · Write LOCKED", "LOCKED (403)"],
        ["Lesson Plans, Syllabus & Homework", "Full CRUD", "Syllabus + Monitor", "CRUD (Assigned Only)", "LOCKED (403)"],
        ["Student Daily Attendance & Leaves", "Mark, Correct & Approve", "Mark, Correct & Approve", "Mark (Assigned) & Apply", "LOCKED (403)"],
        ["Fee Operations & School Expenses", "Full CRUD", "LOCKED (403)", "LOCKED (403)", "Full CRUD"],
        ["Financial Summary & Overview Charts", "Full Access", "Read-Only Summary", "LOCKED (403)", "Full Access"],
        ["Examinations & Marks Verification", "Full CRUD & Publish", "Setup, Verify & Publish", "Marks Entry (Assigned)", "LOCKED (403)"],
        ["User Accounts, Roles & School Config", "Full Manage + Perm Delete", "LOCKED (403)", "LOCKED (403)", "LOCKED (403)"],
        ["Announcements & System Audit Logs", "Publish + View Logs", "Publish + View Logs", "View Announcements", "View Announcements"],
    ]
    story.append(make_table(st, ["Capability Group", "School Admin", "Principal", "Teacher", "Accountant"], perm_rows, [54 * mm, 31 * mm, 31 * mm, 31 * mm, 31 * mm], header_bg=GREEN))
    story.append(Spacer(1, 5))
    story.append(make_callout(
        st,
        "Backend vs. Frontend Security Audit Note",
        "All multi-tenant school_id isolation, Teacher class/subject scoping (teacher_scope.py), Parent/Student portal cutoff, Teacher fee lock, Accountant academic/exam lock, and Principal fee-mutation lock are strictly enforced by FastAPI backend APIs. Two known gaps require backend hardening: (1) POST /attendance/staff/mark currently checks attendance.mark instead of a separate staff permission, and (2) Reports PDF/Excel export checks reports.read instead of reports.export. See School_ERP_Role_Permission_Matrix.md for the full 47-key catalog.",
        bg=RED_LIGHT,
        border=RED,
    ))
    story.append(PageBreak())

    # ================= SECTION 04: MODULE-BY-MODULE (15-POINT) =================
    story.append(make_section_banner(st, "04", "Module-by-Module Complete Documentation (15-Point Guide)", "Every sidebar section, submodule, field, button, screen path, error, and output documented from live code"))

    modules = [
        {
            "num": "4.0", "name": "Platform Super Admin Console (SaaS Owner)",
            "purpose": "Onboard client schools, set SaaS pricing tiers & custom negotiated Rs. prices, activate/suspend/permanently delete schools, and reset School Admin passwords.",
            "why": "Allows GrowthNest to commercialize, bill, and control every independent client school from one central console.",
            "owner": "Platform Super Admin (platform_super_admin).",
            "other_roles": "None — strictly 403 Forbidden for all school-level accounts.",
            "prereqs": "Platform Super Admin login (superadmin@growthnest.in, leave School Code blank).",
            "where": "Automatically opens at /platform after Platform Super Admin sign-in.",
            "steps": "1) Click '+ Onboard New School' (3-step wizard: School Info → Academic Year & Plan/Custom Price → Admin Name) and copy admin@code + Temp Password. 2) Open 'Subscription Plans' tab to Create or Edit Plan Prices (Rs.). 3) On 'Schools' tab, use Tag icon to set Custom School Pricing, Key icon to reset admin credentials, Activity icon for usage, or red Trash icon for Permanent Delete.",
            "inputs": "School Name, Unique Code, Board, Admin Full Name; Pricing: Plan Name, Code, Monthly/Annual Rs., Student/Staff/Storage limits.",
            "after_save": "Creates school, settings, active academic year, subscription, and admin login atomically; logs action to audit_logs.",
            "appears": "Platform KPI cards, Schools table, Subscription Plans cards, and Platform Audit Logs tab.",
            "used_by": "All school modules depend on the school_id, active academic year, and school_settings initialized here.",
            "approval": "Direct SaaS Owner control; permanent deletion requires explicit confirmation modal.",
            "errors": "409 School code already exists (pick unique code); 400 Plan assigned to active schools cannot be deleted.",
            "outputs": "Live Platform KPIs (Registered Schools, Students, Teachers, Annual SaaS Revenue Rs., Storage), School Activity Modal, Audit Log.",
        },
        {
            "num": "4.1", "name": "Dashboard (4 Role-Specific Workspaces)",
            "purpose": "Delivers tailored KPIs, charts, action lists, and quick navigation customized strictly to each logged-in role.",
            "why": "Eliminates clutter and ensures each employee sees only the metrics and quick actions relevant to their job.",
            "owner": "Each authenticated role sees its own dashboard (Admin, Principal, Teacher, Accountant).",
            "other_roles": "All 4 internal school roles (dashboard.read).",
            "prereqs": "Active user membership in an active school.",
            "where": "Sidebar → 1. Dashboard (/dashboard).",
            "steps": "1) Confirm active Academic Year in top bar. 2) Review KPI cards (click any card to drill down). 3) Principal: approve/reject pending leave requests inline. 4) Teacher: toggle 'Today's Timetable' vs 'View Full Week' and launch Attendance/Lesson Plans/Marks. 5) Accountant: toggle Monthly Collection (Apr–Mar vs Jan–Dec) and inspect Defaulters & Net Cashflow.",
            "inputs": "Academic Year selector; Monthly Collection period toggle (Accountant).",
            "after_save": "Inline Principal leave approvals update leave_requests & audit_logs immediately.",
            "appears": "Reflected instantly across Dashboard widgets and Attendance → Leave Requests.",
            "used_by": "Aggregates live records from Students, Staff, Attendance, Academics, Fees, Expenses, Exams & Audit Logs.",
            "approval": "Principal/Admin inline leave approval actions.",
            "errors": "Empty states render cleanly if a new school has no attendance, marks, or expenses recorded yet.",
            "outputs": "Live Recharts interactive charts with hover tooltips & clickable drill-down links.",
        },
        {
            "num": "4.2", "name": "Students & Admissions",
            "purpose": "Manages student admissions, searchable directory, 360° profiles, bulk CSV imports, academic promotions, ID cards, and Transfer Certificates.",
            "why": "Single master student roster powering attendance, fee accounts, examinations, and statutory documents.",
            "owner": "School Admin (Full CRUD, Delete, Medical Edit) & Principal (Admit, Edit, Promote, Medical Read).",
            "other_roles": "Teacher (Read-only, strictly scoped to assigned classes/sections); Accountant (Read-only lookup).",
            "prereqs": "Active Academic Year, Classes, and Sections configured in Academics.",
            "where": "Sidebar → 2. Students & Admissions (/students) & Profile (/students/:studentId).",
            "steps": "1) Click '+ Admit Student', fill personal/family/class/section details, and submit. 2) Click any student row for 360° Profile (Academic History, Attendance, Fees [Admin/Acc only], Exams, Documents upload, Medical [Restricted], and 'Print ID Card'). 3) Use 'Bulk CSV Import' with downloadable template. 4) Use 'Student Promotion' to promote selected students to next year without overwriting history. 5) Issue printable PDF TCs under 'Transfer Certificates'.",
            "inputs": "Admission Number (unique), First Name, DOB, Gender, Admission Date, Class, Section (plus optional Guardian/Address/Roll No).",
            "after_save": "Saves students + student_enrollments; automatically creates student_fee_accounts if an active FeeStructure exists for that class.",
            "appears": "Student Directory, Class Attendance Roster, Fee Ledger, Exam Marks Roster, Dashboard KPIs & Reports.",
            "used_by": "Attendance, Fees & Accounts, Examinations, Reports Hub, Global Search.",
            "approval": "Direct Admin/Principal actions; medical views/edits, promotions & TCs are audit-logged.",
            "errors": "409 Duplicate admission number; 403 Access denied when Teacher attempts to open an unassigned student.",
            "outputs": "Branded PDF Student ID Cards, PDF Transfer Certificates, Student Strength / Admission / Class-Wise Reports.",
        },
        {
            "num": "4.3", "name": "Staff & HR Management",
            "purpose": "Unified directory for teaching faculty & non-teaching employees, one-step Teacher Login provisioning, and monthly payroll with PDF payslips.",
            "why": "Eliminates duplicate entry between HR records, Teacher Allocation, and User Accounts.",
            "owner": "School Admin (Register Teachers/Staff & Payroll) and Accountant (View Staff & Run Payroll).",
            "other_roles": "Principal (Read-only directory); Teacher is blocked (403).",
            "prereqs": "Salary structures configured in DB for staff included in monthly payroll.",
            "where": "Sidebar → 3. Staff & HR (/staff).",
            "steps": "1) Filter directory via All Staff / Teaching Faculty / Non-Teaching pills or search bar. 2) Click 'Register Teacher', fill details with auto-login checked, and copy the generated TCHxxx Login ID & Temp Password. 3) Click 'Add Non-Teaching Staff' for admin/support staff. 4) Click 'Run Payroll', pick Month & Year, then download branded PDF Payslips from 'Payroll & Payslips' tab.",
            "inputs": "Employee Code (unique), Full Name, Email, Phone, Joining Date (plus Qualification/Specialization for teachers).",
            "after_save": "Creates staff_profiles row (+ users & membership if auto-login checked); payroll generates payroll_runs & payslips.",
            "appears": "Staff Directory, Academics → Teacher Allocation dropdown, Timetable teacher list, Staff Attendance, Settings → User Accounts.",
            "used_by": "Academics (Teacher Allocation & Timetable), Attendance, Settings (Users), Reports (Teacher Report).",
            "approval": "Direct Admin/Accountant execution; unique constraint prevents running duplicate payroll for the same month.",
            "errors": "409 Employee code already exists; 409 Payroll already processed for selected month/year.",
            "outputs": "Individual Branded PDF Payslips, Teacher & Faculty Report (PDF/Excel).",
        },
        {
            "num": "4.4", "name": "Academics (Teacher Allocation, Timetable, Syllabus, Lesson Plans & Homework)",
            "purpose": "Configures Classes, Sections, Subjects, Teacher-to-Class/Subject Allocations, Class Teachers, Conflict-Checked Timetables with Principal Approval, Periods, Room Numbers, Syllabus Progress, Lesson Plans, Homework & Calendar.",
            "why": "Forms the operational backbone that controls which Teacher can access which students, attendance sheets, and exam marks.",
            "owner": "Principal & School Admin (Setup, Allocation, Timetable Approval); Teachers (Lesson Plans, Syllabus & Homework for assigned subjects).",
            "other_roles": "Accountant is strictly blocked (403).",
            "prereqs": "Classes, Sections, Subjects, and Teachers created before Allocation & Timetable.",
            "where": "Sidebar → 4. Academics (/academics) with 7 clean tabs.",
            "steps": "1) Teacher Allocation tab: assign Class + Section + Subject → Teacher (multiple per teacher allowed; duplicates blocked) and assign Class Teachers; review Teacher Workload Summary. 2) Timetable & Rooms tab: customize 24h Periods & Breaks and Room Numbers, fill Mon–Sat (+ optional Sunday) grid, and click 'Approve Timetable' (Principal). 3) Syllabus & Lesson Plans tab: add topics, click 50%/100% progress buttons, create Lesson Plans & cycle status. 4) Homework tab: post class assignments. 5) Use + Class / + Section / + Subject & Academic Calendar tabs for structural setup.",
            "inputs": "Allocation: Class, Section, Subject, Teacher, Periods/Wk; Timetable: Day (1–7), Period, Subject, Teacher, Room; Lesson/Homework: Class, Subject, Title, Dates.",
            "after_save": "Writes to class_subject_allocations, class_teachers, timetable_entries, timetable_approvals, period_configs, classrooms, syllabi, lesson_plans, homework_assignments.",
            "appears": "Immediately updates Teacher Dashboard (Today's Timetable & Assigned Classes), Principal Syllabus chart, Attendance & Exam dropdowns.",
            "used_by": "Students (teacher scoping), Attendance, Examinations, Dashboards.",
            "approval": "Principal formally approves class-section timetables (Draft → Approved, audited).",
            "errors": "409 Duplicate allocation; 409 Teacher or Classroom timetable clash; 403 Teacher editing unassigned subject.",
            "outputs": "Teacher Workload Summary, Weekly Timetable Grid, Principal Syllabus Completion Chart.",
        },
        {
            "num": "4.5", "name": "Attendance & Leave Management",
            "purpose": "Daily class-wise student attendance, staff attendance, leave approvals, audited attendance corrections, and graphical 14-day attendance reports.",
            "why": "Tracks daily presence/absence with immutable correction history and alerts Principal to low-attendance students.",
            "owner": "Teachers (mark assigned classes); Principal & School Admin (mark/monitor all, approve leaves, view audit).",
            "other_roles": "Accountant is strictly blocked (403).",
            "prereqs": "Enrolled students and Teacher-to-Class allocations.",
            "where": "Sidebar → 5. Attendance (/attendance).",
            "steps": "1) Student Daily Attendance: pick Class, Section, Date → click 'Mark All Present' → toggle Absent/Late/Half-Day/On Leave → click 'Save Attendance'. 2) Staff Attendance tab: mark staff statuses & Save. 3) Leave Requests tab: Principal/Admin click Approve/Reject. 4) Corrections Audit tab: inspect every modified attendance record. 5) Graphical Reports tab: view 14-day stacked trend chart.",
            "inputs": "Class, Section, Attendance Date, per-student status & optional remarks.",
            "after_save": "Upserts student_attendance; any status change on an existing record auto-writes attendance_correction_logs + audit_logs.",
            "appears": "Student 360° Profile, Principal Dashboard KPIs & 30-day Doughnut, Low Attendance widget, Attendance Report.",
            "used_by": "Student Profile, Principal Dashboard, Reports Hub.",
            "approval": "Leave requests require Principal/Admin approval; corrections are automatically audited.",
            "errors": "403 Access denied if Teacher selects unassigned class; note Gap #2 (missing Teacher '+ Apply Leave' modal in UI).",
            "outputs": "14-Day Stacked Daily Trend Chart, Attendance Corrections Log, PDF/Excel Attendance Report.",
        },
        {
            "num": "4.6", "name": "Fees & Accounts (Including School Expense Management)",
            "purpose": "Complete Indian Rupee (Rs.) fee lifecycle: structures, ledgers, full/partial payment collection, white-label printable PDF receipts, concessions, audited refunds, defaulters, and School Expense Management.",
            "why": "Ensures accurate backend financial math, prevents duplicate receipts, tracks operational spending, and calculates live Net Cashflow.",
            "owner": "Accountant & School Admin (Full operational control).",
            "other_roles": "Principal (Read-Only Financial Summary Overview via fees.summary); Teacher strictly blocked (403).",
            "prereqs": "Active Academic Year, Classes, Fee Categories, and Class Fee Structures.",
            "where": "Sidebar → 6. Fees & Accounts (/fees).",
            "steps": "1) Create Class Fee Structure ('+ New Fee Structure'). 2) Fee Ledger tab: click 'Collect' for full/partial payment (UPI/Cash/Bank/Online/Cheque) → immediately print or download branded PDF Receipt; click '%' for Concessions. 3) Receipts tab: reprint PDF receipts or process audited Refunds. 4) Defaulters tab: review overdue students & Export Excel. 5) Expenses tab: click 'Record Expense' to log operational costs (Utilities/Maintenance/Salaries/etc.) or cancel erroneous entries.",
            "inputs": "Payment: Account, Amount > 0, Mode, Date, Ref; Expense: Date, Category, Title, Amount > 0, Mode; Refund: Payment, Amount, Reason.",
            "after_save": "Atomically updates student_fee_accounts balance/status, inserts immutable fee_payments (unique receipt_number & idempotency_key) or school_expenses, and writes audit_logs.",
            "appears": "Receipts History, Student Profile (Admin/Acc only), Accountant Dashboard Cashflow, Principal Read-Only Summary, Financial Reports.",
            "used_by": "Accountant & Principal Dashboards, Student Profile, Reports Hub, Global Search.",
            "approval": "Completed payments are never deleted — only reversed via audited FeeRefund entries.",
            "errors": "400 Payment exceeds balance; 403 Principal/Teacher attempting fee mutations or viewing expenses.",
            "outputs": "White-Label Branded PDF & Print Fee Receipts, Defaulters Excel, 5 Live Analytics Charts, Financial Reports.",
        },
        {
            "num": "4.7", "name": "Examinations & Result Management",
            "purpose": "Configures examinations, subject-wise marks entry, rule-based grading & verification, class ranking, branded PDF Report Cards, and Excel result sheets.",
            "why": "Supports CBSE, ICSE, State Boards & custom rules without hardcoding one board's pass/fail criteria.",
            "owner": "Principal & School Admin (Setup, Verify Marks, Process & Publish); Teachers (Marks Entry for assigned subjects).",
            "other_roles": "Accountant is strictly blocked (403).",
            "prereqs": "Exam Types, Grading Scales, Exam Schedules, and Teacher subject allocations.",
            "where": "Sidebar → 7. Examinations (/exams).",
            "steps": "1) Click '+ Create Exam' (name, type, grading scale, dates). 2) Subject-wise Marks Entry tab: Teacher picks assigned Class+Subject schedule, enters marks (or checks Absent), clicks 'Save Marks'. 3) Principal/Admin clicks 'Verify & Process Results' in top bar. 4) Results & Report Cards tab: download individual Branded PDF Report Cards or 'Export Excel Sheet'.",
            "inputs": "Exam Name, Type, Grading Scale, Dates; Marks Obtained (0..max_marks) or Absent flag.",
            "after_save": "Saves exam_marks (draft → verified), calculates exam_results (total, %, grade, rank, pass/fail), publishes exam, logs audit.",
            "appears": "Class Result Sheet, Student 360° Profile Exams tab, Principal Dashboard Exam Performance Chart, Exam Reports.",
            "used_by": "Student Profile, Principal Dashboard, Reports Hub.",
            "approval": "Two-stage workflow: Teacher enters draft marks → Principal/Admin verifies & publishes results.",
            "errors": "400 Marks exceed max_marks; 403 Teacher entering marks for unassigned subject; see Gap #5 for Schedule/Grading UI modals.",
            "outputs": "Official School-Branded PDF Report Cards, Class Result Sheet Excel (.xlsx), Examination Reports.",
        },
        {
            "num": "4.8", "name": "Reports & Analytics Hub",
            "purpose": "Centralized generator for 13 operational, academic, attendance, HR, and financial reports with filters, Print, Excel, and Branded PDF export.",
            "why": "Provides instant management and audit reports directly from live database tables.",
            "owner": "All 4 internal roles (dynamically filtered by role permissions).",
            "other_roles": "School Admin (all 13), Principal (9 incl. Financial Summary), Accountant (Finance + Students + Staff), Teacher (Academic & Attendance).",
            "prereqs": "Data recorded in underlying modules.",
            "where": "Sidebar → 8. Reports & Analytics (/reports).",
            "steps": "1) Select desired report from left panel. 2) Apply optional Class, Date From, Date To, or Search filters → click 'Apply Filters'. 3) Click 'Print', 'Export Excel', or 'Official PDF'.",
            "inputs": "Report selection + optional filters.",
            "after_save": "Read-only query; streams live table JSON, .xlsx workbook, or branded PDF.",
            "appears": "Interactive table preview on screen or downloaded file.",
            "used_by": "Reads across Students, Attendance, Fees, Examinations, Staff, and Audit Logs.",
            "approval": "None (backend _is_report_allowed() blocks unauthorized report types with 403).",
            "errors": "Known UI bug (Gap #4): initial mount defaults to fee_collection causing 403 toast for Teachers/Principals until another report is clicked.",
            "outputs": "13 live reports in Table, Print, Excel (.xlsx), and Official School-Branded PDF formats.",
        },
        {
            "num": "4.9", "name": "Settings (Branding, Rules, Users, Roles, Announcements, MFA & Audit)",
            "purpose": "Unified administration console for school branding, receipt rules, user provisioning/permanent deletion, custom RBAC, school announcements, 2FA, and audit logs.",
            "why": "Keeps all configuration and security controls cleanly organized under one sidebar section.",
            "owner": "School Admin (all 6 tabs).",
            "other_roles": "Principal (views Profile/Rules, publishes Announcements/Circulars, views Audit Trail; blocked from Users/Config Save). Teacher & Accountant have no Settings access.",
            "prereqs": "School Admin login (admin@code).",
            "where": "Sidebar → 9. Settings (/settings).",
            "steps": "1) Branding tab: upload School Logo & Signature + edit school details. 2) Rules tab: set Receipt Prefix, Footer, Late Fee/day, Min Attendance %. 3) User Accounts & Roles tab: Add/Edit/Reset/Deactivate/Permanently Delete staff users, bulk CSV import, or customize RBAC matrix. 4) Announcements tab: publish notices/circulars & configure SMS/Email/WhatsApp/UPI credentials. 5) MFA tab: enable Google Authenticator TOTP. 6) Audit Trail tab: review timestamped security & financial logs.",
            "inputs": "Profile: School Name; User: Full Name + Role; Announcement: Title + Content.",
            "after_save": "Updates schools, school_settings, users, memberships, staff_profiles (auto-linked!), role_permission_configs, announcements, and audit_logs.",
            "appears": "Logo & Signature appear immediately in sidebar & every PDF; new users can sign in instantly with auto Login ID.",
            "used_by": "Global across all ERP modules.",
            "approval": "School Admin exclusive governance; permanent user deletion requires confirmation modal.",
            "errors": "400 Invalid image magic bytes (must be genuine PNG/JPG/WEBP ≤ 2 MB); 403 Cannot delete own admin account.",
            "outputs": "User Directory Excel/CSV Export, Audit Log table, Notification History log.",
        },
    ]

    for idx, mod in enumerate(modules):
        add_15_point_module(story, st, mod)
        if mod["num"] == "4.0":
            story.append(embed_screenshot(st, "02_platform_super_admin.png", "Figure 2: Platform Super Admin Console — Multi-School KPIs & Editable Pricing Plans (/platform).", max_h_mm=84))
        elif mod["num"] == "4.1":
            story.append(embed_screenshot(st, "03_school_admin_dashboard.png", "Figure 3: School Admin Dashboard showing the clean 9-section sidebar, core KPIs, and admission/strength charts.", max_h_mm=78))
            story.append(embed_screenshot(st, "04_principal_dashboard.png", "Figure 4: Principal Dashboard showing Academic Oversight KPIs, Read-Only Financial Summary, and Syllabus chart.", max_h_mm=78))
        elif mod["num"] == "4.3":
            story.append(embed_screenshot(st, "07_staff_hr.png", "Figure 5: Unified Staff & HR Directory with Teaching/Non-Teaching filters and Payroll integration (/staff).", max_h_mm=78))
        elif mod["num"] == "4.4":
            story.append(embed_screenshot(st, "05_teacher_allocation.png", "Figure 6: Dedicated Teacher Allocation screen in Academics with duplicate prevention & Class Teacher assignment.", max_h_mm=78))
            story.append(embed_screenshot(st, "06_teacher_timetable.png", "Figure 7: Teacher Workspace showing role-filtered 6-item sidebar and full-day Weekly Timetable Grid (up to 14:45).", max_h_mm=78))
        elif mod["num"] == "4.6":
            story.append(embed_screenshot(st, "08_accountant_fees_expenses.png", "Figure 8: Accountant Fees & Accounts Workspace with Fee Ledger, Receipts, Defaulters, Refunds & Expenses tabs.", max_h_mm=78))
            story.append(embed_screenshot(st, "09_principal_readonly_finance.png", "Figure 9: Principal Read-Only Financial Summary Overview (charts & KPIs only, zero transaction controls).", max_h_mm=78))
        elif mod["num"] == "4.9":
            story.append(embed_screenshot(st, "10_settings_users_rbac.png", "Figure 10: Unified Settings screen with 6 tabs and embedded User Management (auto Login IDs & Permanent Delete).", max_h_mm=78))

    story.append(PageBreak())

    # ================= SECTION 05 & 06: CHRONOLOGICAL WORKFLOWS + 9 VECTOR DIAGRAMS =================
    story.append(make_section_banner(st, "05 & 06", "Complete School Workflows & End-to-End Flowcharts", "Chronological operational sequences verified against actual database handoffs and role approvals"))

    workflows = [
        ("Workflow A — Initial School Setup",
         "Platform Super Admin onboards the school (generating admin@code + temp password) → School Admin changes temp password, uploads Logo/Signature & configures Receipt Rules → School Admin creates Classes, Sections & Subjects → School Admin registers Principal (PRI001), Teachers (TCHxxx) & Accountant (ACC001).",
         [("SUPER ADMIN", "Onboard School", "Set Plan & Price", "#0F2942"),
          ("SCHOOL ADMIN", "First Login", "Upload Logo & Rules", "#0E4D2E"),
          ("SCHOOL ADMIN", "Academic Setup", "Classes & Subjects", "#0E4D2E"),
          ("SCHOOL ADMIN", "Provision Staff", "PRI / TCH / ACC IDs", "#0E4D2E")]),
        ("Workflow B — Student Admission",
         "School Admin/Principal admits student into Active Academic Year + Class + Section → System creates student & enrollment rows → If an active Class Fee Structure exists, StudentFeeAccount is auto-initialized → Student immediately appears in Attendance & Exam rosters.",
         [("ADMIN / PRIN", "Admit Student", "Class, Sec & Roll No", "#0E4D2E"),
          ("SYSTEM DB", "Save Enrollment", "students + enrolls", "#334155"),
          ("FEES ENGINE", "Auto Fee Account", "If Structure Active", "#C88B18"),
          ("ALL MODULES", "Live Sync", "Attendance & Exams", "#1D4ED8")]),
        ("Workflow C — Staff & Teacher Registration",
         "School Admin registers teacher in Staff & HR (or Settings → User Accounts) → System creates StaffProfile AND User Membership (TCHxxx + Temp Password) in one step → Teacher logs in, completes mandatory password change, and enters Teacher Workspace.",
         [("SCHOOL ADMIN", "Register Teacher", "Staff & HR / Users", "#0E4D2E"),
          ("SYSTEM DB", "Auto-Link Profile", "staff + TCHxxx ID", "#334155"),
          ("TEACHER", "First Login", "Force New Password", "#1D4ED8"),
          ("RBAC ENGINE", "Scoped Access", "Awaits Allocation", "#0F2942")]),
        ("Workflow D — Teacher & Subject Allocation",
         "Admin creates Classes, Sections & Subjects → Principal opens Academics → Teacher Allocation → Selects Class, Section, Subject & Teacher (multiple allowed; duplicates blocked with 409) + assigns Class Teacher → Teacher immediately sees only those assigned classes, students & subjects.",
         [("SCHOOL ADMIN", "Create Structure", "Classes & Subjects", "#0E4D2E"),
          ("PRINCIPAL", "Allocate Teacher", "Class+Sec+Subject", "#0F2942"),
          ("BACKEND GUARD", "Duplicate Check", "409 if Already Set", "#B91C1C"),
          ("TEACHER", "Read-Only View", "Scoped Roster Live", "#1D4ED8")]),
        ("Workflow E — Timetable Creation & Approval",
         "Principal/Admin configures 24h Periods & Breaks and Room Numbers → Assigns Subject, Teacher & Room per Mon–Sat (+ Sun) slot → Backend blocks Teacher or Room clashes (409) → Principal clicks 'Approve Timetable' (Draft → Approved) → Appears live on Teacher Dashboard.",
         [("PRINCIPAL", "Periods & Rooms", "Custom 24h Timings", "#0F2942"),
          ("PRINCIPAL", "Assign Slots", "Mon–Sat / Sun Grid", "#0F2942"),
          ("CONFLICT CHECK", "Clash Validation", "Teacher & Room 409", "#B91C1C"),
          ("PRINCIPAL", "Approve Timetable", "Live on Teacher App", "#0E4D2E")]),
        ("Workflow F & G — Teacher Daily Routine & Student Attendance",
         "Teacher checks Today's Timetable → Marks Daily Attendance for assigned class ('Mark All Present' + absentees) → Backend validates teacher_scope (403 if unassigned) and logs any edits to attendance_correction_logs → Teacher updates Lesson Plans, Syllabus % & Homework → Principal monitors live KPIs & 30-day charts.",
         [("TEACHER", "Today's Timetable", "Check Assigned Classes", "#1D4ED8"),
          ("TEACHER", "Mark Attendance", "Scoped Class Only", "#1D4ED8"),
          ("AUDIT ENGINE", "Track Changes", "Correction Logs", "#334155"),
          ("PRINCIPAL", "Monitor Trends", "30-Day Analytics", "#0F2942")]),
        ("Workflow H — Accountant Fees, Receipts & School Expenses",
         "Accountant sets Class Fee Structures → Collects Full/Partial payments (UPI/Cash/Bank/Cheque) → Backend atomically updates balance, generates unique receipt number & branded PDF Receipt → Applies Concessions or Audited Refunds → Records School Expenses → Live Net Cashflow updates Accountant & Principal Summary.",
         [("ACCOUNTANT", "Fee Structures", "Class Fee Plans", "#C88B18"),
          ("ACCOUNTANT", "Collect Payment", "Full / Partial + Mode", "#C88B18"),
          ("FINANCE ENGINE", "Atomic Receipt", "Balance + Branded PDF", "#0E4D2E"),
          ("ACCOUNTANT", "Record Expenses", "Live Net Cashflow", "#0F2942")]),
        ("Workflow I — Examination & Result Processing",
         "Principal/Admin creates Exam & Grading Scale → Teachers enter subject marks for assigned schedules (saved as draft) → Principal clicks 'Verify & Process Results' → Backend computes %, Grade, Rank & Pass/Fail via school's Grading Scale → Generates Branded PDF Report Cards & Class Excel Sheet.",
         [("PRINCIPAL", "Create Exam", "Type + Grading Scale", "#0F2942"),
          ("TEACHER", "Enter Marks", "Assigned Subject Only", "#1D4ED8"),
          ("PRINCIPAL", "Verify & Publish", "Rule-Based Grading", "#0E4D2E"),
          ("OUTPUTS", "Report Cards", "Branded PDF + Excel", "#C88B18")]),
        ("Workflow J & K — Principal Oversight & Admin Governance",
         "Principal supervises daily Attendance, approves pending Leaves inline, monitors Syllabus % & Timetable Approvals, publishes Exams, and reviews Read-Only Financial Overview. School Admin oversees Admissions, Staff & User Accounts, Role Permissions, Payroll, Branding, and Security Audit Trail.",
         [("PRINCIPAL", "Daily Oversight", "Attendance & Leaves", "#0F2942"),
          ("PRINCIPAL", "Academic Audit", "Syllabus & Exams", "#0F2942"),
          ("SCHOOL ADMIN", "User & Config", "Accounts & Branding", "#0E4D2E"),
          ("AUDIT TRAIL", "Full Traceability", "Immutable DB Logs", "#334155")]),
    ]

    for title, desc, diag_steps in workflows:
        story.append(KeepTogether([
            Paragraph(title, st["h2"]),
            Paragraph(desc, st["body"]),
            draw_workflow_diagram(title, diag_steps),
            Spacer(1, 6),
        ]))

    story.append(PageBreak())

    # ================= SECTION 07: DASHBOARD & CHART EXPLANATIONS =================
    story.append(make_section_banner(st, "07", "Dashboard Metrics & Interactive Chart Reference", "Exact live database formulas, axes, legends, and actionable guidance for every chart"))
    chart_rows = [
        ["Monthly Admission Trends\n(Line Chart — School Admin)", "X: Apr–Mar months\nY: Student Count", "students.admission_date", "Identifies seasonal admission peaks & campaign ROI."],
        ["Student Strength by Class\n(Bar Chart — School Admin)", "X: Class Name\nY: Active Students", "student_enrollments (current AY)", "Flags over-capacity sections needing split."],
        ["Attendance Analytics — 30 Days\n(Doughnut — Principal)", "Segments: Present, Absent, Late, On Leave", "student_attendance (last 30d)", "Tracks overall attendance discipline & absenteeism."],
        ["Syllabus Completion by Subject\n(Bar Chart — Principal)", "X: Subject Name\nY: 0–100% Completion", "AVG(syllabi.completion_percent)", "Highlights lagging subjects ahead of examinations."],
        ["Academic Performance\n(Grouped Bar — Principal)", "X: Class · Bars: Top 5 Subjects avg marks", "AVG(exam_marks.marks_obtained)", "Compares subject mastery across grades."],
        ["Fee Collection vs Outstanding\n(Doughnut — Accountant & Principal Read-Only)", "Segments: Collected vs Outstanding + Center %", "student_fee_accounts totals", "Instant gauge of annual fee realization."],
        ["Monthly Fee Collection\n(Grouped Bar — Accountant & Principal Read-Only)", "X: Apr–Mar or Jan–Dec\nGreen: Collected · Grey: Target", "fee_payments vs Expected/12", "Tracks cashflow pacing across the school year."],
        ["Payment Mode Distribution\n(Pie Chart — Accountant)", "Cash, UPI, Bank Transfer, Online, Cheque", "SUM(fee_payments.amount) by mode", "Reconciles bank/UPI settlements vs physical cash."],
        ["Expenses by Category\n(Bar Chart — Accountant)", "X: Expense Category\nY: Total Spend (Rs.)", "SUM(school_expenses.amount)", "Controls operational overhead & Net Cashflow."],
    ]
    story.append(make_table(st, ["Chart & Role", "Axes / Segments", "Live Database Source", "Management Action"], chart_rows, [44 * mm, 42 * mm, 44 * mm, CONTENT_W - 130 * mm]))
    story.append(Spacer(1, 8))

    # ================= SECTION 08: ROLE-WISE QUICK START GUIDES =================
    story.append(make_section_banner(st, "08", "Role-Wise Day-1 Quick Start Checklists", "Practical step-by-step onboarding guide for each of the 4 internal school roles"))
    qs_blocks = [
        ("1. School Admin Quick Start (Login: admin@sps / School Code: SPS)", [
            "Sign in at /login and set your permanent password if prompted on first login.",
            "Open Settings → School Profile & Branding → upload Official School Logo & Signature and save affiliation details.",
            "Open Settings → Academic & Receipt Rules → verify Receipt Prefix, Footer, Late Fee/day, and Min Attendance %.",
            "Open Academics → verify Classes, Sections, and Subjects.",
            "Open Staff & HR → register Teaching Faculty & Non-Teaching Staff (note generated TCHxxx Login IDs).",
            "Open Settings → User Accounts & Roles → create Principal (PRI001) and Accountant (ACC001) accounts.",
            "Open Students & Admissions → admit students individually or upload Bulk CSV template.",
            "Open Settings → MFA & Security → activate TOTP Two-Factor Authentication.",
        ]),
        ("2. Principal Quick Start (Login: PRI001 / School Code: SPS)", [
            "Sign in and review Principal Dashboard (Attendance, Syllabus Progress, Pending Leaves, Read-Only Financial Summary).",
            "Open Academics → Teacher Allocation → assign Teachers to every Class + Section + Subject and designate Class Teachers.",
            "Open Academics → Timetable & Rooms → configure school Periods (24h timings) & Room Numbers, assign slots, and click Approve Timetable.",
            "Open Academics → Academic Calendar → add school holidays and term events.",
            "Check Dashboard daily to approve/reject pending Leave Requests and track Low-Attendance Students.",
            "During exam cycles, open Examinations → create Exam, verify Teacher marks, click Verify & Process Results, and download PDF Report Cards.",
        ]),
        ("3. Teacher Quick Start (Login: TCH001 / School Code: SPS)", [
            "Sign in and review Teacher Dashboard (Today's Timetable, My Assigned Classes & Subjects, Announcements).",
            "Open Attendance → Student Daily Attendance → pick your assigned class/section → click Mark All Present, toggle absentees, and click Save.",
            "Open Academics → Syllabus & Lesson Plans → record daily Lesson Plans and update chapter completion % (50% / 100%).",
            "Open Academics → Homework → post class homework with due dates.",
            "During exams, open Examinations → Subject-wise Marks Entry → enter marks for your assigned subjects and click Save Marks.",
            "Open Students & Admissions to review your assigned class roster and 360° student academic/attendance profiles.",
        ]),
        ("4. Accountant Quick Start (Login: ACC001 / School Code: SPS)", [
            "Sign in and review Accountant Dashboard (Expected/Collected/Outstanding Fees, Today's Collection, Total Expenses, Net Cashflow).",
            "Open Fees & Accounts → Structures → verify or create Class Fee Structures for the active Academic Year.",
            "Open Fees & Accounts → Fee Ledger → click Collect on student accounts to record full/partial Cash/UPI/Bank payments and print branded PDF Receipts.",
            "Use '%' icon on Fee Ledger to record approved Concessions, and Receipts tab → Refund for audited reversals.",
            "Open Fees & Accounts → Expenses → record operational school bills (Utilities, Maintenance, Stationery, etc.).",
            "Export Defaulters Excel weekly, run Monthly Payroll in Staff & HR, and generate Financial Reports in Reports & Analytics.",
        ]),
    ]
    for title, items in qs_blocks:
        blk = [Paragraph(title, st["h2"])]
        for i, item in enumerate(items, 1):
            blk.append(Paragraph(f"<b>{i}.</b> {item}", st["bullet"]))
        story.append(KeepTogether(blk))

    story.append(PageBreak())

    # ================= SECTION 09: TROUBLESHOOTING =================
    story.append(make_section_banner(st, "09", "Troubleshooting & Common Error Resolutions", "Real API error messages you may encounter and how to resolve them quickly"))
    tr_rows = [
        ["401 Invalid Login ID / Email or password", "Wrong password, wrong Login ID, or permanently deleted user.", "Verify School Code & Login ID; ask School Admin to Reset Password in Settings → User Accounts."],
        ["400 Multiple schools have this Login ID", "Short ID (e.g. TCH001) exists in more than one school tenant.", "Enter your School Code (e.g. SPS or OIS) in the School Code input field on Login."],
        ["403 Parent & Student portals are disabled", "Attempted login with legacy PAR001 / STU001 account.", "This ERP is internal staff-only; sign in with an Admin, Principal, Teacher, or Accountant ID."],
        ["403 Not assigned to this class / subject", "Teacher tried viewing or marking an unassigned class or exam subject.", "Principal/Admin must add the assignment in Academics → Teacher Allocation."],
        ["409 Duplicate allocation", "Class + Section + Subject already assigned for that Academic Year.", "Delete the old row in Academics → Teacher Allocation, then allocate the new teacher."],
        ["409 Timetable Conflict (Teacher / Room)", "Teacher or Classroom already booked in that day & period.", "Pick a free period, alternate teacher, or available Room Number."],
        ["403 Toast on opening Reports Hub", "UI defaults to fee_collection before loading Teacher/Principal catalog.", "Click any allowed report in the left panel (known bug logged as Gap #4)."],
        ["SMS / Email / WhatsApp 'not_configured'", "No live third-party provider credentials saved yet.", "Add real MSG91/Twilio, SMTP, or Meta WhatsApp keys in Settings → Announcements → Integrations."],
    ]
    story.append(make_table(st, ["Error / Symptom", "Actual Cause", "Step-by-Step Fix"], tr_rows, [52 * mm, 56 * mm, CONTENT_W - 108 * mm]))
    story.append(Spacer(1, 8))

    # ================= SECTION 10: SYSTEM GAPS & RECOMMENDATIONS =================
    story.append(make_section_banner(st, "10", "System Gaps & Recommended Improvements", "12 honest, source-verified gaps found during audit — documented without altering your live site"))
    gaps_rows = [
        ["1", "<b>CRITICAL</b>", "School Admin & Principal are Two Separate Roles", "School Admin, Principal", "You confirmed School Admin and Principal are one role in your school; keeping two logins splits daily oversight.", "Merge into 1 unified Principal/School Admin role with 1 combined Executive Dashboard (leaving 3 clean roles: Principal/Admin, Teacher, Accountant)."],
        ["2", "<b>HIGH</b>", "No '+ Apply Leave' UI Form on Attendance Page", "Teacher", "Backend POST /attendance/leaves works, but Teachers have no UI modal to submit leave requests.", "Add '+ Apply for Leave' button & modal on Attendance → Leave Requests and Teacher Dashboard."],
        ["3", "<b>HIGH</b>", "Staff Attendance Endpoint Shares attendance.mark", "Teacher, Admin", "Teachers hold attendance.mark for students, allowing API access to /attendance/staff/mark.", "Add separate attendance.staff.mark permission for Admin/Principal only and hide Staff tab from Teachers."],
        ["4", "<b>HIGH</b>", "ReportsPage Defaults to fee_collection on Mount", "Teacher, Principal", "Triggers an immediate 403 toast on opening /reports before role catalog loads.", "Initialize selectedReport from the first item returned by GET /reports/catalog."],
        ["5", "<b>HIGH</b>", "Missing UI Modals for Exam Schedules & Grading Scales", "Principal, Admin", "Backend supports schedules & grading scales, but UI only has '+ Create Exam'.", "Add '+ Add Subject Schedule' and '+ New Grading Scale' modals in ExamsPage."],
        ["6", "<b>MEDIUM</b>", "Admission Modal Retains Portal Account Checkboxes", "School Admin", "Parent/Student portals are disabled, yet admission form still shows STUxxx/PARxxx checkboxes.", "Remove portal checkboxes from StudentsPage.jsx and default flags to False."],
        ["7", "<b>MEDIUM</b>", "Missing UI Forms for Academic Year, Fee Category & Late Fee", "Admin, Accountant", "Backend APIs exist, but next-year setup and custom fee heads/penalties lack UI modals.", "Add '+ New Academic Year' in Academics and '+ Category' / 'Apply Penalty' in FeesPage."],
        ["8", "<b>MEDIUM</b>", "Staff & HR Missing Salary Structure Config UI", "Admin, Accountant", "Payroll runs on existing salary structures, but editing Basic/HRA/DA/PF lacks UI.", "Add inline 'Configure Salary' modal per employee in StaffHRPage.jsx."],
        ["9", "<b>MEDIUM</b>", "Reports Export Checks reports.read Not reports.export", "Teacher", "Teachers without reports.export can still export PDF/Excel reports.", "Enforce reports.export on format=pdf|excel in reports.py and hide export buttons."],
        ["10", "<b>LOW</b>", "Legacy UI Labels & Dormant Backend Routes", "School Admin", "User cards show Parents:0/Students:0; legacy LIB/TRN/HRM rows exist in dev DB; dormant library/transport/inventory routes mounted.", "Clean up legacy labels, prune unused demo roles, and unmount deprecated routes."],
        ["11", "<b>LOW</b>", "Homework & Lesson Plan Delete UI Icons", "Teacher, Principal", "Backend DELETE endpoints exist but UI tables omit a delete action icon.", "Add Trash icon with confirmation on Homework & Lesson Plans tables."],
        ["12", "<b>EXTERNAL</b>", "SMS, Email, WhatsApp & UPI Payment Gateways", "Admin, Accountant", "External dispatch honestly logs 'not_configured' without real provider keys.", "Add live MSG91/Twilio, SMTP/SES, Meta WhatsApp & Razorpay credentials at launch."],
    ]
    story.append(make_table(
        st,
        ["#", "Priority", "Audited Gap", "Role(s)", "Why It Matters", "Recommended Fix"],
        gaps_rows,
        [7 * mm, 18 * mm, 35 * mm, 20 * mm, 46 * mm, CONTENT_W - 126 * mm],
        header_bg=RED,
    ))
    story.append(Spacer(1, 8))

    # ================= SECTION 11: GLOSSARY =================
    story.append(make_section_banner(st, "11", "Glossary of School ERP Terms", "Plain-English reference for new school staff and administrators"))
    gloss_rows = [
        ["Academic Year (AY)", "School session calendar (default Indian cycle: April 1 – March 31, e.g., AY 2026-27)."],
        ["Audit Log", "Permanent, tamper-resistant record showing which user performed an action, when, and from which IP."],
        ["Class Teacher", "Designated homeroom teacher responsible for a specific Class & Section."],
        ["Idempotency Key", "Unique transaction tag ensuring double-clicking 'Collect Fee' never creates duplicate payments or receipts."],
        ["Internal Login ID", "Auto-generated school username (admin@sps, PRI001, TCH001, ACC001) requiring no personal Gmail."],
        ["Multi-Tenancy (school_id)", "Architecture allowing one SaaS server to host multiple schools with strict data separation."],
        ["Net Cashflow", "Total Fees Collected minus Total School Expenses recorded in the active period."],
        ["RBAC", "Role-Based Access Control — backend enforcement restricting API actions strictly to permitted roles."],
        ["Row-Level Security (RLS)", "PostgreSQL database-level enforcement isolating every table row by school_id."],
        ["Teacher Allocation", "Mapping of (Academic Year, Class, Section, Subject) → Teacher controlling workload & Teacher visibility."],
        ["TOTP MFA", "Two-Factor Authentication using a 6-digit rotating code from Google Authenticator or Authy."],
        ["White-Label Branding", "Replacing default headers with each school's own logo, signature & letterhead on every PDF output."],
    ]
    story.append(make_table(st, ["Term", "Plain-English Explanation"], gloss_rows, [45 * mm, CONTENT_W - 45 * mm], header_bg=NAVY))

    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"PDF generated successfully: {OUT_PDF} ({OUT_PDF.stat().st_size:,} bytes)")


if __name__ == "__main__":
    generate_pdf()
