import dayjs from 'dayjs';

export const NOT_LINKED_TEXT = 'Your login is not linked to an employee record — contact HR.';

export const formatInr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const formatDate = (value) => (value ? dayjs(value).format('DD/MM/YYYY') : '—');

export const formatTime = (value) => (value ? dayjs(value).format('hh:mm A') : '—');

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
