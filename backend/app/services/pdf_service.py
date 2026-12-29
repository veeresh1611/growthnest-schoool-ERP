import io
from decimal import Decimal
from typing import Any, Dict, List, Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    Image,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.core.formatting import amount_to_indian_words, format_date_in, format_inr
from app.core.storage import storage_service

NAVY = colors.HexColor("#0F2942")
BRAND_GREEN = colors.HexColor("#0E4D2E")
GOLD = colors.HexColor("#C68F1E")
SLATE_BG = colors.HexColor("#F8FAFC")
BORDER_GREY = colors.HexColor("#CBD5E1")
MUTED = colors.HexColor("#475569")


def _school_header_block(school: Any, doc_title: str, styles) -> List[Any]:
    elements: List[Any] = []
    logo_cell: Any = ""
    if getattr(school, "logo_key", None):
        lp = storage_service.get_local_path(school.logo_key)
        if lp:
            try:
                logo_cell = Image(str(lp), width=20 * mm, height=20 * mm, kind="proportional")
            except Exception:
                logo_cell = ""

    title_style = ParagraphStyle(
        "SchoolTitle",
        parent=styles["Heading1"],
        fontSize=15,
        textColor=NAVY,
        spaceAfter=2,
        leading=18,
    )
    sub_style = ParagraphStyle(
        "SchoolSub",
        parent=styles["Normal"],
        fontSize=8.5,
        textColor=MUTED,
        leading=11,
    )

    addr_parts = [p for p in [school.address, school.city, school.state, school.pincode] if p]
    meta_parts = []
    if school.board_type:
        meta_parts.append(f"Board: {school.board_type}")
    if school.affiliation_no:
        meta_parts.append(f"Affiliation No: {school.affiliation_no}")
    if school.udise_code:
        meta_parts.append(f"UDISE: {school.udise_code}")

    contact_parts = []
    if school.phone:
        contact_parts.append(f"Phone: {school.phone}")
    if school.email:
        contact_parts.append(f"Email: {school.email}")

    info_flow = [
        Paragraph(f"<b>{school.name}</b>", title_style),
    ]
    if addr_parts:
        info_flow.append(Paragraph(", ".join(addr_parts), sub_style))
    if meta_parts:
        info_flow.append(Paragraph(" | ".join(meta_parts), sub_style))
    if contact_parts:
        info_flow.append(Paragraph(" | ".join(contact_parts), sub_style))

    badge_style = ParagraphStyle(
        "DocBadge",
        parent=styles["Normal"],
        fontSize=10,
        textColor=colors.white,
        alignment=1,
        leading=13,
    )
    badge = Table([[Paragraph(f"<b>{doc_title}</b>", badge_style)]], colWidths=[44 * mm])
    badge.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), BRAND_GREEN),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ])
    )

    if logo_cell:
        hdr = Table([[logo_cell, info_flow, badge]], colWidths=[24 * mm, 112 * mm, 46 * mm])
    else:
        hdr = Table([[info_flow, badge]], colWidths=[136 * mm, 46 * mm])

    hdr.setStyle(
        TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ])
    )
    elements.append(hdr)
    elements.append(Spacer(1, 3 * mm))
    elements.append(HRFlowable(width="100%", thickness=1.2, color=NAVY))
    elements.append(Spacer(1, 4 * mm))
    return elements


