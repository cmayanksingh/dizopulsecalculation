import React, { useState, useEffect, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { 
  PlusCircle, 
  Trash2, 
  Sun, 
  Moon, 
  Download, 
  RotateCcw, 
  Building2, 
  Wallet, 
  TrendingUp, 
  TrendingDown, 
  Receipt, 
  ShoppingBag, 
  Layers,
  Calendar,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Lock,
  Unlock,
  Key,
  Eye,
  EyeOff,
  ShieldCheck,
  LogOut,
  FileText
} from 'lucide-react';
import * as XLSX from 'xlsx';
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
  writeBatch,
  getDocs,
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

// PDF Currency Formatter (Uses 'Rs.' so standard PDF fonts never corrupt or show '?')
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
  if (!mStr || mStr === 'all') return 'All Months (Lifetime)';
  const [y, m] = mStr.split('-');
  if (!y || !m) return mStr;
  const d = new Date(parseInt(y), parseInt(m) - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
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

  // Live Firebase Data states
  const [products, setProducts] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [firebaseError, setFirebaseError] = useState('');

  // Form: Product Entry
  const [prodName, setProdName] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [prodBank, setProdBank] = useState('Vivek Bank');
  const [prodDate, setProdDate] = useState(new Date().toISOString().split('T')[0]);
  const [prodLoading, setProdLoading] = useState(false);
  const [prodError, setProdError] = useState('');

  // Form: Extra Expenses
  const [expName, setExpName] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expBank, setExpBank] = useState('Vivek Bank');
  const [expDate, setExpDate] = useState(new Date().toISOString().split('T')[0]);
  const [expLoading, setExpLoading] = useState(false);
  const [expError, setExpError] = useState('');

  // Notifications
  const [message, setMessage] = useState('');

  // Security Password Protection for Delete actions (Delete Product / Delete Expense)
  const [securityAction, setSecurityAction] = useState(null); // { type: 'DELETE_PRODUCT' | 'DELETE_EXPENSE', id?: string, title: string, subtitle: string }
  const [securityPasswordInput, setSecurityPasswordInput] = useState('');
  const [securityError, setSecurityError] = useState('');
  const [showSecurityPassword, setShowSecurityPassword] = useState(false);
  const [securityLoading, setSecurityLoading] = useState(false);

  const requestSecurityConfirm = (type, id = null, title = '', subtitle = '') => {
    setSecurityAction({ type, id, title, subtitle });
    setSecurityPasswordInput('');
    setSecurityError('');
    setShowSecurityPassword(false);
  };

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

  // Master Password (default '1234', synced with Firebase Cloud doc 'system/auth')
  const [masterPassword, setMasterPassword] = useState(() => {
    return localStorage.getItem('apex_master_password') || '1234';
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

            // If user had unlocked earlier, but their session version doesn't match the active cloud session:
            // Immediate real-time force logout across all devices!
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
        // Silently continue if rules/network not ready
      });
      return () => unsubscribeAuth();
    } catch (e) {
      console.warn('Auth snapshot listener error:', e);
    }
  }, []);

  // =========================================================================
  // REAL-TIME FIREBASE FIRESTORE LISTENERS
  // =========================================================================
  useEffect(() => {
    let unsubscribeProducts = () => {};
    let unsubscribeExpenses = () => {};

    try {
      // 1. Listen to 'products' collection in Firestore
      const prodsCol = collection(db, 'products');
      unsubscribeProducts = onSnapshot(prodsCol, (snapshot) => {
        const list = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        // Sort descending by date and creation
        list.sort((a, b) => (b.entry_date || '').localeCompare(a.entry_date || '') || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setProducts(list);
        setFirebaseConnected(true);
        setFirebaseError('');
      }, (err) => {
        console.error('Firestore Products Error:', err);
        setFirebaseError(err.message);
      });

      // 2. Listen to 'expenses' collection in Firestore
      const expsCol = collection(db, 'expenses');
      unsubscribeExpenses = onSnapshot(expsCol, (snapshot) => {
        const list = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        list.sort((a, b) => (b.expense_date || '').localeCompare(a.expense_date || '') || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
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
      unsubscribeProducts();
      unsubscribeExpenses();
    };
  }, []);

  // =========================================================================
  // AUTOMATIC REAL-TIME FINANCIAL CALCULATIONS
  // =========================================================================
  const calculations = useMemo(() => {
    // 1. Lifetime Totals
    const totalSales = products.reduce((acc, p) => acc + (parseFloat(p.total_sales) || 0), 0);
    const totalCost = products.reduce((acc, p) => acc + (parseFloat(p.total_cost) || 0), 0);
    const totalProfit = products.reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
    const extraExpenses = expenses.reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);
    const finalProfit = totalProfit - extraExpenses;

    // 2. Lifetime Bank Totals (Only Profit is added to Bank, not total sales)
    const vivekIn = products.filter(p => p.bank === 'Vivek Bank').reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
    const vivekOut = expenses.filter(e => e.bank === 'Vivek Bank').reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);
    const vivekBalance = vivekIn - vivekOut;

    const mayankIn = products.filter(p => p.bank === 'Mayank Bank').reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
    const mayankOut = expenses.filter(e => e.bank === 'Mayank Bank').reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);
    const mayankBalance = mayankIn - mayankOut;

    const totalCash = vivekBalance + mayankBalance;

    // 3. Extract all unique active months
    const monthsSet = new Set();
    monthsSet.add(currentMonthStr);
    products.forEach(p => { if (p.entry_date) monthsSet.add(p.entry_date.slice(0, 7)); });
    expenses.forEach(e => { if (e.expense_date) monthsSet.add(e.expense_date.slice(0, 7)); });
    const availableMonths = Array.from(monthsSet).sort().reverse();

    // 4. Monthly Breakdown List for all active months
    const allMonthsBreakdown = availableMonths.map(mStr => {
      const mProds = products.filter(p => p.entry_date && p.entry_date.startsWith(mStr));
      const mExps = expenses.filter(e => e.expense_date && e.expense_date.startsWith(mStr));

      const mSales = mProds.reduce((acc, p) => acc + (parseFloat(p.total_sales) || 0), 0);
      const mCost = mProds.reduce((acc, p) => acc + (parseFloat(p.total_cost) || 0), 0);
      const mProfit = mProds.reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
      const mExtraExps = mExps.reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);
      const mFinalProfit = mProfit - mExtraExps;

      // Only Profit added to Bank in monthly records
      const vRec = mProds.filter(p => p.bank === 'Vivek Bank').reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
      const vSp = mExps.filter(e => e.bank === 'Vivek Bank').reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);

      const mRec = mProds.filter(p => p.bank === 'Mayank Bank').reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
      const mSp = mExps.filter(e => e.bank === 'Mayank Bank').reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);

      return {
        month: mStr,
        totalSales: mSales,
        totalCost: mCost,
        totalProfit: mProfit,
        extraExpenses: mExtraExps,
        finalProfit: mFinalProfit,
        vivek: {
          moneyReceived: vRec,
          moneySpent: vSp,
          monthlyNet: vRec - vSp,
          currentBalance: vivekBalance
        },
        mayank: {
          moneyReceived: mRec,
          moneySpent: mSp,
          monthlyNet: mRec - mSp,
          currentBalance: mayankBalance
        }
      };
    });

    // 5. Active View Metrics (either selected month or lifetime)
    let activeMetrics = null;
    if (selectedMonth && selectedMonth !== 'all') {
      const match = allMonthsBreakdown.find(b => b.month === selectedMonth);
      if (match) {
        activeMetrics = match;
      } else {
        activeMetrics = {
          month: selectedMonth,
          totalSales: 0,
          totalCost: 0,
          totalProfit: 0,
          extraExpenses: 0,
          finalProfit: 0,
          vivek: { moneyReceived: 0, moneySpent: 0, monthlyNet: 0, currentBalance: vivekBalance },
          mayank: { moneyReceived: 0, moneySpent: 0, monthlyNet: 0, currentBalance: mayankBalance }
        };
      }
    } else {
      activeMetrics = {
        month: 'all',
        totalSales,
        totalCost,
        totalProfit,
        extraExpenses,
        finalProfit,
        vivek: {
          moneyReceived: vivekIn,
          moneySpent: vivekOut,
          monthlyNet: vivekBalance,
          currentBalance: vivekBalance
        },
        mayank: {
          moneyReceived: mayankIn,
          moneySpent: mayankOut,
          monthlyNet: mayankBalance,
          currentBalance: mayankBalance
        }
      };
    }

    // Filtered lists for current view
    const filteredProducts = selectedMonth && selectedMonth !== 'all'
      ? products.filter(p => p.entry_date && p.entry_date.startsWith(selectedMonth))
      : products;

    const filteredExpenses = selectedMonth && selectedMonth !== 'all'
      ? expenses.filter(e => e.expense_date && e.expense_date.startsWith(selectedMonth))
      : expenses;

    return {
      totalSales,
      totalCost,
      totalProfit,
      extraExpenses,
      finalProfit,
      vivekBalance,
      mayankBalance,
      totalCash,
      availableMonths,
      allMonthsBreakdown,
      activeMetrics,
      filteredProducts,
      filteredExpenses
    };
  }, [products, expenses, selectedMonth, currentMonthStr]);

  // Live Calculations for Product Entry form
  const parsedSellPrice = parseFloat(sellPrice) || 0;
  const parsedCostPrice = parseFloat(costPrice) || 0;
  const parsedQuantity = parseFloat(quantity) || 0;

  // Exact Formula: (Sell Price - Cost Price) * Quantity
  const liveTotalProfit = Number(((parsedSellPrice - parsedCostPrice) * parsedQuantity).toFixed(2));

  // =========================================================================
  // ACTIONS: ADD PRODUCT, ADD EXPENSE, DELETE, CLEAR
  // =========================================================================

  // Add Product to Firestore
  const handleAddProduct = async (e) => {
    e.preventDefault();
    setProdError('');

    if (!prodName.trim()) {
      setProdError('Please enter a product name');
      return;
    }
    if (parsedQuantity <= 0) {
      setProdError('Quantity must be at least 1');
      return;
    }

    try {
      setProdLoading(true);

      const totalSales = Number((parsedSellPrice * parsedQuantity).toFixed(2));
      const totalCost = Number((parsedCostPrice * parsedQuantity).toFixed(2));
      const totalProfit = Number(((parsedSellPrice - parsedCostPrice) * parsedQuantity).toFixed(2));

      await addDoc(collection(db, 'products'), {
        product_name: prodName.trim(),
        sell_price: parsedSellPrice,
        cost_price: parsedCostPrice,
        quantity: parsedQuantity,
        total_sales: totalSales,
        total_cost: totalCost,
        total_profit: totalProfit,
        bank: prodBank,
        entry_date: prodDate || new Date().toISOString().split('T')[0],
        createdAt: serverTimestamp()
      });

      // Reset form
      setProdName('');
      setSellPrice('');
      setCostPrice('');
      setQuantity('1');

      // Celebration
      confetti({
        particleCount: 40,
        spread: 60,
        origin: { y: 0.8 },
        colors: ['#22c55e', '#16a34a', '#3b82f6']
      });

      setMessage('Product saved to Firebase Cloud!');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error(err);
      setProdError(err.message);
    } finally {
      setProdLoading(false);
    }
  };

  // Delete Product from Firestore
  const handleDeleteProduct = async (id) => {
    try {
      await deleteDoc(doc(db, 'products', id));
    } catch (err) {
      console.error('Delete product error:', err);
    }
  };

  // Add Expense to Firestore
  const handleAddExpense = async (e) => {
    e.preventDefault();
    setExpError('');

    if (!expName.trim()) {
      setExpError('Please enter an expense name');
      return;
    }
    const amt = parseFloat(expAmount) || 0;
    if (amt <= 0) {
      setExpError('Expense amount must be greater than 0');
      return;
    }

    try {
      setExpLoading(true);

      await addDoc(collection(db, 'expenses'), {
        expense_name: expName.trim(),
        amount: amt,
        bank: expBank,
        expense_date: expDate || new Date().toISOString().split('T')[0],
        createdAt: serverTimestamp()
      });

      setExpName('');
      setExpAmount('');

      setMessage('Expense saved to Firebase Cloud!');
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      console.error(err);
      setExpError(err.message);
    } finally {
      setExpLoading(false);
    }
  };

  // Confirm Security Action with Login Password (Required for Reset or Delete)
  const handleConfirmSecurityAction = async (e) => {
    if (e) e.preventDefault();
    setSecurityError('');

    const inputPass = String(securityPasswordInput || '').trim();
    const storedPass = String(masterPassword || '1234').trim();

    if (!inputPass) {
      setSecurityError('Please enter your login password to confirm');
      return;
    }

    if (inputPass !== storedPass) {
      setSecurityError('Incorrect password! Action not authorized.');
      return;
    }

    try {
      setSecurityLoading(true);

      if (securityAction.type === 'DELETE_PRODUCT') {
        if (securityAction.id) {
          await deleteDoc(doc(db, 'products', securityAction.id));
          setMessage('Product entry deleted successfully.');
          setTimeout(() => setMessage(''), 3000);
        }
      } else if (securityAction.type === 'DELETE_EXPENSE') {
        if (securityAction.id) {
          await deleteDoc(doc(db, 'expenses', securityAction.id));
          setMessage('Expense entry deleted successfully.');
          setTimeout(() => setMessage(''), 3000);
        }
      }

      setSecurityAction(null);
      setSecurityPasswordInput('');
      setSecurityError('');
    } catch (err) {
      console.error('Security action error:', err);
      setSecurityError(err.message || 'Action failed');
    } finally {
      setSecurityLoading(false);
    }
  };

  // Generate & Download Comprehensive Full Details PDF Report
  const handleExportPDF = (targetMonth) => {
    try {
      setPdfGenerating(true);

      const doc = new jsPDF('p', 'mm', 'a4');
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      const isAll = !targetMonth || targetMonth === 'all';
      const periodLabel = isAll ? 'Lifetime Complete Audit' : formatMonthYear(targetMonth);

      // Filter products & expenses for this period
      const targetProds = isAll 
        ? [...products] 
        : products.filter(p => p.entry_date && p.entry_date.startsWith(targetMonth));
      
      const targetExps = isAll 
        ? [...expenses] 
        : expenses.filter(e => e.expense_date && e.expense_date.startsWith(targetMonth));

      // Metrics for the report
      const tSales = targetProds.reduce((acc, p) => acc + (parseFloat(p.total_sales) || 0), 0);
      const tCost = targetProds.reduce((acc, p) => acc + (parseFloat(p.total_cost) || 0), 0);
      const tProfit = targetProds.reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
      const tExpenses = targetExps.reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);
      const finalProfit = tProfit - tExpenses;
      const profitMargin = tSales > 0 ? ((finalProfit / tSales) * 100).toFixed(1) + '%' : '0.0%';

      // Bank records (Only profit added to bank, expenses deducted)
      const vProfit = targetProds.filter(p => p.bank === 'Vivek Bank').reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
      const vSpent = targetExps.filter(e => e.bank === 'Vivek Bank').reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);
      const vNet = vProfit - vSpent;

      const mProfit = targetProds.filter(p => p.bank === 'Mayank Bank').reduce((acc, p) => acc + (parseFloat(p.total_profit) || 0), 0);
      const mSpent = targetExps.filter(e => e.bank === 'Mayank Bank').reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);
      const mNet = mProfit - mSpent;

      // 1. Header Banner
      doc.setFillColor(15, 23, 42); // slate-900
      doc.rect(0, 0, pageWidth, 36, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('BUSINESS FINANCIAL & ACCOUNTING REPORT', 14, 16);

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(148, 163, 184); // slate-400
      doc.text(`Statement Period: ${periodLabel}`, 14, 25);
      doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN')}`, pageWidth - 14, 25, { align: 'right' });
      doc.text('Cloud Synced Database: dizo-calculation', 14, 31);

      // 2. Executive Financial Summary
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('1. Executive Financial Summary', 14, 46);

      const summaryTableData = [
        ['Total Sales (Gross Revenue)', formatPDFINR(tSales), 'Total Operating Cost', formatPDFINR(tCost)],
        ['Total Product Profit', formatPDFINR(tProfit), 'Extra Business Expenses', formatPDFINR(tExpenses)],
        ['Final Net Profit (Profit - Expenses)', formatPDFINR(finalProfit), 'Net Profit Margin %', profitMargin],
        ['Total Products Sold Entries', `${targetProds.length} entries`, 'Total Expense Entries', `${targetExps.length} entries`]
      ];

      doc.autoTable({
        startY: 50,
        head: [['Financial Metric', 'Amount', 'Cost / Margin Metric', 'Value']],
        body: summaryTableData,
        theme: 'grid',
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9 },
        styles: { fontSize: 8.5, cellPadding: 2.2 },
        columnStyles: {
          0: { fontStyle: 'bold', textColor: [71, 85, 105] },
          1: { fontStyle: 'bold', textColor: [15, 23, 42] },
          2: { fontStyle: 'bold', textColor: [71, 85, 105] },
          3: { fontStyle: 'bold', textColor: [15, 23, 42] }
        }
      });

      // 3. Bank Account Statement
      let nextY = doc.lastAutoTable.finalY + 8;
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text('2. Bank Accounts & Cash Statement (Profit In vs Expense Out)', 14, nextY);

      const bankTableData = [
        ['Vivek Bank', formatPDFINR(vProfit), formatPDFINR(vSpent), formatPDFINR(vNet), formatPDFINR(calculations.vivekBalance)],
        ['Mayank Bank', formatPDFINR(mProfit), formatPDFINR(mSpent), formatPDFINR(mNet), formatPDFINR(calculations.mayankBalance)],
        ['COMBINED TOTAL', formatPDFINR(vProfit + mProfit), formatPDFINR(vSpent + mSpent), formatPDFINR(vNet + mNet), formatPDFINR(calculations.totalCash)]
      ];

      doc.autoTable({
        startY: nextY + 4,
        head: [['Bank Account', 'Profit Received', 'Expenses Paid', 'Period Net', 'Current Balance']],
        body: bankTableData,
        theme: 'grid',
        headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        styles: { fontSize: 8.5, cellPadding: 2.2 },
        columnStyles: {
          0: { fontStyle: 'bold', textColor: [15, 23, 42] },
          1: { fontStyle: 'bold', textColor: [22, 101, 52] }, // green
          2: { fontStyle: 'bold', textColor: [190, 18, 60] }, // red
          3: { fontStyle: 'bold', textColor: [30, 41, 59] },
          4: { fontStyle: 'bold', textColor: [67, 56, 202] }
        }
      });

      // 4. Detailed Product Sales Breakdown Table
      nextY = doc.lastAutoTable.finalY + 8;
      if (nextY > 230) {
        doc.addPage();
        nextY = 20;
      }

      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(`3. Detailed Product Sales Entries (${targetProds.length} Records)`, 14, nextY);

      const prodRows = targetProds.map(p => [
        p.entry_date || '-',
        p.product_name,
        p.bank || 'Vivek Bank',
        p.quantity,
        formatPDFINR(p.cost_price),
        formatPDFINR(p.sell_price),
        formatPDFINR(p.total_profit)
      ]);

      if (prodRows.length === 0) {
        prodRows.push(['No product sales entries for this period', '-', '-', '-', '-', '-', '-']);
      } else {
        // Add Subtotal Row
        prodRows.push([
          'TOTALS',
          `${targetProds.length} Items`,
          '-',
          targetProds.reduce((acc, p) => acc + (parseFloat(p.quantity) || 0), 0),
          formatPDFINR(tCost),
          formatPDFINR(tSales),
          formatPDFINR(tProfit)
        ]);
      }

      doc.autoTable({
        startY: nextY + 4,
        head: [['Date', 'Product Name', 'Bank', 'Qty', 'Cost Price', 'Sell Price', 'Total Profit']],
        body: prodRows,
        theme: 'striped',
        headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        styles: { fontSize: 8, cellPadding: 2 },
        columnStyles: {
          0: { cellWidth: 22 },
          1: { fontStyle: 'bold' },
          6: { fontStyle: 'bold', textColor: [22, 101, 52] }
        }
      });

      // 5. Detailed Extra Expenses Breakdown Table
      nextY = doc.lastAutoTable.finalY + 8;
      if (nextY > 230) {
        doc.addPage();
        nextY = 20;
      }

      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(`4. Detailed Extra Expenses (${targetExps.length} Records)`, 14, nextY);

      const expRows = targetExps.map(e => [
        e.expense_date || '-',
        e.expense_name,
        e.bank || 'Vivek Bank',
        formatPDFINR(e.amount)
      ]);

      if (expRows.length === 0) {
        expRows.push(['No expenses recorded for this period', '-', '-', '-']);
      } else {
        // Add Total Row
        expRows.push([
          'TOTALS',
          `${targetExps.length} Expenses`,
          '-',
          formatPDFINR(tExpenses)
        ]);
      }

      doc.autoTable({
        startY: nextY + 4,
        head: [['Date', 'Expense Name', 'Paid From Bank', 'Amount (INR)']],
        body: expRows,
        theme: 'striped',
        headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        styles: { fontSize: 8, cellPadding: 2 },
        columnStyles: {
          0: { cellWidth: 25 },
          1: { fontStyle: 'bold' },
          3: { fontStyle: 'bold', textColor: [190, 18, 60] }
        }
      });

      // Page numbers footer
      const totalPages = doc.internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text(
          `Page ${i} of ${totalPages} • Confidential Business Accounting Document • Generated via Apex System`,
          pageWidth / 2,
          pageHeight - 8,
          { align: 'center' }
        );
      }

      const cleanMonthFile = isAll ? 'Lifetime' : targetMonth;
      const fileName = `Business_Report_${cleanMonthFile}_${new Date().toISOString().split('T')[0]}.pdf`;
      doc.save(fileName);

      setIsPdfModalOpen(false);
      setMessage(`PDF Report downloaded: ${fileName}`);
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
    const storedPass = String(masterPassword || '1234').trim();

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

  // Force Logout From All Devices Everywhere
  const handleLogoutAllDevices = async () => {
    try {
      const newSessionVer = String(Date.now());
      await setDoc(doc(db, 'system', 'auth'), {
        sessionVersion: newSessionVer,
        updatedAt: serverTimestamp()
      }, { merge: true });

      // Invalidate current device as well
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
    const storedPass = String(masterPassword || '1234').trim();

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
      // 1. Sync new password and new sessionVersion to Firebase Cloud doc 'system/auth'
      await setDoc(doc(db, 'system', 'auth'), {
        password: newPassInput,
        sessionVersion: newSessionVer,
        updatedAt: serverTimestamp()
      }, { merge: true });

      setMasterPassword(newPassInput);
      localStorage.setItem('apex_master_password', newPassInput);

      // Keep this current device authorized with the new session version
      setActiveSessionVersion(newSessionVer);
      if (localStorage.getItem('apex_auth_unlocked') === 'true') {
        localStorage.setItem('apex_session_version', newSessionVer);
      } else {
        sessionStorage.setItem('apex_session_version', newSessionVer);
      }

      setChangePassSuccess('Password updated! Logged out from all other devices successfully.');

      setTimeout(() => {
        setIsChangePasswordOpen(false);
        setCurrentPassInput('');
        setNewPassInput('');
        setConfirmPassInput('');
        setChangePassSuccess('');
      }, 1500);
    } catch (err) {
      console.warn('Cloud password update warning:', err);
      // Fallback update locally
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
        {/* Ambient background glow */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-500/15 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-teal-500/15 rounded-full blur-3xl"></div>
        </div>

        {/* Top-right Light/Dark Toggle */}
        <div className="absolute top-5 right-5 z-10">
          <button
            onClick={() => setDarkMode(!darkMode)}
            className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors backdrop-blur-md border border-white/10"
            title="Toggle theme"
          >
            {darkMode ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-200" />}
          </button>
        </div>

        {/* Lock Card */}
        <div className={`relative w-full max-w-md rounded-3xl p-8 sm:p-10 border shadow-2xl backdrop-blur-xl transition-all duration-300 ${
          isShaking ? 'animate-bounce' : ''
        } ${
          darkMode 
            ? 'bg-slate-900/95 border-slate-800 shadow-emerald-950/40 text-slate-100' 
            : 'bg-slate-900/90 border-slate-700/80 shadow-black/50 text-white'
        }`}>
          {/* Lock Icon Badge */}
          <div className="flex justify-center mb-6">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-emerald-500 to-teal-400 p-0.5 shadow-xl shadow-emerald-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[22px] flex items-center justify-center text-emerald-400">
                <Lock className="w-9 h-9" />
              </div>
            </div>
          </div>

          {/* Heading */}
          <div className="text-center space-y-2 mb-8">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Personal Business Accounting</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Enter Password
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              This business dashboard is private. Please enter your password to unlock the account.
            </p>
          </div>

          {/* Form */}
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
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors p-1"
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
                Default PIN: <strong className="text-emerald-400 font-mono font-bold">1234</strong>
              </span>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold text-sm tracking-wide shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-all transform active:scale-[0.98] cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>Unlock Dashboard</span>
            </button>
          </form>

          {/* Footer note */}
          <div className="mt-8 pt-5 border-t border-slate-800/80 text-center text-[11px] text-slate-500 flex items-center justify-center gap-2">
            <Cloud className="w-3.5 h-3.5 text-emerald-500" />
            <span>Protected with Firebase Cloud (dizo-calculation)</span>
          </div>
        </div>
      </div>
    );
  }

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
                  Business Accounting Dashboard
                </h1>
                {/* Firebase Live Cloud Status Pill */}
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  firebaseConnected 
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' 
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse'
                }`}>
                  <Cloud className="w-3 h-3" />
                  {firebaseConnected ? 'Firebase Cloud Live' : 'Connecting Cloud...'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connected to project: <strong className="font-mono text-slate-700 dark:text-slate-300">dizo-calculation</strong>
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
              title="Download Full Details Financial PDF Report"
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
              title="Change Master Password"
            >
              <Key className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Password</span>
            </button>

            {/* Lock / Logout */}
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

        {/* Firebase Error Banner if Firestore Database isn't enabled yet */}
        {firebaseError && (
          <div className="p-4 rounded-3xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <span>Firebase Action Needed: Enable Firestore Database</span>
            </div>
            <p className="leading-relaxed">
              Agar aapne Firebase Console me abhi tak **Firestore Database** enable nahi kiya hai, toh Firebase Console me jakar:
              <br />
              👉 <strong>Databases and storage → Firestore Database → Create database → Start in test mode → Enable</strong> par click kar lijiye.
            </p>
          </div>
        )}

        {/* Success Message Banner */}
        {message && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MONTH & YEAR SELECTOR TOOLBAR */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Select Month & Year
              </span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-base font-extrabold text-slate-900 dark:text-white">
                  {formatMonthYear(selectedMonth)}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  {selectedMonth !== 'all' ? 'Monthly Filter Active' : 'Lifetime Total'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {/* Month Dropdown */}
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full sm:w-auto px-4 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs sm:text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              <option value="all">🌟 All Months (Lifetime Total)</option>
              {calculations.availableMonths.map((mStr) => (
                <option key={mStr} value={mStr}>
                  📅 {formatMonthYear(mStr)}
                </option>
              ))}
            </select>

            {/* Quick Button for Current Month */}
            {selectedMonth !== currentMonthStr && (
              <button
                onClick={() => setSelectedMonth(currentMonthStr)}
                className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-bold transition-colors whitespace-nowrap"
              >
                Current Month
              </button>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 1. MONTHLY INCOME & EXPENSE SUMMARY */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                  Monthly Income & Expense Summary
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Financial performance for {formatMonthYear(selectedMonth)} (Stored on Google Cloud)
              </p>
            </div>
            <span className="text-xs font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full font-mono">
              {formatMonthYear(selectedMonth)}
            </span>
          </div>

          {/* 5 Required Metrics Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            {/* Total Sales */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Total Sales
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-900 dark:text-white font-mono mt-1">
                {formatINR(calculations.activeMetrics.totalSales || 0)}
              </div>
              <span className="text-[10px] text-emerald-600 font-semibold block mt-0.5">
                Gross sales revenue
              </span>
            </div>

            {/* Total Cost */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Total Cost
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-700 dark:text-slate-300 font-mono mt-1">
                {formatINR(calculations.activeMetrics.totalCost || 0)}
              </div>
              <span className="text-[10px] text-slate-400 block mt-0.5">
                Product acquisition cost
              </span>
            </div>

            {/* Total Profit */}
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider block">
                Total Profit
              </span>
              <div className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                {formatINR(calculations.activeMetrics.totalProfit || 0)}
              </div>
              <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold block mt-0.5">
                Sales − Cost
              </span>
            </div>

            {/* Extra Expenses */}
            <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
              <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider block">
                Extra Expenses
              </span>
              <div className="text-lg sm:text-xl font-black text-amber-600 dark:text-amber-400 font-mono mt-1">
                {formatINR(calculations.activeMetrics.extraExpenses || 0)}
              </div>
              <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold block mt-0.5">
                Operational overheads
              </span>
            </div>

            {/* Final Net Profit */}
            <div className={`p-4 rounded-2xl border col-span-2 lg:col-span-1 shadow-sm ${
              (calculations.activeMetrics.finalProfit || 0) >= 0
                ? 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white border-emerald-600'
                : 'bg-gradient-to-br from-rose-600 to-red-700 text-white border-rose-600'
            }`}>
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-100 block">
                Final Net Profit
              </span>
              <div className="text-lg sm:text-xl font-black font-mono mt-1">
                {formatINR(calculations.activeMetrics.finalProfit || 0)}
              </div>
              <span className="text-[10px] text-emerald-100 font-semibold block mt-0.5">
                Total Profit − Expenses
              </span>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 2. MONTHLY BANK BALANCE (Vivek Bank & Mayank Bank) */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
                <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                  Monthly Bank Balance & Transactions
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Money received, money spent, and current balances for {formatMonthYear(selectedMonth)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Vivek Bank Monthly Record */}
            <div className="p-5 sm:p-6 rounded-3xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Vivek Bank
                    </h3>
                    <span className="text-[11px] text-slate-400">Cloud Synced Account</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Current Balance</span>
                  <span className="text-sm sm:text-base font-black font-mono text-indigo-600 dark:text-indigo-400">
                    {formatINR(calculations.vivekBalance)}
                  </span>
                </div>
              </div>

              {/* Monthly Flow Stats */}
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-200/60 dark:border-slate-700/60">
                <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Profit Received</span>
                  <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 mt-1 block">
                    +{formatINR(calculations.activeMetrics.vivek?.moneyReceived || 0)}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Product profit added</span>
                </div>

                <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Money Spent</span>
                  <span className="text-xs sm:text-sm font-black font-mono text-rose-600 mt-1 block">
                    -{formatINR(calculations.activeMetrics.vivek?.moneySpent || 0)}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Expenses paid</span>
                </div>

                <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Monthly Net</span>
                  <span className={`text-xs sm:text-sm font-black font-mono mt-1 block ${(calculations.activeMetrics.vivek?.monthlyNet || 0) >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600'}`}>
                    {formatINR(calculations.activeMetrics.vivek?.monthlyNet || 0)}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Received − Spent</span>
                </div>
              </div>
            </div>

            {/* Mayank Bank Monthly Record */}
            <div className="p-5 sm:p-6 rounded-3xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-600">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Mayank Bank
                    </h3>
                    <span className="text-[11px] text-slate-400">Cloud Synced Account</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Current Balance</span>
                  <span className="text-sm sm:text-base font-black font-mono text-blue-600 dark:text-blue-400">
                    {formatINR(calculations.mayankBalance)}
                  </span>
                </div>
              </div>

              {/* Monthly Flow Stats */}
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-200/60 dark:border-slate-700/60">
                <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Profit Received</span>
                  <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 mt-1 block">
                    +{formatINR(calculations.activeMetrics.mayank?.moneyReceived || 0)}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Product profit added</span>
                </div>

                <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Money Spent</span>
                  <span className="text-xs sm:text-sm font-black font-mono text-rose-600 mt-1 block">
                    -{formatINR(calculations.activeMetrics.mayank?.moneySpent || 0)}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Expenses paid</span>
                </div>

                <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Monthly Net</span>
                  <span className={`text-xs sm:text-sm font-black font-mono mt-1 block ${(calculations.activeMetrics.mayank?.monthlyNet || 0) >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600'}`}>
                    {formatINR(calculations.activeMetrics.mayank?.monthlyNet || 0)}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Received − Spent</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* ALL-MONTHS HISTORICAL AUDIT TABLE */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Monthly Financial History Table
              </h3>
              <p className="text-xs text-slate-400">
                Click any month to inspect its complete records
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-3">Month</th>
                  <th className="py-3 px-3 text-right">Total Sales</th>
                  <th className="py-3 px-3 text-right">Total Cost</th>
                  <th className="py-3 px-3 text-right">Total Profit</th>
                  <th className="py-3 px-3 text-right">Extra Expenses</th>
                  <th className="py-3 px-3 text-right">Final Net Profit</th>
                  <th className="py-3 px-3 text-center">Vivek (In/Out)</th>
                  <th className="py-3 px-3 text-center">Mayank (In/Out)</th>
                  <th className="py-3 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                {calculations.allMonthsBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400 text-xs">
                      No monthly records entered yet. All metrics start at ₹0.00.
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
                        <td className="py-3 px-3 text-right font-mono text-slate-800 dark:text-slate-200">{formatINR(m.totalSales)}</td>
                        <td className="py-3 px-3 text-right font-mono text-slate-500">{formatINR(m.totalCost)}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">{formatINR(m.totalProfit)}</td>
                        <td className="py-3 px-3 text-right font-mono text-amber-600">{formatINR(m.extraExpenses)}</td>
                        <td className="py-3 px-3 text-right font-mono font-black text-slate-900 dark:text-white">
                          <span className={m.finalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}>
                            {formatINR(m.finalProfit)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-[11px] whitespace-nowrap">
                          <span className="text-emerald-600">+{formatINR(m.vivek.moneyReceived, { decimals: 0 })}</span>
                          <span className="text-slate-400"> / </span>
                          <span className="text-rose-600">-{formatINR(m.vivek.moneySpent, { decimals: 0 })}</span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-[11px] whitespace-nowrap">
                          <span className="text-emerald-600">+{formatINR(m.mayank.moneyReceived, { decimals: 0 })}</span>
                          <span className="text-slate-400"> / </span>
                          <span className="text-rose-600">-{formatINR(m.mayank.moneySpent, { decimals: 0 })}</span>
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMonth(m.month);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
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

        {/* ========================================================================= */}
        {/* MAIN ENTRY SECTION: 1. Product Entry & 2. Extra Expenses */}
        {/* ========================================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

          {/* ---------------- 1. PRODUCT ENTRY (Left, 7 Cols) ---------------- */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Product Entry
                  </h2>
                  <p className="text-xs text-slate-400">
                    Formula: (Sell Price − Cost Price) × Quantity
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-slate-400 font-mono">
                {calculations.filteredProducts.length} Products in View
              </span>
            </div>

            {/* Product Entry Form */}
            <form onSubmit={handleAddProduct} className="space-y-4">
              {prodError && (
                <div className="p-3 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold">
                  {prodError}
                </div>
              )}

              {/* Product Name */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Cotton T-Shirt, Water Bottle, Earbuds..."
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              {/* Sell Price, Cost Price & Quantity */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Sell Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder="0.00"
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono font-bold text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Cost Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder="0.00"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono font-bold text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Quantity *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    placeholder="1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono font-bold text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
              </div>

              {/* Payment Bank & Date Row */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Payment Bank *
                  </label>
                  <select
                    value={prodBank}
                    onChange={(e) => setProdBank(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold focus:ring-2 focus:ring-emerald-500 outline-none"
                  >
                    <option value="Vivek Bank">Vivek Bank</option>
                    <option value="Mayank Bank">Mayank Bank</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Entry Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={prodDate}
                    onChange={(e) => setProdDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
              </div>

              {/* Automatic Total Profit Calculation Box */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/40 dark:to-teal-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider block">
                    Formula: (Sell Price − Cost Price) × Quantity
                  </span>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ({formatINR(parsedSellPrice)} − {formatINR(parsedCostPrice)}) × {parsedQuantity}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Total Profit</span>
                  <div className={`text-xl font-black font-mono ${liveTotalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {formatINR(liveTotalProfit)}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={prodLoading}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md shadow-emerald-600/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{prodLoading ? 'Saving to Firebase...' : 'Add Product Entry (Cloud Save)'}</span>
              </button>
            </form>

            {/* Product Entries Table */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                Products in {formatMonthYear(selectedMonth)}
              </h3>
              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3">Bank</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3 text-right">Cost</th>
                      <th className="py-2.5 px-3 text-right">Sell</th>
                      <th className="py-2.5 px-3 text-right">Profit</th>
                      <th className="py-2.5 px-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {calculations.filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400 text-xs">
                          No products recorded for {formatMonthYear(selectedMonth)}.
                        </td>
                      </tr>
                    ) : (
                      calculations.filteredProducts.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 whitespace-nowrap text-slate-400 text-[11px]">{p.entry_date}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-200">{p.product_name}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              p.bank === 'Vivek Bank' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' : 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                            }`}>
                              {p.bank}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">{p.quantity}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-500">{formatINR(p.cost_price)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-800 dark:text-slate-200">{formatINR(p.sell_price)}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {formatINR(p.total_profit)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              onClick={() => requestSecurityConfirm(
                                'DELETE_PRODUCT',
                                p.id,
                                `Delete Product: ${p.product_name}`,
                                `Are you sure you want to delete this product sale entry (${p.product_name} • Profit ${formatINR(p.total_profit)})? Enter your login password to authorize deletion.`
                              )}
                              title="Delete Product"
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
          </div>

          {/* ---------------- 2. EXTRA EXPENSES (Right, 5 Cols) ---------------- */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600">
                    <Receipt className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Extra Expenses
                    </h2>
                    <p className="text-xs text-slate-400">
                      Record operational business expenses
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-amber-600 font-mono">
                  {formatINR(calculations.activeMetrics.extraExpenses || 0)}
                </span>
              </div>

              {/* Extra Expense Form */}
              <form onSubmit={handleAddExpense} className="space-y-3">
                {expError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold">
                    {expError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Expense Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Packing Box, Delivery, Tea..."
                    value={expName}
                    onChange={(e) => setExpName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>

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
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono font-bold text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                      Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Paid From Bank *
                  </label>
                  <select
                    value={expBank}
                    onChange={(e) => setExpBank(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    <option value="Vivek Bank">Vivek Bank</option>
                    <option value="Mayank Bank">Mayank Bank</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={expLoading}
                  className="w-full py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-sm shadow-md shadow-amber-600/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{expLoading ? 'Saving...' : 'Add Extra Expense (Cloud Save)'}</span>
                </button>
              </form>

              {/* Extra Expenses List */}
              <div className="pt-2">
                <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 max-h-52 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200/80 dark:border-slate-800 sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Expense Name</th>
                        <th className="py-2 px-3">Paid From</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                        <th className="py-2 px-3 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                      {calculations.filteredExpenses.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400 text-xs">
                            No extra expenses in {formatMonthYear(selectedMonth)}.
                          </td>
                        </tr>
                      ) : (
                        calculations.filteredExpenses.map((e) => (
                          <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-3 whitespace-nowrap text-slate-400 text-[11px]">{e.expense_date}</td>
                            <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200">{e.expense_name}</td>
                            <td className="py-2 px-3 whitespace-nowrap text-[11px] text-slate-500">{e.bank}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-rose-600">{formatINR(e.amount)}</td>
                            <td className="py-2 px-3 text-center">
                              <button
                                onClick={() => requestSecurityConfirm(
                                  'DELETE_EXPENSE',
                                  e.id,
                                  `Delete Expense: ${e.expense_name}`,
                                  `Are you sure you want to delete this expense entry (${e.expense_name} • ${formatINR(e.amount)})? Enter your login password to authorize deletion.`
                                )}
                                title="Delete Expense"
                                className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
            </div>
          </div>
        </div>

      </div>

      {/* Security Password Confirmation Modal (Delete / Reset Protection) */}
      {securityAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-7 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">
                    {securityAction.title}
                  </h3>
                  <p className="text-xs text-rose-500 font-semibold">
                    Master Password Required
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSecurityAction(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {securityAction.subtitle}
            </p>

            <form onSubmit={handleConfirmSecurityAction} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Enter Login Password to Confirm
                </label>
                <div className="relative">
                  <input
                    type={showSecurityPassword ? 'text' : 'password'}
                    autoFocus
                    value={securityPasswordInput}
                    onChange={(e) => {
                      setSecurityPasswordInput(e.target.value);
                      setSecurityError('');
                    }}
                    placeholder="Enter your login password..."
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecurityPassword(!showSecurityPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showSecurityPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {securityError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{securityError}</span>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSecurityAction(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={securityLoading}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md shadow-rose-600/20 cursor-pointer disabled:opacity-50"
                >
                  {securityLoading ? 'Verifying...' : 'Authorize & Delete'}
                </button>
              </div>
            </form>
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
                    Download Financial PDF
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Full Details Statement &amp; Audit Report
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
                  Select Month / Period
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
                  Choose a specific month or download lifetime complete business records.
                </span>
              </div>

              {/* Report Preview Highlights */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
                <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Full details included in the PDF:</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <li>Total Sales, Cost, Gross Profit, Expenses, &amp; Net Profit</li>
                  <li>Vivek Bank &amp; Mayank Bank balances &amp; profit flow</li>
                  <li>Full itemized table of product sales with quantities &amp; prices</li>
                  <li>Full itemized table of extra expenses with bank details</li>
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
