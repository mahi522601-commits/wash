import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { terminalAuthService, DEFAULT_BILLING_TERMINALS } from '../../services/terminalAuthService';
import { 
  orderService, 
  getOrderBranchKey,
  TIME_PERIODS, 
  TIME_SLOTS, 
  calculateDefaultDelivery, 
  normalizeDateString 
} from '../../services/orderService';
import { whatsappNotificationService } from '../../services/whatsappNotificationService';
import { generateInvoicePDFBlob } from '../../services/pdfInvoiceGenerator';
import { auditService } from '../../services/auditService';
import { useToast } from '../../context/ToastContext';
import { SEOHead } from '../../components/seo/SEOHead';
import { BASE_URL } from '../../data/seoData';
import { ReceiptModal } from '../../components/receipt/ReceiptModal';
import { printThermalReceiptDirect } from '../../components/receipt/thermalPrintHtml';
import { receiptService } from '../../services/receiptService';
import { FinancialReportModal } from '../../components/reports/FinancialReportModal';
import { reportService } from '../../services/reportService';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { 
  POS_CATEGORIES 
} from '../admin/AdminOrdersPage';
import { PosQuickNavButtons } from '../../components/billing/PosQuickNavButtons';
import { PosOrdersModal } from '../../components/billing/PosOrdersModal';
import { PosTasksModal } from '../../components/billing/PosTasksModal';
import { PosBalanceDueModal } from '../../components/billing/PosBalanceDueModal';
import { PosExpensesModal } from '../../components/billing/PosExpensesModal';
import { PosPickupRequestsModal } from '../../components/billing/PosPickupRequestsModal';
import { PosNotificationCenter } from '../../components/billing/PosNotificationCenter';
import { 
  pricingService, 
  INITIAL_PRICING_CONFIG,
  buildMasterCatalogFromPricing,
  buildWalkInServicesFromPricing,
  buildWeightBandsFromPricing,
  buildPersonaRateBandsFromPricing,
  buildWeighedSubServicesFromPricing
} from '../../services/pricingConfig';
import { serviceService } from '../../services/serviceService';
import { 
  Store, 
  MapPin, 
  User, 
  Phone, 
  Mail, 
  Search, 
  Tag, 
  Plus, 
  Minus, 
  Trash2, 
  Printer, 
  MessageSquare, 
  CheckCircle2, 
  Sparkles, 
  CreditCard, 
  QrCode, 
  DollarSign, 
  Receipt, 
  Lock, 
  KeyRound, 
  Eye, 
  EyeOff, 
  Clock, 
  Zap, 
  Layers, 
  ChevronRight, 
  RotateCcw,
  Send,
  Copy,
  ExternalLink,
  Laptop,
  Scale,
  ShieldCheck,
  ShieldAlert,
  Check,
  AlertCircle,
  Calendar,
  ChevronDown,
  FileText,
  Save
} from 'lucide-react';

const getInitialDeliverySchedule = () => {
  const today = normalizeDateString(new Date());
  const calc = calculateDefaultDelivery(today, false, 'MORNING');
  return {
    pickupDate: today,
    pickupPeriod: 'MORNING',
    pickupSlot: 'In-Store Counter Drop',
    deliveryDate: calc.deliveryDate,
    deliveryPeriod: 'MORNING',
    deliverySlot: calc.deliverySlot,
  };
};

const INITIAL_BILL_STATE = {
  manualBillNumber: '', // 4-digit manual offline slip/token number (e.g. 1042)
  customerName: '',
  phone: '',
  counterNumber: '1', // Counter 1 (TW-POS-01)
  notes: '',
  serviceId: 'srv-dry-cleaning',
  serviceName: 'Premium Dry Cleaning',
  serviceEmoji: '👔',
  pricingType: 'per_item', // 'per_item' | 'per_kg'
  weightKg: '',
  pricePerKg: 100,
  foldWeightKg: '',
  foldPricePerKg: 100,
  ironWeightKg: '',
  ironPricePerKg: 130,
  customGrandTotal: '', // Admin override for total bill amount
  items: [],
  ...getInitialDeliverySchedule(),
  expressOption: 'STANDARD', // 'STANDARD' | 'EXPRESS_24H'
  paymentMethod: 'CASH', // 'CASH' | 'UPI_QR' | 'CARD' | 'PAY_ON_DELIVERY' | 'SPLIT'
  paymentStatus: 'PAID', // 'PAID' | 'PARTIAL' | 'UNPAID'
  receivedAmount: undefined, // undefined = auto-sync with finalGrandTotal if PAID
  splitCash: '',
  splitUpi: '',
  autoOpenReceipt: true,
  autoSendWhatsApp: true,
};

// Distinct Weight Bands for Wash & Fold (₹100/Kg Base Scale)
export const FOLD_WEIGHT_BANDS = [
  { wt: 1.5, label: '1.5 Kg', price: 150, desc: 'Light Load (~5 pcs)' },
  { wt: 2.0, label: '2.0 Kg', price: 200, desc: 'Daily Load (~7 pcs)' },
  { wt: 3.0, label: '3.0 Kg', price: 300, desc: 'Standard (~10 pcs)' },
  { wt: 4.0, label: '4.0 Kg', price: 400, desc: 'Regular (~14 pcs)' },
  { wt: 5.0, label: '5.0 Kg', price: 500, desc: 'Medium (~18 pcs)' },
  { wt: 6.0, label: '6.0 Kg', price: 600, desc: 'Family (~22 pcs)' },
  { wt: 8.0, label: '8.0 Kg', price: 800, desc: 'Heavy Load' },
  { wt: 10.0, label: '10.0 Kg', price: 1000, desc: 'Bulk Wash' },
  { wt: 12.0, label: '12.0 Kg', price: 1200, desc: 'Mega Batch' },
  { wt: 15.0, label: '15.0 Kg', price: 1500, desc: 'Commercial' },
];

// Distinct Weight Bands for Wash & Steam Iron (₹130/Kg Base Scale)
export const IRON_WEIGHT_BANDS = [
  { wt: 1.5, label: '1.5 Kg', price: 195, desc: 'Light Press (~4 pcs)' },
  { wt: 2.0, label: '2.0 Kg', price: 260, desc: 'Daily Press (~6 pcs)' },
  { wt: 3.0, label: '3.0 Kg', price: 390, desc: 'Standard (~9 pcs)' },
  { wt: 4.0, label: '4.0 Kg', price: 520, desc: 'Regular (~12 pcs)' },
  { wt: 5.0, label: '5.0 Kg', price: 650, desc: 'Executive (~16 pcs)' },
  { wt: 6.0, label: '6.0 Kg', price: 780, desc: 'Family Steam (~20 pcs)' },
  { wt: 8.0, label: '8.0 Kg', price: 1040, desc: 'Heavy Wardrobe' },
  { wt: 10.0, label: '10.0 Kg', price: 1300, desc: 'Bulk Steam Iron' },
  { wt: 12.0, label: '12.0 Kg', price: 1560, desc: 'Mega Steam Batch' },
  { wt: 15.0, label: '15.0 Kg', price: 1950, desc: 'Commercial Steam' },
];

// Fallback Quick weights
const QUICK_WEIGHTS = [1.5, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 12.0, 15.0];

// Category Tabs for Wash & Fold (100% Dedicated)
export const WASH_AND_FOLD_CATEGORIES = [
  { key: 'ALL', label: 'All Wash & Fold', emoji: '🧺' },
  { key: 'MEN', label: "Men's Fold", emoji: '👔' },
  { key: 'WOMEN', label: "Women's Fold", emoji: '👗' },
  { key: 'HOUSEHOLD', label: 'Linens Fold', emoji: '🏠' },
  { key: 'KIDS', label: 'Kids Fold', emoji: '👶' },
];

// Category Tabs for Wash & Steam Iron (100% Dedicated)
export const WASH_AND_IRON_CATEGORIES = [
  { key: 'ALL', label: 'All Wash & Steam Iron', emoji: '🫧' },
  { key: 'MEN', label: "Men's Steam Iron", emoji: '👔' },
  { key: 'WOMEN', label: "Women's Steam Iron", emoji: '👗' },
  { key: 'HOUSEHOLD', label: 'Linens Steam Iron', emoji: '🏠' },
  { key: 'KIDS', label: 'Kids Steam Iron', emoji: '👶' },
];

// Base Clothes Master Catalog for Weighed Laundry
export const RAW_CLOTHES_ITEMS = [
  // ── MEN'S CLOTHES ──
  { id: 'm-1', name: 'Cotton Shirt', emoji: '👔', category: "Men's Tops", group: 'MEN' },
  { id: 'm-2', name: 'Trouser / Pant', emoji: '👖', category: "Men's Bottoms", group: 'MEN' },
  { id: 'm-3', name: 'Jeans / Denim', emoji: '👖', category: "Men's Bottoms", group: 'MEN' },
  { id: 'm-4', name: 'T-Shirt / Polo', emoji: '👕', category: "Men's Tops", group: 'MEN' },
  { id: 'm-5', name: 'Kurta / Ethnic', emoji: '👘', category: "Men's Ethnic", group: 'MEN' },
  { id: 'm-6', name: 'Shorts / Trackpant', emoji: '🩳', category: "Men's Bottoms", group: 'MEN' },
  { id: 'm-7', name: 'Pyjama / Lounge Pant', emoji: '🩳', category: "Men's Bottoms", group: 'MEN' },
  { id: 'm-8', name: 'Silk Dhoti / Lungi', emoji: '🥻', category: "Men's Ethnic", group: 'MEN' },

  // ── WOMEN'S CLOTHES ──
  { id: 'w-1', name: 'Normal Top / Kurti', emoji: '👚', category: "Women's Tops", group: 'WOMEN' },
  { id: 'w-2', name: 'Medium / Long Top', emoji: '👚', category: "Women's Tops", group: 'WOMEN' },
  { id: 'w-3', name: 'Leggings / Bottoms', emoji: '👖', category: "Women's Bottoms", group: 'WOMEN' },
  { id: 'w-4', name: 'Women T-Shirt', emoji: '👕', category: "Women's Tops", group: 'WOMEN' },
  { id: 'w-5', name: 'Daily Saree / Dress', emoji: '🥻', category: "Women's Ethnic", group: 'WOMEN' },
  { id: 'w-6', name: 'Nighties / Sleepwear', emoji: '👗', category: "Women's Wear", group: 'WOMEN' },
  { id: 'w-7', name: 'Saree Blouse', emoji: '👚', category: "Women's Ethnic", group: 'WOMEN' },
  { id: 'w-8', name: 'Dupatta / Chunni', emoji: '🧣', category: "Women's Ethnic", group: 'WOMEN' },
  { id: 'w-9', name: 'Western Skirt / Gown', emoji: '👗', category: "Women's Wear", group: 'WOMEN' },

  // ── HOUSEHOLD & LINENS ──
  { id: 'h-1', name: 'Single Bedsheet', emoji: '🛏️', category: 'Household', group: 'HOUSEHOLD' },
  { id: 'h-2', name: 'Double / King Bedsheet', emoji: '🛌', category: 'Household', group: 'HOUSEHOLD' },
  { id: 'h-3', name: 'Pillow Cover (Pair)', emoji: '🛋️', category: 'Household', group: 'HOUSEHOLD' },
  { id: 'h-4', name: 'Bath Towel Large', emoji: '🧖', category: 'Household', group: 'HOUSEHOLD' },
  { id: 'h-5', name: 'Hand Towel / Napkin', emoji: '🧼', category: 'Household', group: 'HOUSEHOLD' },

  // ── KIDS & BABY ──
  { id: 'k-1', name: 'Kids Dress / Frock', emoji: '👗', category: 'Kids Wear', group: 'KIDS' },
  { id: 'k-2', name: 'Kids Shirt / T-Shirt', emoji: '👕', category: 'Kids Wear', group: 'KIDS' },
  { id: 'k-3', name: 'Kids Shorts / Pant', emoji: '🩳', category: 'Kids Wear', group: 'KIDS' },
  { id: 'k-4', name: 'Kids School Uniform', emoji: '👔', category: 'Kids Wear', group: 'KIDS' },
];

// Dedicated Wash & Fold Sub-Services (100% Isolated)
export const WASH_AND_FOLD_SUB_SERVICES = RAW_CLOTHES_ITEMS.map(it => ({
  ...it,
  id: `waf-${it.id}`,
  serviceId: 'srv-wash-and-fold',
  serviceName: 'Wash & Fold',
  displayName: `🧺 Fold — ${it.name}`,
  fullName: `🧺 Wash & Fold — ${it.name}`,
}));

// Dedicated Wash & Steam Iron Sub-Services (100% Isolated)
export const WASH_AND_IRON_SUB_SERVICES = RAW_CLOTHES_ITEMS.map(it => ({
  ...it,
  id: `wai-${it.id}`,
  serviceId: 'srv-wash-and-iron',
  serviceName: 'Wash & Steam Iron',
  displayName: `🫧 Iron — ${it.name}`,
  fullName: `🫧 Wash & Steam Iron — ${it.name}`,
}));