def generate_fee_receipt_pdf(receipt_data: Dict[str, Any], school: Any, settings_obj: Any) -> bytes:
    """Generates a commercial-grade Indian School Fee Receipt PDF with the active school's branding."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
    )
    styles = getSampleStyleSheet()
    small = ParagraphStyle("Small", parent=styles["Normal"], fontSize=8.5, leading=11)
    bold_small = ParagraphStyle("BoldSmall", parent=small, fontName="Helvetica-Bold")

    story: List[Any] = []
    story.extend(_school_header_block(school, "FEE RECEIPT", styles))

    # Receipt Meta + Student Details Grid
    info_rows = [
        [
            Paragraph(f"<b>Receipt No:</b> {receipt_data['receipt_number']}", small),
            Paragraph(f"<b>Date:</b> {receipt_data['payment_date_display']}", small),
            Paragraph(f"<b>Academic Year:</b> {receipt_data['academic_year']}", small),
        ],
        [
            Paragraph(f"<b>Student Name:</b> {receipt_data['student_name']}", small),
            Paragraph(f"<b>Admission No:</b> {receipt_data['admission_number']}", small),
            Paragraph(f"<b>Class / Sec:</b> {receipt_data['class_section']}", small),
        ],
        [
            Paragraph(f"<b>Parent / Father:</b> {receipt_data['parent_name']}", small),
            Paragraph(f"<b>Roll No:</b> {receipt_data.get('roll_number') or '-'}", small),
            Paragraph(f"<b>Payment Mode:</b> {receipt_data['payment_mode'].upper()}", small),
        ],
        [
            Paragraph(f"<b>Transaction Ref:</b> {receipt_data.get('transaction_ref') or '-'}", small),
            Paragraph(f"<b>Status:</b> {receipt_data['status'].upper()}", small),
            Paragraph(f"<b>Contact:</b> {receipt_data.get('parent_phone') or '-'}", small),
        ],
    ]
    meta_tbl = Table(info_rows, colWidths=[66 * mm, 58 * mm, 58 * mm])
    meta_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), SLATE_BG),
            ("BOX", (0, 0), (-1, -1), 0.6, BORDER_GREY),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_GREY),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ])
    )
    story.append(meta_tbl)
    story.append(Spacer(1, 5 * mm))

    # Itemized Fee Table
    table_data = [[
        Paragraph("<b>#</b>", bold_small),
        Paragraph("<b>Fee Head / Description</b>", bold_small),
        Paragraph("<b>Amount (INR)</b>", ParagraphStyle("RightB", parent=bold_small, alignment=2)),
    ]]
    items = receipt_data.get("breakdown") or [{"label": "School Tuition & Academic Fees", "amount": receipt_data["amount"]}]
    for idx, item in enumerate(items, start=1):
        table_data.append([
            str(idx),
            str(item.get("label", "Fee Payment")),
            format_inr(item.get("amount", 0)),
        ])

    if Decimal(str(receipt_data.get("late_fee_component", 0))) > 0:
        table_data.append(["", "Late Payment Fee", format_inr(receipt_data["late_fee_component"])])

    table_data.append(["", Paragraph("<b>Amount Paid Now</b>", bold_small), Paragraph(f"<b>{format_inr(receipt_data['amount'])}</b>", ParagraphStyle("RB2", parent=bold_small, alignment=2))])
    table_data.append(["", "Total Annual Fee", format_inr(receipt_data.get("total_fee", 0))])
    if Decimal(str(receipt_data.get("concession_amount", 0))) > 0:
        table_data.append(["", "Approved Concession / Scholarship", f"- {format_inr(receipt_data['concession_amount'])}"])
    table_data.append(["", "Cumulative Paid (incl. this receipt)", format_inr(receipt_data.get("cumulative_paid", 0))])
    table_data.append(["", Paragraph("<b>Balance Outstanding</b>", bold_small), Paragraph(f"<b>{format_inr(receipt_data.get('balance_amount', 0))}</b>", ParagraphStyle("RB3", parent=bold_small, alignment=2))])

    fee_tbl = Table(table_data, colWidths=[12 * mm, 128 * mm, 42 * mm])
    fee_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("ALIGN", (2, 1), (2, -1), "RIGHT"),
            ("BOX", (0, 0), (-1, -1), 0.7, BORDER_GREY),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_GREY),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("BACKGROUND", (0, len(table_data) - 5), (-1, len(table_data) - 5), colors.HexColor("#EEF7F2")),
            ("BACKGROUND", (0, len(table_data) - 1), (-1, len(table_data) - 1), SLATE_BG),
        ])
    )
    story.append(fee_tbl)
    story.append(Spacer(1, 4 * mm))

    story.append(
        Paragraph(
            f"<b>Amount in Words:</b> {amount_to_indian_words(receipt_data['amount'])}",
            small,
        )
    )
    if receipt_data.get("remarks"):
        story.append(Spacer(1, 2 * mm))
        story.append(Paragraph(f"<b>Remarks:</b> {receipt_data['remarks']}", small))

    story.append(Spacer(1, 10 * mm))

    # Signature & Footer
    sig_img: Any = ""
    if getattr(school, "signature_key", None):
        sp = storage_service.get_local_path(school.signature_key)
        if sp:
            try:
                sig_img = Image(str(sp), width=30 * mm, height=12 * mm, kind="proportional")
            except Exception:
                sig_img = ""

    sig_tbl = Table(
        [
            [
                Paragraph("<b>Parent / Depositor Signature</b>", small),
                sig_img if sig_img else "",
            ],
            [
                Paragraph("___________________________", small),
                Paragraph("<b>Authorized Signatory / Accounts Office</b>", ParagraphStyle("RightSig", parent=small, alignment=2)),
            ],
        ],
        colWidths=[91 * mm, 91 * mm],
    )
    sig_tbl.setStyle(TableStyle([("ALIGN", (1, 0), (1, -1), "RIGHT"), ("VALIGN", (0, 0), (-1, -1), "BOTTOM")]))
    story.append(sig_tbl)
    story.append(Spacer(1, 6 * mm))
    story.append(HRFlowable(width="100%", thickness=0.5, color=BORDER_GREY))
    story.append(Spacer(1, 2 * mm))

    footer_text = getattr(settings_obj, "receipt_footer", None) or "Computer-generated receipt."
    story.append(Paragraph(footer_text, ParagraphStyle("Foot", parent=small, fontSize=7.5, textColor=MUTED)))
    if getattr(settings_obj, "receipt_show_powered_by", True):
        story.append(
            Paragraph(
                "Powered by School ERP by GrowthNest",
                ParagraphStyle("Powered", parent=small, fontSize=7.5, textColor=BRAND_GREEN, alignment=2),
            )
        )

    doc.build(story)
    return buf.getvalue()


def generate_report_card_pdf(report_data: Dict[str, Any], school: Any, settings_obj: Any) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=12 * mm, bottomMargin=12 * mm)
    styles = getSampleStyleSheet()
    small = ParagraphStyle("SmallRC", parent=styles["Normal"], fontSize=8.5, leading=11)
    bold = ParagraphStyle("BoldRC", parent=small, fontName="Helvetica-Bold")

    story: List[Any] = []
    story.extend(_school_header_block(school, "PROGRESS REPORT CARD", styles))

    story.append(Paragraph(f"<b>Examination:</b> {report_data['examination_name']} ({report_data['academic_year']})", ParagraphStyle("ExTitle", parent=styles["Heading3"], textColor=NAVY, alignment=1)))
    story.append(Spacer(1, 3 * mm))

    info_tbl = Table(
        [
            [Paragraph(f"<b>Student:</b> {report_data['student_name']}", small), Paragraph(f"<b>Admission No:</b> {report_data['admission_number']}", small)],
            [Paragraph(f"<b>Class / Section:</b> {report_data['class_section']}", small), Paragraph(f"<b>Roll No:</b> {report_data.get('roll_number') or '-'}", small)],
            [Paragraph(f"<b>Father / Parent:</b> {report_data.get('parent_name') or '-'}", small), Paragraph(f"<b>DOB:</b> {report_data.get('dob') or '-'}", small)],
        ],
        colWidths=[91 * mm, 91 * mm],
    )
    info_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), SLATE_BG), ("BOX", (0, 0), (-1, -1), 0.6, BORDER_GREY), ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_GREY), ("PADDING", (0, 0), (-1, -1), 5)]))
    story.append(info_tbl)
    story.append(Spacer(1, 5 * mm))

    rows = [[
        Paragraph("<b>Subject</b>", bold),
        Paragraph("<b>Max Marks</b>", bold),
        Paragraph("<b>Pass Marks</b>", bold),
        Paragraph("<b>Marks Obtained</b>", bold),
        Paragraph("<b>Status</b>", bold),
    ]]
    for s in report_data["subjects"]:
        rows.append([
            s["subject_name"],
            f"{s['max_marks']:.1f}",
            f"{s['pass_marks']:.1f}",
            "ABSENT" if s["is_absent"] else f"{s['marks_obtained']:.1f}",
            s["subject_status"],
        ])

    marks_tbl = Table(rows, colWidths=[72 * mm, 26 * mm, 26 * mm, 32 * mm, 26 * mm])
    marks_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("ALIGN", (1, 1), (-1, -1), "CENTER"),
            ("BOX", (0, 0), (-1, -1), 0.7, BORDER_GREY),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_GREY),
            ("PADDING", (0, 0), (-1, -1), 5),
        ])
    )
    story.append(marks_tbl)
    story.append(Spacer(1, 5 * mm))

    summary_tbl = Table(
        [
            [
                Paragraph(f"<b>Total Marks:</b> {report_data['total_obtained']:.1f} / {report_data['total_max']:.1f}", small),
                Paragraph(f"<b>Percentage:</b> {report_data['percentage']:.2f}%", small),
                Paragraph(f"<b>Grade:</b> {report_data['grade']}", small),
                Paragraph(f"<b>Result:</b> {report_data['result_status']}", small),
            ]
        ],
        colWidths=[54 * mm, 44 * mm, 38 * mm, 46 * mm],
    )
    summary_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#EEF7F2")), ("BOX", (0, 0), (-1, -1), 0.7, BRAND_GREEN), ("PADDING", (0, 0), (-1, -1), 6)]))
    story.append(summary_tbl)
    story.append(Spacer(1, 12 * mm))

    sig_tbl = Table(
        [["Class Teacher", "Examination Controller", f"Principal ({school.principal_name or 'Authorized'})"]],
        colWidths=[60 * mm, 61 * mm, 61 * mm],
    )
    sig_tbl.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER"), ("TOPPADDING", (0, 0), (-1, -1), 16)]))
    story.append(sig_tbl)
    if getattr(settings_obj, "report_card_footer", None):
        story.append(Spacer(1, 4 * mm))
        story.append(Paragraph(settings_obj.report_card_footer, ParagraphStyle("RCFoot", parent=small, fontSize=7.5, textColor=MUTED)))

    doc.build(story)
    return buf.getvalue()


def generate_simple_document_pdf(school: Any, doc_title: str, fields: List[tuple], footer_note: str = "") -> bytes:
    """Reusable school-branded PDF generator for Transfer Certificates, ID Cards, and Payslips."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    styles = getSampleStyleSheet()
    small = ParagraphStyle("DocSm", parent=styles["Normal"], fontSize=9.5, leading=14)
    story: List[Any] = []
    story.extend(_school_header_block(school, doc_title, styles))

    rows = [[Paragraph(f"<b>{k}</b>", small), Paragraph(str(v or "-"), small)] for k, v in fields]
    tbl = Table(rows, colWidths=[62 * mm, 118 * mm])
    tbl.setStyle(
        TableStyle([
            ("BOX", (0, 0), (-1, -1), 0.7, BORDER_GREY),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_GREY),
            ("BACKGROUND", (0, 0), (0, -1), SLATE_BG),
            ("PADDING", (0, 0), (-1, -1), 6),
        ])
    )
    story.append(tbl)
    story.append(Spacer(1, 14 * mm))
    story.append(Paragraph("Authorized Signatory / Principal", ParagraphStyle("SigRight", parent=small, alignment=2)))
    if footer_note:
        story.append(Spacer(1, 6 * mm))
        story.append(Paragraph(footer_note, ParagraphStyle("Fn", parent=small, fontSize=8, textColor=MUTED)))
    doc.build(story)
    return buf.getvalue()


