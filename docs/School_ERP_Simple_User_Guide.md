# School ERP by GrowthNest — Simple User Guide

A plain-English, non-technical guide for **GrowthNest owners, demo viewers, School Admins, Principals, Teachers, and Accountants**.

---

## 1. How to Open & Sign In

1. Open the website link in your browser (local: `http://localhost:8001` or the shared `https://....trycloudflare.com` link).
2. Enter your **Login ID** (or email), **Password**, and **School Code** (leave School Code blank for Platform Super Admin).
3. Click **Sign In**.

### Demo Accounts Ready to Try (Password for all: `Admin@123`)

| Role | Login ID | School Code | What You Can Try |
|---|---|---|---|
| **Platform Super Admin** *(SaaS Owner)* | `superadmin@growthnest.in` | *(leave blank)* | Add new schools, set pricing plans, reset admin passwords, suspend or delete schools |
| **School Admin** *(Sunrise Public School)* | `admin@sps` | `SPS` | School logo & branding, add users, admit students, classes & subjects, settings |
| **Principal** *(Sunrise Public School)* | `PRI001` | `SPS` | Assign teachers to classes/subjects, approve timetables, approve leaves, exams, fee summary |
| **Teacher** *(Sunrise Public School)* | `TCH001` | `SPS` | Today's timetable, assigned students only, daily attendance, lesson plans, homework, marks |
| **Accountant** *(Sunrise Public School)* | `ACC001` | `SPS` | Collect fees, print branded PDF receipts, defaulters, discounts, refunds, school expenses |
| **Second Demo School Admin** *(Oxford)* | `admin@ois` | `OIS` | Completely separate school data — proves schools can never see each other's records |

> **First-Time Login Rule:** Whenever a brand-new account is created with a temporary password, the website will ask the user to set their own new password (minimum 8 characters) on first sign-in.

---

## 2. Platform Super Admin Guide (Selling & Managing Schools)

Sign in with `superadmin@growthnest.in` (no School Code) to open the **Platform Console**.

### A. How to Add a New School (3-Step Onboarding)
1. Click **+ Onboard New School**.
2. **Step 1 — School Info:** Enter School Name (e.g., *Green Valley School*), a short unique **School Code** (e.g., `GVS`), Board (CBSE / ICSE / State Board), City, State, and Contact details.
3. **Step 2 — Academic Year & Pricing:** Choose the active Academic Year (e.g., `2026-27`), pick a Subscription Plan, and optionally enter a **Custom Negotiated Price (Rs.)** for that school.
4. **Step 3 — Create School Admin:** Enter the School Admin's Full Name (email and phone are optional).
5. Click **Complete Onboarding**. A popup immediately displays the new school's **School Code**, **Login ID (`admin@gvs`)**, and **Temporary Password** — click **Copy** and share it with the school!

### B. How to Control Pricing & Manage Client Schools
- **Change Plan Prices:** Open the **Subscription Plans** tab → click **+ Create Pricing Plan** or **Edit Price** on any plan card to set your own monthly/annual `Rs.` prices and student/staff limits.
- **Set Custom Price for One School:** On the **Schools** tab, click the **Price Tag** button on that school's row.
- **Suspend / Activate / Reset Password / Permanently Delete:** On the **Schools** tab, use the action buttons to pause a non-paying school, activate it again, generate a fresh School Admin password, view usage, or **Permanently Delete** a school and all its accounts.

---

## 3. School Setup Guide (First Day for a New School)

Once the new school logs in with `admin@<code>` and sets a permanent password:

1. **Upload School Logo & Signature:** Go to **Settings → School Profile & Branding** → upload the school's PNG/JPG Logo and Authorized Signature → click **Save**. Your school's logo and name immediately appear on the sidebar and on every Fee Receipt, Report Card, and ID Card.
2. **Check Receipt & School Rules:** Go to **Settings → Academic & Receipt Rules** to set your Receipt Prefix (e.g., `GVS/26-27/`), footer note, and minimum attendance %.
3. **Create Classes, Sections & Subjects:** Go to **Academics** → use **+ Class**, **+ Section**, and **+ Subject** in the top-right corner.
4. **Create Staff Accounts (No Gmail Needed!):**
   - Go to **Settings → User Accounts & Roles → + Add User** (or **Staff & HR → Register Teacher**).
   - Pick role (**Principal**, **Teacher**, **Accountant**, or **School Admin**), enter Full Name & optional phone → click **Create**.
   - The system automatically generates an easy Login ID (`PRI001`, `TCH001`, `ACC001`) and temporary password to hand to your staff member.
   - To remove someone later, click the power icon to **Deactivate** or the red **Trash** icon to **Permanently Delete**.
