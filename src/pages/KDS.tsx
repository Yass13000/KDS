// @ts-nocheck
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { toast } from 'sonner';
import { 
  Clock, 
  CheckCircle2, 
  Timer, 
  BellRing, 
  RefreshCcw, 
  Settings, 
  X, 
  History, 
  RotateCcw, 
  Volume2, 
  VolumeX, 
  WifiOff, 
  Filter, 
  LayoutGrid, 
  Type, 
  CalendarClock, 
  ChevronLeft, 
  ChevronRight, 
  Smartphone, 
  Monitor, 
  QrCode, 
  KeyRound, 
  Unlink,
  Hourglass,
  Ban,
  Eye
} from 'lucide-react';
import { getFormattedOrderOptions, fetchRestaurantOptionMapping } from '@/lib/orderFormatter';
import { parseCachedMapping, shouldReplaceMapping, type OptionGroupMapping } from '@/lib/optionGroupMapping';
import { ScheduledOrdersModal } from '@/components/ScheduledOrdersModal';
import FitText, { FitGroup } from '@/components/FitText';
import { StudioSheet, StudioCard, StudioRow, StudioButton, StudioInput, StudioNote, StudioSectionTitle, StudioSegmented, StudioStatus, StudioToggle } from '@/ui/studio';

const ORDER_TYPE_IDS = {
  SUR_PLACE: '633425b1-f86c-4c17-8cba-b258906ad317',
  EMPORTER: '2cac3f10-73e2-40a5-a7e0-053bd861b4d9',
  LIVRAISON: 'c48b80a4-0dcd-4f75-9e67-a99d30bf4f9d'
};

const SCHEDULED_THRESHOLD_MINUTES = 30;

// Une commande « au plus vite » est prévue au temps de préparation du restaurant
// (jusqu'à 40 min en livraison). Elle n'est programmée que si le client a demandé
// une heure nettement plus tardive : seuil = max(30, temps de préparation le plus long + 10).
export const scheduledLimitMinutes = (maxPrepMinutes = 0) =>
  Math.max(SCHEDULED_THRESHOLD_MINUTES, (Number(maxPrepMinutes) || 0) + 10);

export const isRealScheduledOrder = (order: any, now: Date, maxPrepMinutes = 0) => {
  if (!order.scheduled_time) return false;
  const schedTime = new Date(order.scheduled_time).getTime();
  const createdTime = new Date(order.created_at).getTime();
  if (isNaN(schedTime) || isNaN(createdTime)) return false;

  const diffFromCreation = (schedTime - createdTime) / 60000;
  const diffFromNow = (schedTime - now.getTime()) / 60000;

  return diffFromCreation > scheduledLimitMinutes(maxPrepMinutes) && diffFromNow > SCHEDULED_THRESHOLD_MINUTES;
};

// POLICES FLUIDES ADAPTÉES AU VIEWPORT
const PRODUCT_FONT_CONFIGS: Record<string, { label: string; textClass: string; qtyClass: string; fit: number }> = {
  small: { 
    fit: 0.44, // part de la hauteur de la ligne occupée par le texte (ajustement automatique)
    label: 'Petite', 
    textClass: 'text-[clamp(12px,1.3vh,18px)] leading-tight', 
    qtyClass: 'text-[clamp(11px,1.2vh,16px)]' 
  },
  normal: { 
    fit: 0.54, // part de la hauteur de la ligne occupée par le texte (ajustement automatique)
    label: 'Normale', 
    textClass: 'text-[clamp(14px,1.65vh,23px)] leading-tight', 
    qtyClass: 'text-[clamp(13px,1.45vh,20px)]' 
  },
  large: { 
    fit: 0.62, // part de la hauteur de la ligne occupée par le texte (ajustement automatique)
    label: 'Grande', 
    textClass: 'text-[clamp(16px,1.95vh,27px)] leading-tight', 
    qtyClass: 'text-[clamp(15px,1.75vh,23px)]' 
  },
  xlarge: { 
    fit: 0.7, // part de la hauteur de la ligne occupée par le texte (ajustement automatique)
    label: 'Très grande', 
    textClass: 'text-[clamp(18px,2.3vh,32px)] leading-tight', 
    qtyClass: 'text-[clamp(17px,2.05vh,27px)]' 
  }
};

const OPTION_FONT_CONFIGS: Record<string, { label: string; single: string; double: string; triple: string; fit: number }> = {
  small: {
    fit: 0.42,
    label: 'Petite',
    single: 'text-[clamp(11px,1.2vh,16px)] leading-tight',
    double: 'text-[clamp(10px,1.1vh,15px)] tracking-tight leading-tight',
    triple: 'text-[clamp(9.5px,1.0vh,13.5px)] tracking-tighter leading-none'
  },
  normal: {
    fit: 0.5,
    label: 'Normale',
    single: 'text-[clamp(13px,1.45vh,19px)] leading-tight',
    double: 'text-[clamp(11.5px,1.25vh,17px)] tracking-tight leading-tight',
    triple: 'text-[clamp(10.5px,1.15vh,15px)] tracking-tighter leading-none'
  },
  large: {
    fit: 0.58,
    label: 'Grande',
    single: 'text-[clamp(15px,1.7vh,23px)] leading-tight',
    double: 'text-[clamp(13.5px,1.45vh,19px)] tracking-tight leading-tight',
    triple: 'text-[clamp(12px,1.3vh,17px)] tracking-tighter leading-none'
  }
};

const chunkArrayByLines = (arr: any[], linesPerCol: number) => {
  if (arr.length === 0) return [];
  const safeLines = Math.max(1, linesPerCol);
  const chunks = [];
  for (let i = 0; i < arr.length; i += safeLines) {
    chunks.push(arr.slice(i, i + safeLines));
  }
  return chunks;
};

const normalizeText = (str: string) => {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") 
    .replace(/[^a-z0-9\s]/g, '') 
    .trim();
};

/**
 * Nom cuisine d'un produit sans perdre ce qui change la préparation :
 * la variante (« Nuggets (6) ») et menu / seul, présents dans le nom commandé.
 */
const withOrderDetailsInKdsName = (kdsName: string, orderedName: string): string => {
  let name = kdsName;
  const variant = orderedName.match(/\(([^()]+)\)\s*$/);
  if (variant && !name.includes(`(${variant[1]})`)) name = `${name} (${variant[1]})`;
  if (/\bseul\b/i.test(orderedName) && !/\bseul\b/i.test(name)) name = `${name} Seul`;
  else if (/^menu\s/i.test(orderedName) && !/^menu\s/i.test(name)) name = `Menu ${name}`;
  return name;
};

const parseOrderDetails = (details: any): any[] => {
  if (Array.isArray(details)) return details;
  if (typeof details === 'string') {
    try {
      const parsed = JSON.parse(details);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.items)) return parsed.items;
      return [parsed];
    } catch { return []; }
  }
  return [];
};

const generateRandomPairingCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

// 🟢 EXTRACTION ALIGNÉE SUR ORDERSDASHBOARDMODAL AVEC TRI ET FILTRE SHOW_ON_KDS
const extractOptionLinesForKDS = (
  item: any, 
  hiddenOptionNames: string[] = [], 
  groupMapping: Record<string, any> = {},
  groupInline: boolean = true,
  groupSortDict: Record<string, number> = {},
  optionNameKdsDict: Record<string, string> = {},
  productKdsDict: Record<string, string> = {}
) => {
  const getOptionDisplayName = (opt: any): string => {
    if (!opt) return '';
    if (opt.name_kds && String(opt.name_kds).trim()) {
      return String(opt.name_kds).trim();
    }
    const rawName = typeof opt === 'string' ? opt : (opt.name || opt.option_name || '');
    const normName = normalizeText(rawName);
    const cleanNormName = normName.replace(/^sans\s+/, '');

    if (optionNameKdsDict[normName]) return optionNameKdsDict[normName];
    if (cleanNormName && optionNameKdsDict[cleanNormName]) return optionNameKdsDict[cleanNormName];

    const optId = (opt.id || opt.product_id || '').toString().trim();
    const baseOptId = optId.includes('-') ? optId.split('-')[0] : optId;
    if (baseOptId && productKdsDict[baseOptId]) return productKdsDict[baseOptId];
    if (optId && productKdsDict[optId]) return productKdsDict[optId];
    if (normName && productKdsDict[normName]) return productKdsDict[normName];
    if (cleanNormName && productKdsDict[cleanNormName]) return productKdsDict[cleanNormName];

    return rawName;
  };

  const resultRows: { items: { name: string; qty: number; isSans: boolean }[]; isSans: boolean; groupIdx: number }[] = [];
  let groupCounter = 0;

  let optionGroups = getFormattedOrderOptions(item, groupMapping);

  if ((!optionGroups || optionGroups.length === 0) && (Array.isArray(item.options) || Array.isArray(item.selectedSubOptions))) {
    const rawList = item.options || item.selectedSubOptions || [];
    if (rawList.length > 0) {
      optionGroups = [{
        groupName: 'OPTIONS',
        originalGroupName: 'OPTIONS',
        sortOrder: 99,
        showOnKds: true,
        items: rawList.map((o: any) => ({
          name: typeof o === 'string' ? o : (o.name || o.option_name || ''),
          price: o.price || 0,
          qty: o.qty || o.quantity || 1,
          isSans: o.isSans || /^sans\s+/i.test(o.name || '')
        }))
      }];
    }
  }

  const sansItems: { name: string; qty: number; isSans: boolean }[] = [];
  const normalGroups: { groupName: string; sortOrder: number; items: { name: string; qty: number; isSans: boolean }[] }[] = [];

  (optionGroups || []).forEach(grp => {
    if (!grp) return;
    if (grp.showOnKds === false || grp.show_on_kds === false) return;

    const grpNameLower = (grp.groupName || '').toLowerCase().trim();
    const origGrpNameLower = (grp.originalGroupName || '').toLowerCase().trim();
    if (
      hiddenOptionNames.length > 0 &&
      (hiddenOptionNames.includes(grpNameLower) || hiddenOptionNames.includes(origGrpNameLower))
    ) {
      return;
    }

    const validItems = (grp.items || []).filter(opt => opt && opt.name);
    if (validItems.length === 0) return;

    validItems.forEach(opt => {
      const displayName = getOptionDisplayName(opt);
      if (opt.isSans || grp.originalGroupName === 'INGRÉDIENTS') {
        const cleanSansName = displayName.replace(/^sans\s+/i, '');
        sansItems.push({ name: cleanSansName, qty: opt.qty || 1, isSans: true });
      }
    });

    const nonSansItems = validItems.filter(opt => !opt.isSans && grp.originalGroupName !== 'INGRÉDIENTS');
    if (nonSansItems.length > 0) {
      const sortOrder = typeof grp.sortOrder === 'number' 
        ? grp.sortOrder 
        : (groupSortDict[normalizeText(grp.groupName)] ?? 999);

      normalGroups.push({
        groupName: grp.groupName || 'OPTIONS',
        sortOrder,
        items: nonSansItems.map(opt => ({ 
          name: getOptionDisplayName(opt), 
          qty: opt.qty || 1, 
          isSans: false 
        }))
      });
    }
  });

  if (sansItems.length > 0) {
    if (groupInline) {
      for (let i = 0; i < sansItems.length; i += 2) {
        resultRows.push({ items: sansItems.slice(i, i + 2), isSans: true, groupIdx: -1 });
      }
    } else {
      sansItems.forEach(opt => {
        resultRows.push({ items: [opt], isSans: true, groupIdx: -1 });
      });
    }
  }

  normalGroups.sort((a, b) => a.sortOrder - b.sortOrder);

  normalGroups.forEach(grp => {
    const currentIdx = groupCounter++;
    if (groupInline) {
      for (let i = 0; i < grp.items.length; i += 3) {
        resultRows.push({ items: grp.items.slice(i, i + 3), isSans: false, groupIdx: currentIdx });
      }
    } else {
      grp.items.forEach(opt => {
        resultRows.push({ items: [opt], isSans: false, groupIdx: currentIdx });
      });
    }
  });

  return resultRows;
};

const isCancelledStatus = (status: string) => {
  const s = status?.trim().toLowerCase() || '';
  return s === 'annulée' || s === 'annulee';
};

// Durée pendant laquelle une commande annulée reste affichée (bandeau rouge) avant de disparaître
const CANCEL_NOTICE_MS = 15000;

const isActiveForKDS = (status: string) => {
  const s = status?.trim().toLowerCase() || '';
  if (s === 'prête' || s === 'prete' || s === 'prêt' || s === 'pret') return false;
  if (s === 'fermé' || s === 'ferme' || s === 'terminée' || s === 'terminee') return false;
  if (s === 'annulée' || s === 'annulee') return false; 
  return true; 
};

const HeaderClock = React.memo(() => {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="text-[clamp(13px,1.55vh,19px)] font-black tracking-widest text-white/90 flex items-center gap-2 ml-1">
      <Clock className="w-[2.2vh] h-[2.2vh] min-w-[20px] min-h-[20px] text-primary" />
      {time.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
    </div>
  );
});

// ── Horloge partagée (1 seul setInterval) : seuls les chronos se re-rendent chaque seconde, pas toute la page ──
const nowListeners = new Set<() => void>();
let nowValue = Date.now();
let nowTimer: ReturnType<typeof setInterval> | null = null;
const subscribeNow = (cb: () => void) => {
  nowListeners.add(cb);
  if (!nowTimer) {
    nowValue = Date.now();
    nowTimer = setInterval(() => {
      nowValue = Date.now();
      nowListeners.forEach(l => l());
    }, 1000);
  }
  return () => {
    nowListeners.delete(cb);
    if (nowListeners.size === 0 && nowTimer) {
      clearInterval(nowTimer);
      nowTimer = null;
    }
  };
};
const useNowMs = () => React.useSyncExternalStore(subscribeNow, () => nowValue);
// Ne se met à jour que toutes les 30 s (pour les calculs de programmation / retard)
const useHalfMinuteTick = () => React.useSyncExternalStore(subscribeNow, () => Math.floor(nowValue / 30000));

