import { useState, useEffect } from 'react';
import { collection, onSnapshot, query, where, getDocs, doc, getDoc, deleteDoc } from '../firebase';
import { db } from '../firebase';
import { 
  Search, FileText, User, Calendar, Loader2, AlertCircle, ArrowLeft, 
  Check, Phone, DollarSign, ArrowUpRight, ShieldAlert, CheckCircle, 
  Clock, TrendingUp, ChevronLeft, Printer, RefreshCw, BarChart3, Users, Gift, X, FileDown, Layers, Trash2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PrintPreviewOverlay from './PrintPreviewOverlay';
import { useBackHandler } from '../hooks/useBackHandler';
import { formatTxDate, parseTxDate, parseDate, formatDate, formatTime } from '../lib/dateUtils';
import { isInShopMaintenanceDevice, isShopMaintenanceItem, isPurchaseInvoice, isSaleInvoice } from '../types';
import { deleteInvoiceWithCascade, checkIsPurchase, checkIsSale } from '../lib/invoiceCascadeService';
import { getItemBillableCost, isItemRefusedOrFailed } from '../lib/billableService';
import { resolveLiveInvoiceNumber, resolveVoucherDynamicStatement } from '../lib/voucherDisplayService';

export default function SearchInvoice({ onBack, user, initialTab, onClearInitialProps }: { onBack?: () => void; user: any; initialTab?: 'customer' | 'invoice' | 'voucher' | 'report'; onClearInitialProps?: () => void }) {
  const { t } = useTranslation();
  
  // Tab states: 'customer' | 'invoice' | 'voucher' | 'report'
  const [activeTab, setActiveTab] = useState<'customer' | 'invoice' | 'voucher' | 'report'>(initialTab || 'customer');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      onClearInitialProps?.();
    }
  }, [initialTab]);

  // Customer search settings
  const [customerSearchMode, setCustomerSearchMode] = useState<'name' | 'phone'>('name');
  const [customerSearchTerm, setCustomerSearchTerm] = useState('');
  
  // Template selections
  const [invoicePrintTemplate, setInvoicePrintTemplate] = useState<'entry' | 'exit'>('entry');
  const [voucherPrintTemplate, setVoucherPrintTemplate] = useState<'payment' | 'receipt'>('payment');
  const [reportPrintTemplate, setReportPrintTemplate] = useState<'inspection' | 'quotation' | 'assignment' | 'maintenance'>('inspection');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);

  // Invoice search settings
  const [invoiceSearchTerm, setInvoiceSearchTerm] = useState('');
  const [showInvoiceDropdown, setShowInvoiceDropdown] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);

  // Voucher search settings
  const [voucherSearchTerm, setVoucherSearchTerm] = useState('');
  const [showVoucherDropdown, setShowVoucherDropdown] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState<any | null>(null);

  const [reportSearchTerm, setReportSearchTerm] = useState('');
  const [showReportDropdown, setShowReportDropdown] = useState(false);
  const [selectedReportInvoice, setSelectedReportInvoice] = useState<any | null>(null);

  // Pagination for Customer Statement
  const [ledgerPage, setLedgerPage] = useState(1);
  const itemsPerPage = 10;

  // Subscribed collections for live & instant sensitive autocomplete
  const [customers, setCustomers] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [invoiceItems, setInvoiceItems] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Load shop config for print headers
  const [shopConfig, setShopConfig] = useState<any>(null);

  // Print overlay state
  const [previewData, setPreviewData] = useState<{type: 'invoice' | 'voucher' | 'statement' | 'table', data: any} | null>(null);

  // Delete invoice state
  const [showDeleteInvoiceModal, setShowDeleteInvoiceModal] = useState(false);
  const [isDeletingInvoice, setIsDeletingInvoice] = useState(false);

  const canDeleteInvoice = user?.role === 'admin' || user?.isAdmin || user?.permissions?.invoices?.delete || user?.permissions?.invoices?.admin_correction;

  const handleExecuteDeleteInvoice = async () => {
    if (!selectedInvoice) return;
    setIsDeletingInvoice(true);
    try {
      const res = await deleteInvoiceWithCascade(selectedInvoice, { items: invoiceItems });
      if (res.success) {
        if (res.isPurchase) {
          alert(`تم حذف فاتورة الشراء وتحديث/حذف عناصر المخزون التابعة لها (${res.affectedStockCount}) بنجاح`);
        } else if (res.isSale) {
          alert(`تم حذف فاتورة البيع واسترجاع كميات القطع (${res.affectedStockCount}) إلى المخزون بنجاح`);
        } else {
          alert('تم حذف الفاتورة وجميع سجلاتها وقيودها المالية بنجاح');
        }
        setShowDeleteInvoiceModal(false);
        setSelectedInvoice(null);
      } else {
        alert('فشل في حذف الفاتورة: ' + (res.error || ''));
      }
    } catch (e: any) {
      alert('خطأ أثناء حذف الفاتورة: ' + (e?.message || ''));
    } finally {
      setIsDeletingInvoice(false);
    }
  };

  useBackHandler(previewData !== null, () => setPreviewData(null));


  useEffect(() => {
    setLoading(true);
    const unsubCustomers = onSnapshot(collection(db, 'customers'), (snap) => {
      setCustomers(snap.docs.map(d => ({ ...d.data(), id: d.id })));
    });
    const unsubInvoices = onSnapshot(collection(db, 'invoices'), (snap) => {
      setInvoices(snap.docs.map(d => ({ ...d.data(), id: d.id })));
    });
    const unsubItems = onSnapshot(collection(db, 'invoice_items'), (snap) => {
      setInvoiceItems(snap.docs.map(d => ({ ...d.data(), id: d.id })));
    });
    const unsubTransactions = onSnapshot(collection(db, 'vault_transactions'), (snap) => {
      setTransactions(snap.docs.map(d => ({ ...d.data(), id: d.id })));
    });
    
    getDoc(doc(db, 'company_details', 'main_details')).then((snap) => {
      if (snap.exists()) {
        setShopConfig(snap.data());
      }
    });

    setLoading(false);

    return () => {
      unsubCustomers();
      unsubInvoices();
      unsubItems();
      unsubTransactions();
    };
  }, []);

  // Format Helper to calculate actual cost of an invoice excluding pending, cancelled, or failed devices
  const getInvoiceActualCost = (itemsList: any[], invoice?: any) => {
    if (invoice) {
      const isPurchase = isPurchaseInvoice(invoice);
      const explicitType = String(invoice.invoiceType || invoice.templateType || invoice.type || '').toLowerCase();
      if (isPurchase || explicitType.startsWith('sale_') || String(invoice.invoiceNumber || '').startsWith('O-')) {
        return Number(invoice.totalCost || invoice.batchTotalCost || invoice.amountPaid || 0);
      }
    }

    const billableSum = itemsList.reduce((sum, item) => {
      // Exclude items in pending statuses 
      if (['10', '20', '21', '22', '25', '30', '35', '40', 'new', 'in_progress', 'awaiting_parts', 'awaiting_approval', 'repairing'].includes(item.status)) {
        return sum;
      }
      
      if (isItemRefusedOrFailed(item)) {
        return sum;
      }
      
      return sum + getItemBillableCost(item);
    }, 0);
    const discount = invoice ? Number(invoice.discount !== undefined ? invoice.discount : (invoice.discountAmount || 0)) : 0;
    const tax = invoice ? Number(invoice.tax !== undefined ? invoice.tax : (invoice.taxAmount || 0)) : 0;
    return Math.max(0, billableSum - discount + tax);
  };

  const getCustomerCurrencyLabel = (customerId: string) => {
    const cust = customers.find(c => c.id === customerId);
    if (cust?.liabilityCurrency) {
      return cust.liabilityCurrency;
    }
    const custName = cust?.name || '';
    const customerInvs = invoices.filter(inv => inv.customerId === customerId || (custName && inv.customerName === custName));
    const currencies = Array.from(new Set(customerInvs.map(inv => inv.currency || 'USD')));
    if (currencies.length === 0) return 'USD';
    return currencies[0] || 'USD';
  };

  const getCustomerOutstandingAmount = (customerId: string) => {
    const cust = customers.find(c => c.id === customerId);
    const custName = cust?.name || '';
    const customerInvs = invoices.filter(inv => inv.customerId === customerId || (custName && inv.customerName === custName));
    
    let totalDebit = 0;
    let totalCredit = 0;

    customerInvs.forEach(inv => {
      const invItems = invoiceItems.filter(it => it.invoiceNumber === inv.invoiceNumber);
      const actualCost = getInvoiceActualCost(invItems, inv);
      
      const explicitType = inv.invoiceType || inv.templateType || inv.type || '';
      let isPurchase = explicitType === 'purchase' || String(explicitType).startsWith('purchase') || inv.type === 'purchase' || String(inv.invoiceNumber).startsWith('PUR-') || String(inv.invoiceNumber).startsWith('DIS-');
      if (inv.notes && (inv.notes.includes('شراء') || inv.notes.includes('مورد') || inv.notes.includes('مشتريات'))) {
        isPurchase = true;
      }

      if (isPurchase) {
        totalCredit += actualCost;
      } else {
        totalDebit += actualCost;
      }
    });

    const customerTransactions = transactions.filter(tx => 
      (tx.customerId === customerId || (custName && tx.customerName === custName)) &&
      !tx.isReversed &&
      !tx.isReversal &&
      tx.status !== 'reversed' &&
      tx.status !== 'reversal'
    );

    customerTransactions.forEach(tx => {
      const liabilityAmount = (tx.liabilityAmount !== undefined && tx.liabilityAmount !== null && !isNaN(Number(tx.liabilityAmount)))
        ? Number(tx.liabilityAmount)
        : Math.abs(Number(tx.amount || 0));

      if (tx.type === 'receipt' || tx.type === 'invoice_payment') {
        totalCredit += liabilityAmount;
      } else if (tx.type === 'payment') {
        totalDebit += liabilityAmount;
      }
    });

    return totalDebit - totalCredit;
  };

  const getCustomerTotalCost = (customerId: string) => {
    const cust = customers.find(c => c.id === customerId);
    const custName = cust?.name || '';
    const customerInvs = invoices.filter(inv => inv.customerId === customerId || (custName && inv.customerName === custName));
    return customerInvs.reduce((sum, inv) => {
      const invItems = invoiceItems.filter(it => it.invoiceNumber === inv.invoiceNumber);
      return sum + getInvoiceActualCost(invItems, inv);
    }, 0);
  };

  const getCustomerTotalPaid = (customerId: string) => {
    const cust = customers.find(c => c.id === customerId);
    const custName = cust?.name || '';

    // Separate receipts
    const separateReceipts = transactions
      .filter(tx => 
        (tx.customerId === customerId || tx.supplierId === customerId || (custName && (tx.customerName === custName || tx.supplierName === custName))) && 
        (tx.type === 'receipt' || tx.type === 'invoice_payment') && 
        !tx.isReversed && !tx.isReversal && tx.status !== 'reversed' && tx.status !== 'reversal'
      )
      .reduce((sum, tx) => {
        const val = (tx.liabilityAmount !== undefined && tx.liabilityAmount !== null && !isNaN(Number(tx.liabilityAmount)))
          ? Number(tx.liabilityAmount)
          : Math.abs(Number(tx.amount || 0));
        return sum + val;
      }, 0);

    // Separate payments
    const separatePayments = transactions
      .filter(tx => 
        (tx.customerId === customerId || tx.supplierId === customerId || (custName && (tx.customerName === custName || tx.supplierName === custName))) && 
        tx.type === 'payment' && 
        !tx.isReversed && !tx.isReversal && tx.status !== 'reversed' && tx.status !== 'reversal'
      )
      .reduce((sum, tx) => {
        const val = (tx.liabilityAmount !== undefined && tx.liabilityAmount !== null && !isNaN(Number(tx.liabilityAmount)))
          ? Number(tx.liabilityAmount)
          : Math.abs(Number(tx.amount || 0));
        return sum + val;
      }, 0);

    return separateReceipts - separatePayments;
  };

  // Chronological Statement Entries
  const getStatementEntries = (customerId: string) => {
    const entries: any[] = [];
    const targetCust = customers.find(c => c.id === customerId);
    const custName = targetCust?.name || '';
    const targetCustLiabilityCurrency = targetCust?.liabilityCurrency || getCustomerCurrencyLabel(customerId);

    // Invoices
    const customerInvs = invoices.filter(inv => inv.customerId === customerId || inv.supplierId === customerId || (custName && (inv.customerName === custName || inv.supplierName === custName)));
    customerInvs.forEach(inv => {
      const invItems = invoiceItems.filter(it => (inv.id && it.invoiceId ? it.invoiceId === inv.id : it.invoiceNumber === inv.invoiceNumber));
      const actualCost = getInvoiceActualCost(invItems, inv);

      const explicitType = inv.invoiceType || inv.templateType || inv.type || '';
      let invTypeTitle = 'فاتورة صيانة';
      let invLabel = 'فاتورة صيانة أجهزة فنية';
      const isPurchase = isPurchaseInvoice(inv);

      if (isPurchase) {
        invTypeTitle = 'فاتورة شراء';
        invLabel = inv.batchName ? `فاتورة شراء - دفعة تفكيك (${inv.batchName})` : 'فاتورة شراء قطع وملحقات';
      } else if (explicitType === 'sale_software') {
        invTypeTitle = 'فاتورة خدمات برمجية';
        invLabel = 'فاتورة مبيعات - خدمات برمجية';
      } else if (explicitType === 'sale_parts') {
        invTypeTitle = 'فاتورة بيع قطع غيار';
        invLabel = 'فاتورة مبيعات - بيع قطع غيار';
      } else if (explicitType === 'sale_maintenance') {
        invTypeTitle = 'فاتورة صيانة خارجية';
        invLabel = 'فاتورة مبيعات - صيانة خارجية';
      } else if (typeof explicitType === 'string' && explicitType.startsWith('sale_')) {
        invTypeTitle = `فاتورة مبيعات (${explicitType.replace('sale_', '')})`;
        invLabel = `فاتورة مبيعات - ${explicitType.replace('sale_', '')}`;
      } else if (inv.invoiceNumber && String(inv.invoiceNumber).startsWith('O-')) {
        invTypeTitle = 'فاتورة مبيعات أجهزة/قطع';
        invLabel = 'فاتورة مبيعات أجهزة وقطع غيار';
      } else {
        invTypeTitle = 'فاتورة صيانة';
        invLabel = 'فاتورة صيانة أجهزة فنية';
      }

      const itemNotes = invItems.map(i => {
        const nameStr = i.deviceName || i.deviceType || '';
        const brandStr = i.brand ? `- ${i.brand}` : '';
        return `${nameStr} ${brandStr}`.trim();
      }).filter(Boolean).join(' | ');

      let resolvedNotes = '';
      if (inv.notes && inv.notes.trim() && inv.notes.trim() !== 'لا يوجد' && inv.notes.trim() !== invLabel) {
        const cleanInvNote = inv.notes.replace(/^فاتورة شراء (قطع وملحقات من المورد|– دفعة تفكيك [^\)]+\)):?\s*/, '').trim();
        resolvedNotes = cleanInvNote || (itemNotes || 'لا يوجد');
      } else if (itemNotes) {
        resolvedNotes = itemNotes;
      } else {
        resolvedNotes = 'لا يوجد';
      }

      entries.push({
        id: `inv-${inv.id}`,
        date: parseDate(inv.createdAt) || new Date(),
        type: invTypeTitle,
        label: invLabel,
        reference: String(inv.invoiceNumber).replace(/#/g, ''),
        details: resolvedNotes,
        debit: isPurchase ? 0 : actualCost,
        credit: isPurchase ? actualCost : 0,
        currency: targetCustLiabilityCurrency
      });
    });

    // Receipts and Payments (filter out reversed)
    const customerTransactions = transactions.filter(tx => 
      (tx.customerId === customerId || tx.supplierId === customerId || (custName && (tx.customerName === custName || tx.supplierName === custName))) &&
      !tx.isReversed &&
      !tx.isReversal &&
      tx.status !== 'reversed' &&
      tx.status !== 'reversal'
    );
    customerTransactions.forEach(tx => {
      const txDate = parseTxDate(tx) || new Date();
      const liabilityAmount = (tx.liabilityAmount !== undefined && tx.liabilityAmount !== null && !isNaN(Number(tx.liabilityAmount)))
        ? Number(tx.liabilityAmount)
        : Math.abs(Number(tx.amount || 0));

      const rawAmount = Math.abs(Number(tx.amount || 0));
      const payCurr = tx.currency || tx.receiptCurrency || '';

      let currencyNote = '';
      if (payCurr && targetCustLiabilityCurrency && payCurr.toUpperCase() !== targetCustLiabilityCurrency.toUpperCase() && rawAmount > 0) {
        currencyNote = ` [المسدد: ${rawAmount.toLocaleString('en-US')} ${payCurr}]`;
      }

      const liveInvNum = resolveLiveInvoiceNumber(tx, invoices);
      const isLinkedToInvoice = !!liveInvNum;
      const dynamicStatement = resolveVoucherDynamicStatement(tx, invoices);
      const fullDetails = currencyNote ? `${dynamicStatement}${currencyNote}` : dynamicStatement;
      const refNumber = tx.voucherNumber ? String(tx.voucherNumber) : (liveInvNum || '0000');

      if (tx.type === 'receipt' || tx.type === 'invoice_payment') {
        entries.push({
          id: `tx-${tx.id}`,
          date: txDate,
          type: 'سند قبض',
          label: dynamicStatement,
          reference: refNumber,
          details: fullDetails,
          debit: 0,
          credit: liabilityAmount,
          currency: targetCustLiabilityCurrency
        });
      } else if (tx.type === 'payment') {
        entries.push({
          id: `tx-${tx.id}`,
          date: txDate,
          type: 'سند صرف',
          label: dynamicStatement,
          reference: refNumber,
          details: fullDetails,
          debit: liabilityAmount,
          credit: 0,
          currency: targetCustLiabilityCurrency
        });
      }
    });

    // Sort chronologically
    entries.sort((a, b) => a.date.getTime() - b.date.getTime());

    // Filter non-zero items
    const activeEntries = entries.filter(e => e.debit > 0.001 || e.credit > 0.001);

    // Compute balance
    let balance = 0;
    return activeEntries.map(entry => {
      balance += entry.debit - entry.credit;
      return {
        ...entry,
        runningBalance: balance
      };
    });
  };

  // CUSTOMER AUTOCOMPLETE SENSITIVITY
  const getCustomerSuggestions = () => {
    if (!customerSearchTerm.trim()) return [];
    if (customerSearchMode === 'name') {
      return customers.filter(c => 
        (c.name || '').toLowerCase().includes((customerSearchTerm || '').toLowerCase())
      ).slice(0, 8);
    } else {
      // Numbers search: check phone1, phone2, or customerNumber
      return customers.filter(c => 
        c.phone1?.includes(customerSearchTerm) || 
        c.phone2?.includes(customerSearchTerm) ||
        String(c.customerNumber || '').includes(customerSearchTerm)
      ).slice(0, 8);
    }
  };

  // Helper to normalize and match invoice numbers & names smartly
  const matchInvoice = (inv: any, term: string) => {
    const rawSearch = term.trim().toLowerCase();
    const cleanSearch = rawSearch.replace(/#/g, '').trim();
    if (!cleanSearch) return { matched: false, priority: 99 };

    const invNumStr = String(inv.invoiceNumber || '').trim();
    const cleanInvNum = invNumStr.replace(/#/g, '').trim().toLowerCase();
    const custName = String(inv.customerName || '').toLowerCase();

    // 1. Exact invoice number match (e.g. searching "1" matches invoice "1" or "#1")
    if (cleanInvNum === cleanSearch || invNumStr.toLowerCase() === rawSearch) {
      return { matched: true, priority: 1 };
    }

    // 2. Invoice number starts with search term (e.g. searching "1" matches "10", "12", "100")
    if (cleanInvNum.startsWith(cleanSearch)) {
      return { matched: true, priority: 2 };
    }

    // 3. Customer name exact or starts with
    if (custName.startsWith(rawSearch)) {
      return { matched: true, priority: 3 };
    }

    // 4. Customer name contains search term
    if (custName.includes(rawSearch)) {
      return { matched: true, priority: 4 };
    }

    // 5. Invoice number contains search term anywhere (e.g. searching "5" in "153")
    if (cleanInvNum.includes(cleanSearch)) {
      return { matched: true, priority: 5 };
    }

    return { matched: false, priority: 99 };
  };

  // INVOICE AUTOCOMPLETE SENSITIVITY
  const getInvoiceSuggestions = () => {
    if (!invoiceSearchTerm.trim()) return [];
    
    return invoices
      .map(inv => ({ inv, match: matchInvoice(inv, invoiceSearchTerm) }))
      .filter(item => item.match.matched)
      .sort((a, b) => {
        if (a.match.priority !== b.match.priority) {
          return a.match.priority - b.match.priority;
        }
        // If same priority, sort numerically by invoiceNumber if available
        const numA = Number(String(a.inv.invoiceNumber || '').replace(/\D/g, '')) || 0;
        const numB = Number(String(b.inv.invoiceNumber || '').replace(/\D/g, '')) || 0;
        return numA - numB;
      })
      .map(item => item.inv)
      .slice(0, 15);
  };

  // VOUCHER AUTOCOMPLETE SENSITIVITY
  const getVoucherSuggestions = () => {
    if (!voucherSearchTerm.trim()) return [];
    const search = voucherSearchTerm.trim().toLowerCase();
    const cleanSearch = search.replace(/#/g, '').trim();

    return transactions.filter(tx => {
      if (tx.type !== 'receipt' && tx.type !== 'payment') return false;
      const vNum = String(tx.voucherNumber || '').replace(/#/g, '').trim().toLowerCase();
      const cName = String(tx.customerName || '').toLowerCase();
      return vNum === cleanSearch || vNum.startsWith(cleanSearch) || vNum.includes(cleanSearch) || cName.includes(search);
    }).sort((a, b) => {
      const vA = String(a.voucherNumber || '').replace(/#/g, '').trim().toLowerCase();
      const vB = String(b.voucherNumber || '').replace(/#/g, '').trim().toLowerCase();
      if (vA === cleanSearch && vB !== cleanSearch) return -1;
      if (vB === cleanSearch && vA !== cleanSearch) return 1;
      if (vA.startsWith(cleanSearch) && !vB.startsWith(cleanSearch)) return -1;
      if (vB.startsWith(cleanSearch) && !vA.startsWith(cleanSearch)) return 1;
      return 0;
    }).slice(0, 15);
  };

  // REPORT AUTOCOMPLETE SENSITIVITY (Only technical maintenance invoices have reports)
  const getReportSuggestions = () => {
    if (!reportSearchTerm.trim()) return [];
    return invoices
      .filter(inv => !checkIsPurchase(inv) && !checkIsSale(inv) && !String(inv.invoiceNumber || '').startsWith('O-') && !String(inv.invoiceNumber || '').startsWith('PUR-') && !String(inv.invoiceNumber || '').startsWith('DIS-'))
      .map(inv => ({ inv, match: matchInvoice(inv, reportSearchTerm) }))
      .filter(item => item.match.matched)
      .sort((a, b) => {
        if (a.match.priority !== b.match.priority) {
          return a.match.priority - b.match.priority;
        }
        const numA = Number(String(a.inv.invoiceNumber || '').replace(/\D/g, '')) || 0;
        const numB = Number(String(b.inv.invoiceNumber || '').replace(/\D/g, '')) || 0;
        return numA - numB;
      })
      .map(item => item.inv)
      .slice(0, 15);
  };

  // EXECUTIONS
  const handleCustomerSearchExecute = (targetCust?: any) => {
    setShowCustomerDropdown(false);
    const resolvedCust = targetCust || getCustomerSuggestions()[0];
    if (resolvedCust) {
      setSelectedCustomer(resolvedCust);
      setCustomerSearchTerm(resolvedCust.name);
    } else {
      setSelectedCustomer(null);
    }
  };

  const handleInvoiceSearchExecute = (targetInv?: any) => {
    setShowInvoiceDropdown(false);
    // If user explicitly selected an invoice from dropdown, use it
    if (targetInv) {
      setSelectedInvoice(targetInv);
      setInvoiceSearchTerm(String(targetInv.invoiceNumber || ''));
      return;
    }

    const term = invoiceSearchTerm.trim();
    if (!term) {
      setSelectedInvoice(null);
      return;
    }

    const cleanTerm = term.replace(/#/g, '').trim().toLowerCase();

    // Check for exact invoice number match first
    const exactMatch = invoices.find(inv => {
      const invNum = String(inv.invoiceNumber || '').replace(/#/g, '').trim().toLowerCase();
      return invNum === cleanTerm;
    });

    if (exactMatch) {
      setSelectedInvoice(exactMatch);
      setInvoiceSearchTerm(String(exactMatch.invoiceNumber || ''));
      return;
    }

    // Otherwise fallback to the top prioritized suggestion
    const suggestions = getInvoiceSuggestions();
    const resolvedInv = suggestions[0];
    if (resolvedInv) {
      setSelectedInvoice(resolvedInv);
      setInvoiceSearchTerm(String(resolvedInv.invoiceNumber || ''));
    } else {
      setSelectedInvoice(null);
    }
  };

  const handleReportSearchExecute = (targetInv?: any) => {
    setShowReportDropdown(false);
    if (targetInv) {
      setSelectedReportInvoice(targetInv);
      setReportSearchTerm(String(targetInv.invoiceNumber || ''));
      return;
    }

    const term = reportSearchTerm.trim();
    if (!term) {
      setSelectedReportInvoice(null);
      return;
    }

    const cleanTerm = term.replace(/#/g, '').trim().toLowerCase();
    const exactMatch = invoices.find(inv => {
      const invNum = String(inv.invoiceNumber || '').replace(/#/g, '').trim().toLowerCase();
      return invNum === cleanTerm;
    });

    if (exactMatch) {
      setSelectedReportInvoice(exactMatch);
      setReportSearchTerm(String(exactMatch.invoiceNumber || ''));
      return;
    }

    const suggestions = getReportSuggestions();
    const resolvedInv = suggestions[0];
    if (resolvedInv) {
      setSelectedReportInvoice(resolvedInv);
      setReportSearchTerm(String(resolvedInv.invoiceNumber || ''));
    } else {
      setSelectedReportInvoice(null);
    }
  };

  const handleVoucherSearchExecute = (targetTx?: any) => {
    setShowVoucherDropdown(false);
    const resolvedTx = targetTx || getVoucherSuggestions()[0];
    if (resolvedTx) {
      setSelectedVoucher(resolvedTx);
      setVoucherSearchTerm(String(resolvedTx.voucherNumber || ''));
    } else {
      setSelectedVoucher(null);
    }
  };

  // Clear states when selecting another tab
  const handleTabChange = (tab: 'customer' | 'invoice' | 'voucher' | 'report') => {
    setActiveTab(tab);
    // Reset selections and inputs
    setCustomerSearchTerm('');
    setSelectedCustomer(null);
    setInvoiceSearchTerm('');
    setSelectedInvoice(null);
    setVoucherSearchTerm('');
    setSelectedVoucher(null);
  };

  // Invoice Items details helper
  const getInvoiceItemsList = (invNo: any, invId?: string, custId?: string) => {
    const cleanInvNo = String(invNo || '').replace(/#/g, '').trim();
    const cleanInvId = String(invId || '').trim();
    const cleanCustId = String(custId || '').trim();

    return invoiceItems.filter(item => {
      const itemInvNo = String(item.invoiceNumber || '').replace(/#/g, '').trim();
      const itemInvId = String(item.invoiceId || '').trim();
      const itemCustId = String(item.customerId || '').trim();

      // Guard against customer mismatch
      if (cleanCustId && itemCustId && itemCustId !== cleanCustId) {
        return false;
      }

      // If both item and invoice have an ID: strict ID equality
      if (cleanInvId && itemInvId) {
        return cleanInvId === itemInvId;
      }

      // If invoice has an ID and item has an ID that belongs to someone else, reject
      if (cleanInvId && itemInvId && itemInvId !== cleanInvId) {
        return false;
      }

      // Fallback for legacy records without invoiceId
      return (cleanInvNo && itemInvNo === cleanInvNo) || (cleanInvId && itemInvId === cleanInvId);
    });
  };

  const handleViewReport = (entry: any) => {
    if (entry.id.startsWith('inv-')) {
      const invId = entry.id.substring(4);
      const inv = invoices.find(i => i.id === invId);
      if (inv) {
        handleViewInvoiceDetails(inv);
      }
    } else if (entry.id.startsWith('tx-')) {
      const txId = entry.id.substring(3);
      const tx = transactions.find(t => t.id === txId);
      if (tx) {
        const cust = customers.find(c => c.id === tx.customerId);
        setPreviewData({
          type: 'voucher',
          data: {
            voucher: {
               ...tx,
               customerPhone: cust?.phone1 || tx.customerPhone || '',
               type: voucherPrintTemplate
            },
            templateType: voucherPrintTemplate
          }
        });
      }
    }
  };

  const handleViewComprehensiveReport = (customer: any) => {
    const entries = getStatementEntries(customer.id!);
    
    // Enrich entries with device names if it's an invoice
    const enrichedEntries = entries.map(entry => {
      if (entry.id.startsWith('inv-')) {
        const invId = entry.id.substring(4);
        const inv = invoices.find(i => i.id === invId);
        const items = getInvoiceItemsList(entry.reference, invId, inv?.customerId || customer.id);
        const deviceList = items.map(it => it.deviceName || 'جهاز تقني').join(' + ');
        const typeTitle = entry.type || 'فاتورة';
        const labelStr = deviceList ? `${typeTitle}: ${deviceList}` : (entry.details || typeTitle);
        return {
          ...entry,
          label: labelStr,
          formattedDate: formatDate(entry.date)
        };
      }
      return {
        ...entry,
        label: entry.details,
        formattedDate: formatDate(entry.date)
      };
    });

    setPreviewData({
      type: 'statement',
      data: {
        statement: {
          id: customer.id,
          customerName: customer.name,
          customerNumber: customer.customerNumber,
          customerPhone: customer.phone1,
          currency: getCustomerCurrencyLabel(customer.id!),
          liabilityCurrency: customer.liabilityCurrency || 'USD',
          entries: enrichedEntries
        }
      }
    });
  };

  const handleViewInvoiceDetails = (inv: any, tmpl?: string) => {
    const cust = customers.find(c => c.id === inv.customerId);
    let resolvedTmpl = tmpl;
    const isPur = isPurchaseInvoice(inv) || checkIsPurchase(inv);
    const isSale = isSaleInvoice(inv) || checkIsSale(inv);

    if (isPur) {
      resolvedTmpl = 'purchase';
    } else if (isSale) {
      resolvedTmpl = inv.invoiceType || inv.templateType || 'sale_parts';
    } else if (!resolvedTmpl || resolvedTmpl === 'entry' || resolvedTmpl === 'exit' || resolvedTmpl === 'inspection') {
      resolvedTmpl = resolvedTmpl || 'entry';
    }

    setPreviewData({
      type: 'invoice',
      data: {
        invoice: {
          ...inv,
          customerPhone: cust?.phone1 || inv.customerPhone || ''
        },
        items: getInvoiceItemsList(inv.invoiceNumber, inv.id, inv.customerId),
        templateType: resolvedTmpl
      }
    });
  };

  const handleViewVoucherDetails = (tx: any, tmpl?: string) => {
    const cust = customers.find(c => c.id === tx.customerId);
    setPreviewData({
      type: 'voucher',
      data: {
        voucher: {
          ...tx,
          customerPhone: cust?.phone1 || tx.customerPhone || '',
          type: tmpl === 'receipt' ? 'receipt' : tmpl === 'payment' ? 'payment' : tx.type
        },
        templateType: tmpl
      }
    });
  };

  const getStatusText = (status: string) => {
    switch(status) {
      case '10':
      case 'new': return 'دخول جديد';
      case '20':
      case 'inspected':
      case 'testing': return 'قيد الفحص';
      case '21': return 'فحص مرحلي 1 (المهندس)';
      case '22': return 'فحص مرحلي 2 (المشرف)';
      case '30':
      case 'awaiting_approval': return 'إنتظار موافقة العميل';
      case 'approved': return 'تمت موافقة العميل';
      case '35':
      case 'awaiting_parts': return 'انتظار قطع الغيار';
      case 'parts_available': return 'تم توفير قطع الغيار';
      case 'parts_not_available': return 'لم تتوفر قطع الغيار';
      case '40':
      case 'repairing': return 'قيد الصيانة';
      case '50':
      case 'ready':
      case 'intact':
      case 'unrepairable':
      case 'refused': return 'جاهز للتسليم';
      case '60':
      case 'delivered': return 'تم التسليم والمغادرة';
      case '70': return 'إلغاء وسحب الجهاز';
      default: return 'غير محدد';
    }
  };

  const getStatusStyle = (status: string) => {
    switch(status) {
      case '10':
      case 'new': return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
      case '20':
      case 'inspected':
      case 'testing': return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case '21': return 'bg-amber-600/15 text-amber-500 border-amber-500/20';
      case '22': return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case '30':
      case 'awaiting_approval': return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
      case 'approved': return 'bg-teal-500/10 text-teal-400 border-teal-500/20';
      case '35':
      case 'awaiting_parts': return 'bg-orange-500/10 text-orange-400 border-orange-500/20';
      case 'parts_available': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'parts_not_available': return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
      case '40':
      case 'repairing': return 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20';
      case '50':
      case 'ready':
      case 'intact':
      case 'unrepairable':
      case 'refused': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case '60':
      case 'delivered': return 'bg-purple-500/10 text-purple-400 border-purple-500/20';
      default: return 'bg-gray-500/10 text-gray-400 border-white/5';
    }
  };

  return (
    <div className="w-full space-y-5 pb-20 text-right px-1 pt-4" dir="rtl">

      {/* Top Controls / Tabs Buttons */}
      <div className="grid grid-cols-4 gap-1 sm:gap-2 bg-[#141414] p-1.5 rounded-2xl border border-white/5">
        <button
          onClick={() => handleTabChange('customer')}
          className={`py-3 px-1 sm:px-4 rounded-xl flex items-center justify-center gap-1.5 font-bold text-[11px] sm:text-xs font-cairo transition-all ${
            activeTab === 'customer' 
              ? 'bg-orange-600 text-white shadow-lg shadow-orange-600/10' 
              : 'hover:bg-white/5 text-gray-400 hover:text-white'
          }`}
        >
          <Users size={15} />
          <span>عميل</span>
        </button>

        <button
          onClick={() => handleTabChange('invoice')}
          className={`py-3 px-1 sm:px-4 rounded-xl flex items-center justify-center gap-1.5 font-bold text-[11px] sm:text-xs font-cairo transition-all ${
            activeTab === 'invoice' 
              ? 'bg-orange-600 text-white shadow-lg shadow-orange-600/10' 
              : 'hover:bg-white/5 text-gray-400 hover:text-white'
          }`}
        >
          <FileText size={15} />
          <span>فاتورة</span>
        </button>

        <button
          onClick={() => handleTabChange('voucher')}
          className={`py-3 px-1 sm:px-4 rounded-xl flex items-center justify-center gap-1.5 font-bold text-[11px] sm:text-xs font-cairo transition-all ${
            activeTab === 'voucher' 
              ? 'bg-orange-600 text-white shadow-lg shadow-orange-600/10' 
              : 'hover:bg-white/5 text-gray-400 hover:text-white'
          }`}
        >
          <DollarSign size={15} />
          <span>سند مالي</span>
        </button>

        <button
          onClick={() => handleTabChange('report')}
          className={`py-3 px-1 sm:px-4 rounded-xl flex items-center justify-center gap-1.5 font-bold text-[11px] sm:text-xs font-cairo transition-all ${
            activeTab === 'report' 
              ? 'bg-orange-600 text-white shadow-lg shadow-orange-600/10' 
              : 'hover:bg-white/5 text-gray-400 hover:text-white'
          }`}
        >
          <BarChart3 size={15} />
          <span>تقرير</span>
        </button>
      </div>

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3">
          <Loader2 className="animate-spin text-orange-500" size={36} />
          <p className="text-gray-500 font-bold text-xs font-cairo">جاري تحميل السجلات والربط المتزامن...</p>
        </div>
      ) : (
        <div className="space-y-6">

          {/* TAB 1: CUSTOMER SEARCH */}
          {activeTab === 'customer' && (
            <div className="space-y-4">
              <div className="bg-[#111111] border border-white/5 p-5 rounded-2xl space-y-4 shadow-xl">
                
                {/* Mode Selector (Row 1) */}
                <div className="flex items-center gap-6 border-b border-white/5 pb-3">
                  <span className="text-xs font-bold text-gray-400 font-cairo font-mono">طريقة البحث:</span>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                      <input 
                        type="radio" 
                        name="customerMode" 
                        checked={customerSearchMode === 'name'} 
                        onChange={() => {
                          setCustomerSearchMode('name');
                          setCustomerSearchTerm('');
                          setSelectedCustomer(null);
                        }}
                        className="accent-orange-600 w-4 h-4"
                      />
                      <span className={customerSearchMode === 'name' ? 'text-white' : 'text-gray-500'}>بحث بالاسم</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                      <input 
                        type="radio" 
                        name="customerMode" 
                        checked={customerSearchMode === 'phone'} 
                        onChange={() => {
                          setCustomerSearchMode('phone');
                          setCustomerSearchTerm('');
                          setSelectedCustomer(null);
                        }}
                        className="accent-orange-600 w-4 h-4"
                      />
                      <span className={customerSearchMode === 'phone' ? 'text-white' : 'text-gray-500'}>بحث بالرقم</span>
                    </label>
                  </div>
                </div>

                {/* Input Area (Row 2) */}
                <div className="relative">
                  <div className="relative w-full">
                    <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                    <input 
                      type="text" 
                      inputMode={customerSearchMode === 'phone' ? 'numeric' : 'text'}
                      pattern={customerSearchMode === 'phone' ? '[0-9]*' : undefined}
                      placeholder={customerSearchMode === 'name' ? 'أدخل اسم العميل للبحث (مثال: أحمد)' : 'أدخل رقم هاتف أو كود العميل'}
                      value={customerSearchTerm}
                      onChange={(e) => {
                        let val = e.target.value;
                        if (customerSearchMode === 'phone') {
                          val = val.replace(/[^0-9]/g, ''); // Accept numbers only
                        }
                        setCustomerSearchTerm(val);
                        setShowCustomerDropdown(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleCustomerSearchExecute();
                        }
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-2xl pr-12 pl-12 py-3 focus:border-orange-500 outline-none transition-all text-xs font-bold text-white font-cairo"
                    />

                    {/* Compact Search Button at the left end ("النهاية") */}
                    <button
                      onClick={() => handleCustomerSearchExecute()}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-orange-600 hover:bg-orange-500 text-white rounded-xl flex items-center justify-center transition-all active:scale-95 animate-pulse-subtle"
                      title="إجراء البحث"
                    >
                      <Search size={14} />
                    </button>

                    {/* Dropdown suggestions */}
                    {showCustomerDropdown && getCustomerSuggestions().length > 0 && (
                      <div className="absolute top-14 right-0 left-0 bg-[#161616] border border-white/10 rounded-2xl shadow-2xl z-50 divide-y divide-white/5 max-h-60 overflow-y-auto">
                        {getCustomerSuggestions().map((cust, idx) => (
                          <button
                            key={cust.id ? `sug-cust-${cust.id}-${idx}` : `sug-cust-idx-${idx}`}
                            onClick={() => {
                              handleCustomerSearchExecute(cust);
                            }}
                            className="w-full text-right px-4 py-3 hover:bg-orange-600/10 transition-colors flex items-center justify-between text-xs"
                          >
                            <span className="font-bold text-white font-cairo">{cust.name}</span>
                            <div className="flex items-center gap-3 font-mono text-gray-500">
                              <span>{cust.phone1}</span>
                              <span className="bg-white/5 px-2 py-0.5 rounded text-[10px]">#{cust.customerNumber}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

              </div>

              {/* Display Customer Ledger Account Statement */}
              {selectedCustomer ? (
                <div className="space-y-4">
                  {/* Customer Intro Card */}
                  <div className="bg-[#111111] border-l-4 border-orange-500 p-5 rounded-2xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div className="space-y-1">
                      <span className="text-[10px] text-gray-500 font-bold font-cairo font-mono block">العميل المحدد كود: #{selectedCustomer.customerNumber}</span>
                      <div className="flex items-center gap-3">
                        <h2 className="text-lg font-black text-white font-cairo">{selectedCustomer.name}</h2>
                        <button
                          onClick={() => handleViewComprehensiveReport(selectedCustomer)}
                          className="p-2 bg-orange-600/20 text-orange-400 hover:bg-orange-600 hover:text-white rounded-xl transition-all"
                          title="توليد كشف حساب شامل موحد"
                        >
                          <FileText size={18} />
                        </button>
                      </div>
                      {selectedCustomer.companyName && (
                        <p className="text-xs text-gray-400 font-bold font-cairo">الجهة: {selectedCustomer.companyName}</p>
                      )}
                      <p className="text-xs text-gray-400 font-mono mt-0.5">الهاتف: {selectedCustomer.phone1} {selectedCustomer.phone2 ? `| ${selectedCustomer.phone2}` : ''}</p>
                    </div>

                    {/* Net balance display block */}
                    {(() => {
                      const totalCost = getCustomerTotalCost(selectedCustomer.id!);
                      const totalPaid = getCustomerTotalPaid(selectedCustomer.id!);
                      const diff = totalPaid - totalCost;
                      const isCreditor = diff > 0.01;
                      const isDebtor = diff < -0.01;
                      const arCurrency = getCustomerCurrencyLabel(selectedCustomer.id!);

                      return (
                        <div className="p-4 bg-white/5 border border-white/5 rounded-2xl text-center md:text-left min-w-[200px]">
                          <span className="text-[9px] text-gray-500 font-bold font-cairo block uppercase">الرصيد الصافي الجاري</span>
                          <span className={`text-xl font-black font-mono tracking-tight block my-0.5 ${isCreditor ? 'text-emerald-400' : isDebtor ? 'text-rose-500' : 'text-gray-400'}`}>
                            {Math.abs(diff).toLocaleString('en-US')} <span className="text-xs font-sans">{arCurrency}</span>
                          </span>
                          <span className="text-[10px] text-gray-400 font-bold font-cairo">
                            {isCreditor ? 'دائن (له مبالغ في الخزينة)' : isDebtor ? 'مدين (متبقي مستحقات صيانة)' : 'متزن دفترياً'}
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Operational Ledger Table */}
                  <div className="bg-[#111111] border border-white/5 rounded-2xl overflow-hidden shadow-xl">
                    <div className="p-4 border-b border-white/5 bg-white/[0.02] flex items-center justify-between">
                      <h3 className="text-xs font-black text-white font-cairo">جميع الحركات والقيود المالية للعميل</h3>
                      <button
                        onClick={() => handleViewComprehensiveReport(selectedCustomer)}
                        className="flex items-center gap-2 px-3 py-1.5 bg-orange-600/10 hover:bg-orange-600 text-orange-500 hover:text-white border border-orange-500/20 rounded-xl transition-all font-bold text-[10px] font-cairo"
                        title="استخراج كشف حركات شامل وملخص مالي"
                      >
                        <FileText size={14} />
                        <span>كشف شامل (فاتورة خروج + ملخص)</span>
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-right border-collapse text-xs select-none">
                        <thead>
                          <tr className="bg-white/5 border-b border-white/10 text-gray-400 uppercase">
                            <th className="px-4 py-3 font-bold text-center w-12">مـ</th>
                            <th className="px-4 py-3 font-bold">نوع الحركة</th>
                            <th className="px-4 py-3 font-bold text-center">رقم المرجع</th>
                            <th className="px-4 py-3 font-bold text-center">تاريخ ووقت القيد</th>
                            <th className="px-4 py-3 font-bold">البيان والتفاصيل</th>
                            <th className="px-4 py-3 text-rose-400 text-center bg-rose-500/5">المستحق (مدين)</th>
                            <th className="px-4 py-3 text-emerald-400 text-center bg-emerald-500/5">المقبوض (دائن)</th>
                            <th className="px-4 py-3 text-center font-bold">الرصيد الجاري</th>
                            <th className="px-4 py-3 text-center font-bold">إجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 text-slate-300">
                          {(() => {
                            const allEntries = getStatementEntries(selectedCustomer.id!);
                            const totalPages = Math.max(1, Math.ceil(allEntries.length / itemsPerPage));
                            const safeCurrentPage = Math.min(ledgerPage, totalPages);
                            const currentEntries = allEntries.slice((safeCurrentPage - 1) * itemsPerPage, safeCurrentPage * itemsPerPage);

                            if (allEntries.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={9} className="px-4 py-12 text-center text-gray-500 font-bold font-cairo">
                                    لا توجد قيود أو فواتير صيانة مفعّلة في الحساب المالي للعميل حالياً.
                                  </td>
                                </tr>
                              );
                            }

                            return (
                              <>
                                {currentEntries.map((entry, index) => {
                                  const arCurrency = getCustomerCurrencyLabel(selectedCustomer.id!);
                                  const globalIndex = ((safeCurrentPage - 1) * itemsPerPage) + index + 1;
                                  return (
                                    <tr key={entry.id ? `lead-entry-${entry.id}-${index}` : `lead-entry-idx-${index}`} className="hover:bg-white/[0.02] transition-colors whitespace-nowrap">
                                      <td className="px-4 py-3.5 text-center font-mono font-bold text-gray-500">{globalIndex}</td>
                                      <td className="px-4 py-3.5 font-bold font-cairo text-white">{entry.type}</td>
                                      <td className="px-4 py-3.5 text-center font-mono font-bold text-amber-500">{entry.reference}</td>
                                      <td className="px-4 py-3.5 text-center font-mono text-gray-400">
                                        {formatDate(entry.date)} {formatTime(entry.date)}
                                      </td>
                                      <td className="px-4 py-3.5 font-cairo text-slate-200 min-w-[350px] overflow-hidden text-ellipsis whitespace-nowrap">
                                        <span className="font-bold">{entry.details}</span>
                                      </td>
                                      <td className="px-4 py-3.5 text-center font-mono font-bold text-rose-500 bg-rose-500/5">
                                        {entry.debit > 0 ? entry.debit.toFixed(2) : '---'}
                                      </td>
                                      <td className="px-4 py-3.5 text-center font-mono font-bold text-emerald-400 bg-emerald-500/5">
                                        {entry.credit > 0 ? entry.credit.toFixed(2) : '---'}
                                      </td>
                                      <td className="px-4 py-3.5 text-center font-mono font-extrabold text-white">
                                        {entry.runningBalance.toFixed(2)} <span className="text-[10px] text-gray-500 font-sans">{arCurrency}</span>
                                      </td>
                                      <td className="px-4 py-3.5 text-center">
                                        <button 
                                          onClick={() => handleViewReport(entry)}
                                          className="bg-emerald-600/20 text-emerald-500 hover:bg-emerald-600 hover:text-white px-3 py-1.5 flex items-center justify-center rounded-xl transition-all w-full"
                                          title="عرض المستند والطباعة"
                                        >
                                          <FileText size={16} />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                                {totalPages > 1 && (
                                  <tr>
                                    <td colSpan={9} className="px-4 py-4 bg-black/20">
                                      <div className="flex items-center justify-between" dir="rtl">
                                        <div className="flex items-center gap-2">
                                          <button
                                            onClick={() => setLedgerPage(prev => Math.max(1, prev - 1))}
                                            disabled={safeCurrentPage === 1}
                                            className="p-2 bg-white/5 hover:bg-white/10 rounded-xl disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                          >
                                            <ChevronLeft className="rotate-180" size={18} />
                                          </button>
                                          <div className="flex items-center gap-1">
                                            {[...Array(totalPages)].map((_, i) => (
                                              <button
                                                key={i}
                                                onClick={() => setLedgerPage(i + 1)}
                                                className={`w-8 h-8 rounded-xl text-xs font-bold transition-all ${
                                                  safeCurrentPage === i + 1
                                                    ? 'bg-orange-600 text-white'
                                                    : 'bg-white/5 text-gray-400 hover:bg-white/10'
                                                }`}
                                              >
                                                {i + 1}
                                              </button>
                                            ))}
                                          </div>
                                          <button
                                            onClick={() => setLedgerPage(prev => Math.min(totalPages, prev + 1))}
                                            disabled={safeCurrentPage === totalPages}
                                            className="p-2 bg-white/5 hover:bg-white/10 rounded-xl disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                          >
                                            <ChevronLeft size={18} />
                                          </button>
                                        </div>
                                        <div className="text-[10px] text-gray-500 font-bold font-cairo">
                                          عرض {((safeCurrentPage - 1) * itemsPerPage) + 1} إلى {Math.min(safeCurrentPage * itemsPerPage, allEntries.length)} من أصل {allEntries.length} حركة
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </>
                            );
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-20 text-gray-600 bg-[#111111] rounded-2xl border border-dashed border-white/5 space-y-3">
                  <User size={48} className="mx-auto text-gray-800" />
                  <p className="font-cairo text-sm font-bold">بإمكانك البحث واختيار عميل من الخيارات لعرض كشف الحساب المتكامل فوراً</p>
                </div>
              )}

            </div>
          )}

          {/* TAB 2: INVOICE SEARCH */}
          {activeTab === 'invoice' && (
            <div className="space-y-4">
              <div className="bg-[#111111] border border-white/5 p-5 rounded-2xl shadow-xl space-y-4">
                

                <div className="relative">
                  <div className="relative w-full">
                    <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                    <input 
                      type="text" 
                      placeholder="أدخل رقم الفاتورة أو اسم صاحب الفاتورة للبحث"
                      value={invoiceSearchTerm}
                      onChange={(e) => {
                        setInvoiceSearchTerm(e.target.value);
                        setShowInvoiceDropdown(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleInvoiceSearchExecute();
                        }
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-2xl pr-12 pl-12 py-3 focus:border-orange-500 outline-none transition-all text-xs font-bold text-white font-cairo"
                    />

                    {/* Compact Search Button at the left end ("النهاية") */}
                    <button
                      onClick={() => handleInvoiceSearchExecute()}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-orange-600 hover:bg-orange-500 text-white rounded-xl flex items-center justify-center transition-all active:scale-95 animate-pulse-subtle"
                      title="إجراء البحث"
                    >
                      <Search size={14} />
                    </button>

                    {/* Suggestions list */}
                    {showInvoiceDropdown && getInvoiceSuggestions().length > 0 && (
                      <div className="absolute top-14 right-0 left-0 bg-[#161616] border border-white/10 rounded-2xl shadow-2xl z-50 divide-y divide-white/5 max-h-60 overflow-y-auto">
                        {getInvoiceSuggestions().map((inv, idx) => (
                          <button
                            key={inv.id ? `sug-inv-${inv.id}-${idx}` : `sug-inv-idx-${idx}`}
                            onClick={() => {
                              handleInvoiceSearchExecute(inv);
                            }}
                            className="w-full text-right px-4 py-3 hover:bg-orange-600/10 transition-colors flex items-center justify-between text-xs"
                          >
                            <div className="flex flex-col">
                              <span className="font-bold text-white font-cairo">
                                {isPurchaseInvoice(inv) || checkIsPurchase(inv) ? 'فاتورة مشتريات' : (isSaleInvoice(inv) || checkIsSale(inv) ? 'فاتورة خدمات أخرى' : 'فاتورة رقم')}: {inv.invoiceNumber}
                              </span>
                              <span className="text-[10px] text-gray-500 font-bold font-cairo">
                                {isPurchaseInvoice(inv) || checkIsPurchase(inv) ? 'المورد' : 'العميل'}: {inv.supplierName || inv.customerName}
                              </span>
                            </div>
                            <div className="font-mono text-amber-500 font-bold">
                              {inv.totalCost} {inv.currency}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Display Selected Invoice Details */}
              {selectedInvoice ? (
                <div className="bg-[#111111] p-6 rounded-2xl border border-white/5 shadow-2xl space-y-6">
                  {/* Invoice Meta header */}
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-white/5 pb-5">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="bg-orange-600/15 border border-orange-500/20 text-orange-400 font-mono font-bold text-xs px-2.5 py-0.5 rounded-lg">
                          {isPurchaseInvoice(selectedInvoice) || checkIsPurchase(selectedInvoice) 
                            ? 'فاتورة مشتريات' 
                            : (selectedInvoice.invoiceType === 'sale_software' 
                                ? 'فاتورة خدمات برمجية' 
                                : (selectedInvoice.invoiceType === 'sale_maintenance' 
                                    ? 'فاتورة صيانة خارجية' 
                                    : (selectedInvoice.invoiceType === 'sale_parts' 
                                        ? 'فاتورة بيع قطع غيار' 
                                        : (isSaleInvoice(selectedInvoice) || checkIsSale(selectedInvoice) 
                                            ? 'فاتورة خدمات أخرى' 
                                            : 'فاتورة صيانة'))))} #{selectedInvoice.invoiceNumber}
                        </span>
                        <span className="text-xs text-gray-500 font-bold">
                          {parseDate(selectedInvoice.createdAt) ? parseDate(selectedInvoice.createdAt)!.toLocaleDateString('ar-YE') : '---'}
                        </span>
                      </div>
                      <h2 className="text-base font-black text-white font-cairo mt-1.5 flex items-center gap-2">
                        <User size={16} className="text-gray-500" />
                        <span>{isPurchaseInvoice(selectedInvoice) || checkIsPurchase(selectedInvoice) ? 'المورد: ' : 'العميل: '}{selectedInvoice.supplierName || selectedInvoice.customerName}</span>
                      </h2>
                    </div>

                    <div className="flex gap-4 flex-wrap">
                      <div className="text-center px-4 py-2 bg-white/[0.02] border border-white/5 rounded-xl min-w-[100px]">
                        <span className="text-[9px] text-gray-500 font-bold block">إجمالي الفاتورة</span>
                        <span className="font-mono font-bold text-base text-amber-500">{selectedInvoice.totalCost} {selectedInvoice.currency}</span>
                      </div>
                      {Number(selectedInvoice.discount || selectedInvoice.discountAmount || 0) > 0 && (
                        <div className="text-center px-4 py-2 bg-rose-500/[0.05] border border-rose-500/20 rounded-xl min-w-[100px]">
                          <span className="text-[9px] text-rose-400 font-bold block">مبلغ الخصم</span>
                          <span className="font-mono font-bold text-base text-rose-400">
                            {Number(selectedInvoice.discount || selectedInvoice.discountAmount || 0)} {selectedInvoice.currency}
                          </span>
                        </div>
                      )}
                      <div className="text-center px-4 py-2 bg-white/[0.02] border border-white/5 rounded-xl min-w-[100px]">
                        <span className="text-[9px] text-gray-500 font-bold block">المدفوع</span>
                        <span className="font-mono font-bold text-base text-emerald-400">{selectedInvoice.amountPaid} {selectedInvoice.currency}</span>
                      </div>
                      <div className="text-center px-4 py-2 bg-white/[0.02] border border-white/5 rounded-xl min-w-[100px]">
                        <span className="text-[9px] text-gray-500 font-bold block">المتبقي</span>
                        <span className="font-mono font-black text-base text-rose-500">
                          {Math.max(0, Number(selectedInvoice.totalCost) - Number(selectedInvoice.amountPaid || 0)).toFixed(2)} {selectedInvoice.currency}
                        </span>
                      </div>
                      <button 
                        onClick={() => {
                          const isPur = isPurchaseInvoice(selectedInvoice) || checkIsPurchase(selectedInvoice);
                          const isSale = isSaleInvoice(selectedInvoice) || checkIsSale(selectedInvoice);
                          const tmpl = isPur 
                            ? 'purchase' 
                            : (isSale 
                                ? (selectedInvoice.invoiceType || 'sale_parts') 
                                : invoicePrintTemplate);
                          handleViewInvoiceDetails(selectedInvoice, tmpl);
                        }}
                        className="flex flex-col items-center justify-center px-4 py-2 bg-emerald-600/10 hover:bg-emerald-600 text-emerald-500 hover:text-white border border-emerald-500/20 rounded-xl min-w-[100px] transition-all cursor-pointer"
                        title="عرض الفاتورة للطباعة"
                      >
                        <Printer size={16} className="mb-1" />
                        <span className="text-[10px] font-bold block font-cairo">عرض الفاتورة</span>
                      </button>
                    </div>
                  </div>

                  {/* Mode Selector for Invoice (only for maintenance invoices) */}
                  {!isPurchaseInvoice(selectedInvoice) && !checkIsPurchase(selectedInvoice) && !isSaleInvoice(selectedInvoice) && !checkIsSale(selectedInvoice) && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-white/[0.02] border border-white/5 rounded-2xl p-4">
                      <span className="text-xs font-bold text-gray-400 font-cairo">المستند المطلوب عرضه وطباعته:</span>
                      <div className="flex items-center gap-6">
                        <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                          <input 
                            type="radio" 
                            name="searchInvoiceTemplate" 
                            checked={invoicePrintTemplate === 'entry'} 
                            onChange={() => setInvoicePrintTemplate('entry')}
                            className="accent-orange-600 w-4 h-4"
                          />
                          <span className={invoicePrintTemplate === 'entry' ? 'text-white' : 'text-gray-500'}>فاتورة دخول</span>
                        </label>

                        <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                          <input 
                            type="radio" 
                            name="searchInvoiceTemplate" 
                            checked={invoicePrintTemplate === 'exit'} 
                            onChange={() => setInvoicePrintTemplate('exit')}
                            className="accent-orange-600 w-4 h-4"
                          />
                          <span className={invoicePrintTemplate === 'exit' ? 'text-white' : 'text-gray-500'}>فاتورة خروج</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* List of items on this invoice */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-black text-white font-cairo">
                      {isPurchaseInvoice(selectedInvoice) || checkIsPurchase(selectedInvoice) 
                        ? `الأصناف والمواد المشتراة (${getInvoiceItemsList(selectedInvoice.invoiceNumber, selectedInvoice.id, selectedInvoice.customerId).length}):` 
                        : (isSaleInvoice(selectedInvoice) || checkIsSale(selectedInvoice) 
                            ? `الأصناف والخدمات المباعة (${getInvoiceItemsList(selectedInvoice.invoiceNumber, selectedInvoice.id, selectedInvoice.customerId).length}):`
                            : `تفاصيل الأجهزة المدرجة في الفاتورة (${getInvoiceItemsList(selectedInvoice.invoiceNumber, selectedInvoice.id, selectedInvoice.customerId).length}):`
                          )}
                    </h3>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {getInvoiceItemsList(selectedInvoice.invoiceNumber, selectedInvoice.id, selectedInvoice.customerId).map((item, idx) => (
                        <div key={item.id ? `sug-it-${item.id}-${idx}` : `sug-it-idx-${idx}`} className="bg-black/30 p-4 border border-white/5 rounded-2xl space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-white font-cairo">
                              {item.deviceName || item.name || (isPurchaseInvoice(selectedInvoice) ? 'صنف مشتريات' : 'جهاز تقني')}
                            </span>
                            {!isPurchaseInvoice(selectedInvoice) && !checkIsPurchase(selectedInvoice) && !isSaleInvoice(selectedInvoice) && !checkIsSale(selectedInvoice) && (
                              <span className={`px-2.5 py-0.5 rounded-full border text-[9px] font-bold ${getStatusStyle(item.status)}`}>
                                {getStatusText(item.status)}
                              </span>
                            )}
                            {(isPurchaseInvoice(selectedInvoice) || checkIsPurchase(selectedInvoice)) && (
                              <span className="px-2.5 py-0.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-400 text-[9px] font-bold">
                                تم التوريد للمخزن
                              </span>
                            )}
                            {(isSaleInvoice(selectedInvoice) || checkIsSale(selectedInvoice)) && (
                              <span className="px-2.5 py-0.5 rounded-full border border-cyan-500/20 bg-cyan-500/10 text-cyan-400 text-[9px] font-bold">
                                مباع
                              </span>
                            )}
                          </div>

                          {isPurchaseInvoice(selectedInvoice) || checkIsPurchase(selectedInvoice) ? (
                            <div className="grid grid-cols-2 gap-2 text-[10px] text-gray-400 font-bold font-cairo">
                              <div>الصنف: <span className="text-slate-200">{item.deviceName || item.deviceType}</span></div>
                              <div>الكمية: <span className="text-slate-200">{item.quantity}</span></div>
                              {item.unitCost && <div>سعر الوحدة: <span className="text-slate-200">{item.unitCost} {selectedInvoice.currency}</span></div>}
                              {item.deviceNotes && <div className="col-span-2 text-gray-300">ملاحظات: <span>{item.deviceNotes}</span></div>}
                            </div>
                          ) : (isSaleInvoice(selectedInvoice) || checkIsSale(selectedInvoice)) ? (
                            <div className="grid grid-cols-2 gap-2 text-[10px] text-gray-400 font-bold font-cairo">
                              <div>البيان / الصنف: <span className="text-slate-200">{item.deviceName || item.deviceType}</span></div>
                              <div>الكمية: <span className="text-slate-200">{item.quantity}</span></div>
                              {item.deviceNotes && <div className="col-span-2 text-gray-300">ملاحظات: <span>{item.deviceNotes}</span></div>}
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2 text-[10px] text-gray-400 font-bold font-cairo">
                              <div>نوع الجهاز: <span className="text-slate-200">{item.deviceType}</span></div>
                              <div>الكمية: <span className="text-slate-200">{item.quantity}</span></div>
                              <div className="col-span-2">خلل الجهاز: <span className="text-slate-200">{item.faultType}</span></div>
                              {item.technicalNotes && <div className="col-span-2 text-amber-500">ملاحظات الفني: <span>{item.technicalNotes}</span></div>}
                            </div>
                          )}

                          <div className="border-t border-white/5 pt-2 flex items-center justify-between text-xs font-mono">
                            <span className="text-gray-500">مـ : {idx + 1}</span>
                            <span className="text-amber-500 font-bold">{isPurchaseInvoice(selectedInvoice) || checkIsPurchase(selectedInvoice) ? 'إجمالي الشراء' : 'التكلفة'}: {item.cost} {selectedInvoice.currency}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              ) : (
                <div className="text-center py-20 text-gray-600 bg-[#111111] rounded-2xl border border-dashed border-white/5 space-y-3">
                  <FileText size={48} className="mx-auto text-gray-800" />
                  <p className="font-cairo text-sm font-bold">أدخل رقم الفاتورة أو اسم العميل لعرض ملف الفاتورة المتكامل وتفاصيل صيانة الأجهزة فوراً</p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: VOUCHER SEARCH */}
          {activeTab === 'voucher' && (
            <div className="space-y-4">
              <div className="bg-[#111111] border border-white/5 p-5 rounded-2xl shadow-xl space-y-4">
                
                {/* Mode Selector */}
                <div className="flex items-center gap-6 border-b border-white/5 pb-3">
                  <span className="text-xs font-bold text-gray-400 font-cairo font-mono">نوع السند المراد البحث عنه:</span>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                      <input 
                        type="radio" 
                        name="voucherTemplate" 
                        checked={voucherPrintTemplate === 'payment'} 
                        onChange={() => setVoucherPrintTemplate('payment')}
                        className="accent-orange-600 w-4 h-4"
                      />
                      <span className={voucherPrintTemplate === 'payment' ? 'text-white' : 'text-gray-500'}>سند صرف</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                      <input 
                        type="radio" 
                        name="voucherTemplate" 
                        checked={voucherPrintTemplate === 'receipt'} 
                        onChange={() => setVoucherPrintTemplate('receipt')}
                        className="accent-orange-600 w-4 h-4"
                      />
                      <span className={voucherPrintTemplate === 'receipt' ? 'text-white' : 'text-gray-500'}>سند قبض</span>
                    </label>
                  </div>
                </div>

                <div className="relative">
                  <div className="relative w-full">
                    <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                    <input 
                      type="text" 
                      placeholder="أدخل رقم السند أو اسم العميل..."
                      value={voucherSearchTerm}
                      onChange={(e) => {
                        setVoucherSearchTerm(e.target.value);
                        setShowVoucherDropdown(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleVoucherSearchExecute();
                        }
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-2xl pr-12 pl-12 py-3 focus:border-orange-500 outline-none transition-all text-sm font-bold text-white font-cairo font-mono font-sans"
                    />

                    {/* Compact Search Button at the left end ("النهاية") */}
                    <button
                      onClick={() => handleVoucherSearchExecute()}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-orange-600 hover:bg-orange-500 text-white rounded-xl flex items-center justify-center transition-all active:scale-95 animate-pulse-subtle"
                      title="إجراء البحث"
                    >
                      <Search size={14} />
                    </button>

                    {/* Voucher dropdown suggestions */}
                    {showVoucherDropdown && getVoucherSuggestions().length > 0 && (
                      <div className="absolute top-14 right-0 left-0 bg-[#161616] border border-white/10 rounded-2xl shadow-2xl z-50 divide-y divide-white/5 max-h-60 overflow-y-auto">
                        {getVoucherSuggestions().map((tx, idx) => (
                          <button
                            key={tx.id ? `sug-tx-${tx.id}-${idx}` : `sug-tx-idx-${idx}`}
                            onClick={() => {
                              handleVoucherSearchExecute(tx);
                            }}
                            className="w-full text-right px-4 py-3 hover:bg-orange-600/10 transition-colors flex items-center justify-between text-xs"
                          >
                            <div className="flex flex-col">
                              <span className="font-bold text-white font-cairo">سند رقم: {tx.voucherNumber} ({tx.type === 'receipt' ? 'قبض' : 'صرف'})</span>
                              <span className="text-[10px] text-gray-500 font-bold font-cairo">الحساب: {tx.customerName}</span>
                            </div>
                            <span className={`font-mono font-bold font-cairo ${tx.type === 'receipt' ? 'text-emerald-400' : 'text-rose-500'}`}>
                              {tx.amount} {tx.currency}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Display Voucher Details Card */}
              {selectedVoucher ? (
                <div className="w-full bg-[#111111] border border-white/5 rounded-3xl p-6 shadow-2xl relative overflow-hidden" dir="rtl">
                  
                  {/* Voucher top accent line */}
                  <div className={`absolute top-0 right-0 left-0 h-2 ${selectedVoucher.type === 'receipt' ? 'bg-gradient-to-r from-emerald-500 to-teal-500' : 'bg-gradient-to-r from-rose-500 to-amber-500'}`} />

                  {/* Receipt Voucher Body styled */}
                  <div className="space-y-5 text-right font-cairo">
                    <div className="flex justify-between items-center border-b border-white/5 pb-2">
                      <div>
                        <span className="text-[10px] text-gray-500 font-bold block">الحركة المحاسبية في الخزنة</span>
                        <h3 className="font-black text-base text-white">
                          {selectedVoucher.type === 'receipt' ? 'سند قبض مالي' : 'سند صرف للعميل'}
                        </h3>
                      </div>
                      <span className="bg-white/5 px-3 py-1 rounded-lg text-amber-500 font-mono font-bold text-xs">
                        سند رقم: {selectedVoucher.voucherNumber}
                      </span>
                    </div>

                    <div className="text-center p-4 bg-white/[0.02] border border-white/5 rounded-2xl my-2">
                      <span className="text-[10px] text-gray-500 font-bold">المبلغ المدفوع كلياً</span>
                      <p className={`text-2xl font-black font-mono tracking-tight my-1 ${selectedVoucher.type === 'receipt' ? 'text-emerald-400' : 'text-rose-500'}`}>
                        {Math.abs(Number(selectedVoucher.amount || 0)).toLocaleString('en-US')} <span className="text-sm font-cairo font-bold">{selectedVoucher.currency}</span>
                      </p>
                    </div>

                    <div className="space-y-3.5 text-xs text-gray-400 font-bold">
                      <div className="flex justify-between items-center border-b border-white/[0.02] pb-1.5">
                        <span>اسم المستلم/العميل :</span>
                        <span className="text-white font-black">{selectedVoucher.customerName || '---'}</span>
                      </div>
                      <div className="flex justify-between items-center border-b border-white/[0.02] pb-1.5">
                        <span>رقم الفاتورة المرجعية :</span>
                        <span className="text-amber-500 font-mono">{selectedVoucher.invoiceNumber || '---'}</span>
                      </div>
                      <div className="flex justify-between items-center border-b border-white/[0.02] pb-1.5">
                        <span>تاريخ السند :</span>
                        <span className="text-gray-300 font-mono">
                          {formatTxDate(selectedVoucher)}
                        </span>
                      </div>
                      <div className="flex justify-between items-center border-b border-white/[0.02] pb-1.5">
                        <span>اسم مدخل القيد المعتمد :</span>
                        <span className="text-slate-300">{selectedVoucher.userName || 'غير معروف'}</span>
                      </div>
                      <div className="flex flex-col gap-1 text-right">
                        <span>ملاحظات وبيان السند :</span>
                        <span className="text-white p-2.5 bg-black/40 border border-white/5 rounded-xl font-medium font-cairo mt-1">
                          {selectedVoucher.notes || 'لا يوجد ملاحظات إضافية مسجلة في السند المالي.'}
                        </span>
                      </div>
                      
                      <div className="pt-2">
                        <button 
                          onClick={() => handleViewVoucherDetails(selectedVoucher, voucherPrintTemplate)}
                          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-emerald-600/10 hover:bg-emerald-600 text-emerald-500 hover:text-white border border-emerald-500/20 rounded-xl transition-all"
                          title="عرض السند للطباعة"
                        >
                          <Printer size={16} />
                          <span className="text-xs font-bold font-cairo">عرض السند والطباعة الفورية</span>
                        </button>
                      </div>
                    </div>

                  </div>
                </div>
              ) : (
                <div className="text-center py-20 text-gray-600 bg-[#111111] rounded-2xl border border-dashed border-white/5 space-y-3">
                  <DollarSign size={48} className="mx-auto text-gray-800" />
                  <p className="font-cairo text-sm font-bold">يرجى كتابة رقم السند في الخانة بالأعلى لعرض بيانات مستند القبض أو مستند الصرف بالتفصيل</p>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: SYSTEM AND MAINTENANCE REPORTS */}
          {activeTab === 'report' && (
            <div className="space-y-6">

              {/* REPORT TEMPLATE SEARCH */}
              <div className="bg-[#111111] border border-white/5 p-5 rounded-2xl shadow-xl space-y-4">
                
                {/* Mode Selector */}
                <div className="flex items-center gap-6 border-b border-white/5 pb-3">
                  <span className="text-xs font-bold text-gray-400 font-cairo font-mono">نوع التقرير للطباعة:</span>
                  <div className="flex items-center gap-4 flex-wrap">
                    <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                      <input 
                        type="radio" 
                        name="reportTemplate" 
                        checked={reportPrintTemplate === 'inspection'} 
                        onChange={() => setReportPrintTemplate('inspection')}
                        className="accent-orange-600 w-4 h-4"
                      />
                      <span className={reportPrintTemplate === 'inspection' ? 'text-white' : 'text-gray-500'}>فحص فني</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                      <input 
                        type="radio" 
                        name="reportTemplate" 
                        checked={reportPrintTemplate === 'quotation'} 
                        onChange={() => setReportPrintTemplate('quotation')}
                        className="accent-orange-600 w-4 h-4"
                      />
                      <span className={reportPrintTemplate === 'quotation' ? 'text-white' : 'text-gray-500'}>عرض سعر</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                      <input 
                        type="radio" 
                        name="reportTemplate" 
                        checked={reportPrintTemplate === 'assignment'} 
                        onChange={() => setReportPrintTemplate('assignment')}
                        className="accent-orange-600 w-4 h-4"
                      />
                      <span className={reportPrintTemplate === 'assignment' ? 'text-white' : 'text-gray-500'}>حالة وإسناد</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer select-none font-cairo text-xs font-bold">
                      <input 
                        type="radio" 
                        name="reportTemplate" 
                        checked={reportPrintTemplate === 'maintenance'} 
                        onChange={() => setReportPrintTemplate('maintenance')}
                        className="accent-orange-600 w-4 h-4"
                      />
                      <span className={reportPrintTemplate === 'maintenance' ? 'text-white' : 'text-gray-500'}>صيانة</span>
                    </label>
                  </div>
                </div>

                <div className="relative">
                  <div className="relative w-full">
                    <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                    <input 
                      type="text" 
                      placeholder="أدخل رقم الفاتورة للبحث واستخراج التقرير"
                      value={reportSearchTerm}
                      onChange={(e) => {
                        setReportSearchTerm(e.target.value);
                        setShowReportDropdown(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleReportSearchExecute();
                        }
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-2xl pr-12 pl-12 py-3 focus:border-orange-500 outline-none transition-all text-xs font-bold text-white font-cairo"
                    />

                    {/* Compact Search Button at the left end ("النهاية") */}
                    <button
                      onClick={() => handleReportSearchExecute()}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-orange-600 hover:bg-orange-500 text-white rounded-xl flex items-center justify-center transition-all active:scale-95 animate-pulse-subtle"
                      title="إجراء البحث"
                    >
                      <Search size={14} />
                    </button>

                    {/* Suggestions list */}
                    {showReportDropdown && getReportSuggestions().length > 0 && (
                      <div className="absolute top-14 right-0 left-0 bg-[#161616] border border-white/10 rounded-2xl shadow-2xl z-50 divide-y divide-white/5 max-h-60 overflow-y-auto">
                        {getReportSuggestions().map((inv, idx) => (
                          <button
                            key={inv.id ? `sug-rep-${inv.id}-${idx}` : `sug-rep-idx-${idx}`}
                            onClick={() => handleReportSearchExecute(inv)}
                            className="w-full text-right px-4 py-3 hover:bg-orange-600/10 transition-colors flex items-center justify-between text-xs"
                          >
                            <div className="flex flex-col">
                              <span className="font-bold text-white font-cairo">فاتورة رقم: {inv.invoiceNumber}</span>
                              <span className="text-[10px] text-gray-500 font-bold font-cairo">العميل: {inv.customerName}</span>
                            </div>
                            <div className="font-mono text-amber-500 font-bold">
                              {inv.totalCost} {inv.currency}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {selectedReportInvoice && (
                   <div className="mt-4 pt-4 border-t border-white/5 flex items-center justify-between">
                     <span className="text-sm font-bold text-gray-300">
                        الفاتورة المختارة: <span className="text-amber-500 font-mono">{selectedReportInvoice.invoiceNumber}</span> - {isPurchaseInvoice(selectedReportInvoice) || checkIsPurchase(selectedReportInvoice) ? 'المورد: ' : 'العميل: '}{selectedReportInvoice.supplierName || selectedReportInvoice.customerName}
                     </span>
                     <button 
                        onClick={() => handleViewInvoiceDetails(selectedReportInvoice, reportPrintTemplate)}
                        className="px-4 py-2 bg-emerald-600/10 hover:bg-emerald-600 text-emerald-500 hover:text-white border border-emerald-500/20 rounded-xl transition-all font-bold text-xs font-cairo flex items-center gap-2"
                        title="عرض التقرير للطباعة"
                      >
                        <Printer size={16} />
                        <span>عرض وطباعة التقرير المستهدف</span>
                      </button>
                   </div>
                )}
              </div>
            </div>
          )}

        </div>
      )}

      {previewData && (
        <PrintPreviewOverlay 
          type={previewData.type}
          data={previewData.data}
          onClose={() => setPreviewData(null)}
          shopConfig={shopConfig}
          user={user}
        />
      )}

      {/* Delete Invoice Confirmation Modal */}
      {showDeleteInvoiceModal && selectedInvoice && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#1e1e1e] border border-rose-500/30 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-5 text-right font-cairo">
            <div className="flex items-center gap-3 text-rose-500 border-b border-white/5 pb-4">
              <div className="p-3 bg-rose-500/10 rounded-2xl">
                <ShieldAlert size={28} />
              </div>
              <div>
                <h3 className="text-lg font-black text-white">تأكيد حذف الفاتورة ومزامنة المخزون</h3>
                <p className="text-xs text-rose-400 font-bold">إجراء دائم لحذف الفاتورة وسجلاتها وتحديث المخزون</p>
              </div>
            </div>

            <div className="bg-black/40 p-4 rounded-2xl border border-white/5 space-y-2 text-xs">
              <div className="flex justify-between items-center text-gray-400">
                <span>رقم الفاتورة:</span>
                <span className="text-white font-mono font-bold">#{selectedInvoice.invoiceNumber}</span>
              </div>
              <div className="flex justify-between items-center text-gray-400">
                <span>اسم العميل:</span>
                <span className="text-white font-bold">{selectedInvoice.customerName || 'غير محدد'}</span>
              </div>
              <div className="flex justify-between items-center text-gray-400">
                <span>المبلغ الإجمالي:</span>
                <span className="text-emerald-400 font-bold font-mono">
                  {Number(selectedInvoice.totalCost || 0).toLocaleString()} {selectedInvoice.currency || 'USD'}
                </span>
              </div>
            </div>

            <div className="p-3 bg-rose-950/20 border border-rose-500/20 rounded-xl text-rose-300 text-xs leading-relaxed space-y-1">
              <div className="font-bold">تنبيه المخزون والعمليات:</div>
              {checkIsPurchase(selectedInvoice) ? (
                <div>هذه فاتورة شراء قطع/ملحقات. سيؤدي حذفها إلى حذف القطع المضافة من المخزون تلقائياً (أو خصم كمياتها)، وحذف دفعة التفكيك المرتبطة بها حتى لا تبقى مسجلة كمخزون.</div>
              ) : checkIsSale(selectedInvoice) ? (
                <div>هذه فاتورة بيع قطع/ملحقات. سيؤدي حذفها إلى استرجاع القطع والكميات المباعة إلى المخزون تلقائياً، وتحديث استرداد تكلفة الدفعة.</div>
              ) : (
                <div>سيتم حذف سجل الفاتورة الأساسي، وسجلات الأجهزة التابعة لها، وأي قيود مالية مقيدة بها نهائياً وبلا تراجع.</div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeletingInvoice}
                onClick={() => setShowDeleteInvoiceModal(false)}
                className="px-5 py-2.5 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-xl text-xs font-bold transition-all border border-white/5 disabled:opacity-50"
              >
                إلغاء والتراجع
              </button>

              <button
                type="button"
                disabled={isDeletingInvoice}
                onClick={handleExecuteDeleteInvoice}
                className="px-6 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-black shadow-lg shadow-rose-600/20 transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {isDeletingInvoice ? (
                  <>
                    <RefreshCw className="animate-spin" size={14} />
                    <span>جاري حذف الفاتورة والمزامنة...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    <span>تأكيد الحذف الشامل</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
