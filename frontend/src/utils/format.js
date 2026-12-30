export function formatINR(amount, decimals = 0) {
  const num = Number(amount || 0);
  if (Number.isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatINRCompact(amount) {
  const num = Number(amount || 0);
  if (Number.isNaN(num)) return '₹0';
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)} Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)} L`;
  return formatINR(num);
}

export function formatDateIN(value) {
  if (!value) return '-';
  if (typeof value === 'string' && /^\d{2}-\d{2}-\d{4}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function roleLabel(role) {
  const map = {
    platform_super_admin: 'Platform Super Admin',
    school_admin: 'School Administrator',
    principal: 'Principal',
    accountant: 'Accountant',
    teacher: 'Teacher',
    parent: 'Parent',
    student: 'Student',
    librarian: 'Librarian',
    transport_manager: 'Transport Manager',
    hr_manager: 'HR Manager',
    other_staff: 'Other Staff',
  };
  return map[role] || role;
}
