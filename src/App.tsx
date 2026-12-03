/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutDashboard, 
  FilePlus, 
  Package, 
  CheckCircle, 
  BarChart3, 
  Users, 
  Settings as SettingsIcon, 
  ClipboardCheck,
  Bell,
  LogOut,
  Cpu,
  CircleDollarSign,
  Wrench,
  ShieldCheck,
  ArrowRightLeft,
  Clock,
  MoreVertical,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  MessageCircle,
  X,
  RefreshCw,
  Eye,
  ArrowUpDown,
  Search,
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  FileText,
  Percent,
  Loader2
} from 'lucide-react';
import { collection, query, where, getDocs, addDoc, doc, getDoc, setDoc, updateDoc, onSnapshot, writeBatch, deleteDoc, serverTimestamp } from './firebase';
import { db } from './firebase';
import { User, ShopConfig, isPurchaseInvoice } from './types';
import { getItemBillableCost, isItemRefusedOrFailed, calculateInvoiceBillableTotal } from './lib/billableService';
import { openWhatsApp, sendUniversalReminder } from './lib/shareHelper';
import { ProviderFactory } from './data/ProviderFactory';
import { localDb } from './lib/local-db';
import { parseDate, formatDateTime, parseTxDate } from './lib/dateUtils';
import PrintPreviewOverlay from './components/PrintPreviewOverlay';

// Components
import Dashboard, { QuickJumpTarget } from './components/Dashboard';
import EntryExit from './components/entry-exit';
import DeviceIntakeHub from './components/entry-exit/DeviceIntakeHub';
import DeviceExitHub from './components/entry-exit/DeviceExitHub';
import DeviceMovement from './components/movement';
import Inspection from './components/movement/Inspection';
import Maintenance from './components/movement/Maintenance';
import ApprovalAndParts from './components/movement/ApprovalAndParts';
import Inventory from './components/Inventory';
import Reports from './components/Reports';
import Customers from './components/Customers';
import Settings from './components/Settings';
import SearchInvoice from './components/SearchInvoice';
import InvoicesHub, { OtherServiceInvoiceTarget } from './components/InvoicesHub';
import DeviceManagement from './components/DeviceManagement';
import OtherServiceInvoice from './components/OtherServiceInvoice';
import Login from './components/Login';
import SetupWizard from './components/SetupWizard';
import DataAuditModal from './components/DataAuditModal';

import Vault from './components/Vault';
import SecurityGuard from './components/SecurityGuard';

import AdvancedDatabaseMaintenance from './components/AdvancedDatabaseMaintenance';

import { useTranslation } from 'react-i18next';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { App as CapacitorApp } from '@capacitor/app';

import { useSmartInputs } from './hooks/useSmartInputs';