// 🟢 COMPOSANT TIMER AVEC DOUBLE MODE : 'countdown' (15:00 -> 00:00) OU 'elapsed' (00:00 -> +)
const OrderTimer = React.memo(({ 
  createdAt, 
  scheduledTime, 
  targetPrepMinutes = 15,
  timerMode = 'countdown',
  segment = false
}: { 
  createdAt: string; 
  scheduledTime?: string; 
  targetPrepMinutes?: number;
  timerMode?: 'countdown' | 'elapsed';
  /** true : remplit toute sa case dans l'en-tête de la carte (bord à bord, plus gros) */
  segment?: boolean;
}) => {
  const base = segment
    ? 'h-full w-full flex items-center justify-center gap-[0.4vw] font-black text-[clamp(15px,2.3vh,32px)] leading-none tracking-wide tabular-nums transition-colors'
    : 'flex items-center gap-1 px-[0.6vw] py-[0.3vh] rounded-none border font-black text-[clamp(11px,1.3vh,18px)] tracking-wider transition-all';
  const neutral = segment ? 'bg-zinc-900 text-white' : 'bg-black/20 text-white border-transparent';
  const iconCls = segment ? 'w-[2vh] h-[2vh] min-w-[14px] min-h-[14px]' : 'w-[1.5vh] h-[1.5vh]';
  const now = new Date(useNowMs());
  const created = new Date(createdAt).getTime();
  const schedTime = scheduledTime ? new Date(scheduledTime).getTime() : null;
  const isTrulyScheduled = schedTime && (schedTime - created) > (30 * 60 * 1000);

  if (isTrulyScheduled) {
    const diffMs = schedTime - now.getTime();
    const isLate = diffMs < 0;
    const absSec = Math.abs(Math.floor(diffMs / 1000));
    const mins = Math.floor(absSec / 60);
    const secs = absSec % 60;
    const text = `${isLate ? 'RETARD ' : 'DANS '}${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

    return (
      <div className={`${base} ${
        isLate ? 'bg-red-600 text-white animate-pulse border-red-400' : 'bg-purple-600 text-white border-transparent'
      }`}>
        <CalendarClock className={iconCls} /> {text}
      </div>
    );
  }

  const elapsedSeconds = Math.max(0, Math.floor((now.getTime() - created) / 1000));
  const targetSeconds = (targetPrepMinutes || 15) * 60;

  // MODE 1 : TEMPS ÉCOULÉ (Démarre à 00:00 et monte)
  if (timerMode === 'elapsed') {
    const mins = Math.floor(elapsedSeconds / 60);
    const secs = elapsedSeconds % 60;
    const text = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

    const isOvertime = elapsedSeconds >= targetSeconds;
    const isWarning = !isOvertime && elapsedSeconds >= Math.max(targetSeconds - 3 * 60, targetSeconds * 0.75);

    let timeColorClass = neutral;
    if (isOvertime) {
      timeColorClass = 'bg-red-600 text-white animate-pulse border-red-400';
    } else if (isWarning) {
      timeColorClass = 'bg-orange-500 text-white border-transparent';
    }

    return (
      <div className={`${base} ${timeColorClass}`}>
        <Timer className={iconCls} /> {text}
      </div>
    );
  }

  // MODE 2 : DÉCOMPTE (Démarre à 15:00 et descend vers 00:00)
  const remainingSeconds = targetSeconds - elapsedSeconds;

  if (remainingSeconds >= 0) {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    const text = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    const isWarning = remainingSeconds <= 3 * 60;
    const timeColorClass = isWarning 
      ? 'bg-orange-500 text-white border-transparent' 
      : neutral;

    return (
      <div className={`${base} ${timeColorClass}`}>
        <Timer className={iconCls} /> {text}
      </div>
    );
  } else {
    const overtimeSeconds = Math.abs(remainingSeconds);
    const mins = Math.floor(overtimeSeconds / 60);
    const secs = overtimeSeconds % 60;
    const text = `+${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

    return (
      <div className={`${base} bg-red-600 text-white animate-pulse border-red-400`}>
        <Timer className={iconCls} /> {text}
      </div>
    );
  }
});

// Type de commande affiché dans l'en-tête des cartes
const ORDER_TYPE_SHORT: Record<string, string> = {
  [ORDER_TYPE_IDS.SUR_PLACE]: 'SP',
  [ORDER_TYPE_IDS.EMPORTER]: 'EMP',
  [ORDER_TYPE_IDS.LIVRAISON]: 'LIV',
};

// PLACEMENTS DES CARTES
const paginate5x1 = (orders: any[]) => {
  if (!orders || orders.length === 0) return [[]];
  const pages: any[][] = [];
  const TOTAL_COLS = 5;

  let currentPage: any[] = [];
  let currentUsedCols = 0;

  orders.forEach(order => {
    const cSpan = Math.min(TOTAL_COLS, order.colSpan || 1);

    if (currentUsedCols + cSpan > TOTAL_COLS) {
      if (currentPage.length > 0) pages.push(currentPage);
      currentPage = [];
      currentUsedCols = 0;
    }

    currentPage.push({
      ...order,
      gridColStart: currentUsedCols + 1,
      gridRowStart: 1,
      rowSpan: 1,
      colSpan: cSpan
    });
    currentUsedCols += cSpan;
  });

  if (currentPage.length > 0) pages.push(currentPage);
  return pages.length > 0 ? pages : [[]];
};

const paginate5x2 = (orders: any[]) => {
  if (!orders || orders.length === 0) return [[]];
  const pages: any[][] = [];
  const ROWS = 2;
  const COLS = 5;

  let currentGrid = Array(ROWS).fill(null).map(() => Array(COLS).fill(false));
  let currentPage: any[] = [];

  const canPlace = (grid: boolean[][], r: number, c: number, rSpan: number, cSpan: number) => {
    if (r + rSpan > ROWS || c + cSpan > COLS) return false;
    for (let dr = 0; dr < rSpan; dr++) {
      for (let dc = 0; dc < cSpan; dc++) {
        if (grid[r + dr][c + dc]) return false;
      }
    }
    return true;
  };

  const place = (grid: boolean[][], r: number, c: number, rSpan: number, cSpan: number) => {
    for (let dr = 0; dr < rSpan; dr++) {
      for (let dc = 0; dc < cSpan; dc++) {
        grid[r + dr][c + dc] = true;
      }
    }
  };

  orders.forEach(order => {
    const rSpan = Math.min(ROWS, order.rowSpan || 1);
    const cSpan = Math.min(COLS, order.colSpan || 1);
    let placed = false;

    for (let c = 0; c <= COLS - cSpan; c++) {
      for (let r = 0; r <= ROWS - rSpan; r++) {
        if (canPlace(currentGrid, r, c, rSpan, cSpan)) {
          place(currentGrid, r, c, rSpan, cSpan);
          currentPage.push({
            ...order,
            gridRowStart: r + 1,
            gridColStart: c + 1,
            rowSpan: rSpan,
            colSpan: cSpan
          });
          placed = true;
          break;
        }
      }
      if (placed) break;
    }

    if (!placed) {
      if (currentPage.length > 0) pages.push(currentPage);
      currentGrid = Array(ROWS).fill(null).map(() => Array(COLS).fill(false));
      currentPage = [];

      for (let c = 0; c <= COLS - cSpan; c++) {
        for (let r = 0; r <= ROWS - rSpan; r++) {
          if (canPlace(currentGrid, r, c, rSpan, cSpan)) {
            place(currentGrid, r, c, rSpan, cSpan);
            currentPage.push({
              ...order,
              gridRowStart: r + 1,
              gridColStart: c + 1,
              rowSpan: rSpan,
              colSpan: cSpan
            });
            placed = true;
            break;
          }
        }
        if (placed) break;
      }

      if (!placed) {
        currentPage.push({
          ...order,
          gridRowStart: 1,
          gridColStart: 1,
          rowSpan: 1,
          colSpan: 1
        });
      }
    }
  });

  if (currentPage.length > 0) pages.push(currentPage);
  return pages.length > 0 ? pages : [[]];
};

const paginatePortrait = (orders: any[]) => {
  if (!orders || orders.length === 0) return [[]];
  const pages: any[][] = [];
  const ROWS = 3;
  const COLS = 2;

  let currentGrid = Array(ROWS).fill(null).map(() => Array(COLS).fill(false));
  let currentPage: any[] = [];

  const canPlace = (grid: boolean[][], r: number, c: number, rSpan: number, cSpan: number) => {
    if (r + rSpan > ROWS || c + cSpan > COLS) return false;
    for (let dr = 0; dr < rSpan; dr++) {
      for (let dc = 0; dc < cSpan; dc++) {
        if (grid[r + dr][c + dc]) return false;
      }
    }
    return true;
  };

  const place = (grid: boolean[][], r: number, c: number, rSpan: number, cSpan: number) => {
    for (let dr = 0; dr < rSpan; dr++) {
      for (let dc = 0; dc < cSpan; dc++) {
        grid[r + dr][c + dc] = true;
      }
    }
  };

  orders.forEach(order => {
    const rSpan = Math.min(ROWS, order.rowSpan || 1);
    const cSpan = Math.min(COLS, order.colSpan || 1);
    let placed = false;

    for (let r = 0; r <= ROWS - rSpan; r++) {
      for (let c = 0; c <= COLS - cSpan; c++) {
        if (canPlace(currentGrid, r, c, rSpan, cSpan)) {
          place(currentGrid, r, c, rSpan, cSpan);
          currentPage.push({
            ...order,
            gridRowStart: r + 1,
            gridColStart: c + 1,
            rowSpan: rSpan,
            colSpan: cSpan
          });
          placed = true;
          break;
        }
      }
      if (placed) break;
    }

    if (!placed) {
      if (currentPage.length > 0) pages.push(currentPage);
      currentGrid = Array(ROWS).fill(null).map(() => Array(COLS).fill(false));
      currentPage = [];

      for (let r = 0; r <= ROWS - rSpan; r++) {
        for (let c = 0; c <= COLS - cSpan; c++) {
          if (canPlace(currentGrid, r, c, rSpan, cSpan)) {
            place(currentGrid, r, c, rSpan, cSpan);
            currentPage.push({
              ...order,
              gridRowStart: r + 1,
              gridColStart: c + 1,
              rowSpan: rSpan,
              colSpan: cSpan
            });
            placed = true;
            break;
          }
        }
        if (placed) break;
      }

      if (!placed) {
        currentPage.push({
          ...order,
          gridRowStart: 1,
          gridColStart: 1,
          rowSpan: 1,
          colSpan: 1
        });
      }
    }
  });

  if (currentPage.length > 0) pages.push(currentPage);
  return pages.length > 0 ? pages : [[]];
};

const KDS = () => {
  const minuteTick = useHalfMinuteTick();

  const [orders, setOrders] = useState<any[]>([]);
  const [, setMissingIdError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [showAudioUnlock, setShowAudioUnlock] = useState(true);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  
  const [activeRestoId, setActiveRestoId] = useState(() => {
    return localStorage.getItem('pos_restaurant_id') || 
           localStorage.getItem('admin_override_restaurant_id') || 
           '';
  });

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  // Commande de l'historique ouverte en lecture seule (son statut ne change pas)
  const [viewOrderId, setViewOrderId] = useState<string | number | null>(null);
  const [isScheduledModalOpen, setIsScheduledModalOpen] = useState(false);

  const [pairingCode, setPairingCode] = useState<string>(() => generateRandomPairingCode());
  const [deviceId] = useState<string>(() => {
    let id = localStorage.getItem('kds_device_id');
    if (!id) {
      id = `kds_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`;
      localStorage.setItem('kds_device_id', id);
    }
    return id;
  });

  const [isUnlinkModalOpen, setIsUnlinkModalOpen] = useState(false);
  const [unlinkPin, setUnlinkPin] = useState('');
  const [unlinkError, setUnlinkError] = useState('');

  const [forcedOrderIds, setForcedOrderIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerHeight > window.innerWidth;
    }
    return false;
  });

  const [landscapeLayoutMode, setLandscapeLayoutMode] = useState<'5x1' | '5x2'>(() => {
    return (localStorage.getItem('kds_layout_mode') as '5x1' | '5x2') || '5x1';
  });

  // 🟢 MODE DU CHRONOMÈTRE : 'countdown' (15:00 -> 00:00) ou 'elapsed' (00:00 -> +)
  const [timerMode, setTimerMode] = useState<'countdown' | 'elapsed'>(() => {
    return (localStorage.getItem('kds_timer_mode') as 'countdown' | 'elapsed') || 'countdown';
  });

  useEffect(() => {
    const handleResize = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  const activeLayoutMode = isPortrait ? 'portrait' : landscapeLayoutMode;

  const [tempRestoId, setTempRestoId] = useState(activeRestoId);
  const [adminUnlockCount, setAdminUnlockCount] = useState(0);

  const handlePairSuccess = useCallback((restoId: string) => {
    if (!restoId) return;
    const cleanId = String(restoId).trim();
    localStorage.setItem('pos_restaurant_id', cleanId);
    localStorage.setItem('admin_override_restaurant_id', cleanId);
    setTempRestoId(cleanId);
    setActiveRestoId(cleanId);
    setMissingIdError(false);
    setIsSettingsOpen(false);
    setAdminUnlockCount(0);
    toast.success("Écran KDS appairé avec succès !");
  }, []);

  const handleConfirmUnlink = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (unlinkPin === '1234') {
      localStorage.removeItem('pos_restaurant_id');
      localStorage.removeItem('admin_override_restaurant_id');
      setActiveRestoId('');
      setTempRestoId('');
      setMissingIdError(true);
      setOrders([]);
      setIsUnlinkModalOpen(false);
      setUnlinkPin('');
      setUnlinkError('');
      setIsSettingsOpen(false);
      setAdminUnlockCount(0);
      setPairingCode(generateRandomPairingCode());
      toast.success("Écran KDS dissocié avec succès");
    } else {
      setUnlinkError("Code PIN incorrect (requis : 1234)");
    }
  };

  const [groupOptionsInline, setGroupOptionsInline] = useState<boolean>(() => {
    return localStorage.getItem('kds_group_options_inline') !== 'false';
  });

  const [productFontSize, setProductFontSize] = useState<string>(() => {
    return localStorage.getItem('kds_product_font_size') || 'normal';
  });

  const [optionFontSize, setOptionFontSize] = useState<string>(() => {
    return localStorage.getItem('kds_option_font_size') || 'normal';
  });

  const [soundType, setSoundType] = useState<'chime' | 'mp3'>(() => {
    return (localStorage.getItem('kds_sound_type') as 'chime' | 'mp3') || 'chime';
  });

  const [themeColors, setThemeColors] = useState({ primary: '#FBBF24', secondary: '#1e293b' });
  const [targetPrepMinutes, setTargetPrepMinutes] = useState<number>(15);
  const [maxPrepMinutes, setMaxPrepMinutes] = useState<number>(40);

  const [productDict, setProductDict] = useState<Record<string, string>>({});
  const [productNameDict, setProductNameDict] = useState<Record<string, string>>({});
  const [productKdsDict, setProductKdsDict] = useState<Record<string, string>>({});

  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [dbHiddenCategories, setDbHiddenCategories] = useState<string[]>([]);

  const [selectedCategories, setSelectedCategories] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('kds_selected_categories');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  
  const [hiddenOptionNames, setHiddenOptionNames] = useState<string[]>([]);
  const [optionGroupSortDict, setOptionGroupSortDict] = useState<Record<string, number>>({});
  const [optionNameKdsDict, setOptionNameKdsDict] = useState<Record<string, string>>({});

  const [doneItems, setDoneItems] = useState<Record<string, boolean>>({});
  const [optionGroupMapping, setOptionGroupMapping] = useState<Partial<OptionGroupMapping>>({});

  useEffect(() => {
    if (activeRestoId && adminUnlockCount < 5) return;

    const registerScreenPairing = async () => {
      try {
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        await supabase.from('screen_pairings').upsert(
          {
            pairing_code: pairingCode,
            device_name: 'KDS Cuisine',
            device_type: 'kds',
            status: 'PENDING',
            expires_at: expiresAt
          },
          { onConflict: 'pairing_code' }
        );
      } catch (err) {
        console.warn("screen_pairings upsert bypass:", err);
      }
    };

    registerScreenPairing();
  }, [pairingCode, activeRestoId, adminUnlockCount]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const chimeLoopTimerRef = useRef<any>(null);
  const isLoopingSoundRef = useRef<boolean>(false);
  const mp3AudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    try {
      const audio = new Audio('/son.mp3');
      audio.preload = 'auto';
      mp3AudioRef.current = audio;
    } catch (e) {
      console.warn("Impossible d'initialiser le fichier MP3:", e);
    }
  }, []);

  const playScreenCallChime = useCallback(() => {
    try {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      if (!audioCtxRef.current && AudioCtxClass) {
        audioCtxRef.current = new AudioCtxClass();
      }

      const ctx = audioCtxRef.current;
      if (!ctx) return;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const nowTime = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(587.33, nowTime);
      gain1.gain.setValueAtTime(0.001, nowTime);
      gain1.gain.exponentialRampToValueAtTime(0.7, nowTime + 0.03);
      gain1.gain.exponentialRampToValueAtTime(0.0001, nowTime + 0.35);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(nowTime);
      osc1.stop(nowTime + 0.35);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(880.0, nowTime + 0.14);
      gain2.gain.setValueAtTime(0.001, nowTime + 0.14);
      gain2.gain.exponentialRampToValueAtTime(0.8, nowTime + 0.17);
      gain2.gain.exponentialRampToValueAtTime(0.0001, nowTime + 0.55);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(nowTime + 0.14);
      osc2.stop(nowTime + 0.55);
    } catch (e) {
      console.warn("Erreur lecture carillon KDS:", e);
    }
  }, []);

  const playMp3Sound = useCallback(() => {
    try {
      if (!mp3AudioRef.current) {
        mp3AudioRef.current = new Audio('/son.mp3');
      }
      mp3AudioRef.current.currentTime = 0;
      const playPromise = mp3AudioRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn("Lecture du son MP3 bloquée :", err);
          playScreenCallChime();
        });
      }
    } catch (e) {
      console.warn("Erreur MP3 KDS :", e);
      playScreenCallChime();
    }
  }, [playScreenCallChime]);

  const playConfiguredAlertSound = useCallback(() => {
    if (soundType === 'mp3') {
      playMp3Sound();
    } else {
      playScreenCallChime();
    }
  }, [soundType, playMp3Sound, playScreenCallChime]);

  const startLoopingSound = useCallback(() => {
    if (!audioEnabled || isLoopingSoundRef.current) return;
    isLoopingSoundRef.current = true;
    playConfiguredAlertSound();

    if (chimeLoopTimerRef.current) clearInterval(chimeLoopTimerRef.current);
    chimeLoopTimerRef.current = setInterval(() => {
      playConfiguredAlertSound();
    }, 2500);
  }, [audioEnabled, playConfiguredAlertSound]);

  const stopLoopingSound = useCallback(() => {
    isLoopingSoundRef.current = false;
    if (chimeLoopTimerRef.current) {
      clearInterval(chimeLoopTimerRef.current);
      chimeLoopTimerRef.current = null;
    }
    if (mp3AudioRef.current) {
      mp3AudioRef.current.pause();
      mp3AudioRef.current.currentTime = 0;
    }
  }, []);

  const handleChangeSoundType = (type: 'chime' | 'mp3') => {
    setSoundType(type);
    localStorage.setItem('kds_sound_type', type);
    if (type === 'mp3') {
      playMp3Sound();
      toast.success("Sonnerie : MP3 (/son.mp3)");
    } else {
      playScreenCallChime();
      toast.success("Sonnerie : Carillon KDS");
    }
  };

  const handleChangeTimerMode = (mode: 'countdown' | 'elapsed') => {
    setTimerMode(mode);
    localStorage.setItem('kds_timer_mode', mode);
    toast.success(
      mode === 'countdown' 
        ? `Mode Décompte (${targetPrepMinutes}:00 → 00:00)` 
        : "Mode Temps écoulé (00:00 → +)"
    );
  };

  const fetchTheme = useCallback(async () => {
    if (!activeRestoId) return;
    try {
      const { data, error } = await supabase
        .from('restaurants')
        .select('theme_primary, theme_secondary, prep_time_dine_in, prep_time_takeaway, prep_time_delivery')
        .eq('id', activeRestoId)
        .single();
        
      if (data && !error) {
        setThemeColors({
          primary: data.theme_primary || '#FBBF24',
          secondary: data.theme_secondary || '#1e293b'
        });
        if (data.prep_time_dine_in !== undefined && data.prep_time_dine_in !== null) {
          setTargetPrepMinutes(Number(data.prep_time_dine_in) || 15);
        }
        const preps = [data.prep_time_dine_in, data.prep_time_takeaway, data.prep_time_delivery]
          .map(v => Number(v)).filter(v => Number.isFinite(v) && v > 0);
        setMaxPrepMinutes(preps.length ? Math.max(...preps) : 40);
      }
    } catch (e) {
      console.error("Erreur chargement thème/prep_time", e);
    }
  }, [activeRestoId]);

  const fetchCatalog = useCallback(async () => {
    if (!activeRestoId) return;
    try {
      const { data: catData } = await supabase
        .from('categories')
        .select('name, show_on_kds')
        .eq('restaurant_id', activeRestoId);

      const hiddenCats: string[] = [];
      if (catData) {
        catData.forEach(c => {
          if (c.show_on_kds === false && c.name) {
            hiddenCats.push(c.name.toLowerCase().trim());
          }
        });
      }
      setDbHiddenCategories(hiddenCats);

      const { data } = await supabase
        .from('product')
        .select('id, name, name_kds, category')
        .eq('restaurant_id', activeRestoId);

      if (data) {
        const dict: Record<string, string> = {};
        const nameDict: Record<string, string> = {};
        const kdsDict: Record<string, string> = {};
        const cats = new Set<string>();

        data.forEach(p => {
          const strId = p.id?.toString();
          const rawName = p.name ? p.name.trim() : '';
          const normName = rawName.toLowerCase();
          const normalizedClean = normalizeText(rawName);

          if (strId) dict[strId] = p.category;
          if (normName) nameDict[normName] = p.category;
          if (p.category) cats.add(p.category);

          if (p.name_kds && String(p.name_kds).trim()) {
            const cleanKds = String(p.name_kds).trim();
            if (strId) kdsDict[strId] = cleanKds;
            if (normName) kdsDict[normName] = cleanKds;
            if (normalizedClean) kdsDict[normalizedClean] = cleanKds;
          }
        });

        setProductDict(dict);
        setProductNameDict(nameDict);
        setProductKdsDict(kdsDict);
        setAvailableCategories(Array.from(cats).sort());
      }
    } catch (e) { console.error("Erreur chargement catalogue", e); }
  }, [activeRestoId]);

  const fetchKdsOptionsMetadata = useCallback(async () => {
    if (!activeRestoId) return;
    try {
      const { data: groups } = await supabase
        .from('option_groups')
        .select('id, name, sort_kds, show_on_kds, product_overrides, target_category_name, target_subcategory_id')
        .eq('restaurant_id', activeRestoId);

      if (!groups) return;

      const namesToHide = new Set<string>();
      const groupIds: number[] = [];
      const sortDict: Record<string, number> = {};

      groups.forEach(g => {
        if (g.id) groupIds.push(g.id);

        if (g.name) {
          const normName = normalizeText(g.name);
          sortDict[normName] = typeof g.sort_kds === 'number' ? g.sort_kds : 0;
          if (g.show_on_kds === false) {
            namesToHide.add(g.name.toLowerCase().trim());
          }
        }
      });

      setOptionGroupSortDict(sortDict);

      const kdsNameDict: Record<string, string> = {};

      if (groupIds.length > 0) {
        const { data: links } = await supabase
          .from('option_group_links')
          .select('option_id')
          .in('group_id', groupIds);

        const optionIds = links ? links.map(l => l.option_id).filter(Boolean) : [];

        if (optionIds.length > 0) {
          const { data: options } = await supabase
            .from('options')
            .select('id, name, name_kds')
            .in('id', optionIds);

          if (options) {
            options.forEach(o => {
              if (o.name && o.name_kds && String(o.name_kds).trim()) {
                kdsNameDict[normalizeText(o.name)] = String(o.name_kds).trim();
              }
            });
          }
        }
      }

      try {
        const { data: directOpts } = await supabase
          .from('options')
          .select('name, name_kds')
          .eq('restaurant_id', activeRestoId);

        if (directOpts) {
          directOpts.forEach(o => {
            if (o.name && o.name_kds && String(o.name_kds).trim()) {
              kdsNameDict[normalizeText(o.name)] = String(o.name_kds).trim();
            }
          });
        }
      } catch {}

      setOptionNameKdsDict(kdsNameDict);
      setHiddenOptionNames(Array.from(namesToHide));
    } catch (e) { 
      console.error("Erreur lors de la récupération des métadonnées KDS", e); 
    }
  }, [activeRestoId]);

  const fetchOrders = useCallback(async () => {
    if (!activeRestoId) {
      setMissingIdError(true);
      setIsLoading(false);
      return;
    }
    setMissingIdError(false);
    try {
      const past24Hours = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const { data, error } = await supabase
        .from('orders')
        .select('id, status, created_at, scheduled_time, order_number, order_type_id, order_details, customer_name, customer_phone, actual_prep_time_seconds, prepared_at, comment, payment_status') 
        .eq('restaurant_id', activeRestoId)
        .gte('created_at', past24Hours.toISOString())
        .order('created_at', { ascending: true });
        
      if (error) throw error;
      if (data) setOrders(data);
    } catch {
      toast.error("Erreur de connexion avec la base de données");
    } finally {
      setIsLoading(false);
    }
  }, [activeRestoId]);

  // ── Commandes annulées pendant qu'elles sont à l'écran : bandeau rouge temporaire ──
  const [cancelNotices, setCancelNotices] = useState<Record<string, boolean>>({});
  const prevStatusRef = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    const prev = prevStatusRef.current;
    const next = new Map(orders.map(o => [String(o.id), o.status || '']));
    prevStatusRef.current = next;
    if (!prev) return; // premier chargement : on n'alerte pas sur les anciennes annulations

    const justCancelled = orders
      .filter(o => isCancelledStatus(o.status) && prev.has(String(o.id)) && isActiveForKDS(prev.get(String(o.id)) || ''))
      .map(o => String(o.id));
    if (justCancelled.length === 0) return;

    setCancelNotices(cur => {
      const upd = { ...cur };
      justCancelled.forEach(id => { upd[id] = true; });
      return upd;
    });
    justCancelled.forEach(id => {
      setTimeout(() => {
        setCancelNotices(cur => {
          if (!cur[id]) return cur;
          const upd = { ...cur };
          delete upd[id];
          return upd;
        });
      }, CANCEL_NOTICE_MS);
    });
  }, [orders]);

  const dismissCancelNotice = useCallback((orderId: string | number) => {
    setCancelNotices(cur => {
      const upd = { ...cur };
      delete upd[String(orderId)];
      return upd;
    });
  }, []);

  const [optionConfigVersion, setOptionConfigVersion] = useState(0);

  // Réglages cuisine du restaurant (quelles options cacher). Une panne de la base ne doit JAMAIS les effacer :
  // copie gardée sur la tablette, ancienne version conservée en cas d'échec, nouvel essai automatique.
  useEffect(() => {
    if (!activeRestoId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cacheKey = `kds_option_mapping_${activeRestoId}`;

    let cached: OptionGroupMapping | undefined;
    try { cached = parseCachedMapping(localStorage.getItem(cacheKey)); } catch { /* stockage indisponible */ }
    if (cached) setOptionGroupMapping(cached);

    const load = async (attempt: number) => {
      try {
        const next = await fetchRestaurantOptionMapping(activeRestoId);
        if (!alive) return;
        setOptionGroupMapping(cur => (shouldReplaceMapping(cur, next) ? next : cur));
        if (Object.keys(next.groups).length > 0) {
          try { localStorage.setItem(cacheKey, JSON.stringify(next)); } catch { /* stockage plein : sans effet */ }
        }
        timer = setTimeout(() => load(0), 10 * 60 * 1000); // filet de sécurité : relecture toutes les 10 min
      } catch (e) {
        console.error('Réglages cuisine indisponibles, on garde les précédents', e);
        if (!alive) return;
        timer = setTimeout(() => load(attempt + 1), Math.min(60_000, 3_000 * 2 ** attempt));
      }
    };
    load(0);
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [activeRestoId, optionConfigVersion]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      fetchOrders(); 
    };
    const handleOffline = () => setIsOffline(true);
    
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [fetchOrders]);

  useEffect(() => {
    setDoneItems(prev => {
      const activeIds = new Set(orders.filter(o => isActiveForKDS(o.status)).map(o => String(o.id)));
      let hasChanges = false;
      const next = { ...prev };
      
      Object.keys(next).forEach(key => {
        const orderId = key.split(':::')[0];
        if (!activeIds.has(orderId)) {
          delete next[key]; 
          hasChanges = true;
        }
      });
      return hasChanges ? next : prev;
    });
  }, [orders]);

  useEffect(() => {
    const interval = setInterval(() => {
      fetchOrders();
    }, 3 * 60 * 1000); 
    return () => clearInterval(interval);
  }, [fetchOrders]);

  useEffect(() => {
    if (activeRestoId && adminUnlockCount < 5) return;

    const pairChannel = supabase
      .channel(`kds_pair_${pairingCode}`)
      .on('broadcast', { event: 'pair_success' }, (payload) => {
        if (payload?.payload) {
          const rId = payload.payload.restaurant_id || payload.payload.restaurantId;
          if (rId) handlePairSuccess(rId);
        }
      })
      .subscribe();

    const tableChannel = supabase
      .channel(`kds_watch_screen_pairings_${pairingCode}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'screen_pairings',
          filter: `pairing_code=eq.${pairingCode}`
        },
        (payload) => {
          const row = payload.new || payload.old;
          if (row && row.status === 'PAIRED') {
            const rId = row.restaurant_id || row.restaurantId;
            if (rId) handlePairSuccess(rId);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(pairChannel);
      supabase.removeChannel(tableChannel);
    };
  }, [activeRestoId, adminUnlockCount, pairingCode, handlePairSuccess]);

  const unlockAudio = () => {
    try {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      if (AudioCtxClass) {
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtxClass();
        if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume();
      }
      playConfiguredAlertSound();
    } catch {}
    setAudioEnabled(true);
    setShowAudioUnlock(false);
    toast.success("Son activé !");
  };

  const toggleAudioStatus = () => {
    if (audioEnabled) {
      setAudioEnabled(false);
      stopLoopingSound();
      toast.info("Son coupé");
    } else {
      try {
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume();
        }
      } catch {}
      setAudioEnabled(true);
      setShowAudioUnlock(false);
      toast.success("Son activé !");
    }
  };

  const toggleGroupOptionsInline = () => {
    setGroupOptionsInline(prev => {
      const next = !prev;
      localStorage.setItem('kds_group_options_inline', String(next));
      toast.success(next ? "Options groupées activées" : "1 option par ligne activée");
      return next;
    });
  };

  const handleChangeProductFontSize = (size: string) => {
    setProductFontSize(size);
    localStorage.setItem('kds_product_font_size', size);
    toast.success(`Police produit : ${PRODUCT_FONT_CONFIGS[size]?.label || size}`);
  };

  const handleChangeOptionFontSize = (size: string) => {
    setOptionFontSize(size);
    localStorage.setItem('kds_option_font_size', size);
    toast.success(`Police option : ${OPTION_FONT_CONFIGS[size]?.label || size}`);
  };

  const handleChangeLayoutMode = (mode: '5x1' | '5x2') => {
    setLandscapeLayoutMode(mode);
    localStorage.setItem('kds_layout_mode', mode);
    setCurrentPage(1);
    toast.success(mode === '5x1' ? "Mode 5 Colonnes (1 Ligne) activé" : "Mode 10 Cases (2 Lignes) activé");
  };

  useEffect(() => {
    fetchOrders();
    fetchCatalog();
    fetchKdsOptionsMetadata();
    fetchTheme();
    if (!activeRestoId) return;

    const ordersChannel = supabase
      .channel(`kds_orders_${activeRestoId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `restaurant_id=eq.${activeRestoId}` }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setOrders(prev => prev.filter(o => String(o.id) !== String(payload.old.id)));
          return;
        }
        const row: any = payload.new;
        // Ligne incomplète (payload tronqué) : on retombe sur un rechargement complet
        if (!row || row.id == null || row.order_details === undefined) {
          fetchOrders();
          return;
        }
        setOrders(prev => {
          const id = String(row.id);
          const idx = prev.findIndex(o => String(o.id) === id);
          if (idx === -1) {
            // Hors de la fenêtre des 24 h affichée : on ignore
            if (new Date(row.created_at).getTime() < Date.now() - 24 * 60 * 60 * 1000) return prev;
            return [...prev, row].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          }
          const cur = prev[idx];
          // Écho de notre propre mise à jour optimiste : rien n'a changé, pas de re-rendu
          if (
            cur.status === row.status &&
            cur.prepared_at === row.prepared_at &&
            cur.actual_prep_time_seconds === row.actual_prep_time_seconds &&
            cur.scheduled_time === row.scheduled_time &&
            cur.comment === row.comment &&
            JSON.stringify(cur.order_details) === JSON.stringify(row.order_details)
          ) return prev;
          const next = prev.slice();
          next[idx] = { ...cur, ...row };
          return next;
        });
      })
      .subscribe();

    const optionGroupsChannel = supabase
      .channel(`kds_optgroups_${activeRestoId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'option_groups', filter: `restaurant_id=eq.${activeRestoId}` }, () => {
        fetchKdsOptionsMetadata();
        setOptionConfigVersion(v => v + 1);
      })
      .subscribe();

    const optionsChannel = supabase
      .channel(`kds_options_${activeRestoId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'options' }, () => {
        fetchKdsOptionsMetadata();
        setOptionConfigVersion(v => v + 1);
      })
      .subscribe();

    const productsChannel = supabase
      .channel(`kds_products_${activeRestoId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product', filter: `restaurant_id=eq.${activeRestoId}` }, () => {
        fetchCatalog();
      })
      .subscribe();

    const categoriesChannel = supabase
      .channel(`kds_categories_${activeRestoId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories', filter: `restaurant_id=eq.${activeRestoId}` }, () => {
        fetchCatalog();
      })
      .subscribe();

    return () => { 
      stopLoopingSound();
      supabase.removeChannel(ordersChannel);
      supabase.removeChannel(optionGroupsChannel);
      supabase.removeChannel(optionsChannel);
      supabase.removeChannel(productsChannel);
      supabase.removeChannel(categoriesChannel);
    };
  }, [activeRestoId, fetchOrders, fetchCatalog, fetchKdsOptionsMetadata, fetchTheme, stopLoopingSound]);

  // ── Changement de statut optimiste : l'écran réagit tout de suite, la base suit en arrière-plan ──
  const pendingStatusRef = useRef<Set<string>>(new Set());

  const applyOptimisticUpdate = async (
    orderId: string | number,
    patch: Record<string, any>,
    errorMsg: string,
  ): Promise<boolean> => {
    const id = String(orderId);
    if (pendingStatusRef.current.has(id)) return false; // double appui ignoré
    pendingStatusRef.current.add(id);

    let previous: any = null;
    setOrders(prev => prev.map(o => {
      if (String(o.id) !== id) return o;
      previous = o;
      return { ...o, ...patch };
    }));

    try {
      // .select : une mise à jour refusée par la base (badge absent) touche 0 ligne sans erreur ;
      // on le détecte pour ne pas afficher « Prêt » alors que rien n'est enregistré
      const { data, error } = await supabase.from('orders').update(patch).eq('id', orderId).select('id');
      if (error) throw error;
      if (Array.isArray(data) && data.length === 0) throw new Error('aucune ligne modifiée');
      return true;
    } catch {
      // Échec : on remet la commande dans son état précédent
      if (previous) {
        const restore = previous;
        setOrders(prev => prev.map(o => String(o.id) === id ? restore : o));
      }
      toast.error(errorMsg);
      return false;
    } finally {
      pendingStatusRef.current.delete(id);
    }
  };

  const acceptOrder = async (orderId: string | number) => {
    await applyOptimisticUpdate(orderId, { status: 'En cours' }, "Erreur lors de l'acceptation");
  };

  // 🟢 VALIDATION COMMANDE + ENREGISTREMENT DU TEMPS DE PRÉPARATION (actual_prep_time_seconds & prepared_at)
  const markOrderAsReady = async (orderId: string | number) => {
    const targetOrder = orders.find(o => String(o.id) === String(orderId));
    let prepSeconds: number | null = null;
    const readyTimestamp = new Date().toISOString();

    if (targetOrder?.created_at) {
      const createdMs = new Date(targetOrder.created_at).getTime();
      if (!isNaN(createdMs)) {
        prepSeconds = Math.max(0, Math.floor((Date.now() - createdMs) / 1000));
      }
    }

    const patch: Record<string, any> = { status: 'Prêt', prepared_at: readyTimestamp };
    if (prepSeconds !== null) patch.actual_prep_time_seconds = prepSeconds;

    const ok = await applyOptimisticUpdate(orderId, patch, "Erreur lors de la validation");
    if (!ok) return;

    if (prepSeconds !== null) {
      const mins = Math.floor(prepSeconds / 60);
      const secs = prepSeconds % 60;
      toast.success(`Commande prête en ${mins}m ${secs.toString().padStart(2, '0')}s !`);
    } else {
      toast.success("Commande prête !");
    }
  };

  const revertOrder = async (orderId: string | number) => {
    setIsHistoryOpen(false);
    const ok = await applyOptimisticUpdate(
      orderId,
      { status: 'En cours', actual_prep_time_seconds: null, prepared_at: null },
      "Erreur lors de la restauration",
    );
    if (ok) toast.success("Commande replacée en cuisine !");
  };

  const handleForceSendToKitchen = (orderId: string | number) => {
    setForcedOrderIds(prev => new Set(prev).add(String(orderId)));
    setIsScheduledModalOpen(false);
    toast.success(`Commande #${orderId} envoyée en cuisine !`);
  };

  const handleSaveSettings = () => {
    if (tempRestoId.trim().length < 5) {
      toast.error("Veuillez entrer un ID valide");
      return;
    }
    const cleanId = tempRestoId.trim();
    localStorage.setItem('pos_restaurant_id', cleanId);
    localStorage.setItem('admin_override_restaurant_id', cleanId);
    setActiveRestoId(cleanId);
    setAdminUnlockCount(0); 
    setIsSettingsOpen(false);
    toast.success("Configuration mise à jour !");
  };

  const toggleCategory = (cat: string) => {
    setSelectedCategories(prev => {
      const newCats = prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat];
      localStorage.setItem('kds_selected_categories', JSON.stringify(newCats));
      return newCats;
    });
  };

  // ── Catégories affichées sur cet écran (réglages) ──
  // Stockage inchangé : liste vide = toutes affichées ; sinon = seulement celles de la liste.
  // Côté écran on raisonne en « affichée / cachée » par catégorie, c'est plus clair.
  const catKey = (c: string) => c.toLowerCase().trim();
  const isAdminHiddenCategory = (cat: string) => dbHiddenCategories.map(catKey).includes(catKey(cat));
  const isCategoryShown = (cat: string) =>
    !isAdminHiddenCategory(cat) &&
    (selectedCategories.length === 0 || selectedCategories.map(catKey).includes(catKey(cat)));
  const setShownCategory = (cat: string, show: boolean) => {
    const togglable = availableCategories.filter((c) => !isAdminHiddenCategory(c));
    const current = togglable.filter((c) => isCategoryShown(c));
    const next = show
      ? Array.from(new Set([...current, cat]))
      : current.filter((c) => catKey(c) !== catKey(cat));
    if (next.length === 0) {
      toast.error('Au moins une catégorie doit rester affichée');
      return;
    }
    // Toutes affichées : on revient à « aucun filtre »
    const all = next.length >= togglable.length;
    const stored = all ? [] : next;
    setSelectedCategories(stored);
    if (all) localStorage.removeItem('kds_selected_categories');
    else localStorage.setItem('kds_selected_categories', JSON.stringify(stored));
  };

  const getOrderTypeBadge = (typeId: string) => {
    switch(typeId) {
      case ORDER_TYPE_IDS.SUR_PLACE: return <span className="text-[clamp(10px,1.15vh,15px)] font-black text-blue-600 bg-white px-[0.6vw] py-[0.2vh] uppercase tracking-widest rounded-none shadow-sm">SP</span>;
      case ORDER_TYPE_IDS.EMPORTER: return <span className="text-[clamp(10px,1.15vh,15px)] font-black text-orange-600 bg-white px-[0.6vw] py-[0.2vh] uppercase tracking-widest rounded-none shadow-sm">EMP</span>;
      case ORDER_TYPE_IDS.LIVRAISON: return <span className="text-[clamp(10px,1.15vh,15px)] font-black text-purple-600 bg-white px-[0.6vw] py-[0.2vh] uppercase tracking-widest rounded-none shadow-sm">LIV</span>;
      default: return <span className="text-[clamp(10px,1.15vh,15px)] font-black text-gray-600 bg-white px-[0.6vw] py-[0.2vh] uppercase tracking-widest rounded-none shadow-sm">?</span>;
    }
  };

  const futureScheduledCount = useMemo(() => {
    const evalTime = new Date(minuteTick * 30000);
    return orders.filter(o => isActiveForKDS(o.status) && isRealScheduledOrder(o, evalTime, maxPrepMinutes) && !forcedOrderIds.has(String(o.id))).length;
  }, [orders, minuteTick, forcedOrderIds, maxPrepMinutes]);

  const allDisplayOrders = useMemo(() => {
    const evalTime = new Date(minuteTick * 30000);
    const active = orders.filter(o => {
      if (!isActiveForKDS(o.status) && !cancelNotices[String(o.id)]) return false;
      if (isRealScheduledOrder(o, evalTime, maxPrepMinutes) && !forcedOrderIds.has(String(o.id))) {
        return false;
      }
      return true;
    });

    const normSelectedCats = selectedCategories.map(c => normalizeText(c));
    const normDbHiddenCategories = dbHiddenCategories.map(c => normalizeText(c));
    
    return active.map(order => {
      const allItems = parseOrderDetails(order.order_details);
      
      const filteredItems = allItems.map((item: any) => {
        if (!item) return null;
        
        const productId = (item.product?.id || item.id || item.product_id || '').toString().trim();
        const baseProductId = productId.includes('-') ? productId.split('-')[0] : productId;
        const itemInternalName = (item.product?.name || item.name || '').toLowerCase().trim();
        
        let rawCategory = productDict[baseProductId] || productDict[productId] || productNameDict[itemInternalName] || item.product?.category || item.product?.category_id || item.category || item.category_id || '';
        
        if (!rawCategory && itemInternalName) {
          const normItemName = normalizeText(itemInternalName);
          const foundCat = availableCategories.find(cat => {
            const normCat = normalizeText(cat);
            return normCat && (normItemName.includes(normCat) || normCat.includes(normItemName));
          });
          if (foundCat) rawCategory = foundCat;
        }

        const mainCategory = rawCategory.toLowerCase().trim();
        const mainCategoryNorm = normalizeText(mainCategory);

        if (mainCategoryNorm && normDbHiddenCategories.includes(mainCategoryNorm)) return null;
        if (normSelectedCats.length > 0 && mainCategoryNorm && !normSelectedCats.includes(mainCategoryNorm)) return null;

        return { ...item };
      }).filter(Boolean);

      const groupedItems: any[] = [];
      filteredItems.forEach((item: any) => {
        const rawProductName = item.product?.name || item.name || 'Produit inconnu';
        const productId = (item.product?.id || item.id || item.product_id || '').toString().trim();
        const baseProductId = productId.includes('-') ? productId.split('-')[0] : productId;
        const normRawName = rawProductName.toLowerCase().trim();
        const normalizedClean = normalizeText(rawProductName);

        const kdsName =
          item.product?.name_kds ||
          item.name_kds ||
          productKdsDict[baseProductId] ||
          productKdsDict[productId] ||
          productKdsDict[normRawName] ||
          productKdsDict[normalizedClean];
        const productName = kdsName ? withOrderDetailsInKdsName(String(kdsName), rawProductName) : rawProductName;

        const qty = item.quantity || 1;
        
        const optionRows = extractOptionLinesForKDS(
          item, 
          hiddenOptionNames, 
          optionGroupMapping, 
          groupOptionsInline, 
          optionGroupSortDict, 
          optionNameKdsDict, 
          productKdsDict
        );

        const sig = `${productName}|${optionRows.map(r => r.items.map(o => `${o.isSans ? 'sans:' : ''}${o.qty > 1 ? `${o.qty}x` : ''}${o.name}`).join(',')).join('|')}`;
        
        const existing = groupedItems.find(g => g.sig === sig);
        if (existing) {
          existing.qty += qty;
        } else {
          groupedItems.push({ productName, qty, optionRows, sig });
        }
      });

      const flatLines: any[] = [];
      // Commentaire de la commande (caisse, app, alertes de paiement) : en tête, bien visible
      const orderComment = String(order.comment || '').trim();
      if (orderComment) {
        flatLines.push({ id: `${order.id}:::comment`, isComment: true, text: orderComment });
      }
      groupedItems.forEach((gItem: any) => {
        const itemKey = `${order.id}:::${gItem.sig}`;
        
        flatLines.push({
          id: `${itemKey}:::prod`,
          isProduct: true,
          qty: gItem.qty,
          name: gItem.productName,
          sig: gItem.sig,
          itemKey,
          hasOptions: gItem.optionRows.length > 0
        });
        
        gItem.optionRows.forEach((row: any, rIdx: number) => {
          flatLines.push({
            id: `${itemKey}:::row-${rIdx}`,
            isProduct: false,
            items: row.items,
            isSans: row.isSans,
            groupIdx: row.groupIdx,
            sig: gItem.sig,
            itemKey,
            isLast: rIdx === gItem.optionRows.length - 1
          });
        });
      });

      const totalLines = flatLines.length;

      let rowSpan = 1;
      let colSpan = 1;
      let linesPerColumn = 7;

      if (activeLayoutMode === '5x1') {
        rowSpan = 1;
        if (totalLines > 14) {
          colSpan = Math.min(5, Math.ceil(totalLines / 14));
          linesPerColumn = Math.ceil(totalLines / colSpan);
        } else {
          colSpan = 1;
          linesPerColumn = 14;
        }
      } else if (activeLayoutMode === '5x2') {
        if (totalLines <= 7) {
          rowSpan = 1;
          colSpan = 1;
          linesPerColumn = 7;
        } else if (totalLines <= 15) {
          rowSpan = 2;
          colSpan = 1;
          linesPerColumn = 15;
        } else {
          rowSpan = 2;
          colSpan = Math.min(5, Math.ceil(totalLines / 15));
          linesPerColumn = 15;
        }
      } else if (activeLayoutMode === 'portrait') {
        if (totalLines <= 8) {
          rowSpan = 1;
          colSpan = 1;
          linesPerColumn = 8;
        } else if (totalLines <= 16) {
          rowSpan = 2;
          colSpan = 1;
          linesPerColumn = 16;
        } else {
          rowSpan = 2;
          colSpan = 2;
          linesPerColumn = 14;
        }
      }

      const chunks = chunkArrayByLines(flatLines, linesPerColumn);

      return { 
        ...order, 
        groupedItems, 
        flatLines, 
        chunks, 
        rowSpan, 
        colSpan, 
        linesPerColumn 
      };
    }).filter(order => order.groupedItems.length > 0);
  }, [
    orders, 
    selectedCategories, 
    productDict, 
    productNameDict, 
    productKdsDict, 
    hiddenOptionNames, 
    dbHiddenCategories, 
    availableCategories, 
    optionGroupMapping, 
    groupOptionsInline, 
    forcedOrderIds, 
    minuteTick, 
    activeLayoutMode, 
    optionGroupSortDict, 
    optionNameKdsDict
  , cancelNotices, maxPrepMinutes]);

  const newOrdersAlertList = useMemo(() => {
    return allDisplayOrders.filter(o => o.status?.trim().toLowerCase() === 'nouvelle');
  }, [allDisplayOrders]);

  const hasNewOrders = newOrdersAlertList.length > 0;

  // Petit bip unique quand une commande apparaît directement « En cours »
  // (réglage « Statut à l'arrivée » de la caisse). Les commandes « Nouvelle »
  // gardent la sonnerie en boucle ci-dessous, inchangée.
  const seenOrderIdsRef = useRef<{ resto: string | null; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (isLoading) return;
    const resto = activeRestoId || null;
    if (!seenOrderIdsRef.current || seenOrderIdsRef.current.resto !== resto) {
      // Premier chargement (ou autre restaurant) : on mémorise sans sonner
      seenOrderIdsRef.current = { resto, ids: new Set(allDisplayOrders.map(o => String(o.id))) };
      return;
    }
    const seen = seenOrderIdsRef.current.ids;
    let arrivedInProgress = false;
    for (const o of allDisplayOrders) {
      const id = String(o.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const s = o.status?.trim().toLowerCase() || '';
      if (s === 'en cours' || s.includes('prépar') || s.includes('prepar')) arrivedInProgress = true;
    }
    if (arrivedInProgress && audioEnabled && !isLoopingSoundRef.current) playConfiguredAlertSound();
  }, [allDisplayOrders, isLoading, activeRestoId, audioEnabled, playConfiguredAlertSound]);

  useEffect(() => {
    if (hasNewOrders && audioEnabled) {
      startLoopingSound();
    } else {
      stopLoopingSound();
    }
    return () => stopLoopingSound();
  }, [hasNewOrders, audioEnabled, startLoopingSound, stopLoopingSound]);

  const paginatedPages = useMemo(() => {
    if (activeLayoutMode === '5x1') {
      return paginate5x1(allDisplayOrders);
    } else if (activeLayoutMode === '5x2') {
      return paginate5x2(allDisplayOrders);
    } else {
      return paginatePortrait(allDisplayOrders);
    }
  }, [allDisplayOrders, activeLayoutMode]);

  const totalPages = paginatedPages.length;
  const currentOrders = paginatedPages[currentPage - 1] || [];

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(Math.max(1, totalPages));
    }
  }, [totalPages, currentPage]);

  const goToPrevPage = useCallback(() => {
    setCurrentPage(p => Math.max(1, p - 1));
  }, []);

  const goToNextPage = useCallback(() => {
    setCurrentPage(p => Math.min(totalPages, p + 1));
  }, [totalPages]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && (
        target.tagName === 'INPUT' || 
        target.tagName === 'TEXTAREA' || 
        target.isContentEditable
      );

      if (!isInput && (e.key === 'd' || e.key === 'D')) {
        if (activeRestoId) {
          setIsUnlinkModalOpen(true);
          setUnlinkPin('');
          setUnlinkError('');
        }
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        goToPrevPage();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        goToNextPage();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goToPrevPage, goToNextPage, activeRestoId]);

  const prevPageHasNew = useMemo(() => {
    if (currentPage <= 1) return false;
    const prevOrders = paginatedPages[currentPage - 2] || [];
    return prevOrders.some(o => o.status?.trim().toLowerCase() === 'nouvelle');
  }, [currentPage, paginatedPages]);

  const nextPageHasNew = useMemo(() => {
    if (currentPage >= totalPages) return false;
    const nextOrders = paginatedPages[currentPage] || [];
    return nextOrders.some(o => o.status?.trim().toLowerCase() === 'nouvelle');
  }, [currentPage, totalPages, paginatedPages]);

  const prevPageHasLate = useMemo(() => {
    if (currentPage <= 1) return false;
    const evalNow = minuteTick * 30000;
    const prevOrders = paginatedPages[currentPage - 2] || [];
    return prevOrders.some(o => ((evalNow - new Date(o.created_at).getTime()) / 60000) > targetPrepMinutes);
  }, [currentPage, paginatedPages, minuteTick, targetPrepMinutes]);

  const nextPageHasLate = useMemo(() => {
    if (currentPage >= totalPages) return false;
    const evalNow = minuteTick * 30000;
    const nextOrders = paginatedPages[currentPage] || [];
    return nextOrders.some(o => ((evalNow - new Date(o.created_at).getTime()) / 60000) > targetPrepMinutes);
  }, [currentPage, totalPages, paginatedPages, minuteTick, targetPrepMinutes]);

  const historyOrders = useMemo(() => {
    const evalNow = minuteTick * 30000;
    return orders
      .filter(o => !isActiveForKDS(o.status))
      .filter(o => {
        if (!o.created_at) return false;
        const orderTime = new Date(o.created_at).getTime();
        return (evalNow - orderTime) <= 24 * 60 * 60 * 1000;
      })
      .sort((a, b) => {
        const timeA = new Date(a.created_at).getTime() || 0;
        const timeB = new Date(b.created_at).getTime() || 0;
        return timeB - timeA;
      });
  }, [orders, minuteTick]);

  const toggleItemDone = useCallback((lineId: string) => {
    setDoneItems(prev => ({
      ...prev,
      [lineId]: !prev[lineId]
    }));
  }, []);

  const currentProductFont = PRODUCT_FONT_CONFIGS[productFontSize] || PRODUCT_FONT_CONFIGS.normal;
  const currentOptionFont = OPTION_FONT_CONFIGS[optionFontSize] || OPTION_FONT_CONFIGS.normal;

  const ADMIN_PROD_URL = import.meta.env.VITE_ADMIN_URL || 'https://project1-ft65s6zuh-yass13000s-projects.vercel.app';
  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isLocal = currentHostname === 'localhost' || currentHostname === '127.0.0.1' || currentHostname.startsWith('192.168.');
  const adminBaseUrl = isLocal 
    ? ADMIN_PROD_URL 
    : (typeof window !== 'undefined' ? window.location.origin : '');
  const mobilePairUrl = `${adminBaseUrl}/pair?code=${pairingCode}&type=kds`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(mobilePairUrl)}&margin=10`;

  return (
    <div 
      className="h-[100dvh] w-full bg-secondary text-white font-helvetica flex flex-col overflow-hidden relative select-none rounded-none" 
      style={{
        '--theme-primary': themeColors.primary,
        '--theme-secondary': themeColors.secondary,
      } as React.CSSProperties}
    >
      <style>
        {`
          .bg-secondary { background-color: var(--theme-secondary) !important; }
          .text-primary { color: var(--theme-primary) !important; }

          @keyframes alert-blink {
            0% { border-color: #ef4444; box-shadow: inset 0 0 0 2px #ef4444; }
            50% { border-color: #fca5a5; box-shadow: inset 0 0 0 4px #ef4444; }
            100% { border-color: #ef4444; box-shadow: inset 0 0 0 2px #ef4444; }
          }
          .animate-alert { animation: alert-blink 0.8s ease-in-out infinite; }
        `}
      </style>

      {showAudioUnlock && !!activeRestoId && (
        <button 
          onClick={unlockAudio} 
          aria-label="Activer le son des nouvelles commandes"
          className="absolute top-[1.6vh] left-1/2 -translate-x-1/2 z-50 flex items-center gap-[1vw] pl-[0.6vh] pr-[1.6vw] py-[0.6vh] rounded-full bg-slate-900/90 backdrop-blur-md text-white border border-white/15 shadow-[0_10px_40px_rgba(0,0,0,0.45)] hover:bg-slate-800/95 active:scale-[0.97] transition cursor-pointer"
        >
          <span className="relative flex items-center justify-center w-[5vh] h-[5vh] min-w-[40px] min-h-[40px]">
            <span className="absolute inset-0 rounded-full bg-amber-400/40 animate-ping" />
            <span className="relative flex items-center justify-center w-full h-full rounded-full bg-amber-400 text-slate-950">
              <VolumeX className="w-[2.4vh] h-[2.4vh] min-w-[18px] min-h-[18px]" strokeWidth={2.5} />
            </span>
          </span>
          <span className="flex flex-col items-start leading-tight">
            <span className="font-black tracking-wide text-[clamp(13px,1.7vh,22px)]">Activer le son</span>
            <span className="font-semibold text-white/60 text-[clamp(10px,1.2vh,15px)]">Toucher pour entendre les nouvelles commandes</span>
          </span>
        </button>
      )}

      {isOffline && (
        <div className="absolute top-0 left-0 right-0 bg-red-600 text-white text-center py-[0.5vh] font-black uppercase tracking-widest text-[clamp(10px,1.2vh,16px)] flex justify-center items-center gap-1.5 z-50 animate-pulse">
          <WifiOff className="w-[1.8vh] h-[1.8vh]" /> Hors ligne ! KDS non synchronisé.
        </div>
      )}

      {/* NOTIFICATION FLOTTANTE NOUVELLES COMMANDES */}
      {newOrdersAlertList.length > 0 && (
        <div className={`absolute ${isOffline ? 'top-10' : 'top-4'} right-4 z-40 flex flex-col gap-2 max-w-sm pointer-events-auto`}>
          {newOrdersAlertList.map((newOrd) => (
            <div 
              key={newOrd.id} 
              className="bg-red-600/95 backdrop-blur-md border border-red-400/50 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center justify-between gap-4 animate-alert"
            >
              <div className="flex items-center gap-2.5">
                <BellRing size={20} className="text-white animate-bounce shrink-0" />
                <div>
                  <span className="text-[clamp(10px,1.1vh,13px)] uppercase font-black tracking-wider text-red-200 block leading-tight">
                    Nouvelle commande
                  </span>
                  <span className="font-black text-[clamp(16px,2vh,24px)] tracking-tight leading-none">
                    {newOrd.order_number || `#${String(newOrd.id).slice(-3)}`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => acceptOrder(newOrd.id)}
                className="bg-white text-red-600 hover:bg-red-50 active:scale-95 px-3.5 py-1.5 rounded-lg font-black text-[clamp(11px,1.3vh,16px)] uppercase tracking-wider transition-all shadow-md cursor-pointer shrink-0"
              >
                Accepter
              </button>
            </div>
          ))}
        </div>
      )}

      {/* BOUTONS FLOTTANTS LATÉRAUX COMPACTS */}
      {totalPages > 1 && (
        <>
          {currentPage > 1 && (
            <button 
              type="button" 
              onClick={goToPrevPage} 
              className={`absolute left-2 top-1/2 -translate-y-1/2 z-30 w-9 h-9 2xl:w-12 2xl:h-12 rounded-full flex items-center justify-center backdrop-blur-md border text-white shadow-xl transition-all active:scale-90 cursor-pointer ${
                prevPageHasNew 
                  ? 'bg-red-600 text-white border-red-400 animate-pulse ring-2 ring-red-400' 
                  : 'bg-red-600/40 hover:bg-red-600/70 border-red-400/40'
              }`}
              title="Page précédente"
            >
              <ChevronLeft className="w-5 h-5 2xl:w-7 2xl:h-7" />
            </button>
          )}

          {currentPage < totalPages && (
            <button 
              type="button" 
              onClick={goToNextPage} 
              className={`absolute right-2 top-1/2 -translate-y-1/2 z-30 w-9 h-9 2xl:w-12 2xl:h-12 rounded-full flex items-center justify-center backdrop-blur-md border text-white shadow-xl transition-all active:scale-90 cursor-pointer ${
                nextPageHasNew 
                  ? 'bg-red-600 text-white border-red-400 animate-pulse ring-2 ring-red-400' 
                  : 'bg-red-600/40 hover:bg-red-600/70 border-red-400/40'
              }`}
              title="Page suivante"
            >
              <ChevronRight className="w-5 h-5 2xl:w-7 2xl:h-7" />
            </button>
          )}
        </>
      )}

      {/* CORPS PRINCIPAL */}
      {!activeRestoId ? (
        <div className="h-screen w-screen max-h-screen max-w-screen overflow-hidden bg-black text-neutral-100 flex flex-col justify-between select-none font-sans tracking-tight">
          <header className="h-[9vh] min-h-[56px] px-8 lg:px-14 flex items-center justify-between border-b border-white/[0.06] shrink-0">
            <span className="text-xs lg:text-sm font-semibold tracking-[0.2em] uppercase text-neutral-400">
              Affichage Cuisine (KDS)
            </span>
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[11px] font-medium tracking-wider uppercase text-neutral-400">
                Prêt pour jumelage
              </span>
            </div>
          </header>

          <main className="flex-1 flex items-center justify-center p-6 lg:p-12 min-h-0">
            <div className={`w-full ${isPortrait ? 'max-w-xs' : 'max-w-3xl'}`}>
              {isPortrait ? (
                <div className="flex flex-col items-center text-center space-y-6">
                  <div className="p-3.5 bg-white rounded-2xl shadow-2xl">
                    <img src={qrImageUrl} alt="QR Code KDS" className="w-52 h-52 object-contain block" />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] tracking-[0.25em] uppercase text-neutral-500 font-medium">
                      Code de validation
                    </span>
                    <div className="font-mono text-3xl font-light tracking-[0.3em] text-white">
                      {pairingCode.slice(0, 3)} {pairingCode.slice(3)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-neutral-500 pt-2">
                    <button
                      onClick={() => setPairingCode(generateRandomPairingCode())}
                      className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
                    >
                      Renouveler
                    </button>
                    <span>•</span>
                    <button
                      onClick={() => setIsSettingsOpen(true)}
                      className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
                    >
                      Configuration manuelle
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-12 lg:gap-16 items-center">
                  <div className="flex justify-end">
                    <div className="p-4 bg-white rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.8)]">
                      <img src={qrImageUrl} alt="QR Code KDS" className="w-48 h-48 lg:w-56 lg:h-56 object-contain block" />
                    </div>
                  </div>
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <h2 className="text-2xl lg:text-3xl font-light tracking-tight text-white">
                        Connexion du KDS
                      </h2>
                      <p className="text-xs lg:text-sm text-neutral-400 font-normal leading-relaxed max-w-sm">
                        Scannez ce QR code avec votre appareil photo ou saisissez le code ci-dessous sur votre interface de gestion.
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <span className="text-[10px] font-semibold tracking-[0.25em] uppercase text-neutral-500 block">
                        Code d'association
                      </span>
                      <div className="font-mono text-4xl lg:text-5xl font-light tracking-[0.2em] text-white leading-none">
                        {pairingCode.slice(0, 3)} {pairingCode.slice(3)}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-neutral-500 pt-2 border-t border-white/[0.06]">
                      <button
                        onClick={() => setPairingCode(generateRandomPairingCode())}
                        className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
                      >
                        Générer un nouveau code
                      </button>
                      <span>•</span>
                      <button
                        onClick={() => setIsSettingsOpen(true)}
                        className="text-neutral-400 hover:text-white transition-colors cursor-pointer"
                      >
                        Configuration manuelle
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </main>

          <footer className="h-[6vh] min-h-[44px] px-8 lg:px-14 flex items-center justify-between border-t border-white/[0.06] text-[11px] text-neutral-500 tracking-wider uppercase shrink-0">
            <span>Protocole sécurisé</span>
            <span className="font-mono text-neutral-600">
              ID: {deviceId}
            </span>
          </footer>
        </div>
      ) : (
        <div className={`flex-1 w-full overflow-hidden bg-slate-950 ${isOffline ? 'pt-[3vh]' : ''}`}>
          <div 
            className="grid w-full h-full gap-0"
            style={{
              gridTemplateColumns: activeLayoutMode === 'portrait' 
                ? 'repeat(2, minmax(0, 1fr))' 
                : 'repeat(5, minmax(0, 1fr))',
              gridTemplateRows: activeLayoutMode === '5x1' 
                ? '1fr' 
                : activeLayoutMode === '5x2' 
                  ? 'repeat(2, minmax(0, 1fr))' 
                  : 'repeat(3, minmax(0, 1fr))'
            }}
          >
            {currentOrders.map((order) => {
              const status = order.status?.trim().toLowerCase() || '';
              const isNewOrder = status === 'nouvelle';
              const isCancelled = isCancelledStatus(order.status);

              let headerBgClass = 'bg-gray-600'; 
              if (order.order_type_id === ORDER_TYPE_IDS.SUR_PLACE) {
                headerBgClass = 'bg-[#E65100]'; 
              } else if (order.order_type_id === ORDER_TYPE_IDS.EMPORTER) {
                headerBgClass = 'bg-[#A0612D]'; 
              } else if (order.order_type_id === ORDER_TYPE_IDS.LIVRAISON) {
                headerBgClass = 'bg-[#1976D2]'; 
              }

              const cardBorderClass = isNewOrder 
                ? 'border-[3px] border-red-500 animate-alert z-20' 
                : 'border border-slate-900 z-10';

              return (
                <div 
                  key={order.id} 
                  style={{
                    gridColumn: `${order.gridColStart} / span ${order.colSpan}`,
                    gridRow: `${order.gridRowStart} / span ${order.rowSpan}`
                  }}
                  className={`bg-slate-100 flex flex-col overflow-hidden rounded-none h-full relative ${isCancelled ? 'border-[3px] border-red-600 z-30' : cardBorderClass}`}
                >
                  {isCancelled && (
                    <button
                      type="button"
                      onClick={() => dismissCancelNotice(order.id)}
                      className="absolute inset-0 z-40 bg-red-600/90 text-white flex flex-col items-center justify-center gap-[1vh] cursor-pointer"
                      aria-label="Commande annulée, toucher pour masquer"
                    >
                      <Ban className="w-[7vh] h-[7vh] animate-pulse" strokeWidth={2.5} />
                      <span className="text-[3.2vh] font-black uppercase tracking-widest">Annulée</span>
                      <span className="text-[2.4vh] font-black">{order.order_number || `#${String(order.id).slice(-3)}`}</span>
                    </button>
                  )}
                  {/* En-tête bord à bord : type | numéro (le plus large) | temps */}
                  <div className="grid grid-cols-[26%_1fr_30%] h-[5.4vh] min-h-[46px] flex-shrink-0 z-10 border-b border-black/40">
                    <div className={`relative ${headerBgClass} flex items-center justify-center gap-[0.3vw] text-white font-black text-[clamp(14px,2.2vh,30px)] leading-none tracking-wide`}>
                      {/* Livraison : pas d'alerte « NP » (paiement à la remise ou par la plateforme) */}
                      {order.order_type_id !== ORDER_TYPE_IDS.LIVRAISON && order.payment_status && String(order.payment_status).trim().toLowerCase() !== 'paid' ? (
                        // Non payée : « NP » (fond rouge) et le type s'affichent à tour de rôle dans la case
                        <>
                          <span className={`kds-swap-a absolute inset-0 flex items-center justify-center gap-[0.3vw] ${headerBgClass}`}>
                            {isNewOrder && <BellRing className="w-[2vh] h-[2vh] animate-bounce" />}
                            {ORDER_TYPE_SHORT[order.order_type_id] || '?'}
                          </span>
                          <span className="kds-swap-b absolute inset-0 flex items-center justify-center bg-red-600" title="Non payée">NP</span>
                        </>
                      ) : (
                        <>
                          {isNewOrder && <BellRing className="w-[2vh] h-[2vh] animate-bounce" />}
                          {ORDER_TYPE_SHORT[order.order_type_id] || '?'}
                        </>
                      )}
                    </div>
                    <div className="bg-white text-zinc-950 flex items-center justify-center font-black text-[clamp(22px,3.6vh,52px)] leading-none tracking-tight tabular-nums min-w-0 overflow-hidden">
                      <span className="truncate px-[0.4vw]">{order.order_number || `#${order.id.toString().slice(-3)}`}</span>
                    </div>
                    <OrderTimer
                      createdAt={order.created_at}
                      scheduledTime={order.scheduled_time}
                      targetPrepMinutes={targetPrepMinutes}
                      timerMode={timerMode}
                      segment
                    />
                  </div>

                  <div className="flex-1 overflow-hidden bg-slate-50 p-0.5">
                    <div 
                      className="grid h-full" 
                      style={{ 
                        gridTemplateColumns: `repeat(${order.colSpan}, minmax(0, 1fr))`,
                        gridAutoRows: '100%',
                        gap: '0px' 
                      }}
                    >
                      {order.chunks.map((columnLines: any[], colIdx: number) => (
                        <div 
                          key={`col-${colIdx}`} 
                          className={`grid w-full h-full px-0.5 ${colIdx > 0 ? 'border-l-2 border-dashed border-slate-300' : ''}`}
                          style={{ gridTemplateRows: `repeat(${order.linesPerColumn}, minmax(0, 1fr))` }}
                        >
                          {columnLines.map((line: any, lineIdx: number) => {
                            const isDone = !!doneItems[line.id];
                            const isChunkFirst = lineIdx === 0;
                            const isChunkLast = lineIdx === columnLines.length - 1;

                            if (line.isComment) {
                              return (
                                <div
                                  key={line.id}
                                  className={`min-h-0 w-full overflow-hidden flex items-center gap-[0.5vw] px-[0.8vw] py-[0.3vh] bg-amber-300 text-slate-950 border-x border-b border-amber-500 rounded-none ${isChunkFirst ? 'border-t' : ''}`}
                                  title={line.text}
                                >
                                  <span className="flex-shrink-0 text-[clamp(12px,1.4vh,18px)] leading-none" aria-hidden="true">💬</span>
                                  <FitText text={line.text} uppercase={false} ratio={currentOptionFont.fit} min={11} max={38} className="font-black" />
                                </div>
                              );
                            }

                            if (line.isProduct) {
                              return (
                                <div 
                                  key={line.id}
                                  onClick={() => toggleItemDone(line.id)}
                                  className={`min-h-0 w-full overflow-hidden flex items-stretch pr-[0.8vw] cursor-pointer transition-colors border-x border-slate-300 rounded-none ${isChunkFirst ? 'border-t' : ''} ${(!line.hasOptions || isChunkLast) ? 'border-b border-slate-400 shadow-sm' : 'border-b border-slate-200'} ${isDone ? 'bg-emerald-500' : 'bg-white'}`}
                                >
                                  {/* Quantité bord à bord : carré sur la hauteur de la ligne, sans l'agrandir */}
                                  {/* 1x discret (gris clair) ; 2x et plus en ambre pour ne jamais rater un multiple */}
                                  <div className={`h-full aspect-square flex-shrink-0 flex items-center justify-center ${isDone ? 'bg-emerald-700 text-white' : Number(line.qty) > 1 ? 'bg-amber-400 text-zinc-950' : 'bg-zinc-200 text-zinc-950'}`}>
                                    <FitText text={`${line.qty}x`} uppercase={false} ratio={0.5} min={11} max={30} allowTwoLines={false} className="font-black text-center tabular-nums" />
                                  </div>
                                  <div className="flex-1 min-w-0 flex items-center pl-[0.7vw] py-[0.4vh]">
                                    <FitText text={line.name} ratio={currentProductFont.fit} min={11} max={46} className={`font-black ${isDone ? 'text-emerald-950' : 'text-slate-950'}`} />
                                  </div>
                                </div>
                              );
                            } else {
                              // Groupes d'options en alternance neutre (noir / anthracite) : le rouge « SANS » et le
                              // vert « fait » ressortent seuls ; un seul « + » ambre (la couleur ne porte pas de sens).
                              let bgClass = (line.groupIdx % 2 === 0) ? 'bg-[#18181b]' : 'bg-[#52525b]';
                              let textClass = 'text-white';
                              let iconColor = 'text-amber-400';
                              let dividerClass = 'border-r border-white/20';
                              
                              if (isDone) {
                                bgClass = 'bg-emerald-400';
                                textClass = 'text-emerald-950';
                                iconColor = 'text-emerald-950';
                                dividerClass = 'border-r border-emerald-800/40';
                              } else if (line.isSans) {
                                bgClass = 'bg-red-600';
                                textClass = 'text-white';
                                iconColor = 'text-white';
                                dividerClass = 'border-r border-white/30';
                              }

                              const itemsList = line.items && line.items.length > 0 ? line.items : [];

                              let optFontSizeClass = currentOptionFont.single;
                              let optPaddingClass = "px-[0.6vw]";

                              if (itemsList.length === 2) {
                                optFontSizeClass = currentOptionFont.double;
                                optPaddingClass = "px-[0.4vw]";
                              } else if (itemsList.length >= 3) {
                                optFontSizeClass = currentOptionFont.triple;
                                optPaddingClass = "px-[0.3vw]";
                              }

                              return (
                                <div 
                                  key={line.id} 
                                  onClick={() => toggleItemDone(line.id)}
                                  className={`min-h-0 w-full overflow-hidden flex items-stretch cursor-pointer transition-colors border-x border-slate-300 rounded-none border-b border-black/40 ${bgClass} ${isChunkFirst ? 'border-t' : ''} ${isChunkLast ? 'shadow-sm' : ''}`}
                                >
                                  <FitGroup>
                                  {itemsList.map((opt: any, optIdx: number) => (
                                    <div 
                                      key={optIdx} 
                                      className={`flex-1 min-w-0 flex items-center justify-start ${optPaddingClass} py-[0.3vh] h-full gap-1 ${optIdx < itemsList.length - 1 ? dividerClass : ''}`}
                                    >
                                      <span className={`text-[clamp(11px,1.2vh,16px)] font-black flex-shrink-0 leading-none ${iconColor}`}>
                                        {opt.isSans ? '✕' : '+'}
                                      </span>
                                      <FitText text={`${opt.qty > 1 ? `${opt.qty}x ` : ''}${opt.name}`} ratio={currentOptionFont.fit} min={10} max={38} className={`font-black ${textClass}`} />
                                    </div>
                                  ))}
                                  </FitGroup>
                                </div>
                              );
                            }
                          })}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex-shrink-0 border-t border-slate-900 z-10">
                    {isNewOrder ? (
                      <button onClick={() => acceptOrder(order.id)} className="w-full bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white font-black text-[clamp(12px,1.6vh,22px)] uppercase tracking-widest py-[1.2vh] transition-all flex justify-center items-center gap-2 rounded-none cursor-pointer">
                        <BellRing className="w-[1.8vh] h-[1.8vh]" /> Accepter
                      </button>
                    ) : (
                      <button onClick={() => markOrderAsReady(order.id)} className="w-full bg-emerald-500 hover:bg-emerald-600 active:scale-[0.99] text-slate-900 font-black text-[clamp(12px,1.6vh,22px)] uppercase tracking-widest py-[1.2vh] transition-all flex justify-center items-center gap-2 rounded-none cursor-pointer">
                        <CheckCircle2 className="w-[1.8vh] h-[1.8vh]" strokeWidth={3} /> Prêt
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* BARRE DE CONTRÔLE */}
      <footer className="h-[6vh] min-h-[48px] px-4 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 flex items-center justify-between z-20 flex-shrink-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-[clamp(12px,1.4vh,18px)] font-black tracking-widest uppercase text-slate-400">
            {selectedCategories.length > 0 || dbHiddenCategories.length > 0 ? "KDS (FILTRÉ)" : "KDS CUISINE"}
          </span>
          {!!activeRestoId && (
            <span className="text-[clamp(11px,1.3vh,16px)] font-black bg-slate-800 text-amber-400 px-3 py-0.5 rounded-full border border-slate-700">
              {allDisplayOrders.length}
            </span>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1.5 bg-slate-950/80 p-1.5 rounded-xl border border-slate-800/80 shadow-inner">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={goToPrevPage}
              className={`h-[4.2vh] w-[4.2vh] min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-all active:scale-90 cursor-pointer disabled:opacity-20 disabled:cursor-not-allowed ${
                prevPageHasNew 
                  ? 'bg-red-600 text-white animate-pulse ring-2 ring-red-400' 
                  : prevPageHasLate 
                    ? 'text-amber-400 hover:text-white hover:bg-slate-800' 
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
              title="Page précédente"
            >
              {prevPageHasNew ? (
                <BellRing size={18} className="text-white animate-bounce" />
              ) : (
                <ChevronLeft size={20} />
              )}
            </button>

            <div className="flex items-center gap-1.5 px-1.5">
              {paginatedPages.map((pageOrders, idx) => {
                const pageNum = idx + 1;
                const isActive = pageNum === currentPage;
                const pageHasNew = pageOrders.some(o => o.status?.trim().toLowerCase() === 'nouvelle');

                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`h-[3.8vh] min-h-[32px] px-3 rounded-lg text-[clamp(11px,1.3vh,16px)] font-black transition-all cursor-pointer ${
                      isActive
                        ? 'bg-amber-500 text-slate-950 shadow-md font-black scale-105'
                        : pageHasNew
                          ? 'bg-red-600 text-white animate-pulse'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={goToNextPage}
              className={`h-[4.2vh] w-[4.2vh] min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-all active:scale-90 cursor-pointer disabled:opacity-20 disabled:cursor-not-allowed ${
                nextPageHasNew 
                  ? 'bg-red-600 text-white animate-pulse ring-2 ring-red-400' 
                  : nextPageHasLate 
                    ? 'text-amber-400 hover:text-white hover:bg-slate-800' 
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
              title="Page suivante"
            >
              {nextPageHasNew ? (
                <BellRing size={18} className="text-white animate-bounce" />
              ) : (
                <ChevronRight size={20} />
              )}
            </button>
          </div>
        )}

        <div className="flex items-center gap-2.5 shrink-0">
          <button 
            type="button"
            onClick={() => setIsScheduledModalOpen(true)}
            className={`h-[4.4vh] min-h-[40px] px-3.5 rounded-xl font-black text-[clamp(11px,1.35vh,16px)] flex items-center gap-2 transition-all cursor-pointer border ${
              futureScheduledCount > 0 
                ? 'bg-amber-500/20 text-amber-400 border-amber-500/60 shadow-md' 
                : 'bg-slate-800/50 text-slate-300 hover:text-white hover:bg-slate-800 border-slate-700/60'
            }`}
            title="Commandes programmées"
          >
            <CalendarClock className="w-[2.2vh] h-[2.2vh] min-w-[20px] min-h-[20px]" />
            {futureScheduledCount > 0 && (
              <span className="font-black text-[clamp(10px,1.2vh,14px)] bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full">
                {futureScheduledCount}
              </span>
            )}
          </button>

          <button 
            type="button"
            onClick={() => setIsHistoryOpen(true)} 
            className="h-[4.4vh] w-[4.4vh] min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-800/50 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60 transition-colors relative cursor-pointer"
            title="Historique"
          >
            <History className="w-[2.3vh] h-[2.3vh] min-w-[22px] min-h-[22px]" />
            {historyOrders.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-slate-900" />
            )}
          </button>

          <button 
            type="button"
            onClick={toggleAudioStatus} 
            className={`h-[4.4vh] w-[4.4vh] min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors cursor-pointer border ${
              audioEnabled 
                ? 'bg-slate-800/50 text-slate-300 hover:text-white hover:bg-slate-800 border-slate-700/60' 
                : 'bg-red-500/20 text-red-400 border-red-500/50 animate-pulse'
            }`} 
            title="Son"
          >
            {audioEnabled ? (
              <Volume2 className="w-[2.3vh] h-[2.3vh] min-w-[22px] min-h-[22px]" />
            ) : (
              <VolumeX className="w-[2.3vh] h-[2.3vh] min-w-[22px] min-h-[22px]" />
            )}
          </button>

          <button 
            type="button"
            onClick={() => { fetchOrders(); fetchCatalog(); fetchKdsOptionsMetadata(); }} 
            className="h-[4.4vh] w-[4.4vh] min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-800/50 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60 transition-colors cursor-pointer"
            title="Actualiser"
          >
            <RefreshCcw className={`w-[2.2vh] h-[2.2vh] min-w-[20px] min-h-[20px] ${isLoading ? "animate-spin text-amber-400" : ""}`} />
          </button>

          <button 
            type="button"
            onClick={() => setIsSettingsOpen(true)} 
            className="h-[4.4vh] w-[4.4vh] min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-800/50 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60 transition-colors cursor-pointer"
            title="Paramètres"
          >
            <Settings className="w-[2.2vh] h-[2.2vh] min-w-[20px] min-h-[20px]" />
          </button>

          <div className="w-px h-6 bg-slate-700 mx-1"></div>

          <HeaderClock />
        </div>
      </footer>

      {/* MODAL COMMANDES PROGRAMMÉES */}
      <ScheduledOrdersModal
        isOpen={isScheduledModalOpen}
        onClose={() => setIsScheduledModalOpen(false)}
        orders={orders.filter(o => isActiveForKDS(o.status))}
        onForceSendToKitchen={handleForceSendToKitchen}
        themeColors={themeColors}
        maxPrepMinutes={maxPrepMinutes}
      />

      {/* MODAL HISTORIQUE */}
      {isHistoryOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-secondary p-6 w-full max-w-3xl border border-white/10 flex flex-col max-h-[85vh] rounded-none">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-black uppercase text-white flex items-center gap-3"><History size={24}/> Historique</h2>
              <button onClick={() => setIsHistoryOpen(false)} className="text-white/50 hover:text-white"><X size={24} /></button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-3">
              {historyOrders.length === 0 ? (
                <div className="text-center py-8 text-white/40 text-sm">Aucune commande récente</div>
              ) : (
                historyOrders.map(order => {
                  const isCancelledOrder = isCancelledStatus(order.status);
                  const isClosed = order.status?.toLowerCase() === 'fermé' || order.status?.toLowerCase() === 'ferme' || isCancelledOrder;
                  const items = parseOrderDetails(order.order_details);
                  const prepSec = order.actual_prep_time_seconds;

                  return (
                    <div key={order.id} className="bg-white/5 border border-white/10 p-4 flex justify-between items-center rounded-none">
                      <div>
                        <div className="flex items-center gap-3 mb-2">
                          <span className="font-black text-lg text-white">{order.order_number || `#${order.id.toString().slice(-3)}`}</span>
                          <span className={`px-2.5 py-0.5 text-xs font-black uppercase rounded-none flex items-center gap-1 ${isCancelledOrder ? 'bg-red-600 text-white' : isClosed ? 'bg-white/10 text-white/50' : 'bg-emerald-500/20 text-emerald-400'}`}>{isCancelledOrder && <Ban size={12} />}{order.status}</span>
                          {typeof prepSec === 'number' && (
                            <span className="px-2 py-0.5 text-xs font-black bg-amber-500/20 text-amber-300 flex items-center gap-1">
                              <Timer size={12} /> {Math.floor(prepSec / 60)}m {(prepSec % 60).toString().padStart(2, '0')}s
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-white/60">
                          {items.filter(Boolean).map((i: any) => {
                            const rawName = i.product?.name || i.name || 'Article';
                            const pId = (i.product?.id || i.id || i.product_id || '').toString().trim();
                            const basePId = pId.includes('-') ? pId.split('-')[0] : pId;
                            const displayName = i.product?.name_kds || i.name_kds || productKdsDict[basePId] || productKdsDict[pId] || productKdsDict[rawName.toLowerCase().trim()] || rawName;
                            return `${i.quantity || 1}x ${displayName}`;
                          }).join(' • ')}
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2 shrink-0">
                      <button onClick={() => setViewOrderId(order.id)} className="bg-white/10 hover:bg-sky-500 hover:text-slate-900 text-white font-black px-4 py-2 text-xs uppercase rounded-none transition-colors flex items-center gap-2 cursor-pointer" title="Voir la commande sans la remettre en cours">
                        <Eye size={16} /> Voir
                      </button>
                      {/* Une commande annulée en caisse ne se restaure pas depuis la cuisine */}
                      {!isCancelledOrder && (
                        <button onClick={() => revertOrder(order.id)} className="bg-white/10 hover:bg-amber-500 hover:text-slate-900 text-white font-black px-4 py-2 text-xs uppercase rounded-none transition-colors flex items-center gap-2 cursor-pointer">
                          <RotateCcw size={16} /> Restaurer
                        </button>
                      )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* VISUALISATION D'UNE COMMANDE DE L'HISTORIQUE (lecture seule) */}
      {viewOrderId !== null && (() => {
        const order = orders.find(o => String(o.id) === String(viewOrderId));
        if (!order) return null;
        const items = parseOrderDetails(order.order_details).filter(Boolean);
        const isCancelledOrder = isCancelledStatus(order.status);
        const typeBg = order.order_type_id === ORDER_TYPE_IDS.SUR_PLACE ? 'bg-[#E65100]'
          : order.order_type_id === ORDER_TYPE_IDS.EMPORTER ? 'bg-[#A0612D]'
          : order.order_type_id === ORDER_TYPE_IDS.LIVRAISON ? 'bg-[#1976D2]' : 'bg-gray-600';
        const created = order.created_at ? new Date(order.created_at) : null;
        const prepSec = order.actual_prep_time_seconds;
        const comment = String(order.comment || '').trim();
        return (
          <div className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4" onClick={() => setViewOrderId(null)}>
            <div className="bg-slate-50 w-full max-w-xl flex flex-col max-h-[88vh] rounded-none border border-slate-900" onClick={e => e.stopPropagation()}>
              <div className={`${typeBg} text-white px-4 py-3 flex items-center justify-between gap-3`}>
                <div className="flex items-center gap-3 flex-wrap min-w-0">
                  <span className="font-black text-2xl leading-none">{order.order_number || `#${order.id.toString().slice(-3)}`}</span>
                  <span className={`px-2.5 py-0.5 text-xs font-black uppercase flex items-center gap-1 ${isCancelledOrder ? 'bg-red-600' : 'bg-black/30'}`}>{isCancelledOrder && <Ban size={12} />}{order.status}</span>
                  {created && <span className="text-sm font-bold opacity-90 flex items-center gap-1"><Clock size={14} /> {created.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>}
                  {typeof prepSec === 'number' && (
                    <span className="text-sm font-bold opacity-90 flex items-center gap-1"><Timer size={14} /> {Math.floor(prepSec / 60)}m {(prepSec % 60).toString().padStart(2, '0')}s</span>
                  )}
                </div>
                <button onClick={() => setViewOrderId(null)} className="w-11 h-11 flex items-center justify-center hover:bg-white/20 shrink-0" aria-label="Fermer"><X size={24} /></button>
              </div>
              {order.customer_name && (
                <div className="px-4 py-2 bg-slate-200 text-slate-800 text-sm font-black uppercase">{order.customer_name}</div>
              )}
              <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2">
                {comment && (
                  <div className="flex items-start gap-2 px-3 py-2 bg-amber-300 text-slate-950 border border-amber-500 font-black text-sm break-words">
                    <span aria-hidden="true">💬</span><span>{comment}</span>
                  </div>
                )}
                {items.length === 0 && <div className="text-center py-8 text-slate-400 text-sm">Aucun article</div>}
                {items.map((item: any, idx: number) => {
                  const rawName = item.product?.name || item.name || 'Article';
                  const pId = (item.product?.id || item.id || item.product_id || '').toString().trim();
                  const basePId = pId.includes('-') ? pId.split('-')[0] : pId;
                  const kdsName = item.product?.name_kds || item.name_kds || productKdsDict[basePId] || productKdsDict[pId] || productKdsDict[rawName.toLowerCase().trim()] || productKdsDict[normalizeText(rawName)];
                  const name = kdsName ? withOrderDetailsInKdsName(String(kdsName), rawName) : rawName;
                  const rows = extractOptionLinesForKDS(item, hiddenOptionNames, optionGroupMapping, groupOptionsInline, optionGroupSortDict, optionNameKdsDict, productKdsDict);
                  return (
                    <div key={idx} className="bg-white border border-slate-300">
                      <div className="flex items-start gap-2 px-3 py-2 bg-slate-900 text-white">
                        <span className="font-black text-lg leading-tight">{item.quantity || 1}x</span>
                        <span className="font-black text-lg leading-tight uppercase break-words min-w-0">{name}</span>
                      </div>
                      {rows.length > 0 && (
                        <div className="px-3 py-1.5 space-y-1">
                          {rows.map((row: any, rIdx: number) => (
                            <div key={rIdx} className={`text-sm font-bold break-words ${row.isSans ? 'text-red-600' : 'text-slate-700'}`}>
                              {row.items.map((o: any) => `${row.isSans ? 'SANS ' : ''}${o.qty > 1 ? `${o.qty}x ` : ''}${o.name}`).join(' • ')}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="p-3 border-t border-slate-200 flex justify-end">
                <button onClick={() => setViewOrderId(null)} className="h-12 px-6 bg-slate-900 hover:bg-slate-700 text-white font-black uppercase text-sm rounded-none cursor-pointer">Fermer</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* RÉGLAGES (style Studio, voir docs/STYLE.md) */}
      <StudioSheet
        open={isSettingsOpen}
        wide
        zIndex={60}
        onClose={() => { setIsSettingsOpen(false); setAdminUnlockCount(0); }}
        title={
          <span
            className="select-none"
            onClick={() => {
              // 5 touchers sur le titre : réglages d'association (gérant)
              setAdminUnlockCount((prev) => {
                const next = prev + 1;
                if (next === 5) toast.info('Association déverrouillée');
                return next;
              });
            }}
          >
            Réglages
          </span>
        }
      >
        {adminUnlockCount >= 5 && (
          <div className="flex flex-col gap-3">
            <StudioSectionTitle>Association</StudioSectionTitle>
            <StudioCard>
              <div className="p-5 flex items-center gap-6">
                <div className="p-2.5 bg-white rounded-[18px] flex-shrink-0">
                  <img src={qrImageUrl} alt="QR code d'association" className="w-32 h-32 object-contain block" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium" style={{ color: 'var(--st-text-3)' }}>Code</div>
                  <div className="font-mono text-[34px] font-semibold tracking-[0.16em]">{pairingCode.slice(0, 3)} {pairingCode.slice(3)}</div>
                </div>
              </div>
            </StudioCard>
            <div className="flex gap-3">
              <StudioInput mono value={tempRestoId} onChange={(e) => setTempRestoId(e.target.value)} placeholder="Identifiant du restaurant" className="text-[15px]" />
              <StudioButton variant="primary" onClick={handleSaveSettings}>Enregistrer</StudioButton>
            </div>
            {activeRestoId && (
              <StudioCard>
                <StudioRow label="Dissocier cet écran" danger onClick={() => { setIsUnlinkModalOpen(true); setUnlinkPin(''); setUnlinkError(''); }} />
              </StudioCard>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <StudioSectionTitle>Chronomètre</StudioSectionTitle>
          <StudioSegmented
            value={timerMode}
            onChange={(v) => handleChangeTimerMode(v)}
            options={[
              { value: 'countdown', label: `Décompte ${targetPrepMinutes} min` },
              { value: 'elapsed', label: 'Temps écoulé' },
            ]}
          />
        </div>

        <div className="flex flex-col gap-3">
          <StudioSectionTitle>Sonnerie</StudioSectionTitle>
          <div className="flex gap-3 items-center">
            <div className="flex-1">
              <StudioSegmented
                value={soundType}
                onChange={(v) => handleChangeSoundType(v)}
                options={[
                  { value: 'chime', label: 'Carillon' },
                  { value: 'mp3', label: 'Son MP3' },
                ]}
              />
            </div>
            <StudioButton onClick={() => playConfiguredAlertSound()}>Tester</StudioButton>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <StudioSectionTitle>Grille</StudioSectionTitle>
          {isPortrait ? (
            <StudioNote>Écran vertical : 2 × 3 commandes.</StudioNote>
          ) : (
            <StudioSegmented
              value={landscapeLayoutMode}
              onChange={(v) => handleChangeLayoutMode(v)}
              options={[
                { value: '5x1', label: '5 commandes' },
                { value: '5x2', label: '10 commandes' },
              ]}
            />
          )}
        </div>

        <div className="flex flex-col gap-3">
          <StudioSectionTitle>Taille du texte</StudioSectionTitle>
          <div className="text-[13px] font-medium px-1" style={{ color: 'var(--st-text-3)' }}>Produits</div>
          <StudioSegmented
            value={productFontSize}
            onChange={(v) => handleChangeProductFontSize(v)}
            options={Object.entries(PRODUCT_FONT_CONFIGS).map(([key, cfg]) => ({ value: key, label: cfg.label }))}
          />
          <div className="text-[13px] font-medium px-1 pt-1" style={{ color: 'var(--st-text-3)' }}>Options</div>
          <StudioSegmented
            value={optionFontSize}
            onChange={(v) => handleChangeOptionFontSize(v)}
            options={Object.entries(OPTION_FONT_CONFIGS).map(([key, cfg]) => ({ value: key, label: cfg.label }))}
          />
        </div>

        <StudioCard>
          <StudioRow label="Grouper les options" toggle={{ checked: groupOptionsInline, onChange: toggleGroupOptionsInline }} />
        </StudioCard>

        {availableCategories.length > 0 && (() => {
          const togglable = availableCategories.filter((c) => !isAdminHiddenCategory(c));
          const shownCount = togglable.filter((c) => isCategoryShown(c)).length;
          const allShown = shownCount === togglable.length;
          return (
            <div className="flex flex-col gap-3">
              <StudioSectionTitle aside={`${shownCount} / ${togglable.length} affichées`}>Catégories sur cet écran</StudioSectionTitle>
              <div className="flex items-center justify-between gap-4 px-1">
                <StudioStatus tone={allShown ? 'ok' : 'warn'}>
                  {allShown ? 'Toutes les catégories s’affichent' : `${togglable.length - shownCount} catégorie${togglable.length - shownCount > 1 ? 's' : ''} cachée${togglable.length - shownCount > 1 ? 's' : ''} sur cet écran`}
                </StudioStatus>
                {!allShown && (
                  <StudioButton onClick={() => { setSelectedCategories([]); localStorage.removeItem('kds_selected_categories'); }}>Tout afficher</StudioButton>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {availableCategories.map((cat) => {
                  const adminHidden = isAdminHiddenCategory(cat);
                  const shown = isCategoryShown(cat);
                  return (
                    <div
                      key={cat}
                      onClick={() => !adminHidden && setShownCategory(cat, !shown)}
                      className={`flex items-center gap-3 pl-4 pr-3 min-h-[64px] rounded-[18px] transition-colors duration-150 ${adminHidden ? '' : 'cursor-pointer active:bg-[var(--st-raised)]'}`}
                      style={{ background: 'var(--st-card)' }}
                    >
                      <span
                        className="flex-1 min-w-0 truncate text-[16px] font-medium"
                        style={{ color: shown ? 'var(--st-text)' : 'var(--st-text-3)', textDecoration: shown ? 'none' : 'line-through' }}
                      >
                        {cat}
                      </span>
                      {adminHidden ? (
                        <span className="text-[13px] font-medium flex-shrink-0" style={{ color: 'var(--st-text-3)' }}>Cachée dans l’admin</span>
                      ) : (
                        <StudioToggle checked={shown} onChange={() => setShownCategory(cat, !shown)} label={`Afficher ${cat}`} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </StudioSheet>

      {/* DISSOCIATION (code gérant, jamais affiché à l'écran) */}
      <StudioSheet
        open={isUnlinkModalOpen}
        zIndex={70}
        title="Dissocier l'écran"
        subtitle="Code gérant"
        onClose={() => { setIsUnlinkModalOpen(false); setUnlinkPin(''); setUnlinkError(''); }}
        footer={
          <>
            <StudioButton onClick={() => { setIsUnlinkModalOpen(false); setUnlinkPin(''); setUnlinkError(''); }}>Annuler</StudioButton>
            <StudioButton variant="danger" onClick={() => handleConfirmUnlink()}>Dissocier</StudioButton>
          </>
        }
      >
        <form onSubmit={handleConfirmUnlink} className="flex flex-col gap-2">
          <StudioInput
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoFocus
            placeholder="Code"
            value={unlinkPin}
            onChange={(e) => { setUnlinkPin(e.target.value); if (unlinkError) setUnlinkError(''); }}
            className="text-center tracking-[0.4em] font-mono"
          />
          {unlinkError && <StudioNote tone="danger">{unlinkError}</StudioNote>}
        </form>
      </StudioSheet>
    </div>
  );
};

export default KDS;