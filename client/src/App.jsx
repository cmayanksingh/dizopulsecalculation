import React, { useState, useEffect, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { 
  PlusCircle, 
  Trash2, 
  Sun, 
  Moon, 
  Download, 
  Wallet, 
  TrendingUp, 
  TrendingDown, 
  Receipt, 
  Calendar, 
  Cloud, 
  CheckCircle2, 
  AlertTriangle, 
  Lock, 
  Unlock, 
  Key, 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  LogOut, 
  FileText,
  ArrowUpRight,
  ArrowDownRight,
  User,
  Tag,
  DollarSign,
  Sparkles,
  PieChart
} from 'lucide-react';
import jsPDF from 'jspdf';
import 'jspdf-autotable';

// Firebase Firestore SDK
import { db } from './firebase';
import { 
  collection, 
  addDoc, 
  deleteDoc, 
  doc, 
  onSnapshot, 
  serverTimestamp,
  setDoc
} from 'firebase/firestore';

// Indian Rupee Formatter (UI)
function formatINR(val, options = {}) {
  const { decimals = 2 } = options;
  const num = parseFloat(val);
  if (isNaN(num)) return '₹0.00';
  const isNegative = num < 0;
  const absVal = Math.abs(num);
  const formatted = absVal.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${isNegative ? '- ' : ''}₹${formatted}`;
}

// PDF Currency Formatter
function formatPDFINR(val) {
  const num = parseFloat(val);
  if (isNaN(num)) return 'Rs. 0.00';
  const isNegative = num < 0;
  const absVal = Math.abs(num);
  const formatted = absVal.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${isNegative ? '- ' : ''}Rs. ${formatted}`;
}

// Format Month-Year string ('2026-11' -> 'November 2026')
function formatMonthYear(mStr) {
  if (!mStr || mStr === 'all') return 'All Months (Lifetime Total)';
  const [y, m] = mStr.split('-');
  if (!y || !m) return mStr;
  const d = new Date(parseInt(y), parseInt(m) - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

// Format Day Date ('2026-11-30' -> 'Today (30 Nov 2026, Mon)')
function formatDayDate(dateStr) {
  if (!dateStr) return '';
  const todayStr = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

  const [y, m, d] = dateStr.split('-');
  const dt = new Date(parseInt(y), parseInt(m) - 1, parseInt(d));
  const weekday = dt.toLocaleDateString('en-IN', { weekday: 'short' });
  const dayMonth = dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

  if (dateStr === todayStr) {
    return `Today • ${dayMonth} (${weekday})`;
  } else if (dateStr === yesterday) {
    return `Yesterday • ${dayMonth} (${weekday})`;
  }
  return `${dayMonth} (${weekday})`;
}

export default function App() {
  // Theme state
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('apex_dark_mode');
    return saved !== null ? saved === 'true' : false;
  });

  // Selected Month filter: 'all' or 'YYYY-MM' (defaults to current month)
  const currentMonthStr = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);

  // Active View Tab: 'daily' (Day-wise Breakdown) | 'earnings' (All Earnings) | 'expenses' (All Expenses)
  const [activeTab, setActiveTab] = useState('daily');

  // Live Firebase Data states
  const [earnings, setEarnings] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [firebaseError, setFirebaseError] = useState('');

  // Form: Add Earning (कमाई जोड़ें)
  const [earnAmount, setEarnAmount] = useState('');
  const [earnSource, setEarnSource] = useState(''); // Kisse hui (e.g. Rahul, Client, Salary)
  const [earnCategory, setEarnCategory] = useState('Client');
  const [earnDate, setEarnDate] = useState(new Date().toISOString().split('T')[0]);
  const [earnNote, setEarnNote] = useState('');
  const [earnLoading, setEarnLoading] = useState(false);
  const [earnError, setEarnError] = useState('');

  // Form: Add Expense (खर्च जोड़ें)
  const [expAmount, setExpAmount] = useState('');
  const [expSpentOn, setExpSpentOn] = useState(''); // Kahan kharcha hua (e.g. Room rent, Petrol, Food)
  const [expCategory, setExpCategory] = useState('Food');
  const [expDate, setExpDate] = useState(new Date().toISOString().split('T')[0]);
  const [expNote, setExpNote] = useState('');
  const [expLoading, setExpLoading] = useState(false);
  const [expError, setExpError] = useState('');

  // Notifications
  const [message, setMessage] = useState('');

  // Delete Confirmation Modal (Direct confirm, NO password required)
  const [deleteConfirmItem, setDeleteConfirmItem] = useState(null); // { type, id, name, detail }
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Download PDF Modal State
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [pdfSelectedMonth, setPdfSelectedMonth] = useState('all');
  const [pdfGenerating, setPdfGenerating] = useState(false);

  // Active Cloud Session Version for Global Logout
  const [activeSessionVersion, setActiveSessionVersion] = useState('');

  // Authentication & Security (Password Protection)
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return sessionStorage.getItem('apex_auth_unlocked') === 'true' || 
           localStorage.getItem('apex_auth_unlocked') === 'true';
  });
  const [rememberMe, setRememberMe] = useState(false);
  const [loginPasswordInput, setLoginPasswordInput] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isShaking, setIsShaking] = useState(false);

  // Master Password (default 'dizo2026', synced with Firebase Cloud doc 'system/auth')
  const [masterPassword, setMasterPassword] = useState(() => {
    return localStorage.getItem('apex_master_password') || 'dizo2026';
  });

  // Change Password Modal State
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [changePassError, setChangePassError] = useState('');
  const [changePassSuccess, setChangePassSuccess] = useState('');

  // Sync dark mode class
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('apex_dark_mode', darkMode);
  }, [darkMode]);

  // Sync Master Password & Global Session Version from Cloud Firestore
  useEffect(() => {
    try {
      const authDocRef = doc(db, 'system', 'auth');
      const unsubscribeAuth = onSnapshot(authDocRef, (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data?.password) {
            const cloudPass = String(data.password);
            setMasterPassword(cloudPass);
            localStorage.setItem('apex_master_password', cloudPass);
          }

          if (data?.sessionVersion) {
            const cloudSession = String(data.sessionVersion);
            setActiveSessionVersion(cloudSession);

            const localSession = localStorage.getItem('apex_session_version') || sessionStorage.getItem('apex_session_version');
            const isUnlocked = localStorage.getItem('apex_auth_unlocked') === 'true' || sessionStorage.getItem('apex_auth_unlocked') === 'true';

            if (isUnlocked && (!localSession || String(localSession) !== cloudSession)) {
              console.warn('Session invalidated by admin, forcing logout on this device.');
              setIsAuthenticated(false);
              sessionStorage.removeItem('apex_auth_unlocked');
              localStorage.removeItem('apex_auth_unlocked');
              sessionStorage.removeItem('apex_session_version');
              localStorage.removeItem('apex_session_version');
              setLoginError('Security Notice: You have been logged out from all devices or password was changed. Please log in with the new password.');
            }
          }
        }
      }, (err) => {
        // Silently continue
      });
      return () => unsubscribeAuth();
    } catch (e) {
      console.warn('Auth snapshot listener error:', e);
    }
  }, []);

  // =========================================================================
  // REAL-TIME FIRESTORE LISTENERS FOR PERSONAL EARNINGS & EXPENSES
  // =========================================================================
  useEffect(() => {
    let unsubscribeEarnings = () => {};
    let unsubscribeExpenses = () => {};

    try {
      // 1. Listen to 'personal_earnings' collection
      const earnsCol = collection(db, 'personal_earnings');
      unsubscribeEarnings = onSnapshot(earnsCol, (snapshot) => {
        const list = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setEarnings(list);
        setFirebaseConnected(true);
        setFirebaseError('');
      }, (err) => {
        console.error('Firestore Earnings Error:', err);
        setFirebaseError(err.message);
      });

      // 2. Listen to 'personal_expenses' collection
      const expsCol = collection(db, 'personal_expenses');
      unsubscribeExpenses = onSnapshot(expsCol, (snapshot) => {
        const list = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setExpenses(list);
        setFirebaseConnected(true);
      }, (err) => {
        console.error('Firestore Expenses Error:', err);
        setFirebaseError(err.message);
      });
    } catch (err) {
      console.error('Firebase Setup Error:', err);
      setFirebaseError(err.message);
    }

    return () => {
      unsubscribeEarnings();
      unsubscribeExpenses();
    };
  }, []);

  // =========================================================================
  // FINANCIAL CALCULATIONS (DAY-WISE & MONTH-WISE LEDGER)
  // =========================================================================
  const calculations = useMemo(() => {
    // 1. Lifetime Totals
    const lifetimeEarnings = earnings.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
    const lifetimeExpenses = expenses.reduce((sum, x) => sum + (parseFloat(x.amount) || 0), 0);
    const lifetimeNet = lifetimeEarnings - lifetimeExpenses;

    // 2. Extract available active months
    const monthsSet = new Set();
    monthsSet.add(currentMonthStr);
    earnings.forEach(e => { if (e.date) monthsSet.add(e.date.slice(0, 7)); });
    expenses.forEach(x => { if (x.date) monthsSet.add(x.date.slice(0, 7)); });
    const availableMonths = Array.from(monthsSet).sort().reverse();

    // 3. Filtered data for selected month
    const isAll = selectedMonth === 'all';
    const filteredEarnings = isAll 
      ? earnings 
      : earnings.filter(e => e.date && e.date.startsWith(selectedMonth));
    const filteredExpenses = isAll 
      ? expenses 
      : expenses.filter(x => x.date && x.date.startsWith(selectedMonth));

    const totalPeriodEarnings = filteredEarnings.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
    const totalPeriodExpenses = filteredExpenses.reduce((sum, x) => sum + (parseFloat(x.amount) || 0), 0);
    const netPeriodSavings = totalPeriodEarnings - totalPeriodExpenses;
    const periodSavingsRate = totalPeriodEarnings > 0 
      ? ((netPeriodSavings / totalPeriodEarnings) * 100).toFixed(1) + '%' 
      : '0.0%';

    // 4. DAY-WISE BREAKDOWN (Kis din kitni earning hui, kisse hui, aur kahan kitna kharcha hua)
    const datesSet = new Set();
    filteredEarnings.forEach(e => { if (e.date) datesSet.add(e.date); });
    filteredExpenses.forEach(x => { if (x.date) datesSet.add(x.date); });
    const activeDates = Array.from(datesSet).sort().reverse();

    const dailyLedger = activeDates.map(dateStr => {
      const dayEarnings = filteredEarnings.filter(e => e.date === dateStr);
      const dayExpenses = filteredExpenses.filter(x => x.date === dateStr);

      const dayEarnTotal = dayEarnings.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
      const dayExpTotal = dayExpenses.reduce((sum, x) => sum + (parseFloat(x.amount) || 0), 0);
      const dayNet = dayEarnTotal - dayExpTotal;

      return {
        date: dateStr,
        dayEarnTotal,
        dayExpTotal,
        dayNet,
        earnings: dayEarnings,
        expenses: dayExpenses
      };
    });

    // 5. Monthly Breakdown Summary for History Table
    const allMonthsBreakdown = availableMonths.map(mStr => {
      const mEarns = earnings.filter(e => e.date && e.date.startsWith(mStr));
      const mExps = expenses.filter(x => x.date && x.date.startsWith(mStr));

      const mEarnTotal = mEarns.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
      const mExpTotal = mExps.reduce((sum, x) => sum + (parseFloat(x.amount) || 0), 0);
      const mNet = mEarnTotal - mExpTotal;

      return {
        month: mStr,
        earningsTotal: mEarnTotal,
        expensesTotal: mExpTotal,
        netSavings: mNet,
        earnCount: mEarns.length,
        expCount: mExps.length
      };
    });

    return {
      lifetimeEarnings,
      lifetimeExpenses,
      lifetimeNet,
      availableMonths,
      filteredEarnings,
      filteredExpenses,
      totalPeriodEarnings,
      totalPeriodExpenses,
      netPeriodSavings,
      periodSavingsRate,
      activeDatesCount: activeDates.length,
      dailyLedger,
      allMonthsBreakdown
    };
  }, [earnings, expenses, selectedMonth, currentMonthStr]);

  // =========================================================================
  // ACTIONS: ADD EARNING, ADD EXPENSE, DELETE
  // =========================================================================

  // Add Earning (कमाई जोड़ें)
  const handleAddEarning = async (e) => {
    e.preventDefault();
    setEarnError('');

    const amt = parseFloat(earnAmount) || 0;
    if (amt <= 0) {
      setEarnError('Please enter a valid earning amount');
      return;
    }
    if (!earnSource.trim()) {
      setEarnError('Please enter who paid you (Kisse hui - Name/Source)');
      return;
    }

    try {
      setEarnLoading(true);

      await addDoc(collection(db, 'personal_earnings'), {
        amount: amt,
        source: earnSource.trim(),
        category: earnCategory,
        date: earnDate || new Date().toISOString().split('T')[0],
        note: earnNote.trim(),
        createdAt: serverTimestamp()
      });

      // Reset Form
      setEarnAmount('');
      setEarnSource('');
      setEarnNote('');

      // Confetti celebration
      confetti({
        particleCount: 35,
        spread: 60,
        origin: { y: 0.8 },
        colors: ['#10b981', '#059669', '#34d399']
      });

      setMessage('Earning added successfully!');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error(err);
      setEarnError(err.message);
    } finally {
      setEarnLoading(false);
    }
  };

  // Add Expense (खर्च जोड़ें)
  const handleAddExpense = async (e) => {
    e.preventDefault();
    setExpError('');

    const amt = parseFloat(expAmount) || 0;
    if (amt <= 0) {
      setExpError('Please enter a valid expense amount');
      return;
    }
    if (!expSpentOn.trim()) {
      setExpError('Please enter what you spent on (Kahan kharcha hua)');
      return;
    }

    try {
      setExpLoading(true);

      await addDoc(collection(db, 'personal_expenses'), {
        amount: amt,
        spent_on: expSpentOn.trim(),
        category: expCategory,
        date: expDate || new Date().toISOString().split('T')[0],
        note: expNote.trim(),
        createdAt: serverTimestamp()
      });

      // Reset Form
      setExpAmount('');
      setExpSpentOn('');
      setExpNote('');

      setMessage('Expense recorded successfully!');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error(err);
      setExpError(err.message);
    } finally {
      setExpLoading(false);
    }
  };

  // Confirm Delete Action (Direct Confirmation, NO password)
  const handleConfirmDelete = async () => {
    if (!deleteConfirmItem || !deleteConfirmItem.id) return;

    try {
      setDeleteLoading(true);

      if (deleteConfirmItem.type === 'DELETE_EARNING') {
        await deleteDoc(doc(db, 'personal_earnings', deleteConfirmItem.id));
        setMessage(`Earning entry "${deleteConfirmItem.name}" deleted.`);
      } else if (deleteConfirmItem.type === 'DELETE_EXPENSE') {
        await deleteDoc(doc(db, 'personal_expenses', deleteConfirmItem.id));
        setMessage(`Expense entry "${deleteConfirmItem.name}" deleted.`);
      }

      setDeleteConfirmItem(null);
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error('Delete error:', err);
      alert('Could not delete: ' + err.message);
    } finally {
      setDeleteLoading(false);
    }
  };

  // Generate & Download Comprehensive Personal Financial PDF Report
  const handleExportPDF = (targetMonth) => {
    try {
      setPdfGenerating(true);

      const doc = new jsPDF('p', 'mm', 'a4');
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      const isAll = !targetMonth || targetMonth === 'all';
      const periodLabel = isAll ? 'Lifetime Complete Report' : formatMonthYear(targetMonth);

      const tEarns = isAll 
        ? [...earnings] 
        : earnings.filter(e => e.date && e.date.startsWith(targetMonth));
      
      const tExps = isAll 
        ? [...expenses] 
        : expenses.filter(x => x.date && x.date.startsWith(targetMonth));

      const totalEarn = tEarns.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
      const totalExp = tExps.reduce((sum, x) => sum + (parseFloat(x.amount) || 0), 0);
      const netSavings = totalEarn - totalExp;
      const rate = totalEarn > 0 ? ((netSavings / totalEarn) * 100).toFixed(1) + '%' : '0.0%';

      // 1. Header Banner
      doc.setFillColor(15, 23, 42); // slate-900
      doc.rect(0, 0, pageWidth, 36, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('PERSONAL FINANCIAL & EXPENSE STATEMENT', 14, 16);

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(148, 163, 184); // slate-400
      doc.text(`Statement Period: ${periodLabel}`, 14, 25);
      doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN')}`, pageWidth - 14, 25, { align: 'right' });
      doc.text('Private Personal Ledger • Cloud Synced (dizo-calculation)', 14, 31);

      // 2. Executive Financial Summary
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('1. Executive Financial Summary', 14, 46);

      const summaryTableData = [
        ['Total Personal Earnings', formatPDFINR(totalEarn), 'Total Personal Expenses', formatPDFINR(totalExp)],
        ['Net Savings / Balance', formatPDFINR(netSavings), 'Savings Rate %', rate],
        ['Total Earning Transactions', `${tEarns.length} entries`, 'Total Expense Transactions', `${tExps.length} entries`]
      ];

      doc.autoTable({
        startY: 50,
        head: [['Income Metric', 'Amount', 'Expense / Savings Metric', 'Value']],
        body: summaryTableData,
        theme: 'grid',
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9 },
        styles: { fontSize: 8.5, cellPadding: 2.5 },
        columnStyles: {
          0: { fontStyle: 'bold', textColor: [71, 85, 105] },
          1: { fontStyle: 'bold', textColor: [22, 101, 52] }, // green
          2: { fontStyle: 'bold', textColor: [71, 85, 105] },
          3: { fontStyle: 'bold', textColor: [15, 23, 42] }
        }
      });

      // 3. Detailed Earnings Table ("किस्से कितनी कमाई हुई")
      let nextY = doc.lastAutoTable.finalY + 8;
      if (nextY > 230) {
        doc.addPage();
        nextY = 20;
      }

      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(`2. Earnings Ledger - Kisse Kitni Hui (${tEarns.length} Entries)`, 14, nextY);

      const earnRows = tEarns.map(e => [
        e.date || '-',
        e.source || '-',
        e.category || 'General',
        e.note || '-',
        formatPDFINR(e.amount)
      ]);

      if (earnRows.length === 0) {
        earnRows.push(['No earnings logged for this period', '-', '-', '-', '-']);
      } else {
        earnRows.push(['TOTAL EARNINGS', `${tEarns.length} Entries`, '-', '-', formatPDFINR(totalEarn)]);
      }

      doc.autoTable({
        startY: nextY + 4,
        head: [['Date', 'Received From (Kisse Hui)', 'Category', 'Note / Details', 'Amount (+INR)']],
        body: earnRows,
        theme: 'striped',
        headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        styles: { fontSize: 8, cellPadding: 2 },
        columnStyles: {
          0: { cellWidth: 24 },
          1: { fontStyle: 'bold' },
          4: { fontStyle: 'bold', textColor: [22, 101, 52] }
        }
      });

      // 4. Detailed Expenses Table ("कहाँ कितना खर्च हुआ")
      nextY = doc.lastAutoTable.finalY + 8;
      if (nextY > 230) {
        doc.addPage();
        nextY = 20;
      }

      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(`3. Expenses Ledger - Kahan Kitna Kharcha Hua (${tExps.length} Entries)`, 14, nextY);

      const expRows = tExps.map(x => [
        x.date || '-',
        x.spent_on || '-',
        x.category || 'General',
        x.note || '-',
        formatPDFINR(x.amount)
      ]);

      if (expRows.length === 0) {
        expRows.push(['No expenses recorded for this period', '-', '-', '-', '-']);
      } else {
        expRows.push(['TOTAL EXPENSES', `${tExps.length} Entries`, '-', '-', formatPDFINR(totalExp)]);
      }

      doc.autoTable({
        startY: nextY + 4,
        head: [['Date', 'Spent On (Kahan Hua)', 'Category', 'Note / Details', 'Amount (-INR)']],
        body: expRows,
        theme: 'striped',
        headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        styles: { fontSize: 8, cellPadding: 2 },
        columnStyles: {
          0: { cellWidth: 24 },
          1: { fontStyle: 'bold' },
          4: { fontStyle: 'bold', textColor: [190, 18, 60] }
        }
      });

      // Page numbers footer
      const totalPages = doc.internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text(
          `Page ${i} of ${totalPages} • Confidential Personal Diary • Generated via Dizo Calculation`,
          pageWidth / 2,
          pageHeight - 8,
          { align: 'center' }
        );
      }

      const cleanMonthFile = isAll ? 'Lifetime' : targetMonth;
      const fileName = `Personal_Calculation_${cleanMonthFile}_${new Date().toISOString().split('T')[0]}.pdf`;
      doc.save(fileName);

      setIsPdfModalOpen(false);
      setMessage(`PDF downloaded: ${fileName}`);
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error('PDF Generation Error:', err);
      alert('Error generating PDF: ' + err.message);
    } finally {
      setPdfGenerating(false);
    }
  };

  // =========================================================================
  // AUTHENTICATION HANDLERS
  // =========================================================================
  const handleLogin = (e) => {
    if (e) e.preventDefault();
    setLoginError('');

    const inputPass = String(loginPasswordInput || '').trim();
    const storedPass = String(masterPassword || 'dizo2026').trim();

    if (!inputPass) {
      setLoginError('Please enter your password');
      return;
    }

    if (inputPass === storedPass) {
      setIsAuthenticated(true);
      const currentVer = String(activeSessionVersion || '1');
      if (rememberMe) {
        localStorage.setItem('apex_auth_unlocked', 'true');
        localStorage.setItem('apex_session_version', currentVer);
      } else {
        sessionStorage.setItem('apex_auth_unlocked', 'true');
        sessionStorage.setItem('apex_session_version', currentVer);
      }
      setLoginPasswordInput('');
      setLoginError('');
    } else {
      setLoginError('Incorrect password! Please try again.');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 500);
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    sessionStorage.removeItem('apex_auth_unlocked');
    localStorage.removeItem('apex_auth_unlocked');
    sessionStorage.removeItem('apex_session_version');
    localStorage.removeItem('apex_session_version');
    setLoginPasswordInput('');
    setLoginError('');
  };

  const handleLogoutAllDevices = async () => {
    try {
      const newSessionVer = String(Date.now());
      await setDoc(doc(db, 'system', 'auth'), {
        sessionVersion: newSessionVer,
        updatedAt: serverTimestamp()
      }, { merge: true });

      setIsAuthenticated(false);
      sessionStorage.removeItem('apex_auth_unlocked');
      localStorage.removeItem('apex_auth_unlocked');
      sessionStorage.removeItem('apex_session_version');
      localStorage.removeItem('apex_session_version');
      setIsChangePasswordOpen(false);
      setLoginError('Security: Logged out from all devices successfully.');
    } catch (err) {
      console.error('Logout all error:', err);
      alert('Could not logout all devices: ' + err.message);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setChangePassError('');
    setChangePassSuccess('');

    const inputCurr = String(currentPassInput || '').trim();
    const storedPass = String(masterPassword || 'dizo2026').trim();

    if (inputCurr !== storedPass) {
      setChangePassError('Current password is incorrect');
      return;
    }
    if (!newPassInput || newPassInput.length < 4) {
      setChangePassError('New password must be at least 4 characters');
      return;
    }
    if (newPassInput !== confirmPassInput) {
      setChangePassError('New passwords do not match');
      return;
    }

    try {
      const newSessionVer = String(Date.now());
      await setDoc(doc(db, 'system', 'auth'), {
        password: newPassInput,
        sessionVersion: newSessionVer,
        updatedAt: serverTimestamp()
      }, { merge: true });

      setMasterPassword(newPassInput);
      localStorage.setItem('apex_master_password', newPassInput);

      setActiveSessionVersion(newSessionVer);
      if (localStorage.getItem('apex_auth_unlocked') === 'true') {
        localStorage.setItem('apex_session_version', newSessionVer);
      } else {
        sessionStorage.setItem('apex_session_version', newSessionVer);
      }

      setChangePassSuccess('Password updated! Logged out from all other devices.');

      setTimeout(() => {
        setIsChangePasswordOpen(false);
        setCurrentPassInput('');
        setNewPassInput('');
        setConfirmPassInput('');
        setChangePassSuccess('');
      }, 1500);
    } catch (err) {
      console.warn('Cloud password update warning:', err);
      setMasterPassword(newPassInput);
      localStorage.setItem('apex_master_password', newPassInput);
      setChangePassSuccess('Password updated locally!');

      setTimeout(() => {
        setIsChangePasswordOpen(false);
        setCurrentPassInput('');
        setNewPassInput('');
        setConfirmPassInput('');
        setChangePassSuccess('');
      }, 1500);
    }
  };

  // =========================================================================
  // LOCK SCREEN VIEW (IF NOT AUTHENTICATED)
  // =========================================================================
  if (!isAuthenticated) {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 relative overflow-hidden transition-colors ${
        darkMode ? 'bg-slate-950 text-slate-100' : 'bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-white'
      }`}>
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-500/15 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-teal-500/15 rounded-full blur-3xl"></div>
        </div>

        <div className="absolute top-5 right-5 z-10">
          <button
            onClick={() => setDarkMode(!darkMode)}
            className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors backdrop-blur-md border border-white/10 cursor-pointer"
            title="Toggle theme"
          >
            {darkMode ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-200" />}
          </button>
        </div>

        <div className={`relative w-full max-w-md rounded-3xl p-8 sm:p-10 border shadow-2xl backdrop-blur-xl transition-all duration-300 ${
          isShaking ? 'animate-bounce' : ''
        } ${
          darkMode 
            ? 'bg-slate-900/95 border-slate-800 shadow-emerald-950/40 text-slate-100' 
            : 'bg-slate-900/90 border-slate-700/80 shadow-black/50 text-white'
        }`}>
          <div className="flex justify-center mb-6">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-emerald-500 to-teal-400 p-0.5 shadow-xl shadow-emerald-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[22px] flex items-center justify-center text-emerald-400">
                <Lock className="w-9 h-9" />
              </div>
            </div>
          </div>

          <div className="text-center space-y-2 mb-8">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Personal Finance Ledger</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Private Calculation
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              Enter your master password to unlock your personal diary.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center justify-between">
                <span>Master Password</span>
              </label>
              <div className="relative">
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  autoFocus
                  value={loginPasswordInput}
                  onChange={(e) => {
                    setLoginPasswordInput(e.target.value);
                    setLoginError('');
                  }}
                  placeholder="Enter password..."
                  className="w-full pl-4 pr-12 py-3.5 rounded-2xl bg-slate-950/80 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-base transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors p-1 cursor-pointer"
                  tabIndex={-1}
                >
                  {showLoginPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>

              {loginError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500 bg-slate-800 border-slate-700"
                />
                <span>Remember this device</span>
              </label>
              <span className="text-slate-500">
                PIN: <strong className="text-emerald-400 font-mono font-bold">dizo2026</strong>
              </span>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold text-sm tracking-wide shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-all transform active:scale-[0.98] cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>Unlock Personal Diary</span>
            </button>
          </form>

          <div className="mt-8 pt-5 border-t border-slate-800/80 text-center text-[11px] text-slate-500 flex items-center justify-center gap-2">
            <Cloud className="w-3.5 h-3.5 text-emerald-500" />
            <span>Encrypted Cloud Sync (dizo-calculation)</span>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MAIN DASHBOARD (AUTHENTICATED)
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-sans p-3 sm:p-6 lg:p-8 transition-colors">
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Top Header Bar */}
        <header className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-black text-2xl shadow-md shadow-emerald-600/20">
              ₹
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  Personal Calculation &amp; Ledger
                </h1>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  firebaseConnected 
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' 
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse'
                }`}>
                  <Cloud className="w-3 h-3" />
                  {firebaseConnected ? 'Cloud Live' : 'Connecting...'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                दैनिक कमाई और खर्च का निजी हिसाब-किताब • <strong className="font-mono text-slate-700 dark:text-slate-300">dizo-calculation</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end md:self-center flex-wrap">
            {/* Download PDF */}
            <button
              onClick={() => {
                setPdfSelectedMonth(selectedMonth || 'all');
                setIsPdfModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
              title="Download Personal Financial PDF Report"
            >
              <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Download PDF</span>
            </button>

            {/* Change Password */}
            <button
              onClick={() => {
                setIsChangePasswordOpen(true);
                setChangePassError('');
                setChangePassSuccess('');
                setCurrentPassInput('');
                setNewPassInput('');
                setConfirmPassInput('');
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Change Password"
            >
              <Key className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Password</span>
            </button>

            {/* Lock Dashboard */}
            <button
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Lock Dashboard"
            >
              <LogOut className="w-4 h-4 text-rose-500" />
              <span>Lock</span>
            </button>

            {/* Dark Mode */}
            <button
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Toggle Light / Dark mode"
            >
              {darkMode ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-600" />}
            </button>
          </div>
        </header>

        {/* Success Message Banner */}
        {message && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {/* MONTH & PERIOD SELECTOR TOOLBAR */}
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Current Timeframe
              </span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-base font-extrabold text-slate-900 dark:text-white">
                  {formatMonthYear(selectedMonth)}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  {selectedMonth !== 'all' ? 'Active Filter' : 'Lifetime Total'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full sm:w-auto px-4 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs sm:text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
            >
              <option value="all">🌟 All Months (Lifetime Total)</option>
              {calculations.availableMonths.map((mStr) => (
                <option key={mStr} value={mStr}>
                  📅 {formatMonthYear(mStr)}
                </option>
              ))}
            </select>

            {selectedMonth !== currentMonthStr && (
              <button
                onClick={() => setSelectedMonth(currentMonthStr)}
                className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                Current Month
              </button>
            )}
          </div>
        </div>

        {/* 1. TOP SUMMARY CARDS (EARNINGS, EXPENSES, NET SAVINGS) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Earnings */}
          <div className="p-5 rounded-3xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider block">
                Total Earnings (कुल कमाई)
              </span>
              <div className="p-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
                <ArrowUpRight className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
              +{formatINR(calculations.totalPeriodEarnings)}
            </div>
            <span className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 block">
              {calculations.filteredEarnings.length} earning entries
            </span>
          </div>

          {/* Total Expenses */}
          <div className="p-5 rounded-3xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-rose-800 dark:text-rose-300 uppercase tracking-wider block">
                Total Expenses (कुल खर्च)
              </span>
              <div className="p-1.5 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300">
                <ArrowDownRight className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400 font-mono">
              -{formatINR(calculations.totalPeriodExpenses)}
            </div>
            <span className="text-[11px] text-rose-700/80 dark:text-rose-400/80 block">
              {calculations.filteredExpenses.length} expense entries
            </span>
          </div>

          {/* Net Savings / In-Hand Balance */}
          <div className={`p-5 rounded-3xl border shadow-sm space-y-2 ${
            calculations.netPeriodSavings >= 0 
              ? 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white border-emerald-600' 
              : 'bg-gradient-to-br from-rose-600 to-red-700 text-white border-rose-600'
          }`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-100 block">
                Net Balance / Savings (बचत)
              </span>
              <Wallet className="w-4 h-4 text-emerald-100" />
            </div>
            <div className="text-xl sm:text-2xl font-black font-mono">
              {formatINR(calculations.netPeriodSavings)}
            </div>
            <span className="text-[11px] text-emerald-100/90 block">
              Earnings − Expenses
            </span>
          </div>

          {/* Savings Rate & Active Days */}
          <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Savings Ratio &amp; Days
              </span>
              <PieChart className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">
              {calculations.periodSavingsRate}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
              {calculations.activeDatesCount} active transaction days
            </span>
          </div>
        </div>

        {/* 2. TWO INPUT FORMS: 🟢 ADD EARNING & 🔴 ADD EXPENSE */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* LEFT: 🟢 Add Daily Earning (कमाई जोड़ें - किस्से कितनी हुई) */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Add Earning (कमाई जोड़ें)
                  </h2>
                  <p className="text-xs text-slate-400">
                    किस्से कितनी कमाई हुई (Record income received)
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                + Income
              </span>
            </div>

            <form onSubmit={handleAddEarning} className="space-y-3.5">
              {earnError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-bold">
                  {earnError}
                </div>
              )}

              {/* Amount & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={earnAmount}
                    onChange={(e) => setEarnAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-base font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Date (तारीख) *
                  </label>
                  <input
                    type="date"
                    required
                    value={earnDate}
                    onChange={(e) => setEarnDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
              </div>

              {/* Kisse Hui (Source / Client / Person) */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Kisse Hui? (कहाँ से / किससे मिली) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahul, Client XYZ, Salary, Shop, Mayank..."
                  value={earnSource}
                  onChange={(e) => setEarnSource(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              {/* Category & Note */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Category (श्रेणी)
                  </label>
                  <select
                    value={earnCategory}
                    onChange={(e) => setEarnCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                  >
                    <option value="Client">Client / काम</option>
                    <option value="Salary">Salary / वेतन</option>
                    <option value="Freelance">Freelancing</option>
                    <option value="Business">Business / बिक्री</option>
                    <option value="Friend">Friend / व्यक्ति</option>
                    <option value="Gift">Gift / उपहार</option>
                    <option value="Other">Other / अन्य</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Note / विवरण (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Logo design, advance..."
                    value={earnNote}
                    onChange={(e) => setEarnNote(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={earnLoading}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md shadow-emerald-600/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{earnLoading ? 'Saving Earning...' : '+ Save Earning (+ कमाई जोड़ें)'}</span>
              </button>
            </form>
          </div>

          {/* RIGHT: 🔴 Add Daily Expense (खर्च जोड़ें - कहाँ कितना खर्च हुआ) */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950 text-rose-600">
                  <ArrowDownRight className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Add Expense (खर्च जोड़ें)
                  </h2>
                  <p className="text-xs text-slate-400">
                    कहाँ कितना खर्च हुआ (Record money spent)
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                - Expense
              </span>
            </div>

            <form onSubmit={handleAddExpense} className="space-y-3.5">
              {expError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-bold">
                  {expError}
                </div>
              )}

              {/* Amount & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-base font-bold focus:ring-2 focus:ring-rose-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Date (तारीख) *
                  </label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-rose-500 outline-none"
                  />
                </div>
              </div>

              {/* Kahan Hua (Spent On / Item Name) */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Kahan Kharcha Hua? (कहाँ खर्च हुआ) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Room Rent, Petrol, Groceries, Dinner, Mobile Recharge..."
                  value={expSpentOn}
                  onChange={(e) => setExpSpentOn(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-rose-500 outline-none"
                />
              </div>

              {/* Category & Note */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Category (श्रेणी)
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-rose-500 outline-none cursor-pointer"
                  >
                    <option value="Food">Food / खाना-राशन</option>
                    <option value="Rent">Rent / किराया</option>
                    <option value="Travel">Travel / पेट्रोल</option>
                    <option value="Bills">Bills / रिचार्ज</option>
                    <option value="Shopping">Shopping / सामान</option>
                    <option value="Medical">Medical / दवाई</option>
                    <option value="Personal">Personal / निजी</option>
                    <option value="Other">Other / अन्य</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Note / विवरण (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. With friends, monthly..."
                    value={expNote}
                    onChange={(e) => setExpNote(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-rose-500 outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={expLoading}
                className="w-full py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm shadow-md shadow-rose-600/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{expLoading ? 'Saving Expense...' : '- Save Expense (- खर्च जोड़ें)'}</span>
              </button>
            </form>
          </div>

        </div>

        {/* 3. TAB CONTROLLER: DAY-WISE BREAKDOWN vs DETAILED LISTS */}
        <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-2">
          <button
            onClick={() => setActiveTab('daily')}
            className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'daily'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>📅 Day-Wise Breakdown (दैनिक हिसाब)</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200/50 dark:bg-slate-800">
              {calculations.dailyLedger.length} Days
            </span>
          </button>

          <button
            onClick={() => setActiveTab('earnings')}
            className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'earnings'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-500 hover:text-emerald-600'
            }`}
          >
            <ArrowUpRight className="w-4 h-4" />
            <span>All Earnings (कमाई)</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              {calculations.filteredEarnings.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('expenses')}
            className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'expenses'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-slate-500 hover:text-rose-600'
            }`}
          >
            <ArrowDownRight className="w-4 h-4" />
            <span>All Expenses (खर्च)</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
              {calculations.filteredExpenses.length}
            </span>
          </button>
        </div>

        {/* 4. MAIN CONTENT VIEW BASED ON ACTIVE TAB */}
        {activeTab === 'daily' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Day-Wise Calculation (किस दिन कितनी कमाई &amp; कहाँ कितना खर्च)
                </h3>
                <p className="text-xs text-slate-400">
                  Every day's individual earnings and spending breakdown
                </p>
              </div>
            </div>

            {calculations.dailyLedger.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-3xl p-10 text-center border border-slate-200/80 dark:border-slate-800 space-y-2">
                <Calendar className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
                <h4 className="text-base font-bold text-slate-700 dark:text-slate-300">No records found for this period</h4>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Add your daily earnings and expenses above to see the day-wise breakdown.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {calculations.dailyLedger.map((day) => (
                  <div 
                    key={day.date}
                    className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4"
                  >
                    {/* Day Header with Totals */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-3 h-3 rounded-full bg-indigo-500"></div>
                        <div>
                          <h4 className="text-base font-black text-slate-900 dark:text-white">
                            {formatDayDate(day.date)}
                          </h4>
                          <span className="text-[11px] text-slate-400 font-mono">{day.date}</span>
                        </div>
                      </div>

                      {/* Day Stats Pills */}
                      <div className="flex items-center gap-3 self-end sm:self-center flex-wrap">
                        {/* Day Earned */}
                        <div className="px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-900/60 text-right">
                          <span className="text-[9px] font-bold text-emerald-800 dark:text-emerald-300 uppercase block">Earned</span>
                          <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 dark:text-emerald-400">
                            +{formatINR(day.dayEarnTotal)}
                          </span>
                        </div>

                        {/* Day Spent */}
                        <div className="px-3 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200/60 dark:border-rose-900/60 text-right">
                          <span className="text-[9px] font-bold text-rose-800 dark:text-rose-300 uppercase block">Spent</span>
                          <span className="text-xs sm:text-sm font-black font-mono text-rose-600 dark:text-rose-400">
                            -{formatINR(day.dayExpTotal)}
                          </span>
                        </div>

                        {/* Day Net Balance */}
                        <div className={`px-3 py-1 rounded-xl border text-right ${
                          day.dayNet >= 0 
                            ? 'bg-emerald-600 text-white border-emerald-600' 
                            : 'bg-rose-600 text-white border-rose-600'
                        }`}>
                          <span className="text-[9px] font-bold uppercase block text-white/90">Day Net</span>
                          <span className="text-xs sm:text-sm font-black font-mono">
                            {formatINR(day.dayNet)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Day Content: Left = Earnings (Kisse Hui) | Right = Expenses (Kahan Kharcha Hua) */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">

                      {/* Earnings on this day */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          <span>🟢 Earnings (किस्से कितनी कमाई हुई)</span>
                          <span className="text-[10px] font-mono">{day.earnings.length} Items</span>
                        </div>

                        {day.earnings.length === 0 ? (
                          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 text-[11px] text-slate-400 text-center">
                            No earnings logged on this date
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {day.earnings.map((e) => (
                              <div 
                                key={e.id}
                                className="p-3 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 flex items-center justify-between gap-2"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-extrabold text-slate-900 dark:text-slate-100 text-xs">
                                      {e.source}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.2 rounded-md bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300">
                                      {e.category}
                                    </span>
                                  </div>
                                  {e.note && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {e.note}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  <span className="font-black font-mono text-emerald-600 dark:text-emerald-400 text-sm whitespace-nowrap">
                                    +{formatINR(e.amount)}
                                  </span>
                                  <button
                                    onClick={() => setDeleteConfirmItem({
                                      type: 'DELETE_EARNING',
                                      id: e.id,
                                      name: `Earning from ${e.source}`,
                                      detail: `Amount: +${formatINR(e.amount)} • Date: ${e.date}`
                                    })}
                                    title="Delete Earning"
                                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Expenses on this day */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-rose-700 dark:text-rose-400">
                          <span>🔴 Expenses (कहाँ कितना खर्च हुआ)</span>
                          <span className="text-[10px] font-mono">{day.expenses.length} Items</span>
                        </div>

                        {day.expenses.length === 0 ? (
                          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 text-[11px] text-slate-400 text-center">
                            No expenses recorded on this date
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {day.expenses.map((x) => (
                              <div 
                                key={x.id}
                                className="p-3 rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 flex items-center justify-between gap-2"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-extrabold text-slate-900 dark:text-slate-100 text-xs">
                                      {x.spent_on}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.2 rounded-md bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-300">
                                      {x.category}
                                    </span>
                                  </div>
                                  {x.note && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {x.note}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  <span className="font-black font-mono text-rose-600 dark:text-rose-400 text-sm whitespace-nowrap">
                                    -{formatINR(x.amount)}
                                  </span>
                                  <button
                                    onClick={() => setDeleteConfirmItem({
                                      type: 'DELETE_EXPENSE',
                                      id: x.id,
                                      name: `Expense on ${x.spent_on}`,
                                      detail: `Amount: -${formatINR(x.amount)} • Date: ${x.date}`
                                    })}
                                    title="Delete Expense"
                                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* VIEW TAB: ALL EARNINGS LIST */}
        {activeTab === 'earnings' && (
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Earnings Records (किस्से कितनी कमाई हुई)
                </h3>
                <p className="text-xs text-slate-400">
                  Full itemized list of all income for {formatMonthYear(selectedMonth)}
                </p>
              </div>
              <span className="text-sm font-black font-mono text-emerald-600">
                Total: +{formatINR(calculations.totalPeriodEarnings)}
              </span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Received From (Kisse Hui)</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Note / Details</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {calculations.filteredEarnings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        No earnings recorded for this timeframe.
                      </td>
                    </tr>
                  ) : (
                    calculations.filteredEarnings.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 whitespace-nowrap text-slate-400 font-mono text-[11px]">{e.date}</td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">{e.source}</td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                            {e.category}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-500 dark:text-slate-400">{e.note || '-'}</td>
                        <td className="py-3 px-3 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                          +{formatINR(e.amount)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            onClick={() => setDeleteConfirmItem({
                              type: 'DELETE_EARNING',
                              id: e.id,
                              name: `Earning from ${e.source}`,
                              detail: `Amount: +${formatINR(e.amount)} • Date: ${e.date}`
                            })}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VIEW TAB: ALL EXPENSES LIST */}
        {activeTab === 'expenses' && (
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Expenses Records (कहाँ कितना खर्च हुआ)
                </h3>
                <p className="text-xs text-slate-400">
                  Full itemized list of all spending for {formatMonthYear(selectedMonth)}
                </p>
              </div>
              <span className="text-sm font-black font-mono text-rose-600">
                Total: -{formatINR(calculations.totalPeriodExpenses)}
              </span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Spent On (Kahan Hua)</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Note / Details</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {calculations.filteredExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        No expenses recorded for this timeframe.
                      </td>
                    </tr>
                  ) : (
                    calculations.filteredExpenses.map((x) => (
                      <tr key={x.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 whitespace-nowrap text-slate-400 font-mono text-[11px]">{x.date}</td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">{x.spent_on}</td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                            {x.category}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-500 dark:text-slate-400">{x.note || '-'}</td>
                        <td className="py-3 px-3 text-right font-mono font-black text-rose-600 dark:text-rose-400">
                          -{formatINR(x.amount)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            onClick={() => setDeleteConfirmItem({
                              type: 'DELETE_EXPENSE',
                              id: x.id,
                              name: `Expense on ${x.spent_on}`,
                              detail: `Amount: -${formatINR(x.amount)} • Date: ${x.date}`
                            })}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 5. MONTHLY FINANCIAL AUDIT TABLE */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Monthly Performance History (मासिक विवरण)
              </h3>
              <p className="text-xs text-slate-400">
                Click any month to inspect its day-wise entries
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-3">Month</th>
                  <th className="py-3 px-3 text-right">Total Earnings (+)</th>
                  <th className="py-3 px-3 text-right">Total Expenses (-)</th>
                  <th className="py-3 px-3 text-right">Net Savings</th>
                  <th className="py-3 px-3 text-center">Entries (Earn / Exp)</th>
                  <th className="py-3 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                {calculations.allMonthsBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                      No monthly records yet. Everything starts clean at ₹0.00.
                    </td>
                  </tr>
                ) : (
                  calculations.allMonthsBreakdown.map((m) => {
                    const isSelected = selectedMonth === m.month;
                    return (
                      <tr 
                        key={m.month}
                        onClick={() => setSelectedMonth(m.month)}
                        className={`cursor-pointer transition-colors ${
                          isSelected 
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/40 font-bold' 
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="font-extrabold text-slate-900 dark:text-white">
                            {formatMonthYear(m.month)}
                          </span>
                          {isSelected && (
                            <span className="ml-1.5 text-[10px] font-bold text-emerald-600">● Selected</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-emerald-600 font-bold">+{formatINR(m.earningsTotal)}</td>
                        <td className="py-3 px-3 text-right font-mono text-rose-600 font-bold">-{formatINR(m.expensesTotal)}</td>
                        <td className="py-3 px-3 text-right font-mono font-black">
                          <span className={m.netSavings >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}>
                            {formatINR(m.netSavings)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-[11px] text-slate-500">
                          {m.earnCount} / {m.expCount}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMonth(m.month);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* Delete Confirmation Modal (Direct confirm, NO password required) */}
      {deleteConfirmItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-7 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">
                    Confirm Deletion
                  </h3>
                  <p className="text-xs text-slate-400">
                    Are you sure you want to delete this record?
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDeleteConfirmItem(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/40 text-xs space-y-1.5">
              <span className="font-extrabold text-slate-900 dark:text-white text-sm block">
                {deleteConfirmItem.name}
              </span>
              {deleteConfirmItem.detail && (
                <span className="text-slate-500 dark:text-slate-400 block font-mono">
                  {deleteConfirmItem.detail}
                </span>
              )}
              <span className="text-rose-600 dark:text-rose-400 font-semibold block text-[11px] pt-1">
                ⚠️ This item will be permanently removed from your personal diary.
              </span>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmItem(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md shadow-rose-600/20 cursor-pointer disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deleteLoading ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {isChangePasswordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-7 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">Change Master Password</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Syncs securely across all devices</p>
                </div>
              </div>
              <button
                onClick={() => setIsChangePasswordOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  value={currentPassInput}
                  onChange={(e) => setCurrentPassInput(e.target.value)}
                  placeholder="Enter current password..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  New Password (Min 4 chars)
                </label>
                <input
                  type="password"
                  value={newPassInput}
                  onChange={(e) => setNewPassInput(e.target.value)}
                  placeholder="Enter new password..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  value={confirmPassInput}
                  onChange={(e) => setConfirmPassInput(e.target.value)}
                  placeholder="Confirm new password..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  required
                />
              </div>

              {changePassError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{changePassError}</span>
                </div>
              )}

              {changePassSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{changePassSuccess}</span>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsChangePasswordOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  Save New Password
                </button>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleLogoutAllDevices}
                  className="w-full py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900 text-xs font-bold hover:bg-rose-100 dark:hover:bg-rose-900/50 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Log Out From All Devices Everywhere</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Download PDF Month Selector Modal */}
      {isPdfModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-7 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">
                    Download Personal Report
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Full Statement &amp; Daily Ledger
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsPdfModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1.5">
                  Select Period / Month
                </label>
                <select
                  value={pdfSelectedMonth}
                  onChange={(e) => setPdfSelectedMonth(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="all">⭐ All Months (Lifetime Complete Audit)</option>
                  {calculations.availableMonths.map((m) => (
                    <option key={m} value={m}>
                      📅 {formatMonthYear(m)}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-slate-400 block mt-1">
                  Choose a specific month or download lifetime complete records.
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
                <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Full details included in the PDF:</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <li>Total Earnings, Expenses, Net Savings, &amp; Savings Rate</li>
                  <li>Earnings Ledger: Date, Kisse Hui, Category, Note, &amp; Amount</li>
                  <li>Expenses Ledger: Date, Kahan Kharcha Hua, Category, Note, &amp; Amount</li>
                </ul>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPdfModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pdfGenerating}
                  onClick={() => handleExportPDF(pdfSelectedMonth)}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-600/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>{pdfGenerating ? 'Generating PDF...' : 'Download PDF'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}