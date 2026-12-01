import React, { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

// Groupe : plusieurs textes côte à côte (options d'une même ligne) prennent la même taille,
// celle du plus long, pour un rendu régulier.
type GroupCtx = { report: (id: string, size: number | null) => void; size: number | null };
const FitGroupContext = createContext<GroupCtx | null>(null);

export const FitGroup: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const value = useMemo<GroupCtx>(() => {
    const list = Object.values(sizes);
    return {
      size: list.length ? Math.min(...list) : null,
      report: (id, size) => setSizes((prev) => {
        if (size === null) { if (!(id in prev)) return prev; const n = { ...prev }; delete n[id]; return n; }
        return prev[id] === size ? prev : { ...prev, [id]: size };
      }),
    };
  }, [sizes]);
  return <FitGroupContext.Provider value={value}>{children}</FitGroupContext.Provider>;
};

// Texte qui s'ajuste à sa case (lignes des cartes KDS).
// Prend la plus grande taille qui tient en hauteur ET en largeur ; si le texte est trop long
// même à la taille minimale, il passe sur 2 lignes au lieu d'être coupé par « … ».
// Mesure faite au canevas (sans relayout), recalculée quand la case change de taille
// ou quand les polices finissent de charger.

let ctx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

/** Largeur du texte à 100 px dans la police donnée */
function measure100(text: string, weight: string, family: string): number {
  const key = `${weight}|${family}|${text}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  if (!ctx) ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * 60;
  ctx.font = `${weight} 100px ${family}`;
  const w = ctx.measureText(text).width;
  if (widthCache.size > 4000) widthCache.clear();
  widthCache.set(key, w);
  return w;
}

let fontsReadyListeners: Array<() => void> | null = null;
function onFontsReady(cb: () => void) {
  if (typeof document === 'undefined' || !(document as any).fonts?.ready) return () => {};
  if (!fontsReadyListeners) {
    fontsReadyListeners = [];
    (document as any).fonts.ready.then(() => { widthCache.clear(); fontsReadyListeners?.forEach((f) => f()); });
  }
  fontsReadyListeners.push(cb);
  return () => { fontsReadyListeners = (fontsReadyListeners || []).filter((f) => f !== cb); };
}

interface Props {
  text: string;
  /** Part de la hauteur de la case occupée par le texte (0.3 à 0.7) */
  ratio?: number;
  min?: number;
  max?: number;
  /** Autoriser un passage sur 2 lignes quand le texte est trop long */
  allowTwoLines?: boolean;
  uppercase?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const FitText: React.FC<Props> = ({ text, ratio = 0.5, min = 11, max = 40, allowTwoLines = true, uppercase = true, className = '', style }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<{ size: number; one: number; lines: 1 | 2 } | null>(null);
  const group = useContext(FitGroupContext);
  const id = useId();
  useEffect(() => {
    if (!group) return;
    group.report(id, fit ? fit.size : null);
    return () => group.report(id, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit?.size]);
  // Dans un groupe : même taille pour tous (la plus petite des tailles idéales) ;
  // chacun ne passe sur 2 lignes que s'il ne tient pas sur une à cette taille.
  const shownSize = fit ? (group?.size != null ? Math.min(fit.size, group.size) : fit.size) : undefined;
  const shownLines: 1 | 2 = fit ? (shownSize != null && shownSize <= fit.one ? 1 : fit.lines) : 1;

  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const shown = uppercase ? text.toUpperCase() : text;

    const compute = () => {
      const cs = getComputedStyle(el);
      const boxCs = getComputedStyle(box);
      const height = box.clientHeight - parseFloat(boxCs.paddingTop) - parseFloat(boxCs.paddingBottom);
      const width = el.clientWidth;
      if (width <= 0 || height <= 0) return;
      const w100 = measure100(shown, cs.fontWeight, cs.fontFamily) * 1.04; // marge (approches, crénage)
      const byHeight = height * ratio;
      const byWidth = (100 * width) / Math.max(1, w100);
      let size = Math.min(max, byHeight, byWidth);
      const one = size; // plus grande taille sur une seule ligne
      let lines: 1 | 2 = 1;
      if (allowTwoLines) {
        // Sur 2 lignes (chacune un peu moins haute) : retenu si le texte ne tient pas sur une,
        // ou s'il devient nettement plus gros (phrase longue dans une ligne étroite)
        const words = shown.split(/\s+/).filter(Boolean);
        let widest = w100;
        if (words.length > 1) {
          for (let i = 1; i < words.length; i++) {
            const a = measure100(words.slice(0, i).join(' '), cs.fontWeight, cs.fontFamily);
            const b = measure100(words.slice(i).join(' '), cs.fontWeight, cs.fontFamily);
            widest = Math.min(widest, Math.max(a, b) * 1.04);
          }
        }
        const two = Math.min(max, (height / 2) * 0.86, (100 * width) / Math.max(1, widest));
        if (size < min || two >= size * 1.25) { size = two; lines = 2; }
      }
      size = Math.max(min, Math.floor(size * 2) / 2);
      setFit((prev) => (prev && prev.size === size && prev.lines === lines && prev.one === one ? prev : { size, one, lines }));
    };

    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(box);
    ro.observe(el);
    const off = onFontsReady(compute);
    return () => { ro.disconnect(); off(); };
  }, [text, ratio, min, max, allowTwoLines, uppercase]);

  return (
    <span
      ref={ref}
      className={`flex-1 min-w-0 ${shownLines === 2 ? 'line-clamp-2 break-words' : 'block truncate'} ${uppercase ? 'uppercase' : ''} ${className}`}
      style={{ fontSize: shownSize ? `${shownSize}px` : undefined, lineHeight: shownLines === 2 ? 1.05 : 1.15, ...style }}
    >
      {text}
    </span>
  );
};

export default React.memo(FitText);