def generate_table_report_pdf(school: Any, report_title: str, headers: List[str], rows: List[List[Any]]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=10 * mm, rightMargin=10 * mm, topMargin=12 * mm, bottomMargin=12 * mm)
    styles = getSampleStyleSheet()
    cell_style = ParagraphStyle("Cell", parent=styles["Normal"], fontSize=7.5, leading=9.5)
    head_style = ParagraphStyle("CellH", parent=cell_style, fontName="Helvetica-Bold", textColor=colors.white)

    story: List[Any] = []
    story.extend(_school_header_block(school, report_title[:24].upper(), styles))
    story.append(Paragraph(f"<b>{report_title}</b>", styles["Heading3"]))
    story.append(Spacer(1, 3 * mm))

    tbl_data = [[Paragraph(str(h), head_style) for h in headers]]
    for r in rows[:500]:
        tbl_data.append([Paragraph(str(v if v is not None else "-"), cell_style) for v in r])

    col_w = (190 * mm) / max(len(headers), 1)
    tbl = Table(tbl_data, colWidths=[col_w] * len(headers), repeatRows=1)
    tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SLATE_BG]),
            ("BOX", (0, 0), (-1, -1), 0.5, BORDER_GREY),
            ("INNERGRID", (0, 0), (-1, -1), 0.3, BORDER_GREY),
            ("PADDING", (0, 0), (-1, -1), 4),
        ])
    )
    story.append(tbl)
    doc.build(story)
    return buf.getvalue()