export const BillingMachinePage = () => {
  const { terminalId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { success, error, info, addToast } = useToast();

  const activeTerminalId = terminalAuthService.normalizeTerminalId(terminalId);
  const defaultCounterNumber = activeTerminalId === 'counter-2' ? '2' : (activeTerminalId === 'counter-3' ? '3' : '1');

  // Terminal & Auth State
  const initialTerminalDef = DEFAULT_BILLING_TERMINALS.find(t => t.id === activeTerminalId) || DEFAULT_BILLING_TERMINALS[0];
  const [terminal, setTerminal] = useState(initialTerminalDef);
  const [session, setSession] = useState(null);
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Bill Form State
  const [billForm, setBillForm] = useState(() => ({
    ...INITIAL_BILL_STATE,
    counterNumber: defaultCounterNumber,
  }));

  // Synchronize billForm counterNumber whenever defaultCounterNumber / active route terminal changes
  useEffect(() => {
    setBillForm(prev => ({
      ...prev,
      counterNumber: defaultCounterNumber,
    }));
  }, [defaultCounterNumber]);
  const [itemSearch, setItemSearch] = useState('');
  const [subCategoryFilter, setSubCategoryFilter] = useState('ALL');
  
  // Weighed Laundry Category Filter & Search State
  const [weighedCategoryFilter, setWeighedCategoryFilter] = useState('ALL');
  const [weighedItemSearch, setWeighedItemSearch] = useState('');
  
  // Custom Manual Extra Item State
  const [customItem, setCustomItem] = useState({
    name: '',
    price: '',
    quantity: 1,
    category: 'Custom Extra Service',
  });

  // Active Receipt Modal
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [isCreatingBill, setIsCreatingBill] = useState(false);
  const [lastCreatedOrder, setLastCreatedOrder] = useState(null);

  // Shift Stats & Daily Settlement Report Modal
  const [shiftCount, setShiftCount] = useState(0);
  const [shiftTotal, setShiftTotal] = useState(0);
  const [showShiftReportModal, setShowShiftReportModal] = useState(false);
  const [shiftReportData, setShiftReportData] = useState(null);
  const [isLoadingReport, setIsLoadingReport] = useState(false);

  // In-POS Orders, Tasks, Balance Due & Expenses Modals (Deep-Linked via URL query parameters)
  const [isOrdersModalOpen, setIsOrdersModalOpen] = useState(false);
  const [isTasksModalOpen, setIsTasksModalOpen] = useState(false);
  const [isBalancesModalOpen, setIsBalancesModalOpen] = useState(false);
  const [isExpensesModalOpen, setIsExpensesModalOpen] = useState(false);
  const [isPickupsModalOpen, setIsPickupsModalOpen] = useState(false);

  useEffect(() => {
    const view = searchParams.get('view') || searchParams.get('tab') || searchParams.get('modal');
    if (view === 'orders' || view === 'order') {
      setIsOrdersModalOpen(true);
      setIsTasksModalOpen(false);
      setIsBalancesModalOpen(false);
      setIsExpensesModalOpen(false);
      setIsPickupsModalOpen(false);
    } else if (view === 'tasks' || view === 'task') {
      setIsTasksModalOpen(true);
      setIsOrdersModalOpen(false);
      setIsBalancesModalOpen(false);
      setIsExpensesModalOpen(false);
      setIsPickupsModalOpen(false);
    } else if (view === 'balances' || view === 'balance' || view === 'due') {
      setIsBalancesModalOpen(true);
      setIsOrdersModalOpen(false);
      setIsTasksModalOpen(false);
      setIsExpensesModalOpen(false);
      setIsPickupsModalOpen(false);
    } else if (view === 'expenses' || view === 'expense') {
      setIsExpensesModalOpen(true);
      setIsOrdersModalOpen(false);
      setIsTasksModalOpen(false);
      setIsBalancesModalOpen(false);
      setIsPickupsModalOpen(false);
    } else if (view === 'pickups' || view === 'pickup' || view === 'doorstep') {
      setIsPickupsModalOpen(true);
      setIsOrdersModalOpen(false);
      setIsTasksModalOpen(false);
      setIsBalancesModalOpen(false);
      setIsExpensesModalOpen(false);
    }
  }, [searchParams]);

  const openModalWithUrl = useCallback((viewName) => {
    if (viewName === 'orders') {
      setIsOrdersModalOpen(true);
      setIsTasksModalOpen(false);
      setIsBalancesModalOpen(false);
      setIsExpensesModalOpen(false);
      setIsPickupsModalOpen(false);
    } else if (viewName === 'tasks') {
      setIsTasksModalOpen(true);
      setIsOrdersModalOpen(false);
      setIsBalancesModalOpen(false);
      setIsExpensesModalOpen(false);
      setIsPickupsModalOpen(false);
    } else if (viewName === 'balances') {
      setIsBalancesModalOpen(true);
      setIsOrdersModalOpen(false);
      setIsTasksModalOpen(false);
      setIsExpensesModalOpen(false);
      setIsPickupsModalOpen(false);
    } else if (viewName === 'expenses') {
      setIsExpensesModalOpen(true);
      setIsOrdersModalOpen(false);
      setIsTasksModalOpen(false);
      setIsBalancesModalOpen(false);
      setIsPickupsModalOpen(false);
    } else if (viewName === 'pickups') {
      setIsPickupsModalOpen(true);
      setIsOrdersModalOpen(false);
      setIsTasksModalOpen(false);
      setIsBalancesModalOpen(false);
      setIsExpensesModalOpen(false);
    }
    const newParams = new URLSearchParams(searchParams);
    newParams.set('view', viewName);
    setSearchParams(newParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const closeModalWithUrl = useCallback((viewName) => {
    if (viewName === 'orders') setIsOrdersModalOpen(false);
    if (viewName === 'tasks') setIsTasksModalOpen(false);
    if (viewName === 'balances') setIsBalancesModalOpen(false);
    if (viewName === 'expenses') setIsExpensesModalOpen(false);
    if (viewName === 'pickups') setIsPickupsModalOpen(false);
    const newParams = new URLSearchParams(searchParams);
    if (
      newParams.get('view') === viewName || 
      newParams.get('tab') === viewName || 
      newParams.get('modal') === viewName
    ) {
      newParams.delete('view');
      newParams.delete('tab');
      newParams.delete('modal');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Load Real-time Daily Shift Stats for This Counter (Strictly Offline POS Walk-In Orders)
  const loadRealtimeShiftStats = useCallback(async () => {
    try {
      const data = await reportService.generateFinancialReport({
        datePreset: 'today',
        branchFilter: activeTerminalId || 'ALL_POS',
        channelFilter: 'ALL',
        onlyOfflinePos: false,
      });
      const count = data?.metrics?.totalOrdersCount || 0;
      const total = data?.metrics?.totalGrossBilled || 0;
      setShiftCount(count);
      setShiftTotal(total);
      return data;
    } catch (err) {
      console.warn('Failed to load real-time shift stats:', err);
      return null;
    }
  }, [activeTerminalId]);

  const [showPastShiftPicker, setShowPastShiftPicker] = useState(false);
  const [selectedPastDate, setSelectedPastDate] = useState('');
  const [isStoringShift, setIsStoringShift] = useState(false);

  const handleOpenShiftReport = async (targetDate = null, preset = 'today') => {
    setIsLoadingReport(true);
    setShowPastShiftPicker(false);
    try {
      let data = await reportService.generateFinancialReport({
        datePreset: preset,
        targetDate: targetDate || null,
        branchFilter: activeTerminalId || 'ALL_POS',
        channelFilter: 'ALL',
        onlyOfflinePos: false,
      });

      // Defensive fallback so the modal is guaranteed to open even if query returns empty
      if (!data) {
        data = {
          datePreset: preset,
          dateRangeLabel: preset === 'today' ? "Today's Counter Shift Settlement" : (targetDate || preset),
          generatedAt: new Date().toISOString(),
          branchFilter: activeTerminalId || 'ALL_POS',
          channelFilter: 'ALL',
          orders: [],
          metrics: {
            totalOrdersCount: 0,
            totalGrossBilled: 0,
            totalPiecesCount: 0,
            totalWeightKg: 0,
            category1: { cashReceived: 0, upiReceived: 0, cardReceived: 0, onlineReceived: 0, totalInflowCollections: 0 },
            category2: { totalInitialDuesCreated: 0, totalRecoveredDues: 0, totalNetPendingDues: 0, totalExpectedRealization: 0, fullyPaidOrdersCount: 0, partialOrdersCount: 0, unpaidOrdersCount: 0 },
            serviceBreakdown: {},
          },
          attendance: null,
          expenses: null,
        };
      }

      setShiftReportData(data);
      setShowShiftReportModal(true);

      // Auto-save snapshot into IndexedDB TechWashPOS reportSnapshots & cloud mirror
      reportService.saveShiftReportSnapshot(data).catch(() => {});
    } catch (err) {
      console.error('Report Error in handleOpenShiftReport:', err);
      const fallback = {
        datePreset: preset,
        dateRangeLabel: preset === 'today' ? "Today's Counter Shift Settlement" : (targetDate || preset),
        generatedAt: new Date().toISOString(),
        branchFilter: activeTerminalId || 'ALL_POS',
        channelFilter: 'ALL',
        orders: [],
        metrics: {
          totalOrdersCount: 0,
          totalGrossBilled: 0,
          totalPiecesCount: 0,
          totalWeightKg: 0,
          category1: { cashReceived: 0, upiReceived: 0, cardReceived: 0, onlineReceived: 0, totalInflowCollections: 0 },
          category2: { totalInitialDuesCreated: 0, totalRecoveredDues: 0, totalNetPendingDues: 0, totalExpectedRealization: 0, fullyPaidOrdersCount: 0, partialOrdersCount: 0, unpaidOrdersCount: 0 },
          serviceBreakdown: {},
        },
        attendance: null,
        expenses: null,
      };
      setShiftReportData(fallback);
      setShowShiftReportModal(true);
    } finally {
      setIsLoadingReport(false);
    }
  };

  const handleStoreShiftSnapshot = async () => {
    setIsStoringShift(true);
    try {
      const snap = await reportService.saveCurrentShiftSnapshot({
        branchFilter: activeTerminalId || 'ALL_POS',
        terminalId: activeTerminalId,
      });
      success('Shift Snapshot Stored!', `Recorded ${snap?.ordersCount || shiftCount} bills (₹${snap?.totalGrossBilled || shiftTotal}) in permanent storage.`);
      await loadRealtimeShiftStats();
    } catch (err) {
      error('Storage Notice', 'Could not save shift snapshot: ' + (err.message || 'Error'));
    } finally {
      setIsStoringShift(false);
    }
  };

  // Real-time synchronization of shift orders
  useEffect(() => {
    loadRealtimeShiftStats();

    const handleOrderChange = (e) => {
      const ord = e?.detail?.order || e?.detail;
      if (ord) {
        const ordBranch = getOrderBranchKey(ord);
        if (ordBranch && activeTerminalId && ordBranch !== activeTerminalId) {
          return; // Ignore order events from other counters
        }
      }
      loadRealtimeShiftStats();
    };

    window.addEventListener('techwash-new-order-placed', handleOrderChange);
    window.addEventListener('techwash-order-updated', handleOrderChange);
    window.addEventListener('storage', handleOrderChange);

    let broadcastChannel;
    try {
      if ('BroadcastChannel' in window) {
        broadcastChannel = new BroadcastChannel('techwash_orders_channel');
        broadcastChannel.onmessage = (event) => {
          const ord = event.data?.order;
          if (ord) {
            const ordBranch = getOrderBranchKey(ord);
            if (ordBranch && activeTerminalId && ordBranch !== activeTerminalId) {
              return; // Ignore broadcast order events from other counters
            }
          }
          loadRealtimeShiftStats();
        };
      }
    } catch (e) {}

    const interval = setInterval(() => {
      loadRealtimeShiftStats();
    }, 6000); // Live poll every 6s

    return () => {
      window.removeEventListener('techwash-new-order-placed', handleOrderChange);
      window.removeEventListener('techwash-order-updated', handleOrderChange);
      window.removeEventListener('storage', handleOrderChange);
      clearInterval(interval);
      if (broadcastChannel) {
        try { broadcastChannel.close(); } catch (e) {}
      }
    };
  }, [loadRealtimeShiftStats, activeTerminalId]);

  // Physical Device & Store Location Conflict State
  const [deviceConflict, setDeviceConflict] = useState(null);

  // Load Terminal and Session with Physical Store Isolation Check
  useEffect(() => {
    const initTerminal = async () => {
      const termData = await terminalAuthService.getTerminalById(activeTerminalId);
      setTerminal(termData);

      // Check if this computer is already logged into a DIFFERENT store counter
      const activeBound = terminalAuthService.getActiveDeviceTerminalId();
      if (activeBound && activeBound !== activeTerminalId) {
        const boundTerm = await terminalAuthService.getTerminalById(activeBound);
        setDeviceConflict(boundTerm);
        setSession(null);
        return;
      }

      setDeviceConflict(null);
      const activeSession = terminalAuthService.getTerminalSession(activeTerminalId);
      setSession(activeSession);
    };
    initTerminal();
  }, [activeTerminalId]);

  // Real-time Master Pricing Configuration & Dynamic Services Synchronization
  const [pricingConfig, setPricingConfig] = useState(INITIAL_PRICING_CONFIG);
  const [extraServices, setExtraServices] = useState([]);

  useEffect(() => {
    pricingService.getPricingConfig().then(cfg => {
      if (cfg) setPricingConfig(cfg);
    });
    serviceService.getServices({ publishedOnly: false }).then(srvs => {
      if (Array.isArray(srvs) && srvs.length > 0) {
        setExtraServices(srvs);
      }
    }).catch(err => console.warn("Failed to fetch extra services for POS:", err));

    const unsub = pricingService.subscribeToPricing((newCfg) => {
      if (newCfg) setPricingConfig(newCfg);
    });
    return unsub;
  }, []);

  const posServices = useMemo(() => buildWalkInServicesFromPricing(pricingConfig, extraServices), [pricingConfig, extraServices]);
  const dynamicMasterCatalog = useMemo(() => buildMasterCatalogFromPricing(pricingConfig, extraServices), [pricingConfig, extraServices]);
  const dynamicWeightBands = useMemo(() => buildWeightBandsFromPricing(pricingConfig), [pricingConfig]);
  const dynamicPersonaBands = useMemo(() => buildPersonaRateBandsFromPricing(pricingConfig), [pricingConfig]);

  // Handle Terminal PIN Sign-in
  const handleTerminalLogin = async (e) => {
    if (e) e.preventDefault();
    if (!loginPassword.trim()) {
      error('PIN Required', 'Please enter the counter security password / PIN or click Quick Unlock.');
      return;
    }
    setIsLoggingIn(true);
    try {
      const activeSession = await terminalAuthService.loginTerminal(activeTerminalId, loginPassword);
      setSession(activeSession);
      setDeviceConflict(null);
      setLoginPassword('');
      success('Counter Unlocked', `Signed in to ${activeSession.terminalName}`);
    } catch (err) {
      error('Access Denied', err.message || 'Incorrect Counter Password.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Instant 1-Click Quick Unlock (Zero friction)
  const handleQuickUnlock = async () => {
    setIsLoggingIn(true);
    try {
      const activeSession = await terminalAuthService.quickUnlockTerminal(activeTerminalId);
      setSession(activeSession);
      setDeviceConflict(null);
      setLoginPassword('');
      success('Counter Unlocked!', `Ready for billing at ${activeSession.terminalName}`);
    } catch (err) {
      error('Unlock Error', err.message || 'Failed to unlock counter');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Handle Terminal Sign-out & Release PC
  const handleTerminalLogout = () => {
    terminalAuthService.logoutTerminal(activeTerminalId);
    setSession(null);
    setDeviceConflict(null);
    info('Counter Locked', `Signed out of ${terminal?.name || 'Counter'}`);
  };

  // 1-STEP SERVICE SELECTOR:
  // Selecting a service immediately drives the active interface & catalog below
  const handleSelectService = (srv) => {
    const isPerKg = Boolean(srv.perKg);
    const isFold = srv.id === 'srv-wash-and-fold';
    const isIron = srv.id === 'srv-wash-and-iron';
    const foldDefault = dynamicWeightBands.foldRate || srv.defaultPrice || 100;
    const ironDefault = dynamicWeightBands.ironRate || srv.defaultPrice || 130;

    setBillForm(prev => {
      let activeWt = '';
      let activeRate = srv.defaultPrice || 100;

      if (isFold) {
        activeWt = prev.foldWeightKg || '';
        activeRate = prev.foldPricePerKg || foldDefault;
      } else if (isIron) {
        activeWt = prev.ironWeightKg || '';
        activeRate = prev.ironPricePerKg || ironDefault;
      }

      return {
        ...prev,
        serviceId: srv.id,
        serviceName: srv.name,
        serviceEmoji: srv.emoji,
        pricingType: isPerKg ? 'per_kg' : 'per_item',
        weightKg: activeWt,
        pricePerKg: activeRate,
        foldPricePerKg: prev.foldPricePerKg || foldDefault,
        ironPricePerKg: prev.ironPricePerKg || ironDefault,
      };
    });

    setSubCategoryFilter('ALL');
    setWeighedCategoryFilter('ALL');
    setWeighedItemSearch('');
  };

  // Dedicated weight updater ensuring fold and iron weights never overwrite each other
  const handleUpdateWeight = (newWeight) => {
    const isFold = billForm.serviceId === 'srv-wash-and-fold';
    const isIron = billForm.serviceId === 'srv-wash-and-iron';
    setBillForm(prev => ({
      ...prev,
      weightKg: newWeight,
      foldWeightKg: isFold ? newWeight : prev.foldWeightKg,
      ironWeightKg: isIron ? newWeight : prev.ironWeightKg,
    }));
  };

  // Dedicated rate per kg updater ensuring fold and iron rates never overwrite each other
  const handleUpdatePricePerKg = (newRate) => {
    const isFold = billForm.serviceId === 'srv-wash-and-fold';
    const isIron = billForm.serviceId === 'srv-wash-and-iron';
    const parsedRate = Math.max(0, Number(newRate) || 0);
    setBillForm(prev => ({
      ...prev,
      pricePerKg: parsedRate,
      foldPricePerKg: isFold ? parsedRate : prev.foldPricePerKg,
      ironPricePerKg: isIron ? parsedRate : prev.ironPricePerKg,
    }));
  };

  // Active Weighed Laundry category tabs based on active service
  const activeWeighedCategories = useMemo(() => {
    return billForm.serviceId === 'srv-wash-and-fold' 
      ? WASH_AND_FOLD_CATEGORIES 
      : WASH_AND_IRON_CATEGORIES;
  }, [billForm.serviceId]);

  // Weighed Laundry sub-services strictly separated for Wash & Fold vs Wash & Steam Iron
  const filteredWeighedLaundryItems = useMemo(() => {
    let list = buildWeighedSubServicesFromPricing(pricingConfig, billForm.serviceId);
    if (weighedItemSearch.trim()) {
      const q = weighedItemSearch.toLowerCase();
      list = list.filter(it => 
        it.name.toLowerCase().includes(q) || 
        (it.displayName && it.displayName.toLowerCase().includes(q)) ||
        (it.category && it.category.toLowerCase().includes(q))
      );
    }
    if (weighedCategoryFilter !== 'ALL') {
      list = list.filter(it => it.group === weighedCategoryFilter);
    }
    return list;
  }, [pricingConfig, billForm.serviceId, weighedCategoryFilter, weighedItemSearch]);

  const isWeighedService = billForm.pricingType === 'per_kg' || billForm.serviceId === 'srv-wash-and-fold' || billForm.serviceId === 'srv-wash-and-iron';

  // 1-STEP DYNAMIC CATALOG FILTER:
  // Maps the active selected core service directly to its relevant items
  const activeServiceCatalog = useMemo(() => {
    let items = dynamicMasterCatalog;
    const sId = billForm.serviceId;

    if (itemSearch.trim()) {
      const q = itemSearch.toLowerCase();
      return items.filter(it => 
        (it.name && it.name.toLowerCase().includes(q)) || 
        (it.categoryName && it.categoryName.toLowerCase().includes(q)) ||
        (it.subServiceName && it.subServiceName.toLowerCase().includes(q)) ||
        (it.serviceName && it.serviceName.toLowerCase().includes(q))
      );
    }

    if (sId === 'srv-dry-cleaning') {
      if (subCategoryFilter === 'ALL') {
        items = dynamicMasterCatalog.filter(it => ['MEN', 'WOMEN', 'KIDS', 'SAREES_ETHNIC', 'FOOTWEAR_BAGS', 'HOUSEHOLD', 'CUSTOM_SERVICES', 'EXTRA_SERVICES'].includes(it.categoryKey) || it.serviceId === 'srv-dry-cleaning');
      } else {
        items = dynamicMasterCatalog.filter(it => (it.categoryKey === subCategoryFilter || it.categoryName === subCategoryFilter) && (it.serviceId === 'srv-dry-cleaning' || ['MEN', 'WOMEN', 'KIDS', 'SAREES_ETHNIC', 'FOOTWEAR_BAGS', 'HOUSEHOLD'].includes(it.categoryKey)));
      }
    } else if (sId === 'srv-wash-and-fold' || sId === 'srv-wash-and-iron') {
      if (subCategoryFilter === 'ALL') {
        items = dynamicMasterCatalog.filter(it => ['MEN', 'WOMEN', 'KIDS', 'HOUSEHOLD', 'CUSTOM_SERVICES', 'EXTRA_SERVICES'].includes(it.categoryKey) || it.serviceId === sId);
      } else {
        items = dynamicMasterCatalog.filter(it => (it.categoryKey === subCategoryFilter || it.categoryName === subCategoryFilter));
      }
    } else if (sId === 'srv-steam-ironing' || sId === 'srv-ironing') {
      items = dynamicMasterCatalog.filter(it => it.categoryKey === 'STEAM_IRONING' || (it.serviceId === 'srv-steam-ironing' || it.serviceId === 'srv-ironing') || (it.name && it.name.toLowerCase().includes('steam iron')));
    } else if (sId === 'srv-saree-spa' || sId === 'srv-saree-rolling') {
      items = dynamicMasterCatalog.filter(it => it.categoryKey === 'SAREES_ETHNIC' || it.serviceId === 'srv-saree-spa' || it.serviceId === 'srv-saree-rolling' || (it.name && (it.name.toLowerCase().includes('saree') || it.name.toLowerCase().includes('silk') || it.name.toLowerCase().includes('lehanga'))));
    } else if (sId === 'srv-shoe-spa' || sId === 'srv-shoe-washing') {
      items = dynamicMasterCatalog.filter(it => it.categoryKey === 'FOOTWEAR_BAGS' || it.serviceId === 'srv-shoe-spa' || it.serviceId === 'srv-shoe-washing' || (it.name && (it.name.toLowerCase().includes('shoe') || it.name.toLowerCase().includes('sneaker') || it.name.toLowerCase().includes('bag'))));
    } else if (sId === 'srv-curtain-spa' || sId === 'srv-curtain-washing') {
      items = dynamicMasterCatalog.filter(it => it.serviceId === 'srv-curtain-spa' || it.serviceId === 'srv-curtain-washing' || (it.name && it.name.toLowerCase().includes('curtain')));
    } else if (sId === 'srv-starch-and-iron') {
      items = dynamicMasterCatalog.filter(it => it.categoryKey === 'STARCH_FINISHING' || it.serviceId === 'srv-starch-and-iron' || (it.name && it.name.toLowerCase().includes('starch')));
    } else if (sId === 'srv-carpet-washing') {
      items = dynamicMasterCatalog.filter(it => it.serviceId === 'srv-carpet-washing' || (it.name && (it.name.toLowerCase().includes('carpet') || it.name.toLowerCase().includes('rug'))));
    } else {
      // Dynamic Custom Service (e.g. "Gopi" or any admin created service)
      const customMatches = dynamicMasterCatalog.filter(it => 
        it.serviceId === sId || 
        (it.serviceName && it.serviceName.toLowerCase() === (billForm.serviceName || '').toLowerCase())
      );
      if (customMatches.length > 0) {
        items = customMatches;
      } else {
        // Fallback from customServices configuration if not in master list
        const customDef = (pricingConfig.customServices || []).find(s => s.id === sId || s.name === billForm.serviceName);
        if (customDef && Array.isArray(customDef.subServices) && customDef.subServices.length > 0) {
          items = customDef.subServices.map((sub, idx) => ({
            id: sub.id || `${sId}-sub-${idx}`,
            name: `${customDef.name || customDef.title} — ${sub.name}`,
            price: Number(sub.price || customDef.startingPrice || 99),
            emoji: sub.emoji || customDef.emoji || '✨',
            categoryKey: 'CUSTOM_SERVICES',
            categoryName: customDef.category || customDef.name,
            serviceId: sId,
            serviceName: customDef.name || customDef.title,
            subServiceName: sub.name,
          }));
        } else {
          items = [{
            id: `${sId}-item`,
            name: billForm.serviceName,
            price: Number(billForm.pricePerKg || (customDef?.startingPrice) || 99),
            emoji: billForm.serviceEmoji || '✨',
            categoryKey: 'CUSTOM_SERVICES',
            categoryName: billForm.serviceName,
            serviceId: sId,
            serviceName: billForm.serviceName,
            subServiceName: billForm.serviceName,
          }];
        }
      }
    }

    if (subCategoryFilter !== 'ALL' && sId !== 'srv-dry-cleaning' && sId !== 'srv-wash-and-fold' && sId !== 'srv-wash-and-iron') {
      items = items.filter(it => it.categoryKey === subCategoryFilter || it.categoryName === subCategoryFilter);
    }

    return items;
  }, [billForm.serviceId, billForm.serviceName, billForm.serviceEmoji, billForm.pricePerKg, subCategoryFilter, itemSearch, dynamicMasterCatalog, pricingConfig.customServices]);

  // Add Item From Catalog (with Service Name & Sub-Service Name explicitly linked)
  const handleAddCatalogItem = (item) => {
    setBillForm(prev => {
      const targetName = item.name;
      const existingIdx = prev.items.findIndex(it => it.name === targetName);
      if (existingIdx >= 0) {
        const updated = [...prev.items];
        const newQty = updated[existingIdx].quantity + 1;
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: newQty,
          lineTotal: updated[existingIdx].unitPrice * newQty
        };
        return { ...prev, items: updated };
      }
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            name: targetName,
            serviceName: item.serviceName || prev.serviceName,
            subServiceName: item.subServiceName || item.name,
            emoji: item.emoji || prev.serviceEmoji || '👔',
            category: item.categoryName || item.category || 'Garment',
            unitPrice: Number(item.price !== undefined ? item.price : (item.defaultPrice || 0)),
            quantity: 1,
            lineTotal: Number(item.price !== undefined ? item.price : (item.defaultPrice || 0))
          }
        ]
      };
    });
  };

  // Add Weighed Laundry Garment Item (Tallies clothes count for receipt/tagging without modifying weighed scale weight)
  const handleAddWeighedClothesItem = (item) => {
    const isFold = billForm.serviceId === 'srv-wash-and-fold';
    const srvName = isFold ? 'Wash & Fold' : 'Wash & Steam Iron';
    const fullItemName = item.fullName || (isFold ? `🧺 Wash & Fold — ${item.name}` : `🫧 Wash & Steam Iron — ${item.name}`);

    setBillForm(prev => {
      const existingIdx = prev.items.findIndex(it => it.name === fullItemName || it.name === item.displayName || it.name === item.name);
      let updatedItems = [];
      if (existingIdx >= 0) {
        updatedItems = [...prev.items];
        const newQty = updatedItems[existingIdx].quantity + 1;
        updatedItems[existingIdx] = {
          ...updatedItems[existingIdx],
          name: fullItemName,
          serviceName: srvName,
          quantity: newQty,
          lineTotal: 0,
        };
      } else {
        updatedItems = [
          ...prev.items,
          {
            name: fullItemName,
            serviceName: srvName,
            subServiceName: `${srvName} (${item.category || 'Garment'})`,
            emoji: item.emoji || (isFold ? '🧺' : '🫧'),
            category: `${srvName} Clothes`,
            unitPrice: 0, // Billed under overall batch weight (₹/Kg)
            quantity: 1,
            lineTotal: 0,
          }
        ];
      }
      return { ...prev, items: updatedItems };
    });
  };

  // Add Manual Custom Extra Charge Item
  const handleAddCustomItem = (e) => {
    e.preventDefault();
    if (!customItem.name.trim()) {
      error('Description Required', 'Please enter a description for the custom service or item.');
      return;
    }
    const price = Number(customItem.price);
    if (isNaN(price) || price <= 0) {
      error('Valid Price Required', 'Please enter a valid amount greater than ₹0.');
      return;
    }
    const qty = Math.max(1, Number(customItem.quantity) || 1);

    setBillForm(prev => ({
      ...prev,
      items: [
        ...prev.items,
        {
          name: customItem.name.trim(),
          serviceName: billForm.serviceName || 'Custom Charge',
          subServiceName: customItem.name.trim(),
          emoji: '⚡',
          category: customItem.category || 'Custom Extra Charge',
          unitPrice: price,
          quantity: qty,
          lineTotal: price * qty
        }
      ]
    }));

    setCustomItem({
      name: '',
      price: '',
      quantity: 1,
      category: 'Custom Extra Service'
    });
    success('Added to Bill', `Added "${customItem.name.trim()}" (₹${price} × ${qty})`);
  };

  // Stepper: Increase / Decrease Item Quantity
  const handleUpdateItemQuantity = (index, delta) => {
    setBillForm(prev => {
      const updated = [...prev.items];
      const newQty = (updated[index].quantity || 1) + delta;
      if (newQty <= 0) {
        return { ...prev, items: prev.items.filter((_, i) => i !== index) };
      }
      updated[index] = {
        ...updated[index],
        quantity: newQty,
        lineTotal: updated[index].unitPrice * newQty
      };
      return { ...prev, items: updated };
    });
  };

  // Live Sub-Service / Item Name Edit: Cashier can edit name/description directly
  const handleUpdateItemName = (index, newName) => {
    setBillForm(prev => {
      const updated = [...prev.items];
      if (!updated[index]) return prev;
      updated[index] = {
        ...updated[index],
        name: newName,
        subServiceName: newName
      };
      return { ...prev, items: updated };
    });
  };

  // Live Unit Price Edit: Cashier can adjust price directly per sub-service
  const handleUpdateItemUnitPrice = (index, newPrice) => {
    setBillForm(prev => {
      const updated = [...prev.items];
      if (!updated[index]) return prev;
      const parsedPrice = Math.max(0, Number(newPrice) || 0);
      updated[index] = {
        ...updated[index],
        unitPrice: parsedPrice,
        lineTotal: parsedPrice * (Number(updated[index].quantity) || 1)
      };
      return { ...prev, items: updated };
    });
  };

  // Remove Line Item
  const handleRemoveItem = (index) => {
    setBillForm(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index)
    }));
  };

  // Financial Calculations (NO DISCOUNT, NO GST, FULLY EDITABLE)
  const foldBatchCost = Number(billForm.foldWeightKg) > 0 
    ? Math.round(Number(billForm.foldWeightKg) * (Number(billForm.foldPricePerKg) || 100)) 
    : 0;

  const ironBatchCost = Number(billForm.ironWeightKg) > 0 
    ? Math.round(Number(billForm.ironWeightKg) * (Number(billForm.ironPricePerKg) || 130)) 
    : 0;

  const subtotal = useMemo(() => {
    // 1. Sum dedicated weighed batches
    const weighedScalesCost = foldBatchCost + ironBatchCost;

    // 2. Extra items or itemized garments
    const extraItemsCost = billForm.items.reduce((acc, it) => acc + (Number(it.lineTotal) || 0), 0);

    // 3. Fallback active weight if neither foldWeightKg nor ironWeightKg was explicitly set but weightKg was set
    let activeFallback = 0;
    if (billForm.pricingType === 'per_kg' && !foldBatchCost && !ironBatchCost && Number(billForm.weightKg) > 0) {
      activeFallback = Math.round(Number(billForm.weightKg) * (Number(billForm.pricePerKg) || 100));
    }

    return weighedScalesCost + activeFallback + extraItemsCost;
  }, [foldBatchCost, ironBatchCost, billForm.pricingType, billForm.weightKg, billForm.pricePerKg, billForm.items]);

  const expressFee = billForm.expressOption === 'EXPRESS_24H' ? 100 : 0;
  const calculatedGrandTotal = Math.max(0, subtotal + expressFee);

  // Admin editable grand total override
  const hasCustomGrandTotal = billForm.customGrandTotal !== '' && billForm.customGrandTotal !== undefined && !isNaN(Number(billForm.customGrandTotal));
  const finalGrandTotal = hasCustomGrandTotal ? Math.max(0, Number(billForm.customGrandTotal)) : calculatedGrandTotal;

  // Received Amount & Balance Due
  const isSplitMode = billForm.paymentMethod === 'SPLIT';
  const effectiveReceived = isSplitMode
    ? (Number(billForm.splitCash || 0) + Number(billForm.splitUpi || 0))
    : (billForm.receivedAmount !== undefined 
        ? Number(billForm.receivedAmount) 
        : (billForm.paymentStatus === 'PAID' ? finalGrandTotal : 0));
  const balanceDueAmount = Math.max(0, finalGrandTotal - effectiveReceived);

  // Quick 1-Click Payment Mode Setter
  const handleQuickPaymentSelect = (method, isPaid) => {
    if (method === 'SPLIT') {
      const half = Math.round(finalGrandTotal / 2);
      const otherHalf = Math.max(0, finalGrandTotal - half);
      setBillForm(prev => ({
        ...prev,
        paymentMethod: 'SPLIT',
        paymentStatus: 'PAID',
        splitCash: half,
        splitUpi: otherHalf,
        receivedAmount: finalGrandTotal
      }));
      return;
    }
    if (isPaid) {
      setBillForm(prev => ({
        ...prev,
        paymentMethod: method,
        paymentStatus: 'PAID',
        receivedAmount: finalGrandTotal,
        splitCash: method === 'CASH' ? finalGrandTotal : 0,
        splitUpi: method === 'UPI_QR' ? finalGrandTotal : 0,
      }));
    } else {
      setBillForm(prev => ({
        ...prev,
        paymentMethod: method,
        paymentStatus: 'UNPAID',
        receivedAmount: 0,
        splitCash: 0,
        splitUpi: 0,
      }));
    }
  };

  // Submit and Create In-Store POS Bill
  const handleCreatePOSOrder = async (e) => {
    if (e) e.preventDefault();
    if (!billForm.customerName.trim()) {
      error('Customer Name Required', 'Please enter customer full name.');
      return;
    }
    const cleanPhone = String(billForm.phone).replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 10) {
      error('Valid Mobile Required', 'Please enter a valid 10-digit mobile number.');
      return;
    }

    const hasFoldWeight = Number(billForm.foldWeightKg) > 0;
    const hasIronWeight = Number(billForm.ironWeightKg) > 0;
    const hasActiveWeight = billForm.pricingType === 'per_kg' && Number(billForm.weightKg) > 0;
    const hasAnyWeight = hasFoldWeight || hasIronWeight || hasActiveWeight;

    if (billForm.pricingType === 'per_item' && billForm.items.length === 0 && !hasAnyWeight) {
      error('No Items Added', 'Please add at least 1 garment/item or enter weighed laundry weight.');
      return;
    }

    if (billForm.pricingType === 'per_kg' && !hasAnyWeight && billForm.items.length === 0) {
      error('Weight Required', 'Please enter or select the weighed laundry weight in Kg.');
      return;
    }

    setIsCreatingBill(true);
    try {
      const nowPerf = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const billStartMs = nowPerf();

      // Only set weight if manually entered by cashier (do not calculate weight automatically from garment count)
      const totalWeighedKg = (Number(billForm.foldWeightKg) || 0) + (Number(billForm.ironWeightKg) || 0) || (billForm.pricingType === 'per_kg' && Number(billForm.weightKg) > 0 ? Number(billForm.weightKg) : null);
      const isWeightEntered = Boolean(totalWeighedKg && totalWeighedKg > 0);
      const estWeight = isWeightEntered ? totalWeighedKg : null;

      // Generate next 5-digit sequential number or use cashier-entered 4-digit offline bill slip number
      const seqStart = nowPerf();
      const seqData = await orderService.getNextOrderSequence();
      const sequenceMs = Math.round(nowPerf() - seqStart);
      const seqDiag = orderService.getLastSequenceDiagnostics?.() || null;
      const customBill = billForm.manualBillNumber?.trim();
      const finalOrderNum = customBill 
        ? (customBill.startsWith('TW-') ? customBill : `TW-${customBill}`)
        : seqData.orderNumber;
      const finalInvoiceNum = customBill 
        ? (customBill.startsWith('TW-') ? customBill : `TW-${customBill}`)
        : seqData.invoiceNumber;

      const resolvedPaymentStatus = balanceDueAmount === 0 
        ? 'PAID' 
        : (effectiveReceived > 0 ? 'PARTIAL' : 'PENDING');

      const resolvedCounterNum = String(billForm.counterNumber || defaultCounterNumber || '1');
      const targetTermId = resolvedCounterNum === '2' ? 'counter-2' : (resolvedCounterNum === '3' ? 'counter-3' : 'counter-1');
      const branchDef = DEFAULT_BILLING_TERMINALS.find(t => t.id === targetTermId) || DEFAULT_BILLING_TERMINALS[0];
      const resolvedTerminalId = branchDef.id;
      const resolvedTerminalCode = branchDef.code;
      const resolvedStoreBranch = branchDef.locationName;
      const resolvedStoreAddress = branchDef.address;
      const resolvedCashier = branchDef.assignedOperator || terminal?.assignedOperator || session?.operatorName;

      // Construct explicit line items
      const finalItems = [];

      if (Number(billForm.foldWeightKg) > 0) {
        const foldRate = Number(billForm.foldPricePerKg) || 100;
        const foldCost = Math.round(Number(billForm.foldWeightKg) * foldRate);
        finalItems.push({
          name: `🧺 Wash & Fold Scale Batch (${billForm.foldWeightKg} Kg @ ₹${foldRate}/Kg)`,
          serviceName: 'Wash & Fold',
          subServiceName: `Wash & Fold Scale (${billForm.foldWeightKg} Kg)`,
          emoji: '🧺',
          category: 'Wash & Fold Scale',
          unitPrice: foldCost,
          quantity: 1,
          lineTotal: foldCost,
          weightKg: Number(billForm.foldWeightKg),
          pricePerKg: foldRate,
          isWeightItem: true,
        });
      }

      if (Number(billForm.ironWeightKg) > 0) {
        const ironRate = Number(billForm.ironPricePerKg) || 130;
        const ironCost = Math.round(Number(billForm.ironWeightKg) * ironRate);
        finalItems.push({
          name: `🫧 Wash & Steam Iron Scale Batch (${billForm.ironWeightKg} Kg @ ₹${ironRate}/Kg)`,
          serviceName: 'Wash & Steam Iron',
          subServiceName: `Wash & Steam Iron Scale (${billForm.ironWeightKg} Kg)`,
          emoji: '🫧',
          category: 'Wash & Steam Iron Scale',
          unitPrice: ironCost,
          quantity: 1,
          lineTotal: ironCost,
          weightKg: Number(billForm.ironWeightKg),
          pricePerKg: ironRate,
          isWeightItem: true,
        });
      }

      billForm.items.forEach(it => {
        finalItems.push({
          serviceName: it.serviceName || billForm.serviceName,
          subServiceName: it.subServiceName || it.name,
          name: it.name,
          emoji: it.emoji || '👔',
          category: it.category || 'General',
          unitPrice: Number(it.unitPrice || 0),
          quantity: Number(it.quantity || 1),
          lineTotal: Number(it.unitPrice || 0) * Number(it.quantity || 1),
          weightKg: it.weightKg || undefined,
        });
      });

      // Derive composite service name if both were billed
      let resolvedServiceName = billForm.serviceName;
      let resolvedServiceEmoji = billForm.serviceEmoji;
      if (hasFoldWeight && hasIronWeight) {
        resolvedServiceName = '🧺 Wash & Fold + 🫧 Wash & Steam Iron';
        resolvedServiceEmoji = '🧺🫧';
      }

      const orderPayload = {
        id: finalOrderNum,
        orderNumber: finalOrderNum,
        invoiceNumber: finalInvoiceNum,
        manualBillNumber: customBill || '',
        isWalkIn: true,
        orderSource: 'OFFLINE_POS',
        terminalId: resolvedTerminalId,
        terminalCode: resolvedTerminalCode,
        storeBranch: resolvedStoreBranch,
        storeAddress: resolvedStoreAddress,
        storePhone: terminal?.phone || branchDef.phone,
        cashierName: resolvedCashier,
        counterNumber: resolvedCounterNum,
        customer: {
          name: (billForm.customerName || '').trim().toUpperCase(),
          phone: cleanPhone,
          whatsapp: cleanPhone,
          counterNumber: resolvedCounterNum,
          address: `In-Store Walk-in Drop (${resolvedStoreBranch})`,
          storeBranch: resolvedStoreBranch,
          storeAddress: resolvedStoreAddress,
          city: 'Hyderabad',
        },
        customerName: (billForm.customerName || '').trim().toUpperCase(),
        phone: cleanPhone,
        whatsapp: cleanPhone,
        address: `In-Store Walk-in Drop (${resolvedStoreBranch})`,
        serviceId: billForm.serviceId,
        serviceName: resolvedServiceName,
        serviceEmoji: resolvedServiceEmoji,
        pricingType: billForm.pricingType,
        weightKg: totalWeighedKg || undefined,
        pricePerKg: billForm.pricingType === 'per_kg' ? Number(billForm.pricePerKg) : undefined,
        items: finalItems,
        estimatedWeightKg: estWeight,
        actualWeight: estWeight,
        isWeightEntered,
        priceSnapshot: {
          itemsSubtotal: subtotal,
          deliveryFee: 0,
          expressFee,
          discountAmount: 0,
          taxAmount: 0, // GST REMOVED
          taxes: 0,
          finalTotal: finalGrandTotal,
          receivedAmount: effectiveReceived,
          balanceAmount: balanceDueAmount,
          isExpress: billForm.expressOption !== 'STANDARD',
        },
        totalAmount: finalGrandTotal,
        finalPrice: finalGrandTotal,
        receivedAmount: effectiveReceived,
        balanceAmount: balanceDueAmount,
        paymentStatus: resolvedPaymentStatus,
        paymentMethod: billForm.paymentMethod,
        paymentBreakdown: isSplitMode 
          ? { cash: Number(billForm.splitCash || 0), upi: Number(billForm.splitUpi || 0), card: 0 }
          : (billForm.paymentMethod === 'CASH' 
              ? { cash: effectiveReceived, upi: 0, card: 0 }
              : (billForm.paymentMethod === 'UPI_QR' 
                  ? { cash: 0, upi: effectiveReceived, card: 0 }
                  : (billForm.paymentMethod === 'CARD' 
                      ? { cash: 0, upi: 0, card: effectiveReceived }
                      : { cash: 0, upi: 0, card: 0 }))),
        splitCash: isSplitMode ? Number(billForm.splitCash || 0) : undefined,
        splitUpi: isSplitMode ? Number(billForm.splitUpi || 0) : undefined,
        customerStage: 'INSPECTION',
        internalStage: 'RECEIVED_AT_HUB',
        pickupDate: billForm.pickupDate || normalizeDateString(new Date()),
        pickupPeriod: billForm.pickupPeriod || 'MORNING',
        pickupSlot: billForm.pickupSlot || 'In-Store Counter Drop',
        deliveryDate: billForm.deliveryDate || calculateDefaultDelivery(new Date(), billForm.expressOption === 'EXPRESS_24H', billForm.deliveryPeriod).deliveryDate,
        deliveryPeriod: billForm.deliveryPeriod || 'MORNING',
        deliverySlot: billForm.deliverySlot || (TIME_PERIODS[billForm.deliveryPeriod || 'MORNING']?.timeWindow ? `${TIME_PERIODS[billForm.deliveryPeriod || 'MORNING'].label} (${TIME_PERIODS[billForm.deliveryPeriod || 'MORNING'].timeWindow})` : 'Morning (08:00 AM - 12:00 PM)'),
        notes: billForm.notes || 'In-store counter drop-off',
        adminNotes: `POS Order from ${terminal?.name} (Cashier: ${terminal?.assignedOperator})`,
        schedule: {
          pickupDate: billForm.pickupDate || normalizeDateString(new Date()),
          pickupPeriod: billForm.pickupPeriod || 'MORNING',
          pickupSlot: billForm.pickupSlot || 'In-Store Counter Drop',
          deliveryDate: billForm.deliveryDate || calculateDefaultDelivery(new Date(), billForm.expressOption === 'EXPRESS_24H', billForm.deliveryPeriod).deliveryDate,
          deliveryPeriod: billForm.deliveryPeriod || 'MORNING',
          deliverySlot: billForm.deliverySlot || (TIME_PERIODS[billForm.deliveryPeriod || 'MORNING']?.timeWindow ? `${TIME_PERIODS[billForm.deliveryPeriod || 'MORNING'].label} (${TIME_PERIODS[billForm.deliveryPeriod || 'MORNING'].timeWindow})` : 'Morning (08:00 AM - 12:00 PM)'),
          instructions: billForm.notes || 'In-store counter drop-off',
        },
      };

      const createStart = nowPerf();
      const created = await orderService.createOrder(orderPayload);
      const createOrderMs = Math.round(nowPerf() - createStart);
      const createDiag = orderService.getLastCreateDiagnostics?.() || null;

      setLastCreatedOrder(created);

      const statsStart = nowPerf();
      await loadRealtimeShiftStats();
      const shiftStatsMs = Math.round(nowPerf() - statsStart);
      const totalBillMs = Math.round(nowPerf() - billStartMs);

      // Inspect storage errors & slow steps so cashier sees exact bottleneck if storage/sync is slow
      const storageProblems = [];
      if (createDiag?.localStorageError) {
        storageProblems.push(`Browser LocalStorage Full/Failed (${createDiag.localStorageError})`);
      } else if ((createDiag?.localStorageBytes || 0) > 3500000) {
        storageProblems.push(`Browser LocalStorage near limit (${(createDiag.localStorageBytes / (1024 * 1024)).toFixed(2)} MB)`);
      }
      if (createDiag?.indexedDbError) {
        storageProblems.push(`IndexedDB Error (${createDiag.indexedDbError})`);
      }
      if (createDiag?.physicalDiskResult?.connected && !createDiag?.physicalDiskResult?.ok) {
        storageProblems.push(`C:\\TechWash Folder Write Error (${createDiag.physicalDiskResult.error || createDiag.physicalDiskResult.failedFiles?.join(', ') || 'Write failed'})`);
      }
      if (seqDiag?.error) {
        storageProblems.push(`Bill Sequence Error (${seqDiag.error})`);
      }
      if (createDiag?.firestoreError) {
        storageProblems.push(`Firestore Save Error (${createDiag.firestoreError})`);
      }

      const slowBottlenecks = [];
      if (sequenceMs >= 800) slowBottlenecks.push(`Sequence: ${(sequenceMs / 1000).toFixed(1)}s`);
      if ((createDiag?.indexedDbMs || 0) >= 800) slowBottlenecks.push(`IndexedDB: ${(createDiag.indexedDbMs / 1000).toFixed(1)}s`);
      if ((createDiag?.firestoreMs || 0) >= 800) slowBottlenecks.push(`Firestore Save: ${(createDiag.firestoreMs / 1000).toFixed(1)}s`);
      if ((createDiag?.localBridgeMs || 0) >= 800) slowBottlenecks.push(`Local Bridge (9123): ${(createDiag.localBridgeMs / 1000).toFixed(1)}s [${createDiag.localBridgeStatus || 'timeout'}]`);
      if ((createDiag?.physicalDiskMs || 0) >= 800) slowBottlenecks.push(`C:\\TechWash Disk: ${(createDiag.physicalDiskMs / 1000).toFixed(1)}s (${createDiag.physicalDiskResult?.orderCount || 0} orders)`);
      if ((createDiag?.localStorageMs || 0) >= 500) slowBottlenecks.push(`LocalStorage JSON: ${(createDiag.localStorageMs / 1000).toFixed(1)}s`);
      if (shiftStatsMs >= 800) slowBottlenecks.push(`Shift Stats Reload: ${(shiftStatsMs / 1000).toFixed(1)}s`);

      if (storageProblems.length > 0 || slowBottlenecks.length > 0 || totalBillMs >= 2000) {
        console.warn('[POS Bill Diagnostics]', {
          orderNumber: created.orderNumber,
          totalBillMs,
          sequenceMs,
          createOrderMs,
          shiftStatsMs,
          seqDiag,
          createDiag,
        });
        const problemParts = [...storageProblems, ...slowBottlenecks];
        addToast({
          type: 'warning',
          title: storageProblems.length > 0
            ? 'Storage / Sync Problem Detected'
            : `Slow Bill Generation (${(totalBillMs / 1000).toFixed(1)}s)`,
          message: problemParts.length > 0
            ? `Cause: ${problemParts.join(' • ')}`
            : `Total bill creation took ${(totalBillMs / 1000).toFixed(1)}s across local & cloud saves.`,
          duration: 10000,
        });
      }

      success('Invoice Created!', `Bill #${created.orderNumber} (₹${finalGrandTotal}) saved successfully.`);

      if (billForm.autoOpenReceipt) {
        // 1-Click Direct 80mm Thermal Print (NO blocking modal popup, NO 2nd click!)
        receiptService.getReceiptConfig().then((cfg) => {
          const mapped = receiptService.mapOrderToReceiptData(created, cfg);
          const started = printThermalReceiptDirect(mapped, cfg, { includeInternalNotes: false });
          if (!started) {
            setReceiptOrder(created);
          }
        }).catch(() => {
          setReceiptOrder(created);
        });
      }

      if (billForm.autoSendWhatsApp) {
        // Automatically upload PDF to Meta and dispatch approved Utility template in the background
        try {
          const pdfGenStart = nowPerf();
          const pdfBlob = generateInvoicePDFBlob(created);
          const clientPdfMs = Math.round(nowPerf() - pdfGenStart);

          whatsappNotificationService.sendCustomerWhatsAppInvoicePdf({
            order: created,
            pdfBlob,
            phone: cleanPhone,
            customerName: created.customerName,
            terminalId: resolvedTerminalId
          }).then(res => {
            const t = res.timings || {};
            const totalWaMs = (t.totalClientMs || 0) + clientPdfMs;
            if (res.success) {
              info('WhatsApp Delivered', `Official invoice PDF delivered to customer (+${cleanPhone}) via WhatsApp in ${(totalWaMs / 1000).toFixed(1)}s.`);
              if (totalWaMs >= 3000) {
                const netColdStartMs = Math.max(0, (t.apiRoundTripMs || 0) - (t.totalServerMs || 0));
                const waCauses = [];
                if (netColdStartMs >= 800) waCauses.push(`Network/Vercel Cold Start: ${(netColdStartMs / 1000).toFixed(1)}s`);
                if ((t.mediaUploadMs || 0) >= 800) waCauses.push(`Meta PDF Upload: ${(t.mediaUploadMs / 1000).toFixed(1)}s`);
                if ((t.templateSendMs || 0) >= 800) waCauses.push(`Meta Template Send: ${(t.templateSendMs / 1000).toFixed(1)}s`);
                if ((t.firestoreMs || 0) + (t.clientFirestoreMs || 0) >= 600) waCauses.push(`Firestore Log: ${(((t.firestoreMs || 0) + (t.clientFirestoreMs || 0)) / 1000).toFixed(1)}s`);
                if (t.firestoreError || t.clientFirestoreError) waCauses.push(`Firestore Warning: ${t.firestoreError || t.clientFirestoreError}`);

                addToast({
                  type: 'warning',
                  title: `Slow WhatsApp Dispatch (${(totalWaMs / 1000).toFixed(1)}s)`,
                  message: waCauses.length > 0
                    ? `Breakdown: ${waCauses.join(' • ')}`
                    : `PDF: ${clientPdfMs}ms • Server+Meta: ${(totalWaMs / 1000).toFixed(1)}s`,
                  duration: 9000,
                });
              }
            } else {
              console.warn('WhatsApp automatic delivery warning:', res.error, t);
              error('WhatsApp Delivery Notice', `Could not automatically deliver WhatsApp PDF (+${cleanPhone}): ${res.error}. You can retry anytime from the receipt.`);
            }
          }).catch(err => {
            console.warn('WhatsApp automatic dispatch exception:', err);
          });
        } catch (pdfErr) {
          console.warn('PDF generation for WhatsApp failed:', pdfErr);
        }
      }

      // Reset bill form for next customer (retaining active counter number)
      setBillForm({
        ...INITIAL_BILL_STATE,
        counterNumber: resolvedCounterNum,
      });
    } catch (err) {
      error('Billing Error', err.message || 'Failed to generate in-store invoice.');
    } finally {
      setIsCreatingBill(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 0. DEVICE CONFLICT GATE (IF THIS PC IS ALREADY SIGNED IN TO A DIFFERENT STORE)
  if (deviceConflict) {
    return (
      <>
        <SEOHead
          title="Different Store Counter Conflict | Tech Wash"
          description="Physical device is currently bound to another store location."
          canonicalUrl={`${BASE_URL}/billing/${activeTerminalId}`}
        />

        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6 text-slate-100 pos-workspace-screen">
          <div className="w-full max-w-md p-6 sm:p-8 rounded-3xl bg-slate-900 border border-amber-500/40 shadow-2xl text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto shadow-lg shadow-amber-500/20">
              <ShieldAlert className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-bold uppercase tracking-wider border border-amber-500/30 inline-block">
                Physical Store Isolation
              </span>
              <h1 className="text-xl sm:text-2xl font-black text-white font-display">
                Different Store Detected
              </h1>
              <p className="text-xs text-slate-300 leading-relaxed">
                This computer is currently signed in to <strong>{deviceConflict.name}</strong>. Stores are at different physical locations and cannot be mixed on the same computer to prevent bill and inventory confusion.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white/5 border border-white/10 text-xs text-left space-y-2 font-medium">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Current Active Counter:</span>
                <span className="font-mono font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded-lg border border-orange-500/30">
                  {deviceConflict.code}
                </span>
              </div>
              <div className="flex justify-between items-start">
                <span className="text-slate-400 shrink-0">Store Branch:</span>
                <span className="font-semibold text-white text-right truncate max-w-[200px] ml-2">
                  {deviceConflict.locationName}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-white/5">
                <span className="text-slate-400">Attempted Counter:</span>
                <span className="font-mono font-bold text-slate-400">{terminal?.code}</span>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const newSession = await terminalAuthService.quickUnlockTerminal(activeTerminalId);
                    setSession(newSession);
                    setDeviceConflict(null);
                    success('Counter Activated', `Now operating ${newSession.terminalName}`);
                  } catch (err) {
                    terminalAuthService.logoutTerminal(deviceConflict.id);
                    setDeviceConflict(null);
                    setSession(null);
                  }
                }}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-xs shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Sparkles className="w-4 h-4 text-orange-200" />
                <span>Switch to {terminal?.code} & Unlock Now</span>
              </button>

              <button
                type="button"
                onClick={() => navigate(`/billing/${deviceConflict.id}`)}
                className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white font-semibold text-xs transition border border-white/10 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Store className="w-4 h-4 text-slate-400" />
                <span>Return to {deviceConflict.code} ({deviceConflict.locationName?.replace('Tech Wash ', '')})</span>
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  // 1. UNLOCK / SIGN-IN GATE (IF NOT LOGGED IN ON THIS TERMINAL)
  // ─────────────────────────────────────────────────────────────
  if (!session) {
    return (
      <>
        <SEOHead
          title={`${terminal?.name || 'POS Billing Machine'} Sign In | Tech Wash`}
          description="In-Store POS Terminal Sign In for Tech Wash Counter."
          canonicalUrl={`${BASE_URL}/billing/${activeTerminalId}`}
        />

        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6 text-slate-100 pos-workspace-screen">
          <div className="w-full max-w-lg space-y-6">
            
            {/* Header Brand & Quick Admin Actions */}
            <div className="text-center space-y-3">
              <div className="flex items-center justify-center gap-2 flex-wrap pb-1">
                <Link to="/billing" className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 hover:text-white transition">
                  <span>← All Billing Terminals</span>
                </Link>
                <PosQuickNavButtons 
                  branchId={activeTerminalId}
                  showLabelOnMobile={true} 
                  onOpenOrders={() => openModalWithUrl('orders')}
                  onOpenTasks={() => openModalWithUrl('tasks')}
                  onOpenBalances={() => openModalWithUrl('balances')}
                  onOpenExpenses={() => openModalWithUrl('expenses')}
                  onOpenPickups={() => openModalWithUrl('pickups')}
                />
              </div>

              <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-orange-500 to-amber-500 flex items-center justify-center mx-auto text-white shadow-xl shadow-orange-500/20">
                <Store className="w-8 h-8" />
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-white font-display">
                {terminal?.name || 'Counter POS Terminal'}
              </h1>
              <p className="text-xs text-slate-400">
                {terminal?.address || 'Tech Wash Store Location, Hyderabad'}
              </p>
            </div>

            {/* Dedicated Machine Indicator (No cross-switching) */}
            <div className="flex items-center justify-center gap-2 p-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs">
              <span className="text-slate-400 font-medium">Store Counter:</span>
              <span className="px-2.5 py-0.5 rounded-lg bg-orange-500/20 text-orange-300 font-bold font-mono border border-orange-500/30">
                {terminal?.code || 'TW-POS'}
              </span>
              <span className="text-slate-300 text-[11px] truncate max-w-[220px]">
                {terminal?.locationName?.replace('Tech Wash ', '')}
              </span>
            </div>

            {/* Login Box */}
            <div className="p-6 sm:p-8 rounded-3xl bg-slate-900 border border-white/10 shadow-2xl space-y-5">
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span className="text-slate-500">Terminal Code:</span>
                  <span className="font-mono font-bold text-orange-400">{terminal?.code || 'TW-POS'}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span className="text-slate-500">Assigned Cashier:</span>
                  <span className="font-semibold text-slate-200">{terminal?.assignedOperator || 'Cashier'}</span>
                </div>
                <div className="flex justify-between text-slate-300 pt-1 border-t border-white/5">
                  <span className="text-slate-500">Default PIN:</span>
                  <span className="font-mono font-bold text-emerald-400">{terminal?.password || 'techwash1'}</span>
                </div>
              </div>

              {/* Instant 1-Click Cashier Unlock Button */}
              <button
                type="button"
                disabled={isLoggingIn}
                onClick={handleQuickUnlock}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition-all cursor-pointer active:scale-98 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 text-emerald-200" />
                <span>⚡ Instant Cashier Unlock (Start POS Now)</span>
              </button>

              <div className="flex items-center gap-3">
                <div className="h-px bg-white/10 flex-1" />
                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Or Enter Counter PIN</span>
                <div className="h-px bg-white/10 flex-1" />
              </div>

              <form onSubmit={handleTerminalLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Security Password / PIN *
                    </label>
                    <div className="flex items-center gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => {
                          setLoginPassword(terminal?.password || 'techwash1');
                        }}
                        className="text-orange-400 hover:text-orange-300 font-bold underline cursor-pointer"
                      >
                        [Fill '{terminal?.password || 'techwash1'}']
                      </button>
                    </div>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoFocus
                      placeholder={`Enter PIN (e.g. ${terminal?.password || 'techwash1'})`}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-white/20 text-white font-mono text-sm tracking-wider outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-xs flex items-center justify-center gap-2 border border-white/10 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isLoggingIn ? (
                    <>
                      <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      <span>Verifying PIN...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4 text-orange-400" />
                      <span>Sign In with PIN</span>
                    </>
                  )}
                </button>
              </form>

              <div className="pt-2 text-center text-[11px] text-slate-500">
                <span>Admin can reset or assign counter passwords in </span>
                <Link to="/admin/staff" className="text-orange-400 hover:underline font-semibold">
                  Admin Panel
                </Link>
              </div>
            </div>

          </div>
        </div>
      </>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 2. ACTIVE POS BILLING MACHINE INTERFACE
  // ─────────────────────────────────────────────────────────────
  return (
    <>
      <SEOHead
        title={`POS Billing — ${terminal?.name || 'Counter Machine'} | Tech Wash`}
        description="Active In-Store Billing Machine & POS Terminal."
        canonicalUrl={`${BASE_URL}/billing/${activeTerminalId}`}
      />

      <div className="min-h-screen bg-slate-100 text-slate-900 pb-16 pos-workspace-screen print:hidden no-print">
        
        {/* ── TOP COUNTER STATUS & ACTION BAR ── */}
        <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md border-b border-slate-800">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            
            {/* Left: Terminal Identity */}
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-orange-500 text-white flex items-center justify-center font-black shrink-0 shadow-xs">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-bold text-sm text-white font-display">
                    {terminal?.name}
                  </h1>
                  <span className="flex items-center gap-1 px-2 py-0.2 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Online Counter
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate max-w-sm">
                  {terminal?.address} • Cashier: <strong className="text-orange-300">{terminal?.assignedOperator}</strong>
                </p>
              </div>
            </div>

            {/* Right: Shift Stats & Counter Actions */}
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              {/* Advanced Real-Time POS Notification Center with Audio Chime & Push */}
              <PosNotificationCenter
                terminal={terminal}
                activeTerminalId={activeTerminalId}
                onOpenOrder={() => openModalWithUrl('orders')}
                onOpenReceipt={(order) => setReceiptOrder(order)}
                onOpenCollect={() => openModalWithUrl('balances')}
              />

              {/* Direct Quick-Access to Orders, Tasks, Balances & Expenses with Live Notification Numbering */}
              <PosQuickNavButtons 
                branchId={activeTerminalId}
                showLabelOnMobile={true} 
                onOpenOrders={() => openModalWithUrl('orders')}
                onOpenTasks={() => openModalWithUrl('tasks')}
                onOpenBalances={() => openModalWithUrl('balances')}
                onOpenExpenses={() => openModalWithUrl('expenses')}
                onOpenPickups={() => openModalWithUrl('pickups')}
              />

              <div className="hidden md:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">Today's Shift</span>
                  <span className="font-bold text-white font-mono">{shiftCount} Bills</span>
                </div>
                <div className="w-px h-6 bg-white/10" />
                <div>
                  <span className="text-slate-400 block text-[10px]">Shift Collection</span>
                  <span className="font-bold text-emerald-400 font-mono">₹{shiftTotal}</span>
                </div>
              </div>

              {/* Store Current Live Shift */}
              <button
                type="button"
                disabled={isStoringShift}
                onClick={handleStoreShiftSnapshot}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-semibold transition border border-emerald-500/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Permanently store today's shift snapshot in local IndexedDB & cloud"
              >
                <Save className={`w-3.5 h-3.5 text-emerald-400 ${isStoringShift ? 'animate-spin' : ''}`} />
                <span>{isStoringShift ? 'Storing...' : 'Store Shift'}</span>
              </button>

              {/* Today's Shift Report (PDF) */}
              <button
                type="button"
                disabled={isLoadingReport}
                onClick={() => handleOpenShiftReport(null, 'today')}
                className="px-3 py-1.5 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 text-xs font-semibold transition border border-orange-500/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Print today's live shift settlement report for this counter"
              >
                <Printer className="w-3.5 h-3.5 text-orange-400" />
                <span>{isLoadingReport ? 'Loading...' : 'Shift Report (PDF)'}</span>
              </button>

              {/* Past Shifts Dropdown / Selector */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowPastShiftPicker(prev => !prev)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-300 transition flex items-center gap-1.5 cursor-pointer"
                  title="View or print past day shifts"
                >
                  <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Past Shifts</span>
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </button>

                {showPastShiftPicker && (
                  <div className="absolute right-0 top-full mt-2 w-64 p-3 bg-slate-900 border border-slate-700 rounded-2xl shadow-xl z-50 text-white space-y-2.5">
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                      <span className="text-xs font-bold text-slate-200">Select Shift Date</span>
                      <button
                        type="button"
                        onClick={() => setShowPastShiftPicker(false)}
                        className="text-slate-400 hover:text-white text-xs cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenShiftReport(null, 'today')}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-orange-300 transition text-left cursor-pointer"
                      >
                        📅 Today
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenShiftReport(null, 'yesterday')}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition text-left cursor-pointer"
                      >
                        ⏪ Yesterday
                      </button>
                    </div>

                    <div className="space-y-1 pt-1 border-t border-slate-800">
                      <label className="block text-[10px] text-slate-400 font-bold uppercase">
                        Pick Specific Date:
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="date"
                          value={selectedPastDate || new Date().toISOString().split('T')[0]}
                          onChange={(e) => setSelectedPastDate(e.target.value)}
                          className="w-full px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white outline-none font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedPastDate) {
                              handleOpenShiftReport(selectedPastDate, 'single');
                            }
                          }}
                          className="px-2.5 py-1 bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold rounded-lg cursor-pointer"
                        >
                          Open
                        </button>
                      </div>
                    </div>

                    <div className="pt-1">
                      <Link
                        to="/admin/reports"
                        target="_blank"
                        className="text-[11px] text-orange-400 hover:text-orange-300 font-semibold flex items-center gap-1 justify-center"
                      >
                        <span>Open Full Date-Wise Archive</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Direct Link to Counter Orders in Order Management */}
              <Link
                to={`/admin/orders?branch=${activeTerminalId}&channel=OFFLINE_POS`}
                target="_blank"
                className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 text-xs font-semibold transition border border-blue-500/40"
                title="View all bills & orders for this branch in Order Management"
              >
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                <span>Counter Orders</span>
                <ExternalLink className="w-3 h-3 opacity-70" />
              </Link>

              <Link
                to="/admin/reports?preset=30days"
                target="_blank"
                className="hidden xl:flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-300 transition"
                title="Open 30-Day Master History in new tab"
              >
                <span>30-Day History</span>
                <ExternalLink className="w-3 h-3" />
              </Link>

              {/* Dedicated Store Counter Identity (Locked & Isolated to this physical branch) */}
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-500/15 border border-orange-500/30 text-xs font-bold text-orange-300">
                <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                <span className="text-[10px] uppercase font-bold text-slate-400">Counter:</span>
                <span className="px-2 py-0.5 rounded-md bg-orange-500 text-white font-mono font-black text-xs shadow-xs">
                  {terminal?.code || 'TW-POS'}
                </span>
                <span className="text-[10px] text-slate-300 font-medium hidden 2xl:inline truncate max-w-[160px]">
                  {terminal?.locationName?.replace('Tech Wash ', '')}
                </span>
              </div>

              <Link
                to="/billing"
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-300 transition flex items-center gap-1"
                title="View All Billing Machines Hub"
              >
                <span>All Machines</span>
              </Link>

              <button
                type="button"
                onClick={() => setBillForm({ ...INITIAL_BILL_STATE, counterNumber: defaultCounterNumber })}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-300 transition flex items-center gap-1 cursor-pointer"
                title="Clear inputs for next customer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>New Bill</span>
              </button>

              <button
                type="button"
                onClick={handleTerminalLogout}
                className="px-3 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-semibold transition border border-red-500/30 flex items-center gap-1 cursor-pointer"
                title="Lock this counter terminal"
              >
                <Lock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Lock Counter</span>
              </button>
            </div>

          </div>
        </header>

        {/* ── MAIN POS WORKSPACE GRID ── */}
        <main className="max-w-[1600px] mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* ══════════════════════════════════════════════════════════
              LEFT / CENTER AREA (COL 1-7): 1-STEP SERVICE & CATALOG
             ══════════════════════════════════════════════════════════ */}
          <div className="lg:col-span-7 space-y-4">
            
            {/* 1. CUSTOMER & DELIVERY SCHEDULE CARD */}
            <section className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 uppercase tracking-wider text-xs">
                  <User className="w-4 h-4 text-orange-600" />
                  <span>Customer & Delivery Schedule</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                    Drop: Today Counter
                  </span>
                  <span className="text-[11px] font-bold text-orange-700 bg-orange-100 px-2.5 py-0.5 rounded-md border border-orange-200">
                    🚚 Delivery: {billForm.deliveryDate || 'Select Date'} ({billForm.deliveryPeriod || 'MORNING'})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {/* 4-Digit Offline Bill / Slip Number Input */}
                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    4-Digit Bill No. / Slip #
                  </label>
                  <Input
                    placeholder="e.g. 1042 (Auto if blank)"
                    value={billForm.manualBillNumber}
                    onChange={(e) => setBillForm({ ...billForm, manualBillNumber: e.target.value.replace(/[^0-9A-Za-z\-]/g, '').slice(0, 8) })}
                    className="font-mono font-bold text-orange-600 bg-orange-50/50"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">Customer Name *</label>
                  <Input
                    required
                    placeholder="e.g. RAMESH KUMAR"
                    value={billForm.customerName}
                    onChange={(e) => setBillForm({ ...billForm, customerName: e.target.value.toUpperCase() })}
                    className="uppercase font-bold tracking-wide"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">10-Digit Mobile / WhatsApp *</label>
                  <Input
                    required
                    type="tel"
                    placeholder="e.g. 9876543210"
                    value={billForm.phone}
                    onChange={(e) => setBillForm({ ...billForm, phone: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-slate-800">
                      <Laptop className="w-3.5 h-3.5 text-orange-600" />
                      <span>Counter Number *</span>
                    </span>
                    <span className="text-[10px] text-orange-600 font-bold bg-orange-50 px-1.5 py-0.2 rounded border border-orange-200">
                      POS-0{billForm.counterNumber || defaultCounterNumber}
                    </span>
                  </label>
                  <select
                    value={billForm.counterNumber || defaultCounterNumber}
                    onChange={(e) => setBillForm({ ...billForm, counterNumber: e.target.value })}
                    className="w-full h-10 px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold text-slate-800 text-xs shadow-2xs focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 cursor-pointer"
                  >
                    <option value="1">Counter 1 — TW-POS-01 (Main Manikonda)</option>
                    <option value="2">Counter 2 — TW-POS-02 (Branch 1 Tolichowki)</option>
                    <option value="3">Counter 3 — TW-POS-03 (Pick Up Point Ambience)</option>
                  </select>
                </div>
              </div>

              {/* Delivery Date & Time-of-Day Slots */}
              <div className="pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-slate-700 font-bold text-xs flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-orange-600" />
                      <span>Expected Delivery Date *</span>
                    </label>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const calc = calculateDefaultDelivery(billForm.pickupDate, true, billForm.deliveryPeriod);
                          setBillForm(prev => ({ ...prev, deliveryDate: calc.deliveryDate, expressOption: 'EXPRESS_24H' }));
                        }}
                        className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 cursor-pointer"
                        title="Set 24-hour express delivery"
                      >
                        ⚡ +1 Day (Express)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const calc = calculateDefaultDelivery(billForm.pickupDate, false, billForm.deliveryPeriod);
                          setBillForm(prev => ({ ...prev, deliveryDate: calc.deliveryDate, expressOption: 'STANDARD' }));
                        }}
                        className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                        title="Set 48-hour standard delivery"
                      >
                        🛡️ +2 Days
                      </button>
                    </div>
                  </div>
                  <Input
                    type="date"
                    value={billForm.deliveryDate}
                    min={new Date().toISOString().split('T')[0]}
                    onChange={(e) => setBillForm({ ...billForm, deliveryDate: e.target.value })}
                    className="font-medium text-xs py-1.5"
                  />
                </div>

                <div className="md:col-span-7 space-y-1.5">
                  <label className="text-slate-700 font-bold text-xs flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-orange-600" />
                    <span>Delivery Time Window *</span>
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {TIME_SLOTS.map((slot) => {
                      const isSelected = (billForm.deliveryPeriod === slot.period) || (billForm.deliverySlot?.includes(slot.time));
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setBillForm(prev => ({
                            ...prev,
                            deliveryPeriod: slot.period,
                            deliverySlot: slot.label,
                          }))}
                          className={`px-2 py-1.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                            isSelected
                              ? 'bg-orange-500 text-white border-orange-500 font-bold shadow-xs ring-1 ring-orange-300'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 font-medium'
                          }`}
                        >
                          <span className="text-xs">{slot.icon} {slot.period === 'MORNING' ? 'Morning' : slot.period === 'AFTERNOON' ? 'Afternoon' : 'Evening'}</span>
                          <span className={`text-[10px] ${isSelected ? 'text-orange-100' : 'text-slate-500'}`}>
                            {slot.shortLabel.split(' ')[1] || slot.time}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* 2. 1-STEP CORE SERVICE SELECTOR */}
            <section className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 uppercase tracking-wider text-xs">
                  <Sparkles className="w-4 h-4 text-orange-600" />
                  <span>1. Select Service Category</span>
                </div>
                <span className="text-xs font-bold text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full border border-orange-200">
                  {billForm.serviceEmoji} {billForm.serviceName} {billForm.pricingType === 'per_kg' ? `(₹${billForm.pricePerKg}/Kg)` : ''}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {posServices.map((srv) => {
                  const isSelected = billForm.serviceId === srv.id;
                  const isWeighed = Boolean(srv.perKg);
                  return (
                    <button
                      key={srv.id}
                      type="button"
                      onClick={() => handleSelectService(srv)}
                      className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between gap-1.5 cursor-pointer relative ${
                        isSelected
                          ? srv.id === 'srv-wash-and-fold'
                            ? 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white border-emerald-600 shadow-md ring-2 ring-emerald-400/40'
                            : srv.id === 'srv-wash-and-iron'
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-700 text-white border-purple-600 shadow-md ring-2 ring-purple-400/40'
                              : 'bg-gradient-to-r from-orange-500 to-amber-500 text-white border-orange-500 shadow-md ring-2 ring-orange-400/30'
                          : srv.id === 'srv-wash-and-fold'
                            ? 'bg-emerald-50/50 hover:bg-emerald-50 border-emerald-200 text-slate-800'
                            : srv.id === 'srv-wash-and-iron'
                              ? 'bg-purple-50/50 hover:bg-purple-50 border-purple-200 text-slate-800'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-2xl">{srv.emoji}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                          isSelected
                            ? 'bg-black/20 text-white'
                            : isWeighed
                              ? srv.id === 'srv-wash-and-fold' ? 'bg-emerald-100 text-emerald-800' : 'bg-purple-100 text-purple-800'
                              : 'bg-slate-200/80 text-slate-700'
                        }`}>
                          {isWeighed ? `₹${srv.defaultPrice}/Kg` : `From ₹${srv.defaultPrice}`}
                        </span>
                      </div>
                      <div>
                        <div className={`font-bold text-xs leading-tight ${isSelected ? 'text-white' : 'text-slate-900'}`}>
                          {srv.name}
                        </div>
                        <p className={`text-[10px] truncate ${isSelected ? 'text-white/80' : 'text-slate-500'}`}>
                          {isWeighed ? 'Scale Weighed Laundry' : 'Per Piece Garment Care'}
                        </p>
                      </div>
                      {isSelected && (
                        <div className="absolute top-2 right-2">
                          <CheckCircle2 className="w-4 h-4 text-white" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. DYNAMIC 1-STEP INTERFACE: WEIGHED SCALE OR SERVICE CATALOG */}
            {isWeighedService ? (
              /* ── 3A. WEIGHED LAUNDRY CONTROL PANEL (WASH & FOLD VS WASH & STEAM IRON) ── */
              <section className={`p-5 rounded-2xl border-2 shadow-xs space-y-4 ${
                billForm.serviceId === 'srv-wash-and-fold'
                  ? 'bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/40 border-emerald-300'
                  : 'bg-gradient-to-br from-purple-50/80 via-white to-indigo-50/40 border-purple-300'
              }`}>
                {/* 1-Click Top Scale Switcher Tabs */}
                <div className="flex items-center gap-2 p-1.5 bg-slate-900/5 rounded-2xl border border-slate-200/80">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 pl-2 hidden sm:inline">
                    Active Scale:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const waf = posServices.find(s => s.id === 'srv-wash-and-fold');
                      if (waf) handleSelectService(waf);
                    }}
                    className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      billForm.serviceId === 'srv-wash-and-fold'
                        ? 'bg-emerald-600 text-white shadow-md ring-2 ring-emerald-400/40'
                        : 'bg-white text-slate-700 hover:bg-emerald-50 border border-slate-200'
                    }`}
                  >
                    <span>🧺 Wash & Fold Scale (₹{dynamicWeightBands.foldRate}/Kg)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const wai = posServices.find(s => s.id === 'srv-wash-and-iron');
                      if (wai) handleSelectService(wai);
                    }}
                    className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      billForm.serviceId === 'srv-wash-and-iron'
                        ? 'bg-purple-600 text-white shadow-md ring-2 ring-purple-400/40'
                        : 'bg-white text-slate-700 hover:bg-purple-50 border border-slate-200'
                    }`}
                  >
                    <span>🫧 Wash & Steam Iron Scale (₹{dynamicWeightBands.ironRate}/Kg)</span>
                  </button>
                </div>

                {/* Header & Subtotal */}
                <div className={`flex flex-wrap items-center justify-between gap-2 border-b pb-3 ${
                  billForm.serviceId === 'srv-wash-and-fold' ? 'border-emerald-200' : 'border-purple-200'
                }`}>
                  <div className="flex items-center gap-2.5">
                    <div className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-xs text-lg ${
                      billForm.serviceId === 'srv-wash-and-fold' ? 'bg-emerald-600' : 'bg-purple-600'
                    }`}>
                      <Scale className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className={`font-bold text-sm sm:text-base font-display ${
                          billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-950' : 'text-purple-950'
                        }`}>
                          {billForm.serviceEmoji} {billForm.serviceName}
                        </h2>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                          billForm.serviceId === 'srv-wash-and-fold' 
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                            : 'bg-purple-100 text-purple-800 border border-purple-300'
                        }`}>
                          {billForm.serviceId === 'srv-wash-and-fold' ? `₹${dynamicWeightBands.foldRate}/Kg Base Scale` : `₹${dynamicWeightBands.ironRate}/Kg Base Scale`}
                        </span>
                      </div>
                      <p className={`text-[11px] font-medium ${
                        billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-700' : 'text-purple-700'
                      }`}>
                        {billForm.serviceId === 'srv-wash-and-fold'
                          ? '100% RO Soft Water Wash + Moisture Controlled Dry + Store Style Fold'
                          : '100% RO Soft Water Wash + Bio-Enzymes + 3D Tension Steam Form Press'}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className={`text-xs block font-semibold ${
                      billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-700' : 'text-purple-700'
                    }`}>
                      {billForm.serviceId === 'srv-wash-and-fold' ? '🧺 Wash & Fold Subtotal:' : '🫧 Wash & Steam Iron Subtotal:'}
                    </span>
                    <span className={`text-2xl font-black font-mono ${
                      billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-900' : 'text-purple-900'
                    }`}>
                      ₹{billForm.serviceId === 'srv-wash-and-fold' 
                        ? Math.round((Number(billForm.foldWeightKg || billForm.weightKg) || 0) * (Number(billForm.foldPricePerKg || billForm.pricePerKg) || dynamicWeightBands.foldRate))
                        : Math.round((Number(billForm.ironWeightKg || billForm.weightKg) || 0) * (Number(billForm.ironPricePerKg || billForm.pricePerKg) || dynamicWeightBands.ironRate))}
                    </span>
                  </div>
                </div>

                {/* 1-Click Rate Presets by Customer Persona */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${
                      billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-900' : 'text-purple-900'
                    }`}>
                      ⚡ Select Rate / Kg by Category Persona:
                    </span>
                    <span className="text-[10px] text-slate-500 font-semibold">
                      Current Scale Rate: <strong>₹{billForm.serviceId === 'srv-wash-and-fold' ? (billForm.foldPricePerKg || billForm.pricePerKg || dynamicWeightBands.foldRate) : (billForm.ironPricePerKg || billForm.pricePerKg || dynamicWeightBands.ironRate)}/Kg</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(billForm.serviceId === 'srv-wash-and-fold' 
                      ? dynamicPersonaBands.foldPriceBands 
                      : dynamicPersonaBands.ironPriceBands
                    ).map((persona) => {
                      const currentSelectedRate = Number(billForm.serviceId === 'srv-wash-and-fold' 
                        ? (billForm.foldPricePerKg || billForm.pricePerKg || dynamicWeightBands.foldRate) 
                        : (billForm.ironPricePerKg || billForm.pricePerKg || dynamicWeightBands.ironRate));
                      const isSelected = currentSelectedRate === persona.rate;
                      const isFold = billForm.serviceId === 'srv-wash-and-fold';

                      return (
                        <button
                          key={persona.label}
                          type="button"
                          onClick={() => handleUpdatePricePerKg(persona.rate)}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isSelected
                              ? isFold 
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                : 'bg-purple-600 text-white border-purple-600 shadow-xs'
                              : isFold
                                ? 'bg-white hover:bg-emerald-50 text-slate-800 border-emerald-200'
                                : 'bg-white hover:bg-purple-50 text-slate-800 border-purple-200'
                          }`}
                        >
                          <span className="text-xs font-bold block">{persona.label}</span>
                          <span className={`text-[11px] font-mono font-black ${
                            isSelected 
                              ? isFold ? 'text-emerald-100' : 'text-purple-100' 
                              : isFold ? 'text-emerald-700' : 'text-purple-700'
                          }`}>
                            ₹{persona.rate} / Kg
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Weight & Rate Input Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className={`block text-xs font-bold uppercase tracking-wider ${
                      billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-950' : 'text-purple-950'
                    }`}>
                      {billForm.serviceId === 'srv-wash-and-fold' ? '🧺 Wash & Fold Scale Weight (in Kg) *' : '🫧 Wash & Steam Iron Scale Weight (in Kg) *'}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        placeholder={billForm.serviceId === 'srv-wash-and-fold' ? "e.g. 4.0 (Fold Kg)" : "e.g. 3.5 (Steam Iron Kg)"}
                        value={billForm.serviceId === 'srv-wash-and-fold' ? (billForm.foldWeightKg || (billForm.pricingType === 'per_kg' ? billForm.weightKg : '')) : (billForm.ironWeightKg || (billForm.pricingType === 'per_kg' ? billForm.weightKg : ''))}
                        onChange={(e) => handleUpdateWeight(e.target.value)}
                        className={`w-full px-4 py-2.5 bg-white border-2 rounded-xl font-mono text-base font-black outline-none ${
                          billForm.serviceId === 'srv-wash-and-fold'
                            ? 'border-emerald-300 text-emerald-950 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20'
                            : 'border-purple-300 text-purple-950 focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20'
                        }`}
                      />
                      <span className={`absolute right-4 top-1/2 -translate-y-1/2 font-bold text-xs ${
                        billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-600' : 'text-purple-600'
                      }`}>
                        Kg
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className={`block text-xs font-bold uppercase tracking-wider ${
                      billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-950' : 'text-purple-950'
                    }`}>
                      Rate per Kg (₹ / Kg) *
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        placeholder={billForm.serviceId === 'srv-wash-and-fold' ? String(dynamicWeightBands.foldRate) : String(dynamicWeightBands.ironRate)}
                        value={billForm.serviceId === 'srv-wash-and-fold' ? (billForm.foldPricePerKg || billForm.pricePerKg || dynamicWeightBands.foldRate) : (billForm.ironPricePerKg || billForm.pricePerKg || dynamicWeightBands.ironRate)}
                        onChange={(e) => handleUpdatePricePerKg(e.target.value)}
                        className={`w-full px-4 py-2.5 bg-white border-2 rounded-xl font-mono text-base font-black outline-none ${
                          billForm.serviceId === 'srv-wash-and-fold'
                            ? 'border-emerald-300 text-emerald-950 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20'
                            : 'border-purple-300 text-purple-950 focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20'
                        }`}
                      />
                      <span className={`absolute right-4 top-1/2 -translate-y-1/2 font-bold text-xs ${
                        billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-600' : 'text-purple-600'
                      }`}>
                        /Kg
                      </span>
                    </div>
                  </div>
                </div>

                {/* Distinct Weight Bands */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${
                      billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-800' : 'text-purple-800'
                    }`}>
                      {billForm.serviceId === 'srv-wash-and-fold' ? '🧺 Wash & Fold Weight Bands:' : '🫧 Wash & Steam Iron Weight Bands:'}
                    </span>
                    <span className="text-[10px] text-slate-500 font-semibold">
                      Click preset to auto-set weight & calculate total
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {(billForm.serviceId === 'srv-wash-and-fold' ? dynamicWeightBands.foldBands : dynamicWeightBands.ironBands).map((band) => {
                      const activeWt = Number(billForm.serviceId === 'srv-wash-and-fold' ? (billForm.foldWeightKg || billForm.weightKg) : (billForm.ironWeightKg || billForm.weightKg));
                      const activeRate = Number(billForm.serviceId === 'srv-wash-and-fold' ? (billForm.foldPricePerKg || billForm.pricePerKg || dynamicWeightBands.foldRate) : (billForm.ironPricePerKg || billForm.pricePerKg || dynamicWeightBands.ironRate));
                      const isSelected = activeWt === band.wt;
                      const calculatedBandTotal = Math.round(band.wt * activeRate);

                      return (
                        <button
                          key={band.wt}
                          type="button"
                          onClick={() => handleUpdateWeight(String(band.wt))}
                          className={`p-2 rounded-xl text-left transition-all cursor-pointer border flex flex-col justify-between ${
                            isSelected
                              ? billForm.serviceId === 'srv-wash-and-fold'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-400/40'
                                : 'bg-purple-600 text-white border-purple-600 shadow-xs ring-2 ring-purple-400/40'
                              : billForm.serviceId === 'srv-wash-and-fold'
                                ? 'bg-white hover:bg-emerald-50 text-slate-800 border-emerald-200'
                                : 'bg-white hover:bg-purple-50 text-slate-800 border-purple-200'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-black text-xs">{band.label}</span>
                            <span className={`text-[10px] font-mono font-bold ${
                              isSelected ? 'text-white font-extrabold' : billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-700' : 'text-purple-700'
                            }`}>
                              ₹{calculatedBandTotal}
                            </span>
                          </div>
                          <span className={`text-[9px] truncate mt-0.5 ${
                            isSelected ? 'text-white/85' : 'text-slate-500'
                          }`}>
                            {band.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sub-Services & Clothes Breakdown for Weighed Laundry (Categorized) */}
                <div className={`pt-3 border-t space-y-3 ${
                  billForm.serviceId === 'srv-wash-and-fold' ? 'border-emerald-200' : 'border-purple-200'
                }`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className={`text-xs font-bold block ${
                        billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-950' : 'text-purple-950'
                      }`}>
                        👔 {billForm.serviceName} Clothes Count (Categorized for Tagging & Receipt):
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium">
                        Tallying {billForm.items.reduce((acc, it) => acc + (it.quantity || 0), 0)} pieces under {billForm.serviceName}
                      </span>
                    </div>

                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                      billForm.serviceId === 'srv-wash-and-fold'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}>
                      {filteredWeighedLaundryItems.length} Clothes in View
                    </span>
                  </div>

                  {/* Weighed Category Filter Chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                    {activeWeighedCategories.map((cat) => (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setWeighedCategoryFilter(cat.key)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap border flex items-center gap-1.5 cursor-pointer ${
                          weighedCategoryFilter === cat.key
                            ? billForm.serviceId === 'srv-wash-and-fold'
                              ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs ring-2 ring-emerald-400/30'
                              : 'bg-purple-700 text-white border-purple-700 shadow-xs ring-2 ring-purple-400/30'
                            : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span>{cat.emoji}</span>
                        <span>{cat.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Weighed Clothes Search Input */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder={`🔍 Search clothes (e.g. Shirt, Saree, Bedsheet, Kurta, Leggings)...`}
                      value={weighedItemSearch}
                      onChange={(e) => setWeighedItemSearch(e.target.value)}
                      className="w-full pl-8 pr-16 py-1.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 font-medium focus:ring-2 focus:ring-orange-500 outline-none"
                    />
                    {weighedItemSearch && (
                      <button
                        type="button"
                        onClick={() => setWeighedItemSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 font-bold text-xs cursor-pointer"
                      >
                        ✕ Clear
                      </button>
                    )}
                  </div>

                  {/* Categorized Clothes Pieces Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
                    {filteredWeighedLaundryItems.map((item) => {
                      const existing = billForm.items.find(it => it.name === item.fullName || it.name === item.displayName || it.name === item.name);
                      const isAdded = !!existing;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleAddWeighedClothesItem(item)}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                            isAdded
                              ? billForm.serviceId === 'srv-wash-and-fold'
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold ring-1 ring-emerald-400 shadow-2xs'
                                : 'bg-purple-50 border-purple-400 text-purple-950 font-bold ring-1 ring-purple-400 shadow-2xs'
                              : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-base">{item.emoji}</span>
                            {isAdded && (
                              <span className={`px-1.5 py-0.2 rounded-md text-white text-[10px] font-black font-mono ${
                                billForm.serviceId === 'srv-wash-and-fold' ? 'bg-emerald-700' : 'bg-purple-700'
                              }`}>
                                ×{existing.quantity} Pcs
                              </span>
                            )}
                          </div>
                          <div className="mt-1">
                            <div className="text-[11px] font-bold leading-tight truncate">{item.displayName || item.name}</div>
                            <div className={`text-[9px] truncate ${
                              billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-700' : 'text-purple-700'
                            }`}>{item.category}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Add-on Treatments for Weighed Laundry */}
                <div className={`pt-3 border-t space-y-2 ${
                  billForm.serviceId === 'srv-wash-and-fold' ? 'border-emerald-200' : 'border-purple-200'
                }`}>
                  <span className={`text-[11px] font-bold block ${
                    billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-900' : 'text-purple-900'
                  }`}>
                    + Optional Laundry Add-ons & Treatments:
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { name: 'Antiseptic Fabric Sanitization', price: 40, emoji: '🛡️', cat: 'Sanitization' },
                      { name: 'Luxury Fold & Box Packing', price: 50, emoji: '🎁', cat: 'Packaging' },
                      { name: 'Collar & Cuff Stain Treatment', price: 100, emoji: '🧼', cat: 'Stain Care' },
                      { name: 'Silk Softener Rinse', price: 50, emoji: '🌸', cat: 'Softener' },
                    ].map((addon, idx) => {
                      const isAdded = billForm.items.some(it => it.name === addon.name);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleAddCatalogItem(addon)}
                          className={`p-2 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer flex flex-col justify-between ${
                            isAdded
                              ? billForm.serviceId === 'srv-wash-and-fold'
                                ? 'bg-emerald-100 border-emerald-400 text-emerald-950 font-bold ring-1 ring-emerald-400'
                                : 'bg-purple-100 border-purple-400 text-purple-950 font-bold ring-1 ring-purple-400'
                              : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span>{addon.emoji}</span>
                            <span className={`font-mono font-bold ${
                              billForm.serviceId === 'srv-wash-and-fold' ? 'text-emerald-700' : 'text-purple-700'
                            }`}>+₹{addon.price}</span>
                          </div>
                          <span className="text-[10px] mt-1 leading-tight line-clamp-1">{addon.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

              </section>
            ) : (
              /* ── 3B. 1-STEP ITEM CATALOG GRID ── */
              <section className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900 uppercase tracking-wider text-xs">
                    <Tag className="w-4 h-4 text-orange-600" />
                    <span>{billForm.serviceEmoji} {billForm.serviceName} Catalog ({activeServiceCatalog.length} Items)</span>
                  </div>
                  <span className="text-[11px] text-slate-400">Click item to add directly to invoice</span>
                </div>

                {/* Sub-category chips (if Dry Cleaning is active) */}
                {billForm.serviceId === 'srv-dry-cleaning' && !itemSearch && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                    {[
                      { key: 'ALL', label: 'All Garments', emoji: '✨' },
                      { key: 'MEN', label: "Men's Tops & Suits", emoji: '👔' },
                      { key: 'WOMEN', label: "Women's & Dresses", emoji: '👗' },
                      { key: 'SAREES_ETHNIC', label: 'Sarees & Ethnic', emoji: '🥻' },
                      { key: 'KIDS', label: 'Kids Wear', emoji: '👶' },
                    ].map((cat) => (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setSubCategoryFilter(cat.key)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap border flex items-center gap-1 cursor-pointer ${
                          subCategoryFilter === cat.key
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span>{cat.emoji}</span>
                        <span>{cat.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Live Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder={`🔍 Search garments (e.g. ${billForm.serviceId === 'srv-saree-spa' ? 'Pattu, Silk, Zari, Blouse' : 'Shirt, Blazer, Saree, Kurta, Shoes, Curtains'})...`}
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    className="w-full pl-10 pr-20 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 font-medium focus:ring-2 focus:ring-orange-500 outline-none"
                  />
                  {itemSearch && (
                    <button
                      type="button"
                      onClick={() => setItemSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 font-bold text-xs cursor-pointer"
                    >
                      ✕ Clear
                    </button>
                  )}
                </div>

                {/* Garments Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
                  {activeServiceCatalog.map((item) => {
                    const existing = billForm.items.find(it => it.name === item.name);
                    const isAdded = !!existing;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleAddCatalogItem(item)}
                        className={`p-2.5 rounded-xl border text-left transition-all group flex flex-col justify-between gap-1 cursor-pointer active:scale-95 ${
                          isAdded
                            ? 'bg-orange-50/95 border-orange-400 ring-1 ring-orange-400/40 shadow-xs'
                            : 'bg-slate-50 hover:bg-orange-50/50 border-slate-200 hover:border-orange-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-base">{item.emoji || '👔'}</span>
                          {isAdded && (
                            <span className="px-1.5 py-0.5 rounded-md bg-orange-600 text-white text-[10px] font-black font-mono">
                              ×{existing.quantity}
                            </span>
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-xs truncate group-hover:text-orange-950" title={item.name}>
                            {item.name}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {item.categoryName || 'Care'}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-slate-200/60 mt-0.5">
                          <span className="font-mono font-black text-orange-600 text-xs">
                            ₹{item.price}
                          </span>
                          <span className="text-[10px] font-bold text-slate-600 group-hover:text-orange-600">
                            + Add
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 4. MANUAL CUSTOM BILLING & EXTRA CHARGES */}
            <section className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-emerald-500/10 border border-orange-500/30 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-200/60 pb-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-orange-500 text-white flex items-center justify-center shadow-xs">
                    <Zap className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-black text-slate-900 text-xs uppercase tracking-wider">
                      Manual Custom Billing & Extra Charges
                    </span>
                    <span className="text-[11px] text-slate-600 block">
                      Add any custom item, stain treatment, alteration or special rate.
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold text-slate-800 mb-1">
                    Custom Item Description *
                  </label>
                  <Input
                    placeholder="e.g. Wine Stain Removal, Silk Zari Polish, Alteration"
                    value={customItem.name}
                    onChange={(e) => setCustomItem({ ...customItem, name: e.target.value })}
                    className="bg-white text-xs font-semibold"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-800 mb-1">
                    Category Tag
                  </label>
                  <select
                    value={customItem.category}
                    onChange={(e) => setCustomItem({ ...customItem, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 outline-none"
                  >
                    <option value="Custom Extra Service">Custom Service</option>
                    <option value="Special Stain Treatment">Stain Treatment</option>
                    <option value="Alteration & Repair">Alteration & Repair</option>
                    <option value="Zari Polishing & Shield">Zari Polish</option>
                    <option value="Express Surcharge">Express Fee</option>
                    <option value="Packing & Box">Packaging</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-800 mb-1">
                    Rate (₹) *
                  </label>
                  <Input
                    type="number"
                    min="0"
                    placeholder="₹ Rate"
                    value={customItem.price}
                    onChange={(e) => setCustomItem({ ...customItem, price: e.target.value })}
                    className="bg-white text-xs font-bold text-orange-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddCustomItem}
                    className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-orange-500/20 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </section>

          </div>

          {/* ══════════════════════════════════════════════════════════
              RIGHT AREA (COL 8-12): LIVE BILL, EDITABLE PRICES & TOTAL
             ══════════════════════════════════════════════════════════ */}
          <div className="lg:col-span-5 space-y-4">
            
            {/* INVOICE LINE ITEMS & CART */}
            <div className="p-5 rounded-3xl bg-white border-2 border-slate-200 shadow-md space-y-4 sticky top-18">
              
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-orange-600" />
                  <span className="font-bold text-sm text-slate-900 uppercase tracking-wide">
                    Invoice Items ({billForm.items.length}{((Number(billForm.foldWeightKg) > 0) || (Number(billForm.ironWeightKg) > 0)) ? ' + Scale Batches' : (isWeighedService && billForm.weightKg ? ' + Scale Batch' : '')})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setBillForm({ ...billForm, items: [], weightKg: '', foldWeightKg: '', ironWeightKg: '' })}
                  disabled={billForm.items.length === 0 && !billForm.weightKg && !billForm.foldWeightKg && !billForm.ironWeightKg}
                  className="text-xs font-bold text-red-500 hover:text-red-700 disabled:opacity-30 cursor-pointer"
                >
                  Clear All
                </button>
              </div>

              {/* Items List */}
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                
                {/* 🧺 Wash & Fold Weighed Batch Line */}
                {(Number(billForm.foldWeightKg) > 0 || (billForm.serviceId === 'srv-wash-and-fold' && Number(billForm.weightKg) > 0)) && (
                  <div className="p-2.5 rounded-xl border border-emerald-300 bg-emerald-50/90 flex flex-col gap-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-bold flex items-center gap-1.5 truncate text-emerald-950">
                        <span>🧺</span>
                        <span className="truncate">🧺 Wash & Fold Scale Batch</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-xs shrink-0 text-emerald-950">
                          ₹{Math.round((Number(billForm.foldWeightKg || (billForm.serviceId === 'srv-wash-and-fold' ? billForm.weightKg : 0)) || 0) * (Number(billForm.foldPricePerKg || billForm.pricePerKg) || 100))}
                        </span>
                        <button
                          type="button"
                          onClick={() => setBillForm(prev => ({ 
                            ...prev, 
                            foldWeightKg: '', 
                            weightKg: prev.serviceId === 'srv-wash-and-fold' ? '' : prev.weightKg 
                          }))}
                          className="text-emerald-700 hover:text-red-500 p-0.5 cursor-pointer"
                          title="Remove Wash & Fold batch"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] bg-white/90 p-1.5 rounded-lg border border-emerald-200 text-emerald-800">
                      <div className="flex items-center gap-1">
                        <span className="font-semibold">Fold Wt:</span>
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={billForm.foldWeightKg || (billForm.serviceId === 'srv-wash-and-fold' ? billForm.weightKg : '')}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBillForm(prev => ({
                              ...prev,
                              foldWeightKg: val,
                              weightKg: prev.serviceId === 'srv-wash-and-fold' ? val : prev.weightKg
                            }));
                          }}
                          placeholder="0.0"
                          className="w-14 px-1 py-0.5 border border-emerald-300 rounded font-mono font-bold text-center outline-none bg-emerald-50 text-emerald-900 focus:bg-white"
                          title="Edit Wash & Fold Weight (Kg)"
                        />
                        <span>Kg</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-semibold">Rate: ₹</span>
                        <input
                          type="number"
                          min="0"
                          value={billForm.foldPricePerKg || 100}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setBillForm(prev => ({
                              ...prev,
                              foldPricePerKg: val,
                              pricePerKg: prev.serviceId === 'srv-wash-and-fold' ? val : prev.pricePerKg
                            }));
                          }}
                          className="w-14 px-1 py-0.5 border border-emerald-300 rounded font-mono font-bold text-center outline-none bg-emerald-50 text-emerald-900 focus:bg-white"
                          title="Edit Wash & Fold Rate (₹/Kg)"
                        />
                        <span>/Kg</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 🫧 Wash & Steam Iron Weighed Batch Line */}
                {(Number(billForm.ironWeightKg) > 0 || (billForm.serviceId === 'srv-wash-and-iron' && Number(billForm.weightKg) > 0)) && (
                  <div className="p-2.5 rounded-xl border border-purple-300 bg-purple-50/90 flex flex-col gap-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-bold flex items-center gap-1.5 truncate text-purple-950">
                        <span>🫧</span>
                        <span className="truncate">🫧 Wash & Steam Iron Scale Batch</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-xs shrink-0 text-purple-950">
                          ₹{Math.round((Number(billForm.ironWeightKg || (billForm.serviceId === 'srv-wash-and-iron' ? billForm.weightKg : 0)) || 0) * (Number(billForm.ironPricePerKg || billForm.pricePerKg) || 130))}
                        </span>
                        <button
                          type="button"
                          onClick={() => setBillForm(prev => ({ 
                            ...prev, 
                            ironWeightKg: '', 
                            weightKg: prev.serviceId === 'srv-wash-and-iron' ? '' : prev.weightKg 
                          }))}
                          className="text-purple-700 hover:text-red-500 p-0.5 cursor-pointer"
                          title="Remove Wash & Steam Iron batch"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] bg-white/90 p-1.5 rounded-lg border border-purple-200 text-purple-800">
                      <div className="flex items-center gap-1">
                        <span className="font-semibold">Iron Wt:</span>
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={billForm.ironWeightKg || (billForm.serviceId === 'srv-wash-and-iron' ? billForm.weightKg : '')}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBillForm(prev => ({
                              ...prev,
                              ironWeightKg: val,
                              weightKg: prev.serviceId === 'srv-wash-and-iron' ? val : prev.weightKg
                            }));
                          }}
                          placeholder="0.0"
                          className="w-14 px-1 py-0.5 border border-purple-300 rounded font-mono font-bold text-center outline-none bg-purple-50 text-purple-900 focus:bg-white"
                          title="Edit Wash & Steam Iron Weight (Kg)"
                        />
                        <span>Kg</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-semibold">Rate: ₹</span>
                        <input
                          type="number"
                          min="0"
                          value={billForm.ironPricePerKg || 130}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setBillForm(prev => ({
                              ...prev,
                              ironPricePerKg: val,
                              pricePerKg: prev.serviceId === 'srv-wash-and-iron' ? val : prev.pricePerKg
                            }));
                          }}
                          className="w-14 px-1 py-0.5 border border-purple-300 rounded font-mono font-bold text-center outline-none bg-purple-50 text-purple-900 focus:bg-white"
                          title="Edit Wash & Steam Iron Rate (₹/Kg)"
                        />
                        <span>/Kg</span>
                      </div>
                    </div>
                  </div>
                )}

                {billForm.items.length === 0 && !Number(billForm.foldWeightKg) && !Number(billForm.ironWeightKg) && (!isWeighedService || !billForm.weightKg) ? (
                  <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-400 space-y-1">
                    <Receipt className="w-8 h-8 mx-auto text-slate-300" />
                    <p className="font-semibold text-slate-600">No Items Added Yet</p>
                    <p className="text-[11px]">Select items or enter weight to start billing.</p>
                  </div>
                ) : (
                  billForm.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span className="text-sm shrink-0">{it.emoji || '👔'}</span>
                          <input
                            type="text"
                            value={it.name}
                            onChange={(e) => handleUpdateItemName(idx, e.target.value)}
                            className="font-bold text-slate-900 bg-transparent hover:bg-white focus:bg-white border-b border-transparent hover:border-slate-300 focus:border-orange-500 px-1 py-0.5 rounded outline-none w-full text-xs"
                            title="Click to edit garment / sub-service name"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          className="text-slate-400 hover:text-red-500 p-1 cursor-pointer shrink-0"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-200/60 text-[11px]">
                        <span className="text-[10px] text-slate-500 truncate">
                          {it.serviceName || billForm.serviceName}
                        </span>

                        <div className="flex items-center gap-2">
                          {/* Live Editable Unit Price */}
                          <div className="flex items-center gap-0.5 shrink-0" title="Adjust price per item">
                            <span className="text-[10px] font-bold text-slate-400">₹</span>
                            <input
                              type="number"
                              min="0"
                              value={it.unitPrice}
                              onChange={(e) => handleUpdateItemUnitPrice(idx, e.target.value)}
                              className="w-14 px-1 py-0.5 bg-white border border-slate-300 rounded font-mono font-bold text-xs text-slate-900 text-right outline-none focus:border-orange-500"
                            />
                          </div>

                          {/* Quantity Stepper */}
                          <div className="flex items-center gap-0.5 shrink-0 bg-white border border-slate-200 rounded-lg p-0.5">
                            <button
                              type="button"
                              onClick={() => handleUpdateItemQuantity(idx, -1)}
                              className="w-4 h-4 flex items-center justify-center rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                            >
                              <Minus className="w-2.5 h-2.5" />
                            </button>
                            <span className="w-5 text-center font-mono font-bold text-slate-900 text-[11px]">
                              {it.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateItemQuantity(idx, 1)}
                              className="w-4 h-4 flex items-center justify-center rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                            >
                              <Plus className="w-2.5 h-2.5" />
                            </button>
                          </div>

                          {/* Line Total */}
                          <div className="font-mono font-bold text-slate-900 text-xs shrink-0 w-12 text-right">
                            ₹{it.lineTotal}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* ── BILL SUMMARY CALCULATOR (NO DISCOUNT, NO GST) ── */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                
                {/* Subtotal */}
                <div className="flex justify-between text-slate-600">
                  <span>Items Subtotal:</span>
                  <span className="font-mono font-bold text-slate-900">₹{subtotal}</span>
                </div>

                {/* Turnaround Selector */}
                <div className="flex items-center justify-between text-slate-600">
                  <span>Delivery Speed:</span>
                  <select
                    value={billForm.expressOption}
                    onChange={(e) => setBillForm({ ...billForm, expressOption: e.target.value })}
                    className="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-[11px] text-slate-800"
                  >
                    <option value="STANDARD">Standard Care (0 Fee)</option>
                    <option value="EXPRESS_24H">⚡ 24-Hr Express (+₹100)</option>
                  </select>
                </div>

                {/* Grand Total with Direct Editable Override */}
                <div className="pt-2 border-t-2 border-slate-200 space-y-2">
                  <div className="flex justify-between items-center text-slate-900">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-black text-sm uppercase tracking-wider block">Grand Total</span>
                        {hasCustomGrandTotal && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-amber-500 text-white uppercase shadow-2xs">
                            Custom
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500">
                        {hasCustomGrandTotal ? `Auto-calc was ₹${calculatedGrandTotal}` : 'Click box to edit final total'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-lg font-black text-orange-600">₹</span>
                      <input
                        type="number"
                        min="0"
                        value={hasCustomGrandTotal ? billForm.customGrandTotal : calculatedGrandTotal}
                        onChange={(e) => setBillForm({ ...billForm, customGrandTotal: e.target.value })}
                        placeholder={String(calculatedGrandTotal)}
                        className="w-24 px-2 py-1 bg-white border-2 border-orange-400 rounded-xl font-mono text-lg font-black text-orange-600 text-right outline-none focus:ring-2 focus:ring-orange-500 shadow-2xs"
                        title="Admin can edit Grand Total amount directly"
                      />
                      {hasCustomGrandTotal && (
                        <button
                          type="button"
                          onClick={() => setBillForm({ ...billForm, customGrandTotal: '' })}
                          className="px-1.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer border border-slate-300"
                          title="Reset to auto-calculated total"
                        >
                          ↺ Auto
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* ── 4 QUICK 1-CLICK PAYMENT BUTTONS ── */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Quick Payment Selection (1-Click)
                  </label>
                  
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickPaymentSelect('CASH', true)}
                      className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        billForm.paymentMethod === 'CASH' && effectiveReceived === finalGrandTotal
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300'
                      }`}
                    >
                      <span>💵</span>
                      <span className="text-xs">Full Cash Paid</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickPaymentSelect('UPI_QR', true)}
                      className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        billForm.paymentMethod === 'UPI_QR' && effectiveReceived === finalGrandTotal
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300'
                      }`}
                    >
                      <span>📱</span>
                      <span className="text-xs">Full UPI Paid</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickPaymentSelect('CARD', true)}
                      className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        billForm.paymentMethod === 'CARD' && effectiveReceived === finalGrandTotal
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300'
                      }`}
                    >
                      <span>💳</span>
                      <span className="text-xs">Full Card Paid</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickPaymentSelect('PAY_ON_DELIVERY', false)}
                      className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        billForm.paymentMethod === 'PAY_ON_DELIVERY' && effectiveReceived === 0
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-amber-50 hover:border-amber-300'
                      }`}
                    >
                      <span>⏳</span>
                      <span className="text-xs">Unpaid / Pay Later</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickPaymentSelect('SPLIT', true)}
                      className={`col-span-2 p-2.5 rounded-xl border text-center font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                        billForm.paymentMethod === 'SPLIT'
                          ? 'bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white border-transparent shadow-sm ring-2 ring-indigo-400/50'
                          : 'bg-gradient-to-r from-indigo-50 to-purple-50 text-indigo-900 border-indigo-200 hover:from-indigo-100 hover:to-purple-100'
                      }`}
                    >
                      <span className="text-sm">⚡</span>
                      <span className="text-xs font-black tracking-wide">Split Payment (Half Cash + Half PhonePe / UPI)</span>
                    </button>
                  </div>

                  {/* SPLIT PAYMENT DEDICATED PANEL */}
                  {billForm.paymentMethod === 'SPLIT' ? (
                    <div className="p-3 rounded-2xl bg-gradient-to-br from-indigo-50/90 to-purple-50/90 border-2 border-indigo-300/80 space-y-2.5 shadow-xs animate-fadeIn">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">⚡</span>
                          <div>
                            <span className="text-xs font-black text-indigo-950 uppercase tracking-wider block">
                              Split Payment Entry
                            </span>
                            <span className="text-[10px] text-slate-500">Enter Cash & PhonePe/UPI portions</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const half = Math.round(finalGrandTotal / 2);
                            setBillForm(prev => ({
                              ...prev,
                              splitCash: half,
                              splitUpi: Math.max(0, finalGrandTotal - half),
                            }));
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black cursor-pointer transition shadow-xs flex items-center gap-1"
                        >
                          <span>⚡</span>
                          <span>50 / 50 (₹{Math.round(finalGrandTotal / 2)})</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {/* Cash Input */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                              <span>💵</span> Cash (₹)
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                const currentUpi = Number(billForm.splitUpi || 0);
                                const remainder = Math.max(0, finalGrandTotal - currentUpi);
                                setBillForm(prev => ({ ...prev, splitCash: remainder }));
                              }}
                              className="text-[9.5px] font-bold text-emerald-700 hover:underline cursor-pointer"
                              title="Fill remainder with cash"
                            >
                              Fill Bal
                            </button>
                          </div>
                          <div className="relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">₹</span>
                            <input
                              type="number"
                              min="0"
                              max={finalGrandTotal}
                              placeholder="0"
                              value={billForm.splitCash}
                              onChange={(e) => {
                                const val = e.target.value === '' ? '' : Math.max(0, Number(e.target.value));
                                setBillForm(prev => ({ ...prev, splitCash: val }));
                              }}
                              className="w-full pl-6 pr-2 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                          </div>
                        </div>

                        {/* PhonePe / UPI Input */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                              <span>📱</span> PhonePe / UPI (₹)
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                const currentCash = Number(billForm.splitCash || 0);
                                const remainder = Math.max(0, finalGrandTotal - currentCash);
                                setBillForm(prev => ({ ...prev, splitUpi: remainder }));
                              }}
                              className="text-[9.5px] font-bold text-indigo-700 hover:underline cursor-pointer"
                              title="Fill remainder with UPI"
                            >
                              Fill Bal
                            </button>
                          </div>
                          <div className="relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">₹</span>
                            <input
                              type="number"
                              min="0"
                              max={finalGrandTotal}
                              placeholder="0"
                              value={billForm.splitUpi}
                              onChange={(e) => {
                                const val = e.target.value === '' ? '' : Math.max(0, Number(e.target.value));
                                setBillForm(prev => ({ ...prev, splitUpi: val }));
                              }}
                              className="w-full pl-6 pr-2 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Split Breakdown Quick Summary */}
                      <div className="flex items-center justify-between text-[11px] font-bold pt-1.5 border-t border-indigo-200">
                        <span className="text-slate-700">
                          Total Paid: <strong className="font-mono text-slate-900">₹{effectiveReceived}</strong> of <strong className="font-mono text-slate-900">₹{finalGrandTotal}</strong>
                        </span>
                        <span className={`font-mono font-black ${balanceDueAmount === 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {balanceDueAmount === 0 ? '✓ FULL (₹0 DUE)' : `₹${balanceDueAmount} DUE`}
                        </span>
                      </div>
                    </div>
                  ) : (
                    /* Custom Received Amount Input */
                    <div className="pt-2 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-700 text-xs">Amount Received (₹):</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setBillForm({ ...billForm, receivedAmount: finalGrandTotal, paymentStatus: 'PAID' })}
                            className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold hover:bg-emerald-200 cursor-pointer"
                          >
                            ⚡ Full (₹{finalGrandTotal})
                          </button>
                          <button
                            type="button"
                            onClick={() => setBillForm({ ...billForm, receivedAmount: 0, paymentStatus: 'UNPAID' })}
                            className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold hover:bg-slate-300 cursor-pointer"
                          >
                            ₹0 Unpaid
                          </button>
                        </div>
                      </div>

                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">₹</span>
                        <input
                          type="number"
                          min="0"
                          max={finalGrandTotal}
                          placeholder={String(finalGrandTotal)}
                          value={billForm.receivedAmount !== undefined ? billForm.receivedAmount : (billForm.paymentStatus === 'PAID' ? finalGrandTotal : '')}
                          onChange={(e) => {
                            const val = e.target.value === '' ? '' : Number(e.target.value);
                            setBillForm({ 
                              ...billForm, 
                              receivedAmount: val,
                              paymentStatus: val === finalGrandTotal ? 'PAID' : (val > 0 ? 'PARTIAL' : 'UNPAID')
                            });
                          }}
                          className="w-full pl-7 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900 focus:ring-2 focus:ring-orange-500 outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Live Payment Status Banner */}
                  <div className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-bold transition-all ${
                    balanceDueAmount > 0
                      ? 'bg-rose-50 border-rose-300 text-rose-900'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  }`}>
                    <div className="flex items-center gap-1.5">
                      {balanceDueAmount > 0 ? (
                        <AlertCircle className="w-4 h-4 text-rose-600" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      )}
                      <span>{balanceDueAmount > 0 ? 'Balance Due Pending:' : 'Payment Cleared:'}</span>
                    </div>
                    <span className="font-mono font-black text-sm">
                      {balanceDueAmount > 0 ? `₹${balanceDueAmount} PENDING` : '✓ FULLY PAID (₹0 DUE)'}
                    </span>
                  </div>

                </div>

              </div>

              {/* Notes Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Customer Notes (Printed on Tax Invoice)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 2 Silk shirts with collar starch, deliver by Friday evening"
                  value={billForm.notes}
                  onChange={(e) => setBillForm({ ...billForm, notes: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-orange-500"
                />
              </div>

              {/* ── DYNAMIC ACTION BUTTON: CONFIRM & PRINT ── */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={isCreatingBill}
                  onClick={handleCreatePOSOrder}
                  className={`w-full py-3.5 px-4 rounded-2xl text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl transition-all cursor-pointer disabled:opacity-50 ${
                    balanceDueAmount === 0
                      ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-700 shadow-emerald-600/25'
                      : 'bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 hover:from-orange-600 hover:to-amber-600 shadow-orange-500/25'
                  }`}
                >
                  {isCreatingBill ? (
                    <>
                      <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      <span>Generating Tax Invoice...</span>
                    </>
                  ) : (
                    <>
                      <Printer className="w-4 h-4" />
                      <span>
                        {balanceDueAmount === 0
                          ? `🧾 Settle & Print Bill (Fully Paid - ₹${finalGrandTotal})`
                          : `⏳ Save Order & Print Due Bill (₹${balanceDueAmount} Due)`}
                      </span>
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={billForm.autoOpenReceipt}
                      onChange={(e) => setBillForm({ ...billForm, autoOpenReceipt: e.target.checked })}
                      className="rounded text-orange-600 focus:ring-orange-500"
                    />
                    <span>Auto-print 80mm Bill (1-Click)</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={billForm.autoSendWhatsApp}
                      onChange={(e) => setBillForm({ ...billForm, autoSendWhatsApp: e.target.checked })}
                      className="rounded text-orange-600 focus:ring-orange-500"
                    />
                    <span>📲 Send WhatsApp Bill</span>
                  </label>
                </div>

                {lastCreatedOrder && (
                  <button
                    type="button"
                    onClick={() => setReceiptOrder(lastCreatedOrder)}
                    className="w-full py-1.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-orange-600" />
                    <span>View / Reprint Last Bill #{lastCreatedOrder.orderNumber}</span>
                  </button>
                )}
              </div>

            </div>

          </div>

        </main>
      </div>

      {/* ── OFFICIAL 1-PAGE TAX INVOICE PRINT MODAL ── */}
      {receiptOrder && (
        <ReceiptModal
          isOpen={Boolean(receiptOrder)}
          order={receiptOrder}
          onClose={() => setReceiptOrder(null)}
        />
      )}

      {/* ── DAILY SHIFT SETTLEMENT REPORT MODAL ── */}
      {showShiftReportModal && (
        <FinancialReportModal
          isOpen={showShiftReportModal}
          reportData={shiftReportData || {
            datePreset: 'today',
            dateRangeLabel: "Today's Counter Shift Settlement",
            generatedAt: new Date().toISOString(),
            branchFilter: activeTerminalId || 'ALL_POS',
            channelFilter: 'ALL',
            orders: [],
            metrics: {
              totalOrdersCount: 0,
              totalGrossBilled: 0,
              totalPiecesCount: 0,
              totalWeightKg: 0,
              category1: { cashReceived: 0, upiReceived: 0, cardReceived: 0, onlineReceived: 0, totalInflowCollections: 0 },
              category2: { totalInitialDuesCreated: 0, totalRecoveredDues: 0, totalNetPendingDues: 0, totalExpectedRealization: 0, fullyPaidOrdersCount: 0, partialOrdersCount: 0, unpaidOrdersCount: 0 },
              serviceBreakdown: {},
            },
            attendance: null,
            expenses: null,
          }}
          onClose={() => setShowShiftReportModal(false)}
        />
      )}

      {/* ── POS ORDER MANAGEMENT MODAL (IN-POS) ── */}
      <PosOrdersModal
        isOpen={isOrdersModalOpen}
        onClose={() => closeModalWithUrl('orders')}
        terminal={terminal}
        activeTerminalId={activeTerminalId}
      />

      {/* ── POS TASKS & DELIVERY DISPATCH MODAL (IN-POS) ── */}
      <PosTasksModal
        isOpen={isTasksModalOpen}
        onClose={() => closeModalWithUrl('tasks')}
        terminal={terminal}
        activeTerminalId={activeTerminalId}
      />

      {/* ── POS BALANCE DUE TRACKER & COLLECTION MODAL (IN-POS) ── */}
      <PosBalanceDueModal
        isOpen={isBalancesModalOpen}
        onClose={() => closeModalWithUrl('balances')}
        terminal={terminal}
        activeTerminalId={activeTerminalId}
      />

      {/* ── POS COUNTER DAILY EXPENSES & PETTY CASH MODAL (IN-POS) ── */}
      <PosExpensesModal
        isOpen={isExpensesModalOpen}
        onClose={() => closeModalWithUrl('expenses')}
        terminal={terminal}
        activeTerminalId={activeTerminalId}
      />

      {/* ── POS DOORSTEP PICKUP REQUESTS MODAL (IN-POS) ── */}
      <PosPickupRequestsModal
        isOpen={isPickupsModalOpen}
        onClose={() => closeModalWithUrl('pickups')}
        terminal={terminal}
        activeTerminalId={activeTerminalId}
        onOrderCreated={(newOrder) => {
          setReceiptOrder(newOrder);
          setIsReceiptModalOpen(true);
        }}
      />
    </>
  );
};

export default BillingMachinePage;