export default function App() {
  useSmartInputs();
  const { t, i18n } = useTranslation();
  const [user, setUser] = useState<User | null>(null);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [shopConfig, setShopConfig] = useState<ShopConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [showSetup, setShowSetup] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'entry-exit' | 'device-movement' | 'inspection' | 'maintenance' | 'inventory' | 'reports' | 'customers' | 'settings' | 'search' | 'vault' | 'device-management' | 'approval' | 'other-services' | 'advanced-database-maintenance' | 'device-intake' | 'device-exit' | 'invoices'>('dashboard');
  const [dashboardResetTrigger, setDashboardResetTrigger] = useState(0);
  const [inspectionInitialInvoice, setInspectionInitialInvoice] = useState<any | null>(null);
  const [deviceIntakeInitialSubView, setDeviceIntakeInitialSubView] = useState<'hub' | 'entry'>('hub');
  const [otherServicesReturnTab, setOtherServicesReturnTab] = useState<'dashboard' | 'invoices'>('dashboard');
  const [invoicesReturnState, setInvoicesReturnState] = useState<{ showOtherServices: boolean; showManagement: boolean } | null>(null);
  const [inventoryInitialMode, setInventoryInitialMode] = useState<'hub' | 'parts_stock' | 'catalog' | 'devices_stock'>('hub');
  const [approvalInitialSubTab, setApprovalInitialSubTab] = useState<'approval' | 'parts' | undefined>(undefined);
  const [deviceMgmtInitialSubview, setDeviceMgmtInitialSubview] = useState<'hub' | 'active_devices' | 'ready_exit' | 'delivered' | undefined>(undefined);
  const [customersInitialAddModal, setCustomersInitialAddModal] = useState<boolean>(false);
  const [searchInitialTab, setSearchInitialTab] = useState<'customer' | 'invoice' | 'voucher' | 'report' | undefined>(undefined);
  const [reportsInitialTarget, setReportsInitialTarget] = useState<{ section?: 'devices' | 'financial'; subView?: 'none' | 'in-shop' | 'delivered'; modal?: 'financial' | 'comprehensive' | 'device-summary' } | null>(null);
  const [settingsInitialTarget, setSettingsInitialTarget] = useState<{
    tab?: 'main' | 'general' | 'users' | 'categories-engineers' | 'accounting-inputs' | 'advanced-management' | 'about';
    generalSubTab?: 'general' | 'security';
    categoriesModal?: 'categories' | 'engineers' | null;
    accountingModal?: 'accounting' | 'details' | null;
    advancedModal?: 'database-sync' | 'database-backup' | 'devices' | 'advanced-maintenance' | 'print-management' | null;
    advancedDbView?: 'list' | 'stats' | 'backup_manual' | 'export' | 'import' | 'archive' | 'restore_points';
  } | null>(null);
  const [advMaintInitialSection, setAdvMaintInitialSection] = useState<'vouchers' | 'customers' | 'invoices' | 'other' | 'comprehensive' | 'parts' | 'batches' | undefined>(undefined);

  const clearDeepLinkInitialProps = () => {
    setApprovalInitialSubTab(undefined);
    setDeviceMgmtInitialSubview(undefined);
    setCustomersInitialAddModal(false);
    setSearchInitialTab(undefined);
    setReportsInitialTarget(null);
    setSettingsInitialTarget(null);
    setAdvMaintInitialSection(undefined);
  };

  const goToDashboard = () => {
    setActiveTab('dashboard');
    setVaultInitialProps(null);
    setInspectionInitialInvoice(null);
    setDeviceIntakeInitialSubView('hub');
    setOtherServicesReturnTab('dashboard');
    setInvoicesReturnState(null);
    setInventoryInitialMode('hub');
    clearDeepLinkInitialProps();
    setDashboardResetTrigger(prev => prev + 1);
    window.dispatchEvent(new CustomEvent('reset-dashboard-counter'));
  };
  const [movementView, setMovementView] = useState<'hub' | 'inspection' | 'maintenance' | 'approval'>('hub');
  const [entryExitView, setEntryExitView] = useState<'hub' | 'entry' | 'exit'>('hub');

  // Alerts and Notifications State
  const [invoicesList, setInvoicesList] = useState<any[]>([]);
  const [itemsList, setItemsList] = useState<any[]>([]);
  const [customersList, setCustomersList] = useState<any[]>([]);
  const [transactionsList, setTransactionsList] = useState<any[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<any[]>([]);
  const [showAllAlertsModal, setShowAllAlertsModal] = useState(false);
  const [showAlertsBell, setShowAlertsBell] = useState<boolean>(true);
  const [showDataAuditModal, setShowDataAuditModal] = useState(false);
  const [alertsTab, setAlertsTab] = useState<'outstanding' | 'warranty'>('outstanding');
  
  // Sort and preview states for alerts
  const [alertsSortType, setAlertsSortType] = useState<'alpha' | 'date' | 'debt'>('debt');
  const [alertsSortDir, setAlertsSortDir] = useState<'asc' | 'desc'>('desc');
  const [showAlertsSortDropdown, setShowAlertsSortDropdown] = useState(false);
  const [alertsSearchQuery, setAlertsSearchQuery] = useState('');
  const [previewData, setPreviewData] = useState<{ type: 'invoice' | 'voucher' | 'statement' | 'table'; data: any } | null>(null);
  
  // State for navigating to Vault with preloaded customer and receipt voucher
  const [vaultInitialProps, setVaultInitialProps] = useState<{
    segment?: 'dashboard' | 'receipt' | 'payment' | 'discounts' | 'transfer' | 'funds' | 'reports';
    reportSubSegment?: 'revenues' | 'expenses' | 'profits' | 'fund-balances' | 'outstanding-debts';
    customerName?: string;
    customerId?: string;
    liabilityCurrency?: string;
    showAddModal?: boolean;
    invoiceNumber?: string;
    invoiceId?: string;
    categoryName?: string;
    initialNotes?: string;
    triggerKey?: number;
  } | null>(null);

  // Settle Outstanding Payment state
  const [settleInvoice, setSettleInvoice] = useState<any | null>(null);
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [isSettling, setIsSettling] = useState(false);

  // Alert Quick Discount Modal state (additive, behaves identically to invoice discounts)
  const [alertDiscountTarget, setAlertDiscountTarget] = useState<{
    alert: any;
    eligibleInvoices: { invoice: any; items: any[]; availableCapacity: number; unpaid: number }[];
    maxAllowedDiscount: number;
    primaryInvoiceNumber: string;
  } | null>(null);
  const [alertDiscountInput, setAlertDiscountInput] = useState<string>('');
  const [alertDiscountError, setAlertDiscountError] = useState<string | null>(null);
  const [isApplyingAlertDiscount, setIsApplyingAlertDiscount] = useState(false);

  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [isAutoDownloading, setIsAutoDownloading] = useState(false);
  const [syncMode, setSyncMode] = useState<'quick' | 'advanced' | null>(null);
  const [syncToast, setSyncToast] = useState<{ message: string; type: 'info' | 'success' | 'error' } | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const longPressTimerRef = useRef<any>(null);
  const isLongPressRef = useRef<boolean>(false);
  const clickTimeoutRef = useRef<any>(null);
  const lastTapTimeRef = useRef<number>(0);
  const ignoreClickUntilRef = useRef<number>(0);
  const isManualSyncingRef = useRef<boolean>(false);
  const wasAutoDownloadingRef = useRef<boolean>(false);
  const syncToastTimerRef = useRef<any>(null);

  const scheduleSyncToastClear = (delayMs: number) => {
    if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
    syncToastTimerRef.current = setTimeout(() => {
      setSyncToast(null);
      syncToastTimerRef.current = null;
    }, delayMs);
  };

  const refreshPendingSyncCount = async () => {
    try {
      const res = await localDb.query(
        "SELECT COUNT(*) as cnt FROM outbox WHERE status IN ('PENDING', 'FAILED')"
      );
      const count = Number(res?.values?.[0]?.cnt || 0);
      setPendingSyncCount(Number.isFinite(count) ? count : 0);
    } catch {
      setPendingSyncCount(0);
    }
  };

  useEffect(() => {
    refreshPendingSyncCount();
    const handleOutboxUpdate = () => {
      refreshPendingSyncCount();
    };
    window.addEventListener('snd_outbox_changed', handleOutboxUpdate);
    window.addEventListener('snd_data_synced', handleOutboxUpdate);
    window.addEventListener('online', handleOutboxUpdate);
    window.addEventListener('offline', handleOutboxUpdate);
    const interval = setInterval(refreshPendingSyncCount, 5000);
    return () => {
      window.removeEventListener('snd_outbox_changed', handleOutboxUpdate);
      window.removeEventListener('snd_data_synced', handleOutboxUpdate);
      window.removeEventListener('online', handleOutboxUpdate);
      window.removeEventListener('offline', handleOutboxUpdate);
      clearInterval(interval);
    };
  }, [user?.id]);

  // Idempotently heal verified historical maintenance partsUsed records once on login
  useEffect(() => {
    if (!user?.id) return;
    import('./lib/invoiceCascadeService')
      .then((m) => m.healVerifiedHistoricalMaintenanceParts().catch(() => {}))
      .catch(() => {});
  }, [user?.id]);

  // Reflect initial comprehensive cloud download on the Sync button ONLY on the very first open of a new device
  // (manual comprehensive sync handles its own indicator via handleManualSync; subsequent background syncs stay silent)
  useEffect(() => {
    let mounted = true;
    const isInitialSyncCompleted = () => {
      try {
        return localStorage.getItem('snd_initial_sync_done') === 'true';
      } catch {
        return false;
      }
    };
    const markInitialSyncCompleted = () => {
      try {
        localStorage.setItem('snd_initial_sync_done', 'true');
      } catch {}
    };

    import('./data/SyncEngine').then(({ SyncEngine }) => {
      if (!mounted) return;
      if (!isInitialSyncCompleted() && ProviderFactory.getMode() !== 'LOCAL' && SyncEngine.hasSyncRealChanges()) {
        wasAutoDownloadingRef.current = true;
        setIsAutoDownloading(true);
        if (!isManualSyncingRef.current) {
          const prog = SyncEngine.getSyncProgress();
          const msg = prog && prog.totalTables > 0
            ? `جاري تنزيل وتحديث البيانات... (${prog.completedTables}/${prog.totalTables})`
            : 'جاري تنزيل وتحديث البيانات...';
          setSyncToast({ message: msg, type: 'info' });
        }
      }
    }).catch(() => {});

    const handleSyncState = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      if (!detail.force || ProviderFactory.getMode() === 'LOCAL') return;

      if (detail.syncing) {
        if (isInitialSyncCompleted() || !detail.hasChanges) {
          return;
        }
        wasAutoDownloadingRef.current = true;
        setIsAutoDownloading(true);
        if (!isManualSyncingRef.current) {
          if (syncToastTimerRef.current) {
            clearTimeout(syncToastTimerRef.current);
            syncToastTimerRef.current = null;
          }
          const hasProgress = typeof detail.completedTables === 'number' && typeof detail.totalTables === 'number' && detail.totalTables > 0;
          const msg = hasProgress
            ? `جاري تنزيل وتحديث البيانات... (${detail.completedTables}/${detail.totalTables})`
            : 'جاري تنزيل وتحديث البيانات...';
          setSyncToast({ message: msg, type: 'info' });
        }
      } else {
        setIsAutoDownloading(false);
        refreshPendingSyncCount();
        const wasFirstOpenPending = !isInitialSyncCompleted();
        if (detail.success && !detail.offline) {
          markInitialSyncCompleted();
        }
        if (!isManualSyncingRef.current && wasAutoDownloadingRef.current && wasFirstOpenPending) {
          wasAutoDownloadingRef.current = false;
          if (detail.success && detail.hasChanges) {
            setSyncToast({ message: 'اكتمل تحديث ومزامنة البيانات', type: 'success' });
            scheduleSyncToastClear(3000);
          } else {
            setSyncToast(prev => (prev?.type === 'info' ? null : prev));
          }
        } else {
          wasAutoDownloadingRef.current = false;
        }
      }
    };

    window.addEventListener('snd_sync_state', handleSyncState);
    return () => {
      mounted = false;
      window.removeEventListener('snd_sync_state', handleSyncState);
    };
  }, []);

  const handleManualSync = async (force: boolean = false) => {
    if (isSyncingAll || isAutoDownloading) return;
    isManualSyncingRef.current = true;
    if (syncToastTimerRef.current) {
      clearTimeout(syncToastTimerRef.current);
      syncToastTimerRef.current = null;
    }
    setIsSyncingAll(true);
    setSyncMode(force ? 'advanced' : 'quick');
    setSyncToast({
      message: force 
        ? 'مزامنة شاملة جارية...' 
        : 'مزامنة التحديثات جارية...',
      type: 'info'
    });

    try {
      const { SyncEngine } = await import('./data/SyncEngine');
      // force = false: Fast outbox sync, force = true: Comprehensive down/up sync
      const result = await SyncEngine.syncAll(force);

      // Refresh local shop config after sync
      try {
        const shopSnap = await getDoc(doc(db, 'company_details', 'main_details'));
        if (shopSnap.exists()) {
          setShopConfig(prev => ({ ...prev, ...(shopSnap.data() as ShopConfig) }));
        } else {
          const localDetails = await localDb.query("SELECT * FROM company_details WHERE id = 'main_details' OR (shopName != '' AND shopName != 'اسم المؤسسة / المركز') ORDER BY CASE WHEN id = 'main_details' THEN 0 ELSE 1 END LIMIT 1");
          if (localDetails.values && localDetails.values.length > 0) {
            const det = localDetails.values[0];
            if ((det.name || det.shopName) && det.id !== 'default-company') {
              setShopConfig(det as ShopConfig);
            }
          }
        }
      } catch (confErr) {
        console.warn("Error refreshing shop config after sync:", confErr);
      }

      window.dispatchEvent(new CustomEvent('snd_data_synced'));
      
      let successMsg = '';
      if (force) {
        successMsg = result?.syncedCount && result.syncedCount > 0
          ? `مزامنة شاملة: تم تحديث ${result.syncedCount}`
          : 'المزامنة الشاملة: مكتملة بنجاح';
      } else {
        successMsg = result?.syncedCount && result.syncedCount > 0
          ? `مزامنة سريعة: تم تحديث ${result.syncedCount}`
          : 'تمت مزامنة صندوق التحديثات';
      }

      setSyncToast({ message: successMsg, type: 'success' });
      scheduleSyncToastClear(3000);
    } catch (e: any) {
      console.error("Manual sync failed:", e);
      setSyncToast({ message: "فشلت المزامنة", type: 'error' });
      scheduleSyncToastClear(3500);
    } finally {
      isManualSyncingRef.current = false;
      wasAutoDownloadingRef.current = false;
      setIsSyncingAll(false);
      setSyncMode(null);
      refreshPendingSyncCount();
    }
  };

  const handleSyncPressStart = () => {
    if (isSyncingAll || isAutoDownloading) return;
    isLongPressRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      ignoreClickUntilRef.current = Date.now() + 500;
      if (clickTimeoutRef.current) {
        clearTimeout(clickTimeoutRef.current);
        clickTimeoutRef.current = null;
      }
      lastTapTimeRef.current = 0;
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(60); } catch (_) {}
      }
      handleManualSync(true); // Long press -> Comprehensive Sync
    }, 650);
  };

  const handleSyncPressEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const triggerComprehensiveSyncFromDouble = () => {
    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
    }
    lastTapTimeRef.current = 0;
    ignoreClickUntilRef.current = Date.now() + 400;
    handleManualSync(true); // Double click / double tap -> Comprehensive Sync
  };

  const handleSyncClick = () => {
    if (activeTab === 'dashboard') {
      setDashboardResetTrigger(prev => prev + 1);
      window.dispatchEvent(new CustomEvent('reset-dashboard-counter'));
    }
    if (isLongPressRef.current || Date.now() < ignoreClickUntilRef.current) {
      isLongPressRef.current = false;
      return;
    }
    const now = Date.now();
    if (now - lastTapTimeRef.current <= 350) {
      // Second click/tap within 350ms -> Comprehensive Sync (reliable on desktop & Android WebView)
      triggerComprehensiveSyncFromDouble();
      return;
    }
    lastTapTimeRef.current = now;
    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
    }
    clickTimeoutRef.current = setTimeout(() => {
      clickTimeoutRef.current = null;
      lastTapTimeRef.current = 0;
      handleManualSync(false); // Single Click -> Fast outbox sync
    }, 340);
  };

  const handleSyncDoubleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (Date.now() < ignoreClickUntilRef.current) return;
    triggerComprehensiveSyncFromDouble();
  };

  const stateRefs = useRef({
    activeTab,
    movementView,
    entryExitView,
    showAllAlertsModal,
    showDataAuditModal,
    showSetup,
    user,
    settleInvoice,
    alertDiscountTarget
  });

  useEffect(() => {
    stateRefs.current = {
      activeTab,
      movementView,
      entryExitView,
      showAllAlertsModal,
      showDataAuditModal,
      showSetup,
      user,
      settleInvoice,
      alertDiscountTarget
    };
  }, [activeTab, movementView, entryExitView, showAllAlertsModal, showDataAuditModal, showSetup, user, settleInvoice, alertDiscountTarget]);

  useEffect(() => {
    const handleBackButton = async ({ canGoBack }: { canGoBack: boolean }) => {
      const state = stateRefs.current;

      const handlers = (window as any).backHandlers || [];
      if (handlers.length > 0) {
        const topHandler = handlers[handlers.length - 1];
        if (topHandler()) return;
      }
      
      if (!state.user || state.showSetup) {
        if (confirm("هل تريد الخروج من البرنامج؟")) {
          sessionStorage.removeItem('snd_user');
          CapacitorApp.exitApp();
        }
        return;
      }

      if (state.alertDiscountTarget) {
        setAlertDiscountTarget(null);
        setAlertDiscountError(null);
        return;
      }

      if (state.settleInvoice) {
        setSettleInvoice(null);
        return;
      }

      if (state.showAllAlertsModal) {
        setShowAllAlertsModal(false);
        return;
      }

      if (state.showDataAuditModal) {
        setShowDataAuditModal(false);
        return;
      }

      if (state.activeTab === 'device-movement' && state.movementView !== 'hub') {
        setMovementView('hub');
        return;
      }

      if (state.activeTab === 'entry-exit' && state.entryExitView !== 'hub') {
        setEntryExitView('hub');
        return;
      }

      if (state.activeTab === 'device-intake' || state.activeTab === 'device-exit') {
        goToDashboard();
        return;
      }

      if (state.activeTab === 'other-services') {
        setOtherServicesReturnTab('dashboard');
        setActiveTab('invoices');
        return;
      }

      if (state.activeTab === 'settings' && (window as any).isSettingsDeepView) {
        window.dispatchEvent(new Event('closeSettingsDeepView'));
        return;
      }
      
      if (state.activeTab !== 'dashboard') {
        goToDashboard();
        return;
      }

      if (confirm("هل تريد الخروج من البرنامج؟")) {
        sessionStorage.removeItem('snd_user');
        CapacitorApp.exitApp();
      }
    };

    let listenerHandle: any = null;

    CapacitorApp.addListener('backButton', handleBackButton).then(handle => {
      listenerHandle = handle;
    });

    return () => {
      if (listenerHandle) {
        listenerHandle.remove();
      }
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const unsubInvoices = onSnapshot(collection(db, 'invoices'), (snapshot) => {
      setInvoicesList(snapshot.docs.map(d => ({ ...d.data(), id: d.id })));
    });
    const unsubItems = onSnapshot(collection(db, 'invoice_items'), (snapshot) => {
      setItemsList(snapshot.docs.map(d => ({ ...d.data(), id: d.id })));
    });
    const unsubCustomers = onSnapshot(collection(db, 'customers'), (snapshot) => {
      setCustomersList(snapshot.docs.map(d => ({ ...d.data(), id: d.id })));
    });
    const unsubTransactions = onSnapshot(collection(db, 'vault_transactions'), (snapshot) => {
      setTransactionsList(snapshot.docs.map(d => ({ ...d.data(), id: d.id })));
    });
    return () => {
      unsubInvoices();
      unsubItems();
      unsubCustomers();
      unsubTransactions();
    };
  }, [user?.id]);



  // Helper function to calculate actual invoice cost according to items status and discounts/taxes
  const getInvoiceActualCost = (invoiceItems: any[], invoice?: any) => {
    if (invoice) {
      const isPurchase = isPurchaseInvoice(invoice);
      const explicitType = String(invoice.invoiceType || invoice.templateType || invoice.type || '').toLowerCase();
      if (isPurchase || explicitType.startsWith('sale_') || String(invoice.invoiceNumber || '').startsWith('O-')) {
        return Number(invoice.totalCost || invoice.batchTotalCost || invoice.amountPaid || 0);
      }
    }

    return invoiceItems.reduce((sum, item) => {
      if (['10', '20', '25', '30', '35', '40', 'new', 'in_progress', 'awaiting_parts', 'awaiting_approval', 'repairing'].includes(item.status)) {
        return sum;
      }
      
      if (isItemRefusedOrFailed(item)) {
        return sum;
      }
      
      return sum + getItemBillableCost(item);
    }, 0) - (invoice ? Number(invoice.discount || 0) : 0) + (invoice ? Number(invoice.tax || 0) : 0);
  };

  // Real-time synchronization of the currently logged-in user's status and permissions
  useEffect(() => {
    if (!user?.id) return;
    const unsubUser = onSnapshot(doc(db, 'users', user.id), (snapshot) => {
      if (snapshot.exists()) {
        const updatedUserData = snapshot.data() as User;
        const isActiveVal = updatedUserData.isActive as any;
        if (isActiveVal === false || isActiveVal === 0 || isActiveVal === 'false') {
          alert("تم تعطيل هذا الحساب من قبل المسؤول. سيتم تسجيل الخروج الآن.");
          setUser(null);
          sessionStorage.removeItem('snd_user');
          return;
        }
        // Sync any updates (permissions, password, name) back to the session state only if changed
        const nextUser = { ...updatedUserData, id: snapshot.id };
        const nextStr = JSON.stringify(nextUser);
        if (sessionStorage.getItem('snd_user') !== nextStr) {
          sessionStorage.setItem('snd_user', nextStr);
          setUser(nextUser);
        }
      }
    }, (error) => {
      console.warn("Failed to listen to user document:", error);
    });
    return () => unsubUser();
  }, [user?.id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const generatedAlerts: any[] = [];
      const now = Date.now();
      const warrantyDurationMs = 14 * 24 * 60 * 60 * 1000; // 14 days standard warranty

      // Pre-index invoices, items, and valid transactions in O(N) single passes
      const itemsByInvoiceNum = new Map<string, any[]>();
      for (let i = 0; i < itemsList.length; i++) {
        const it = itemsList[i];
        const key = it.invoiceNumber;
        if (key !== undefined && key !== null) {
          let arr = itemsByInvoiceNum.get(key);
          if (!arr) { arr = []; itemsByInvoiceNum.set(key, arr); }
          arr.push(it);
        }
      }

      const invsByCustId = new Map<string, any[]>();
      const invsByCustName = new Map<string, any[]>();
      for (let i = 0; i < invoicesList.length; i++) {
        const inv = invoicesList[i];
        if (inv.customerId) {
          let arr = invsByCustId.get(inv.customerId);
          if (!arr) { arr = []; invsByCustId.set(inv.customerId, arr); }
          arr.push(inv);
        } else if (inv.customerName) {
          let arr = invsByCustName.get(inv.customerName);
          if (!arr) { arr = []; invsByCustName.set(inv.customerName, arr); }
          arr.push(inv);
        }
      }

      const txsByCustId = new Map<string, any[]>();
      const txsByCustName = new Map<string, any[]>();
      for (let i = 0; i < transactionsList.length; i++) {
        const tx = transactionsList[i];
        if (tx.isReversed || tx.isReversal || tx.status === 'reversed' || tx.status === 'reversal') continue;
        if (tx.customerId) {
          let arr = txsByCustId.get(tx.customerId);
          if (!arr) { arr = []; txsByCustId.set(tx.customerId, arr); }
          arr.push(tx);
        } else if (tx.customerName) {
          let arr = txsByCustName.get(tx.customerName);
          if (!arr) { arr = []; txsByCustName.set(tx.customerName, arr); }
          arr.push(tx);
        }
      }

      // 1. Outstanding Invoices & Debts Check (Calculated exactly like Customer Account Statement)
      const customerMap = new Map<string, any>();

      customersList.forEach(c => {
        if (c && (c.id || c.name)) {
          const key = c.id || c.name;
          customerMap.set(key, c);
        }
      });

      invoicesList.forEach(inv => {
        if (inv.customerId && !customerMap.has(inv.customerId)) {
          customerMap.set(inv.customerId, {
            id: inv.customerId,
            name: inv.customerName,
            phone1: inv.customerPhone,
            liabilityCurrency: inv.currency || 'USD'
          });
        } else if (!inv.customerId && inv.customerName && !customerMap.has(inv.customerName)) {
          customerMap.set(inv.customerName, {
            name: inv.customerName,
            phone1: inv.customerPhone,
            liabilityCurrency: inv.currency || 'USD'
          });
        }
      });

      customerMap.forEach((cust) => {
        const customerId = cust.id;
        const customerName = cust.name || '';
        if (!customerName && !customerId) return;

        const invSet = new Set<any>();
        if (customerId) {
          const listById = invsByCustId.get(customerId);
          if (listById) listById.forEach(inv => invSet.add(inv));
        }
        if (customerName) {
          const listByName = invsByCustName.get(customerName);
          if (listByName) listByName.forEach(inv => invSet.add(inv));
        }
        const customerInvs = Array.from(invSet);

        let totalDebit = 0;
        let totalCredit = 0;

        customerInvs.forEach(inv => {
          const invItems = itemsByInvoiceNum.get(inv.invoiceNumber) || [];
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

        const txSet = new Set<any>();
        if (customerId) {
          const txsId = txsByCustId.get(customerId);
          if (txsId) txsId.forEach(tx => txSet.add(tx));
        }
        if (customerName) {
          const txsName = txsByCustName.get(customerName);
          if (txsName) txsName.forEach(tx => txSet.add(tx));
        }

        txSet.forEach(tx => {
          const liabilityAmount = (tx.liabilityAmount !== undefined && tx.liabilityAmount !== null && !isNaN(Number(tx.liabilityAmount))) 
            ? Number(tx.liabilityAmount) 
            : Math.abs(Number(tx.amount || 0));

          if (tx.type === 'receipt' || tx.type === 'invoice_payment') {
            totalCredit += liabilityAmount;
          } else if (tx.type === 'payment') {
            totalDebit += liabilityAmount;
          }
        });

        const outstandingBalance = totalDebit - totalCredit;
        const currency = cust.liabilityCurrency || 'USD';

        if (outstandingBalance > 0.05) {
          const latestInv = customerInvs.length > 0 ? customerInvs[customerInvs.length - 1] : null;

          generatedAlerts.push({
            id: `outstanding-${cust.id || cust.name}`,
            type: 'outstanding',
            title: 'مستحقات وذمم عميل',
            message: `العميل (${cust.name}) متبقي بذمته مبلغ ${outstandingBalance.toLocaleString('en-US')} ${currency}`,
            customerId: cust.id || '',
            customerNumber: cust.customerNumber || (cust.id ? cust.id.substring(0, 5) : ''),
            customerName: cust.name,
            customerPhone: cust.phone1 || cust.phone || (latestInv ? latestInv.customerPhone : ''),
            companyName: cust.companyName || '',
            hasWhatsapp: cust.hasWhatsapp !== undefined ? cust.hasWhatsapp : true,
            createdAt: cust.createdAt || (latestInv ? latestInv.createdAt : null),
            latestInvoiceId: latestInv?.id || '',
            latestInvoiceNumber: latestInv?.invoiceNumber || '',
            allInvoiceNumbers: customerInvs.map(inv => String(inv.invoiceNumber || '')).filter(Boolean),
            remainingAmount: outstandingBalance,
            totalCost: totalDebit,
            amountPaid: totalCredit,
            currency: currency,
            severity: outstandingBalance > 100 ? 'high' : 'medium'
          });
        }
      });

      // 2. Warranty Check on delivered items
      itemsList.forEach(item => {
        if ((item.status === '60' || item.status === 'delivered') && item.deliveredAt) {
          const deliveredTime = Number(item.deliveredAt);
          const expiryTime = deliveredTime + warrantyDurationMs;
          const diffMs = expiryTime - now;
          const diffDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));

          const formattedDate = new Date(expiryTime).toLocaleDateString('ar-EG', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
          });

          if (diffDays >= 0 && diffDays <= 3) {
            generatedAlerts.push({
              id: `war-exp-soon-${item.id}`,
              type: 'warranty_soon',
              title: 'ضمان ينتهي قريباً',
              message: `الجهاز (${item.deviceType} - ${item.deviceName}) للفاتورة #${item.invoiceNumber || '-'} ينتهي ضمانه خلال ${diffDays === 0 ? 'اليوم' : diffDays === 1 ? 'يوم واحد' : diffDays === 2 ? 'يومين' : `${diffDays} أيام`} بتاريخ ${formattedDate}`,
              itemId: item.id,
              deviceName: item.deviceName,
              deviceType: item.deviceType,
              invoiceNumber: item.invoiceNumber,
              customerName: item.customerName || '',
              expiryDate: formattedDate,
              diffDays,
              severity: 'medium'
            });
          } else if (diffDays < 0 && diffDays >= -7) {
            const expiredDaysAgo = Math.abs(diffDays);
            generatedAlerts.push({
              id: `war-expired-${item.id}`,
              type: 'warranty_expired',
              title: 'انتهى ضمان الجهاز',
              message: `الجهاز (${item.deviceType} - ${item.deviceName}) للفاتورة #${item.invoiceNumber || '-'} انتهى ضمانه منذ ${expiredDaysAgo === 1 ? 'يوم واحد' : expiredDaysAgo === 2 ? 'يومين' : `${expiredDaysAgo} أيام`} بتاريخ ${formattedDate}`,
              itemId: item.id,
              deviceName: item.deviceName,
              deviceType: item.deviceType,
              invoiceNumber: item.invoiceNumber,
              customerName: item.customerName || '',
              expiryDate: formattedDate,
              diffDays: expiredDaysAgo,
              severity: 'low'
            });
          }
        }
      });

      setActiveAlerts(generatedAlerts);
    }, 60);

    return () => clearTimeout(timer);
  }, [invoicesList, itemsList, customersList, transactionsList]);

  // Search & sort outstanding alerts
  const getProcessedOutstandingAlerts = () => {
    let list = [...activeAlerts.filter(a => a.type === 'outstanding')];

    // Search filter: customer name, company name, customer number, phone, invoice number
    const query = alertsSearchQuery.trim().toLowerCase();
    if (query) {
      const cleanNumQuery = query.replace(/^#/, '');
      list = list.filter(a => {
        const name = (a.customerName || '').toLowerCase();
        const company = (a.companyName || '').toLowerCase();
        const custNum = String(a.customerNumber || '').toLowerCase();
        const phone = String(a.customerPhone || '').toLowerCase();
        const latestInv = String(a.latestInvoiceNumber || '').toLowerCase();
        const allInvs = Array.isArray(a.allInvoiceNumbers) ? a.allInvoiceNumbers.map((n: any) => String(n).toLowerCase()) : [];

        return (
          name.includes(query) ||
          company.includes(query) ||
          custNum.includes(cleanNumQuery) ||
          phone.includes(query) ||
          latestInv.includes(cleanNumQuery) ||
          allInvs.some((invNum: string) => invNum.includes(cleanNumQuery))
        );
      });
    }

    list.sort((a, b) => {
      if (alertsSortType === 'alpha') {
        const nameA = a.customerName || '';
        const nameB = b.customerName || '';
        return alertsSortDir === 'asc'
          ? nameA.localeCompare(nameB, 'ar')
          : nameB.localeCompare(nameA, 'ar');
      } else if (alertsSortType === 'date') {
        const dateA = a.createdAt ? (typeof a.createdAt.toDate === 'function' ? a.createdAt.toDate().getTime() : new Date(a.createdAt).getTime()) : 0;
        const dateB = b.createdAt ? (typeof b.createdAt.toDate === 'function' ? b.createdAt.toDate().getTime() : new Date(b.createdAt).getTime()) : 0;
        return alertsSortDir === 'asc' ? dateA - dateB : dateB - dateA;
      } else if (alertsSortType === 'debt') {
        const debtA = Number(a.remainingAmount || 0);
        const debtB = Number(b.remainingAmount || 0);
        return alertsSortDir === 'asc' ? debtA - debtB : debtB - debtA;
      }
      return 0;
    });

    return list;
  };

  // Search warranty alerts
  const getProcessedWarrantyAlerts = () => {
    let list = [...activeAlerts.filter(a => a.type.startsWith('warranty'))];
    const query = alertsSearchQuery.trim().toLowerCase();
    if (query) {
      const cleanNumQuery = query.replace(/^#/, '');
      list = list.filter(a => {
        const devName = (a.deviceName || '').toLowerCase();
        const devType = (a.deviceType || '').toLowerCase();
        const invNum = String(a.invoiceNumber || '').toLowerCase();
        const custName = (a.customerName || '').toLowerCase();
        return (
          devName.includes(query) ||
          devType.includes(query) ||
          invNum.includes(cleanNumQuery) ||
          custName.includes(query)
        );
      });
    }
    return list;
  };

  const handleAlertsSortClick = (type: 'alpha' | 'date' | 'debt') => {
    if (alertsSortType === type) {
      setAlertsSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setAlertsSortType(type);
      setAlertsSortDir(type === 'alpha' ? 'asc' : 'desc');
    }
  };

  // Generate and open Customer Account Statement preview
  const handleOpenCustomerStatement = (alertItem: any) => {
    const custId = alertItem.customerId;
    const custName = alertItem.customerName;
    const targetCust = customersList.find(c => (custId && c.id === custId) || (custName && c.name === custName)) || {
      id: custId,
      name: custName,
      phone1: alertItem.customerPhone,
      companyName: alertItem.companyName,
      customerNumber: alertItem.customerNumber,
      liabilityCurrency: alertItem.currency
    };

    const entries: any[] = [];
    const customerInvs = invoicesList.filter(inv =>
      targetCust.id
        ? (inv.customerId === targetCust.id || (!inv.customerId && targetCust.name && inv.customerName === targetCust.name))
        : Boolean(targetCust.name && inv.customerName === targetCust.name)
    );
    
    customerInvs.forEach(inv => {
      const invItems = itemsList.filter(it => (inv.id && it.invoiceId ? it.invoiceId === inv.id : it.invoiceNumber === inv.invoiceNumber));
      const actualCost = getInvoiceActualCost(invItems, inv);
      const invDate = parseDate(inv.createdAt) || new Date();
      
      const explicitType = inv.invoiceType || inv.templateType || inv.type || '';
      let invTypeTitle = 'فاتورة صيانة';
      let invLabel = 'فاتورة صيانة أجهزة فنية';
      let isPurchase = explicitType === 'purchase' || String(explicitType).startsWith('purchase') || inv.type === 'purchase' || String(inv.invoiceNumber).startsWith('PUR-') || String(inv.invoiceNumber).startsWith('DIS-');
      if (inv.notes && (inv.notes.includes('شراء') || inv.notes.includes('مورد') || inv.notes.includes('مشتريات'))) {
        isPurchase = true;
      }

      if (isPurchase) {
        invTypeTitle = 'فاتورة شراء';
        invLabel = inv.notes || 'فاتورة شراء قطع / ملحقات من المورد';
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
        const sub = explicitType.replace('sale_', '');
        invTypeTitle = `فاتورة مبيعات (${sub})`;
        invLabel = `فاتورة مبيعات - ${sub}`;
      } else if (inv.invoiceNumber && String(inv.invoiceNumber).startsWith('O-')) {
        invTypeTitle = 'فاتورة مبيعات قطع/خدمات';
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

      entries.push({
        id: `inv-cost-${inv.id}`,
        date: invDate,
        type: invTypeTitle,
        label: invLabel,
        reference: String(inv.invoiceNumber).replace(/#/g, ''),
        notes: inv.notes || itemNotes || 'فاتورة خدمات/مبيعات',
        debit: isPurchase ? 0 : actualCost,
        credit: isPurchase ? actualCost : 0
      });
    });

    const targetCustLiabilityCurrency = targetCust.liabilityCurrency || alertItem.currency || 'USD';
    const customerTransactions = transactionsList.filter(tx => 
      (targetCust.id
        ? (tx.customerId === targetCust.id || (!tx.customerId && targetCust.name && tx.customerName === targetCust.name))
        : Boolean(targetCust.name && tx.customerName === targetCust.name)) &&
      !tx.isReversed &&
      !tx.isReversal &&
      tx.status !== 'reversed' &&
      tx.status !== 'reversal'
    );

    customerTransactions.forEach(tx => {
      const txDate = parseTxDate(tx);
      const liabilityAmount = (tx.liabilityAmount !== undefined && tx.liabilityAmount !== null && !isNaN(Number(tx.liabilityAmount))) 
        ? Number(tx.liabilityAmount) 
        : Math.abs(Number(tx.amount || 0));

      const rawAmount = Math.abs(Number(tx.amount || 0));
      const payCurr = tx.currency || tx.receiptCurrency || '';

      let currencyNote = '';
      if (payCurr && targetCustLiabilityCurrency && payCurr.toUpperCase() !== targetCustLiabilityCurrency.toUpperCase() && rawAmount > 0) {
        currencyNote = ` [المسدد فعلياً: ${rawAmount.toLocaleString('en-US')} ${payCurr} | المعادل بالذمة: ${liabilityAmount.toLocaleString('en-US')} ${targetCustLiabilityCurrency}]`;
      }

      if (tx.type === 'receipt' || tx.type === 'invoice_payment') {
        const isLinkedToInvoice = !!tx.invoiceNumber;
        let docType = 'سند قبض';
        let statement = tx.transactionCategory || 'سند قبض / دفعه تحت الحساب';
        let details = (tx.statementNote || tx.notes || '') + currencyNote;
        let refStr = String(tx.voucherNumber || tx.id?.substring(0, 5)).replace(/#/g, '');

        if (isLinkedToInvoice) {
           docType = 'سند قبض';
           statement = `سند قبض / سداد في فاتورة رقم ${tx.invoiceNumber}`;
           refStr = String(tx.voucherNumber || tx.invoiceNumber).replace(/#/g, '');
        }

        entries.push({
          id: `tx-${tx.id}`,
          date: txDate,
          type: docType,
          label: statement,
          reference: refStr,
          notes: details,
          debit: 0,
          credit: liabilityAmount
        });
      } else if (tx.type === 'payment') {
        const refStr = String(tx.voucherNumber || tx.invoiceNumber || tx.id?.substring(0, 5)).replace(/#/g, '');
        const labelStr = (tx.notes || (tx.invoiceNumber ? `سند صرف قيمة فاتورة مشتريات رقم ${tx.invoiceNumber}` : (tx.transactionCategory || 'سند صرف'))) + currencyNote;
        entries.push({
          id: `tx-${tx.id}`,
          date: txDate,
          type: 'سند صرف',
          label: labelStr,
          reference: refStr,
          notes: (tx.notes || '') + currencyNote,
          debit: liabilityAmount,
          credit: 0
        });
      }
    });

    entries.sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0));
    const activeEntries = entries.filter(e => e.debit > 0.001 || e.credit > 0.001);
    let balance = 0;
    const formattedEntries = activeEntries.map(entry => {
      balance += entry.debit - entry.credit;
      return {
        ...entry,
        formattedDate: formatDateTime(entry.date),
        runningBalance: balance
      };
    });

    const getArabicCurrencyName = (currCode: string) => {
      if (!currCode) return 'دولار';
      if (currCode.toUpperCase() === 'USD') return 'دولار';
      if (currCode.toUpperCase() === 'YER') return 'ريال يمني';
      if (currCode.toUpperCase().includes('USD') && currCode.toUpperCase().includes('YER')) return 'دولار / ريال يمني';
      return currCode;
    };
    const arCurrency = getArabicCurrencyName(targetCustLiabilityCurrency);

    let totalDebit = 0;
    let totalCredit = 0;
    formattedEntries.forEach(e => {
      totalDebit += e.debit;
      totalCredit += e.credit;
    });
    const diff = totalCredit - totalDebit;
    const isCreditor = diff > 0.01;
    const isDebtor = diff < -0.01;
    const balanceStatus = isCreditor ? 'دائن (له في الحساب)' : isDebtor ? 'مدين (متبقي عليه ديون)' : 'متزن الحساب';

    setPreviewData({
      type: 'statement',
      data: {
        statement: {
          customerName: targetCust.name,
          companyName: targetCust.companyName || '',
          customerPhone: targetCust.phone1 || '',
          customerNumber: targetCust.customerNumber || targetCust.id?.substring(0, 5) || '',
          balance: diff,
          balanceStatus: balanceStatus,
          currency: arCurrency,
          liabilityCurrency: targetCustLiabilityCurrency,
          entries: formattedEntries
        }
      }
    });
  };

  const handleSettleSubmit = async () => {
    if (!settleInvoice || !settleAmount || isNaN(Number(settleAmount))) return;
    setIsSettling(true);
    try {
      const amount = Number(settleAmount);
      const batch = writeBatch(db);
      
      const invId = settleInvoice.invoiceId || settleInvoice.id || '';
      const invoiceRef = doc(db, 'invoices', invId);
      const updatedAmountPaid = Number(settleInvoice.amountPaid || 0) + amount;
      
      batch.update(invoiceRef, {
        amountPaid: updatedAmountPaid,
        updatedAt: serverTimestamp()
      });

      let nextVoucherNum = 1;
      try {
        const { localDb } = await import('./lib/local-db');
        const resNum = await localDb.query("SELECT COALESCE(MAX(voucherNumber), 0) as maxNum FROM vault_transactions");
        nextVoucherNum = (resNum.values?.[0]?.maxNum || 0) + 1;
      } catch (e) {}

      const timestampIso = new Date().toISOString();
      const txRef = doc(collection(db, 'vault_transactions'));
      batch.set(txRef, {
        id: txRef.id,
        currency: settleInvoice.currency || 'USD',
        amount: amount,
        customerName: settleInvoice.customerName || 'عميل نقدي',
        customerId: settleInvoice.customerId || '',
        invoiceNumber: String(settleInvoice.invoiceNumber || '').replace('#', '').trim(),
        invoiceId: invId,
        userName: user?.name || user?.username || 'مدير النظام',
        userId: user?.id || 'admin',
        timestamp: timestampIso,
        updatedAt: timestampIso,
        voucherNumber: nextVoucherNum,
        type: 'receipt',
        transactionCategory: 'سداد تنبيهات',
        paymentType: 1,
        liabilityCurrency: settleInvoice.currency || 'USD',
        liabilityAmount: amount,
        receiptCurrency: settleInvoice.currency || 'USD',
        receiptAmount: amount,
        notes: `تسوية جزئية/كلية من خلال نافذة التنبيهات للفاتورة ${settleInvoice.invoiceNumber}`
      });

      await batch.commit();
      setSettleInvoice(null);
      setSettleAmount('');
      alert('تم تسجيل عملية الدفع والخصم من المستحقات وتحديث الخزنة بنجاح!');
    } catch (err) {
      console.error(err);
      alert('حدث خطأ أثناء عملية السداد والخصم.');
    } finally {
      setIsSettling(false);
    }
  };

  const roundAlertDiscount = (val: number): number => {
    if (!Number.isFinite(val) || isNaN(val)) return 0;
    return Math.round(val * 10000) / 10000;
  };

  const sanitizeAlertDiscountInput = (raw: string): string => {
    const normalized = raw
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
      .replace(/,/g, '.')
      .replace(/[^0-9.]/g, '');
    const firstDot = normalized.indexOf('.');
    if (firstDot === -1) return normalized;
    return normalized.slice(0, firstDot + 1) + normalized.slice(firstDot + 1).replace(/\./g, '');
  };

  const handleOpenAlertDiscount = (alertItem: any) => {
    if (!alertItem) return;
    const custId = String(alertItem.customerId || '').trim();
    const custName = String(alertItem.customerName || '').trim();

    const matchedInvsMap = new Map<string, any>();
    invoicesList.forEach(inv => {
      if (!inv) return;
      const matchesById = Boolean(custId && inv.customerId && String(inv.customerId).trim() === custId);
      const matchesByName = Boolean(!inv.customerId && custName && String(inv.customerName || '').trim() === custName);
      if (!matchesById && !matchesByName) return;

      const explicitType = inv.invoiceType || inv.templateType || inv.type || '';
      let isPur = isPurchaseInvoice(inv) || explicitType === 'purchase' || String(explicitType).startsWith('purchase') || inv.type === 'purchase' || String(inv.invoiceNumber || '').startsWith('PUR-') || String(inv.invoiceNumber || '').startsWith('DIS-');
      if (inv.notes && (inv.notes.includes('شراء') || inv.notes.includes('مورد') || inv.notes.includes('مشتريات'))) {
        isPur = true;
      }
      if (isPur) return;
      matchedInvsMap.set(String(inv.id || inv.invoiceNumber), inv);
    });

    const eligibleInvoices = Array.from(matchedInvsMap.values())
      .map(inv => {
        const cleanInvNo = String(inv.invoiceNumber || '').replace('#', '').trim();
        const invItems = itemsList.filter(it =>
          (inv.id && it.invoiceId && String(it.invoiceId) === String(inv.id)) ||
          (cleanInvNo && String(it.invoiceNumber || '').replace('#', '').trim() === cleanInvNo)
        );
        const invActualCost = Math.max(0, roundAlertDiscount(getInvoiceActualCost(invItems, inv)));

        let linkedPaid = 0;
        transactionsList.forEach(tx => {
          if (tx.isReversed || tx.isReversal || tx.status === 'reversed' || tx.status === 'reversal') return;
          if (tx.type !== 'receipt' && tx.type !== 'invoice_payment') return;
          const txInvNo = String(tx.invoiceNumber || '').replace('#', '').trim();
          const matchInv = (tx.invoiceId && inv.id && String(tx.invoiceId) === String(inv.id)) || (cleanInvNo && txInvNo === cleanInvNo);
          if (!matchInv) return;
          const lAmt = (tx.liabilityAmount !== undefined && tx.liabilityAmount !== null && !isNaN(Number(tx.liabilityAmount)))
            ? Number(tx.liabilityAmount)
            : Math.abs(Number(tx.amount || 0));
          linkedPaid += lAmt;
        });

        const effectivePaid = Math.max(Number(inv.amountPaid || 0), linkedPaid);
        const unpaid = Math.max(0, roundAlertDiscount(invActualCost - effectivePaid));
        const ts = parseDate(inv.createdAt || inv.entryDate || inv.date)?.getTime() || 0;

        return {
          invoice: inv,
          items: invItems,
          availableCapacity: invActualCost,
          unpaid,
          ts
        };
      })
      .filter(entry => entry.availableCapacity > 0.0001)
      .sort((a, b) => {
        const aHasUnpaid = a.unpaid > 0.005 ? 1 : 0;
        const bHasUnpaid = b.unpaid > 0.005 ? 1 : 0;
        if (bHasUnpaid !== aHasUnpaid) return bHasUnpaid - aHasUnpaid;
        return b.ts - a.ts;
      })
      .map(({ invoice, items, availableCapacity, unpaid }) => ({ invoice, items, availableCapacity, unpaid }));

    const totalCapacity = roundAlertDiscount(eligibleInvoices.reduce((s, e) => s + e.availableCapacity, 0));
    const remainingDebt = roundAlertDiscount(Math.max(0, Number(alertItem.remainingAmount || 0)));
    const maxAllowedDiscount = roundAlertDiscount(Math.min(remainingDebt, totalCapacity));
    const primaryInvoiceNumber = eligibleInvoices[0]?.invoice?.invoiceNumber
      ? String(eligibleInvoices[0].invoice.invoiceNumber).replace('#', '').trim()
      : String(alertItem.latestInvoiceNumber || '').replace('#', '').trim();

    setAlertDiscountTarget({
      alert: alertItem,
      eligibleInvoices,
      maxAllowedDiscount,
      primaryInvoiceNumber
    });
    setAlertDiscountInput(maxAllowedDiscount > 0 ? String(maxAllowedDiscount) : '');
    setAlertDiscountError(
      eligibleInvoices.length === 0
        ? 'لا توجد فاتورة قابلة للخصم لهذا العميل (المتبقي ناتج عن سند صرف بدون فاتورة).'
        : null
    );
  };

  const handleConfirmAlertDiscount = async () => {
    if (!alertDiscountTarget || isApplyingAlertDiscount) return;
    const trimmed = alertDiscountInput.trim();
    if (!trimmed || trimmed === '.') {
      setAlertDiscountError('يرجى إدخال قيمة رقمية صالحة.');
      return;
    }

    const parsed = Number(trimmed);
    if (isNaN(parsed) || !isFinite(parsed) || parsed <= 0) {
      setAlertDiscountError('يجب أن تكون قيمة الخصم أكبر من الصفر.');
      return;
    }

    if (alertDiscountTarget.eligibleInvoices.length === 0 || alertDiscountTarget.maxAllowedDiscount <= 0) {
      setAlertDiscountError('لا توجد فاتورة قابلة للخصم لهذا العميل.');
      return;
    }

    if (parsed > alertDiscountTarget.maxAllowedDiscount + 0.001) {
      setAlertDiscountError(`لا يمكن أن يتجاوز الخصم المبلغ المتبقي القابل للخصم (${alertDiscountTarget.maxAllowedDiscount} ${alertDiscountTarget.alert.currency || 'USD'}).`);
      return;
    }

    const discountToApply = Math.min(roundAlertDiscount(parsed), alertDiscountTarget.maxAllowedDiscount);
    if (isNaN(discountToApply) || !isFinite(discountToApply) || discountToApply <= 0) {
      setAlertDiscountError('قيمة الخصم غير صالحة.');
      return;
    }

    setIsApplyingAlertDiscount(true);
    setAlertDiscountError(null);

    try {
      let remainingToApply = discountToApply;
      const updatedInvoicesMap = new Map<string, { discount: number; totalCost: number }>();
      const mode = ProviderFactory.getMode();

      for (const entry of alertDiscountTarget.eligibleInvoices) {
        if (remainingToApply <= 0.00005) break;
        const inv = entry.invoice;
        if (!inv?.id) continue;

        const applyAmt = roundAlertDiscount(Math.min(remainingToApply, entry.availableCapacity));
        if (applyAmt <= 0) continue;

        const prevDiscount = Number(inv.discount !== undefined ? inv.discount : (inv as any).discountAmount || 0);
        const newDiscount = roundAlertDiscount(prevDiscount + applyAmt);

        const explicitType = String(inv.invoiceType || inv.templateType || inv.type || '').toLowerCase();
        const isSaleLike = explicitType.startsWith('sale_') || String(inv.invoiceNumber || '').startsWith('O-');

        let newTotalCost = 0;
        if (isSaleLike) {
          const baseTotal = Number(inv.totalCost !== undefined ? inv.totalCost : entry.availableCapacity);
          newTotalCost = Math.max(0, roundAlertDiscount(baseTotal - applyAmt));
        } else {
          newTotalCost = entry.items.length > 0
            ? calculateInvoiceBillableTotal({ ...inv, discount: newDiscount, tax: Number(inv.tax || 0) }, entry.items)
            : Math.max(0, roundAlertDiscount(Number(inv.totalCost || entry.availableCapacity) - applyAmt));
        }

        const nowIso = new Date().toISOString();
        try {
          await ProviderFactory.getProvider().updateDoc('invoices', inv.id, {
            discount: newDiscount,
            totalCost: newTotalCost,
            updatedAt: nowIso
          });
        } catch (provErr) {
          console.warn('Alert discount Provider update failed:', provErr);
        }

        if (mode !== 'LOCAL') {
          try {
            const invRef = doc(db, 'invoices', inv.id);
            await updateDoc(invRef, {
              discount: newDiscount,
              discountAmount: newDiscount,
              totalCost: newTotalCost,
              updatedAt: serverTimestamp()
            });
          } catch (fsErr) {
            console.warn('Alert discount Firestore update failed:', fsErr);
          }
        }

        try {
          await localDb.run(
            'UPDATE invoices SET discount = ?, totalCost = ?, updatedAt = ? WHERE id = ?',
            [newDiscount, newTotalCost, nowIso, inv.id]
          );
        } catch (sqlErr) {
          console.warn('Alert discount SQLite update failed:', sqlErr);
        }

        updatedInvoicesMap.set(String(inv.id), { discount: newDiscount, totalCost: newTotalCost });
        remainingToApply = roundAlertDiscount(remainingToApply - applyAmt);
      }

      if (updatedInvoicesMap.size > 0) {
        setInvoicesList(prev =>
          prev.map(inv => {
            const upd = inv?.id ? updatedInvoicesMap.get(String(inv.id)) : undefined;
            if (!upd) return inv;
            return {
              ...inv,
              discount: upd.discount,
              discountAmount: upd.discount,
              totalCost: upd.totalCost
            };
          })
        );
      }

      const appliedCustName = alertDiscountTarget.alert.customerName || '';
      const appliedCurr = alertDiscountTarget.alert.currency || 'USD';
      setAlertDiscountTarget(null);
      setAlertDiscountInput('');
      setAlertDiscountError(null);

      setSyncToast({
        message: `تم اعتماد خصم مسموح به (${discountToApply} ${appliedCurr}) للعميل ${appliedCustName} وتحديث الحساب وسجل الخصومات بنجاح`,
        type: 'success'
      });
      scheduleSyncToastClear(4500);
    } catch (err: any) {
      console.error('Failed to apply alert discount:', err);
      setAlertDiscountError(err?.message || 'حدث خطأ أثناء اعتماد الخصم.');
    } finally {
      setIsApplyingAlertDiscount(false);
    }
  };

  useEffect(() => {
    setMovementView('hub');
    setEntryExitView('hub');
  }, [activeTab]);

  useEffect(() => {
    document.dir = i18n.language === 'ar' ? 'rtl' : 'ltr';
  }, [i18n.language]);

  useEffect(() => {
    const applyTheme = () => {
      try {
        const settings = JSON.parse(localStorage.getItem('snd_settings') || '{}');
        const currentAppearance = settings.appearance !== undefined ? settings.appearance : 'auto';
        
        let isLight = false;
        if (currentAppearance === 'normal') {
          isLight = true;
        } else if (currentAppearance === 'dark') {
          isLight = false;
        } else {
          // 'auto' (حسب وضع الهاتف)
          const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
          isLight = !prefersDark;
        }

        if (isLight) {
          document.documentElement.classList.add('light-app');
          document.documentElement.classList.remove('dark');
          document.documentElement.style.colorScheme = 'light';
        } else {
          document.documentElement.classList.remove('light-app');
          document.documentElement.classList.add('dark');
          document.documentElement.style.colorScheme = 'dark';
        }
        const themeMeta = document.getElementById('app-theme-color');
        if (themeMeta) {
          themeMeta.setAttribute('content', isLight ? '#f8fafc' : '#0a0a0a');
        }
        setShowAlertsBell(settings.showAlertsBell !== false);
      } catch (e) {
        console.error("Theme apply failed", e);
      }
    };
    applyTheme();

    const mediaQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const handleMediaChange = () => {
      try {
        const settings = JSON.parse(localStorage.getItem('snd_settings') || '{}');
        const currentAppearance = settings.appearance !== undefined ? settings.appearance : 'auto';
        if (currentAppearance === 'auto') {
          applyTheme();
        }
      } catch (e) {}
    };

    if (mediaQuery) {
      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', handleMediaChange);
      } else if ((mediaQuery as any).addListener) {
        (mediaQuery as any).addListener(handleMediaChange);
      }
    }

    window.addEventListener('snd_settings_changed', applyTheme);
    return () => {
      window.removeEventListener('snd_settings_changed', applyTheme);
      if (mediaQuery) {
        if (mediaQuery.removeEventListener) {
          mediaQuery.removeEventListener('change', handleMediaChange);
        } else if ((mediaQuery as any).removeListener) {
          (mediaQuery as any).removeListener(handleMediaChange);
        }
      }
    };
  }, []);

  useEffect(() => {
    const init = async () => {
      try {
        // Check for session in localStorage
        const savedUser = sessionStorage.getItem('snd_user');
        if (savedUser) {
          setUser(JSON.parse(savedUser));
          checkAutoBackup();
        }

        // Fetch Shop Config with timeout/resilience
        // We'll try to get it, if it fails we just log it and proceed
        try {
          // Cleanup legacy 'shop' document from 'settings' collection
          try {
            await deleteDoc(doc(db, 'settings', 'shop'));
            await localDb.run("DELETE FROM settings WHERE id = 'shop'");
          } catch (cleanupErr) {
            console.warn("Could not cleanup legacy shop doc:", cleanupErr);
          }

          let loadedConfig: any = null;
          try {
            const localDetails = await localDb.query("SELECT * FROM company_details WHERE id = 'main_details' OR (shopName != '' AND shopName != 'اسم المؤسسة / المركز') ORDER BY CASE WHEN id = 'main_details' THEN 0 ELSE 1 END LIMIT 1");
            if (localDetails.values && localDetails.values.length > 0) {
              const det = localDetails.values[0];
              if ((det.name || det.shopName) && det.shopName !== 'اسم المؤسسة / المركز') {
                loadedConfig = det as ShopConfig;
                setShopConfig(loadedConfig);
              }
            }
          } catch (localErr) {}

          const shopSnap = await getDoc(doc(db, 'company_details', 'main_details'));
          if (shopSnap.exists()) {
            loadedConfig = { ...loadedConfig, ...shopSnap.data() as ShopConfig };
            setShopConfig(loadedConfig);
          } else if (!loadedConfig) {
            if (savedUser) setShowSetup(true);
          }
        } catch (shopErr) {
          console.warn("Failed to fetch shop config, might be offline:", shopErr);
        }

        // Ensure default admin exists - wrap in try to prevent blocking
        try {
          const adminDoc = await getDoc(doc(db, 'users', 'primary-admin'));
          if (!adminDoc.exists()) {
            await setDoc(doc(db, 'users', 'primary-admin'), {
              username: 'admin',
              password: 'admin',
              name: 'المدير العام',
              role: 'admin',
              isPrimary: true
            });
            console.log("Default admin created");
          }
        } catch (adminErr) {
          console.warn("Could not check/create admin, might be offline:", adminErr);
        }
        // Startup sync: lightweight outbox + realtime listener on initialized devices (25-table pull only on brand-new device)
        try {
          import('./data/SyncEngine').then(({ SyncEngine }) => {
            SyncEngine.runStartupSync().then(res => {
              console.log('[App Init] Startup sync finished:', res);
            }).catch(err => {
              console.warn('[App Init] Startup sync error:', err);
            });
          }).catch(() => {});
        } catch (_) {}
      } catch (e) {
        console.error("Initialization error", e);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  const handleLogin = async (loggedInUser: User) => {
    setUser(loggedInUser);
    sessionStorage.setItem('snd_user', JSON.stringify(loggedInUser));
    sessionStorage.setItem('snd_security_unlocked', 'true');
    
    // Flush outbox & ensure realtime cloud listener on login (avoid redundant 25-table full download)
    try {
      import('./data/SyncEngine').then(({ SyncEngine }) => {
        SyncEngine.runStartupSync().catch(() => {});
      }).catch(() => {});
    } catch (_) {}
    
    // Check if shop config exists in Cloud or SQLite before prompting for setup
    try {
      const shopSnap = await getDoc(doc(db, 'company_details', 'main_details'));
      if (shopSnap.exists()) {
        setShopConfig(shopSnap.data() as ShopConfig);
        setShowSetup(false);
        return;
      }
    } catch (e) {}

    try {
      const localDetails = await localDb.query("SELECT * FROM company_details WHERE id = 'main_details' OR (shopName != '' AND shopName != 'اسم المؤسسة / المركز') ORDER BY CASE WHEN id = 'main_details' THEN 0 ELSE 1 END LIMIT 1");
      if (localDetails.values && localDetails.values.length > 0) {
        const det = localDetails.values[0];
        if ((det.name || det.shopName) && det.id !== 'default-company') {
          setShopConfig(det as ShopConfig);
          setShowSetup(false);
          return;
        }
      }
    } catch (e) {}

    setShowSetup(true);
  };

  const handleSignOut = () => {
    setShowSignOutModal(true);
  };

  const confirmSignOut = async () => {
    if (user) {
      try {
        const devSnap = await getDocs(collection(db, 'user_devices'));
        const nowIso = new Date().toISOString();
        const uUsername = (user.username || '').toLowerCase().trim();
        const uName = (user.name || '').toLowerCase().trim();
        const uId = (user.id || '').toLowerCase().trim();

        for (const devDoc of devSnap.docs) {
          const d = { id: devDoc.id, ...devDoc.data() } as any;
          const dLinkedName = (d.linkedUserName || '').toLowerCase().trim();
          const dLinkedId = (d.linkedUserId || '').toLowerCase().trim();
          
          const isMatch = (
            (uUsername && dLinkedName === uUsername) ||
            (uName && dLinkedName === uName) ||
            (uId && dLinkedId === uId) ||
            (uUsername && dLinkedId === uUsername) ||
            (user.linked_device_id && (d.id === user.linked_device_id || d.serialImei === user.linked_device_id))
          );
          
          if (isMatch) {
            try {
              await updateDoc(doc(db, 'user_devices', devDoc.id), {
                lastLogout: nowIso,
                networkStatus: 'غير متصل'
              });
            } catch (err) {}
          }
        }
      } catch (e) {
        console.warn('Logout status update failed:', e);
      }
    }
    setUser(null);
    sessionStorage.removeItem('snd_user');
    sessionStorage.removeItem('snd_security_unlocked');
    sessionStorage.removeItem('alertsClosed');
    setShowSignOutModal(false);
  };

  const handleSetupComplete = (config: ShopConfig) => {
    setShopConfig(config);
    setShowSetup(false);
  };

  const checkAutoBackup = async () => {
    try {
      const settings = JSON.parse(localStorage.getItem('snd_settings') || '{}');
      if (!settings.autoBackup) return;

      const lastBackup = localStorage.getItem('last_auto_backup');
      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];

      if (lastBackup !== todayStr) {
        // Check if current time matches or passed the backupTime
        const [targetH, targetM] = settings.backupTime.split(':').map(Number);
        if (now.getHours() > targetH || (now.getHours() === targetH && now.getMinutes() >= targetM)) {
          await runBackup(settings.backupPath);
          localStorage.setItem('last_auto_backup', todayStr);
        }
      }
    } catch (e) {
      console.error("Auto backup check failed", e);
    }
  };

  const runBackup = async (path: string) => {
    try {
      // Mock backup: Get all firestore data and save as JSON
      const collections = ['invoices', 'customers', 'inventory_items'];
      const backupData: any = {};
      
      for (const col of collections) {
        const snap = await getDocs(collection(db, col));
        backupData[col] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      }

      await Filesystem.writeFile({
        path: `SND_App/Backups/backup_${new Date().getTime()}.json`,
        data: JSON.stringify(backupData),
        directory: Directory.Documents,
        recursive: true,
        encoding: Encoding.UTF8
      });
      console.log("Automatic backup completed successfully");
    } catch (e) {
      console.error("Backup execution failed", e);
    }
  };

  if (loading) {
    return (
      <div className="h-screen bg-[#f8fafc] dark:bg-[#0a0a0a] flex flex-col items-center justify-center gap-5 p-6">
        <div className="w-20 h-20 rounded-3xl overflow-hidden shadow-xl shadow-orange-600/20">
          <img
            src="/pwa-192x192.png"
            alt={i18n.language.startsWith('ar') ? 'إدارة مراكز الصيانة' : 'Maintenance Center'}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <h2 className="text-xl font-black text-slate-900 dark:text-white font-cairo">
          {i18n.language.startsWith('ar') ? 'إدارة مراكز الصيانة' : 'Maintenance Center'}
        </h2>
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
          className="w-10 h-10 border-4 border-orange-600 border-t-transparent rounded-full"
        />
      </div>
    );
  }

  if (!user) {
    return <Login onLogin={handleLogin} />;
  }

  if (showSetup) {
    return <SetupWizard onComplete={handleSetupComplete} />;
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return null;
      case 'device-intake':
        return (
          <DeviceIntakeHub 
            user={user} 
            onBack={goToDashboard}
            initialSubView={deviceIntakeInitialSubView}
            onNavigateToInspection={(inv) => {
              setInspectionInitialInvoice(inv);
              setActiveTab('inspection');
            }} 
          />
        );
      case 'device-exit':
        return <DeviceExitHub user={user} onBack={goToDashboard} />;
      case 'entry-exit':
        return <EntryExit onBack={goToDashboard} user={user} view={entryExitView} setView={setEntryExitView} />;
      case 'device-movement':
        return (
          <DeviceMovement
            onBack={goToDashboard}
            user={user}
            view={movementView}
            setView={setMovementView}
            onOpenIntake={() => {
              setVaultInitialProps(null);
              setDeviceIntakeInitialSubView('hub');
              setActiveTab('device-intake');
            }}
            onOpenExit={() => {
              setVaultInitialProps(null);
              setActiveTab('device-exit');
            }}
          />
        );
      case 'approval':
        return <ApprovalAndParts user={user} onBack={goToDashboard} initialSubTab={approvalInitialSubTab} onClearInitialProps={() => setApprovalInitialSubTab(undefined)} />;
      case 'inspection':
        return <Inspection user={user} onBack={goToDashboard} initialInvoice={inspectionInitialInvoice} />;
      case 'maintenance':
        return <Maintenance user={user} onBack={goToDashboard} />;
      case 'inventory':
        return <Inventory user={user} onBack={goToDashboard} initialMode={inventoryInitialMode} shopConfig={shopConfig} />;
      case 'reports':
        return <Reports user={user} onBack={goToDashboard} initialTarget={reportsInitialTarget} onClearInitialProps={() => setReportsInitialTarget(null)} />;
      case 'vault':
        return (
          <Vault 
            user={user} 
            shopConfig={shopConfig} 
            onBack={() => {
              setVaultInitialProps(null);
              goToDashboard();
            }} 
            initialSegment={vaultInitialProps?.segment}
            initialReportSubSegment={vaultInitialProps?.reportSubSegment}
            initialCustomerName={vaultInitialProps?.customerName}
            initialCustomerId={vaultInitialProps?.customerId}
            initialLiabilityCurrency={vaultInitialProps?.liabilityCurrency}
            initialShowAddModal={vaultInitialProps?.showAddModal}
            initialInvoiceNumber={vaultInitialProps?.invoiceNumber}
            initialInvoiceId={vaultInitialProps?.invoiceId}
            initialCategoryName={vaultInitialProps?.categoryName}
            initialNotes={vaultInitialProps?.initialNotes}
            initialTriggerKey={vaultInitialProps?.triggerKey}
            onClearInitialProps={() => setVaultInitialProps(null)}
            activeAlertsCount={activeAlerts.length}
            onShowAlerts={() => setShowAllAlertsModal(true)}
          />
        );
      case 'customers':
        return <Customers user={user} shopConfig={shopConfig} onBack={goToDashboard} initialShowAddModal={customersInitialAddModal} onClearInitialProps={() => setCustomersInitialAddModal(false)} />;
      case 'settings':
        return (
          <Settings 
            user={user} 
            shopConfig={shopConfig} 
            onShopConfigUpdate={setShopConfig} 
            onSignOut={() => setShowSignOutModal(true)} 
            onNavigateToAdvancedMaintenance={() => setActiveTab('advanced-database-maintenance')}
            initialTarget={settingsInitialTarget}
            onClearInitialProps={() => setSettingsInitialTarget(null)}
          />
        );
      case 'advanced-database-maintenance':
        const canViewAdvMaintenance = user?.isPrimary || user?.role === 'admin' || !!user?.permissions?.settings_advanced_maintenance?.view;
        if (!canViewAdvMaintenance) {
          return (
            <Settings 
              user={user} 
              shopConfig={shopConfig} 
              onShopConfigUpdate={setShopConfig} 
              onSignOut={() => setShowSignOutModal(true)} 
              onNavigateToAdvancedMaintenance={() => setActiveTab('advanced-database-maintenance')}
            />
          );
        }
        return <AdvancedDatabaseMaintenance onBack={() => setActiveTab('settings')} initialSection={advMaintInitialSection} onClearInitialProps={() => setAdvMaintInitialSection(undefined)} />;
      case 'search':
        return <SearchInvoice onBack={goToDashboard} user={user} initialTab={searchInitialTab} onClearInitialProps={() => setSearchInitialTab(undefined)} />;
      case 'device-management':
        return <DeviceManagement user={user} onBack={goToDashboard} shopConfig={shopConfig} initialSubview={deviceMgmtInitialSubview} onClearInitialProps={() => setDeviceMgmtInitialSubview(undefined)} />;
      case 'invoices':
        return (
          <InvoicesHub
            user={user}
            shopConfig={shopConfig}
            onBack={goToDashboard}
            initialState={invoicesReturnState}
            onOpenDeviceIntake={() => {
              setInvoicesReturnState(null);
              setOtherServicesReturnTab('dashboard');
              setDeviceIntakeInitialSubView('hub');
              setActiveTab('device-intake');
            }}
            onOpenDeviceExit={() => {
              setInvoicesReturnState(null);
              setOtherServicesReturnTab('dashboard');
              setActiveTab('device-exit');
            }}
            onOpenOtherService={(serviceType: OtherServiceInvoiceTarget, currentState) => {
              setInvoicesReturnState(currentState);
              setOtherServicesReturnTab('invoices');
              localStorage.setItem('otherServicesTab', serviceType);
              setActiveTab('other-services');
            }}
          />
        );
      case 'other-services':
        const storedTab = localStorage.getItem('otherServicesTab');
        let type: 'hub' | 'software' | 'maintenance' | 'parts' | 'purchase' | 'catalog' | 'stock' = 'hub';
        if (storedTab === 'software_services' || storedTab === 'software') type = 'software';
        if (storedTab === 'external_maintenance' || storedTab === 'maintenance') type = 'maintenance';
        if (storedTab === 'spare_parts' || storedTab === 'parts') type = 'parts';
        if (storedTab === 'purchase') type = 'purchase';
        if (storedTab === 'catalog') type = 'catalog';
        if (storedTab === 'stock') type = 'stock';
        const isFromInvoices = otherServicesReturnTab === 'invoices';
        return (
          <OtherServiceInvoice
            type={type}
            user={user}
            shopConfig={shopConfig}
            returnToInvoices={isFromInvoices}
            onBack={() => {
              if (isFromInvoices) {
                setOtherServicesReturnTab('dashboard');
                setActiveTab('invoices');
              } else {
                goToDashboard();
              }
            }}
          />
        );
      default:
        return null;
    }
  };

  return (
    <SecurityGuard>
      <div className={`min-h-screen bg-[#f8fafc] dark:bg-[#0a0a0a] text-slate-900 dark:text-gray-100 font-sans selection:bg-orange-500/30 ${i18n.language === 'ar' ? 'font-arabic' : ''}`} dir={i18n.language === 'ar' ? 'rtl' : 'ltr'}>
        <div className="flex h-screen overflow-hidden">
          {/* Desktop Sidebar */}
          <aside className="w-20 lg:w-72 bg-white dark:bg-[#0f0f0f] border-e border-slate-200/80 dark:border-white/5 flex-col hidden md:flex sticky top-0 h-screen transition-colors z-50">
          <div className="p-6 flex items-center lg:justify-start justify-center gap-3 border-b border-slate-100 dark:border-white/5">
            {shopConfig?.logoUrl ? (
              <img src={shopConfig.logoUrl} alt="Logo" referrerPolicy="no-referrer" className="w-10 h-10 rounded-xl object-contain shadow-sm" />
            ) : (
              <div className="w-10 h-10 rounded-xl overflow-hidden shadow-md shadow-orange-600/20 shrink-0">
                <img
                  src="/pwa-192x192.png"
                  alt={i18n.language.startsWith('ar') ? 'إدارة مراكز الصيانة' : 'Maintenance Center'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <span className="font-black text-xl tracking-tighter text-slate-900 dark:text-white hidden lg:block truncate">{shopConfig?.shopName || (i18n.language.startsWith('ar') ? 'إدارة مراكز الصيانة' : 'Maintenance Center')}</span>
          </div>

          <nav className="flex-1 px-4 py-5 space-y-1.5 overflow-y-auto">
            <NavItem active={activeTab === 'dashboard'} onClick={goToDashboard} icon={<LayoutDashboard size={22} />} label="الرئيسية" />
            <NavItem active={activeTab === 'settings'} onClick={() => { setVaultInitialProps(null); setActiveTab('settings'); }} icon={<SettingsIcon size={22} />} label="اعدادات" />
            <NavItem active={activeTab === 'device-intake'} onClick={() => { setVaultInitialProps(null); setDeviceIntakeInitialSubView('hub'); setActiveTab('device-intake'); }} icon={<ArrowDownToLine size={22} />} label="دخول أجهزة" />
            <NavItem active={activeTab === 'inspection'} onClick={() => { setVaultInitialProps(null); setActiveTab('inspection'); }} icon={<ClipboardCheck size={22} />} label="فحص" />
            <NavItem active={activeTab === 'approval'} onClick={() => { setVaultInitialProps(null); setActiveTab('approval'); }} icon={<Clock size={22} />} label="الموافقة" />
            <NavItem active={activeTab === 'maintenance'} onClick={() => { setVaultInitialProps(null); setActiveTab('maintenance'); }} icon={<Wrench size={22} />} label="صيانه" />
            <NavItem active={activeTab === 'device-exit'} onClick={() => { setVaultInitialProps(null); setActiveTab('device-exit'); }} icon={<ArrowUpFromLine size={22} />} label="خروج" />
            <NavItem active={activeTab === 'vault'} onClick={() => { setVaultInitialProps(null); setActiveTab('vault'); }} icon={<CircleDollarSign size={22} />} label="حسابات" />
            <NavItem active={activeTab === 'customers'} onClick={() => { setVaultInitialProps(null); setActiveTab('customers'); }} icon={<Users size={22} />} label="عملاء" />
            <NavItem active={activeTab === 'invoices'} onClick={() => { setVaultInitialProps(null); setInvoicesReturnState(null); setOtherServicesReturnTab('dashboard'); setActiveTab('invoices'); }} icon={<FileText size={22} />} label="فواتير" />
            <NavItem active={activeTab === 'inventory'} onClick={() => { setVaultInitialProps(null); setInventoryInitialMode('hub'); setActiveTab('inventory'); }} icon={<Package size={22} />} label="تقارير مخزون" />
          </nav>

          <div className="p-4 border-t border-slate-200/80 dark:border-white/5 space-y-2">
            <button 
              onClick={handleSignOut} 
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-red-500/10 hover:bg-red-600 text-red-600 dark:text-red-400 hover:text-white transition-all border border-red-500/20 group font-bold cursor-pointer"
              title={t('common.signOut')}
            >
              <LogOut size={20} className="group-hover:scale-110 transition-transform" />
            </button>
          </div>
        </aside>

        {/* Main View Area */}
        <main className="flex-1 flex flex-col relative bg-[#f8fafc] dark:bg-[#0a0a0a] overflow-hidden">
          {/* Top Bar */}
          <header className="sticky top-0 z-40 bg-[#0f0f0f]/80 backdrop-blur-xl border-b border-white/5 px-4 md:px-8 py-3 flex items-center justify-between min-h-[64px]">
            <div className="flex items-center gap-3">
              <div className="md:hidden flex items-center gap-2 -mr-1.5">
                 {shopConfig?.logoUrl ? (
                   <img src={shopConfig.logoUrl} alt="Logo" referrerPolicy="no-referrer" className="w-8 h-8 rounded-lg object-contain" />
                 ) : (
                   <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0">
                      <img
                        src="/pwa-192x192.png"
                        alt={i18n.language.startsWith('ar') ? 'إدارة مراكز الصيانة' : 'Maintenance Center'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                   </div>
                 )}
              </div>

              {activeTab !== 'dashboard' && (
                (() => {
                  const storedOtherTab = activeTab === 'other-services' ? localStorage.getItem('otherServicesTab') : null;
                  const isSubView = (activeTab === 'device-movement' && movementView !== 'hub') || 
                                    (activeTab === 'entry-exit' && entryExitView !== 'hub') ||
                                    (activeTab === 'other-services' && storedOtherTab && storedOtherTab !== 'hub');
                  return (
                    <button 
                      onClick={() => {
                        const handlers = (window as any).backHandlers || [];
                        if (handlers.length > 0) {
                          const topHandler = handlers[handlers.length - 1];
                          if (topHandler()) return;
                        }

                        if (activeTab === 'device-movement' && movementView !== 'hub') {
                          setMovementView('hub');
                        } else if (activeTab === 'entry-exit' && entryExitView !== 'hub') {
                          setEntryExitView('hub');
                        } else if (activeTab === 'other-services' && storedOtherTab && storedOtherTab !== 'hub') {
                          setOtherServicesReturnTab('dashboard');
                          setActiveTab('invoices');
                        } else {
                          goToDashboard();
                        }
                      }}
                      className="p-1.5 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-xl transition-all flex items-center justify-center border border-white/5 cursor-pointer"
                      title={isSubView ? "الرجوع للخلف" : "خروج للرئيسية"}
                    >
                      {isSubView ? (
                        <ArrowRight size={18} />
                      ) : (
                        <LogOut size={18} className="rotate-180 text-red-400" />
                      )}
                    </button>
                  );
                })()
              )}

              <h2 className="text-sm font-bold text-gray-300 tracking-wide font-cairo">
                {activeTab === 'invoices' ? 'صفحة الفواتير' :
                 activeTab === 'other-services' ? 'الخدمات الإضافية' :
                 activeTab === 'device-intake' ? (i18n.language === 'ar' ? 'صفحة الأجهزة الداخلة' : 'Device Intake') :
                 activeTab === 'device-exit' ? (i18n.language === 'ar' ? 'صفحة خروج أجهزة' : 'Device Exit') :
                 activeTab === 'device-management' ? 'إدارة الأجهزة' : 
                 activeTab === 'entry-exit' ? (
                   entryExitView === 'entry' ? 'دخول وخروج أجهزة - دخول أجهزة' :
                   entryExitView === 'exit' ? 'دخول وخروج أجهزة - خروج أجهزة' :
                   (i18n.language === 'ar' ? 'دخول وخروج أجهزة' : 'Device Entry & Exit')
                 ) :
                 activeTab === 'device-movement' ? (
                   movementView === 'inspection' ? 'قسم الصيانة - إجراء فحص' :
                   movementView === 'maintenance' ? 'قسم الصيانة - إجراء صيانة' :
                   movementView === 'approval' ? 'قسم الصيانة - انتظار الموافقة والقطع' :
                   (i18n.language === 'ar' ? 'قسم الصيانة' : 'Maintenance Department')
                 ) :
                 activeTab === 'inspection' ? (i18n.language === 'ar' ? 'فحص الأجهزة' : 'Inspection') :
                 activeTab === 'maintenance' ? (i18n.language === 'ar' ? 'صيانة الأجهزة' : 'Maintenance') :
                 activeTab === 'approval' ? (i18n.language === 'ar' ? 'انتظار الموافقة والقطع' : 'Approval & Parts') :
                 activeTab === 'vault' ? (i18n.language === 'ar' ? 'الحسابات' : 'Accounts') :
                 t(`common.${activeTab.replace(/-([a-z])/g, (g) => g[1].toUpperCase())}`)}
              </h2>
            </div>
            
            <div className="flex items-center gap-2 md:gap-4">


              <div className="relative inline-flex items-center">
                <button
                  onClick={handleSyncClick}
                  onDoubleClick={handleSyncDoubleClick}
                  onMouseDown={handleSyncPressStart}
                  onMouseUp={handleSyncPressEnd}
                  onMouseLeave={handleSyncPressEnd}
                  onTouchStart={handleSyncPressStart}
                  onTouchEnd={handleSyncPressEnd}
                  onTouchCancel={handleSyncPressEnd}
                  disabled={isSyncingAll || isAutoDownloading}
                  className={`p-2 rounded-xl transition-all relative border mr-1 cursor-pointer flex items-center justify-center select-none active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed ${
                    (isSyncingAll || isAutoDownloading)
                      ? (syncMode === 'advanced' || isAutoDownloading)
                        ? 'bg-purple-600/20 text-purple-400 border-purple-500/50 shadow-lg shadow-purple-900/30'
                        : 'bg-emerald-600/20 text-emerald-400 border-emerald-500/50 shadow-lg shadow-emerald-900/30'
                      : ProviderFactory.getMode() === 'CLOUD' 
                        ? 'bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 border-blue-500/20'
                        : ProviderFactory.getMode() === 'LOCAL'
                          ? 'bg-orange-500/10 hover:bg-orange-500/20 text-orange-500 border-orange-500/20'
                          : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 border-emerald-500/20'
                  }`}
                  title={
                    isAutoDownloading
                      ? 'جاري تنزيل ومزامنة البيانات من السحابة...'
                      : pendingSyncCount > 0
                        ? `ملفات/عمليات بانتظار المزامنة: ${pendingSyncCount} | ضغطة: مزامنة سريعة | ضغطة مزدوجة أو مطولة: مزامنة شاملة`
                        : 'ضغطة: مزامنة سريعة (صندوق التحديثات) | ضغطة مزدوجة أو مطولة: مزامنة شاملة'
                  }
                >
                  <RefreshCw size={18} className={(isSyncingAll || isAutoDownloading) ? "animate-spin" : ""} />
                  {pendingSyncCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-amber-600 text-white text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center shadow-sm theme-preserve-white font-mono z-10">
                      {pendingSyncCount > 99 ? '99+' : pendingSyncCount}
                    </span>
                  )}
                  {(isSyncingAll || isAutoDownloading) && (
                    <span className="absolute -bottom-1.5 -left-1.5 text-[8px] font-black px-1 rounded bg-black/90 text-amber-400 border border-amber-500/30 z-10">
                      {isAutoDownloading && !isSyncingAll ? 'تنزيل' : syncMode === 'advanced' ? 'شاملة' : 'سريعة'}
                    </span>
                  )}
                </button>

                {/* Small sync status indicator right next to the button */}
                {syncToast && (
                  <div className="absolute top-full mt-1.5 start-0 z-[60] pointer-events-none whitespace-nowrap">
                    <div className={`px-2.5 py-1 rounded-lg shadow-lg border flex items-center gap-1.5 text-[10px] font-bold font-cairo leading-tight ${
                      syncToast.type === 'error'
                        ? 'bg-red-50 dark:bg-red-950/95 text-red-500 dark:text-red-200 border-red-200 dark:border-red-500/40'
                        : syncToast.type === 'info'
                          ? 'bg-white dark:bg-[#161922] text-gray-200 border-white/15'
                          : 'bg-emerald-50 dark:bg-[#122316] text-emerald-500 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        syncToast.type === 'error'
                          ? 'bg-red-500'
                          : syncToast.type === 'info'
                            ? 'bg-orange-400'
                            : 'bg-emerald-500'
                      }`} />
                      <span>{syncToast.message}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Notification Bell */}
              {showAlertsBell && (
                <button
                  onClick={() => setShowAllAlertsModal(true)}
                  className="p-2 bg-white/5 hover:bg-orange-500/10 text-gray-300 hover:text-orange-400 rounded-xl transition-all relative border border-white/10 mr-1 cursor-pointer flex items-center justify-center"
                  title="التنبيهات والمستحقات"
                >
                  <Bell size={18} />
                  {activeAlerts.length > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-orange-600 text-white text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center shadow-sm theme-preserve-white">
                      {activeAlerts.length}
                    </span>
                  )}
                </button>
              )}

              <button
                onClick={() => setShowDataAuditModal(true)}
                className="p-2 bg-white/5 hover:bg-orange-500/10 text-gray-300 hover:text-orange-400 rounded-xl transition-all relative border border-white/10 mr-1 cursor-pointer flex items-center justify-center"
                title="تدقيق ومطابقة السجلات وتصحيح التضاربات"
              >
                <ShieldCheck size={18} />
              </button>

              <button onClick={handleSignOut} className="flex items-center gap-2 mr-1 md:mr-0 group relative cursor-pointer" title={t('common.signOut')}>
                <div className="text-right hidden sm:block group-hover:text-red-500 transition-colors">
                  <p className="text-[10px] font-bold text-gray-200 line-clamp-1">{user.name}</p>
                </div>
                <div className="w-8 h-8 rounded-full bg-white/5 border border-white/10 text-gray-200 group-hover:bg-red-600 group-hover:text-white group-hover:border-red-600 flex items-center justify-center transition-all relative">
                  <span className="absolute group-hover:opacity-0 transition-opacity font-black text-xs font-mono">{user.name.charAt(0)}</span>
                  <LogOut size={14} className="opacity-0 group-hover:opacity-100 absolute transition-opacity" />
                </div>
              </button>

              <div className="md:hidden flex items-center">
                 <button 
                   onClick={() => setActiveTab('settings')}
                   className="p-1.5 bg-white/5 hover:bg-white/10 rounded-full border border-white/10 transition-all text-gray-400 hover:text-white cursor-pointer"
                 >
                   <MoreVertical size={20} />
                 </button>
              </div>
            </div>
          </header>

          {/* Active Alerts Banner Area Removed */}

          {/* Tab Content */}
          <div className={`flex-1 ${activeTab === 'dashboard' ? 'overflow-hidden' : 'overflow-y-auto overscroll-contain'} ${['search', 'customers', 'invoices', 'inspection', 'maintenance', 'inventory', 'vault', 'device-movement', 'approval', 'entry-exit', 'device-intake', 'device-exit'].includes(activeTab) ? 'p-0 pb-28 md:pb-8' : 'p-4 md:p-8 pb-28 md:pb-8'}`}>
            <div className={`${['search', 'customers', 'invoices', 'inspection', 'maintenance', 'inventory', 'vault', 'device-movement', 'approval', 'entry-exit', 'device-intake', 'device-exit'].includes(activeTab) ? 'w-full' : 'max-w-7xl mx-auto'} min-h-full`}>
              {/* Keep Dashboard mounted permanently so returning to main screen is instantaneous */}
              <div className={activeTab === 'dashboard' ? 'block' : 'hidden'}>
                <Dashboard 
                  user={user}
                  onNavigate={(tab: any, subView?: any) => {
                    setVaultInitialProps(null);
                    setDeviceIntakeInitialSubView('hub');
                    setInvoicesReturnState(null);
                    setOtherServicesReturnTab('dashboard');
                    setInventoryInitialMode('hub');
                    clearDeepLinkInitialProps();
                    if (tab === 'entry-exit' && subView) {
                      setEntryExitView(subView);
                    }
                    setActiveTab(tab);
                  }}
                  onQuickNavigate={(target: QuickJumpTarget) => {
                    if (target.tab === 'alerts') {
                      setShowAllAlertsModal(true);
                      return;
                    }
                    setVaultInitialProps(null);
                    setInspectionInitialInvoice(null);
                    clearDeepLinkInitialProps();
                    setInventoryInitialMode(target.tab === 'inventory' && target.inventoryMode ? target.inventoryMode : 'hub');
                    setDeviceIntakeInitialSubView(target.tab === 'device-intake' && target.subView === 'entry' ? 'entry' : 'hub');

                    if (target.tab === 'other-services') {
                      localStorage.setItem('otherServicesTab', target.otherServicesTab || 'purchase');
                      setInvoicesReturnState({ showOtherServices: true, showManagement: false });
                      setOtherServicesReturnTab('invoices');
                    } else if (target.tab === 'invoices' && target.invoicesInitialState) {
                      setInvoicesReturnState({
                        showOtherServices: Boolean(target.invoicesInitialState.showOtherServices),
                        showManagement: Boolean(target.invoicesInitialState.showManagement)
                      });
                      setOtherServicesReturnTab('dashboard');
                    } else {
                      setInvoicesReturnState(null);
                      setOtherServicesReturnTab('dashboard');
                    }
                    if (target.tab === 'approval' && target.approvalSubTab) {
                      setApprovalInitialSubTab(target.approvalSubTab);
                    }
                    if (target.tab === 'device-management' && target.deviceMgmtSubview) {
                      setDeviceMgmtInitialSubview(target.deviceMgmtSubview);
                    }
                    if (target.tab === 'customers' && target.customersShowAddModal) {
                      setCustomersInitialAddModal(true);
                    }
                    if (target.tab === 'search' && target.searchTab) {
                      setSearchInitialTab(target.searchTab);
                    }
                    if (target.tab === 'reports' && (target.reportsSection || target.reportsSubView || target.reportsModal)) {
                      setReportsInitialTarget({
                        section: target.reportsSection,
                        subView: target.reportsSubView,
                        modal: target.reportsModal
                      });
                    }
                    if (target.tab === 'settings' && (
                      target.settingsTab ||
                      target.settingsGeneralSubTab ||
                      target.settingsCategoriesModal ||
                      target.settingsAccountingModal ||
                      target.settingsAdvancedModal ||
                      target.settingsAdvancedDbView
                    )) {
                      setSettingsInitialTarget({
                        tab: target.settingsTab,
                        generalSubTab: target.settingsGeneralSubTab,
                        categoriesModal: target.settingsCategoriesModal,
                        accountingModal: target.settingsAccountingModal,
                        advancedModal: target.settingsAdvancedModal,
                        advancedDbView: target.settingsAdvancedDbView
                      });
                    }
                    if (target.tab === 'advanced-database-maintenance' && target.advMaintenanceSection) {
                      setAdvMaintInitialSection(target.advMaintenanceSection);
                    }
                    if (target.tab === 'vault') {
                      setVaultInitialProps({
                        segment: target.vaultSegment || 'dashboard',
                        reportSubSegment: target.vaultReportSubSegment,
                        showAddModal: Boolean(target.vaultShowAddModal),
                        triggerKey: Date.now()
                      });
                    }
                    if (target.tab === 'device-movement') {
                      setMovementView('hub');
                    }
                    setActiveTab(target.tab);
                  }}
                  shopName={shopConfig?.shopName} 
                  fiscalYear={shopConfig?.fiscalYear} 
                  activeAlertsCount={activeAlerts.length} 
                  onShowAlerts={() => setShowAllAlertsModal(true)} 
                  resetTrigger={dashboardResetTrigger}
                />
              </div>
              {activeTab !== 'dashboard' && (
                <div key={activeTab} className="animate-in fade-in duration-100">
                  {renderContent()}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Navigation - Mobile Toolbar */}
          <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-[#0f0f0f]/95 border-t border-slate-200 dark:border-white/5 py-1 px-1 sm:px-2 flex items-center justify-between shadow-[0_-6px_24px_-8px_rgba(15,23,42,0.08)] dark:shadow-2xl mobile-bottom-nav" dir="rtl">
            {/* Right Group (3 items): دخول أجهزة + فحص + بحث سريع */}
            <div className="flex-1 flex items-center justify-around min-w-0">
              <MobileNavItem 
                active={activeTab === 'device-intake'} 
                onClick={() => { setDeviceIntakeInitialSubView('hub'); setActiveTab('device-intake'); }} 
                icon={<ArrowDownToLine size={20} />} 
                label="دخول أجهزة"
                colorClass="text-orange-600 dark:text-orange-400"
              />
              <MobileNavItem 
                active={activeTab === 'inspection'} 
                onClick={() => setActiveTab('inspection')} 
                icon={<ClipboardCheck size={20} />} 
                label="فحص"
                colorClass="text-orange-600 dark:text-orange-400"
              />
              <MobileNavItem 
                active={activeTab === 'search'} 
                onClick={() => { setSearchInitialTab(undefined); setActiveTab('search'); }} 
                icon={<Search size={20} />} 
                label="بحث سريع"
                colorClass="text-orange-600 dark:text-orange-400"
              />
            </div>

            {/* Exact Center: Main Dashboard Button */}
            <div className="relative -top-2.5 shrink-0 px-1 sm:px-2 z-10 flex flex-col items-center">
              <button 
                onClick={goToDashboard}
                className="w-13 h-13 bg-white dark:bg-[#1a1a1a] rounded-full flex flex-col items-center justify-center shadow-lg ring-4 ring-slate-100 dark:ring-[#0f0f0f] mobile-center-btn border border-slate-200 dark:border-white/10 cursor-pointer active:scale-95 transition-transform"
                title="الصفحة الرئيسية / العداد الرئيسي"
              >
                <div className="grid grid-cols-2 gap-[2px] w-[18px] h-[18px]">
                  <div className="bg-orange-600 rounded-[3px]"></div>
                  <div className="bg-orange-400 rounded-[3px]"></div>
                  <div className="bg-slate-400 dark:bg-slate-500 rounded-[3px]"></div>
                  <div className="bg-emerald-600 rounded-[3px]"></div>
                </div>
              </button>
            </div>

            {/* Left Group (3 items): الموافقة + صيانة + خروج أجهزة */}
            <div className="flex-1 flex items-center justify-around min-w-0">
              <MobileNavItem 
                active={activeTab === 'approval'} 
                onClick={() => setActiveTab('approval')} 
                icon={<Clock size={20} />} 
                label="الموافقة"
                colorClass="text-orange-600 dark:text-orange-400"
              />
              <MobileNavItem 
                active={activeTab === 'maintenance'} 
                onClick={() => setActiveTab('maintenance')} 
                icon={<Wrench size={20} />} 
                label="صيانة"
                colorClass="text-orange-600 dark:text-orange-400"
              />
              <MobileNavItem 
                active={activeTab === 'device-exit'} 
                onClick={() => setActiveTab('device-exit')} 
                icon={<ArrowUpFromLine size={20} />} 
                label="خروج أجهزة"
                colorClass="text-emerald-600 dark:text-emerald-400"
              />
            </div>
          </nav>
        </main>
      </div>
    </div>

    {/* Detailed Alerts Modal */}
    <AnimatePresence>
      {showAllAlertsModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-slate-950/50 dark:bg-black/80 font-cairo text-right" dir="rtl">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="relative w-full max-w-4xl bg-white dark:bg-[#0f0f0f] border border-slate-200 dark:border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
          >
            {/* Header */}
            <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-[#141414]">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-orange-500/10 text-orange-600 dark:text-orange-400 rounded-xl">
                  <Bell size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">إشعارات التنبيه والضمان والمستحقات</h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">تتبع الفواتير المتأخرة وضمانات الأجهزة النشطة والمنتهية حديثاً.</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowAllAlertsModal(false);
                  setSettleInvoice(null);
                }}
                className="p-2 hover:bg-slate-200/70 dark:hover:bg-white/5 text-slate-500 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white rounded-xl transition-all cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Tabs Selection */}
            <div className="flex border border-slate-200 dark:border-white/5 bg-slate-100 dark:bg-[#121212] p-1 gap-1 m-4 rounded-xl">
              <button
                onClick={() => {
                  setAlertsTab('outstanding');
                  setSettleInvoice(null);
                }}
                className={`flex-1 py-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  alertsTab === 'outstanding'
                    ? 'bg-orange-600 text-white font-black shadow-sm theme-preserve-white'
                    : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5'
                }`}
              >
                <CircleDollarSign size={16} />
                الفواتير المستحقة والديون ({activeAlerts.filter(a => a.type === 'outstanding').length})
              </button>
              <button
                onClick={() => {
                  setAlertsTab('warranty');
                  setSettleInvoice(null);
                }}
                className={`flex-1 py-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  alertsTab === 'warranty'
                    ? 'bg-orange-600 text-white font-black shadow-sm theme-preserve-white'
                    : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5'
                }`}
              >
                <Clock size={16} />
                متابعة صلاحية الضمان ({activeAlerts.filter(a => a.type.startsWith('warranty')).length})
              </button>
            </div>

            {/* Modal Body / Tab Content */}
            <div className="flex-1 overflow-y-auto p-6 min-h-[300px]">
              {alertsTab === 'outstanding' ? (
                /* Outstanding Invoices & Debts Tab */
                <div>
                  {activeAlerts.filter(a => a.type === 'outstanding').length === 0 ? (
                    <div className="text-center py-12 text-gray-400">
                      <CheckCircle size={48} className="text-emerald-500 mx-auto mb-3 opacity-60" />
                      <p className="font-bold text-sm">ممتاز! لا توجد فواتير معلقة أو ديون غير مسددة حالياً.</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Search & Sort Controls Bar */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 bg-white/[0.02] border border-white/5 rounded-2xl">
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="p-1.5 bg-amber-500/10 text-amber-500 rounded-lg">
                            <Users size={16} />
                          </div>
                          <span className="text-xs sm:text-sm font-black text-white font-cairo">
                            العملاء ذوو الذمم والمستحقات ({getProcessedOutstandingAlerts().length})
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-1 sm:justify-end">
                          {/* Search input field: by customer name or invoice number */}
                          <div className="relative flex-1 sm:max-w-xs">
                            <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                            <input
                              type="text"
                              value={alertsSearchQuery}
                              onChange={(e) => setAlertsSearchQuery(e.target.value)}
                              placeholder="بحث بالاسم أو رقم الفاتورة..."
                              className="w-full bg-[#161616] border border-white/10 focus:border-amber-500/50 rounded-xl pr-8 pl-8 py-2 text-xs text-white placeholder-gray-500 outline-none transition-all font-cairo shadow-inner"
                            />
                            {alertsSearchQuery && (
                              <button
                                type="button"
                                onClick={() => setAlertsSearchQuery('')}
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white p-0.5 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
                                title="تفريغ البحث"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>

                          {/* Small icon sort filter ("رمز صغير") */}
                          <div className="relative shrink-0">
                            <button
                              type="button"
                              onClick={() => setShowAlertsSortDropdown(!showAlertsSortDropdown)}
                              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
                                showAlertsSortDropdown 
                                  ? 'bg-amber-500 text-black border-amber-500 shadow-md shadow-amber-500/20 font-bold' 
                                  : 'bg-white/5 hover:bg-amber-500/20 text-gray-300 hover:text-amber-400 border-white/10'
                              }`}
                              title={`ترتيب: ${
                                alertsSortType === 'alpha' ? (alertsSortDir === 'asc' ? 'الاسم (أ - ي)' : 'الاسم (ي - أ)') :
                                alertsSortType === 'date' ? (alertsSortDir === 'desc' ? 'الأحدث تسجيلاً' : 'الأقدم تسجيلاً') :
                                (alertsSortDir === 'desc' ? 'المديونية الأعلى' : 'المديونية الأقل')
                              }`}
                            >
                              <ArrowUpDown size={15} />
                            </button>

                            {/* Dropdown Menu with Backdrop */}
                            {showAlertsSortDropdown && (
                              <>
                                <div 
                                  className="fixed inset-0 z-40" 
                                  onClick={() => setShowAlertsSortDropdown(false)} 
                                />
                                <div className="absolute z-50 left-0 mt-2 bg-[#1a1a1a] border border-white/10 rounded-2xl shadow-2xl p-1.5 w-56 space-y-1">
                                  <div className="px-3 py-1.5 text-[10px] text-gray-400 font-bold border-b border-white/5">
                                    خيارات ترتيب المستحقات:
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAlertsSortType('alpha');
                                      setAlertsSortDir('asc');
                                      setShowAlertsSortDropdown(false);
                                    }}
                                    className={`w-full text-right px-3 py-2 text-xs rounded-xl font-bold font-cairo transition-colors cursor-pointer flex items-center justify-between ${
                                      alertsSortType === 'alpha' && alertsSortDir === 'asc' ? 'bg-amber-500 text-black' : 'text-gray-300 hover:bg-white/10'
                                    }`}
                                  >
                                    <span>حسب الاسم (أ إلى ي)</span>
                                    <span className="text-[10px] opacity-75">أ - ي</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAlertsSortType('alpha');
                                      setAlertsSortDir('desc');
                                      setShowAlertsSortDropdown(false);
                                    }}
                                    className={`w-full text-right px-3 py-2 text-xs rounded-xl font-bold font-cairo transition-colors cursor-pointer flex items-center justify-between ${
                                      alertsSortType === 'alpha' && alertsSortDir === 'desc' ? 'bg-amber-500 text-black' : 'text-gray-300 hover:bg-white/10'
                                    }`}
                                  >
                                    <span>حسب الاسم (ي إلى أ)</span>
                                    <span className="text-[10px] opacity-75">ي - أ</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAlertsSortType('date');
                                      setAlertsSortDir('desc');
                                      setShowAlertsSortDropdown(false);
                                    }}
                                    className={`w-full text-right px-3 py-2 text-xs rounded-xl font-bold font-cairo transition-colors cursor-pointer flex items-center justify-between ${
                                      alertsSortType === 'date' && alertsSortDir === 'desc' ? 'bg-amber-500 text-black' : 'text-gray-300 hover:bg-white/10'
                                    }`}
                                  >
                                    <span>حسب الأحدث (تاريخ التسجيل)</span>
                                    <span className="text-[10px] opacity-75">الأحدث</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAlertsSortType('date');
                                      setAlertsSortDir('asc');
                                      setShowAlertsSortDropdown(false);
                                    }}
                                    className={`w-full text-right px-3 py-2 text-xs rounded-xl font-bold font-cairo transition-colors cursor-pointer flex items-center justify-between ${
                                      alertsSortType === 'date' && alertsSortDir === 'asc' ? 'bg-amber-500 text-black' : 'text-gray-300 hover:bg-white/10'
                                    }`}
                                  >
                                    <span>حسب الأقدم (تاريخ التسجيل)</span>
                                    <span className="text-[10px] opacity-75">الأقدم</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAlertsSortType('debt');
                                      setAlertsSortDir('desc');
                                      setShowAlertsSortDropdown(false);
                                    }}
                                    className={`w-full text-right px-3 py-2 text-xs rounded-xl font-bold font-cairo transition-colors cursor-pointer flex items-center justify-between ${
                                      alertsSortType === 'debt' && alertsSortDir === 'desc' ? 'bg-amber-500 text-black' : 'text-gray-300 hover:bg-white/10'
                                    }`}
                                  >
                                    <span>حسب المديونية الأعلى (الأكثر أولاً)</span>
                                    <span className="text-[10px] opacity-75">الأعلى</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAlertsSortType('debt');
                                      setAlertsSortDir('asc');
                                      setShowAlertsSortDropdown(false);
                                    }}
                                    className={`w-full text-right px-3 py-2 text-xs rounded-xl font-bold font-cairo transition-colors cursor-pointer flex items-center justify-between ${
                                      alertsSortType === 'debt' && alertsSortDir === 'asc' ? 'bg-amber-500 text-black' : 'text-gray-300 hover:bg-white/10'
                                    }`}
                                  >
                                    <span>حسب المديونية الأقل (الأقل أولاً)</span>
                                    <span className="text-[10px] opacity-75">الأقل</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Content: Results Table or Empty Search Result */}
                      {getProcessedOutstandingAlerts().length === 0 ? (
                        <div className="text-center py-12 text-gray-400 bg-white/[0.01] border border-white/5 rounded-2xl">
                          <AlertCircle size={40} className="text-amber-500 mx-auto mb-3 opacity-60" />
                          <p className="font-bold text-sm text-gray-200">لا توجد نتائج مطابقة لبحثك "{alertsSearchQuery}"</p>
                          <p className="text-xs text-gray-500 mt-1">تأكد من كتابة الاسم أو رقم الفاتورة بشكل صحيح أو قم بتفريغ حقل البحث.</p>
                          <button
                            type="button"
                            onClick={() => setAlertsSearchQuery('')}
                            className="mt-3 px-3.5 py-1.5 bg-white/5 hover:bg-white/10 text-amber-400 text-xs rounded-xl font-bold transition-all border border-white/10 cursor-pointer"
                          >
                            مسح نص البحث
                          </button>
                        </div>
                      ) : (
                        /* Table of Customers with Outstanding Balances */
                        <div className="overflow-x-auto border border-white/5 rounded-2xl">
                          <table className="w-full text-right border-collapse">
                          <thead>
                            <tr className="bg-white/5 border-b border-white/5 text-gray-400 text-xs font-bold">
                              <th 
                                onClick={() => handleAlertsSortClick('date')} 
                                className="p-4 cursor-pointer hover:text-white transition-colors"
                              >
                                رقم العميل / الفاتورة {alertsSortType === 'date' && (alertsSortDir === 'asc' ? '▲' : '▼')}
                              </th>
                              <th 
                                onClick={() => handleAlertsSortClick('alpha')} 
                                className="p-4 cursor-pointer hover:text-white transition-colors"
                              >
                                اسم العميل {alertsSortType === 'alpha' && (alertsSortDir === 'asc' ? '▲' : '▼')}
                              </th>
                              <th className="p-4">إجمالي الحساب</th>
                              <th className="p-4">المدفوع</th>
                              <th 
                                onClick={() => handleAlertsSortClick('debt')} 
                                className="p-4 cursor-pointer hover:text-white transition-colors"
                              >
                                المتبقي المطلوب {alertsSortType === 'debt' && (alertsSortDir === 'asc' ? '▲' : '▼')}
                              </th>
                              <th className="p-4 text-center">الإجراءات</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5 text-xs">
                            {getProcessedOutstandingAlerts().map((a, idx) => (
                              <tr key={`${a.id || 'outstanding'}-${idx}`} className="hover:bg-white/[0.02] transition-colors">
                                <td className="p-4 font-mono font-bold text-white">
                                  {a.customerNumber ? `#${a.customerNumber}` : a.latestInvoiceNumber ? `#${a.latestInvoiceNumber}` : '-'}
                                </td>
                                <td className="p-4">
                                  <div className="font-bold text-gray-200">{a.customerName}</div>
                                  {a.companyName && <div className="text-[10px] text-gray-400">{a.companyName}</div>}
                                </td>
                                <td className="p-4 text-gray-300 font-mono font-bold">
                                  {Number(a.totalCost || 0).toLocaleString('en-US')} <span className="text-[10px] opacity-75 font-sans">{a.currency}</span>
                                </td>
                                <td className="p-4 text-emerald-400 font-mono font-bold">
                                  {Number(a.amountPaid || 0).toLocaleString('en-US')} <span className="text-[10px] opacity-75 font-sans">{a.currency}</span>
                                </td>
                                <td className="p-4 text-amber-500 font-mono font-black text-sm">
                                  {Number(a.remainingAmount || 0).toLocaleString('en-US')} <span className="text-[10px] opacity-75 font-sans">{a.currency}</span>
                                </td>
                                <td className="p-4">
                                  <div className="flex items-center justify-center gap-2">
                                    {/* زر تسديد دفعة */}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const targetCustId = a.customerId ? String(a.customerId).trim() : '';
                                        const targetCustName = (a.customerName || '').trim().toLowerCase();

                                        const custInvoices = invoicesList.filter(inv => {
                                          if (inv.customerId && targetCustId) return String(inv.customerId).trim() === targetCustId;
                                          if (!inv.customerId && targetCustName) return String(inv.customerName || '').trim().toLowerCase() === targetCustName;
                                          return false;
                                        });

                                        const custTxs = transactionsList.filter(tx => {
                                          if (tx.isReversed || tx.isReversal || tx.status === 'reversed' || tx.status === 'reversal') return false;
                                          if (tx.type !== 'receipt' && tx.type !== 'invoice_payment') return false;
                                          if (tx.customerId && targetCustId) return String(tx.customerId).trim() === targetCustId;
                                          if (!tx.customerId && targetCustName) return String(tx.customerName || '').trim().toLowerCase() === targetCustName;
                                          return false;
                                        });

                                        const unpaidMaintenanceInvs: any[] = [];
                                        const unpaidOtherServiceInvs: any[] = [];

                                        custInvoices.forEach(inv => {
                                          const explicitType = String(inv.invoiceType || inv.templateType || inv.type || '').toLowerCase();
                                          const invNumRaw = String(inv.invoiceNumber || '').replace(/^#/, '').trim();
                                          let isPurchase =
                                            explicitType === 'purchase' ||
                                            explicitType.startsWith('purchase') ||
                                            inv.type === 'purchase' ||
                                            invNumRaw.toUpperCase().startsWith('PUR-') ||
                                            invNumRaw.toUpperCase().startsWith('DIS-');
                                          if (inv.notes && (inv.notes.includes('شراء') || inv.notes.includes('مورد') || inv.notes.includes('مشتريات'))) {
                                            isPurchase = true;
                                          }
                                          if (isPurchase) return;

                                          const invItems = itemsList.filter(it => (inv.id && it.invoiceId ? it.invoiceId === inv.id : it.invoiceNumber === inv.invoiceNumber));
                                          const actualCost = getInvoiceActualCost(invItems, inv);
                                          if (actualCost <= 0.05) return;

                                          const linkedPaid = custTxs
                                            .filter(tx => (inv.id && tx.invoiceId && tx.invoiceId === inv.id) || (invNumRaw && String(tx.invoiceNumber || '').replace(/^#/, '').trim() === invNumRaw))
                                            .reduce((sum, tx) => {
                                              const lAmt = (tx.liabilityAmount !== undefined && tx.liabilityAmount !== null && !isNaN(Number(tx.liabilityAmount)))
                                                ? Number(tx.liabilityAmount)
                                                : Math.abs(Number(tx.amount || 0));
                                              return sum + lAmt;
                                            }, 0);

                                          const effectivePaid = Math.max(Number(inv.amountPaid || 0), linkedPaid);
                                          if (actualCost - effectivePaid <= 0.05) return;

                                          const isOtherService = explicitType.startsWith('sale_') || invNumRaw.toUpperCase().startsWith('O-');
                                          if (isOtherService) {
                                            unpaidOtherServiceInvs.push(inv);
                                          } else {
                                            unpaidMaintenanceInvs.push(inv);
                                          }
                                        });

                                        const isSingleMaintenanceInvoice =
                                          unpaidOtherServiceInvs.length === 0 && unpaidMaintenanceInvs.length === 1;

                                        const targetInv = isSingleMaintenanceInvoice ? unpaidMaintenanceInvs[0] : null;
                                        const targetInvNumber = targetInv
                                          ? String(targetInv.invoiceNumber || '').replace(/^#/, '').trim()
                                          : '';
                                        const targetInvId = targetInv?.id || '';

                                        const categoryName = isSingleMaintenanceInvoice ? 'سداد فاتورة صيانة' : 'دفعة تحت الحساب';
                                        const initialNotes = isSingleMaintenanceInvoice
                                          ? (targetInvNumber ? `سداد فاتورة صيانة رقم ${targetInvNumber}` : 'سداد فاتورة صيانة')
                                          : 'دفعة تحت الحساب';

                                        setShowAllAlertsModal(false);
                                        setVaultInitialProps({
                                          segment: 'receipt',
                                          showAddModal: true,
                                          customerName: a.customerName,
                                          customerId: a.customerId,
                                          liabilityCurrency: a.currency,
                                          invoiceNumber: targetInvNumber,
                                          invoiceId: targetInvId,
                                          categoryName,
                                          initialNotes,
                                          triggerKey: Date.now()
                                        });
                                        setActiveTab('vault');
                                      }}
                                      className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500 text-amber-400 hover:text-black rounded-xl text-xs font-black transition-all cursor-pointer border border-amber-500/20 shadow-sm flex items-center gap-1.5"
                                      title="تسديد دفعة / فتح سند قبض جديد"
                                    >
                                      <CircleDollarSign size={14} />
                                      <span>تسديد دفعة</span>
                                    </button>

                                    {/* زر خصم */}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAlertDiscount(a)}
                                      className="px-2.5 py-1.5 bg-purple-500/10 hover:bg-purple-600 text-purple-400 hover:text-white rounded-xl text-xs font-black transition-all cursor-pointer border border-purple-500/20 shadow-sm flex items-center gap-1"
                                      title="اعتماد خصم مسموح به وتصفية المتبقي"
                                    >
                                      <Percent size={13} />
                                      <span>خصم</span>
                                    </button>

                                    {/* زر استعراض */}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenCustomerStatement(a)}
                                      className="px-3 py-1.5 bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer border border-white/10 flex items-center gap-1.5"
                                      title="معاينة كشف حساب العميل"
                                    >
                                      <Eye size={14} />
                                      <span>استعراض</span>
                                    </button>

                                    {/* زر تذكير سداد */}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!a.customerPhone) {
                                          alert('لا يوجد رقم هاتف مسجل لهذا العميل');
                                          return;
                                        }
                                        sendUniversalReminder({
                                          customerName: a.customerName,
                                          phone: a.customerPhone,
                                          amount: a.remainingAmount,
                                          currency: a.currency || 'USD',
                                          invoiceNumber: a.latestInvoiceNumber || '',
                                          hasWhatsapp: a.hasWhatsapp !== undefined ? a.hasWhatsapp : true,
                                          countryCode: shopConfig?.countryCode,
                                          shopName: shopConfig?.shopName
                                        });
                                      }}
                                      className="p-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-xl transition-all border border-emerald-500/20 cursor-pointer"
                                      title="إرسال تذكير سداد عبر واتساب أو SMS"
                                    >
                                      <MessageCircle size={15} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* Warranty Tracking Tab */
                <div>
                  {activeAlerts.filter(a => a.type.startsWith('warranty')).length === 0 ? (
                    <div className="text-center py-12 text-gray-400">
                      <CheckCircle size={48} className="text-emerald-500 mx-auto mb-3 opacity-60" />
                      <p className="font-bold text-sm">لا توجد تنبيهات لضمانات أجهزة منتهية أو على وشك الانتهاء حالياً.</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Search Bar for Warranty */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 bg-white/[0.02] border border-white/5 rounded-2xl">
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="p-1.5 bg-amber-500/10 text-amber-500 rounded-lg">
                            <Clock size={16} />
                          </div>
                          <span className="text-xs sm:text-sm font-black text-white font-cairo">
                            الأجهزة الخاضعة لمتابعة الضمان ({getProcessedWarrantyAlerts().length})
                          </span>
                        </div>

                        <div className="relative flex-1 sm:max-w-xs">
                          <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                          <input
                            type="text"
                            value={alertsSearchQuery}
                            onChange={(e) => setAlertsSearchQuery(e.target.value)}
                            placeholder="بحث بالاسم أو رقم الفاتورة أو الجهاز..."
                            className="w-full bg-[#161616] border border-white/10 focus:border-amber-500/50 rounded-xl pr-8 pl-8 py-2 text-xs text-white placeholder-gray-500 outline-none transition-all font-cairo shadow-inner"
                          />
                          {alertsSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setAlertsSearchQuery('')}
                              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white p-0.5 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
                              title="تفريغ البحث"
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      {getProcessedWarrantyAlerts().length === 0 ? (
                        <div className="text-center py-12 text-gray-400 bg-white/[0.01] border border-white/5 rounded-2xl">
                          <AlertCircle size={40} className="text-amber-500 mx-auto mb-3 opacity-60" />
                          <p className="font-bold text-sm text-gray-200">لا توجد أجهزة مطابقة لبحثك "{alertsSearchQuery}"</p>
                          <p className="text-xs text-gray-500 mt-1">تأكد من كتابة اسم العميل، الجهاز، أو رقم الفاتورة بشكل صحيح أو قم بتفريغ حقل البحث.</p>
                          <button
                            type="button"
                            onClick={() => setAlertsSearchQuery('')}
                            className="mt-3 px-3.5 py-1.5 bg-white/5 hover:bg-white/10 text-amber-400 text-xs rounded-xl font-bold transition-all border border-white/10 cursor-pointer"
                          >
                            مسح نص البحث
                          </button>
                        </div>
                      ) : (
                        <div className="overflow-x-auto border border-white/5 rounded-2xl">
                          <table className="w-full text-right border-collapse">
                            <thead>
                              <tr className="bg-white/5 border-b border-white/5 text-gray-400 text-xs font-bold">
                                <th className="p-4">نوع وجهاز الصيانة</th>
                                <th className="p-4">الفاتورة المرجعية</th>
                                <th className="p-4 text-center">حالة الضمان</th>
                                <th className="p-4 text-center">تاريخ انتهاء الضمان</th>
                                <th className="p-4 text-center">الإجراء</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5 text-xs">
                              {getProcessedWarrantyAlerts()
                                .map((a, idx) => (
                                  <tr key={`${a.id || 'warranty'}-${idx}`} className="hover:bg-white/[0.01] transition-colors">
                                    <td className="p-4 text-white font-bold">
                                      <span className="text-amber-500 text-[10px] bg-amber-500/10 px-2 py-0.5 rounded-md ml-2">{a.deviceType}</span>
                                      {a.deviceName}
                                      {a.customerName && <span className="text-[10px] text-gray-400 block mt-0.5">{a.customerName}</span>}
                                    </td>
                                    <td className="p-4 font-mono font-bold text-gray-300">#{a.invoiceNumber || '-'}</td>
                                    <td className="p-4 text-center">
                                      <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black ${
                                        a.type === 'warranty_soon'
                                          ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                          : 'bg-red-500/10 text-red-400 border border-red-500/20'
                                      }`}>
                                        {a.type === 'warranty_soon' ? 'ينتهي قريباً جداً' : 'منتهي الصلاحية'}
                                      </span>
                                    </td>
                                    <td className="p-4 text-center text-gray-400 font-bold">{a.expiryDate}</td>
                                    <td className="p-4 text-center">
                                      <button
                                        onClick={() => {
                                          setShowAllAlertsModal(false);
                                          setActiveTab('search');
                                        }}
                                        className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                                      >
                                        تفاصيل الفاتورة
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-6 border-t border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-[#141414] text-left">
              <button
                onClick={() => {
                  setShowAllAlertsModal(false);
                  setSettleInvoice(null);
                }}
                className="p-2.5 bg-slate-200/70 dark:bg-white/5 hover:bg-red-500/10 text-slate-600 dark:text-gray-400 hover:text-red-500 rounded-xl transition-all border border-slate-200 dark:border-white/5 cursor-pointer"
                title="إغلاق التنبيهات"
              >
                <X size={20} />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>

    {/* Alert Quick Discount Modal */}
    {alertDiscountTarget && (() => {
      const trimmedVal = alertDiscountInput.trim();
      const parsedVal = Number(trimmedVal);
      const isValidNumber =
        trimmedVal !== '' &&
        trimmedVal !== '.' &&
        !isNaN(parsedVal) &&
        isFinite(parsedVal) &&
        parsedVal > 0;
      const exceedsMax =
        isValidNumber && parsedVal > alertDiscountTarget.maxAllowedDiscount + 0.001;
      const canConfirm =
        !isApplyingAlertDiscount &&
        isValidNumber &&
        !exceedsMax &&
        alertDiscountTarget.eligibleInvoices.length > 0 &&
        alertDiscountTarget.maxAllowedDiscount > 0;

      const curr = alertDiscountTarget.alert.currency || 'USD';

      return (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          dir="rtl"
          onClick={() => {
            if (!isApplyingAlertDiscount) {
              setAlertDiscountTarget(null);
              setAlertDiscountError(null);
            }
          }}
        >
          <div
            className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-2xl w-full max-w-sm p-5 shadow-2xl space-y-4 font-cairo"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-purple-500/10 border border-purple-500/20 text-purple-400 rounded-xl">
                  <Percent size={17} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">اعتماد خصم مسموح به</h3>
                  <p className="text-[10px] text-slate-500 dark:text-gray-400">يُسجل في سجل الخصومات ويُخفض من المتبقي</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isApplyingAlertDiscount}
                onClick={() => {
                  setAlertDiscountTarget(null);
                  setAlertDiscountError(null);
                }}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="إلغاء"
              >
                <X size={16} />
              </button>
            </div>

            <div className="bg-slate-100 dark:bg-black/30 border border-slate-200 dark:border-white/5 rounded-xl p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-gray-400">العميل:</span>
                <span className="font-bold text-slate-900 dark:text-white truncate">
                  {alertDiscountTarget.alert.customerName}
                  {alertDiscountTarget.alert.customerNumber ? ` (#${alertDiscountTarget.alert.customerNumber})` : ''}
                </span>
              </div>
              {alertDiscountTarget.primaryInvoiceNumber && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-gray-400">رقم الفاتورة:</span>
                  <span className="font-mono font-bold text-amber-500">
                    #{alertDiscountTarget.primaryInvoiceNumber}
                    {alertDiscountTarget.eligibleInvoices.length > 1 ? ` (+${alertDiscountTarget.eligibleInvoices.length - 1})` : ''}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-white/5">
                <span className="text-slate-500 dark:text-gray-400">المتبقي على العميل:</span>
                <span className="font-mono font-black text-amber-500" dir="ltr">
                  {Number(alertDiscountTarget.alert.remainingAmount || 0).toLocaleString('en-US')} {curr}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-gray-300">
                قيمة الخصم ({curr}):
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                lang="en"
                autoFocus
                disabled={isApplyingAlertDiscount || alertDiscountTarget.eligibleInvoices.length === 0}
                value={alertDiscountInput}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const cleaned = sanitizeAlertDiscountInput(e.target.value);
                  setAlertDiscountInput(cleaned);
                  setAlertDiscountError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canConfirm) {
                    handleConfirmAlertDiscount();
                  }
                }}
                placeholder="0.00"
                className="w-full bg-white dark:bg-[#111111] border border-slate-300 dark:border-white/15 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-base font-mono font-black text-purple-600 dark:text-purple-400 text-center outline-none transition-all disabled:opacity-50"
              />
              {exceedsMax && (
                <p className="text-[11px] font-bold text-rose-500">
                  القيمة المدخلة تتجاوز الحد القابل للخصم ({alertDiscountTarget.maxAllowedDiscount} {curr}).
                </p>
              )}
              {alertDiscountError && (
                <p className="text-[11px] font-bold text-rose-500">{alertDiscountError}</p>
              )}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={!canConfirm}
                onClick={handleConfirmAlertDiscount}
                className="flex-1 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:bg-gray-600/40 disabled:text-gray-400 disabled:cursor-not-allowed text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-purple-600/20"
              >
                {isApplyingAlertDiscount ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                <span>موافق</span>
              </button>
              <button
                type="button"
                disabled={isApplyingAlertDiscount}
                onClick={() => {
                  setAlertDiscountTarget(null);
                  setAlertDiscountError(null);
                }}
                className="flex-1 py-2.5 bg-slate-200 dark:bg-white/5 hover:bg-slate-300 dark:hover:bg-white/10 text-slate-700 dark:text-gray-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      );
    })()}

    {/* Customer Statement / Document Print Preview Overlay */}
    {previewData && (
      <PrintPreviewOverlay
        type={previewData.type}
        data={previewData.data}
        onClose={() => setPreviewData(null)}
        shopConfig={shopConfig}
        user={user}
      />
    )}

    {showSignOutModal && (
      <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/50 dark:bg-black/75">
        <div
          className="bg-white dark:bg-[#1a1a1a] border border-slate-200 dark:border-white/10 rounded-3xl p-6 w-full max-w-sm shadow-2xl text-center"
          dir="rtl"
        >
          <div className="w-12 h-12 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-500/20">
            <LogOut size={22} className="rotate-180" />
          </div>
          <h3 className="text-lg font-black text-slate-900 dark:text-white font-cairo mb-2">تسجيل الخروج</h3>
          <p className="text-sm text-slate-600 dark:text-gray-400 font-cairo mb-6">هل أنت متأكد من رغبتك في تسجيل الخروج من النظام؟</p>
          <div className="flex gap-3">
            <button
              onClick={confirmSignOut}
              className="flex-1 bg-red-600 hover:bg-red-700 text-white py-3 rounded-2xl font-bold font-cairo transition-all cursor-pointer text-sm theme-preserve-white"
            >
              تسجيل الخروج
            </button>
            <button
              onClick={() => setShowSignOutModal(false)}
              className="flex-1 bg-slate-100 dark:bg-[#242424] hover:bg-slate-200 dark:hover:bg-white/5 text-slate-700 dark:text-gray-300 py-3 rounded-2xl font-bold font-cairo border border-slate-200 dark:border-white/5 transition-all cursor-pointer text-sm"
            >
              إلغاء
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Data Audit and Conflict Resolution Modal */}
    <DataAuditModal 
      isOpen={showDataAuditModal} 
      onClose={() => setShowDataAuditModal(false)} 
      user={user!} 
    />
    </SecurityGuard>
  );
}

function NavItem({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center justify-center lg:justify-start gap-3 px-4 py-3.5 rounded-2xl transition-all duration-200 group relative cursor-pointer ${
        active 
        ? 'bg-orange-600 text-white shadow-md shadow-orange-600/20 theme-preserve-white' 
        : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
      }`}
    >
      <span className={`${active ? 'text-white' : 'group-hover:scale-110 transition-transform'}`}>{icon}</span>
      <span className="font-bold text-sm hidden lg:block">{label}</span>
      {active && <motion.div layoutId="nav-active" className="absolute left-0 w-1 lg:hidden h-6 bg-white rounded-full translate-x-[-8px]" />}
    </button>
  );
}

function MobileNavItem({ active, onClick, icon, label, colorClass }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string, colorClass: string }) {
  return (
    <button 
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 sm:gap-1 transition-all min-w-0 flex-1 cursor-pointer ${active ? colorClass : 'text-slate-500 dark:text-gray-500 hover:text-slate-900 dark:hover:text-gray-200'}`}
    >
      <div className={`p-1 sm:p-1.5 rounded-lg transition-colors ${active ? 'bg-orange-500/10 dark:bg-white/10' : ''}`}>
        {icon}
      </div>
      <span className="text-[8.5px] sm:text-[9px] font-black tracking-tight opacity-90 whitespace-nowrap text-center">{label}</span>
    </button>
  );
}