5. **Admit Students:** Go to **Students & Admissions → + Admit Student** (or use **Bulk CSV / Excel Import** to upload a full class at once).

---

## 4. Academics, Teacher Allocation & Timetable (Principal / School Admin)

1. **Assign Teachers to Classes & Subjects:**
   - Go to **Academics → Teacher Allocation**.
   - Choose **Class**, **Section**, **Subject**, **Teacher**, and **Periods/Week** → click **Allocate Teacher**.
   - One teacher can teach multiple classes and subjects; duplicate assignments for the same class/section/subject are blocked automatically.
   - Use the **Assign Class Teacher** box on the right to designate the homeroom teacher for each section.
2. **Set Up Timings, Room Numbers & Weekly Timetable:**
   - Go to **Academics → Timetable & Rooms**.
   - Open **Periods & Timings** to add, edit, or delete periods and breaks for any time of day.
   - Open **Room Numbers** to add or edit classroom numbers, floors, and buildings.
   - Open **Weekly Timetable Grid** (Monday–Saturday, with an **Include Sunday** checkbox) → click **+ Assign Slot** (or click any empty cell) to schedule periods. Double-booking a teacher or room is blocked automatically.
   - Click **Approve Timetable** to lock the class schedule as Official.

---

## 5. Teacher Daily Guide (5 Simple Steps)

Sign in with `TCH001` + School Code `SPS`:
1. **Check Today's Timetable** on your **Dashboard** (click *View Full Week* anytime).
2. **Mark Daily Attendance:** Open **Attendance**, choose your assigned class & section, click **Mark All Present**, tap any absent/late students, and click **Save Attendance**. *(Teachers only see their own assigned classes and students.)*
3. **Update Syllabus & Lesson Plans:** Open **Academics → Syllabus & Lesson Plans** to add daily lesson plans and tap `50%` or `100%` to update syllabus progress.
4. **Post Homework:** Open **Academics → Homework → + Assign Homework**.
5. **Enter Exam Marks:** During exams, open **Examinations → Subject-wise Marks Entry**, enter marks for your assigned subjects, and click **Save Marks**.

---

## 6. Accountant & Fees Guide

Sign in with `ACC001` + School Code `SPS`:
1. **Set Class Fee Structures:** Open **Fees & Accounts → + New Fee Structure** to set annual/term fees for each class.
2. **Collect Fees & Print Branded Receipts:** Open **Fees & Accounts → Fee Ledger**, click **Collect** beside a student, enter full or partial amount and mode (**UPI / Cash / Bank Transfer / Cheque**), and click **Record Payment & Print Receipt**. Print or download the official PDF receipt carrying the school's logo and student details!
3. **Discounts, Refunds & Defaulters:** Use the **%** button for scholarships/concessions, **Receipts → Refund** for audited reversals, and **Defaulters → Export Defaulters Excel** for follow-up.
4. **Record School Expenses:** Open **Fees & Accounts → Expenses → Record Expense** to log utilities, maintenance, stationery, or salaries. Your dashboard automatically calculates **Net Cashflow (`Collected − Expenses`)**.
5. **Monthly Payroll:** Open **Staff & HR → Run Payroll** to generate monthly staff payslips as PDFs.

---

## 7. Exams & Reports

- **Publish Exam Results:** Principal/School Admin opens **Examinations**, picks an exam, clicks **Verify & Process Results**, then downloads individual **PDF Report Cards** or the **Class Excel Sheet**.
- **Download School Reports:** Open **Reports & Analytics**, pick any report (Student Strength, Attendance, Fee Collection, Defaulters, Exams, Financial Summary), apply optional filters, and click **Print**, **Export Excel**, or **Official PDF**.

---

## 8. How to Start & Share the Website Anytime (One-Click Scripts)

Inside your project folder `growthnest School ERP\scripts\`:

- **Double-click `start_remote_tunnel.bat`** → Starts the School ERP server (port `8001`) AND opens a free **Cloudflare Tunnel**. Copy the `https://....trycloudflare.com` link shown in the black window and send it to your friend or client! *(Keep the window open while they are browsing.)*
- **Double-click `start_all.bat`** → Starts the website for local / office Wi-Fi use only (`http://localhost:8001`).
- **Double-click `stop_all.bat`** → Cleanly stops the School ERP server (`8001`) and its Cloudflare Tunnel without affecting Regal Oilfield Bid Generator (`8000`).
